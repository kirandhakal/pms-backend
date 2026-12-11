import { EntityManager } from "typeorm";
import { PermissionKey } from "../constants/access";
import { OrganizationPermission } from "../entities/OrganizationPermission";
import { OrgMemberRole } from "../entities/UserOrganization";

export async function organizationGrants(m:EntityManager,org:string,userId:string) {
    const rows=await m.findBy(OrganizationPermission,{team:{id:org},user:{id:userId}});
    return new Set(rows.map(row=>row.permission));
}

export function orgCan(role:OrgMemberRole, grants:Set<PermissionKey>, permission:PermissionKey) {
    return role===OrgMemberRole.OWNER || grants.has(permission) ||
        (role===OrgMemberRole.ADMIN && permission!==PermissionKey.ORG_REPORT_EXPORT);
}
