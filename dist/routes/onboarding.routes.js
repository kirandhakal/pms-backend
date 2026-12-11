"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Task_1 = require("../entities/Task");
const TaskActivity_1 = require("../entities/TaskActivity");
const OrganizationGrants_1 = require("../services/OrganizationGrants");
const OrganizationWorkload_1 = require("../services/OrganizationWorkload");
const EmploymentService_1 = require("../services/EmploymentService");
const User_1 = require("../entities/User");
const ReportArchiveService_1 = require("../services/ReportArchiveService");
const DepartmentService_1 = require("../services/DepartmentService");
const express_1 = require("express");
const crypto_1 = require("crypto");
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const access_1 = require("../constants/access");
const errorHandler_1 = require("../middlewares/errorHandler");
const validate_1 = require("../middlewares/validate");
const mailer_1 = require("../utils/mailer");
const Invitation_1 = require("../entities/Invitation");
const ActivityLog_1 = require("../entities/ActivityLog");
const Organization_1 = require("../entities/Organization");
const Team_1 = require("../entities/Team");
const Department_1 = require("../entities/Department");
const TeamRole_1 = require("../entities/TeamRole");
const UserOrganization_1 = require("../entities/UserOrganization");
const router = (0, express_1.Router)();
const name = zod_1.z.string().trim().min(1).max(100);
const profile = zod_1.z.object({
    name, slug: zod_1.z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80).optional(),
    description: zod_1.z.string().trim().max(2000).default(""), type: zod_1.z.string().max(100).default(""),
    industry: zod_1.z.string().max(100).default(""), logo: zod_1.z.union([zod_1.z.url({ protocol: /^https$/ }), zod_1.z.literal("")]).default(""),
    timezone: zod_1.z.string().max(80).refine(value => { try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
    }
    catch {
        return false;
    } }).default("UTC"),
    contactEmail: zod_1.z.union([zod_1.z.email(), zod_1.z.literal("")]).default(""),
    contactPhone: zod_1.z.string().trim().max(80).default(""),
    workingHours: zod_1.z.number().min(0).max(24).optional(),
    workingDays: zod_1.z.array(zod_1.z.number().int().min(0).max(6)).max(7).refine(days => new Set(days).size === days.length).optional(),
    policy: zod_1.z.enum(["approval", "invitation"]).default("approval")
});
const defaults = ["Organization Owner", "Organization Admin", "Project Manager", "Department Head", "Team Lead", "Team Member", "Reviewer", "Viewer"];
const workgroup = zod_1.z.object({ id: zod_1.z.uuid().optional(), name, departmentIds: zod_1.z.array(zod_1.z.uuid()).max(100), memberIds: zod_1.z.array(zod_1.z.uuid()).max(500), leaderId: zod_1.z.uuid().nullable() });
const roleInput = zod_1.z.object({ id: zod_1.z.uuid().optional(), name, permissions: zod_1.z.array(zod_1.z.enum(access_1.PermissionKey)).max(50) });
const inviteInput = zod_1.z.object({ email: zod_1.z.email().optional(), roleId: zod_1.z.uuid().optional() });
const creation = profile.extend({
    departments: zod_1.z.array(DepartmentService_1.departmentInput.pick({ name: true, description: true, code: true }).extend({ creatorHead: zod_1.z.boolean().optional() })).max(50).default([]),
});
router.post("/", (0, validate_1.validateBody)(creation), async (req, res) => {
    const { name, slug, description, policy, departments, ...details } = creation.parse(req.body);
    const id = (0, crypto_1.randomUUID)();
    const org = await data_source_1.AppDataSource.transaction(async (m) => {
        await m.insert(Team_1.Team, { id, name, createdById: req.user.id });
        const organization = await m.save(Organization_1.Organization, { id, name, slug: slug ?? ((name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "org") + "-" + id.slice(0, 8)), description, settings: { branding: { logo: details.logo } }, ownerId: req.user.id });
        await m.insert(UserOrganization_1.UserOrganization, { organizationId: id, userId: req.user.id, role: UserOrganization_1.OrgMemberRole.OWNER });
        await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
            VALUES($1,$2,$2,'enrollment','Organization created',now(),'applied','{}')`, [id, req.user.id]);
        await m.query("INSERT INTO organization_profiles(org_id,code,policy,details) VALUES($1,$2,$3,$4)", [id, (0, crypto_1.randomBytes)(6).toString("hex").toUpperCase(), policy, details]);
        for (const { creatorHead, ...department } of departments) {
            await (0, DepartmentService_1.saveDepartment)(m, id, { ...department, managerId: creatorHead ? req.user.id : null });
        }
        await m.insert(TeamRole_1.TeamRole, defaults.map(name => ({ organizationId: id, name, isSystem: true })));
        await m.save(ActivityLog_1.ActivityLog, { actor: { id: req.user.id }, team: { id }, action: ActivityLog_1.ActivityAction.ORGANIZATION_CREATED, details: `Created ${name}` });
        return organization;
    });
    res.status(201).json(org);
});
router.post("/join-requests", (0, validate_1.validateBody)(zod_1.z.object({ code: zod_1.z.string().trim().regex(/^[a-fA-F0-9]{12}$/) })), async (req, res) => {
    const rows = await data_source_1.AppDataSource.query(`SELECT p.org_id FROM organization_profiles p JOIN organizations o ON o.id=p.org_id
        WHERE p.code=$1 AND p.policy='approval' AND o."isActive"`, [req.body.code.trim().toUpperCase()]);
    if (!rows.length)
        throw new errorHandler_1.ApiError("Code is invalid or requests are closed.", 404);
    await data_source_1.AppDataSource.query(`INSERT INTO organization_join_requests(org_id,user_id) SELECT $1,$2 WHERE NOT EXISTS
        (SELECT 1 FROM user_organizations WHERE "organizationId"=$1 AND "userId"=$2) ON CONFLICT DO NOTHING`, [rows[0].org_id, req.user.id]);
    res.status(202).json({ message: "Request received." });
});
const setupPermissions = [
    access_1.PermissionKey.ORG_SETTINGS, access_1.PermissionKey.DEPARTMENT_MANAGE, access_1.PermissionKey.EMPLOYEE_ASSIGN,
    access_1.PermissionKey.ROLE_ASSIGN, access_1.PermissionKey.MEMBER_MANAGE, access_1.PermissionKey.EMPLOYEE_TRANSFER,
    access_1.PermissionKey.EMPLOYEE_PROMOTE, access_1.PermissionKey.EMPLOYMENT_HISTORY, access_1.PermissionKey.ORG_WORKLOAD, access_1.PermissionKey.ORG_REPORT_EXPORT,
];
const employeePermissions = [
    access_1.PermissionKey.MEMBER_MANAGE, access_1.PermissionKey.EMPLOYEE_ASSIGN, access_1.PermissionKey.EMPLOYEE_TRANSFER,
    access_1.PermissionKey.EMPLOYEE_PROMOTE, access_1.PermissionKey.EMPLOYMENT_HISTORY,
];
function requireSetup(...permissions) {
    return (_req, res, next) => {
        if (!permissions.some(permission => res.locals.can(permission)))
            throw new errorHandler_1.ApiError("Organization permission required", 403);
        next();
    };
}
// Keep every setup operation under the same organization-scoped authority check.
router.use("/:orgId/setup", async (req, res, next) => {
    if (!zod_1.z.uuid().safeParse(req.params.orgId).success)
        throw new errorHandler_1.ApiError("Invalid organization.", 400);
    const organizationId = String(req.params.orgId);
    const selected = req.get("X-Organization-Id");
    if (selected && selected !== organizationId)
        throw new errorHandler_1.ApiError("Organization not found", 404);
    const membership = await data_source_1.AppDataSource.getRepository(UserOrganization_1.UserOrganization).findOneBy({ organizationId, userId: req.user.id, employmentStatus: "active" });
    if (!await data_source_1.AppDataSource.manager.existsBy(Organization_1.Organization, { id: organizationId, isActive: true }))
        throw new errorHandler_1.ApiError("Organization not found", 404);
    if (!membership)
        throw new errorHandler_1.ApiError("Active organization membership required", 403);
    const grants = await (0, OrganizationGrants_1.organizationGrants)(data_source_1.AppDataSource.manager, organizationId, req.user.id);
    res.locals.can = (key) => (0, OrganizationGrants_1.orgCan)(membership.role, grants, key);
    if (!setupPermissions.some(key => res.locals.can(key)))
        throw new errorHandler_1.ApiError("Organization permission required", 403);
    res.locals.owner = membership.role === UserOrganization_1.OrgMemberRole.OWNER;
    res.set("Cache-Control", "private, no-store");
    next();
});
router.get("/:orgId/setup", async (req, res) => {
    const id = req.params.orgId;
    const [profile, departments, teams, roles, members, requests, projects] = await Promise.all([
        data_source_1.AppDataSource.query(`SELECT o.name,o.slug,o.description,p.code,p.policy,coalesce(p.details,'{}'::jsonb) AS details FROM organizations o LEFT JOIN organization_profiles p ON p.org_id=o.id WHERE o.id=$1`, [id]),
        data_source_1.AppDataSource.getRepository(Department_1.Department).findBy({ organizationId: id }),
        data_source_1.AppDataSource.query("SELECT * FROM organization_workgroups WHERE org_id=$1 ORDER BY name", [id]),
        data_source_1.AppDataSource.query('SELECT r.id,r.name,coalesce(p.permissions,ARRAY[]::text[]) AS permissions FROM team_roles r LEFT JOIN organization_role_permissions p ON p.role_id=r.id WHERE r."organizationId"=$1 ORDER BY r.name', [id]),
        data_source_1.AppDataSource.query('SELECT u.id,u.name FROM users u JOIN user_organizations m ON m."userId"=u.id WHERE m."organizationId"=$1 AND m."employmentStatus"=\'active\' AND u."isActive" ORDER BY u.name', [id]),
        data_source_1.AppDataSource.query("SELECT u.id,u.name FROM users u JOIN organization_join_requests r ON r.user_id=u.id WHERE r.org_id=$1 ORDER BY r.requested_at", [id]),
        data_source_1.AppDataSource.query('SELECT id,name FROM projects WHERE "teamId"=$1 ORDER BY name', [id])
    ]);
    const abilities = setupPermissions.filter(key => res.locals.can(key));
    res.json({ profile: { ...profile[0], code: res.locals.can(access_1.PermissionKey.MEMBER_MANAGE) ? profile[0].code : undefined },
        departments, teams: res.locals.can(access_1.PermissionKey.EMPLOYEE_ASSIGN) || res.locals.can(access_1.PermissionKey.EMPLOYEE_TRANSFER)
            || res.locals.can(access_1.PermissionKey.EMPLOYMENT_HISTORY) || res.locals.can(access_1.PermissionKey.ORG_WORKLOAD) ? teams : [],
        roles: res.locals.can(access_1.PermissionKey.ROLE_ASSIGN) || res.locals.can(access_1.PermissionKey.MEMBER_MANAGE) ? roles : [],
        members, requests: res.locals.can(access_1.PermissionKey.MEMBER_MANAGE) ? requests : [], projects: res.locals.can(access_1.PermissionKey.ORG_WORKLOAD) ? projects : [], abilities });
});
router.put("/:orgId/setup/profile", requireSetup(access_1.PermissionKey.ORG_SETTINGS), (0, validate_1.validateBody)(profile), async (req, res) => {
    const { name, slug, description, policy, ...details } = profile.parse(req.body);
    const id = req.params.orgId;
    await data_source_1.AppDataSource.transaction(async (m) => {
        const current = await (0, DepartmentService_1.lockOrganization)(m, String(id));
        await m.update(Organization_1.Organization, id, { name, slug, description, settings: {
                ...current.settings, branding: { ...current.settings?.branding, logo: details.logo },
            } });
        await m.update(Team_1.Team, id, { name });
        await m.query(`INSERT INTO organization_profiles(org_id,code,details,policy) VALUES($1,$4,$2,$3)
            ON CONFLICT(org_id) DO UPDATE SET details=organization_profiles.details || EXCLUDED.details,policy=EXCLUDED.policy`, [id, details, policy, (0, crypto_1.randomBytes)(6).toString("hex").toUpperCase()]);
    });
    res.json({ message: "Saved" });
});
router.post("/:orgId/setup/departments", requireSetup(access_1.PermissionKey.DEPARTMENT_MANAGE), (0, validate_1.validateBody)(DepartmentService_1.departmentInput), async (req, res) => {
    const department = await data_source_1.AppDataSource.transaction(m => (0, DepartmentService_1.saveDepartment)(m, String(req.params.orgId), req.body));
    res.json(department);
});
router.get("/:orgId/setup/departments/:id", requireSetup(access_1.PermissionKey.DEPARTMENT_MANAGE), async (req, res) => {
    const id = zod_1.z.uuid().safeParse(req.params.id);
    if (!id.success)
        throw new errorHandler_1.ApiError("Invalid department", 400);
    res.json(await (0, DepartmentService_1.departmentResponsibilities)(data_source_1.AppDataSource.manager, String(req.params.orgId), id.data));
});
router.post("/:orgId/setup/departments/:id/archive", requireSetup(access_1.PermissionKey.DEPARTMENT_MANAGE), (0, validate_1.validateBody)(zod_1.z.object({ replacementId: zod_1.z.uuid().nullable() })), async (req, res) => {
    const id = zod_1.z.uuid().safeParse(req.params.id);
    if (!id.success)
        throw new errorHandler_1.ApiError("Invalid department", 400);
    const org = String(req.params.orgId);
    const replacementId = req.body.replacementId;
    await data_source_1.AppDataSource.transaction(async (m) => {
        await (0, DepartmentService_1.lockOrganization)(m, org);
        const preview = await (0, DepartmentService_1.departmentResponsibilities)(m, org, id.data);
        if (!preview.department.isActive)
            return;
        if (replacementId === id.data || (replacementId && !await m.existsBy(Department_1.Department, { id: replacementId, organizationId: org, isActive: true }))) {
            throw new errorHandler_1.ApiError("Choose a different active department", 400);
        }
        if (preview.children.length)
            throw new errorHandler_1.ApiError("Move active child departments before archiving", 409);
        const openTasks = preview.tasks.filter((task) => task.status !== "Done");
        if (!replacementId && (preview.members.length || preview.teams.length || openTasks.length)) {
            throw new errorHandler_1.ApiError("Choose a replacement department for members, teams, and open tasks", 409);
        }
        if (replacementId) {
            for (const task of openTasks) {
                const updated = await m.update(Task_1.Task, { id: task.id, departmentId: id.data }, { departmentId: replacementId });
                if (updated.affected)
                    await m.save(TaskActivity_1.TaskActivity, { taskId: task.id, userId: req.user.id, type: TaskActivity_1.TaskActivityType.UPDATED,
                        description: "Department archived", details: { fieldName: "departmentId", oldValue: id.data, newValue: replacementId } });
            }
            await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,previous,changes)
                SELECT $1,"userId",$4,'transfer','Department archived',now(),'applied',
                jsonb_build_object('primaryDepartmentId',$2::uuid),jsonb_build_object('primaryDepartmentId',$3::uuid)
                FROM user_organizations WHERE "organizationId"=$1 AND "primaryDepartmentId"=$2 AND "employmentStatus"='active'`, [org, id.data, replacementId, req.user.id]);
            await m.update(UserOrganization_1.UserOrganization, { organizationId: org, primaryDepartmentId: id.data, employmentStatus: "active" }, { primaryDepartmentId: replacementId });
            await m.query(`UPDATE organization_workgroups SET department_ids=ARRAY(
                SELECT DISTINCT unnest(array_replace(department_ids,$2::uuid,$3::uuid))
            ) WHERE org_id=$1 AND archived_at IS NULL AND $2=ANY(department_ids)`, [org, id.data, replacementId]);
        }
        await m.update(Department_1.Department, { id: id.data, organizationId: org }, { isActive: false });
    });
    res.json({ message: "Archived" });
});
router.post("/:orgId/setup/teams", requireSetup(access_1.PermissionKey.EMPLOYEE_ASSIGN), (0, validate_1.validateBody)(workgroup), async (req, res) => {
    const team = workgroup.parse(req.body), org = String(req.params.orgId);
    const people = [...new Set([...team.memberIds, ...(team.leaderId ? [team.leaderId] : [])])];
    await data_source_1.AppDataSource.transaction(async (m) => {
        await (0, DepartmentService_1.lockOrganization)(m, org);
        const [valid] = await m.query(`SELECT NOT EXISTS(SELECT unnest($2::uuid[]) EXCEPT SELECT id FROM departments WHERE "organizationId"=$1 AND "isActive")
            AND NOT EXISTS(SELECT unnest($3::uuid[]) EXCEPT SELECT membership."userId" FROM user_organizations membership
                JOIN users u ON u.id=membership."userId" WHERE membership."organizationId"=$1 AND membership."employmentStatus"='active' AND u."isActive") AS ok`, [org, team.departmentIds, people]);
        if (!valid.ok)
            throw new errorHandler_1.ApiError("Choose active departments and members from this organization.", 400);
        const params = [org, team.name, team.departmentIds, team.leaderId, people];
        const [previous] = team.id ? await m.query("SELECT member_ids,leader_id FROM organization_workgroups WHERE org_id=$1 AND id=$2 AND archived_at IS NULL", [org, team.id]) : [];
        if (team.id && !previous)
            throw new errorHandler_1.ApiError("Team not found", 404);
        let teamId = team.id;
        if (teamId) {
            await m.query("UPDATE organization_workgroups SET name=$2,department_ids=$3,leader_id=$4,member_ids=$5 WHERE org_id=$1 AND id=$6", [...params, teamId]);
        }
        else {
            const [row] = await m.query("INSERT INTO organization_workgroups(org_id,name,department_ids,leader_id,member_ids) VALUES($1,$2,$3,$4,$5) RETURNING id", params);
            teamId = row.id;
        }
        await (0, EmploymentService_1.recordTeamChange)(m, org, teamId, req.user.id, { members: previous?.member_ids ?? [], leader: previous?.leader_id ?? null }, { members: people, leader: team.leaderId });
    });
    res.json({ message: "Saved" });
});
router.post("/:orgId/setup/teams/:id/archive", requireSetup(access_1.PermissionKey.EMPLOYEE_ASSIGN), async (req, res) => {
    const org = String(req.params.orgId), id = zod_1.z.uuid().safeParse(req.params.id);
    if (!id.success)
        throw new errorHandler_1.ApiError("Invalid team", 400);
    await data_source_1.AppDataSource.transaction(async (m) => {
        await (0, DepartmentService_1.lockOrganization)(m, org);
        const [team] = await m.query("SELECT member_ids,leader_id,archived_at FROM organization_workgroups WHERE org_id=$1 AND id=$2", [org, id.data]);
        if (!team)
            throw new errorHandler_1.ApiError("Team not found", 404);
        if (team.archived_at)
            return;
        await m.query("UPDATE organization_workgroups SET archived_at=now() WHERE org_id=$1 AND id=$2", [org, id.data]);
        await (0, EmploymentService_1.recordTeamChange)(m, org, id.data, req.user.id, { members: team.member_ids, leader: team.leader_id }, { members: [], leader: null });
    });
    res.json({ message: "Archived" });
});
router.post("/:orgId/setup/roles", requireSetup(access_1.PermissionKey.ROLE_ASSIGN), (0, validate_1.validateBody)(roleInput), async (req, res) => {
    const input = roleInput.parse(req.body), organizationId = String(req.params.orgId);
    if (!res.locals.owner && input.permissions.some(p => access_1.CREATOR_CONTROLLED_PERMISSIONS.has(p)))
        throw new errorHandler_1.ApiError("Only the owner can grant these permissions.", 403);
    await data_source_1.AppDataSource.transaction(async (m) => {
        let role = input.id ? await m.findOneBy(TeamRole_1.TeamRole, { id: input.id, organizationId }) : m.create(TeamRole_1.TeamRole, { organizationId });
        if (!role)
            throw new errorHandler_1.ApiError("Role not found", 404);
        role.name = input.name;
        role = await m.save(role);
        await m.query("INSERT INTO organization_role_permissions VALUES($1,$2) ON CONFLICT(role_id) DO UPDATE SET permissions=excluded.permissions", [role.id, input.permissions]);
    });
    res.json({ message: "Saved" });
});
router.post("/:orgId/setup/requests/:userId", requireSetup(access_1.PermissionKey.MEMBER_MANAGE), (0, validate_1.validateBody)(zod_1.z.object({ approve: zod_1.z.boolean() })), async (req, res) => {
    const orgId = String(req.params.orgId), userId = String(req.params.userId);
    if (!zod_1.z.uuid().safeParse(userId).success)
        throw new errorHandler_1.ApiError("Invalid applicant", 400);
    await data_source_1.AppDataSource.transaction(async (m) => {
        const [, count] = await m.query("DELETE FROM organization_join_requests WHERE org_id=$1 AND user_id=$2", [orgId, userId]);
        if (!count)
            throw new errorHandler_1.ApiError("Request no longer pending", 404);
        if (req.body.approve && !await m.existsBy(UserOrganization_1.UserOrganization, { userId, organizationId: orgId })) {
            await m.insert(UserOrganization_1.UserOrganization, { userId, organizationId: orgId, role: UserOrganization_1.OrgMemberRole.MEMBER });
            await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
                VALUES($1,$2,$3,'enrollment','Joining request approved',now(),'applied','{}')`, [orgId, userId, req.user.id]);
        }
    });
    res.json({ message: "Request reviewed" });
});
router.post("/:orgId/setup/invitations", requireSetup(access_1.PermissionKey.MEMBER_MANAGE), (0, validate_1.validateBody)(inviteInput), async (req, res) => {
    const { email, roleId } = inviteInput.parse(req.body), organizationId = String(req.params.orgId);
    const [role] = roleId ? await data_source_1.AppDataSource.query('SELECT r.id,p.permissions FROM team_roles r LEFT JOIN organization_role_permissions p ON p.role_id=r.id WHERE r.id=$1 AND r."organizationId"=$2', [roleId, organizationId]) : [];
    if (roleId && !role)
        throw new errorHandler_1.ApiError("Unknown role", 400);
    if (!res.locals.owner && role?.permissions?.some((p) => access_1.CREATOR_CONTROLLED_PERMISSIONS.has(p)))
        throw new errorHandler_1.ApiError("Only the owner can grant these permissions.", 403);
    const token = (0, crypto_1.randomBytes)(32).toString("hex"), expiresAt = new Date(Date.now() + 7 * 86400000);
    await data_source_1.AppDataSource.getRepository(Invitation_1.Invitation).save({ email: email?.toLowerCase() || "link@invite.local", organizationId, organization: { id: organizationId }, token, expiresAt, invitedById: req.user.id, metadata: { isLinkInvite: !email, teamRoleId: roleId, permissions: role?.permissions ?? [], legacyRole: "MEMBER" } });
    const url = new URL("/join", process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000");
    url.searchParams.set("token", token);
    let emailSent = false;
    if (email) {
        try {
            await (0, mailer_1.sendInvitationEmail)(email, url.href, "Member", expiresAt);
            emailSent = true;
        }
        catch { /* The same invitation remains available to copy. */ }
    }
    res.status(201).json({ inviteUrl: url.href, emailSent });
});
const directoryQuery = zod_1.z.object({ page: zod_1.z.coerce.number().int().min(1).max(10000).default(1), q: zod_1.z.string().trim().max(100).default(""), department: zod_1.z.uuid().optional(), export: zod_1.z.enum(["csv"]).optional() });
router.get("/:orgId/setup/employees", requireSetup(...employeePermissions), async (req, res) => {
    const filter = directoryQuery.safeParse(req.query);
    if (!filter.success)
        throw new errorHandler_1.ApiError("Invalid directory filter", 400);
    const { page, q, department, export: format } = filter.data;
    if (format && (!res.locals.can(access_1.PermissionKey.ORG_REPORT_EXPORT) || !res.locals.can(access_1.PermissionKey.EMPLOYMENT_HISTORY))) {
        throw new errorHandler_1.ApiError("Employment history and report export permissions required", 403);
    }
    const rows = await data_source_1.AppDataSource.query(`SELECT u.id,u.name,u.email,m."joinedAt",m.designation,CASE WHEN $4 THEN m.grade END AS grade,
        CASE WHEN $4 THEN m."employeeIdentifier" END AS "employeeIdentifier",m."reportingManagerId",
        m."primaryDepartmentId",m."employmentStatus",m.role,d.name AS department
        FROM user_organizations m JOIN users u ON u.id=m."userId" LEFT JOIN departments d ON d.id=m."primaryDepartmentId"
        WHERE m."organizationId"=$1 AND ($2='' OR strpos(lower(u.name),lower($2))>0 OR strpos(lower(u.email),lower($2))>0)
        AND ($5::uuid IS NULL OR m."primaryDepartmentId"=$5)
        ORDER BY u.name,u.id LIMIT 26 OFFSET $3`, [req.params.orgId, q, (page - 1) * 25,
        res.locals.can(access_1.PermissionKey.EMPLOYMENT_HISTORY) || res.locals.can(access_1.PermissionKey.EMPLOYEE_PROMOTE), department ?? null]);
    if (format) {
        const columns = ["name", "department", "designation", "employmentStatus", "joinedAt"];
        const csv = [columns.join(","), ...rows.slice(0, 25).map((row) => columns.map(key => (0, ReportArchiveService_1.csvCell)(row[key])).join(","))].join("\r\n");
        return res.json({ csv });
    }
    res.json({ rows: rows.slice(0, 25), hasMore: rows.length > 25 });
});
router.post("/:orgId/setup/employees", requireSetup(access_1.PermissionKey.MEMBER_MANAGE), (0, validate_1.validateBody)(zod_1.z.object({ email: zod_1.z.email() })), async (req, res) => {
    const org = String(req.params.orgId);
    await data_source_1.AppDataSource.transaction(async (m) => {
        await (0, DepartmentService_1.lockOrganization)(m, org);
        const user = await m.createQueryBuilder(User_1.User, "u").where('lower(u.email)=lower(:email) AND u."isActive"', { email: req.body.email }).getOne();
        if (!user)
            throw new errorHandler_1.ApiError("No eligible account found for this email", 404);
        if (await m.existsBy(UserOrganization_1.UserOrganization, { organizationId: org, userId: user.id }))
            throw new errorHandler_1.ApiError("Account already enrolled", 409);
        await m.insert(UserOrganization_1.UserOrganization, { organizationId: org, userId: user.id, role: UserOrganization_1.OrgMemberRole.MEMBER });
        await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
            VALUES($1,$2,$3,'enrollment','Existing account enrolled',now(),'applied','{}')`, [org, user.id, req.user.id]);
    });
    res.status(201).json({ message: "Member enrolled" });
});
router.get("/:orgId/setup/employees/:userId/assignments", requireSetup(access_1.PermissionKey.EMPLOYEE_TRANSFER), async (req, res) => {
    const org = String(req.params.orgId), id = String(req.params.userId);
    if (!zod_1.z.uuid().safeParse(id).success)
        throw new errorHandler_1.ApiError("Invalid employee", 400);
    await (0, EmploymentService_1.activeEmployee)(data_source_1.AppDataSource.manager, org, id);
    res.json(await (0, EmploymentService_1.assignmentPreview)(data_source_1.AppDataSource.manager, org, id));
});
router.post("/:orgId/setup/employees/:userId/changes", (0, validate_1.validateBody)(EmploymentService_1.employmentInput), async (req, res) => {
    const id = String(req.params.userId);
    if (!zod_1.z.uuid().safeParse(id).success)
        throw new errorHandler_1.ApiError("Invalid employee", 400);
    res.status(201).json(await (0, EmploymentService_1.scheduleEmployment)(String(req.params.orgId), id, req.user.id, req.body));
});
router.post("/:orgId/setup/employees/:userId/status", requireSetup(access_1.PermissionKey.MEMBER_MANAGE), (0, validate_1.validateBody)(zod_1.z.object({
    status: zod_1.z.enum(["active", "inactive"]), reason: zod_1.z.string().trim().min(1).max(500),
})), async (req, res) => {
    const id = String(req.params.userId);
    if (!zod_1.z.uuid().safeParse(id).success)
        throw new errorHandler_1.ApiError("Invalid employee", 400);
    await (0, EmploymentService_1.setEmploymentStatus)(String(req.params.orgId), id, req.user.id, req.body.status, req.body.reason);
    res.json({ message: "Employment status updated" });
});
router.post("/:orgId/setup/changes/:id/cancel", async (req, res) => {
    const id = String(req.params.id);
    if (!zod_1.z.uuid().safeParse(id).success)
        throw new errorHandler_1.ApiError("Invalid change", 400);
    const [change] = await data_source_1.AppDataSource.query("SELECT kind FROM employment_changes WHERE org_id=$1 AND id=$2", [req.params.orgId, id]);
    if (!change || !res.locals.can((0, EmploymentService_1.employmentPermission)(change.kind)))
        throw new errorHandler_1.ApiError("Organization permission required", 403);
    const [, count] = await data_source_1.AppDataSource.query("UPDATE employment_changes SET status='cancelled',resolved_at=now(),resolved_by=$3 WHERE org_id=$1 AND id=$2 AND status='scheduled' AND effective_at>now()", [req.params.orgId, id, req.user.id]);
    if (!count)
        throw new errorHandler_1.ApiError("Future change not found", 404);
    res.json({ message: "Cancelled" });
});
router.get("/:orgId/setup/history", requireSetup(access_1.PermissionKey.EMPLOYMENT_HISTORY), async (req, res) => {
    const filter = zod_1.z.object({ userId: zod_1.z.uuid().optional(), from: zod_1.z.iso.date().optional(), to: zod_1.z.iso.date().optional(),
        kind: zod_1.z.enum(["enrollment", "transfer", "promotion", "team", "project", "deactivation", "reactivation", "profile"]).optional(), teamId: zod_1.z.uuid().optional(), page: zod_1.z.coerce.number().int().min(1).max(10000).default(1), export: zod_1.z.enum(["csv"]).optional() }).safeParse(req.query);
    if (!filter.success)
        throw new errorHandler_1.ApiError("Invalid history filter", 400);
    if (filter.data.export && !res.locals.can(access_1.PermissionKey.ORG_REPORT_EXPORT))
        throw new errorHandler_1.ApiError("Organization report export permission required", 403);
    const { userId, teamId, kind, from, to, page } = filter.data;
    const rows = await data_source_1.AppDataSource.query(`SELECT e.*,u.name AS employee,a.name AS actor FROM employment_changes e
        LEFT JOIN users u ON u.id=e.user_id LEFT JOIN users a ON a.id=e.actor_id
        WHERE org_id=$1 AND ($2::uuid IS NULL OR user_id=$2) AND ($3::date IS NULL OR effective_at >= $3)
        AND ($4::date IS NULL OR effective_at < $4::date + 1)
        AND ($6::text IS NULL OR e.changes->>'teamId'=$6) AND ($7::text IS NULL OR e.kind=$7)
        ORDER BY effective_at DESC,e.id DESC LIMIT 26 OFFSET $5`, [req.params.orgId, userId ?? null, from ?? null, to ?? null, (page - 1) * 25, teamId ?? null, kind ?? null]);
    if (filter.data.export) {
        const columns = ["employee", "actor", "kind", "effective_at", "recorded_at", "status", "reason", "previous", "changes"];
        const csv = [columns.join(","), ...rows.slice(0, 25).map((row) => columns.map(key => (0, ReportArchiveService_1.csvCell)(key === "previous" || key === "changes" ? JSON.stringify(row[key]) : row[key])).join(","))].join("\r\n");
        res.json({ csv });
        return;
    }
    res.json({ rows: rows.slice(0, 25), hasMore: rows.length > 25 });
});
router.get("/:orgId/setup/invitations", requireSetup(access_1.PermissionKey.MEMBER_MANAGE), async (req, res) => {
    const rows = await data_source_1.AppDataSource.query(`SELECT id,email,"expiresAt" FROM invitations WHERE organizationid=$1
        AND status='pending' AND "expiresAt">now() AND NOT coalesce((metadata->>'isLinkInvite')::boolean,false)
        ORDER BY "createdAt" DESC LIMIT 100`, [req.params.orgId]);
    res.json(rows);
});
router.get("/:orgId/setup/workload", requireSetup(access_1.PermissionKey.ORG_WORKLOAD), async (req, res) => {
    const input = OrganizationWorkload_1.organizationWorkloadQuery.and(zod_1.z.object({ export: zod_1.z.enum(["csv"]).optional(), page: zod_1.z.coerce.number().int().min(1).max(10000).default(1) })).safeParse(req.query);
    if (!input.success)
        throw new errorHandler_1.ApiError("Choose valid filters and a date range of at most one year", 400);
    if (input.data.export && !res.locals.can(access_1.PermissionKey.ORG_REPORT_EXPORT))
        throw new errorHandler_1.ApiError("Organization report export permission required", 403);
    const report = await (0, OrganizationWorkload_1.organizationWorkload)(String(req.params.orgId), input.data);
    if (input.data.export) {
        const csv = ["Employee,Department,Available hours,Allocated hours,Utilization %",
            ...report.rows.map((row) => [row.name, row.department, row.available, row.allocated, row.utilization].map(ReportArchiveService_1.csvCell).join(","))].join("\r\n");
        return res.json({ csv });
    }
    const offset = (input.data.page - 1) * 25;
    res.json({ ...report, rows: report.rows.slice(offset, offset + 25), hasMore: report.rows.length > offset + 25,
        totals: { available: report.rows.reduce((sum, row) => sum + row.available, 0),
            allocated: report.rows.reduce((sum, row) => sum + row.allocated, 0) } });
});
const setupError = (error, _req, res, next) => {
    if (error.code === "23505") {
        res.status(409).json({ message: "This slug or name is already in use." });
        return;
    }
    next(error);
};
router.use(setupError);
exports.default = router;
