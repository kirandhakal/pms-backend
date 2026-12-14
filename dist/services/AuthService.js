"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const data_source_1 = require("../config/data-source");
const User_1 = require("../entities/User");
const Session_1 = require("../entities/Session");
const auth_1 = require("../utils/auth");
const errorHandler_1 = require("../middlewares/errorHandler");
class AuthService {
    constructor() {
        this.userRepo = data_source_1.AppDataSource.getRepository(User_1.User);
        this.sessionRepo = data_source_1.AppDataSource.getRepository(Session_1.Session);
    }
    async register(data) {
        const normalizedEmail = data.email.trim().toLowerCase();
        const existing = await this.userRepo.findOne({ where: { email: normalizedEmail } });
        if (existing) {
            throw new errorHandler_1.ApiError("Email is already in use", 409);
        }
        // Generate username if not provided
        let username = data.username?.trim().toLowerCase();
        if (!username) {
            username = normalizedEmail.split("@")[0] + Math.floor(Math.random() * 1000);
        }
        // Check username uniqueness
        const existingUsername = await this.userRepo.findOne({ where: { username } });
        if (existingUsername) {
            throw new errorHandler_1.ApiError("Username is already taken", 409);
        }
        const user = this.userRepo.create({
            fullName: data.fullName,
            email: normalizedEmail,
            username,
            password: await (0, auth_1.hashPassword)(data.password),
            legacyRole: User_1.UserRole.USER,
            isActive: true
        });
        const saved = await this.userRepo.save(user);
        return {
            id: saved.id,
            fullName: saved.fullName,
            username: saved.username,
            email: saved.email,
            legacyRole: saved.legacyRole,
            isActive: saved.isActive,
            createdAt: saved.createdAt,
            updatedAt: saved.updatedAt
        };
    }
    async login(email, password) {
        const normalizedEmail = email.trim().toLowerCase();
        const user = await this.userRepo.findOne({
            where: { email: normalizedEmail },
            relations: ["team"],
            select: ["id", "password", "legacyRole", "fullName", "username", "email", "avatarUrl", "organizationId", "isActive"]
        });
        if (!user || !(await (0, auth_1.comparePassword)(password, user.password))) {
            throw new errorHandler_1.ApiError("Invalid credentials", 401);
        }
        if (!user.isActive) {
            throw new errorHandler_1.ApiError("User account is inactive", 403);
        }
        const token = (0, auth_1.generateToken)({ id: user.id, legacyRole: user.legacyRole });
        const session = this.sessionRepo.create({
            user,
            token,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        });
        await this.sessionRepo.save(session);
        return {
            token,
            user: {
                id: user.id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                legacyRole: user.legacyRole,
                avatarUrl: user.avatarUrl,
                organizationId: user.organizationId,
                team: user.team ? { id: user.team.id, name: user.team.name } : undefined,
                isActive: user.isActive
            }
        };
    }
    async logout(token) {
        const session = await this.sessionRepo.findOne({ where: { token } });
        if (session) {
            session.isActive = false;
            await this.sessionRepo.save(session);
        }
    }
    async getCurrentUser(userId) {
        const user = await this.userRepo.findOne({
            where: { id: userId },
            relations: ["team", "userOrganizations", "userOrganizations.organization"]
        });
        if (!user) {
            throw new errorHandler_1.ApiError("User not found", 404);
        }
        const organizations = (user.userOrganizations ?? []).filter(membership => membership.employmentStatus === "active" && membership.organization?.isActive).map((membership) => ({
            id: membership.organization?.id ?? membership.organizationId,
            name: membership.organization?.name ?? "",
            slug: membership.organization?.slug ?? "",
            role: membership.role
        }));
        return {
            id: user.id,
            fullName: user.fullName,
            username: user.username,
            email: user.email,
            legacyRole: user.legacyRole,
            avatarUrl: user.avatarUrl,
            organizationId: user.organizationId,
            organizations,
            team: user.team ? { id: user.team.id, name: user.team.name } : undefined,
            isActive: user.isActive,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
        };
    }
    async updateProfile(userId, data) {
        const user = await this.userRepo.findOne({ where: { id: userId } });
        if (!user) {
            throw new errorHandler_1.ApiError("User not found", 404);
        }
        if (data.email && data.email !== user.email) {
            const normalizedEmail = data.email.trim().toLowerCase();
            const existing = await this.userRepo.findOne({ where: { email: normalizedEmail } });
            if (existing && existing.id !== userId) {
                throw new errorHandler_1.ApiError("Email is already in use", 409);
            }
            user.email = normalizedEmail;
        }
        if (data.fullName) {
            user.fullName = data.fullName;
        }
        const saved = await this.userRepo.save(user);
        return {
            id: saved.id,
            fullName: saved.fullName,
            email: saved.email,
            legacyRole: saved.legacyRole,
            isActive: saved.isActive,
            createdAt: saved.createdAt,
            updatedAt: saved.updatedAt
        };
    }
    async changePassword(userId, currentPassword, newPassword) {
        const user = await this.userRepo.findOne({
            where: { id: userId },
            select: ["id", "password"]
        });
        if (!user) {
            throw new errorHandler_1.ApiError("User not found", 404);
        }
        const isMatch = await (0, auth_1.comparePassword)(currentPassword, user.password);
        if (!isMatch) {
            throw new errorHandler_1.ApiError("Current password is incorrect", 400);
        }
        user.password = await (0, auth_1.hashPassword)(newPassword);
        await this.userRepo.save(user);
        await this.sessionRepo
            .createQueryBuilder()
            .update(Session_1.Session)
            .set({ isActive: false })
            .where("\"userId\" = :userId", { userId })
            .andWhere("\"isActive\" = :isActive", { isActive: true })
            .execute();
        return { message: "Password changed successfully. Please login again." };
    }
    async createAdmin(data) {
        const normalizedEmail = data.email.trim().toLowerCase();
        const existing = await this.userRepo.findOne({ where: { email: normalizedEmail } });
        if (existing) {
            throw new errorHandler_1.ApiError("Email is already in use", 409);
        }
        const user = this.userRepo.create({
            fullName: data.fullName,
            email: normalizedEmail,
            password: await (0, auth_1.hashPassword)(data.password),
            legacyRole: User_1.UserRole.ADMIN,
            isActive: true
        });
        const saved = await this.userRepo.save(user);
        return {
            id: saved.id,
            fullName: saved.fullName,
            email: saved.email,
            legacyRole: saved.legacyRole,
            isActive: saved.isActive,
            createdAt: saved.createdAt,
            updatedAt: saved.updatedAt
        };
    }
    async createSuperAdmin(data) {
        const exists = await this.userRepo.findOne({ where: { legacyRole: User_1.UserRole.SUPER_ADMIN } });
        if (exists) {
            throw new errorHandler_1.ApiError("Super admin already exists", 409);
        }
        const normalizedEmail = data.email.trim().toLowerCase();
        const existingEmail = await this.userRepo.findOne({ where: { email: normalizedEmail } });
        if (existingEmail) {
            throw new errorHandler_1.ApiError("Email is already in use", 409);
        }
        const user = this.userRepo.create({
            fullName: data.fullName,
            email: normalizedEmail,
            password: await (0, auth_1.hashPassword)(data.password),
            legacyRole: User_1.UserRole.SUPER_ADMIN,
            isActive: true
        });
        const saved = await this.userRepo.save(user);
        return {
            id: saved.id,
            fullName: saved.fullName,
            email: saved.email,
            legacyRole: saved.legacyRole,
            isActive: saved.isActive,
            createdAt: saved.createdAt,
            updatedAt: saved.updatedAt
        };
    }
}
exports.AuthService = AuthService;
