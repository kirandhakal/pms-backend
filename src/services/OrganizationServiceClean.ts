import crypto from "crypto";
import { organizationAccess } from "./ProjectAccess";
import { ILike } from "typeorm";
import { AppDataSource } from "../config/data-source";
import { Team } from "../entities/Team";
import { TeamMembership } from "../entities/TeamMembership";
import { TeamRole } from "../entities/TeamRole";
import { Invitation, InvitationStatus } from "../entities/Invitation";
import { User, UserRole } from "../entities/User";
import { hashPassword } from "../utils/auth";
import { ActivityAction, ActivityLog } from "../entities/ActivityLog";
import { ActivityLogService } from "./ActivityLogService";
import { CREATOR_CONTROLLED_PERMISSIONS, PermissionKey } from "../constants/access";
import { OrganizationPermission } from "../entities/OrganizationPermission";
import { PermissionService } from "./PermissionService";
import { Role } from "../entities/Role";
import { Organization } from "../entities/Organization";
import { OrgMemberRole, UserOrganization } from "../entities/UserOrganization";
import { teamRoleService } from "./TeamRoleService";

export class OrganizationService {
    private teamRepo = AppDataSource.getRepository(Team);
    private userRepo = AppDataSource.getRepository(User);
    private inviteRepo = AppDataSource.getRepository(Invitation);
    private permissionRepo = AppDataSource.getRepository(OrganizationPermission);
    private activityLogService = new ActivityLogService();
    private permissionService = new PermissionService();
    private roleRepo = AppDataSource.getRepository(Role);
    private organizationRepo = AppDataSource.getRepository(Organization);
    private userOrganizationRepo = AppDataSource.getRepository(UserOrganization);

    private async ensureMemberManager(actorId: string, teamId: string) {
        const access = await organizationAccess(actorId, teamId);
        const grant = await this.permissionRepo.existsBy({ team:{id:teamId}, user:{id:actorId}, permission:PermissionKey.MEMBER_MANAGE });
        if (!access.admin && !grant) throw new Error("You do not have permission to manage members");
        return access.user;
    }

    private async assertRoleAssignment(actorId: string, teamId: string, role: UserRole, permissions: PermissionKey[] = [], teamRoleId?: string) {
        if (!Object.values(UserRole).includes(role) || [UserRole.SUDO_ADMIN,UserRole.SUPER_ADMIN].includes(role)) {
            throw new Error("Invalid organization role");
        }
        const access = await organizationAccess(actorId, teamId);
        const grant = await this.permissionRepo.existsBy({team:{id:teamId},user:{id:actorId},permission:PermissionKey.ROLE_ASSIGN});
        if ((role!==UserRole.MEMBER || permissions.length || teamRoleId) && access.role!=="OWNER" && !grant) {
            throw new Error("Role assignment permission required");
        }
        if ((role===UserRole.ADMIN || permissions.some(permission=>CREATOR_CONTROLLED_PERMISSIONS.has(permission))) && access.role!=="OWNER") {
            throw new Error("Organization owner permission required");
        }
        if(teamRoleId && !await AppDataSource.getRepository(TeamRole).existsBy({id:teamRoleId,organizationId:teamId})) {
            throw new Error("Role does not belong to this organization");
        }
    }

    async searchOrganizations(query?: string) {
        const where = query ? { name: ILike(`%${query}%`) } : {};
        const teams = await this.teamRepo.find({ where, relations: ["members"], order: { createdAt: "DESC" }, take: 30 });
        return teams.map((team) => ({ id: team.id, name: team.name, createdAt: team.createdAt, membersCount: team.members?.length ?? 0 }));
    }

    private frontendBaseUrl() {
        return (process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
    }

    private sanitizePermissions(permissions?: string[]): PermissionKey[] {
        if (!Array.isArray(permissions)) return [];
        return Array.from(
            new Set(
                permissions.filter((p): p is PermissionKey =>
                    Object.values(PermissionKey).includes(p as PermissionKey)
                )
            )
        );
    }

    private async applyPermissions(
        actorId: string,
        teamId: string,
        memberId: string,
        permissions: PermissionKey[]
    ) {
        await this.permissionRepo.delete({ team: { id: teamId } as any, user: { id: memberId } as any });
        if (permissions.length === 0) return;
        const rows = permissions.map((permission) =>
            this.permissionRepo.create({
                team: { id: teamId } as Team,
                user: { id: memberId } as User,
                grantedBy: { id: actorId } as User,
                permission,
            })
        );
        await this.permissionRepo.save(rows);
    }

    /**
     * Search platform users by username / name / email to add to the org.
     * Excludes users already in this organization.
     */
    async searchUsersForOrg(actorId: string, teamId: string, query: string) {
        await this.ensureMemberManager(actorId, teamId);
        const trimmed = query.trim();
        if (!trimmed) return [];

        const users = await this.userRepo.find({
            where: [
                { username: ILike(`%${trimmed}%`) },
                { fullName: ILike(`%${trimmed}%`) },
                { email: ILike(`%${trimmed}%`) },
            ],
            take: 25,
            select: ["id", "username", "fullName", "email"],
        });

        const results = [];
        for (const u of users) {
            if (u.id === actorId) continue;
            const membership = await this.userOrganizationRepo.findOne({
                where: { userId: u.id, organizationId: teamId },
            });
            if (membership) continue;
            // Also skip if user.team points at this org
            const full = await this.userRepo.findOne({
                where: { id: u.id },
                relations: ["team"],
                select: ["id", "username", "fullName", "email"],
            });
            if (full?.team?.id === teamId) continue;

            results.push({
                id: u.id,
                username: u.username,
                fullName: u.fullName,
                email: u.email,
            });
            if (results.length >= 15) break;
        }
        return results;
    }

    /**
     * Add an existing platform user to the organization with role + permissions.
     */
    async addExistingUser(
        actorId: string,
        teamId: string,
        userId: string,
        role: UserRole = UserRole.MEMBER,
        permissions: PermissionKey[] = [],
        teamRoleId?: string
    ) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, role, permissions, teamRoleId);

        const team = await this.teamRepo.findOne({ where: { id: teamId } });
        if (!team) throw new Error("Organization not found");

        const user = await this.userRepo.findOne({ where: { id: userId }, relations: ["team"] });
        if (!user) throw new Error("User not found");

        const existingMembership = await this.userOrganizationRepo.findOne({
            where: { userId, organizationId: teamId },
        });
        if (existingMembership) throw new Error("User is already a member of this organization");

        if (!user.isActive) throw new Error("User is inactive");
        const savedUser = user;
        await AppDataSource.transaction(async manager => {
            await manager.insert(UserOrganization, { userId, organizationId:teamId,
                role: role === UserRole.ADMIN ? OrgMemberRole.ADMIN : OrgMemberRole.MEMBER });
            await manager.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
                VALUES($1,$2,$3,'enrollment','Existing account enrolled',now(),'applied','{}')`,[teamId,userId,actorId]);
        });

        const validPermissions = this.sanitizePermissions(permissions);
        if (validPermissions.length > 0) {
            await this.applyPermissions(actorId, teamId, savedUser.id, validPermissions);
        }

        if (teamRoleId) {
            try {
                await teamRoleService.addTeamMember(teamId, savedUser.id, teamRoleId);
            } catch {
                // optional sub-role
            }
        }

        await this.activityLogService.log({
            action: ActivityAction.MEMBER_ADDED,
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
    async createInviteLink(
        actorId: string,
        teamId: string,
        options: {
            role?: UserRole;
            permissions?: PermissionKey[];
            teamRoleId?: string;
            expiresInHours?: number;
        } = {}
    ) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        const permissions = this.sanitizePermissions(options.permissions);
        const role = options.role || UserRole.MEMBER;
        await this.assertRoleAssignment(actorId, teamId, role, permissions, options.teamRoleId);
        const token = crypto.randomBytes(32).toString("hex");
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + (options.expiresInHours ?? 168)); // 7 days default

        const roleEntity = await this.roleRepo.findOne({ where: { name: role } as any });
        const invite = this.inviteRepo.create({
            email: `link-invite+${token.slice(0, 8)}@invite.local`,
            token,
            organizationId: teamId,
            role: roleEntity ?? undefined,
            roleId: roleEntity?.id,
            expiresAt,
            status: "pending" as any,
            type: "organization" as any,
            invitedBy: { id: actor.id } as User,
            metadata: {
                isLinkInvite: true,
                permissions,
                legacyRole: role,
                teamRoleId: options.teamRoleId,
            },
        });

        await this.inviteRepo.save(invite);
        await this.activityLogService.log({
            action: ActivityAction.MEMBER_INVITED,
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
    async joinViaInviteToken(actorId: string, token: string) {
        return AppDataSource.transaction(async manager => {
            const invite = await manager.findOne(Invitation, {
                where: { token, status: InvitationStatus.PENDING },
                lock: { mode: "pessimistic_write" },
            });
            if (!invite || invite.expiresAt <= new Date()) throw new Error("Invitation is invalid or expired");
            const user = await manager.findOneBy(User, {id:actorId, isActive:true});
            if (!user || (!invite.metadata?.isLinkInvite && invite.email.toLowerCase() !== user.email.toLowerCase())) {
                throw new Error("Invitation belongs to a different account");
            }
            const organizationId = invite.organizationId;
            const team = await manager.findOneByOrFail(Team, {id:organizationId});
            if (await manager.existsBy(UserOrganization, {userId:actorId, organizationId})) {
                throw new Error("You are already a member of this organization");
            }
            const role = invite.metadata?.legacyRole;
            await manager.insert(UserOrganization, {
                userId:actorId, organizationId,
                role: role === UserRole.ADMIN || role === UserRole.SUPER_ADMIN ? OrgMemberRole.ADMIN : OrgMemberRole.MEMBER,
            });
            await manager.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
                VALUES($1,$2,$3,'enrollment','Invitation accepted',now(),'applied','{}')`,[organizationId,actorId,actorId]);
            const permissions = this.sanitizePermissions(invite.metadata?.permissions);
            if (permissions.length) {
                await manager.save(OrganizationPermission, permissions.map(permission => ({
                    permission, team:{id:organizationId}, user:{id:actorId}, grantedBy:invite.invitedById ? {id:invite.invitedById} : undefined,
                })));
            }
            const teamRoleId = invite.metadata?.teamRoleId;
            if (teamRoleId) {
                await manager.findOneByOrFail(TeamRole,{id:teamRoleId,organizationId});
                await manager.upsert(TeamMembership,{teamId:organizationId,userId:actorId,teamRoleId},["teamId","userId"]);
            }
            if (!invite.metadata?.isLinkInvite) invite.status=InvitationStatus.ACCEPTED;
            invite.metadata={...invite.metadata,acceptedAt:new Date(),acceptedByUserId:actorId};
            await manager.save(invite);
            await manager.query("DELETE FROM organization_join_requests WHERE org_id=$1 AND user_id=$2",[organizationId,actorId]);
            await manager.save(ActivityLog,{action:ActivityAction.MEMBER_JOINED,actor:{id:actorId},targetUser:{id:actorId},team:{id:organizationId}});
            return {user:{id:actorId,fullName:user.fullName},organization:team,permissions};
        });
    }

    async getInvitePreview(token: string) {
        const invite = await this.inviteRepo.findOne({
            where: { token },
            relations: ["organization"],
        });
        if (!invite) throw new Error("Invitation not found");
        if (invite.status !== ("pending" as any)) throw new Error("Invitation is no longer valid");
        if (invite.expiresAt < new Date()) throw new Error("Invitation has expired");

        const org =
            invite.organization ||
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

    async inviteMember(
        actorId: string,
        teamId: string,
        email: string,
        role: UserRole,
        permissions: PermissionKey[] = [],
        teamRoleId?: string
    ) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        const validPermissions = this.sanitizePermissions(permissions);
        await this.assertRoleAssignment(actorId, teamId, role, validPermissions, teamRoleId);

        const token = crypto.randomBytes(32).toString("hex");
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 48);

        const roleEntity = await this.roleRepo.findOne({ where: { name: role } as any });
        const invite = this.inviteRepo.create({
            email,
            token,
            organizationId: teamId,
            role: roleEntity ?? undefined,
            roleId: roleEntity?.id,
            expiresAt,
            status: "pending" as any,
            type: "organization" as any,
            invitedBy: { id: actor.id } as User,
            metadata: {
                isLinkInvite: false,
                permissions: validPermissions,
                legacyRole: role,
                teamRoleId,
            },
        });

        await this.inviteRepo.save(invite);
        await this.activityLogService.log({
            action: ActivityAction.MEMBER_INVITED,
            actorId,
            teamId,
            details: `Invitation sent to ${email} with role ${role}`,
        });

        const inviteUrl = `${this.frontendBaseUrl()}/join?token=${token}&email=${encodeURIComponent(email)}`;
        return { token, inviteUrl, emailSent: false, permissions: validPermissions };
    }

    async addMemberManually(actorId: string, teamId: string, name: string, email: string, role: UserRole) {
        await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, role);
        const team = await this.teamRepo.findOne({ where: { id: teamId } });
        if (!team) throw new Error("Organization not found");

        const existingUser = await this.userRepo.findOne({ where: { email }, relations: ["team"] });
        let savedUser: User;
        if (existingUser) return this.addExistingUser(actorId, teamId, existingUser.id, role);
        {
            const tempPassword = crypto.randomBytes(8).toString("hex");
            const hashedPassword = await hashPassword(tempPassword);
            const createdUser = this.userRepo.create({ fullName: name, email, password: hashedPassword, legacyRole: role, team, organizationId: team.id });
            savedUser = await this.userRepo.save(createdUser);
        }

        const existingMembership = await this.userOrganizationRepo.findOne({
            where: { userId: savedUser.id, organizationId: team.id }
        });
        if (!existingMembership) {
            await this.userOrganizationRepo.save(
                this.userOrganizationRepo.create({
                    userId: savedUser.id,
                    organizationId: team.id,
                    role: role === UserRole.SUPER_ADMIN || role === UserRole.SUDO_ADMIN ? OrgMemberRole.ADMIN : OrgMemberRole.MEMBER
                })
            );
        }

        await this.activityLogService.log({ action: ActivityAction.MEMBER_ADDED, actorId, targetUserId: savedUser.id, teamId, details: `${savedUser.email} added manually with role ${role}` });
        return savedUser;
    }

    async updateMemberRole(actorId: string, teamId: string, memberId: string, role: UserRole) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, role);
        if ((await organizationAccess(actorId,teamId)).role!=="OWNER") throw new Error("Organization owner permission required");
        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId) throw new Error("Member not found in organization");

        if ([UserRole.SUDO_ADMIN, UserRole.SUPER_ADMIN].includes(role)) throw new Error("Platform roles cannot be assigned here");
        const organization = await this.organizationRepo.findOneBy({ id: teamId });
        const membership = await this.userOrganizationRepo.findOneBy({ organizationId: teamId, userId: memberId });
        if (organization?.ownerId === memberId || membership?.role === OrgMemberRole.OWNER ||
            [UserRole.SUDO_ADMIN, UserRole.SUPER_ADMIN].includes(member.legacyRole)) throw new Error("Owner and platform roles are protected");
        member.legacyRole = role;
        const saved = await this.userRepo.save(member);
        await this.activityLogService.log({ action: ActivityAction.MEMBER_ROLE_UPDATED, actorId, targetUserId: memberId, teamId, details: `${saved.email} role changed to ${role}` });
        return saved;
    }

    async removeMember(actorId: string, teamId: string, memberId: string) {
        await this.ensureMemberManager(actorId, teamId);
        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId) throw new Error("Member not found in organization");

        const organization = await this.organizationRepo.findOneBy({ id: teamId });
        const membership = await this.userOrganizationRepo.findOneBy({ organizationId: teamId, userId: memberId });
        if (organization?.ownerId === memberId || membership?.role === OrgMemberRole.OWNER) throw new Error("Organization owners are protected");
        member.team = undefined;
        member.organizationId = undefined;
        if (member.legacyRole !== UserRole.SUDO_ADMIN) member.legacyRole = UserRole.MEMBER;
        const saved = await this.userRepo.save(member);

        await this.userOrganizationRepo.delete({ userId: memberId, organizationId: teamId });

        await this.activityLogService.log({ action: ActivityAction.MEMBER_REMOVED, actorId, targetUserId: memberId, teamId, details: `${saved.email} removed from organization` });
        return { id: saved.id, email: saved.email };
    }

    async getMembers(teamId: string) {
        const team = await this.teamRepo.findOne({ where: { id: teamId }, relations: ["members"] });
        if (!team) throw new Error("Organization not found");
        const members = await this.userOrganizationRepo.find({
            where:{organizationId:teamId,employmentStatus:"active"},relations:["user"],
        });
        return [...new Map([...team.members,...members.map(member=>member.user)].filter(user=>user.isActive).map(user=>[user.id,user])).values()];
    }

    async getActivity(teamId: string, limit = 50) {
        await this.teamRepo.findOneOrFail({ where: { id: teamId } });
        return this.activityLogService.getTeamActivity(teamId, limit);
    }

    async getMemberPermissions(actorId: string, teamId: string, memberId: string) {
        await this.ensureMemberManager(actorId, teamId);
        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId) throw new Error("Member not found in organization");

        const explicit = await this.permissionRepo.find({ where: { team: { id: teamId } as any, user: { id: memberId } as any } });
        const effective = await this.permissionService.getEffectivePermissions(member);

        return { memberId, explicitPermissions: explicit.map((entry) => entry.permission), effectivePermissions: Array.from(effective) };
    }

    async setMemberPermissions(actorId: string, teamId: string, memberId: string, permissions: PermissionKey[]) {
        const actor = await this.ensureMemberManager(actorId, teamId);
        await this.assertRoleAssignment(actorId, teamId, UserRole.MEMBER, permissions);

        const member = await this.userRepo.findOne({ where: { id: memberId }, relations: ["team"] });
        if (!member || member.team?.id !== teamId) throw new Error("Member not found in organization");

        if (member.id === actor.id && permissions.includes(PermissionKey.MEMBER_MANAGE) === false) {
            throw new Error("You cannot revoke your own member management permission");
        }

        const deduped = Array.from(new Set(permissions));
        const validPermissions = deduped.filter((permission) => Object.values(PermissionKey).includes(permission));

        await this.permissionRepo.delete({ team: { id: teamId } as any, user: { id: memberId } as any });
        if (validPermissions.length > 0) {
            const rows = validPermissions.map((permission) => this.permissionRepo.create({ team: { id: teamId } as Team, user: { id: memberId } as User, grantedBy: { id: actor.id } as User, permission }));
            await this.permissionRepo.save(rows);
        }

        await this.activityLogService.log({ action: ActivityAction.MEMBER_ROLE_UPDATED, actorId, targetUserId: memberId, teamId, details: `Updated member permissions: ${validPermissions.join(", ") || "none"}` });
        return this.getMemberPermissions(actorId, teamId, memberId);
    }
}

export const organizationService = new OrganizationService();