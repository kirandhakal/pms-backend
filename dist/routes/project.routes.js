"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const ProjectGrantService_1 = require("../services/ProjectGrantService");
const ProjectCalendarService_1 = require("../services/ProjectCalendarService");
const ReportArchiveService_1 = require("../services/ReportArchiveService");
const PerformanceService_1 = require("../services/PerformanceService");
const WorkloadService_1 = require("../services/WorkloadService");
const CapacityService_1 = require("../services/CapacityService");
const data_source_1 = require("../config/data-source");
const ProjectPlanning_1 = require("../services/ProjectPlanning");
const ProjectWorkflow_1 = require("../services/ProjectWorkflow");
const express_1 = __importStar(require("express"));
const promises_1 = require("stream/promises");
const exceljs_1 = __importDefault(require("exceljs"));
const zod_1 = require("zod");
const auth_1 = require("../middlewares/auth");
const errorHandler_1 = require("../middlewares/errorHandler");
const pm = __importStar(require("../services/ProjectManagementService"));
const docs = __importStar(require("../services/ProjectDocumentService"));
const ProjectAccess_1 = require("../services/ProjectAccess");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
function org(req) {
    const value = req.get('X-Organization-Id') || req.user?.organizationId || req.user?.teamId;
    if (!value)
        throw new errorHandler_1.ApiError('Select an organization workspace to access projects', 400);
    return zod_1.z.uuid().parse(value);
}
const wrap = (fn) => async (req, res, next) => { try {
    await fn(req, res);
}
catch (e) {
    next(e instanceof Error && "code" in e && e.code === "P0001" ? new errorHandler_1.ApiError(e.message, 409) : e instanceof zod_1.z.ZodError ? new errorHandler_1.ApiError(e.issues.map(i => i.message).join('; '), 400) : e);
} };
const id = (req) => zod_1.z.uuid().parse(req.params.id);
router.get('/', wrap(async (req, res) => res.json(await pm.listProjects(req.user.id, org(req)))));
router.post('/', wrap(async (req, res) => res.status(201).json(await pm.createProject(req.user.id, org(req), req.body))));
router.get('/workflow-overview', wrap(async (req, res) => res.json(await pm.workflowOverview(req.user.id, org(req)))));
router.get('/capacity', wrap(async (req, res) => res.json(await (0, CapacityService_1.capacityReport)(req.user.id, org(req), req.query))));
router.put('/capacity', wrap(async (req, res) => res.json(await (0, CapacityService_1.saveCapacity)(req.user.id, org(req), req.body))));
router.post('/capacity/exceptions', wrap(async (req, res) => res.json(await (0, WorkloadService_1.capacityException)(req.user.id, org(req), req.body))));
router.delete('/capacity/exceptions/:exceptionId', wrap(async (req, res) => res.json(await (0, WorkloadService_1.removeCapacityException)(req.user.id, org(req), zod_1.z.uuid().parse(req.params.exceptionId)))));
router.put('/capacity/thresholds', wrap(async (req, res) => res.json(await (0, WorkloadService_1.saveThresholds)(req.user.id, org(req), req.body))));
router.post('/:id/capacity', wrap(async (req, res) => res.json(await (0, WorkloadService_1.saveProjectCapacity)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/workload', wrap(async (req, res) => res.json(await (0, WorkloadService_1.workloadReport)(req.user.id, org(req), id(req), req.query))));
router.get('/eligible-members', wrap(async (req, res) => res.json(await pm.eligibleMembers(req.user.id, org(req)))));
router.get('/capabilities', wrap(async (req, res) => res.json({ create: (await (0, ProjectAccess_1.organizationAccess)(req.user.id, org(req))).admin })));
router.post('/resources', wrap(async (req, res) => res.status(201).json(await pm.createResource(req.user.id, org(req), req.body))));
router.put('/documents/:documentId/content', express_1.default.raw({ type: 'application/octet-stream', limit: docs.documentLimit(), inflate: false }), wrap(async (req, res) => res.json(await docs.uploadDocument(req.user.id, org(req), zod_1.z.uuid().parse(req.params.documentId), req.body))));
router.get('/documents/:documentId/content', wrap(async (req, res) => {
    const { document: d, object } = await docs.documentContent(req.user.id, org(req), zod_1.z.uuid().parse(req.params.documentId));
    const inline = req.query.preview === 'true' && (d.mimeType === 'application/pdf' || d.mimeType.startsWith('image/'));
    res.set({ 'Content-Type': d.mimeType, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" });
    await (0, promises_1.pipeline)(object.Body, res);
}));
router.get('/planning-options', wrap(async (req, res) => res.json(await (0, ProjectPlanning_1.planningOptions)(req.user.id, org(req)))));
router.post('/:id/stages/:stageId/approve', wrap(async (req, res) => {
    const projectId = id(req);
    await data_source_1.AppDataSource.transaction(async (m) => {
        await (0, ProjectWorkflow_1.lockProject)(m, projectId, org(req));
        const access = await (0, ProjectAccess_1.projectAccess)(req.user.id, projectId, org(req), m);
        if (!access.can("approvals"))
            throw new errorHandler_1.ApiError("Project approval permission required", 403);
        const stage = zod_1.z.uuid().parse(req.params.stageId);
        const saved = await m.query(`INSERT INTO project_phase_approvals(stage_id,approved_by)
     SELECT s.id,$2 FROM workflow_stages s JOIN projects p ON p."workflowId"=s."workflowId"
     WHERE s.id=$1 AND p.id=$3 AND s."isActive" AND s.settings->>'requireApproval'='true'
     ON CONFLICT(stage_id) DO UPDATE SET approved_by=project_phase_approvals.approved_by RETURNING stage_id`, [stage, req.user.id, projectId]);
        if (!saved.length)
            throw new errorHandler_1.ApiError("Approval stage not found", 404);
    });
    res.json({ message: "Phase approved" });
}));
router.get('/:id/kpis/config', wrap(async (req, res) => res.json(await (0, PerformanceService_1.kpiConfig)(req.user.id, org(req), id(req)))));
router.put('/:id/kpis/config', wrap(async (req, res) => res.json(await (0, PerformanceService_1.kpiConfig)(req.user.id, org(req), id(req), req.body))));
router.post('/:id/kpis/evaluate', wrap(async (req, res) => res.json(await (0, PerformanceService_1.evaluateKpis)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/kpis/history', wrap(async (req, res) => res.json(await (0, PerformanceService_1.kpiHistory)(req.user.id, org(req), id(req)))));
router.post('/:id/kpis/corrections', wrap(async (req, res) => res.json(await (0, PerformanceService_1.correction)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/calendar', wrap(async (req, res) => res.json(await (0, ProjectCalendarService_1.projectCalendar)(req.user.id, org(req), id(req)))));
router.get('/:id/permissions', wrap(async (req, res) => res.json(await (0, ProjectGrantService_1.permissionGrants)(req.user.id, org(req), id(req)))));
router.put('/:id/permissions', wrap(async (req, res) => res.json(await (0, ProjectGrantService_1.permissionGrants)(req.user.id, org(req), id(req), req.body))));
router.post('/:id/kpis/corrections/resolve', wrap(async (req, res) => res.json(await (0, PerformanceService_1.resolveCorrection)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/flow', wrap(async (req, res) => res.json(await (0, ProjectPlanning_1.flowReport)(req.user.id, org(req), id(req)))));
router.get('/:id/iterations', wrap(async (req, res) => res.json(await (0, ProjectPlanning_1.iterations)(req.user.id, org(req), id(req)))));
router.post('/:id/iterations', wrap(async (req, res) => { await (0, ProjectPlanning_1.updateIteration)(req.user.id, org(req), id(req), req.body); res.json({ message: "Saved" }); }));
router.get('/:id/planning-report', wrap(async (req, res) => res.json(await (0, ProjectPlanning_1.planningReport)(req.user.id, org(req), id(req)))));
router.post('/:id/planning-report', wrap(async (req, res) => res.json(await (0, ProjectPlanning_1.planningReport)(req.user.id, org(req), id(req), zod_1.z.string().max(10000).parse(req.body?.notes)))));
router.get('/:id', wrap(async (req, res) => res.json((await pm.projectDetail(req.user.id, org(req), id(req))).project)));
router.get('/:id/summary', wrap(async (req, res) => res.json(await pm.projectDetail(req.user.id, org(req), id(req)))));
router.get('/:id/workflow/config', wrap(async (req, res) => res.json(await (0, ProjectWorkflow_1.workflowView)(req.user.id, org(req), id(req)))));
router.get('/:id/workflow/versions/:version', wrap(async (req, res) => {
    const a = await (0, ProjectAccess_1.projectAccess)(req.user.id, id(req), org(req));
    if (!a.can("workflow"))
        throw new errorHandler_1.ApiError("Workflow permission required", 403);
    const [row] = await data_source_1.AppDataSource.query("SELECT * FROM project_workflow_versions WHERE project_id=$1 AND version=$2", [id(req), zod_1.z.coerce.number().int().nonnegative().parse(req.params.version)]);
    if (!row)
        throw new errorHandler_1.ApiError("Workflow version not found", 404);
    res.json(row);
}));
router.post('/:id/workflow/preview', wrap(async (req, res) => res.json(await (0, ProjectWorkflow_1.editWorkflow)(req.user.id, org(req), id(req), req.body, true))));
router.put('/:id/workflow/config', wrap(async (req, res) => res.json(await (0, ProjectWorkflow_1.editWorkflow)(req.user.id, org(req), id(req), req.body, false))));
router.post('/:id/workflow/phases', wrap(async (req, res) => res.json(await (0, ProjectWorkflow_1.recordPhase)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/workflow', wrap(async (req, res) => { const d = await pm.projectDetail(req.user.id, org(req), id(req)); res.json({ data: { project: d.project, viewerRole: d.viewerRole, workflow: { id: d.project.workflowId, stages: d.stages, tasks: d.tasks } } }); }));
router.post('/:id/members', wrap(async (req, res) => res.json(await pm.updateMember(req.user.id, org(req), id(req), req.body))));
router.put('/:id/members/:userId', wrap(async (req, res) => res.json(await pm.updateMember(req.user.id, org(req), id(req), { ...req.body, userId: zod_1.z.uuid().parse(req.params.userId) }))));
router.get('/:id/tasks', wrap(async (req, res) => res.json((await pm.projectDetail(req.user.id, org(req), id(req))).tasks)));
router.post('/:id/tasks', wrap(async (req, res) => res.status(201).json(await pm.saveTask(req.user.id, org(req), id(req), undefined, req.body))));
router.get('/:id/tasks/:taskId/history', wrap(async (req, res) => res.json(await (0, ProjectWorkflow_1.taskHistory)(req.user.id, org(req), id(req), zod_1.z.uuid().parse(req.params.taskId)))));
router.patch('/:id/tasks/:taskId', wrap(async (req, res) => res.json(await pm.saveTask(req.user.id, org(req), id(req), zod_1.z.uuid().parse(req.params.taskId), req.body))));
router.get('/:id/documents', wrap(async (req, res) => res.json(await docs.documentList(req.user.id, org(req), id(req), req.query.library === 'true'))));
router.post('/:id/documents', wrap(async (req, res) => res.status(201).json(await docs.beginDocument(req.user.id, org(req), id(req), req.body))));
router.post('/:id/documents/:documentId/link', wrap(async (req, res) => { await docs.linkDocument(req.user.id, org(req), id(req), zod_1.z.uuid().parse(req.params.documentId)); res.json({ message: 'Document linked' }); }));
router.get('/:id/resources', wrap(async (req, res) => res.json(await pm.resourceList(req.user.id, org(req), id(req)))));
router.post('/:id/allocations', wrap(async (req, res) => res.status(201).json(await pm.allocateResource(req.user.id, org(req), id(req), req.body))));
router.delete('/:id/allocations/:allocationId', wrap(async (req, res) => { await pm.releaseResource(req.user.id, org(req), id(req), zod_1.z.uuid().parse(req.params.allocationId)); res.json({ message: 'Resource released' }); }));
router.post('/:id/reports/archives', wrap(async (req, res) => res.json(await (0, ReportArchiveService_1.archiveReport)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/reports/archives', wrap(async (req, res) => res.json(await (0, ReportArchiveService_1.reportArchives)(req.user.id, org(req), id(req)))));
router.get('/:id/reports/archives/:archiveId', wrap(async (req, res) => res.json(await (0, ReportArchiveService_1.reportArchives)(req.user.id, org(req), id(req), zod_1.z.uuid().parse(req.params.archiveId)))));
router.post('/:id/reports/share', wrap(async (req, res) => res.json(await (0, ReportArchiveService_1.shareReport)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/reports/archives/:archiveId/csv', wrap(async (req, res) => {
    const r = await (0, ReportArchiveService_1.reportArchives)(req.user.id, org(req), id(req), zod_1.z.uuid().parse(req.params.archiveId));
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="saved-report.csv"', 'Cache-Control': 'private, no-store' });
    res.send([['Task', 'Status', 'Due date'], ...r.content.progress.tasks.map((t) => [t.name, t.status, t.dueDate])].map(row => row.map(ReportArchiveService_1.csvCell).join(',')).join('\r\n'));
}));
router.get('/:id/reports/schedule', wrap(async (req, res) => res.json(await (0, ReportArchiveService_1.reportSchedule)(req.user.id, org(req), id(req)))));
router.put('/:id/reports/schedule', wrap(async (req, res) => res.json(await (0, ReportArchiveService_1.reportSchedule)(req.user.id, org(req), id(req), req.body))));
router.get('/:id/reports/csv', wrap(async (req, res) => {
    const r = await pm.report(req.user.id, org(req), id(req), req.query);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="project-report.csv"', 'Cache-Control': 'private, no-store' });
    res.send([['Task', 'Status', 'Due date'], ...r.tasks.map(t => [t.name, t.status, t.dueDate])].map(row => row.map(ReportArchiveService_1.csvCell).join(',')).join('\r\n'));
}));
router.get('/:id/reports', wrap(async (req, res) => res.json(await pm.report(req.user.id, org(req), id(req), req.query))));
router.get('/:id/reports/export', wrap(async (req, res) => {
    const data = await pm.report(req.user.id, org(req), id(req), req.query);
    const workbook = new exceljs_1.default.Workbook();
    const sheets = { Summary: [{ project: data.project.name, from: data.range.from, to: data.range.to, total: data.summary.total, done: data.summary.done, progress: data.summary.progress, overdue: data.summary.overdue.length, snapshot: data.snapshot }], Tasks: data.tasks.map(t => ({ name: t.name, status: t.status, stage: data.stages.find(s => s.id === t.stageId)?.name, assignee: data.members.find(m => m.userId === t.assigneeId)?.user.name, dueDate: t.dueDate })), Workflow: data.workflowMetrics || [], Transitions: data.transitions || [], Stages: data.stages.map(s => ({ name: s.name, tasks: data.tasks.filter(t => t.stageId === s.id).length })), Team: data.members.map(m => ({ name: m.user.name, role: m.role })), Worklogs: data.worklogs.map(w => ({ date: w.logDate, hours: w.hours, description: w.description })), Resources: data.resources, Documents: data.documents, Discussions: data.discussions, Meetings: data.meetings, Activity: data.activity };
    for (const [name, rows] of Object.entries(sheets)) {
        const sheet = workbook.addWorksheet(name);
        if (rows.length) {
            sheet.columns = Object.keys(rows[0]).map(key => ({ header: key, key, width: 28 }));
            sheet.addRows(rows);
            sheet.getRow(1).font = { bold: true };
        }
        else
            sheet.addRow(['No activity in this date range']);
    }
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="project-report-${data.range.from}-${data.range.to}.xlsx"`, 'Cache-Control': 'private, no-store' });
    await workbook.xlsx.write(res);
    res.end();
}));
exports.default = router;
