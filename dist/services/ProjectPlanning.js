"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.planSchema = void 0;
exports.planningOptions = planningOptions;
exports.savePlan = savePlan;
exports.planningReport = planningReport;
exports.iterations = iterations;
exports.updateIteration = updateIteration;
exports.flowReport = flowReport;
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const errorHandler_1 = require("../middlewares/errorHandler");
const ProjectAccess_1 = require("./ProjectAccess");
const ProjectMember_1 = require("../entities/ProjectMember");
const WorkflowStage_1 = require("../entities/WorkflowStage");
const note = zod_1.z.string().trim().max(4000).default("");
const label = zod_1.z.string().trim().min(1).max(100);
const method = zod_1.z.enum(["agile", "scrum", "waterfall", "kanban", "hybrid", "custom"]);
const stage = zod_1.z.object({ name: label, plannedEnd: zod_1.z.iso.date().optional(), deliverable: note, method: method.optional(), wipLimit: zod_1.z.number().int().positive().max(9999).optional(), approval: zod_1.z.boolean().default(false) });
exports.planSchema = zod_1.z.object({
    methodology: method, code: zod_1.z.string().trim().regex(/^[A-Za-z0-9_-]{1,40}$/).transform(s => s.toUpperCase()),
    objectives: note, deliverables: note, priority: zod_1.z.enum(["low", "normal", "high", "urgent"]).default("normal"),
    visibility: zod_1.z.enum(["project", "management"]).default("project"), budget: zod_1.z.number().nonnegative().finite().optional(),
    managerId: zod_1.z.uuid().optional(), stages: zod_1.z.array(stage).min(2).max(60),
    departmentIds: zod_1.z.array(zod_1.z.uuid()).max(100).default([]),
    teams: zod_1.z.array(zod_1.z.object({ id: zod_1.z.uuid().optional(), name: label.optional(), responsibility: note, capacity: zod_1.z.number().nonnegative().max(100000),
        stages: zod_1.z.array(label).max(60), leaderId: zod_1.z.uuid().optional() })).max(100).default([]),
    resources: note, milestones: note, dependencies: note, kpiTargets: note, risks: note, assumptions: note, approvals: note,
    iterationDays: zod_1.z.number().int().min(1).max(365).optional(), sprintGoal: note, productOwnerId: zod_1.z.uuid().optional(), scrumMasterId: zod_1.z.uuid().optional()
}).superRefine((plan, ctx) => {
    if (plan.teams.some(t => !t.id && !t.name))
        ctx.addIssue({ code: "custom", message: "Give each project-specific team a name." });
    const names = new Set(plan.stages.map(s => s.name.toLowerCase()));
    if (names.size !== plan.stages.length || plan.teams.some(t => t.stages.some(s => !names.has(s.toLowerCase()))))
        ctx.addIssue({ code: "custom", message: "Stage names must be unique and team assignments must reference a planned stage." });
    if (plan.methodology === "hybrid" && plan.stages.some(s => !s.method || s.method === "hybrid"))
        ctx.addIssue({ code: "custom", message: "Choose a working method for every hybrid phase." });
});
async function planningOptions(user, org) {
    if (!(await (0, ProjectAccess_1.organizationAccess)(user, org)).admin)
        throw new errorHandler_1.ApiError("Organization administrator required", 403);
    const [templates, departments, teams] = await Promise.all([
        data_source_1.AppDataSource.query("SELECT * FROM project_methodologies ORDER BY name"),
        data_source_1.AppDataSource.query('SELECT id,name FROM departments WHERE "organizationId"=$1 AND "isActive" ORDER BY name', [org]),
        data_source_1.AppDataSource.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 AND archived_at IS NULL ORDER BY name", [org])
    ]);
    return { templates, departments, teams };
}
async function savePlan(m, project, plan, actor) {
    const org = project.teamId;
    const departments = await m.query('SELECT id,name FROM departments WHERE id=ANY($1::uuid[]) AND "organizationId"=$2 AND "isActive"', [plan.departmentIds, org]);
    const existingIds = plan.teams.flatMap(t => t.id ? [t.id] : []);
    const teams = await m.query("SELECT id,name,member_ids FROM organization_workgroups WHERE id=ANY($1::uuid[]) AND org_id=$2 AND archived_at IS NULL", [existingIds, org]);
    if (departments.length !== plan.departmentIds.length || teams.length !== existingIds.length)
        throw new errorHandler_1.ApiError("Choose teams and departments from this organization.", 400);
    const people = [...new Set(teams.flatMap((t) => t.member_ids))];
    if (people.length) {
        const valid = await m.query('SELECT "userId" AS id FROM user_organizations WHERE "organizationId"=$1 AND "userId"=ANY($2::uuid[])', [org, people]);
        if (valid.length)
            await m.createQueryBuilder().insert().into(ProjectMember_1.ProjectMember).values(valid.map((u) => ({ projectId: project.id, userId: u.id, role: ProjectMember_1.ProjectMemberRole.MEMBER }))).orIgnore().execute();
    }
    const config = { ...plan, departments, teams: plan.teams.map(t => ({ ...t, name: t.id ? teams.find((r) => r.id === t.id).name : t.name })) };
    const inserted = await m.query("INSERT INTO project_plans VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING project_id", [project.id, org, plan.code, plan.methodology, config]);
    if (!inserted.length)
        throw new errorHandler_1.ApiError("Project code is already used in this organization.", 409);
    await snapshot(m, project, config, actor, "");
}
async function snapshot(m, project, config, actor, notes) {
    const stages = await m.find(WorkflowStage_1.WorkflowStage, { where: { workflowId: project.workflowId, isActive: true }, order: { order: "ASC" } });
    const stakeholders = await m.query('SELECT u.name,pm.role FROM project_members pm JOIN users u ON u.id=pm."userId" WHERE pm."projectId"=$1 ORDER BY u.name', [project.id]);
    const content = { ...config, name: project.name, description: project.description, startDate: project.startDate, endDate: project.endDate, stakeholders, workflow: stages.map(s => s.name), notes };
    const [report] = await m.query(`INSERT INTO project_planning_reports(project_id,version,generated_by,content)
        SELECT $1,coalesce(max(version),0)+1,$2,$3 FROM project_planning_reports WHERE project_id=$1 RETURNING version,generated_at,content`, [project.id, actor, content]);
    return report;
}
async function planningReport(user, org, id, notes) {
    return data_source_1.AppDataSource.transaction(async (m) => {
        const access = await (0, ProjectAccess_1.projectAccess)(user, id, org, m);
        const [plan] = await m.query("SELECT config FROM project_plans WHERE project_id=$1" + (notes === undefined ? "" : " FOR UPDATE"), [id]);
        if (!plan)
            return null;
        if (!access.manage && plan.config.visibility === "management")
            throw new errorHandler_1.ApiError("Management access required", 403);
        if (notes === undefined) {
            const [report] = await m.query("SELECT version,generated_at,content FROM project_planning_reports WHERE project_id=$1 ORDER BY version DESC LIMIT 1", [id]);
            return report;
        }
        if (!access.manageMembers)
            throw new errorHandler_1.ApiError("Project manager required", 403);
        return snapshot(m, access.project, plan.config, user, zod_1.z.string().max(10000).parse(notes));
    });
}
async function iterationAccess(user, org, id) {
    const access = await (0, ProjectAccess_1.projectAccess)(user, id, org);
    if (!access.manage)
        throw new errorHandler_1.ApiError("Project management access required", 403);
    const [plan] = await data_source_1.AppDataSource.query("SELECT methodology,config FROM project_plans WHERE project_id=$1", [id]);
    if (!plan || !["agile", "scrum"].includes(plan.methodology) && !plan.config.stages.some((s) => s.method === "scrum" || s.method === "agile"))
        throw new errorHandler_1.ApiError("This project does not use iterations", 400);
}
async function iterations(user, org, id) {
    await iterationAccess(user, org, id);
    const [items, events] = await Promise.all([
        data_source_1.AppDataSource.query("SELECT * FROM project_iterations WHERE project_id=$1 ORDER BY starts,id", [id]),
        data_source_1.AppDataSource.query("SELECT e.* FROM iteration_events e JOIN project_iterations i ON i.id=e.iteration_id WHERE i.project_id=$1 ORDER BY recorded_at,e.id", [id])
    ]);
    return items.map((item) => {
        const latest = new Map();
        const history = [];
        let total = 0, completed = 0;
        for (const e of events.filter((event) => event.iteration_id === item.id)) {
            const old = latest.get(e.task_id);
            total += e.points - (old?.points ?? 0);
            completed += (e.done ? e.points : 0) - (old?.done ? old.points : 0);
            latest.set(e.task_id, e);
            history.push({ at: e.recorded_at, completed, remaining: total - completed });
        }
        return { ...item, total, completed, velocity: item.closed_at ? completed : null, history };
    });
}
const date = zod_1.z.iso.date();
async function updateIteration(user, org, id, input) {
    await iterationAccess(user, org, id);
    const data = zod_1.z.discriminatedUnion("action", [
        zod_1.z.object({ action: zod_1.z.literal("create"), name: label, goal: note, starts: date, ends: date }),
        zod_1.z.object({ action: zod_1.z.literal("assign"), iteration: zod_1.z.uuid(), task: zod_1.z.uuid(), points: zod_1.z.number().int().min(0).max(1000) }),
        zod_1.z.object({ action: zod_1.z.literal("close"), iteration: zod_1.z.uuid(), review: note, retrospective: note })
    ]).parse(input);
    return data_source_1.AppDataSource.transaction(async (m) => {
        if (data.action === "create") {
            if (data.ends < data.starts)
                throw new errorHandler_1.ApiError("End date precedes start date", 400);
            await m.query("INSERT INTO project_iterations(project_id,name,goal,starts,ends) VALUES($1,$2,$3,$4,$5)", [id, data.name, data.goal, data.starts, data.ends]);
            return;
        }
        const [iteration] = await m.query("SELECT closed_at FROM project_iterations WHERE id=$1 AND project_id=$2 FOR UPDATE", [data.iteration, id]);
        if (!iteration)
            throw new errorHandler_1.ApiError("Iteration not found", 404);
        if (iteration.closed_at)
            throw new errorHandler_1.ApiError("Iteration already closed", 409);
        if (data.action === "close") {
            await m.query("UPDATE project_iterations SET closed_at=now(),review=$2,retrospective=$3 WHERE id=$1", [data.iteration, data.review, data.retrospective]);
            return;
        }
        const [task] = await m.query('SELECT id FROM tasks WHERE id=$1 AND "projectId"=$2 AND NOT "isArchived" FOR UPDATE', [data.task, id]);
        if (!task)
            throw new errorHandler_1.ApiError("Project task not found", 404);
        await m.query("INSERT INTO iteration_tasks VALUES($1,$2,$3) ON CONFLICT(iteration_id,task_id) DO UPDATE SET points=excluded.points", [data.iteration, data.task, data.points]);
    });
}
async function flowReport(user, org, id) {
    const access = await (0, ProjectAccess_1.projectAccess)(user, id, org);
    if (!access.manage)
        throw new errorHandler_1.ApiError("Management access required", 403);
    const [metrics] = await data_source_1.AppDataSource.query(`WITH completed AS (
        SELECT t.id,t."createdAt",t."completedAt",
            (SELECT min(a."createdAt") FROM task_activities a JOIN workflow_stages s ON s.id::text=a.details->>'toStageId'
             WHERE a."taskId"=t.id AND NOT s."isFinal" AND NOT s."isDefault") AS started
        FROM tasks t WHERE t."projectId"=$1 AND NOT t."isArchived" AND t.status='Done' AND t."completedAt" >= now()-interval '30 days')
        SELECT count(*)::integer AS throughput,avg(extract(epoch FROM ("completedAt"-"createdAt"))/86400)::float AS lead,
        avg(extract(epoch FROM ("completedAt"-started))/86400) FILTER(WHERE started<="completedAt")::float AS cycle FROM completed`, [id]);
    const blocked = await data_source_1.AppDataSource.query(`SELECT id,name FROM tasks WHERE "projectId"=$1 AND NOT "isArchived" AND metadata->>'blocked'='true' ORDER BY name`, [id]);
    return { ...metrics, blocked };
}
