import { z } from "zod";
import { EntityManager } from "typeorm";
import { AppDataSource as db } from "../config/data-source";
import { ApiError } from "../middlewares/errorHandler";
import { organizationAccess, projectAccess } from "./ProjectAccess";
import { Project } from "../entities/Project";
import { WorkflowStage } from "../entities/WorkflowStage";

const note=z.string().trim().max(4000).default("");
const label=z.string().trim().min(1).max(100);
const method=z.enum(["agile","scrum","waterfall","kanban","hybrid","custom"]);
const stage=z.object({name:label,method:method.optional(),wipLimit:z.number().int().positive().max(9999).optional(),approval:z.boolean().default(false)});
export const planSchema=z.object({
    methodology:method, code:z.string().trim().regex(/^[A-Za-z0-9_-]{1,40}$/).transform(s=>s.toUpperCase()),
    objectives:note,deliverables:note,priority:z.enum(["low","normal","high","urgent"]).default("normal"),
    visibility:z.enum(["project","management"]).default("project"),budget:z.number().nonnegative().finite().optional(),
    managerId:z.uuid().optional(),stages:z.array(stage).min(2).max(60),
    departmentIds:z.array(z.uuid()).max(100).default([]),
    teams:z.array(z.object({id:z.uuid(),responsibility:note,capacity:z.number().nonnegative().max(100000),
        stages:z.array(label).max(60),leaderId:z.uuid().optional()})).max(100).default([]),
    resources:note,milestones:note,dependencies:note,kpiTargets:note,risks:note,assumptions:note,approvals:note,
    iterationDays:z.number().int().min(1).max(365).optional(),sprintGoal:note,productOwnerId:z.uuid().optional(),scrumMasterId:z.uuid().optional()
}).superRefine((plan,ctx)=>{
    const names=new Set(plan.stages.map(s=>s.name.toLowerCase()));
    if(names.size!==plan.stages.length || plan.teams.some(t=>t.stages.some(s=>!names.has(s.toLowerCase()))))
        ctx.addIssue({code:"custom",message:"Stage names must be unique and team assignments must reference a planned stage."});
    if(plan.methodology==="hybrid" && plan.stages.some(s=>!s.method || s.method==="hybrid"))
        ctx.addIssue({code:"custom",message:"Choose a working method for every hybrid phase."});
});
type Plan=z.infer<typeof planSchema>;
export async function planningOptions(user:string,org:string){
    if(!(await organizationAccess(user,org)).admin)throw new ApiError("Organization administrator required",403);
    const [templates,departments,teams]=await Promise.all([
        db.query("SELECT * FROM project_methodologies ORDER BY name"),
        db.query('SELECT id,name FROM departments WHERE "organizationId"=$1 AND "isActive" ORDER BY name',[org]),
        db.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 ORDER BY name",[org])
    ]);
    return {templates,departments,teams};
}
export async function savePlan(m:EntityManager,project:Project,plan:Plan,actor:string){
    const org=project.teamId;
    const departments=await m.query('SELECT id,name FROM departments WHERE id=ANY($1::uuid[]) AND "organizationId"=$2 AND "isActive"',[plan.departmentIds,org]);
    const teams=await m.query('SELECT id,name FROM organization_workgroups WHERE id=ANY($1::uuid[]) AND org_id=$2',[plan.teams.map(t=>t.id),org]);
    if(departments.length!==plan.departmentIds.length || teams.length!==plan.teams.length)throw new ApiError("Choose teams and departments from this organization.",400);
    const config={...plan,departments,teams:plan.teams.map(t=>({...t,name:teams.find((r:{id:string})=>r.id===t.id).name}))};
    const inserted=await m.query("INSERT INTO project_plans VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING project_id",[project.id,org,plan.code,plan.methodology,config]);
    if(!inserted.length)throw new ApiError("Project code is already used in this organization.",409);
    await snapshot(m,project,config,actor,"");
}
async function snapshot(m:EntityManager,project:Project,config:Plan,actor:string,notes:string){
    const stages=await m.find(WorkflowStage,{where:{workflowId:project.workflowId,isActive:true},order:{order:"ASC"}});
    const stakeholders=await m.query('SELECT u.name,pm.role FROM project_members pm JOIN users u ON u.id=pm."userId" WHERE pm."projectId"=$1 ORDER BY u.name',[project.id]);
    const content={...config,name:project.name,description:project.description,startDate:project.startDate,endDate:project.endDate,stakeholders,workflow:stages.map(s=>s.name),notes};
    const [report]=await m.query(`INSERT INTO project_planning_reports(project_id,version,generated_by,content)
        SELECT $1,coalesce(max(version),0)+1,$2,$3 FROM project_planning_reports WHERE project_id=$1 RETURNING version,generated_at,content`,[project.id,actor,content]);
    return report;
}
export async function planningReport(user:string,org:string,id:string,notes?:string){
    return db.transaction(async m=>{
        const access=await projectAccess(user,id,org,m);
        const [plan]=await m.query("SELECT config FROM project_plans WHERE project_id=$1"+(notes===undefined?"":" FOR UPDATE"),[id]);
        if(!plan)return null;
        if(!access.manage && plan.config.visibility==="management")throw new ApiError("Management access required",403);
        if(notes===undefined){
            const [report]=await m.query("SELECT version,generated_at,content FROM project_planning_reports WHERE project_id=$1 ORDER BY version DESC LIMIT 1",[id]);return report;
        }
        if(!access.manageMembers)throw new ApiError("Project manager required",403);
        return snapshot(m,access.project,plan.config,user,z.string().max(10000).parse(notes));
    });
}
