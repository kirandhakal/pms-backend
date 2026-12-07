"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.planSchema = void 0;
exports.planningOptions = planningOptions;
exports.savePlan = savePlan;
exports.planningReport = planningReport;
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const errorHandler_1 = require("../middlewares/errorHandler");
const ProjectAccess_1 = require("./ProjectAccess");
const WorkflowStage_1 = require("../entities/WorkflowStage");
const note = zod_1.z.string().trim().max(4000).default("");
const label = zod_1.z.string().trim().min(1).max(100);
const method = zod_1.z.enum(["agile", "scrum", "waterfall", "kanban", "hybrid", "custom"]);
const stage = zod_1.z.object({ name: label, method: method.optional(), wipLimit: zod_1.z.number().int().positive().max(9999).optional(), approval: zod_1.z.boolean().default(false) });
exports.planSchema = zod_1.z.object({
    methodology: method, code: zod_1.z.string().trim().regex(/^[A-Za-z0-9_-]{1,40}$/).transform(s => s.toUpperCase()),
    objectives: note, deliverables: note, priority: zod_1.z.enum(["low", "normal", "high", "urgent"]).default("normal"),
    visibility: zod_1.z.enum(["project", "management"]).default("project"), budget: zod_1.z.number().nonnegative().finite().optional(),
    managerId: zod_1.z.uuid().optional(), stages: zod_1.z.array(stage).min(2).max(60),
    departmentIds: zod_1.z.array(zod_1.z.uuid()).max(100).default([]),
    teams: zod_1.z.array(zod_1.z.object({ id: zod_1.z.uuid(), responsibility: note, capacity: zod_1.z.number().nonnegative().max(100000),
        stages: zod_1.z.array(label).max(60), leaderId: zod_1.z.uuid().optional() })).max(100).default([]),
    resources: note, milestones: note, dependencies: note, kpiTargets: note, risks: note, assumptions: note, approvals: note,
    iterationDays: zod_1.z.number().int().min(1).max(365).optional(), sprintGoal: note, productOwnerId: zod_1.z.uuid().optional(), scrumMasterId: zod_1.z.uuid().optional()
}).superRefine((plan, ctx) => {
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
        data_source_1.AppDataSource.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 ORDER BY name", [org])
    ]);
    return { templates, departments, teams };
}
async function savePlan(m, project, plan, actor) {
    const org = project.teamId;
    const departments = await m.query('SELECT id,name FROM departments WHERE id=ANY($1::uuid[]) AND "organizationId"=$2 AND "isActive"', [plan.departmentIds, org]);
    const teams = await m.query('SELECT id,name FROM organization_workgroups WHERE id=ANY($1::uuid[]) AND org_id=$2', [plan.teams.map(t => t.id), org]);
    if (departments.length !== plan.departmentIds.length || teams.length !== plan.teams.length)
        throw new errorHandler_1.ApiError("Choose teams and departments from this organization.", 400);
    const config = { ...plan, departments, teams: plan.teams.map(t => ({ ...t, name: teams.find((r) => r.id === t.id).name })) };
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
