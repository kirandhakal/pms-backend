import {z} from 'zod';
import {AppDataSource as db} from '../config/data-source';
import {projectAccess} from './ProjectAccess';
import {ProjectMember} from '../entities/ProjectMember';
import {ApiError} from '../middlewares/errorHandler';
import {lockProject} from './ProjectWorkflow';
export const projectPermissions=['tasks','capacity','workload','workflow','approvals','members','kpi','reports','documents','resources'] as const;
export async function permissionGrants(actor:string,org:string,id:string,input?:unknown){
 return db.transaction(async m=>{
  if(input!==undefined)await lockProject(m,id,org);
  const access=await projectAccess(actor,id,org,m);
  if(!access.manageMembers)throw new ApiError('Only project managers can delegate permissions',403);
  if(input!==undefined){
   const data=z.object({userId:z.uuid(),permission:z.enum(projectPermissions),granted:z.boolean()}).strict().parse(input);
   if(!await m.findOneBy(ProjectMember,{projectId:id,userId:data.userId}))throw new ApiError('Choose an existing project member',400);
   if(data.granted)await m.query('INSERT INTO project_permission_grants(project_id,user_id,permission,actor) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[id,data.userId,data.permission,actor]);
   else await m.query('DELETE FROM project_permission_grants WHERE project_id=$1 AND user_id=$2 AND permission=$3',[id,data.userId,data.permission]);
   await m.query('INSERT INTO project_permission_audit(project_id,user_id,permission,granted,actor) VALUES($1,$2,$3,$4,$5)',[id,data.userId,data.permission,data.granted,actor]);
  }
  return {permissions:projectPermissions,grants:await m.query('SELECT * FROM project_permission_grants WHERE project_id=$1',[id]),history:await m.query('SELECT * FROM project_permission_audit WHERE project_id=$1 ORDER BY id DESC LIMIT 100',[id])};
 });
}
