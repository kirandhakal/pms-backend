"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.archiveReport = archiveReport;
exports.reportArchives = reportArchives;
exports.shareReport = shareReport;
exports.reportSchedule = reportSchedule;
exports.runReportSchedules = runReportSchedules;
exports.csvCell = csvCell;
const ProjectDocumentService_1 = require("./ProjectDocumentService");
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const ProjectAccess_1 = require("./ProjectAccess");
const ProjectManagementService_1 = require("./ProjectManagementService");
const WorkloadService_1 = require("./WorkloadService");
const errorHandler_1 = require("../middlewares/errorHandler");
const ProjectWorkflow_1 = require("./ProjectWorkflow");
async function archiveReport(actor, org, id, input, key, kind = 'progress') {
    const range = WorkloadService_1.periodSchema.parse(input), access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    if (!access.can("reports"))
        throw new errorHandler_1.ApiError('Project manager required', 403);
    const progress = await (0, ProjectManagementService_1.report)(actor, org, id, range);
    const workload = await (0, WorkloadService_1.workloadReport)(actor, org, id, range);
    const [plan] = await data_source_1.AppDataSource.query('SELECT methodology,config FROM project_plans WHERE project_id=$1', [id]);
    const [kpi] = await data_source_1.AppDataSource.query('SELECT * FROM project_kpi_evaluations WHERE project_id=$1 AND subject_id IS NULL AND starts=$2 AND ends=$3 ORDER BY created_at DESC LIMIT 1', [id, range.from, range.to]);
    const version = await (0, ProjectWorkflow_1.workflowVersion)(data_source_1.AppDataSource.manager, id);
    const iterations = plan && (plan.methodology === 'scrum' || plan.methodology === 'agile' || plan.config.stages.some((s) => s.method === 'scrum' || s.method === 'agile')) ? await data_source_1.AppDataSource.query('SELECT id,name,goal,starts,ends,review,retrospective,closed_at FROM project_iterations WHERE project_id=$1 AND starts<=$3 AND ends>=$2', [id, range.from, range.to]) : undefined;
    const content = { progress, workload, iterations, methodology: plan?.methodology ?? 'custom', plan: plan?.config ?? null, kpi: kpi ?? null };
    const [saved] = await data_source_1.AppDataSource.query(`INSERT INTO project_report_archives(project_id,kind,starts,ends,workflow_version,kpi_version,content,actor,deduplication_key) VALUES($1,$9,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(deduplication_key) DO UPDATE SET deduplication_key=excluded.deduplication_key RETURNING *`, [id, range.from, range.to, version, kpi?.config_version ?? 0, content, actor, key ?? null, kind]);
    return saved;
}
async function canReadArchive(actor, org, id, row) {
    const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    if (access.can('reports'))
        return;
    const shared = await data_source_1.AppDataSource.query('SELECT 1 FROM project_report_shares WHERE report_id=$1 AND user_id=$2', [row.id, actor]);
    if (!shared.length)
        throw new errorHandler_1.ApiError('Report not shared with you', 403);
    const visible = new Set((await (0, ProjectAccess_1.visibleStages)(access, actor)).map(s => s.id));
    const documents = new Set((await (0, ProjectDocumentService_1.documentList)(actor, org, id, false)).map(d => d.id));
    if (row.content.progress.tasks.some((t) => t.stageId && !visible.has(t.stageId)) || row.content.progress.documents.some((d) => !documents.has(d.id)))
        throw new errorHandler_1.ApiError('Report contains resources outside your current permissions', 403);
    // Cross-project workload and individual evidence require management access.
    if (row.content.workload.members.some((m) => m.assignedHours !== m.projectHours))
        throw new errorHandler_1.ApiError('Report contains cross-project allocations', 403);
}
async function reportArchives(actor, org, id, archiveId) {
    const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    if (archiveId) {
        const [row] = await data_source_1.AppDataSource.query('SELECT * FROM project_report_archives WHERE project_id=$1 AND id=$2', [id, archiveId]);
        if (!row)
            throw new errorHandler_1.ApiError('Report not found', 404);
        await canReadArchive(actor, org, id, row);
        return row;
    }
    return data_source_1.AppDataSource.query('SELECT id,kind,starts,ends,workflow_version,kpi_version,created_at FROM project_report_archives r WHERE project_id=$1 AND ($2 OR EXISTS(SELECT 1 FROM project_report_shares s WHERE s.report_id=r.id AND s.user_id=$3)) ORDER BY created_at DESC LIMIT 100', [id, access.can('reports'), actor]);
}
async function shareReport(actor, org, id, input) {
    const data = zod_1.z.object({ reportId: zod_1.z.uuid(), userId: zod_1.z.uuid(), shared: zod_1.z.boolean() }).strict().parse(input);
    const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    if (!access.can('reports'))
        throw new errorHandler_1.ApiError('Report permission required', 403);
    await (0, ProjectAccess_1.projectAccess)(data.userId, id, org);
    const [row] = await data_source_1.AppDataSource.query('SELECT id FROM project_report_archives WHERE id=$1 AND project_id=$2', [data.reportId, id]);
    if (!row)
        throw new errorHandler_1.ApiError('Report not found', 404);
    if (data.shared)
        await data_source_1.AppDataSource.query('INSERT INTO project_report_shares(report_id,user_id,actor) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [data.reportId, data.userId, actor]);
    else
        await data_source_1.AppDataSource.query('DELETE FROM project_report_shares WHERE report_id=$1 AND user_id=$2', [data.reportId, data.userId]);
    return data;
}
async function reportSchedule(actor, org, id, input) {
    const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    if (!access.can("reports"))
        throw new errorHandler_1.ApiError('Project manager required', 403);
    if (input === undefined) {
        const [row] = await data_source_1.AppDataSource.query('SELECT * FROM project_report_schedules WHERE project_id=$1', [id]);
        return row ?? null;
    }
    const data = zod_1.z.object({ intervalDays: zod_1.z.number().int().min(1).max(366), nextRun: zod_1.z.iso.date(), enabled: zod_1.z.boolean() }).strict().parse(input);
    const [row] = await data_source_1.AppDataSource.query('INSERT INTO project_report_schedules(project_id,actor,interval_days,next_run,enabled) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id) DO UPDATE SET actor=$2,interval_days=$3,next_run=$4,enabled=$5,last_error=NULL RETURNING *', [id, actor, data.intervalDays, data.nextRun, data.enabled]);
    return row;
}
async function runReportSchedules() {
    const jobs = await data_source_1.AppDataSource.query('SELECT j.*,p."teamId" AS org,p."managerId" AS actor,p."createdAt" AS started FROM project_report_jobs j JOIN projects p ON p.id=j.project_id WHERE j.processed_at IS NULL ORDER BY j.id LIMIT 20');
    for (const job of jobs) {
        try {
            const to = new Date(job.occurred_at).toISOString().slice(0, 10), from = new Date(Math.max(new Date(job.started).getTime(), Date.parse(to) - 365 * 86400000)).toISOString().slice(0, 10);
            await archiveReport(job.actor, job.org, job.project_id, { from, to }, job.event_key, job.kind);
            await data_source_1.AppDataSource.query('UPDATE project_report_jobs SET processed_at=now(),last_error=NULL WHERE id=$1', [job.id]);
        }
        catch (e) {
            await data_source_1.AppDataSource.query('UPDATE project_report_jobs SET last_error=$2 WHERE id=$1', [job.id, e instanceof errorHandler_1.ApiError ? e.message : 'Report generation failed']);
        }
    }
    const rows = await data_source_1.AppDataSource.query('SELECT s.*,s.next_run::text,p."teamId" AS org FROM project_report_schedules s JOIN projects p ON p.id=s.project_id WHERE s.enabled AND s.next_run<=CURRENT_DATE ORDER BY s.next_run LIMIT 20');
    for (const s of rows) {
        try {
            const to = s.next_run, from = new Date(Date.parse(to) - (s.interval_days - 1) * 86400000).toISOString().slice(0, 10);
            await archiveReport(s.actor, s.org, s.project_id, { from, to }, `schedule:${s.id}:${to}`);
            await data_source_1.AppDataSource.query("UPDATE project_report_schedules SET next_run=next_run+interval_days,last_error=NULL WHERE id=$1 AND next_run=$2", [s.id, to]);
        }
        catch (e) {
            await data_source_1.AppDataSource.query('UPDATE project_report_schedules SET last_error=$2 WHERE id=$1', [s.id, e instanceof errorHandler_1.ApiError ? e.message : 'Report generation failed; check server logs']);
        }
    }
}
function csvCell(value) { let text = String(value ?? ''); if (/^[=+@\-\t\r]/.test(text))
    text = "'" + text; return '"' + text.replace(/"/g, '""') + '"'; }
