"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultTaskStatuses = void 0;
exports.lockProject = lockProject;
exports.workflowVersion = workflowVersion;
exports.checkDependencies = checkDependencies;
exports.notifyStageMember = notifyStageMember;
exports.workflowView = workflowView;
exports.editWorkflow = editWorkflow;
exports.recordPhase = recordPhase;
exports.taskHistory = taskHistory;
const node_util_1 = require("node:util");
const NotificationService_1 = require("./NotificationService");
const crypto_1 = require("crypto");
const typeorm_1 = require("typeorm");
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const Task_1 = require("../entities/Task");
const TaskActivity_1 = require("../entities/TaskActivity");
const Project_1 = require("../entities/Project");
const ProjectMember_1 = require("../entities/ProjectMember");
const Workflow_1 = require("../entities/Workflow");
const WorkflowStage_1 = require("../entities/WorkflowStage");
const errorHandler_1 = require("../middlewares/errorHandler");
const ProjectAccess_1 = require("./ProjectAccess");
const ids = zod_1.z.array(zod_1.z.uuid()).max(100).refine(items => new Set(items).size === items.length, "Duplicate IDs");
const note = zod_1.z.string().trim().max(2000).default("");
const rules = zod_1.z.object({
    dependencies: ids.default([]), departments: ids.default([]), teams: ids.default([]),
    members: ids.default([]), roles: zod_1.z.array(zod_1.z.nativeEnum(ProjectMember_1.ProjectMemberRole)).max(20).default([]),
    optional: zod_1.z.boolean().default(false), parallel: zod_1.z.boolean().default(false),
    deadline: zod_1.z.iso.date().optional(), entry: note, exit: note, deliverables: note
}).strict();
const definition = zod_1.z.object({
    id: zod_1.z.uuid(), name: zod_1.z.string().trim().min(1).max(100), description: note,
    color: zod_1.z.string().regex(/^#[a-fA-F0-9]{6}$/), isDefault: zod_1.z.boolean(), isFinal: zod_1.z.boolean(),
    next: ids, rules: rules.default(() => rules.parse({})), approval: zod_1.z.boolean(),
    limit: zod_1.z.number().int().positive().max(9999).nullable()
}).strict();
const statusList = zod_1.z.array(zod_1.z.object({ name: zod_1.z.string().trim().min(1).max(60), category: zod_1.z.nativeEnum(Task_1.TaskStatus) }).strict()).min(1).max(30)
    .refine(items => new Set(items.map(s => s.name.toLowerCase())).size === items.length, "Choose unique task status names")
    .refine(items => Object.values(Task_1.TaskStatus).every(category => items.some(s => s.category === category)), "Include a task status for each progress category");
exports.defaultTaskStatuses = Object.values(Task_1.TaskStatus).map(category => ({ name: category, category }));
const edit = zod_1.z.object({
    version: zod_1.z.number().int().nonnegative(), statuses: statusList.optional(), stages: zod_1.z.array(definition).min(1).max(100),
    migrations: zod_1.z.record(zod_1.z.uuid(), zod_1.z.uuid()).default({}), confirmation: zod_1.z.string().optional()
}).strict();
function conflict(message) { throw new errorHandler_1.ApiError(message, 409); }
function invalid(message) { throw new errorHandler_1.ApiError(message, 400); }
async function lockProject(m, id, org) {
    await m.query('SELECT id FROM projects WHERE id=$1 AND "teamId"=$2 FOR UPDATE', [id, org]);
}
async function workflowVersion(m, id) {
    const [row] = await m.query("SELECT COALESCE(max(version),0) AS version FROM project_workflow_versions WHERE project_id=$1", [id]);
    return row.version;
}
async function checkDependencies(m, projectId, stage) {
    const ids = stage.settings?.rules?.dependencies || [];
    if (!ids.length)
        return;
    const rows = await m.query(`SELECT DISTINCT ON(stage_id) stage_id,state FROM project_phase_events
        WHERE project_id=$1 AND stage_id=ANY($2::uuid[]) ORDER BY stage_id,id DESC`, [projectId, ids]);
    if (ids.some(id => !rows.some((r) => r.stage_id === id && r.state === "complete")))
        conflict("Complete prerequisite phases first");
}
async function notifyStageMember(m, user, org, id, stage, title, body) {
    try {
        const access = await (0, ProjectAccess_1.projectAccess)(user, id, org, m);
        if ((await (0, ProjectAccess_1.visibleStages)(access, user, m)).some(s => s.id === stage))
            await (0, NotificationService_1.notifyUser)(user, "task.updated", title, body, m);
    }
    catch (error) {
        if (!(error instanceof errorHandler_1.ApiError) || ![403, 404].includes(error.statusCode))
            throw error;
    }
}
function configuration(workflow, stages) {
    return stages.map(s => ({
        id: s.id, name: s.name, description: s.description || "", color: s.color, isDefault: s.isDefault, isFinal: s.isFinal,
        next: workflow.transitions?.length || workflow.settings?.explicitTransitions
            ? (workflow.transitions || []).filter(t => t.fromStageId === s.id && stages.some(x => x.id === t.toStageId)).map(t => t.toStageId)
            : stages.filter(x => x.id !== s.id && (workflow.settings?.allowBackwardTransition !== false || x.order >= s.order)).map(x => x.id),
        rules: rules.parse(s.settings?.rules || {}), approval: !!s.settings?.requireApproval, limit: s.settings?.maxWipLimit ?? null
    }));
}
async function workflowView(user, org, id) {
    return data_source_1.AppDataSource.transaction("REPEATABLE READ", async (m) => {
        const access = await (0, ProjectAccess_1.projectAccess)(user, id, org, m);
        const stages = await (0, ProjectAccess_1.visibleStages)(access, user, m);
        const workflow = access.project.workflowId && await m.findOneBy(Workflow_1.Workflow, { id: access.project.workflowId });
        if (!workflow)
            throw new errorHandler_1.ApiError("Project has no configured workflow", 404);
        const [plan] = await m.query("SELECT methodology FROM project_plans WHERE project_id=$1", [id]);
        const version = await workflowVersion(m, id);
        const events = await m.query("SELECT * FROM project_phase_events WHERE project_id=$1 AND ($3::boolean OR stage_id=ANY($2::uuid[])) ORDER BY id DESC", [id, stages.map(s => s.id), access.can("workflow")]);
        const versions = access.can("workflow") ? await m.query("SELECT version,recorded_at,actor FROM project_workflow_versions WHERE project_id=$1 ORDER BY version DESC", [id]) : [];
        const departments = access.can("workflow") ? await m.query('SELECT id,name FROM departments WHERE "organizationId"=$1 AND "isActive" ORDER BY name', [org]) : [];
        const teams = access.can("workflow") ? await m.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 AND archived_at IS NULL ORDER BY name", [org]) : [];
        const approvals = await m.query("SELECT stage_id FROM project_phase_approvals WHERE stage_id=ANY($1::uuid[])", [stages.map(s => s.id)]);
        return { version, statuses: workflow.settings?.taskStatuses || exports.defaultTaskStatuses, methodology: plan?.methodology, stages: configuration(workflow, stages), events, versions, departments, teams, approvals: approvals.map((a) => a.stage_id) };
    });
}
function validateGraph(stages) {
    const byId = new Map(stages.map(s => [s.id, s]));
    if (byId.size !== stages.length || new Set(stages.map(s => s.name.toLowerCase())).size !== stages.length)
        invalid("Stages need unique IDs and names");
    if (stages.filter(s => s.isDefault).length !== 1 || !stages.some(s => s.isFinal))
        invalid("Choose one initial stage and at least one final stage");
    const visited = new Set(), visiting = new Set();
    function visit(id) {
        if (visiting.has(id))
            invalid("Phase dependencies form a cycle");
        if (visited.has(id))
            return;
        visiting.add(id);
        const stage = byId.get(id);
        for (const dep of stage.rules.dependencies) {
            if (!byId.has(dep))
                invalid("Unknown phase dependency");
            visit(dep);
        }
        if (!stage.rules.parallel)
            for (const prior of stages.slice(0, stages.indexOf(stage)))
                if (!prior.rules.optional && !prior.rules.parallel)
                    visit(prior.id);
        visiting.delete(id);
        visited.add(id);
    }
    for (const stage of stages) {
        if (stage.next.some(id => !byId.has(id) || id === stage.id))
            invalid("Choose transitions within this workflow");
        visit(stage.id);
    }
}
async function snapshotVersion(m, id, wid, org, version, user, config, statuses) {
    await m.query(`INSERT INTO project_workflow_versions(project_id,version,actor,config,statuses,metrics)
        SELECT $1,$2,$3,$4,$5,coalesce(jsonb_agg(to_jsonb(counts) ORDER BY counts.position),'[]') FROM (
            SELECT s.id,s.name,s."order" AS position,count(t.id) AS tasks,
                count(t.id) FILTER(WHERE t.status='Done') AS done,
                count(t.id) FILTER(WHERE t.metadata->>'blocked'='true') AS blocked
            FROM workflow_stages s LEFT JOIN tasks t ON t."stageId"=s.id AND NOT t."isArchived"
                AND (t."projectId"=$1 OR (t."projectId" IS NULL AND t."workflowId"=$6))
                AND (t."teamId" IS NULL OR t."teamId"=$7)
            WHERE s."workflowId"=$6 AND s."isActive" GROUP BY s.id
        ) counts ON CONFLICT DO NOTHING`, [id, version, user, JSON.stringify(config), JSON.stringify(statuses), wid, org]);
}
async function editWorkflow(user, org, id, input, preview) {
    const data = edit.parse(input);
    validateGraph(data.stages);
    return data_source_1.AppDataSource.transaction(async (m) => {
        await lockProject(m, id, org);
        const a = await (0, ProjectAccess_1.projectAccess)(user, id, org, m);
        if (!a.can("workflow"))
            throw new errorHandler_1.ApiError("Project manager required", 403);
        const wid = a.project.workflowId;
        if (!wid || await m.countBy(Project_1.Project, { workflowId: wid }) !== 1)
            conflict("Editing requires an independent project workflow");
        const workflow = await m.findOneByOrFail(Workflow_1.Workflow, { id: wid });
        const previousStatuses = workflow.settings?.taskStatuses || exports.defaultTaskStatuses;
        const statuses = data.statuses || previousStatuses;
        const changedStatuses = previousStatuses.filter(s => !statuses.some(t => t.name === s.name && t.category === s.category));
        if (changedStatuses.length) {
            const [used] = await m.query(`SELECT 1 FROM tasks WHERE ("projectId"=$1 OR ("projectId" IS NULL AND "workflowId"=$2))
                AND NOT "isArchived" AND coalesce(metadata->>'workflowStatus',status::text)=ANY($3::text[]) LIMIT 1`, [id, wid, changedStatuses.map(s => s.name)]);
            if (used)
                conflict("Move tasks using this status before removing or reclassifying it");
        }
        const original = await (0, ProjectAccess_1.visibleStages)(a, user, m);
        const before = configuration(workflow, original);
        const version = await workflowVersion(m, id);
        if (version !== data.version)
            conflict("Workflow changed. Reload the editor.");
        const proposed = new Set(data.stages.map(s => s.id));
        const removed = original.filter(s => !proposed.has(s.id)).map(s => s.id);
        const newIds = data.stages.filter(s => !original.some(o => o.id === s.id)).map(s => s.id);
        if (newIds.length && await m.countBy(WorkflowStage_1.WorkflowStage, { id: (0, typeorm_1.In)(newIds) }))
            invalid("Stage ID already exists");
        const members = await m.findBy(ProjectMember_1.ProjectMember, { projectId: id });
        const depts = await m.query('SELECT id FROM departments WHERE "organizationId"=$1 AND "isActive"', [org]);
        const teams = await m.query("SELECT id FROM organization_workgroups WHERE org_id=$1 AND archived_at IS NULL", [org]);
        for (const stage of data.stages) {
            if (stage.rules.members.some(u => !members.some(v => v.userId === u)) ||
                stage.rules.departments.some(d => !depts.some((v) => v.id === d)) ||
                stage.rules.teams.some(t => !teams.some((v) => v.id === t)))
                invalid("Responsibility must belong to this project or organization");
        }
        for (const [source, target] of Object.entries(data.migrations))
            if (!removed.includes(source) || !proposed.has(target))
                invalid("Choose an active destination for each archived stage");
        const changed = original.filter((s, index) => removed.includes(s.id) || !(0, node_util_1.isDeepStrictEqual)(before[index], data.stages[index])).map(s => s.id);
        const affected = await m.query(`SELECT id,name,"stageId" AS stage FROM tasks
            WHERE "stageId"=ANY($1::uuid[]) AND NOT "isArchived"
            AND ("projectId"=$2 OR ("projectId" IS NULL AND "workflowId"=$3))
            AND ("teamId" IS NULL OR "teamId"=$4) ORDER BY id FOR UPDATE`, [changed, id, wid, org]);
        if (affected.some(t => removed.includes(t.stage) && !data.migrations[t.stage]))
            invalid("Reassign active tasks before archiving their stage");
        if (removed.length) {
            const [active] = await m.query(`SELECT 1 FROM (SELECT DISTINCT ON(stage_id) state FROM project_phase_events
                WHERE project_id=$1 AND stage_id=ANY($2::uuid[]) ORDER BY stage_id,id DESC) states WHERE state='active'`, [id, removed]);
            if (active)
                conflict("Complete the active phase before archiving it");
            const [unscoped] = await m.query(`SELECT id FROM tasks WHERE "stageId"=ANY($1::uuid[]) AND NOT "isArchived"
                AND NOT (id=ANY($2::uuid[])) LIMIT 1`, [removed, affected.map(t => t.id)]);
            if (unscoped)
                conflict("Resolve inconsistent task ownership before archiving");
        }
        const counts = await m.query(`SELECT "stageId" AS stage,count(*)::int AS total FROM tasks
            WHERE "stageId"=ANY($1::uuid[]) AND NOT "isArchived" GROUP BY "stageId"`, [data.stages.filter(s => s.limit !== null).map(s => s.id)]);
        for (const stage of data.stages) {
            const incoming = affected.filter(t => data.migrations[t.stage] === stage.id).length;
            const current = counts.find(c => c.stage === stage.id)?.total || 0;
            if (stage.limit !== null && current + incoming > stage.limit)
                conflict("Stage work-in-progress limit would be exceeded");
        }
        const token = (0, crypto_1.createHash)("sha256").update(JSON.stringify([id, version, data.stages, statuses, data.migrations, affected])).digest("hex");
        if (preview)
            return { affected, removed, confirmation: token };
        if (removed.length && data.confirmation !== token)
            conflict("Preview and confirm the current archive and task assignments");
        if (version === 0)
            await snapshotVersion(m, id, wid, org, version, user, before, previousStatuses);
        for (const [order, stage] of data.stages.entries()) {
            const previous = original.find(s => s.id === stage.id);
            const settings = { ...previous?.settings, rules: stage.rules, requireApproval: stage.approval, maxWipLimit: stage.limit ?? undefined };
            const record = m.create(WorkflowStage_1.WorkflowStage, { ...previous, id: stage.id, workflowId: wid, name: stage.name, color: stage.color, description: stage.description, order, isDefault: stage.isDefault, isFinal: stage.isFinal, settings });
            if (previous)
                await m.save(record);
            else
                await m.insert(WorkflowStage_1.WorkflowStage, record);
            if (previous && (previous.settings?.requireApproval !== stage.approval || !(0, node_util_1.isDeepStrictEqual)(before.find(s => s.id === stage.id)?.rules, stage.rules)))
                await m.query("DELETE FROM project_phase_approvals WHERE stage_id=$1", [stage.id]);
        }
        for (const [source, target] of Object.entries(data.migrations)) {
            await m.query(`INSERT INTO task_activities("taskId","userId",type,description,details)
                SELECT id,$2,'stage_changed','Workflow migration',jsonb_build_object('fromStageId',$1::text,'toStageId',$3::text,'fromStageName',$4::text,'toStageName',$5::text,'workflowVersion',$6::int,'rework',false,'elapsedSeconds',greatest(0,extract(epoch FROM now()-coalesce((SELECT max(a."createdAt") FROM task_activities a WHERE a."taskId"=tasks.id AND a.type='stage_changed'),tasks."createdAt"))))
                FROM tasks WHERE "stageId"=$1::uuid AND NOT "isArchived"`, [source, user, target, original.find(s => s.id === source).name, data.stages.find(s => s.id === target).name, version + 1]);
            await m.query('UPDATE tasks SET "stageId"=$2 WHERE "stageId"=$1 AND NOT "isArchived"', [source, target]);
        }
        if (removed.length)
            await m.update(WorkflowStage_1.WorkflowStage, { id: (0, typeorm_1.In)(removed) }, { isActive: false, isDefault: false });
        workflow.transitions = data.stages.flatMap(s => s.next.map(toStageId => ({ fromStageId: s.id, toStageId })));
        workflow.settings = { ...workflow.settings, explicitTransitions: true, taskStatuses: statuses };
        await m.save(workflow);
        await snapshotVersion(m, id, wid, org, version + 1, user, data.stages, statuses);
        return { version: version + 1 };
    });
}
async function recordPhase(user, org, id, input) {
    const data = zod_1.z.object({ stage: zod_1.z.uuid(), state: zod_1.z.enum(["active", "complete"]), version: zod_1.z.number().int(), evidence: note }).strict().parse(input);
    return data_source_1.AppDataSource.transaction(async (m) => {
        await lockProject(m, id, org);
        const a = await (0, ProjectAccess_1.projectAccess)(user, id, org, m);
        if (!a.can("approvals"))
            throw new errorHandler_1.ApiError("Project manager required", 403);
        const stages = await (0, ProjectAccess_1.visibleStages)(a, user, m), stage = stages.find(s => s.id === data.stage);
        if (!stage)
            throw new errorHandler_1.ApiError("Phase not found", 404);
        const version = await workflowVersion(m, id);
        if (version !== data.version)
            conflict("Reload the updated workflow");
        const history = await m.query("SELECT DISTINCT ON(stage_id) stage_id,state,recorded_at FROM project_phase_events WHERE project_id=$1 ORDER BY stage_id,id DESC", [id]);
        const previous = history.find(h => h.stage_id === stage.id);
        if (previous?.state === data.state || (data.state === "complete" && previous?.state !== "active"))
            conflict("Invalid phase state change");
        const r = stage.settings?.rules;
        if (data.state === "active") {
            const required = new Set(r?.dependencies || []);
            if (!r?.parallel)
                for (const s of stages.filter(s => s.order < stage.order && !s.settings?.rules?.optional && !s.settings?.rules?.parallel))
                    required.add(s.id);
            if ([...required].some(dep => !history.some(h => h.stage_id === dep && h.state === "complete")))
                conflict("Complete prerequisite phases first");
        }
        if ((data.state === "active" ? r?.entry : r?.exit || r?.deliverables) && !data.evidence)
            invalid("Record evidence for the phase conditions and deliverables");
        if (data.state === "complete" && stage.settings?.requireApproval && !(await m.query("SELECT 1 FROM project_phase_approvals WHERE stage_id=$1", [stage.id])).length)
            conflict("Phase approval required");
        if (data.state === "active")
            await m.query("DELETE FROM project_phase_approvals WHERE stage_id=$1", [stage.id]);
        await m.query(`INSERT INTO project_phase_events(project_id,stage_id,stage_name,version,actor,state,evidence,elapsed_seconds)
            VALUES($1,$2,$3,$4,$5,$6,$7,extract(epoch FROM clock_timestamp()-$8::timestamptz))`, [id, stage.id, stage.name, version, user, data.state, data.evidence, previous?.recorded_at ?? null]);
        const completed = new Set(history.filter(h => h.state === "complete").map(h => h.stage_id));
        if (data.state === "complete")
            completed.add(stage.id);
        else
            completed.delete(stage.id);
        const required = stages.filter(s => !s.settings?.rules?.optional);
        const finished = required.length > 0 && required.every(s => completed.has(s.id));
        await m.query("UPDATE projects SET status=$1 WHERE id=$2", [finished ? "completed" : "active", id]);
        for (const recipient of new Set([a.project.managerId, ...(r?.members || [])])) {
            if (recipient !== user)
                await notifyStageMember(m, recipient, org, id, stage.id, "Project phase changed", stage.name + " · " + data.state);
        }
        return { state: data.state };
    });
}
async function taskHistory(user, org, project, taskId) {
    const a = await (0, ProjectAccess_1.projectAccess)(user, project, org);
    if (!(await (0, ProjectAccess_1.projectTasks)(a, user)).some(t => t.id === taskId))
        throw new errorHandler_1.ApiError("Task not found", 404);
    const events = await data_source_1.AppDataSource.manager.find(TaskActivity_1.TaskActivity, { where: { taskId }, order: { createdAt: "DESC" } });
    const stages = new Set((await (0, ProjectAccess_1.visibleStages)(a, user)).map(s => s.id));
    return events.filter(e => [TaskActivity_1.TaskActivityType.STAGE_CHANGED, TaskActivity_1.TaskActivityType.COMPLETED, TaskActivity_1.TaskActivityType.REOPENED].includes(e.type) || e.details?.fieldName === "status")
        .filter(e => a.manage || (!e.details?.fromStageId || stages.has(e.details.fromStageId)) && (!e.details?.toStageId || stages.has(e.details.toStageId)));
}
