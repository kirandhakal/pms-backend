"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.meetingAccess = meetingAccess;
const data_source_1 = require("../config/data-source");
const Meeting_1 = require("../entities/Meeting");
const MinutesOfMeeting_1 = require("../entities/MinutesOfMeeting");
const MomActionItem_1 = require("../entities/MomActionItem");
const ProjectAccess_1 = require("../services/ProjectAccess");
const errorHandler_1 = require("./errorHandler");
const zod_1 = require("zod");
async function meetingAccess(req, _res, next) {
    try {
        let meetingId = req.params.id;
        if (req.baseUrl.endsWith('/mom')) {
            const itemId = req.path.match(/^\/action-items\/([^/]+)/)?.[1];
            const momId = itemId ? (await data_source_1.AppDataSource.manager.findOneBy(MomActionItem_1.MomActionItem, { id: zod_1.z.uuid().parse(itemId) }))?.momId : req.path.split('/')[1];
            meetingId = momId ? (await data_source_1.AppDataSource.manager.findOneBy(MinutesOfMeeting_1.MinutesOfMeeting, { id: zod_1.z.uuid().parse(momId) }))?.meetingId : undefined;
            if (!meetingId)
                throw new errorHandler_1.ApiError('Meeting not found', 404);
        }
        else
            meetingId = req.path.match(/^\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
        const actor = req.user.id;
        const header = req.get('X-Organization-Id');
        let current = null;
        if (meetingId) {
            const meeting = await data_source_1.AppDataSource.manager.findOne(Meeting_1.Meeting, { where: { id: zod_1.z.uuid().parse(meetingId) }, relations: ['participants'] });
            if (!meeting || header && meeting.organizationId !== header)
                throw new errorHandler_1.ApiError('Meeting not found', 404);
            current = meeting;
            const org = meeting.organizationId ? await (0, ProjectAccess_1.organizationAccess)(actor, meeting.organizationId) : null;
            const project = meeting.projectId ? await (0, ProjectAccess_1.projectAccess)(actor, meeting.projectId, meeting.organizationId) : null;
            const creator = meeting.createdById === actor, participant = meeting.participants.some(p => p.userId === actor);
            if (!creator && !participant && !(org && meeting.visibility === 'PUBLIC'))
                throw new errorHandler_1.ApiError('Meeting access denied', 403);
            const memberAction = req.method === 'GET' || /\/(notes|join|leave)$/.test(req.path);
            if (!memberAction && !creator && !org?.admin && !project?.manageMembers)
                throw new errorHandler_1.ApiError('Meeting management permission required', 403);
        }
        const organization = req.body?.organizationId || req.query.organizationId;
        if (organization) {
            if (header && header !== organization)
                throw new errorHandler_1.ApiError('Workspace mismatch', 403);
            await (0, ProjectAccess_1.organizationAccess)(actor, zod_1.z.uuid().parse(organization));
        }
        if (req.body?.projectId) {
            const project = await (0, ProjectAccess_1.projectAccess)(actor, zod_1.z.uuid().parse(req.body.projectId), header || organization);
            if (!project.manage)
                throw new errorHandler_1.ApiError('Project management permission required', 403);
            if (req.method === 'POST' && req.path === '/' && (req.body.isPersonal || req.body.organizationId !== project.project.teamId))
                throw new errorHandler_1.ApiError('Project meetings require their organization workspace', 400);
        }
        const links = { ...current, ...req.body };
        if (req.method !== 'GET' && (links.taskId || links.stageId || links.workgroupId)) {
            if (!links.projectId)
                throw new errorHandler_1.ApiError('Choose a project for linked meeting resources', 400);
            const access = await (0, ProjectAccess_1.projectAccess)(actor, zod_1.z.uuid().parse(links.projectId), links.organizationId);
            if (links.taskId && !(await (0, ProjectAccess_1.projectTasks)(access, actor)).some(t => t.id === links.taskId))
                throw new errorHandler_1.ApiError('Project task not accessible', 403);
            if (links.stageId && !(await (0, ProjectAccess_1.visibleStages)(access, actor)).some(s => s.id === links.stageId))
                throw new errorHandler_1.ApiError('Project stage not accessible', 403);
            if (links.workgroupId && !(await data_source_1.AppDataSource.query('SELECT id FROM organization_workgroups WHERE id=$1 AND org_id=$2', [zod_1.z.uuid().parse(links.workgroupId), access.project.teamId])).length)
                throw new errorHandler_1.ApiError('Organization team not accessible', 403);
        }
        next();
    }
    catch (error) {
        next(error instanceof zod_1.z.ZodError ? new errorHandler_1.ApiError('Invalid meeting reference', 400) : error);
    }
}
