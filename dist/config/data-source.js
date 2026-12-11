"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppDataSource = void 0;
const _1798500000000_OrganizationTeamArchive_1 = require("../migrations/1798500000000-OrganizationTeamArchive");
const _1798400000000_OrganizationGrants_1 = require("../migrations/1798400000000-OrganizationGrants");
const _1798300000000_OrganizationEmployees_1 = require("../migrations/1798300000000-OrganizationEmployees");
const _1798200000000_RateLimitStore_1 = require("../migrations/1798200000000-RateLimitStore");
const _1798100000000_ReportSharing_1 = require("../migrations/1798100000000-ReportSharing");
const _1798000000000_MeetingLinks_1 = require("../migrations/1798000000000-MeetingLinks");
const _1797900000000_ProjectCapacity_1 = require("../migrations/1797900000000-ProjectCapacity");
const _1797800000000_ReportJobs_1 = require("../migrations/1797800000000-ReportJobs");
const _1797700000000_ProjectGrants_1 = require("../migrations/1797700000000-ProjectGrants");
const _1797600000000_DocumentLinks_1 = require("../migrations/1797600000000-DocumentLinks");
const _1797500000000_ReportArchives_1 = require("../migrations/1797500000000-ReportArchives");
const _1797400000000_Performance_1 = require("../migrations/1797400000000-Performance");
const _1797300000000_Workload_1 = require("../migrations/1797300000000-Workload");
const _1797200000000_Capacity_1 = require("../migrations/1797200000000-Capacity");
const _1797100000000_DynamicWorkflows_1 = require("../migrations/1797100000000-DynamicWorkflows");
const _1797000000000_ProjectPlanning_1 = require("../migrations/1797000000000-ProjectPlanning");
const _1796900000000_OrganizationOnboarding_1 = require("../migrations/1796900000000-OrganizationOnboarding");
const _1796800000000_PersonalSubtasks_1 = require("../migrations/1796800000000-PersonalSubtasks");
const _1796700000000_PersonalWorkspace_1 = require("../migrations/1796700000000-PersonalWorkspace");
const _1796600000000_PasswordRecovery_1 = require("../migrations/1796600000000-PasswordRecovery");
const _1796391030334_InitialSchema_1 = require("../migrations/1796391030334-InitialSchema");
const ProjectAssets_1 = require("../entities/ProjectAssets");
const Notification_1 = require("../entities/Notification");
require("reflect-metadata");
const typeorm_1 = require("typeorm");
const User_1 = require("../entities/User");
const Team_1 = require("../entities/Team");
const Project_1 = require("../entities/Project");
const Task_1 = require("../entities/Task");
const Invitation_1 = require("../entities/Invitation");
const Session_1 = require("../entities/Session");
const Organization_1 = require("../entities/Organization");
const Department_1 = require("../entities/Department");
const Role_1 = require("../entities/Role");
const Permission_1 = require("../entities/Permission");
const Workflow_1 = require("../entities/Workflow");
const WorkflowStage_1 = require("../entities/WorkflowStage");
const AuditLog_1 = require("../entities/AuditLog");
const ActivityLog_1 = require("../entities/ActivityLog");
const TaskActivity_1 = require("../entities/TaskActivity");
const TaskComment_1 = require("../entities/TaskComment");
const Worklog_1 = require("../entities/Worklog");
const Channel_1 = require("../entities/Channel");
const ChannelMember_1 = require("../entities/ChannelMember");
const ChannelMessage_1 = require("../entities/ChannelMessage");
const Friendship_1 = require("../entities/Friendship");
const DirectMessage_1 = require("../entities/DirectMessage");
const ProjectMember_1 = require("../entities/ProjectMember");
const OrganizationPermission_1 = require("../entities/OrganizationPermission");
const UserOrganization_1 = require("../entities/UserOrganization");
const ContactSubmission_1 = require("../entities/ContactSubmission");
// New entities
const TeamRole_1 = require("../entities/TeamRole");
const TeamMembership_1 = require("../entities/TeamMembership");
const WorkflowStageMember_1 = require("../entities/WorkflowStageMember");
const Meeting_1 = require("../entities/Meeting");
const MeetingParticipant_1 = require("../entities/MeetingParticipant");
const MeetingNote_1 = require("../entities/MeetingNote");
const MinutesOfMeeting_1 = require("../entities/MinutesOfMeeting");
const MomActionItem_1 = require("../entities/MomActionItem");
const ProjectMessage_1 = require("../entities/ProjectMessage");
const ChatAttachment_1 = require("../entities/ChatAttachment");
const ChatEvent_1 = require("../entities/ChatEvent");
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const nodeEnv = (process.env.NODE_ENV || "").trim().toLowerCase();
const databaseUrl = process.env.DATABASE_URL;
const databaseHost = process.env.DATABASE_HOST || process.env.DB_HOST || "localhost";
const databasePort = Number(process.env.DATABASE_PORT || process.env.DB_PORT || 5432);
const databaseUsername = process.env.DATABASE_USERNAME || process.env.DB_USERNAME || process.env.DB_USER || "postgres";
const databasePassword = String(process.env.DATABASE_PASSWORD || process.env.DB_PASSWORD || "");
const databaseName = process.env.DATABASE_NAME || process.env.DB_NAME || "postgres";
exports.AppDataSource = new typeorm_1.DataSource({
    type: "postgres",
    ...(databaseUrl
        ? { url: databaseUrl }
        : {
            host: databaseHost,
            port: databasePort,
            username: databaseUsername,
            password: databasePassword,
            database: databaseName
        }),
    synchronize: nodeEnv === "development",
    logging: false,
    entities: [ProjectAssets_1.ProjectDocument, ProjectAssets_1.ProjectDocumentLink, ProjectAssets_1.OrganizationResource, ProjectAssets_1.ResourceAllocation, Notification_1.Notification,
        User_1.User,
        Team_1.Team,
        Project_1.Project,
        Task_1.Task,
        Invitation_1.Invitation,
        Session_1.Session,
        Organization_1.Organization,
        Department_1.Department,
        Role_1.Role,
        Permission_1.Permission,
        Workflow_1.Workflow,
        WorkflowStage_1.WorkflowStage,
        AuditLog_1.AuditLog,
        ActivityLog_1.ActivityLog,
        TaskActivity_1.TaskActivity,
        TaskComment_1.TaskComment,
        Worklog_1.Worklog,
        Channel_1.Channel,
        ChannelMember_1.ChannelMember,
        ChannelMessage_1.ChannelMessage,
        Friendship_1.Friendship,
        DirectMessage_1.DirectMessage,
        ProjectMessage_1.ProjectMessage,
        ChatAttachment_1.ChatAttachment,
        ChatEvent_1.ChatEvent,
        ProjectMember_1.ProjectMember,
        OrganizationPermission_1.OrganizationPermission,
        UserOrganization_1.UserOrganization,
        ContactSubmission_1.ContactSubmission,
        // New entities
        TeamRole_1.TeamRole,
        TeamMembership_1.TeamMembership,
        WorkflowStageMember_1.WorkflowStageMember,
        Meeting_1.Meeting,
        MeetingParticipant_1.MeetingParticipant,
        MeetingNote_1.MeetingNote,
        MinutesOfMeeting_1.MinutesOfMeeting,
        MomActionItem_1.MomActionItem,
    ],
    migrations: [_1796391030334_InitialSchema_1.InitialSchema1796391030334, _1796600000000_PasswordRecovery_1.PasswordRecovery1796600000000, _1796700000000_PersonalWorkspace_1.PersonalWorkspace1796700000000, _1796800000000_PersonalSubtasks_1.PersonalSubtasks1796800000000, _1796900000000_OrganizationOnboarding_1.OrganizationOnboarding1796900000000, _1797000000000_ProjectPlanning_1.ProjectPlanning1797000000000, _1797100000000_DynamicWorkflows_1.DynamicWorkflows1797100000000, _1797200000000_Capacity_1.Capacity1797200000000, _1797300000000_Workload_1.Workload1797300000000, _1797400000000_Performance_1.Performance1797400000000, _1797500000000_ReportArchives_1.ReportArchives1797500000000, _1797600000000_DocumentLinks_1.DocumentLinks1797600000000, _1797700000000_ProjectGrants_1.ProjectGrants1797700000000, _1797800000000_ReportJobs_1.ReportJobs1797800000000, _1797900000000_ProjectCapacity_1.ProjectCapacity1797900000000, _1798000000000_MeetingLinks_1.MeetingLinks1798000000000, _1798100000000_ReportSharing_1.ReportSharing1798100000000, _1798200000000_RateLimitStore_1.RateLimitStore1798200000000, _1798300000000_OrganizationEmployees_1.OrganizationEmployees1798300000000, _1798400000000_OrganizationGrants_1.OrganizationGrants1798400000000, _1798500000000_OrganizationTeamArchive_1.OrganizationTeamArchive1798500000000], subscribers: [],
});
