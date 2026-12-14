"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.effortSharesSchema = exports.workloadSchema = exports.periodSchema = void 0;
exports.effortShare = effortShare;
exports.isCancelled = isCancelled;
exports.scheduledEffort = scheduledEffort;
exports.periodCapacity = periodCapacity;
exports.capacityException = capacityException;
exports.saveThresholds = saveThresholds;
exports.workloadReport = workloadReport;
exports.removeCapacityException = removeCapacityException;
exports.saveProjectCapacity = saveProjectCapacity;
const ProjectWorkflow_1 = require("./ProjectWorkflow");
const ProjectMember_1 = require("../entities/ProjectMember");
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const ProjectAccess_1 = require("./ProjectAccess");
const Project_1 = require("../entities/Project");
const Task_1 = require("../entities/Task");
const Worklog_1 = require("../entities/Worklog");
const typeorm_1 = require("typeorm");
const errorHandler_1 = require("../middlewares/errorHandler");
const CapacityService_1 = require("./CapacityService");
exports.periodSchema = zod_1.z.object({ from: zod_1.z.iso.date(), to: zod_1.z.iso.date() }).refine(r => r.from <= r.to && Date.parse(r.to) - Date.parse(r.from) <= 366 * 86400000, 'Choose a period of at most one year');
exports.workloadSchema = zod_1.z.object({ estimatedHours: zod_1.z.number().min(0).max(100000), storyPoints: zod_1.z.number().min(0).max(10000).optional(), complexity: zod_1.z.enum(['low', 'medium', 'high']).default('medium'), allocationPercent: zod_1.z.number().min(0).max(100).default(100), expectedDailyHours: zod_1.z.number().min(0).max(24).optional(), dependencies: zod_1.z.array(zod_1.z.uuid()).max(100).default([]) }).strict();
exports.effortSharesSchema = zod_1.z.array(zod_1.z.object({ userId: zod_1.z.uuid(), percentage: zod_1.z.number().int().min(1).max(100) })).max(100)
    .refine(shares => !shares.length || (new Set(shares.map(s => s.userId)).size === shares.length &&
    shares.reduce((total, s) => total + s.percentage, 0) === 100), 'Assign distinct shares totaling 100%');
function effortShare(task, userId) {
    const shares = task.metadata?.effortShares;
    if (shares?.length && shares.some(share => share.userId === task.assigneeId)) {
        return (shares.find(share => share.userId === userId)?.percentage ?? 0) / 100;
    }
    return task.assigneeId === userId ? 1 : 0;
}
function isCancelled(task) {
    return /^(cancelled|canceled)$/i.test(task.metadata?.workflowStatus ?? "");
}
function scheduledEffort(task, actual, from, to, days) {
    const remaining = Math.max(0, (task.metadata?.estimatedHours ?? 0) - actual);
    if (task.status === Task_1.TaskStatus.DONE || isCancelled(task))
        return { hours: 0, unscheduled: 0, unknown: false };
    if (task.metadata?.estimatedHours === undefined)
        return { hours: 0, unscheduled: 0, unknown: true };
    if (!task.startDate || !task.dueDate)
        return { hours: 0, unscheduled: remaining, unknown: false };
    const start = new Date(task.startDate).toISOString().slice(0, 10), end = new Date(task.dueDate).toISOString().slice(0, 10);
    const total = (0, CapacityService_1.availableHours)(start, end, 1, days);
    const overlap = (0, CapacityService_1.availableHours)(start > from ? start : from, end < to ? end : to, 1, days);
    return { hours: total ? remaining * overlap / total : 0, unscheduled: total ? 0 : remaining, unknown: false };
}
function periodCapacity(from, to, hours, days, exceptions) {
    let total = 0;
    for (let day = new Date(from + 'T00:00:00Z'); day <= new Date(to + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + 1)) {
        if (!days.includes(day.getUTCDay()))
            continue;
        const date = day.toISOString().slice(0, 10);
        // Overlapping reservations consume capacity once, capped at the working day.
        total += Math.max(0, hours - exceptions.filter(e => e.starts <= date && e.ends >= date).reduce((n, e) => n + Number(e.hours), 0));
    }
    return total;
}
async function capacityException(actor, org, input) {
    const data = zod_1.z.object({ userId: zod_1.z.uuid().nullable(), from: zod_1.z.iso.date(), to: zod_1.z.iso.date(), hours: zod_1.z.number().min(0).max(24), reason: zod_1.z.string().trim().min(1).max(500) }).strict().refine(r => r.from <= r.to).parse(input);
    return data_source_1.AppDataSource.transaction(async (m) => {
        if (!(await (0, ProjectAccess_1.organizationAccess)(actor, org, m)).admin)
            throw new errorHandler_1.ApiError('Organization administrator required', 403);
        if (data.userId)
            await (0, ProjectAccess_1.organizationAccess)(data.userId, org, m);
        const [row] = await m.query('INSERT INTO capacity_exceptions(organization_id,user_id,starts,ends,hours,reason,actor) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *', [org, data.userId, data.from, data.to, data.hours, data.reason, actor]);
        await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$3,$4)', [org, data.userId || actor, actor, { exception: row }]);
        return row;
    });
}
async function saveThresholds(actor, org, input) {
    const thresholds = zod_1.z.object({ under: zod_1.z.number().min(0), near: zod_1.z.number(), over: zod_1.z.number().positive() }).strict().refine(t => t.under < t.near && t.near < t.over && t.over <= 1000).parse(input);
    return data_source_1.AppDataSource.transaction(async (m) => {
        if (!(await (0, ProjectAccess_1.organizationAccess)(actor, org, m)).admin)
            throw new errorHandler_1.ApiError('Organization administrator required', 403);
        await m.query('INSERT INTO workload_settings VALUES($1,$2) ON CONFLICT(organization_id) DO UPDATE SET thresholds=$2', [org, thresholds]);
        await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$2,$3)', [org, actor, { thresholds }]);
        return thresholds;
    });
}
async function workloadReport(actor, org, id, input) {
    const range = exports.periodSchema.parse(input), access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    const tasks = await (0, ProjectAccess_1.projectTasks)(access, actor);
    const managed = await data_source_1.AppDataSource.getRepository(Project_1.Project).createQueryBuilder('p').where('p."teamId"=:org', { org })
        .andWhere(`(:admin OR p."managerId"=:actor OR p."teamLeadId"=:actor OR EXISTS(SELECT 1 FROM project_members pm WHERE pm."projectId"=p.id AND pm."userId"=:actor AND pm.role IN ('PROJECT_MANAGER','TEAM_LEAD')))`, { admin: access.admin, actor }).getMany();
    const otherIds = managed.filter(p => p.id !== id).map(p => p.id);
    const otherTasks = otherIds.length ? await data_source_1.AppDataSource.manager.findBy(Task_1.Task, { projectId: (0, typeorm_1.In)(otherIds), isArchived: false }) : [];
    const allTasks = [...tasks, ...otherTasks.filter(t => !t.teamId || t.teamId === org)];
    const members = await data_source_1.AppDataSource.query(`SELECT u.id,u.name,coalesce(c.hours,(profile.details->>'workingHours')::numeric,8) AS hours,
  coalesce(c.days,CASE WHEN profile.details ? 'workingDays' THEN ARRAY(
   SELECT jsonb_array_elements_text(profile.details->'workingDays')::int) END,ARRAY[1,2,3,4,5]) AS days
  FROM project_members pm JOIN users u ON u.id=pm."userId"
  LEFT JOIN user_organizations employment ON employment."organizationId"=$2 AND employment."userId"=u.id
  LEFT JOIN organization_profiles profile ON profile.org_id=$2
  LEFT JOIN member_capacity c ON c.user_id=u.id AND c.organization_id=$2
  WHERE pm."projectId"=$1 AND u."isActive" AND employment."employmentStatus" IS DISTINCT FROM 'inactive'`, [id, org]);
    const exceptions = await data_source_1.AppDataSource.query('SELECT *,starts::text,ends::text FROM capacity_exceptions WHERE organization_id=$1 AND starts<=$3 AND ends>=$2', [org, range.from, range.to]);
    const [settings] = await data_source_1.AppDataSource.query('SELECT thresholds FROM workload_settings WHERE organization_id=$1', [org]);
    const thresholds = settings?.thresholds ?? { under: 60, near: 85, over: 100 };
    const logs = allTasks.length ? await data_source_1.AppDataSource.manager.findBy(Worklog_1.Worklog, { taskId: (0, typeorm_1.In)(allTasks.map(t => t.id)), autoGenerated: false }) : [];
    const actuals = new Map();
    for (const l of logs)
        if (l.taskId)
            actuals.set(l.taskId, (actuals.get(l.taskId) || 0) + Number(l.hours));
    const allocations = await data_source_1.AppDataSource.query('SELECT *,starts::text,ends::text FROM project_member_capacity WHERE project_id=$1 AND starts<=$3 AND ends>=$2', [id, range.from, range.to]);
    const rows = members.map((member) => {
        const assigned = allTasks.filter(t => effortShare(t, member.id) > 0);
        const calculated = assigned.map(t => {
            const scheduled = scheduledEffort(t, actuals.get(t.id) || 0, range.from, range.to, member.days), share = effortShare(t, member.id);
            return { task: t, ...scheduled, hours: scheduled.hours * share, unscheduled: scheduled.unscheduled * share };
        });
        const available = periodCapacity(range.from, range.to, Number(member.hours), member.days, exceptions.filter((e) => !e.user_id || e.user_id === member.id));
        let projectCapacity = 0;
        for (let day = new Date(range.from + 'T00:00:00Z'); day <= new Date(range.to + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + 1)) {
            const date = day.toISOString().slice(0, 10), allocation = allocations.find((a) => a.user_id === member.id && a.starts <= date && a.ends >= date);
            projectCapacity += periodCapacity(date, date, Number(member.hours), member.days, exceptions.filter((e) => !e.user_id || e.user_id === member.id)) * Number(allocation?.percentage ?? 100) / 100;
        }
        const projectHours = calculated.filter(t => tasks.some(p => p.id === t.task.id)).reduce((n, t) => n + t.hours, 0);
        const effort = calculated.reduce((n, t) => n + t.hours, 0), utilization = available ? effort / available * 100 : null;
        return { id: member.id, name: member.name, availableHours: available, assignedHours: effort, projectHours, projectCapacity, projectUtilization: projectCapacity ? projectHours / projectCapacity * 100 : null, utilization, overallocatedHours: Math.max(0, effort - available), status: utilization === null ? 'Unavailable' : utilization < thresholds.under ? 'Underallocated' : utilization <= thresholds.near ? 'Balanced' : utilization <= thresholds.over ? 'Near capacity' : 'Overallocated', unscheduledHours: calculated.reduce((n, t) => n + t.unscheduled, 0), unknownEstimates: calculated.filter(t => t.unknown).length, blockedHours: calculated.filter(t => t.task.metadata?.blocked).reduce((n, t) => n + t.hours, 0) };
    });
    return { range, thresholds, allocations, members: rows, unassigned: tasks.filter(t => !t.assigneeId && t.status !== Task_1.TaskStatus.DONE), tasks, exceptions: exceptions.filter((e) => access.admin || e.user_id === actor || !e.user_id), scope: 'Includes this project and other projects you manage in this organization. Inaccessible project allocations are excluded.' };
}
async function removeCapacityException(actor, org, id) {
    return data_source_1.AppDataSource.transaction(async (m) => {
        if (!(await (0, ProjectAccess_1.organizationAccess)(actor, org, m)).admin)
            throw new errorHandler_1.ApiError('Organization administrator required', 403);
        const rows = await m.query('DELETE FROM capacity_exceptions WHERE id=$1 AND organization_id=$2 RETURNING *', [id, org]);
        if (!rows.length)
            throw new errorHandler_1.ApiError('Reservation not found', 404);
        await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$3,$4)', [org, rows[0].user_id || actor, actor, { removed: rows[0] }]);
        return { removed: id };
    });
}
async function saveProjectCapacity(actor, org, id, input) {
    const data = zod_1.z.object({ userId: zod_1.z.uuid(), from: zod_1.z.iso.date(), to: zod_1.z.iso.date(), percentage: zod_1.z.number().min(0).max(100) }).strict().refine(r => r.from <= r.to).parse(input);
    return data_source_1.AppDataSource.transaction(async (m) => {
        await (0, ProjectWorkflow_1.lockProject)(m, id, org);
        const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org, m);
        if (!access.can('capacity'))
            throw new errorHandler_1.ApiError('Project capacity permission required', 403);
        if (!await m.findOneBy(ProjectMember_1.ProjectMember, { projectId: id, userId: data.userId }))
            throw new errorHandler_1.ApiError('Project member not found', 404);
        const overlap = await m.query('SELECT 1 FROM project_member_capacity WHERE project_id=$1 AND user_id=$2 AND starts<=$4 AND ends>=$3', [id, data.userId, data.from, data.to]);
        if (overlap.length)
            throw new errorHandler_1.ApiError('An allocation already covers this period; choose a non-overlapping period', 409);
        await m.query('INSERT INTO project_member_capacity(project_id,user_id,starts,ends,percentage,actor) VALUES($1,$2,$3,$4,$5,$6)', [id, data.userId, data.from, data.to, data.percentage, actor]);
        await m.query('INSERT INTO capacity_audit(organization_id,user_id,actor,settings) VALUES($1,$2,$3,$4)', [org, data.userId, actor, { projectId: id, ...data }]);
        return data;
    });
}
