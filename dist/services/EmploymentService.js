"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.employmentInput = void 0;
exports.employmentPermission = employmentPermission;
exports.activeEmployee = activeEmployee;
exports.assignmentPreview = assignmentPreview;
exports.recordTeamChange = recordTeamChange;
exports.scheduleEmployment = scheduleEmployment;
exports.applyScheduledEmployment = applyScheduledEmployment;
exports.setEmploymentStatus = setEmploymentStatus;
const access_1 = require("../constants/access");
const OrganizationGrants_1 = require("./OrganizationGrants");
const node_crypto_1 = require("node:crypto");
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
            teamIds: zod_1.z.array(zod_1.z.uuid()).max(100).refine(ids => new Set(ids).size === ids.length).optional(),
        }).strict(), keepAssignments: zod_1.z.literal(true), assignmentVersion: zod_1.z.string().regex(/^[0-9a-f]{64}$/) }),
    zod_1.z.object({ kind: zod_1.z.literal("promotion"), changes: zod_1.z.object({
            designation: nullableName(100), grade: nullableName(80), ...assignment,
            role: zod_1.z.enum([UserOrganization_1.OrgMemberRole.ADMIN, UserOrganization_1.OrgMemberRole.MEMBER, UserOrganization_1.OrgMemberRole.GUEST]).optional(),
        }).strict() }),
    zod_1.z.object({ kind: zod_1.z.literal("profile"), changes: zod_1.z.object({
            employeeIdentifier: nullableName(80),
        }).strict() }),
]).and(zod_1.z.object({ reason: zod_1.z.string().trim().min(1).max(500), effectiveAt: zod_1.z.iso.datetime({ offset: true }).optional() }))
    .refine(input => Object.keys(input.changes).length > 0, "Choose at least one change");
function employmentPermission(kind) {
    return kind === "transfer" ? access_1.PermissionKey.EMPLOYEE_TRANSFER : kind === "promotion" ? access_1.PermissionKey.EMPLOYEE_PROMOTE : access_1.PermissionKey.MEMBER_MANAGE;
}
async function employmentAllowed(m, org, actor, permission) {
    const membership = await m.findOneBy(UserOrganization_1.UserOrganization, { organizationId: org, userId: actor, employmentStatus: "active" });
    return membership && await m.existsBy(User_1.User, { id: actor, isActive: true }) &&
        (0, OrganizationGrants_1.orgCan)(membership.role, await (0, OrganizationGrants_1.organizationGrants)(m, org, actor), permission);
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
        m.query(`SELECT t.id,t.name,t."projectId" FROM tasks t LEFT JOIN projects p ON p.id=t."projectId"
            WHERE (p."teamId"=$1 OR (t."projectId" IS NULL AND t."teamId"=$1)) AND (t."assigneeId"=$2 OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(t.metadata->'effortShares','[]')) share
                WHERE share->>'userId'=$2::text))
            AND NOT t."isArchived" AND t.status <> 'Done' ORDER BY t.name`, [org, userId]),
    ]);
    const version = (0, node_crypto_1.createHash)("sha256").update(JSON.stringify([teams, projects, tasks].map(rows => rows.map((row) => [row.id, row.role ?? null]).sort((a, b) => a[0].localeCompare(b[0]))))).digest("hex");
    return { teams, projects, tasks, version };
}
async function existingValues(m, employee, changes) {
    const { teamIds, ...fields } = changes;
    const values = Object.fromEntries(Object.keys(fields).map(key => [key, employee[key]]));
    if (teamIds) {
        const teams = await m.query("SELECT id FROM organization_workgroups WHERE org_id=$1 AND $2=ANY(member_ids) ORDER BY id", [employee.organizationId, employee.userId]);
        values.teamIds = teams.map(team => team.id);
    }
    return values;
}
async function validateChanges(m, org, employee, actor, changes) {
    const userId = employee.userId;
    if ("role" in changes && changes.role) {
        const grant = await activeEmployee(m, org, actor);
        if (grant.role !== UserOrganization_1.OrgMemberRole.OWNER || employee.role === UserOrganization_1.OrgMemberRole.OWNER) {
            throw new errorHandler_1.ApiError("Only an owner may assign a role to a non-owner", 403);
        }
    }
    if ("teamIds" in changes && changes.teamIds) {
        const teams = await m.query("SELECT id FROM organization_workgroups WHERE org_id=$1 AND id=ANY($2::uuid[])", [org, changes.teamIds]);
        if (teams.length !== changes.teamIds.length)
            throw new errorHandler_1.ApiError("Choose teams in this organization", 400);
        const [leadership] = await m.query("SELECT 1 FROM organization_workgroups WHERE org_id=$1 AND leader_id=$2 AND NOT(id=ANY($3::uuid[]))", [org, userId, changes.teamIds]);
        if (leadership)
            throw new errorHandler_1.ApiError("Assign another leader before removing this employee from their team", 409);
    }
    if ("employeeIdentifier" in changes && changes.employeeIdentifier) {
        const [duplicate] = await m.query(`SELECT 1 FROM user_organizations WHERE "organizationId"=$1
            AND "userId"<>$2 AND lower("employeeIdentifier")=lower($3)`, [org, userId, changes.employeeIdentifier]);
        if (duplicate)
            throw new errorHandler_1.ApiError("This employee identifier is already in use", 409);
    }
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
async function recordTeamChange(m, org, teamId, actor, previous, next) {
    for (const user of new Set([...previous.members, ...next.members])) {
        const wasMember = previous.members.includes(user), isMember = next.members.includes(user);
        const wasLeader = previous.leader === user, isLeader = next.leader === user;
        if (wasMember === isMember && wasLeader === isLeader)
            continue;
        await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,previous,changes)
            VALUES($1,$2,$3,'team','Team membership or leadership updated',now(),'applied',$4,$5)`, [org, user, actor, { teamId, isMember: wasMember, isLeader: wasLeader }, { teamId, isMember, isLeader }]);
    }
}
async function applyChanges(m, employee, actor, changes) {
    const { teamIds, ...fields } = changes;
    if (Object.keys(fields).length)
        await m.update(UserOrganization_1.UserOrganization, employee.id, fields);
    if (!teamIds)
        return;
    const org = employee.organizationId, user = employee.userId;
    const teams = await m.query("SELECT id,leader_id,member_ids FROM organization_workgroups WHERE org_id=$1 AND (id=ANY($2::uuid[]) OR $3=ANY(member_ids))", [org, teamIds, user]);
    for (const team of teams) {
        const present = team.member_ids.includes(user), keep = teamIds.includes(team.id);
        if (present === keep)
            continue;
        const members = keep ? [...team.member_ids, user] : team.member_ids.filter(id => id !== user);
        await m.query("UPDATE organization_workgroups SET member_ids=$3 WHERE org_id=$1 AND id=$2", [org, team.id, members]);
        await recordTeamChange(m, org, team.id, actor, { members: team.member_ids, leader: team.leader_id }, { members, leader: team.leader_id });
    }
}
async function scheduleEmployment(org, userId, actor, input) {
    return data_source_1.AppDataSource.transaction(async (m) => {
        await (0, DepartmentService_1.lockOrganization)(m, org);
        if (!await employmentAllowed(m, org, actor, employmentPermission(input.kind)))
            throw new errorHandler_1.ApiError("Organization permission required", 403);
        const employee = await activeEmployee(m, org, userId);
        await validateChanges(m, org, employee, actor, input.changes);
        const previous = await existingValues(m, employee, input.changes);
        if (input.kind === "transfer") {
            const preview = await assignmentPreview(m, org, userId);
            if (preview.version !== input.assignmentVersion)
                throw new errorHandler_1.ApiError("Assignments changed. Review the latest transfer preview", 409);
            previous.assignmentVersion = preview.version;
        }
        const now = new Date();
        const effective = input.effectiveAt ? new Date(input.effectiveAt) : now;
        if (input.effectiveAt && effective < now)
            throw new errorHandler_1.ApiError("Choose a future date or apply immediately", 400);
        const status = effective > now ? "scheduled" : "applied";
        const [row] = await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,previous,changes)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [org, userId, actor, input.kind, input.reason, effective, status, previous, input.changes]);
        if (status === "applied")
            await applyChanges(m, employee, actor, input.changes);
        return row;
    });
}
async function applyScheduledEmployment() {
    const pending = await data_source_1.AppDataSource.query(`SELECT e.id,e.org_id FROM employment_changes e JOIN organizations o ON o.id=e.org_id AND o."isActive"
            WHERE e.status='scheduled' AND e.effective_at<=now() ORDER BY e.effective_at,e.id LIMIT 100`);
    for (const { id, org_id: org } of pending) {
        await data_source_1.AppDataSource.transaction(async (m) => {
            await (0, DepartmentService_1.lockOrganization)(m, org);
            const [event] = await m.query("SELECT * FROM employment_changes WHERE id=$1 AND status='scheduled' FOR UPDATE", [id]);
            if (!event)
                return;
            try {
                if (!await employmentAllowed(m, org, event.actor_id, employmentPermission(event.kind)))
                    throw new errorHandler_1.ApiError("Actor no longer authorized", 403);
                const employee = await activeEmployee(m, org, event.user_id);
                await validateChanges(m, org, employee, event.actor_id, event.changes);
                const current = await existingValues(m, employee, event.changes);
                if (event.previous.assignmentVersion)
                    current.assignmentVersion = (await assignmentPreview(m, org, event.user_id)).version;
                if (Object.entries(event.previous).some(([key, value]) => JSON.stringify(current[key]) !== JSON.stringify(value))) {
                    throw new errorHandler_1.ApiError("Employee assignment changed after scheduling", 409);
                }
                await applyChanges(m, employee, event.actor_id, event.changes);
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
async function setEmploymentStatus(org, userId, actor, status, reason) {
    return data_source_1.AppDataSource.transaction(async (m) => {
        const organization = await (0, DepartmentService_1.lockOrganization)(m, org);
        if (!await employmentAllowed(m, org, actor, access_1.PermissionKey.MEMBER_MANAGE))
            throw new errorHandler_1.ApiError("Organization permission required", 403);
        const employee = await m.findOneBy(UserOrganization_1.UserOrganization, { organizationId: org, userId });
        if (!employee)
            throw new errorHandler_1.ApiError("Employee not found", 404);
        if (employee.employmentStatus === status)
            return;
        if (employee.role === UserOrganization_1.OrgMemberRole.OWNER || organization.ownerId === userId)
            throw new errorHandler_1.ApiError("Organization owners are protected", 409);
        if (employee.role === UserOrganization_1.OrgMemberRole.ADMIN && (await activeEmployee(m, org, actor)).role !== UserOrganization_1.OrgMemberRole.OWNER) {
            throw new errorHandler_1.ApiError("Organization owner permission required to change an administrator’s employment status", 403);
        }
        if (status === "active" && !await m.existsBy(User_1.User, { id: userId, isActive: true }))
            throw new errorHandler_1.ApiError("Account is inactive", 409);
        if (status === "inactive") {
            const preview = await assignmentPreview(m, org, userId);
            const [responsibilities] = await m.query(`SELECT EXISTS(SELECT 1 FROM departments WHERE "organizationId"=$1 AND "managerId"=$2 AND "isActive")
                OR EXISTS(SELECT 1 FROM user_organizations WHERE "organizationId"=$1 AND "reportingManagerId"=$2 AND "employmentStatus"='active')
                OR EXISTS(SELECT 1 FROM organization_workgroups WHERE org_id=$1 AND leader_id=$2)
                OR EXISTS(SELECT 1 FROM projects WHERE "teamId"=$1 AND ("managerId"=$2 OR "teamLeadId"=$2)) AS inherited`, [org, userId]);
            if (preview.tasks.length || responsibilities.inherited)
                throw new errorHandler_1.ApiError("Reassign open work and leadership responsibilities before deactivating", 409);
            await applyChanges(m, employee, actor, { teamIds: [] });
            await m.query(`UPDATE users SET "teamId"=CASE WHEN "teamId"=$1 THEN NULL ELSE "teamId" END,
                "organizationId"=CASE WHEN "organizationId"=$1 THEN NULL ELSE "organizationId" END
                WHERE id=$2`, [org, userId]);
        }
        await m.update(UserOrganization_1.UserOrganization, employee.id, { employmentStatus: status });
        await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,previous,changes)
            VALUES($1,$2,$3,$4,$5,now(),'applied',$6,$7)`, [org, userId, actor, status === "active" ? "reactivation" : "deactivation", reason,
            { employmentStatus: employee.employmentStatus }, { employmentStatus: status }]);
    });
}
