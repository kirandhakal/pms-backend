"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.definitionSchema = void 0;
exports.normalizeScore = normalizeScore;
exports.weightedScore = weightedScore;
exports.kpiConfig = kpiConfig;
exports.calculateMetrics = calculateMetrics;
exports.evaluateKpis = evaluateKpis;
exports.kpiHistory = kpiHistory;
exports.correction = correction;
exports.resolveCorrection = resolveCorrection;
const zod_1 = require("zod");
const typeorm_1 = require("typeorm");
const data_source_1 = require("../config/data-source");
const ProjectAccess_1 = require("./ProjectAccess");
const WorkloadService_1 = require("./WorkloadService");
const Task_1 = require("../entities/Task");
const TaskActivity_1 = require("../entities/TaskActivity");
const Worklog_1 = require("../entities/Worklog");
const errorHandler_1 = require("../middlewares/errorHandler");
const ProjectWorkflow_1 = require("./ProjectWorkflow");
exports.definitionSchema = zod_1.z.object({ name: zod_1.z.string().trim().min(1).max(150), description: zod_1.z.string().max(2000).default(''), metric: zod_1.z.enum(['on_time', 'completion', 'lead_hours', 'cycle_hours', 'rework_rate', 'estimation_accuracy', 'throughput']), target: zod_1.z.number().nonnegative().max(1000000), weight: zod_1.z.number().min(0).max(100), direction: zod_1.z.enum(['higher', 'lower']), minimumSamples: zod_1.z.number().int().min(1).max(10000), methodologies: zod_1.z.array(zod_1.z.enum(['agile', 'scrum', 'waterfall', 'kanban', 'hybrid', 'custom'])).default([]), role: zod_1.z.string().max(60).optional(), stageId: zod_1.z.uuid().optional(), excludedTaskIds: zod_1.z.array(zod_1.z.uuid()).max(1000).default([]), exclusionReason: zod_1.z.string().max(2000).default('') }).strict().refine(d => d.direction === 'lower' || d.target > 0, 'Higher-is-better targets must be positive').refine(d => !d.excludedTaskIds.length || !!d.exclusionReason.trim(), 'Explain approved exclusions');
const configSchema = zod_1.z.object({ version: zod_1.z.number().int().nonnegative(), definitions: zod_1.z.array(exports.definitionSchema).min(1).max(50) }).strict().refine(d => d.definitions.some(x => x.weight > 0) && new Set(d.definitions.map(x => x.name)).size === d.definitions.length, 'Use unique names and at least one positive weight');
function normalizeScore(actual, target, direction) {
    return Math.max(0, Math.min(100, direction === 'higher' ? actual / target * 100 : actual === 0 ? 100 : target / actual * 100));
}
function weightedScore(metrics) {
    const applicable = metrics.filter(m => m.score !== null && m.weight > 0), weights = applicable.reduce((n, m) => n + m.weight, 0);
    return weights ? applicable.reduce((n, m) => n + m.score * m.weight, 0) / weights : null;
}
async function kpiConfig(actor, org, id, input) {
    return data_source_1.AppDataSource.transaction(async (m) => {
        if (input !== undefined)
            await (0, ProjectWorkflow_1.lockProject)(m, id, org);
        const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org, m);
        const [current] = await m.query('SELECT * FROM project_kpi_configs WHERE project_id=$1 ORDER BY version DESC LIMIT 1', [id]);
        if (input === undefined)
            return access.can("kpi") ? (current ?? { version: 0, definitions: [] }) : { version: current?.version ?? 0, definitions: [] };
        if (!access.can("kpi"))
            throw new errorHandler_1.ApiError('Project manager required', 403);
        const data = configSchema.parse(input);
        if (data.version !== (current?.version ?? 0))
            throw new errorHandler_1.ApiError('KPI configuration changed. Reload before saving', 409);
        const tasks = await (0, ProjectAccess_1.projectTasks)(access, actor, m);
        const stageIds = await m.query('SELECT id FROM workflow_stages WHERE "workflowId"=$1', [access.project.workflowId]);
        for (const d of data.definitions) {
            if (d.stageId && !stageIds.some((s) => s.id === d.stageId) || d.excludedTaskIds.some(t => !tasks.some(x => x.id === t)))
                throw new errorHandler_1.ApiError('KPI references an inaccessible task or stage', 400);
        }
        const [saved] = await m.query('INSERT INTO project_kpi_configs VALUES($1,$2,$3,$4,now()) RETURNING *', [id, data.version + 1, JSON.stringify(data.definitions), actor]);
        return saved;
    });
}
function calculateMetrics(definitions, tasks, events, logs, range, methodology, role) {
    const inRange = (date) => !!date && new Date(date).toISOString().slice(0, 10) >= range.from && new Date(date).toISOString().slice(0, 10) <= range.to;
    const metrics = definitions.map(d => {
        const eligible = tasks.filter(t => !d.excludedTaskIds.includes(t.id) && (!d.stageId || t.stageId === d.stageId));
        const done = eligible.filter(t => t.status === Task_1.TaskStatus.DONE && inRange(t.completedAt));
        const applicable = (!d.methodologies.length || d.methodologies.includes(methodology)) && (!d.role || d.role === role);
        let values = [];
        let evidence = [];
        if (d.metric === 'on_time') {
            // Reassigned or blocked tasks need manager review before attribution to a person.
            const rows = done.filter(t => t.dueDate && !t.metadata?.blocked && !events.some(e => e.taskId === t.id && e.type === TaskActivity_1.TaskActivityType.ASSIGNED));
            values = rows.map(t => new Date(t.completedAt).getTime() <= new Date(t.dueDate).getTime() ? 100 : 0);
            evidence = rows.map(t => t.id);
        }
        else if (d.metric === 'completion') {
            const rows = eligible.filter(t => inRange(t.dueDate) && !t.metadata?.blocked);
            values = rows.map(t => t.status === Task_1.TaskStatus.DONE ? 100 : 0);
            evidence = rows.map(t => t.id);
        }
        else if (d.metric === 'lead_hours' || d.metric === 'cycle_hours') {
            for (const t of done) {
                const start = d.metric === 'lead_hours' ? t.createdAt : events.filter(e => e.taskId === t.id && e.type === TaskActivity_1.TaskActivityType.STAGE_CHANGED).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())[0]?.createdAt;
                if (start) {
                    values.push(Math.max(0, (new Date(t.completedAt).getTime() - new Date(start).getTime()) / 3600000));
                    evidence.push(t.id);
                }
            }
        }
        else if (d.metric === 'rework_rate') {
            const rows = events.filter(e => eligible.some(t => t.id === e.taskId) && inRange(e.createdAt) && e.type === TaskActivity_1.TaskActivityType.STAGE_CHANGED);
            values = rows.map(e => e.details?.rework ? 100 : 0);
            evidence = rows.map(e => e.id);
        }
        else if (d.metric === 'estimation_accuracy') {
            for (const t of done) {
                const actual = logs.filter(l => l.taskId === t.id && !l.autoGenerated).reduce((n, l) => n + Number(l.hours), 0);
                if (t.metadata?.estimatedHours !== undefined && actual > 0) {
                    values.push(Math.max(0, 100 - Math.abs(t.metadata.estimatedHours - actual) / actual * 100));
                    evidence.push(t.id);
                }
            }
        }
        else {
            values = done.map(() => 1);
            evidence = done.map(t => t.id);
        }
        const actual = values.length ? (d.metric === 'throughput' ? values.length : values.reduce((a, b) => a + b, 0) / values.length) : null;
        const reason = !applicable ? 'Not applicable to this methodology or role' : values.length < d.minimumSamples ? 'Insufficient recorded data' : null;
        return { ...d, actual, samples: values.length, score: reason || actual === null ? null : normalizeScore(actual, d.target, d.direction), reason, evidence };
    });
    return { score: weightedScore(metrics), metrics, completeness: metrics.length ? metrics.filter(m => m.score !== null).length / metrics.length * 100 : 0, explanation: 'Weighted normalized eligible metrics only. Missing evidence is unavailable. Capacity and story points do not contribute to performance scores.' };
}
async function evaluateKpis(actor, org, id, input) {
    const data = zod_1.z.object({ from: zod_1.z.iso.date(), to: zod_1.z.iso.date(), userId: zod_1.z.uuid().optional() }).strict().parse(input);
    WorkloadService_1.periodSchema.parse(data);
    return data_source_1.AppDataSource.transaction(async (m) => {
        await (0, ProjectWorkflow_1.lockProject)(m, id, org);
        const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org, m);
        if (!access.can("kpi"))
            throw new errorHandler_1.ApiError('Project manager required', 403);
        const [config] = await m.query('SELECT * FROM project_kpi_configs WHERE project_id=$1 ORDER BY version DESC LIMIT 1', [id]);
        if (!config)
            throw new errorHandler_1.ApiError('Configure KPIs before evaluating', 409);
        const [member] = data.userId ? await m.query('SELECT role FROM project_members WHERE "projectId"=$1 AND "userId"=$2', [id, data.userId]) : [];
        if (data.userId && !member)
            throw new errorHandler_1.ApiError('Project member not found', 404);
        const all = await (0, ProjectAccess_1.projectTasks)(access, actor, m), tasks = all.filter(t => !data.userId || t.assigneeId === data.userId);
        const [plan] = await m.query('SELECT methodology FROM project_plans WHERE project_id=$1', [id]);
        const events = tasks.length ? await m.findBy(TaskActivity_1.TaskActivity, { taskId: (0, typeorm_1.In)(tasks.map(t => t.id)) }) : [];
        const logs = tasks.length ? await m.findBy(Worklog_1.Worklog, { taskId: (0, typeorm_1.In)(tasks.map(t => t.id)) }) : [];
        const result = calculateMetrics(config.definitions, tasks, events, logs, data, plan?.methodology ?? 'custom', member?.role);
        const [saved] = await m.query('INSERT INTO project_kpi_evaluations(project_id,config_version,subject_id,starts,ends,result,actor) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *', [id, config.version, data.userId ?? null, data.from, data.to, result, actor]);
        return saved;
    });
}
async function kpiHistory(actor, org, id) {
    const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    const rows = await data_source_1.AppDataSource.query('SELECT * FROM project_kpi_evaluations WHERE project_id=$1 AND ($2 OR subject_id=$3) ORDER BY created_at DESC LIMIT 100', [id, access.can("kpi"), actor]);
    const corrections = rows.length ? await data_source_1.AppDataSource.query('SELECT * FROM project_kpi_corrections WHERE evaluation_id=ANY($1::uuid[]) ORDER BY created_at', [rows.map((r) => r.id)]) : [];
    for (const row of rows)
        row.corrections = corrections.filter((c) => c.evaluation_id === row.id);
    // Evidence may contain restricted stage records; own scores expose only the calculation, not task IDs.
    if (!access.can("kpi"))
        for (const row of rows)
            row.result.metrics = row.result.metrics.map(({ evidence, excludedTaskIds, ...metric }) => metric);
    return rows;
}
async function correction(actor, org, id, input) {
    const data = zod_1.z.object({ evaluationId: zod_1.z.uuid(), message: zod_1.z.string().trim().min(1).max(4000) }).strict().parse(input);
    const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    const [evaluation] = await data_source_1.AppDataSource.query('SELECT id FROM project_kpi_evaluations WHERE id=$1 AND project_id=$2 AND ($3 OR subject_id=$4)', [data.evaluationId, id, access.can("kpi"), actor]);
    if (!evaluation)
        throw new errorHandler_1.ApiError('Evaluation not found', 404);
    const [saved] = await data_source_1.AppDataSource.query('INSERT INTO project_kpi_corrections(evaluation_id,actor,message) VALUES($1,$2,$3) RETURNING *', [data.evaluationId, actor, data.message]);
    return saved;
}
async function resolveCorrection(actor, org, id, input) {
    const data = zod_1.z.object({ correctionId: zod_1.z.uuid(), response: zod_1.z.string().trim().min(1).max(4000) }).strict().parse(input);
    return data_source_1.AppDataSource.transaction(async (m) => {
        const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org, m);
        if (!access.can('kpi'))
            throw new errorHandler_1.ApiError('KPI management permission required', 403);
        const [rows] = await m.query('UPDATE project_kpi_corrections c SET response=$1,resolved_by=$2,resolved_at=now() FROM project_kpi_evaluations e WHERE c.id=$3 AND c.evaluation_id=e.id AND e.project_id=$4 AND c.resolved_at IS NULL RETURNING c.*', [data.response, actor, data.correctionId, id]);
        if (!rows.length)
            throw new errorHandler_1.ApiError('Open correction not found', 404);
        return rows[0];
    });
}
