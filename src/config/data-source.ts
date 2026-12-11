import { OrganizationTeamArchive1798500000000 } from "../migrations/1798500000000-OrganizationTeamArchive";
import { OrganizationGrants1798400000000 } from "../migrations/1798400000000-OrganizationGrants";
import { OrganizationEmployees1798300000000 } from "../migrations/1798300000000-OrganizationEmployees";
import { RateLimitStore1798200000000 } from "../migrations/1798200000000-RateLimitStore";
import { ReportSharing1798100000000 } from "../migrations/1798100000000-ReportSharing";
import { MeetingLinks1798000000000 } from "../migrations/1798000000000-MeetingLinks";
import { ProjectCapacity1797900000000 } from "../migrations/1797900000000-ProjectCapacity";
import { ReportJobs1797800000000 } from "../migrations/1797800000000-ReportJobs";
import { ProjectGrants1797700000000 } from "../migrations/1797700000000-ProjectGrants";
import { DocumentLinks1797600000000 } from "../migrations/1797600000000-DocumentLinks";
import { ReportArchives1797500000000 } from "../migrations/1797500000000-ReportArchives";
import { Performance1797400000000 } from "../migrations/1797400000000-Performance";
import { Workload1797300000000 } from "../migrations/1797300000000-Workload";
import { Capacity1797200000000 } from "../migrations/1797200000000-Capacity";
import { DynamicWorkflows1797100000000 } from "../migrations/1797100000000-DynamicWorkflows";
import { ProjectPlanning1797000000000 } from "../migrations/1797000000000-ProjectPlanning";
import { OrganizationOnboarding1796900000000 } from "../migrations/1796900000000-OrganizationOnboarding";
import { PersonalSubtasks1796800000000 } from "../migrations/1796800000000-PersonalSubtasks";
import { PersonalWorkspace1796700000000 } from "../migrations/1796700000000-PersonalWorkspace";
import { PasswordRecovery1796600000000 } from '../migrations/1796600000000-PasswordRecovery';
import { InitialSchema1796391030334 } from "../migrations/1796391030334-InitialSchema";
import { ProjectDocument, ProjectDocumentLink, OrganizationResource, ResourceAllocation } from '../entities/ProjectAssets';
import { Notification } from "../entities/Notification";
import "reflect-metadata";
import { DataSource } from "typeorm";
import { User } from "../entities/User";
import { Team } from "../entities/Team";
import { Project } from "../entities/Project";
import { Task } from "../entities/Task";
import { Invitation } from "../entities/Invitation";
import { Session } from "../entities/Session";
import { Organization } from "../entities/Organization";
import { Department } from "../entities/Department";
import { Role } from "../entities/Role";
import { Permission } from "../entities/Permission";
import { Workflow } from "../entities/Workflow";
import { WorkflowStage } from "../entities/WorkflowStage";
import { AuditLog } from "../entities/AuditLog";
import { ActivityLog } from "../entities/ActivityLog";
import { TaskActivity } from "../entities/TaskActivity";
import { TaskComment } from "../entities/TaskComment";
import { Worklog } from "../entities/Worklog";
import { Channel } from "../entities/Channel";
import { ChannelMember } from "../entities/ChannelMember";
import { ChannelMessage } from "../entities/ChannelMessage";
import { Friendship } from "../entities/Friendship";
import { DirectMessage } from "../entities/DirectMessage";
import { ProjectMember } from "../entities/ProjectMember";
import { OrganizationPermission } from "../entities/OrganizationPermission";
import { UserOrganization } from "../entities/UserOrganization";
import { ContactSubmission } from "../entities/ContactSubmission";
import { ContactSubmissions1795000000000 } from "../migrations/1795000000000-ContactSubmissions";
// New entities
import { TeamRole } from "../entities/TeamRole";
import { TeamMembership } from "../entities/TeamMembership";
import { WorkflowStageMember } from "../entities/WorkflowStageMember";
import { Meeting } from "../entities/Meeting";
import { MeetingParticipant } from "../entities/MeetingParticipant";
import { MeetingNote } from "../entities/MeetingNote";
import { MinutesOfMeeting } from "../entities/MinutesOfMeeting";
import { MomActionItem } from "../entities/MomActionItem";
import { ProjectMessage } from "../entities/ProjectMessage";
import { ReliableChat1794700000000 } from "../migrations/1794700000000-ReliableChat";
import { ChatAttachment } from "../entities/ChatAttachment";
import { ChatMedia1794700001000 } from "../migrations/1794700001000-ChatMedia";
import { ChatEvent } from "../entities/ChatEvent";
import dotenv from "dotenv";

dotenv.config();

const nodeEnv = (process.env.NODE_ENV || "").trim().toLowerCase();

const databaseUrl = process.env.DATABASE_URL;

const databaseHost = process.env.DATABASE_HOST || process.env.DB_HOST || "localhost";
const databasePort = Number(process.env.DATABASE_PORT || process.env.DB_PORT || 5432);
const databaseUsername = process.env.DATABASE_USERNAME || process.env.DB_USERNAME || process.env.DB_USER || "postgres";
const databasePassword = String(process.env.DATABASE_PASSWORD || process.env.DB_PASSWORD || "");
const databaseName = process.env.DATABASE_NAME || process.env.DB_NAME || "postgres";

export const AppDataSource = new DataSource({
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
    entities: [ProjectDocument, ProjectDocumentLink, OrganizationResource, ResourceAllocation, Notification,
        User,
        Team,
        Project,
        Task,
        Invitation,
        Session,
        Organization,
        Department,
        Role,
        Permission,
        Workflow,
        WorkflowStage,
        AuditLog,
        ActivityLog,
        TaskActivity,
        TaskComment,
        Worklog,
        Channel,
        ChannelMember,
        ChannelMessage,
        Friendship,
        DirectMessage,
        ProjectMessage,
        ChatAttachment,
        ChatEvent,
        ProjectMember,
        OrganizationPermission,
        UserOrganization,
        ContactSubmission,
        // New entities
        TeamRole,
        TeamMembership,
        WorkflowStageMember,
        Meeting,
        MeetingParticipant,
        MeetingNote,
        MinutesOfMeeting,
        MomActionItem,
    ],
    migrations: [InitialSchema1796391030334, PasswordRecovery1796600000000, PersonalWorkspace1796700000000, PersonalSubtasks1796800000000, OrganizationOnboarding1796900000000, ProjectPlanning1797000000000, DynamicWorkflows1797100000000, Capacity1797200000000, Workload1797300000000, Performance1797400000000, ReportArchives1797500000000, DocumentLinks1797600000000, ProjectGrants1797700000000, ReportJobs1797800000000, ProjectCapacity1797900000000, MeetingLinks1798000000000, ReportSharing1798100000000, RateLimitStore1798200000000, OrganizationEmployees1798300000000, OrganizationGrants1798400000000, OrganizationTeamArchive1798500000000], subscribers: [],
});