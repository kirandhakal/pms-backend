"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.departmentInput = void 0;
exports.lockOrganization = lockOrganization;
exports.saveDepartment = saveDepartment;
exports.departmentResponsibilities = departmentResponsibilities;
const zod_1 = require("zod");
const Department_1 = require("../entities/Department");
const Organization_1 = require("../entities/Organization");
const User_1 = require("../entities/User");
const UserOrganization_1 = require("../entities/UserOrganization");
const errorHandler_1 = require("../middlewares/errorHandler");
exports.departmentInput = zod_1.z.object({
    id: zod_1.z.uuid().optional(),
    name: zod_1.z.string().trim().min(1).max(100),
    description: zod_1.z.string().trim().max(2000).optional(),
    code: zod_1.z.string().trim().min(1).max(40).nullable().optional(),
    managerId: zod_1.z.uuid().nullable().optional(),
    parentId: zod_1.z.uuid().nullable().optional(),
});
async function lockOrganization(manager, organizationId) {
    const organization = await manager.findOne(Organization_1.Organization, {
        where: { id: organizationId, isActive: true },
        lock: { mode: "pessimistic_write" },
    });
    if (!organization)
        throw new errorHandler_1.ApiError("Organization not found", 404);
    return organization;
}
async function saveDepartment(manager, organizationId, input) {
    await lockOrganization(manager, organizationId);
    const { id, ...values } = input;
    const departments = await manager.findBy(Department_1.Department, { organizationId });
    const existing = departments.find(department => department.id === id);
    if (id && !existing?.isActive)
        throw new errorHandler_1.ApiError("Active department not found", 404);
    if (departments.some(department => department.id !== id && department.name.trim().toLowerCase() === values.name.toLowerCase())) {
        throw new errorHandler_1.ApiError("This department name is already in use", 409);
    }
    if (values.managerId && (!await manager.existsBy(User_1.User, { id: values.managerId, isActive: true }) || !await manager.existsBy(UserOrganization_1.UserOrganization, {
        organizationId, userId: values.managerId, employmentStatus: "active",
    })))
        throw new errorHandler_1.ApiError("Choose an active organization member as department head", 400);
    const visited = new Set([id]);
    for (let parentId = values.parentId; parentId;) {
        if (visited.has(parentId))
            throw new errorHandler_1.ApiError("Department parent would create a cycle", 400);
        const parent = departments.find(department => department.id === parentId && department.isActive);
        if (!parent)
            throw new errorHandler_1.ApiError("Choose an active parent in this organization", 400);
        visited.add(parentId);
        parentId = parent.parentId;
    }
    return manager.save(Department_1.Department, { ...existing, ...values, organizationId });
}
async function departmentResponsibilities(manager, organizationId, id) {
    const department = await manager.findOneBy(Department_1.Department, { organizationId, id });
    if (!department)
        throw new errorHandler_1.ApiError("Department not found", 404);
    const [members, teams, tasks, children] = await Promise.all([
        manager.query(`SELECT u.id,u.name FROM user_organizations m JOIN users u ON u.id=m."userId"
            WHERE m."organizationId"=$1 AND m."primaryDepartmentId"=$2 AND m."employmentStatus"='active' ORDER BY u.name`, [organizationId, id]),
        manager.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 AND archived_at IS NULL AND $2=ANY(department_ids) ORDER BY name", [organizationId, id]),
        manager.query(`SELECT t.id,t.name,t.status,p.name AS project FROM tasks t LEFT JOIN projects p ON p.id=t."projectId"
            WHERE t."departmentId"=$2 AND (p."teamId"=$1 OR (t."projectId" IS NULL AND t."teamId"=$1)) AND NOT t."isArchived"`, [organizationId, id]),
        manager.findBy(Department_1.Department, { organizationId, parentId: id, isActive: true }),
    ]);
    return { department, members, teams, tasks, children };
}
