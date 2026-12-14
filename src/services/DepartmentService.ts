import { EntityManager } from "typeorm";
import { z } from "zod";
import { Department } from "../entities/Department";
import { Organization } from "../entities/Organization";
import { User } from "../entities/User";
import { UserOrganization } from "../entities/UserOrganization";
import { ApiError } from "../middlewares/errorHandler";

export const departmentInput = z.object({
    id: z.uuid().optional(),
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(2000).optional(),
    code: z.string().trim().min(1).max(40).nullable().optional(),
    managerId: z.uuid().nullable().optional(),
    parentId: z.uuid().nullable().optional(),
});

export async function lockOrganization(manager: EntityManager, organizationId: string) {
    const organization = await manager.findOne(Organization, {
        where: { id: organizationId, isActive: true },
        lock: { mode: "pessimistic_write" },
    });
    if (!organization) throw new ApiError("Organization not found", 404);
    return organization;
}

export async function saveDepartment(manager: EntityManager, organizationId: string, input: z.infer<typeof departmentInput>) {
    await lockOrganization(manager, organizationId);
    const { id, ...values } = input;
    const departments = await manager.findBy(Department, { organizationId });
    const existing = departments.find(department => department.id === id);
    if (id && !existing?.isActive) throw new ApiError("Active department not found", 404);
    if (departments.some(department => department.id !== id && department.name.trim().toLowerCase() === values.name.toLowerCase())) {
        throw new ApiError("This department name is already in use", 409);
    }
    if (values.managerId && (!await manager.existsBy(User,{id:values.managerId,isActive:true}) || !await manager.existsBy(UserOrganization, {
        organizationId, userId: values.managerId, employmentStatus: "active",
    }))) throw new ApiError("Choose an active organization member as department head", 400);

    const visited = new Set([id]);
    for (let parentId = values.parentId; parentId;) {
        if (visited.has(parentId)) throw new ApiError("Department parent would create a cycle", 400);
        const parent = departments.find(department => department.id === parentId && department.isActive);
        if (!parent) throw new ApiError("Choose an active parent in this organization", 400);
        visited.add(parentId);
        parentId = parent.parentId;
    }
    return manager.save(Department, { ...existing, ...values, organizationId });
}

export async function departmentResponsibilities(manager: EntityManager, organizationId: string, id: string) {
    const department = await manager.findOneBy(Department, { organizationId, id });
    if (!department) throw new ApiError("Department not found", 404);
    const [members, teams, tasks, children] = await Promise.all([
        manager.query(`SELECT u.id,u.name FROM user_organizations m JOIN users u ON u.id=m."userId"
            WHERE m."organizationId"=$1 AND m."primaryDepartmentId"=$2 AND m."employmentStatus"='active' ORDER BY u.name`, [organizationId, id]),
        manager.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 AND archived_at IS NULL AND $2=ANY(department_ids) ORDER BY name", [organizationId, id]),
        manager.query(`SELECT t.id,t.name,t.status,p.name AS project FROM tasks t LEFT JOIN projects p ON p.id=t."projectId"
            WHERE t."departmentId"=$2 AND (p."teamId"=$1 OR (t."projectId" IS NULL AND t."teamId"=$1)) AND NOT t."isArchived"`, [organizationId, id]),
        manager.findBy(Department, { organizationId, parentId: id, isActive: true }),
    ]);
    return { department, members, teams, tasks, children };
}
