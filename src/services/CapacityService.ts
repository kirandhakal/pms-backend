import { z } from 'zod';
import { AppDataSource as db } from '../config/data-source';
import { organizationAccess } from './ProjectAccess';
import { ApiError } from '../middlewares/errorHandler';
export async function saveCapacity(actor:string,org:string,input:unknown) {
 const data=z.object({userId:z.uuid(),hours:z.number().min(0).max(24),days:z.array(z.number().int().min(0).max(6)).max(7).refine(v=>new Set(v).size===v.length)}).strict().parse(input);
 return db.transaction(async m=>{
  if(!(await organizationAccess(actor,org,m)).admin) throw new ApiError('Organization administrator required',403);
  await organizationAccess(data.userId,org,m);
  await m.query('INSERT INTO member_capacity VALUES($1,$2,$3,$4) ON CONFLICT(organization_id,user_id) DO UPDATE SET hours=$3,days=$4',[org,data.userId,data.hours,data.days]);
  await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$3,$4)',[org,data.userId,actor,data]);
  return data;
 });
}
export function availableHours(from:string,to:string,hours:number,days:number[]) {
 const start=new Date(from+'T00:00:00Z'),end=new Date(to+'T00:00:00Z');
 const length=Math.floor((end.getTime()-start.getTime())/86400000)+1;
 if(!Number.isFinite(length)||length<=0)return 0;
 const workdays=new Set(days);let total=Math.floor(length/7)*workdays.size*hours;
 for(let offset=0;offset<length%7;offset++)if(workdays.has((start.getUTCDay()+offset)%7))total+=hours;
 return total;
}
export async function capacityReport(actor:string,org:string,input:unknown) {
 const range=z.object({from:z.iso.date(),to:z.iso.date()}).refine(r=>r.from<=r.to && (Date.parse(r.to)-Date.parse(r.from))/86400000<=366,'Choose a period of at most one year').parse(input);
 const access=await organizationAccess(actor,org);
 const rows=await db.query(`SELECT u.id,u.name,coalesce(c.hours,(profile.details->>'workingHours')::numeric,8) AS hours,
 coalesce(c.days,CASE WHEN profile.details ? 'workingDays' THEN ARRAY(
  SELECT jsonb_array_elements_text(profile.details->'workingDays')::int) END,ARRAY[1,2,3,4,5]) AS days
 FROM users u JOIN user_organizations membership ON membership."userId"=u.id
 LEFT JOIN organization_profiles profile ON profile.org_id=$1
 LEFT JOIN member_capacity c ON c.user_id=u.id AND c.organization_id=$1
 WHERE membership."organizationId"=$1 AND ($2::boolean OR u.id=$3)`,[org,access.admin,actor]);
 return rows.map((r:{id:string;name:string;hours:string;days:number[]})=>({...r,availableHours:availableHours(range.from,range.to,Number(r.hours),r.days)}));
}
