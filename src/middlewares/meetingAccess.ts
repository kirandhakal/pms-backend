import {Response,NextFunction} from 'express';
import {AuthRequest} from './auth';
import {AppDataSource as db} from '../config/data-source';
import {Meeting} from '../entities/Meeting';
import {MinutesOfMeeting} from '../entities/MinutesOfMeeting';
import {MomActionItem} from '../entities/MomActionItem';
import {organizationAccess,projectAccess,projectTasks,visibleStages} from '../services/ProjectAccess';
import {ApiError} from './errorHandler';
import {z} from 'zod';
export async function meetingAccess(req:AuthRequest,_res:Response,next:NextFunction){
 try{
  let meetingId=req.params.id as string|undefined;
  if(req.baseUrl.endsWith('/mom')){
   const itemId=req.path.match(/^\/action-items\/([^/]+)/)?.[1];
   const momId=itemId?(await db.manager.findOneBy(MomActionItem,{id:z.uuid().parse(itemId)}))?.momId:req.path.split('/')[1];
   meetingId=momId?(await db.manager.findOneBy(MinutesOfMeeting,{id:z.uuid().parse(momId)}))?.meetingId:undefined;
   if(!meetingId)throw new ApiError('Meeting not found',404);
  }else meetingId=req.path.match(/^\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
  const actor=req.user!.id;
  const header=req.get('X-Organization-Id');
  let current:Meeting|null=null;
  if(meetingId){
   const meeting=await db.manager.findOne(Meeting,{where:{id:z.uuid().parse(meetingId)},relations:['participants']});
   if(!meeting||header&&meeting.organizationId!==header)throw new ApiError('Meeting not found',404);
   current=meeting;
   const org=meeting.organizationId?await organizationAccess(actor,meeting.organizationId):null;
   const project=meeting.projectId?await projectAccess(actor,meeting.projectId,meeting.organizationId):null;
   const creator=meeting.createdById===actor,participant=meeting.participants.some(p=>p.userId===actor);
   if(!creator&&!participant&&!(org&&meeting.visibility==='PUBLIC'))throw new ApiError('Meeting access denied',403);
   const memberAction=req.method==='GET'||/\/(notes|join|leave)$/.test(req.path);
   if(!memberAction&&!creator&&!org?.admin&&!project?.manageMembers)throw new ApiError('Meeting management permission required',403);
  }
  const organization=req.body?.organizationId||req.query.organizationId;
  if(organization){if(header&&header!==organization)throw new ApiError('Workspace mismatch',403);await organizationAccess(actor,z.uuid().parse(organization));}
  if(req.body?.projectId){const project=await projectAccess(actor,z.uuid().parse(req.body.projectId),header||organization as string|undefined);if(!project.manage)throw new ApiError('Project management permission required',403);if(req.method==='POST'&&req.path==='/'&&(req.body.isPersonal||req.body.organizationId!==project.project.teamId))throw new ApiError('Project meetings require their organization workspace',400);}
  const links={...current,...req.body};
  if(req.method!=='GET'&&(links.taskId||links.stageId||links.workgroupId)){
   if(!links.projectId)throw new ApiError('Choose a project for linked meeting resources',400);
   const access=await projectAccess(actor,z.uuid().parse(links.projectId),links.organizationId);
   if(links.taskId&&!(await projectTasks(access,actor)).some(t=>t.id===links.taskId))throw new ApiError('Project task not accessible',403);
   if(links.stageId&&!(await visibleStages(access,actor)).some(s=>s.id===links.stageId))throw new ApiError('Project stage not accessible',403);
   if(links.workgroupId&&!(await db.query('SELECT id FROM organization_workgroups WHERE id=$1 AND org_id=$2',[z.uuid().parse(links.workgroupId),access.project.teamId])).length)throw new ApiError('Organization team not accessible',403);
  }
  next();
 }catch(error){next(error instanceof z.ZodError?new ApiError('Invalid meeting reference',400):error);}
}
