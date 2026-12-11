"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.employmentInput = void 0;
exports.employmentAdmin = employmentAdmin;
exports.activeEmployee = activeEmployee;
exports.assignmentPreview = assignmentPreview;
exports.scheduleEmployment = scheduleEmployment;
exports.applyScheduledEmployment = applyScheduledEmployment;
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const Department_1 = require("../entities/Department");
const UserOrganization_1 = require("../entities/UserOrganization");
const User_1 = require("../entities/User");
const errorHandler_1 = require("../middlewares/errorHandler");
const DepartmentService_1 = require("./DepartmentService");
const nullableName = (max) => zod_1.z.string().trim().min(1).max(max).nullable().optional();
const assignment = {
    reportingManagerId: zod_1.z.uuid().nullable().optional(),
};
exports.employmentInput = zod_1.z.discriminatedUnion("kind", [
    zod_1.z.object({ kind: zod_1.z.literal("transfer"), changes: zod_1.z.object({
            primaryDepartmentId: zod_1.z.uuid().nullable().optional(), ...assignment,
        }).strict(), keepAssignments: zod_1.z.literal(true) }),
    zod_1.z.object({ kind: zod_1.z.literal("promotion"), changes: zod_1.z.object({
            designation: nullableName(100), grade: nullableName(80), ...assignment,
        }).strict() }),
    zod_1.z.object({ kind: zod_1.z.literal("profile"), changes: zod_1.z.object({
            employeeIdentifier: nullableName(80),
        }).strict() }),
]).and(zod_1.z.object({ reason: zod_1.z.string().trim().min(1).max(500), effectiveAt: zod_1.z.iso.datetime({ offset: true }).optional() }))
    .refine(input => Object.keys(input.changes).length > 0, "Choose at least one change");
async function employmentAdmin(m, org, actor) {
    const membership = await m.findOneBy(UserOrganization_1.UserOrganization, { organizationId: org, userId: actor, employmentStatus: "active" });
    return membership && [UserOrganization_1.OrgMemberRole.ADMIN, UserOrganization_1.OrgMemberRole.OWNER].includes(membership.role)
        && await m.existsBy(User_1.User, { id: actor, isActive: true });
}
async function activeEmployee(m, org, userId) {
    const employee = await m.findOneBy(UserOrganization_1.UserOrganization, { organizationId: org, userId, employmentStatus: "active" });
    if (!employee || !await m.existsBy(User_1.User, { id: userId, isActive: true }))
        throw new errorHandler_1.ApiError("Active employee not found", 404);
    return employee;
}
async function assignmentPreview(m, org, userId) {
    const [teams, projects, tasks] = await Promise.all([
        m.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 AND $2=ANY(member_ids) ORDER BY name", [org, userId]),
        m.query(`SELECT p.id,p.name,pm.role FROM projects p JOIN project_members pm ON pm."projectId"=p.id
            WHERE p."teamId"=$1 AND pm."userId"=$2 ORDER BY p.name`, [org, userId]),
        m.query(`SELECT t.id,t.name FROM tasks t LEFT JOIN projects p ON p.id=t."projectId"
            WHERE (p."teamId"=$1 OR (t."projectId" IS NULL AND t."teamId"=$1)) AND t."assigneeId"=$2
            AND NOT t."isArchived" AND t.status <> 'Done' ORDER BY t.name`, [org, userId]),
    ]);
    return { teams, projects, tasks };
}
async function validateChanges(m, org, userId, changes) {
    if ("primaryDepartmentId" in changes && changes.primaryDepartmentId &&
        !await m.existsBy(Department_1.Department, { id: changes.primaryDepartmentId, organizationId: org, isActive: true })) {
        throw new errorHandler_1.ApiError("Choose an active department in this organization", 400);
    }
    const visited = new Set([userId]);
    let id = "reportingManagerId" in changes ? changes.reportingManagerId : null;
    while (id) {
        if (visited.has(id))
            throw new errorHandler_1.ApiError("Reporting manager would create a cycle", 400);
        visited.add(id);
        id = (await activeEmployee(m, org, id)).reportingManagerId;
    }
}
async function scheduleEmployment(org, userId, actor, input) {
    return data_source_1.AppDataSource.transaction(async (m) => {
        await (0, DepartmentService_1.lockOrganization)(m, org);
        if (!await employmentAdmin(m, org, actor))
            throw new errorHandler_1.ApiError("Organization administrator required", 403);
        const employee = await activeEmployee(m, org, userId);
        await validateChanges(m, org, userId, input.changes);
        const previous = Object.fromEntries(Object.keys(input.changes).map(key => [key, employee[key]]));
        const now = new Date();
        const effective = input.effectiveAt ? new Date(input.effectiveAt) : now;
        if (input.effectiveAt && effective < now)
            throw new errorHandler_1.ApiError("Choose a future date or apply immediately", 400);
        const status = effective > now ? "scheduled" : "applied";
        const [row] = await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,previous,changes)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [org, userId, actor, input.kind, input.reason, effective, status, previous, input.changes]);
        if (status === "applied")
            await m.update(UserOrganization_1.UserOrganization, employee.id, input.changes);
        return row;
    });
}
async function applyScheduledEmployment() {
    const pending = await data_source_1.AppDataSource.query("SELECT id,org_id FROM employment_changes WHERE status='scheduled' AND effective_at<=now() ORDER BY effective_at,id LIMIT 100");
    for (const { id, org_id: org } of pending) {
        await data_source_1.AppDataSource.transaction(async (m) => {
            await (0, DepartmentService_1.lockOrganization)(m, org);
            const [event] = await m.query("SELECT * FROM employment_changes WHERE id=$1 AND status='scheduled' FOR UPDATE", [id]);
            if (!event)
                return;
            try {
                if (!await employmentAdmin(m, org, event.actor_id))
                    throw new errorHandler_1.ApiError("Actor no longer authorized", 403);
                const employee = await activeEmployee(m, org, event.user_id);
                await validateChanges(m, org, event.user_id, event.changes);
                if (Object.entries(event.previous).some(([key, value]) => employee[key] !== value)) {
                    throw new errorHandler_1.ApiError("Employee assignment changed after scheduling", 409);
                }
                await m.update(UserOrganization_1.UserOrganization, employee.id, event.changes);
                await m.query("UPDATE employment_changes SET status='applied' WHERE id=$1", [id]);
            }
            catch (error) {
                if (!(error instanceof errorHandler_1.ApiError))
                    throw error;
                await m.query("UPDATE employment_changes SET status='conflict' WHERE id=$1", [id]);
            }
        });
    }
}
