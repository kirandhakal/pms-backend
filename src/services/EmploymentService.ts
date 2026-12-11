import { EntityManager } from "typeorm";
import { z } from "zod";
import { AppDataSource as db } from "../config/data-source";
import { Department } from "../entities/Department";
import { OrgMemberRole, UserOrganization } from "../entities/UserOrganization";
import { User } from "../entities/User";
import { ApiError } from "../middlewares/errorHandler";
import { lockOrganization } from "./DepartmentService";

const nullableName = (max: number) => z.string().trim().min(1).max(max).nullable().optional();
const assignment = {
    reportingManagerId: z.uuid().nullable().optional(),
};
export const employmentInput = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("transfer"), changes: z.object({
        primaryDepartmentId: z.uuid().nullable().optional(), ...assignment,
    }).strict(), keepAssignments: z.literal(true) }),
    z.object({ kind: z.literal("promotion"), changes: z.object({
        designation: nullableName(100), grade: nullableName(80), ...assignment,
    }).strict() }),
    z.object({ kind: z.literal("profile"), changes: z.object({
        employeeIdentifier: nullableName(80),
    }).strict() }),
]).and(z.object({ reason: z.string().trim().min(1).max(500), effectiveAt: z.iso.datetime({offset:true}).optional() }))
    .refine(input => Object.keys(input.changes).length > 0, "Choose at least one change");

export async function employmentAdmin(m: EntityManager, org: string, actor: string) {
    const membership = await m.findOneBy(UserOrganization, { organizationId:org, userId:actor, employmentStatus:"active" });
    return membership && [OrgMemberRole.ADMIN, OrgMemberRole.OWNER].includes(membership.role)
        && await m.existsBy(User, { id:actor, isActive:true });
}

export async function activeEmployee(m: EntityManager, org: string, userId: string) {
    const employee = await m.findOneBy(UserOrganization, { organizationId:org, userId, employmentStatus:"active" });
    if (!employee || !await m.existsBy(User, { id:userId, isActive:true })) throw new ApiError("Active employee not found",404);
    return employee;
}

export async function assignmentPreview(m: EntityManager, org: string, userId: string) {
    const [teams, projects, tasks] = await Promise.all([
        m.query("SELECT id,name FROM organization_workgroups WHERE org_id=$1 AND $2=ANY(member_ids) ORDER BY name",[org,userId]),
        m.query(`SELECT p.id,p.name,pm.role FROM projects p JOIN project_members pm ON pm."projectId"=p.id
            WHERE p."teamId"=$1 AND pm."userId"=$2 ORDER BY p.name`,[org,userId]),
        m.query(`SELECT t.id,t.name FROM tasks t LEFT JOIN projects p ON p.id=t."projectId"
            WHERE (p."teamId"=$1 OR (t."projectId" IS NULL AND t."teamId"=$1)) AND t."assigneeId"=$2
            AND NOT t."isArchived" AND t.status <> 'Done' ORDER BY t.name`,[org,userId]),
    ]);
    return { teams, projects, tasks };
}

type Changes = z.infer<typeof employmentInput>["changes"];

async function validateChanges(m: EntityManager, org: string, userId: string, changes: Changes) {
    if ("primaryDepartmentId" in changes && changes.primaryDepartmentId &&
        !await m.existsBy(Department, { id:changes.primaryDepartmentId, organizationId:org, isActive:true })) {
        throw new ApiError("Choose an active department in this organization",400);
    }
    const visited = new Set([userId]);
    let id = "reportingManagerId" in changes ? changes.reportingManagerId : null;
    while (id) {
        if (visited.has(id)) throw new ApiError("Reporting manager would create a cycle",400);
        visited.add(id);
        id = (await activeEmployee(m,org,id)).reportingManagerId;
    }
}

export async function scheduleEmployment(org: string, userId: string, actor: string, input: z.infer<typeof employmentInput>) {
    return db.transaction(async m => {
        await lockOrganization(m,org);
        if (!await employmentAdmin(m,org,actor)) throw new ApiError("Organization administrator required",403);
        const employee = await activeEmployee(m,org,userId);
        await validateChanges(m,org,userId,input.changes);
        const previous = Object.fromEntries(Object.keys(input.changes).map(key => [key, employee[key as keyof UserOrganization]]));
        const now = new Date();
        const effective = input.effectiveAt ? new Date(input.effectiveAt) : now;
        if (input.effectiveAt && effective < now) throw new ApiError("Choose a future date or apply immediately",400);
        const status = effective > now ? "scheduled" : "applied";
        const [row] = await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,previous,changes)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[org,userId,actor,input.kind,input.reason,effective,status,previous,input.changes]);
        if (status === "applied") await m.update(UserOrganization, employee.id, input.changes);
        return row;
    });
}

export async function applyScheduledEmployment() {
    const pending: {id:string;org_id:string}[] = await db.query(
        "SELECT id,org_id FROM employment_changes WHERE status='scheduled' AND effective_at<=now() ORDER BY effective_at,id LIMIT 100"
    );
    for (const {id,org_id:org} of pending) {
        await db.transaction(async m => {
            await lockOrganization(m,org);
            const [event] = await m.query("SELECT * FROM employment_changes WHERE id=$1 AND status='scheduled' FOR UPDATE",[id]);
            if (!event) return;
            try {
                if (!await employmentAdmin(m,org,event.actor_id)) throw new ApiError("Actor no longer authorized",403);
                const employee = await activeEmployee(m,org,event.user_id);
                await validateChanges(m,org,event.user_id,event.changes);
                if (Object.entries(event.previous).some(([key,value]) => employee[key as keyof UserOrganization] !== value)) {
                    throw new ApiError("Employee assignment changed after scheduling",409);
                }
                await m.update(UserOrganization,employee.id,event.changes);
                await m.query("UPDATE employment_changes SET status='applied' WHERE id=$1",[id]);
            } catch (error) {
                if (!(error instanceof ApiError)) throw error;
                await m.query("UPDATE employment_changes SET status='conflict' WHERE id=$1",[id]);
            }
        });
    }
}
