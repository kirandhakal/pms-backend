"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.projectPermissions = void 0;
exports.permissionGrants = permissionGrants;
const zod_1 = require("zod");
const data_source_1 = require("../config/data-source");
const ProjectAccess_1 = require("./ProjectAccess");
const ProjectMember_1 = require("../entities/ProjectMember");
const errorHandler_1 = require("../middlewares/errorHandler");
const ProjectWorkflow_1 = require("./ProjectWorkflow");
exports.projectPermissions = ['tasks', 'capacity', 'workload', 'workflow', 'approvals', 'members', 'kpi', 'reports', 'documents', 'resources'];
async function permissionGrants(actor, org, id, input) {
    return data_source_1.AppDataSource.transaction(async (m) => {
        if (input !== undefined)
            await (0, ProjectWorkflow_1.lockProject)(m, id, org);
        const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org, m);
        if (!access.manageMembers)
            throw new errorHandler_1.ApiError('Only project managers can delegate permissions', 403);
        if (input !== undefined) {
            const data = zod_1.z.object({ userId: zod_1.z.uuid(), permission: zod_1.z.enum(exports.projectPermissions), granted: zod_1.z.boolean() }).strict().parse(input);
            if (!await m.findOneBy(ProjectMember_1.ProjectMember, { projectId: id, userId: data.userId }))
                throw new errorHandler_1.ApiError('Choose an existing project member', 400);
            if (data.granted)
                await m.query('INSERT INTO project_permission_grants(project_id,user_id,permission,actor) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [id, data.userId, data.permission, actor]);
            else
                await m.query('DELETE FROM project_permission_grants WHERE project_id=$1 AND user_id=$2 AND permission=$3', [id, data.userId, data.permission]);
            await m.query('INSERT INTO project_permission_audit(project_id,user_id,permission,granted,actor) VALUES($1,$2,$3,$4,$5)', [id, data.userId, data.permission, data.granted, actor]);
        }
        return { permissions: exports.projectPermissions, grants: await m.query('SELECT * FROM project_permission_grants WHERE project_id=$1', [id]), history: await m.query('SELECT * FROM project_permission_audit WHERE project_id=$1 ORDER BY id DESC LIMIT 100', [id]) };
    });
}
