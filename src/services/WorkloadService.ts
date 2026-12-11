import { lockProject } from './ProjectWorkflow';
import { ProjectMember } from '../entities/ProjectMember';
import { z } from 'zod';
import { AppDataSource as db } from '../config/data-source';
import { organizationAccess, projectAccess, projectTasks } from './ProjectAccess';
import { Project } from '../entities/Project';
import { Task, TaskStatus } from '../entities/Task';
import { Worklog } from '../entities/Worklog';
import { In } from 'typeorm';
import { ApiError } from '../middlewares/errorHandler';
import { availableHours } from './CapacityService';

export const periodSchema=z.object({from:z.iso.date(),to:z.iso.date()}).refine(r=>r.from<=r.to && Date.parse(r.to)-Date.parse(r.from)<=366*86400000,'Choose a period of at most one year');
export const workloadSchema=z.object({estimatedHours:z.number().min(0).max(100000),storyPoints:z.number().min(0).max(10000).optional(),complexity:z.enum(['low','medium','high']).default('medium'),allocationPercent:z.number().min(0).max(100).default(100),expectedDailyHours:z.number().min(0).max(24).optional(),dependencies:z.array(z.uuid()).max(100).default([])}).strict();
export const effortSharesSchema=z.array(z.object({userId:z.uuid(),percentage:z.number().int().min(1).max(100)})).max(100)
 .refine(shares=>!shares.length||(new Set(shares.map(s=>s.userId)).size===shares.length &&
    shares.reduce((total,s)=>total+s.percentage,0)===100),'Assign distinct shares totaling 100%');
export function effortShare(task:Task,userId:string) {
 const shares=task.metadata?.effortShares;
 if(shares?.length&&shares.some(share=>share.userId===task.assigneeId)) {
  return (shares.find(share=>share.userId===userId)?.percentage??0)/100;
 }
 return task.assigneeId===userId?1:0;
}
export type CapacityException={starts:string;ends:string;hours:number;user_id:string|null};
export function isCancelled(task:{metadata?:{workflowStatus?:string;estimatedHours?:number}}) {
 return /^(cancelled|canceled)$/i.test(task.metadata?.workflowStatus??"");
}
export function scheduledEffort(task:{status:string;startDate?:Date|string;dueDate?:Date|string;metadata?:{estimatedHours?:number;workflowStatus?:string}}, actual:number,from:string,to:string,days:number[]) {
 const remaining=Math.max(0,(task.metadata?.estimatedHours??0)-actual);
 if(task.status===TaskStatus.DONE||isCancelled(task))return {hours:0,unscheduled:0,unknown:false};
 if(task.metadata?.estimatedHours===undefined)return {hours:0,unscheduled:0,unknown:true};
 if(!task.startDate||!task.dueDate)return {hours:0,unscheduled:remaining,unknown:false};
 const start=new Date(task.startDate).toISOString().slice(0,10),end=new Date(task.dueDate).toISOString().slice(0,10);
 const total=availableHours(start,end,1,days);
 const overlap=availableHours(start>from?start:from,end<to?end:to,1,days);
 return {hours:total?remaining*overlap/total:0,unscheduled:total?0:remaining,unknown:false};
}
export function periodCapacity(from:string,to:string,hours:number,days:number[],exceptions:CapacityException[]) {
 let total=0;
 for(let day=new Date(from+'T00:00:00Z');day<=new Date(to+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+1)){
  if(!days.includes(day.getUTCDay()))continue;
  const date=day.toISOString().slice(0,10);
  // Overlapping reservations consume capacity once, capped at the working day.
  total+=Math.max(0,hours-exceptions.filter(e=>e.starts<=date&&e.ends>=date).reduce((n,e)=>n+Number(e.hours),0));
 }
 return total;
}
export async function capacityException(actor:string,org:string,input:unknown){
 const data=z.object({userId:z.uuid().nullable(),from:z.iso.date(),to:z.iso.date(),hours:z.number().min(0).max(24),reason:z.string().trim().min(1).max(500)}).strict().refine(r=>r.from<=r.to).parse(input);
 return db.transaction(async m=>{
  if(!(await organizationAccess(actor,org,m)).admin)throw new ApiError('Organization administrator required',403);
  if(data.userId)await organizationAccess(data.userId,org,m);
  const [row]=await m.query('INSERT INTO capacity_exceptions(organization_id,user_id,starts,ends,hours,reason,actor) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[org,data.userId,data.from,data.to,data.hours,data.reason,actor]);
  await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$3,$4)',[org,data.userId||actor,actor,{exception:row}]);return row;
 });
}
export async function saveThresholds(actor:string,org:string,input:unknown){
 const thresholds=z.object({under:z.number().min(0),near:z.number(),over:z.number().positive()}).strict().refine(t=>t.under<t.near&&t.near<t.over&&t.over<=1000).parse(input);
 return db.transaction(async m=>{
  if(!(await organizationAccess(actor,org,m)).admin)throw new ApiError('Organization administrator required',403);
  await m.query('INSERT INTO workload_settings VALUES($1,$2) ON CONFLICT(organization_id) DO UPDATE SET thresholds=$2',[org,thresholds]);
  await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$2,$3)',[org,actor,{thresholds}]);return thresholds;
 });
}
export async function workloadReport(actor:string,org:string,id:string,input:unknown){
 const range=periodSchema.parse(input),access=await projectAccess(actor,id,org);
 const tasks=await projectTasks(access,actor);
 const managed=await db.getRepository(Project).createQueryBuilder('p').where('p."teamId"=:org',{org})
  .andWhere(`(:admin OR p."managerId"=:actor OR p."teamLeadId"=:actor OR EXISTS(SELECT 1 FROM project_members pm WHERE pm."projectId"=p.id AND pm."userId"=:actor AND pm.role IN ('PROJECT_MANAGER','TEAM_LEAD')))`,{admin:access.admin,actor}).getMany();
 const otherIds=managed.filter(p=>p.id!==id).map(p=>p.id);
 const otherTasks=otherIds.length?await db.manager.findBy(Task,{projectId:In(otherIds),isArchived:false}):[];
 const allTasks=[...tasks,...otherTasks.filter(t=>!t.teamId||t.teamId===org)];
 const members=await db.query(`SELECT u.id,u.name,coalesce(c.hours,(profile.details->>'workingHours')::numeric,8) AS hours,
  coalesce(c.days,CASE WHEN profile.details ? 'workingDays' THEN ARRAY(
   SELECT jsonb_array_elements_text(profile.details->'workingDays')::int) END,ARRAY[1,2,3,4,5]) AS days
  FROM project_members pm JOIN users u ON u.id=pm."userId"
  LEFT JOIN user_organizations employment ON employment."organizationId"=$2 AND employment."userId"=u.id
  LEFT JOIN organization_profiles profile ON profile.org_id=$2
  LEFT JOIN member_capacity c ON c.user_id=u.id AND c.organization_id=$2
  WHERE pm."projectId"=$1 AND u."isActive" AND employment."employmentStatus" IS DISTINCT FROM 'inactive'`,[id,org]);
 const exceptions=await db.query('SELECT *,starts::text,ends::text FROM capacity_exceptions WHERE organization_id=$1 AND starts<=$3 AND ends>=$2',[org,range.from,range.to]);
 const [settings]=await db.query('SELECT thresholds FROM workload_settings WHERE organization_id=$1',[org]);
 const thresholds=settings?.thresholds??{under:60,near:85,over:100};
 const logs=allTasks.length?await db.manager.findBy(Worklog,{taskId:In(allTasks.map(t=>t.id)),autoGenerated:false}):[];
 const actuals=new Map<string,number>();for(const l of logs)if(l.taskId)actuals.set(l.taskId,(actuals.get(l.taskId)||0)+Number(l.hours));
 const allocations=await db.query('SELECT *,starts::text,ends::text FROM project_member_capacity WHERE project_id=$1 AND starts<=$3 AND ends>=$2',[id,range.from,range.to]);
 const rows=members.map((member:{id:string;name:string;hours:number;days:number[]})=>{
  const assigned=allTasks.filter(t=>effortShare(t,member.id)>0);
  const calculated=assigned.map(t=>{
   const scheduled=scheduledEffort(t,actuals.get(t.id)||0,range.from,range.to,member.days), share=effortShare(t,member.id);
   return {task:t,...scheduled,hours:scheduled.hours*share,unscheduled:scheduled.unscheduled*share};
  });
  const available=periodCapacity(range.from,range.to,Number(member.hours),member.days,exceptions.filter((e:CapacityException)=>!e.user_id||e.user_id===member.id));
  let projectCapacity=0;
  for(let day=new Date(range.from+'T00:00:00Z');day<=new Date(range.to+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+1)){
   const date=day.toISOString().slice(0,10),allocation=allocations.find((a:{user_id:string;starts:string;ends:string})=>a.user_id===member.id&&a.starts<=date&&a.ends>=date);
   projectCapacity+=periodCapacity(date,date,Number(member.hours),member.days,exceptions.filter((e:CapacityException)=>!e.user_id||e.user_id===member.id))*Number(allocation?.percentage??100)/100;
  }
  const projectHours=calculated.filter(t=>tasks.some(p=>p.id===t.task.id)).reduce((n,t)=>n+t.hours,0);
  const effort=calculated.reduce((n,t)=>n+t.hours,0),utilization=available?effort/available*100:null;
  return {id:member.id,name:member.name,availableHours:available,assignedHours:effort,projectHours,projectCapacity,projectUtilization:projectCapacity?projectHours/projectCapacity*100:null,utilization,overallocatedHours:Math.max(0,effort-available),status:utilization===null?'Unavailable':utilization<thresholds.under?'Underallocated':utilization<=thresholds.near?'Balanced':utilization<=thresholds.over?'Near capacity':'Overallocated',unscheduledHours:calculated.reduce((n,t)=>n+t.unscheduled,0),unknownEstimates:calculated.filter(t=>t.unknown).length,blockedHours:calculated.filter(t=>t.task.metadata?.blocked).reduce((n,t)=>n+t.hours,0)};
 });
 return {range,thresholds,allocations,members:rows,unassigned:tasks.filter(t=>!t.assigneeId&&t.status!==TaskStatus.DONE),tasks,exceptions:exceptions.filter((e:CapacityException)=>access.admin||e.user_id===actor||!e.user_id),scope:'Includes this project and other projects you manage in this organization. Inaccessible project allocations are excluded.'};
}

export async function removeCapacityException(actor:string,org:string,id:string){
 return db.transaction(async m=>{
  if(!(await organizationAccess(actor,org,m)).admin)throw new ApiError('Organization administrator required',403);
  const rows=await m.query('DELETE FROM capacity_exceptions WHERE id=$1 AND organization_id=$2 RETURNING *',[id,org]);
  if(!rows.length)throw new ApiError('Reservation not found',404);
  await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$3,$4)',[org,rows[0].user_id||actor,actor,{removed:rows[0]}]);return {removed:id};
 });
}
export async function saveProjectCapacity(actor:string,org:string,id:string,input:unknown){
 const data=z.object({userId:z.uuid(),from:z.iso.date(),to:z.iso.date(),percentage:z.number().min(0).max(100)}).strict().refine(r=>r.from<=r.to).parse(input);
 return db.transaction(async m=>{
  await lockProject(m,id,org);const access=await projectAccess(actor,id,org,m);
  if(!access.can('capacity'))throw new ApiError('Project capacity permission required',403);
  if(!await m.findOneBy(ProjectMember,{projectId:id,userId:data.userId}))throw new ApiError('Project member not found',404);
  const overlap=await m.query('SELECT 1 FROM project_member_capacity WHERE project_id=$1 AND user_id=$2 AND starts<=$4 AND ends>=$3',[id,data.userId,data.from,data.to]);
  if(overlap.length)throw new ApiError('An allocation already covers this period; choose a non-overlapping period',409);
  await m.query('INSERT INTO project_member_capacity(project_id,user_id,starts,ends,percentage,actor) VALUES($1,$2,$3,$4,$5,$6)',[id,data.userId,data.from,data.to,data.percentage,actor]);
  await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$3,$4)',[org,data.userId,actor,{projectId:id,...data}]);return data;
 });
}
