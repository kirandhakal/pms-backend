"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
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
    policy: zod_1.z.enum(["approval", "invitation"]).default("approval")
});
const defaults = ["Organization Owner", "Organization Admin", "Project Manager", "Department Head", "Team Lead", "Team Member", "Reviewer", "Viewer"];
const workgroup = zod_1.z.object({ id: zod_1.z.uuid().optional(), name, departmentIds: zod_1.z.array(zod_1.z.uuid()).max(100), memberIds: zod_1.z.array(zod_1.z.uuid()).max(500), leaderId: zod_1.z.uuid().nullable() });
const roleInput = zod_1.z.object({ id: zod_1.z.uuid().optional(), name, permissions: zod_1.z.array(zod_1.z.enum(access_1.PermissionKey)).max(50) });
const inviteInput = zod_1.z.object({ email: zod_1.z.email().optional(), roleId: zod_1.z.uuid().optional() });
router.post("/", (0, validate_1.validateBody)(profile), async (req, res) => {
    const { name, slug, description, policy, ...details } = profile.parse(req.body);
    const id = (0, crypto_1.randomUUID)();
    const org = await data_source_1.AppDataSource.transaction(async (m) => {
        await m.insert(Team_1.Team, { id, name, createdById: req.user.id });
        const organization = await m.save(Organization_1.Organization, { id, name, slug: slug ?? ((name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "org") + "-" + id.slice(0, 8)), description, ownerId: req.user.id });
        await m.insert(UserOrganization_1.UserOrganization, { organizationId: id, userId: req.user.id, role: UserOrganization_1.OrgMemberRole.OWNER });
        await m.query("INSERT INTO organization_profiles(org_id,code,policy,details) VALUES($1,$2,$3,$4)", [id, (0, crypto_1.randomBytes)(6).toString("hex").toUpperCase(), policy, details]);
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
// Keep every setup operation under the same organization-scoped authority check.
router.use("/:orgId/setup", async (req, res, next) => {
    if (!zod_1.z.uuid().safeParse(req.params.orgId).success)
        throw new errorHandler_1.ApiError("Invalid organization.", 400);
    const membership = await data_source_1.AppDataSource.getRepository(UserOrganization_1.UserOrganization).findOneBy({ organizationId: String(req.params.orgId), userId: req.user.id });
    if (!membership || ![UserOrganization_1.OrgMemberRole.OWNER, UserOrganization_1.OrgMemberRole.ADMIN].includes(membership.role))
        throw new errorHandler_1.ApiError("Organization administrator required.", 403);
    res.locals.owner = membership.role === UserOrganization_1.OrgMemberRole.OWNER;
    next();
});
router.get("/:orgId/setup", async (req, res) => {
    const id = req.params.orgId;
    const [profile, departments, teams, roles, members, requests] = await Promise.all([
        data_source_1.AppDataSource.query("SELECT o.name,o.slug,o.description,p.* FROM organizations o JOIN organization_profiles p ON p.org_id=o.id WHERE o.id=$1", [id]),
        data_source_1.AppDataSource.getRepository(Department_1.Department).findBy({ organizationId: id }),
        data_source_1.AppDataSource.query("SELECT * FROM organization_workgroups WHERE org_id=$1 ORDER BY name", [id]),
        data_source_1.AppDataSource.query('SELECT r.id,r.name,coalesce(p.permissions,ARRAY[]::text[]) AS permissions FROM team_roles r LEFT JOIN organization_role_permissions p ON p.role_id=r.id WHERE r."organizationId"=$1 ORDER BY r.name', [id]),
        data_source_1.AppDataSource.query('SELECT u.id,u.name FROM users u JOIN user_organizations m ON m."userId"=u.id WHERE m."organizationId"=$1 ORDER BY u.name', [id]),
        data_source_1.AppDataSource.query("SELECT u.id,u.name FROM users u JOIN organization_join_requests r ON r.user_id=u.id WHERE r.org_id=$1 ORDER BY r.requested_at", [id])
    ]);
    res.json({ profile: profile[0], departments, teams, roles, members, requests });
});
router.put("/:orgId/setup/profile", (0, validate_1.validateBody)(profile), async (req, res) => {
    const { name, slug, description, policy, ...details } = profile.parse(req.body);
    const id = req.params.orgId;
    await data_source_1.AppDataSource.transaction(async (m) => {
        await m.update(Organization_1.Organization, id, { name, slug, description });
        await m.update(Team_1.Team, id, { name });
        await m.query("UPDATE organization_profiles SET details=$2,policy=$3 WHERE org_id=$1", [id, details, policy]);
    });
    res.json({ message: "Saved" });
});
router.post("/:orgId/setup/departments", (0, validate_1.validateBody)(zod_1.z.object({ name, id: zod_1.z.uuid().optional() })), async (req, res) => {
    const repo = data_source_1.AppDataSource.getRepository(Department_1.Department);
    if (req.body.id) {
        const result = await repo.update({ id: req.body.id, organizationId: String(req.params.orgId) }, { name: req.body.name.trim() });
        if (!result.affected)
            throw new errorHandler_1.ApiError("Department not found", 404);
    }
    else
        await repo.insert({ organizationId: String(req.params.orgId), name: req.body.name.trim() });
    res.json({ message: "Saved" });
});
router.post("/:orgId/setup/teams", (0, validate_1.validateBody)(workgroup), async (req, res) => {
    const team = workgroup.parse(req.body), org = req.params.orgId;
    const people = [...new Set([...team.memberIds, ...(team.leaderId ? [team.leaderId] : [])])];
    const [valid] = await data_source_1.AppDataSource.query(`SELECT NOT EXISTS(SELECT unnest($2::uuid[]) EXCEPT SELECT id FROM departments WHERE "organizationId"=$1)
        AND NOT EXISTS(SELECT unnest($3::uuid[]) EXCEPT SELECT "userId" FROM user_organizations WHERE "organizationId"=$1) AS ok`, [org, team.departmentIds, people]);
    if (!valid.ok)
        throw new errorHandler_1.ApiError("Choose departments and members from this organization.", 400);
    const params = [org, team.name, team.departmentIds, team.leaderId, people];
    if (team.id) {
        const [, count] = await data_source_1.AppDataSource.query("UPDATE organization_workgroups SET name=$2,department_ids=$3,leader_id=$4,member_ids=$5 WHERE org_id=$1 AND id=$6", [...params, team.id]);
        if (!count)
            throw new errorHandler_1.ApiError("Team not found", 404);
    }
    else
        await data_source_1.AppDataSource.query("INSERT INTO organization_workgroups(org_id,name,department_ids,leader_id,member_ids) VALUES($1,$2,$3,$4,$5)", params);
    res.json({ message: "Saved" });
});
router.post("/:orgId/setup/roles", (0, validate_1.validateBody)(roleInput), async (req, res) => {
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
router.post("/:orgId/setup/requests/:userId", (0, validate_1.validateBody)(zod_1.z.object({ approve: zod_1.z.boolean() })), async (req, res) => {
    const orgId = String(req.params.orgId), userId = String(req.params.userId);
    if (!zod_1.z.uuid().safeParse(userId).success)
        throw new errorHandler_1.ApiError("Invalid applicant", 400);
    await data_source_1.AppDataSource.transaction(async (m) => {
        const [, count] = await m.query("DELETE FROM organization_join_requests WHERE org_id=$1 AND user_id=$2", [orgId, userId]);
        if (!count)
            throw new errorHandler_1.ApiError("Request no longer pending", 404);
        if (req.body.approve)
            await m.createQueryBuilder().insert().into(UserOrganization_1.UserOrganization).values({ userId, organizationId: orgId, role: UserOrganization_1.OrgMemberRole.MEMBER }).orIgnore().execute();
    });
    res.json({ message: "Request reviewed" });
});
router.post("/:orgId/setup/invitations", (0, validate_1.validateBody)(inviteInput), async (req, res) => {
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
const setupError = (error, _req, res, next) => {
    if (error.code === "23505") {
        res.status(409).json({ message: "This slug or name is already in use." });
        return;
    }
    next(error);
};
router.use(setupError);
exports.default = router;
