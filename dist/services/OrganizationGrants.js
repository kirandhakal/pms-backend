"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.organizationGrants = organizationGrants;
exports.orgCan = orgCan;
const access_1 = require("../constants/access");
const OrganizationPermission_1 = require("../entities/OrganizationPermission");
const UserOrganization_1 = require("../entities/UserOrganization");
async function organizationGrants(m, org, userId) {
    const rows = await m.findBy(OrganizationPermission_1.OrganizationPermission, { team: { id: org }, user: { id: userId } });
    return new Set(rows.map(row => row.permission));
}
function orgCan(role, grants, permission) {
    return role === UserOrganization_1.OrgMemberRole.OWNER || grants.has(permission) ||
        (role === UserOrganization_1.OrgMemberRole.ADMIN && permission !== access_1.PermissionKey.ORG_REPORT_EXPORT);
}
