import {permissionGrants} from "../services/ProjectGrantService";
import {projectCalendar} from "../services/ProjectCalendarService";
import {archiveReport,reportArchives,reportSchedule,shareReport,csvCell} from "../services/ReportArchiveService";
import {kpiConfig,evaluateKpis,kpiHistory,correction,resolveCorrection} from "../services/PerformanceService";
import { workloadReport, saveProjectCapacity, capacityException, removeCapacityException, saveThresholds } from "../services/WorkloadService";
import { capacityReport,saveCapacity } from "../services/CapacityService";
import { AppDataSource as db } from "../config/data-source";
import { flowReport, iterations, updateIteration, planningOptions, planningReport } from "../services/ProjectPlanning";
import { editWorkflow, lockProject, recordPhase, taskHistory, workflowView } from "../services/ProjectWorkflow";
import express, { Router, Response, NextFunction } from 'express';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middlewares/auth';
import { ApiError } from '../middlewares/errorHandler';
import * as pm from '../services/ProjectManagementService';
import * as docs from '../services/ProjectDocumentService';
import { organizationAccess, projectAccess } from '../services/ProjectAccess';

const router=Router();router.use(authenticate);
function org(req:AuthRequest) {
 const value=req.get('X-Organization-Id')||req.user?.organizationId||req.user?.teamId;
 if (!value) throw new ApiError('Select an organization workspace to access projects',400);
 return z.uuid().parse(value);
}
const wrap=(fn:(req:AuthRequest,res:Response)=>Promise<unknown>)=>async(req:AuthRequest,res:Response,next:NextFunction)=>{try{await fn(req,res);}catch(e){next(e instanceof Error && "code" in e && e.code==="P0001" ? new ApiError((e as Error).message,409) : e instanceof z.ZodError?new ApiError(e.issues.map(i=>i.message).join('; '),400):e);}};
const id=(req:AuthRequest)=>z.uuid().parse(req.params.id);
router.get('/',wrap(async(req,res)=>res.json(await pm.listProjects(req.user!.id,org(req)))));
router.post('/',wrap(async(req,res)=>res.status(201).json(await pm.createProject(req.user!.id,org(req),req.body))));
router.get('/workflow-overview',wrap(async(req,res)=>res.json(await pm.workflowOverview(req.user!.id,org(req)))));
router.get('/capacity',wrap(async(req,res)=>res.json(await capacityReport(req.user!.id,org(req),req.query))));
router.put('/capacity',wrap(async(req,res)=>res.json(await saveCapacity(req.user!.id,org(req),req.body))));
router.post('/capacity/exceptions',wrap(async(req,res)=>res.json(await capacityException(req.user!.id,org(req),req.body))));
router.delete('/capacity/exceptions/:exceptionId',wrap(async(req,res)=>res.json(await removeCapacityException(req.user!.id,org(req),z.uuid().parse(req.params.exceptionId)))));
router.put('/capacity/thresholds',wrap(async(req,res)=>res.json(await saveThresholds(req.user!.id,org(req),req.body))));
router.post('/:id/capacity',wrap(async(req,res)=>res.json(await saveProjectCapacity(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/workload',wrap(async(req,res)=>res.json(await workloadReport(req.user!.id,org(req),id(req),req.query))));
router.get('/eligible-members',wrap(async(req,res)=>res.json(await pm.eligibleMembers(req.user!.id,org(req)))));
router.get('/capabilities',wrap(async(req,res)=>res.json({create:(await organizationAccess(req.user!.id,org(req))).admin})));
router.post('/resources',wrap(async(req,res)=>res.status(201).json(await pm.createResource(req.user!.id,org(req),req.body))));
router.put('/documents/:documentId/content',express.raw({type:'application/octet-stream',limit:docs.documentLimit(),inflate:false}),wrap(async(req,res)=>res.json(await docs.uploadDocument(req.user!.id,org(req),z.uuid().parse(req.params.documentId),req.body))));
router.get('/documents/:documentId/content',wrap(async(req,res)=>{
 const {document:d,object}=await docs.documentContent(req.user!.id,org(req),z.uuid().parse(req.params.documentId));
 const inline=req.query.preview==='true'&&(d.mimeType==='application/pdf'||d.mimeType.startsWith('image/'));
 res.set({'Content-Type':d.mimeType,'Content-Disposition':`${inline?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(d.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"});
 await pipeline(object.Body as Readable,res);
}));
router.get('/planning-options',wrap(async(req,res)=>res.json(await planningOptions(req.user!.id,org(req)))));
router.post('/:id/stages/:stageId/approve',wrap(async(req,res)=>{
 const projectId=id(req);
 await db.transaction(async m=>{
 await lockProject(m,projectId,org(req));
 const access=await projectAccess(req.user!.id,projectId,org(req),m);
 if(!access.can("approvals")) throw new ApiError("Project approval permission required",403);
 const stage=z.uuid().parse(req.params.stageId);
 const saved=await m.query(`INSERT INTO project_phase_approvals(stage_id,approved_by)
     SELECT s.id,$2 FROM workflow_stages s JOIN projects p ON p."workflowId"=s."workflowId"
     WHERE s.id=$1 AND p.id=$3 AND s."isActive" AND s.settings->>'requireApproval'='true'
     ON CONFLICT(stage_id) DO UPDATE SET approved_by=project_phase_approvals.approved_by RETURNING stage_id`,[stage,req.user!.id,projectId]);
 if(!saved.length) throw new ApiError("Approval stage not found",404);
 });
 res.json({message:"Phase approved"});
}));
router.get('/:id/kpis/config',wrap(async(req,res)=>res.json(await kpiConfig(req.user!.id,org(req),id(req)))));
router.put('/:id/kpis/config',wrap(async(req,res)=>res.json(await kpiConfig(req.user!.id,org(req),id(req),req.body))));
router.post('/:id/kpis/evaluate',wrap(async(req,res)=>res.json(await evaluateKpis(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/kpis/history',wrap(async(req,res)=>res.json(await kpiHistory(req.user!.id,org(req),id(req)))));
router.post('/:id/kpis/corrections',wrap(async(req,res)=>res.json(await correction(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/calendar',wrap(async(req,res)=>res.json(await projectCalendar(req.user!.id,org(req),id(req)))));
router.get('/:id/permissions',wrap(async(req,res)=>res.json(await permissionGrants(req.user!.id,org(req),id(req)))));
router.put('/:id/permissions',wrap(async(req,res)=>res.json(await permissionGrants(req.user!.id,org(req),id(req),req.body))));
router.post('/:id/kpis/corrections/resolve',wrap(async(req,res)=>res.json(await resolveCorrection(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/flow',wrap(async(req,res)=>res.json(await flowReport(req.user!.id,org(req),id(req)))));
router.get('/:id/iterations',wrap(async(req,res)=>res.json(await iterations(req.user!.id,org(req),id(req)))));
router.post('/:id/iterations',wrap(async(req,res)=>{await updateIteration(req.user!.id,org(req),id(req),req.body);res.json({message:"Saved"});}));
router.get('/:id/planning-report',wrap(async(req,res)=>res.json(await planningReport(req.user!.id,org(req),id(req)))));
router.post('/:id/planning-report',wrap(async(req,res)=>res.json(await planningReport(req.user!.id,org(req),id(req),z.string().max(10000).parse(req.body?.notes)))));
router.get('/:id',wrap(async(req,res)=>res.json((await pm.projectDetail(req.user!.id,org(req),id(req))).project)));
router.get('/:id/summary',wrap(async(req,res)=>res.json(await pm.projectDetail(req.user!.id,org(req),id(req)))));
router.get('/:id/workflow/config',wrap(async(req,res)=>res.json(await workflowView(req.user!.id,org(req),id(req)))));
router.get('/:id/workflow/versions/:version',wrap(async(req,res)=>{
 const a=await projectAccess(req.user!.id,id(req),org(req));
 if(!a.can("workflow")) throw new ApiError("Workflow permission required",403);
 const [row]=await db.query("SELECT * FROM project_workflow_versions WHERE project_id=$1 AND version=$2",[id(req),z.coerce.number().int().nonnegative().parse(req.params.version)]);
 if(!row) throw new ApiError("Workflow version not found",404);
 res.json(row);
}));
router.post('/:id/workflow/preview',wrap(async(req,res)=>res.json(await editWorkflow(req.user!.id,org(req),id(req),req.body,true))));
router.put('/:id/workflow/config',wrap(async(req,res)=>res.json(await editWorkflow(req.user!.id,org(req),id(req),req.body,false))));
router.post('/:id/workflow/phases',wrap(async(req,res)=>res.json(await recordPhase(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/workflow',wrap(async(req,res)=>{const d=await pm.projectDetail(req.user!.id,org(req),id(req));res.json({data:{project:d.project,viewerRole:d.viewerRole,workflow:{id:d.project.workflowId,stages:d.stages,tasks:d.tasks}}});}));
router.post('/:id/members',wrap(async(req,res)=>res.json(await pm.updateMember(req.user!.id,org(req),id(req),req.body))));
router.put('/:id/members/:userId',wrap(async(req,res)=>res.json(await pm.updateMember(req.user!.id,org(req),id(req),{...req.body,userId:z.uuid().parse(req.params.userId)}))));
router.get('/:id/tasks',wrap(async(req,res)=>res.json((await pm.projectDetail(req.user!.id,org(req),id(req))).tasks)));
router.post('/:id/tasks',wrap(async(req,res)=>res.status(201).json(await pm.saveTask(req.user!.id,org(req),id(req),undefined,req.body))));
router.get('/:id/tasks/:taskId/history',wrap(async(req,res)=>res.json(await taskHistory(req.user!.id,org(req),id(req),z.uuid().parse(req.params.taskId)))));
router.patch('/:id/tasks/:taskId',wrap(async(req,res)=>res.json(await pm.saveTask(req.user!.id,org(req),id(req),z.uuid().parse(req.params.taskId),req.body))));
router.get('/:id/documents',wrap(async(req,res)=>res.json(await docs.documentList(req.user!.id,org(req),id(req),req.query.library==='true'))));
router.post('/:id/documents',wrap(async(req,res)=>res.status(201).json(await docs.beginDocument(req.user!.id,org(req),id(req),req.body))));
router.post('/:id/documents/:documentId/link',wrap(async(req,res)=>{await docs.linkDocument(req.user!.id,org(req),id(req),z.uuid().parse(req.params.documentId));res.json({message:'Document linked'});}));
router.get('/:id/resources',wrap(async(req,res)=>res.json(await pm.resourceList(req.user!.id,org(req),id(req)))));
router.post('/:id/allocations',wrap(async(req,res)=>res.status(201).json(await pm.allocateResource(req.user!.id,org(req),id(req),req.body))));
router.delete('/:id/allocations/:allocationId',wrap(async(req,res)=>{await pm.releaseResource(req.user!.id,org(req),id(req),z.uuid().parse(req.params.allocationId));res.json({message:'Resource released'});}));
router.post('/:id/reports/archives',wrap(async(req,res)=>res.json(await archiveReport(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/reports/archives',wrap(async(req,res)=>res.json(await reportArchives(req.user!.id,org(req),id(req)))));
router.get('/:id/reports/archives/:archiveId',wrap(async(req,res)=>res.json(await reportArchives(req.user!.id,org(req),id(req),z.uuid().parse(req.params.archiveId)))));
router.post('/:id/reports/share',wrap(async(req,res)=>res.json(await shareReport(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/reports/archives/:archiveId/csv',wrap(async(req,res)=>{
 const r=await reportArchives(req.user!.id,org(req),id(req),z.uuid().parse(req.params.archiveId));
 res.set({'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="saved-report.csv"','Cache-Control':'private, no-store'});
 res.send([['Task','Status','Due date'],...r.content.progress.tasks.map((t:{name:string;status:string;dueDate?:string})=>[t.name,t.status,t.dueDate])].map(row=>row.map(csvCell).join(',')).join('\r\n'));
}));
router.get('/:id/reports/schedule',wrap(async(req,res)=>res.json(await reportSchedule(req.user!.id,org(req),id(req)))));
router.put('/:id/reports/schedule',wrap(async(req,res)=>res.json(await reportSchedule(req.user!.id,org(req),id(req),req.body))));
router.get('/:id/reports/csv',wrap(async(req,res)=>{
 const r=await pm.report(req.user!.id,org(req),id(req),req.query);
 res.set({'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="project-report.csv"','Cache-Control':'private, no-store'});
 res.send([['Task','Status','Due date'],...r.tasks.map(t=>[t.name,t.status,t.dueDate])].map(row=>row.map(csvCell).join(',')).join('\r\n'));
}));
router.get('/:id/reports',wrap(async(req,res)=>res.json(await pm.report(req.user!.id,org(req),id(req),req.query))));
router.get('/:id/reports/export',wrap(async(req,res)=>{
 const data=await pm.report(req.user!.id,org(req),id(req),req.query);
 const workbook=new ExcelJS.Workbook();
 const sheets:Record<string,unknown[]>={Summary:[{project:data.project.name,from:data.range.from,to:data.range.to,total:data.summary.total,done:data.summary.done,progress:data.summary.progress,overdue:data.summary.overdue.length,snapshot:data.snapshot}],Tasks:data.tasks.map(t=>({name:t.name,status:t.status,stage:data.stages.find(s=>s.id===t.stageId)?.name,assignee:data.members.find(m=>m.userId===t.assigneeId)?.user.name,dueDate:t.dueDate})),Workflow:data.workflowMetrics || [],Transitions:data.transitions || [],Stages:data.stages.map(s=>({name:s.name,tasks:data.tasks.filter(t=>t.stageId===s.id).length})),Team:data.members.map(m=>({name:m.user.name,role:m.role})),Worklogs:data.worklogs.map(w=>({date:w.logDate,hours:w.hours,description:w.description})),Resources:data.resources,Documents:data.documents,Discussions:data.discussions,Meetings:data.meetings,Activity:data.activity};
 for(const [name,rows] of Object.entries(sheets)){const sheet=workbook.addWorksheet(name);if(rows.length){sheet.columns=Object.keys(rows[0] as object).map(key=>({header:key,key,width:28}));sheet.addRows(rows);sheet.getRow(1).font={bold:true};}else sheet.addRow(['No activity in this date range']);}
 res.set({'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="project-report-${data.range.from}-${data.range.to}.xlsx"`,'Cache-Control':'private, no-store'});await workbook.xlsx.write(res);res.end();
}));
export default router;
