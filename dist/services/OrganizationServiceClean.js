"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.organizationService = exports.OrganizationService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const ProjectAccess_1 = require("./ProjectAccess");
const typeorm_1 = require("typeorm");
const data_source_1 = require("../config/data-source");
const Team_1 = require("../entities/Team");
const TeamMembership_1 = require("../entities/TeamMembership");
const TeamRole_1 = require("../entities/TeamRole");
const Invitation_1 = require("../entities/Invitation");
const User_1 = require("../entities/User");
const auth_1 = require("../utils/auth");
const ActivityLog_1 = require("../entities/ActivityLog");
const ActivityLogService_1 = require("./ActivityLogService");
const access_1 = require("../constants/access");
const OrganizationPermission_1 = require("../entities/OrganizationPermission");
const PermissionService_1 = require("./PermissionService");
const Role_1 = require("../entities/Role");
const Organization_1 = require("../entities/Organization");
const UserOrganization_1 = require("../entities/UserOrganization");
const TeamRoleService_1 = require("./TeamRoleService");
class OrganizationService {
    constructor() {
        this.teamRepo = data_source_1.AppDataSource.getRepository(Team_1.Team);
        this.userRepo = data_source_1.AppDataSource.getRepository(User_1.User);
        this.inviteRepo = data_source_1.AppDataSource.getRepository(Invitation_1.Invitation);
        this.permissionRepo = data_source_1.AppDataSource.getRepository(OrganizationPermission_1.OrganizationPermission);
        this.activityLogService = new ActivityLogService_1.ActivityLogService();
        this.permissionService = new PermissionService_1.PermissionService();
        this.roleRepo = data_source_1.AppDataSource.getRepository(Role_1.Role);
        this.organizationRepo = data_source_1.AppDataSource.getRepository(Organization_1.Organization);
        this.userOrganizationRepo = data_source_1.AppDataSource.getRepository(UserOrganization_1.UserOrganization);
    }
    async ensureMemberManager(actorId, teamId) {
        const access = await (0, ProjectAccess_1.organizationAccess)(actorId, teamId);
        const grant = await this.permissionRepo.existsBy({ team: { id: teamId }, user: { id: actorId }, permission: access_1.PermissionKey.MEMBER_MANAGE });
        if (!access.admin && !grant)
            throw new Error("You do not have permission to manage members");
        return access.user;
    }
    async assertRoleAssignment(actorId, teamId, role, permissions = [], teamRoleId) {
        if (!Object.values(User_1.UserRole).includes(role) || [User_1.UserRole.SUDO_ADMIN, User_1.UserRole.SUPER_ADMIN].includes(role)) {
            throw new Error("Invalid organization role");
        }
        const access = await (0, ProjectAccess_1.organizationAccess)(actorId, teamId);
        const grant = await this.permissionRepo.existsBy({ team: { id: teamId }, user: { id: actorId }, permission: access_1.PermissionKey.ROLE_ASSIGN });
        if ((role !== User_1.UserRole.MEMBER || permissions.length || teamRoleId) && access.role !== "OWNER" && !grant) {
            throw new Error("Role assignment permission required");
        }
        if ((role === User_1.UserRole.ADMIN || permissions.some(permission => access_1.CREATOR_CONTROLLED_PERMISSIONS.has(permission))) && access.role !== "OWNER") {
            throw new Error("Organization owner permission required");
        }
        if (teamRoleId && !await data_source_1.AppDataSource.getRepository(TeamRole_1.TeamRole).existsBy({ id: teamRoleId, organizationId: teamId })) {
            throw new Error("Role does not belong to this organization");
        }
    }
    async searchOrganizations(query) {
        const where = query ? { name: (0, typeorm_1.ILike)(`%${query}%`) } : {};
        const teams = await this.teamRepo.find({ where, relations: ["members"], order: { createdAt: "DESC" }, take: 30 });
        return teams.map((team) => ({ id: team.id, name: team.name, createdAt: team.createdAt, membersCount: team.members?.length ?? 0 }));
    }
    frontendBaseUrl() {
        return (process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
    }
    sanitizePermissions(permissions) {
        if (!Array.isArray(permissions))
            return [];
        return Array.from(new Set(permissions.filter((p) => Object.values(access_1.PermissionKey).includes(p))));
    }
    async applyPermissions(actorId, teamId, memberId, permissions) {
        await this.permissionRepo.delete({ team: { id: teamId }, user: { id: memberId } });
        if (permissions.length === 0)
            return;
        const rows = permissions.map((permission) => this.permissionRepo.create({
            team: { id: teamId },
            user: { id: memberId },
            grantedBy: { id: actorId },
            permission,
        }));
        await this.permissionRepo.save(rows);
    }
    /**
     * Search platform users by username / name / email to add to the org.
     * Excludes users already in this organization.
     */
    async searchUsersForOrg(actorId, teamId, query) {
        await this.ensureMemberManager(actorId, teamId);
        const trimmed = query.trim();
        if (!trimmed)
            return [];
        const users = await this.userRepo.find({
            where: [
                { username: (0, typeorm_1.ILike)(`%${trimmed}%`) },
                { fullName: (0, typeorm_1.ILike)(`%${trimmed}%`) },
                { email: (0, typeorm_1.ILike)(`%${trimmed}%`) },
            ],
            take: 25,
            select: ["id", "username", "fullName", "email"],
        });
        const results = [];
        for (const u of users) {
            if (u.id === actorId)
                continue;
            const membership = await this.userOrganizationRepo.findOne({
                where: { userId: u.id, organizationId: teamId },
            });
            if (membership)
                continue;
            // Also skip if user.team points at this org
            const full = await this.userRepo.findOne({
                where: { id: u.id },
                relations: ["team"],
                select: ["id", "username", "fullName", "email"],
            });
            if (full?.team?.id === teamId)
                continue;
            results.push({
                id: u.id,
                username: u.username,
                fullName: u.fullName,
                email: u.email,
            });
            if (results.length >= 15)
                break;
        }
        return results;
    }
    /**
     * Add an existing platform user to the organization with role + permissions.
     */
    async addExistingUser(actorId, teamId, userId, role = User_1.UserRole.MEMBER, permissions = [], teamRoleId) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, role, permissions, teamRoleId);
        const team = await this.teamRepo.findOne({ where: { id: teamId } });
        if (!team)
            throw new Error("Organization not found");
        const user = await this.userRepo.findOne({ where: { id: userId }, relations: ["team"] });
        if (!user)
            throw new Error("User not found");
        const existingMembership = await this.userOrganizationRepo.findOne({
            where: { userId, organizationId: teamId },
        });
        if (existingMembership)
            throw new Error("User is already a member of this organization");
        if (!user.isActive)
            throw new Error("User is inactive");
        const savedUser = user;
        await data_source_1.AppDataSource.transaction(async (manager) => {
            await manager.insert(UserOrganization_1.UserOrganization, { userId, organizationId: teamId,
                role: role === User_1.UserRole.ADMIN ? UserOrganization_1.OrgMemberRole.ADMIN : UserOrganization_1.OrgMemberRole.MEMBER });
            await manager.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
                VALUES($1,$2,$3,'enrollment','Existing account enrolled',now(),'applied','{}')`, [teamId, userId, actorId]);
        });
        const validPermissions = this.sanitizePermissions(permissions);
        if (validPermissions.length > 0) {
            await this.applyPermissions(actorId, teamId, savedUser.id, validPermissions);
        }
        if (teamRoleId) {
            try {
                await TeamRoleService_1.teamRoleService.addTeamMember(teamId, savedUser.id, teamRoleId);
            }
            catch {
                // optional sub-role
            }
        }
        await this.activityLogService.log({
            action: ActivityLog_1.ActivityAction.MEMBER_ADDED,
            actorId,
            targetUserId: savedUser.id,
            teamId,
            details: `${savedUser.fullName || savedUser.username} added with role ${role}`,
        });
        return savedUser;
    }
    /**
     * Create a shareable invite link. Anyone with the link can join
     * and receives the preconfigured role + permissions.
     */
    async createInviteLink(actorId, teamId, options = {}) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        const permissions = this.sanitizePermissions(options.permissions);
        const role = options.role || User_1.UserRole.MEMBER;
        await this.assertRoleAssignment(actorId, teamId, role, permissions, options.teamRoleId);
        const token = crypto_1.default.randomBytes(32).toString("hex");
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + (options.expiresInHours ?? 168)); // 7 days default
        const roleEntity = await this.roleRepo.findOne({ where: { name: role } });
        const invite = this.inviteRepo.create({
            email: `link-invite+${token.slice(0, 8)}@invite.local`,
            token,
            organizationId: teamId,
            role: roleEntity ?? undefined,
            roleId: roleEntity?.id,
            expiresAt,
            status: "pending",
            type: "organization",
            invitedBy: { id: actor.id },
            metadata: {
                isLinkInvite: true,
                permissions,
                legacyRole: role,
                teamRoleId: options.teamRoleId,
            },
        });
        await this.inviteRepo.save(invite);
        await this.activityLogService.log({
            action: ActivityLog_1.ActivityAction.MEMBER_INVITED,
            actorId,
            teamId,
            details: `Invite link created with role ${role}`,
        });
        const inviteUrl = `${this.frontendBaseUrl()}/join?token=${token}`;
        return { token, inviteUrl, expiresAt, role, permissions };
    }
    /**
     * Join organization via invite token (email invite or shareable link).
     */
    async joinViaInviteToken(actorId, token) {
        return data_source_1.AppDataSource.transaction(async (manager) => {
            const invite = await manager.findOne(Invitation_1.Invitation, {
                where: { token, status: Invitation_1.InvitationStatus.PENDING },
                lock: { mode: "pessimistic_write" },
            });
            if (!invite || invite.expiresAt <= new Date())
                throw new Error("Invitation is invalid or expired");
            const user = await manager.findOneBy(User_1.User, { id: actorId, isActive: true });
            if (!user || (!invite.metadata?.isLinkInvite && invite.email.toLowerCase() !== user.email.toLowerCase())) {
                throw new Error("Invitation belongs to a different account");
            }
            const organizationId = invite.organizationId;
            const team = await manager.findOneByOrFail(Team_1.Team, { id: organizationId });
            if (await manager.existsBy(UserOrganization_1.UserOrganization, { userId: actorId, organizationId })) {
                throw new Error("You are already a member of this organization");
            }
            const role = invite.metadata?.legacyRole;
            await manager.insert(UserOrganization_1.UserOrganization, {
                userId: actorId, organizationId,
                role: role === User_1.UserRole.ADMIN || role === User_1.UserRole.SUPER_ADMIN ? UserOrganization_1.OrgMemberRole.ADMIN : UserOrganization_1.OrgMemberRole.MEMBER,
            });
            await manager.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
                VALUES($1,$2,$3,'enrollment','Invitation accepted',now(),'applied','{}')`, [organizationId, actorId, actorId]);
            const permissions = this.sanitizePermissions(invite.metadata?.permissions);
            if (permissions.length) {
                await manager.save(OrganizationPermission_1.OrganizationPermission, permissions.map(permission => ({
                    permission, team: { id: organizationId }, user: { id: actorId }, grantedBy: invite.invitedById ? { id: invite.invitedById } : undefined,
                })));
            }
            const teamRoleId = invite.metadata?.teamRoleId;
            if (teamRoleId) {
                await manager.findOneByOrFail(TeamRole_1.TeamRole, { id: teamRoleId, organizationId });
                await manager.upsert(TeamMembership_1.TeamMembership, { teamId: organizationId, userId: actorId, teamRoleId }, ["teamId", "userId"]);
            }
            if (!invite.metadata?.isLinkInvite)
                invite.status = Invitation_1.InvitationStatus.ACCEPTED;
            invite.metadata = { ...invite.metadata, acceptedAt: new Date(), acceptedByUserId: actorId };
            await manager.save(invite);
            await manager.query("DELETE FROM organization_join_requests WHERE org_id=$1 AND user_id=$2", [organizationId, actorId]);
            await manager.save(ActivityLog_1.ActivityLog, { action: ActivityLog_1.ActivityAction.MEMBER_JOINED, actor: { id: actorId }, targetUser: { id: actorId }, team: { id: organizationId } });
            return { user: { id: actorId, fullName: user.fullName }, organization: team, permissions };
        });
    }
    async getInvitePreview(token) {
        const invite = await this.inviteRepo.findOne({
            where: { token },
            relations: ["organization"],
        });
        if (!invite)
            throw new Error("Invitation not found");
        if (invite.status !== "pending")
            throw new Error("Invitation is no longer valid");
        if (invite.expiresAt < new Date())
            throw new Error("Invitation has expired");
        const org = invite.organization ||
            (await this.organizationRepo.findOne({ where: { id: invite.organizationId } }));
        return {
            organizationId: invite.organizationId,
            organizationName: org?.name || "Organization",
            role: invite.metadata?.legacyRole || "MEMBER",
            permissions: invite.metadata?.permissions || [],
            isLinkInvite: !!invite.metadata?.isLinkInvite,
            expiresAt: invite.expiresAt,
        };
    }
    async inviteMember(actorId, teamId, email, role, permissions = [], teamRoleId) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        const validPermissions = this.sanitizePermissions(permissions);
        await this.assertRoleAssignment(actorId, teamId, role, validPermissions, teamRoleId);
        const token = crypto_1.default.randomBytes(32).toString("hex");
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 48);
        const roleEntity = await this.roleRepo.findOne({ where: { name: role } });
        const invite = this.inviteRepo.create({
            email,
            token,
            organizationId: teamId,
            role: roleEntity ?? undefined,
            roleId: roleEntity?.id,
            expiresAt,
            status: "pending",
            type: "organization",
            invitedBy: { id: actor.id },
            metadata: {
                isLinkInvite: false,
                permissions: validPermissions,
                legacyRole: role,
                teamRoleId,
            },
        });
        await this.inviteRepo.save(invite);
        await this.activityLogService.log({
            action: ActivityLog_1.ActivityAction.MEMBER_INVITED,
            actorId,
            teamId,
            details: `Invitation sent to ${email} with role ${role}`,
        });
        const inviteUrl = `${this.frontendBaseUrl()}/join?token=${token}&email=${encodeURIComponent(email)}`;
        return { token, inviteUrl, emailSent: false, permissions: validPermissions };
    }
    async addMemberManually(actorId, teamId, name, email, role) {
        await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, role);
        const team = await this.teamRepo.findOne({ where: { id: teamId } });
        if (!team)
            throw new Error("Organization not found");
        const existingUser = await this.userRepo.findOne({ where: { email }, relations: ["team"] });
        let savedUser;
        if (existingUser)
            return this.addExistingUser(actorId, teamId, existingUser.id, role);
        {
            const tempPassword = crypto_1.default.randomBytes(8).toString("hex");
            const hashedPassword = await (0, auth_1.hashPassword)(tempPassword);
            const createdUser = this.userRepo.create({ fullName: name, email, password: hashedPassword, legacyRole: role, team, organizationId: team.id });
            savedUser = await this.userRepo.save(createdUser);
        }
        const existingMembership = await this.userOrganizationRepo.findOne({
            where: { userId: savedUser.id, organizationId: team.id }
        });
        if (!existingMembership) {
            await this.userOrganizationRepo.save(this.userOrganizationRepo.create({
                userId: savedUser.id,
                organizationId: team.id,
                role: role === User_1.UserRole.SUPER_ADMIN || role === User_1.UserRole.SUDO_ADMIN ? UserOrganization_1.OrgMemberRole.ADMIN : UserOrganization_1.OrgMemberRole.MEMBER
            }));
        }
        await this.activityLogService.log({ action: ActivityLog_1.ActivityAction.MEMBER_ADDED, actorId, targetUserId: savedUser.id, teamId, details: `${savedUser.email} added manually with role ${role}` });
        return savedUser;
    }
    async updateMemberRole(actorId, teamId, memberId, role) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, role);
        if ((await (0, ProjectAccess_1.organizationAccess)(actorId, teamId)).role !== "OWNER")
            throw new Error("Organization owner permission required");
        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId)
            throw new Error("Member not found in organization");
        if ([User_1.UserRole.SUDO_ADMIN, User_1.UserRole.SUPER_ADMIN].includes(role))
            throw new Error("Platform roles cannot be assigned here");
        const organization = await this.organizationRepo.findOneBy({ id: teamId });
        const membership = await this.userOrganizationRepo.findOneBy({ organizationId: teamId, userId: memberId });
        if (organization?.ownerId === memberId || membership?.role === UserOrganization_1.OrgMemberRole.OWNER ||
            [User_1.UserRole.SUDO_ADMIN, User_1.UserRole.SUPER_ADMIN].includes(member.legacyRole))
            throw new Error("Owner and platform roles are protected");
        member.legacyRole = role;
        const saved = await this.userRepo.save(member);
        await this.activityLogService.log({ action: ActivityLog_1.ActivityAction.MEMBER_ROLE_UPDATED, actorId, targetUserId: memberId, teamId, details: `${saved.email} role changed to ${role}` });
        return saved;
    }
    async removeMember(actorId, teamId, memberId) {
        await this.ensureMemberManager(actorId, teamId);
        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId)
            throw new Error("Member not found in organization");
        const organization = await this.organizationRepo.findOneBy({ id: teamId });
        const membership = await this.userOrganizationRepo.findOneBy({ organizationId: teamId, userId: memberId });
        if (organization?.ownerId === memberId || membership?.role === UserOrganization_1.OrgMemberRole.OWNER)
            throw new Error("Organization owners are protected");
        member.team = undefined;
        member.organizationId = undefined;
        if (member.legacyRole !== User_1.UserRole.SUDO_ADMIN)
            member.legacyRole = User_1.UserRole.MEMBER;
        const saved = await this.userRepo.save(member);
        await this.userOrganizationRepo.delete({ userId: memberId, organizationId: teamId });
        await this.activityLogService.log({ action: ActivityLog_1.ActivityAction.MEMBER_REMOVED, actorId, targetUserId: memberId, teamId, details: `${saved.email} removed from organization` });
        return { id: saved.id, email: saved.email };
    }
    async getMembers(teamId) {
        const team = await this.teamRepo.findOne({ where: { id: teamId }, relations: ["members"] });
        if (!team)
            throw new Error("Organization not found");
        const members = await this.userOrganizationRepo.find({
            where: { organizationId: teamId, employmentStatus: "active" }, relations: ["user"],
        });
        return [...new Map([...team.members, ...members.map(member => member.user)].filter(user => user.isActive).map(user => [user.id, user])).values()];
    }
    async getActivity(teamId, limit = 50) {
        await this.teamRepo.findOneOrFail({ where: { id: teamId } });
        return this.activityLogService.getTeamActivity(teamId, limit);
    }
    async getMemberPermissions(actorId, teamId, memberId) {
        await this.ensureMemberManager(actorId, teamId);
        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId)
            throw new Error("Member not found in organization");
        const explicit = await this.permissionRepo.find({ where: { team: { id: teamId }, user: { id: memberId } } });
        const effective = await this.permissionService.getEffectivePermissions(member);
        return { memberId, explicitPermissions: explicit.map((entry) => entry.permission), effectivePermissions: Array.from(effective) };
    }
    async setMemberPermissions(actorId, teamId, memberId, permissions) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, User_1.UserRole.MEMBER, permissions);
        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId)
            throw new Error("Member not found in organization");
        if (member.id === actor.id && permissions.includes(access_1.PermissionKey.MEMBER_MANAGE) === false) {
            throw new Error("You cannot revoke your own member management permission");
        }
        const deduped = Array.from(new Set(permissions));
        const validPermissions = deduped.filter((permission) => Object.values(access_1.PermissionKey).includes(permission));
        await this.permissionRepo.delete({ team: { id: teamId }, user: { id: memberId } });
        if (validPermissions.length > 0) {
            const rows = validPermissions.map((permission) => this.permissionRepo.create({ team: { id: teamId }, user: { id: memberId }, grantedBy: { id: actor.id }, permission }));
            await this.permissionRepo.save(rows);
        }
        await this.activityLogService.log({ action: ActivityLog_1.ActivityAction.MEMBER_ROLE_UPDATED, actorId, targetUserId: memberId, teamId, details: `Updated member permissions: ${validPermissions.join(", ") || "none"}` });
        return this.getMemberPermissions(actorId, teamId, memberId);
    }
}
exports.OrganizationService = OrganizationService;
exports.organizationService = new OrganizationService();
