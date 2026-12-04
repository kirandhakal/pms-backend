import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialSchema1796391030334 implements MigrationInterface {
    name = 'InitialSchema1796391030334'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "workflow_stage_members" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "stageId" uuid NOT NULL, "userId" uuid NOT NULL, CONSTRAINT "UQ_90fd3c85a9c123cac2c66fd1a78" UNIQUE ("stageId", "userId"), CONSTRAINT "PK_86b1dc2d86f5c6d13082a41fc7b" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_4b9deec256a3916d6b3c6055ac" ON "workflow_stage_members" ("stageId") `);
        await queryRunner.query(`CREATE INDEX "IDX_ea41043c13a4700390e3b7876a" ON "workflow_stage_members" ("userId") `);
        await queryRunner.query(`CREATE TYPE "public"."workflow_stages_visibility_enum" AS ENUM('TEAM_ONLY', 'PROJECT_WIDE')`);
        await queryRunner.query(`CREATE TABLE "workflow_stages" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" text, "workflowId" uuid NOT NULL, "order" integer NOT NULL DEFAULT '0', "color" character varying NOT NULL DEFAULT '#6b7280', "icon" character varying, "isDefault" boolean NOT NULL DEFAULT false, "isFinal" boolean NOT NULL DEFAULT false, "settings" jsonb, "visibility" "public"."workflow_stages_visibility_enum" NOT NULL DEFAULT 'PROJECT_WIDE', "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_a521b91fac23874e5750cbeccb2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_98dd6a2dca6c53d13332ae3d8b" ON "workflow_stages" ("name") `);
        await queryRunner.query(`CREATE INDEX "IDX_7ba91b2307eebf28589757cdf4" ON "workflow_stages" ("workflowId") `);
        await queryRunner.query(`CREATE TABLE "workflows" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" text, "organizationId" uuid NOT NULL, "createdById" uuid, "settings" jsonb, "transitions" jsonb, "isDefault" boolean NOT NULL DEFAULT true, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5b5757cc1cd86268019fef52e0c" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_a911fb2e0cb9ea97b6c39e0708" ON "workflows" ("name") `);
        await queryRunner.query(`CREATE INDEX "IDX_e5b97c3123140983764e48265f" ON "workflows" ("organizationId") `);
        await queryRunner.query(`CREATE TABLE "team_roles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organizationId" uuid NOT NULL, "name" character varying(100) NOT NULL, "isSystem" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_2934214390dec7cee6f7665d0c5" UNIQUE ("organizationId", "name"), CONSTRAINT "PK_4d682873a391d93b0e5fe2f082f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_e97575e8898874f84605171e59" ON "team_roles" ("organizationId") `);
        await queryRunner.query(`CREATE TABLE "team_memberships" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "teamId" uuid NOT NULL, "userId" uuid NOT NULL, "teamRoleId" uuid NOT NULL, "joinedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_408af618e5ddb3918bf9787798e" UNIQUE ("teamId", "userId"), CONSTRAINT "PK_053171f713ec8a2f09ed58f08f7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_82f21cea02fbb7f7a845135967" ON "team_memberships" ("teamId") `);
        await queryRunner.query(`CREATE INDEX "IDX_877c10e3c9b8f08221792692af" ON "team_memberships" ("userId") `);
        await queryRunner.query(`CREATE INDEX "IDX_00dcecf0e0fa397fd4fbd22e02" ON "team_memberships" ("teamRoleId") `);
        await queryRunner.query(`CREATE TABLE "teams" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "createdById" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_7e5523774a38b08a6236d322403" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."tasks_status_enum" AS ENUM('Todo', 'In Progress', 'Done')`);
        await queryRunner.query(`CREATE TYPE "public"."tasks_priority_enum" AS ENUM('low', 'medium', 'high', 'urgent')`);
        await queryRunner.query(`CREATE TABLE "tasks" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" text, "status" "public"."tasks_status_enum" NOT NULL DEFAULT 'Todo', "priority" "public"."tasks_priority_enum" NOT NULL DEFAULT 'medium', "completionPercentage" integer NOT NULL DEFAULT '0', "projectId" uuid, "workflowId" uuid, "stageId" uuid, "departmentId" uuid, "teamId" uuid, "assigneeId" uuid, "createdById" uuid, "ownerId" uuid, "dueDate" TIMESTAMP, "startDate" TIMESTAMP, "completedAt" TIMESTAMP, "order" integer NOT NULL DEFAULT '0', "metadata" jsonb, "isArchived" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_8d12ff38fcc62aaba2cab748772" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_396d500ff7f1b82771ddd812fd" ON "tasks" ("name") `);
        await queryRunner.query(`CREATE INDEX "IDX_59b2c33d2a8cbfe6a2e6bc942e" ON "tasks" ("workflowId") `);
        await queryRunner.query(`CREATE INDEX "IDX_32af4d782a7656a3b2526259c6" ON "tasks" ("stageId") `);
        await queryRunner.query(`CREATE INDEX "IDX_16f7d1a4b2676ca48c6c1a7b0e" ON "tasks" ("departmentId") `);
        await queryRunner.query(`CREATE INDEX "IDX_9a16d2c86252529f622fa53f1e" ON "tasks" ("assigneeId") `);
        await queryRunner.query(`CREATE TABLE "departments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" text, "organizationId" uuid NOT NULL, "managerId" uuid, "settings" jsonb, "isVisible" boolean NOT NULL DEFAULT true, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_839517a681a86bb84cbcc6a1e9d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_8681da666ad9699d568b3e9106" ON "departments" ("name") `);
        await queryRunner.query(`CREATE INDEX "IDX_9c12b32b01521c1c3595a55b10" ON "departments" ("organizationId") `);
        await queryRunner.query(`CREATE TYPE "public"."permissions_resource_enum" AS ENUM('users', 'organizations', 'departments', 'workflows', 'tasks', 'invitations', 'roles', 'permissions', 'settings', 'audit_logs', 'dashboard', 'reports', 'meetings', 'teams')`);
        await queryRunner.query(`CREATE TYPE "public"."permissions_action_enum" AS ENUM('create', 'read', 'update', 'delete', 'manage', 'assign', 'invite', 'export', 'approve')`);
        await queryRunner.query(`CREATE TYPE "public"."permissions_scope_enum" AS ENUM('own', 'department', 'organization', 'system')`);
        await queryRunner.query(`CREATE TABLE "permissions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "resource" "public"."permissions_resource_enum" NOT NULL, "action" "public"."permissions_action_enum" NOT NULL, "scope" "public"."permissions_scope_enum" NOT NULL, "description" text, CONSTRAINT "UQ_d577922d963695c90b61c67f3dd" UNIQUE ("resource", "action", "scope"), CONSTRAINT "PK_920331560282b8bd21bb02290df" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_89456a09b598ce8915c702c528" ON "permissions" ("resource") `);
        await queryRunner.query(`CREATE INDEX "IDX_1c1e0637ecf1f6401beb9a68ab" ON "permissions" ("action") `);
        await queryRunner.query(`CREATE INDEX "IDX_e1c00ca665105afbd50f900041" ON "permissions" ("scope") `);
        await queryRunner.query(`CREATE TABLE "roles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" text, "level" integer NOT NULL DEFAULT '5', "isSystem" boolean NOT NULL DEFAULT false, "organizationId" uuid, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_648e3f5447f725579d7d4ffdfb" ON "roles" ("name") `);
        await queryRunner.query(`CREATE INDEX "IDX_0933e1dfb2993d672af1a98f08" ON "roles" ("organizationId") `);
        await queryRunner.query(`CREATE TYPE "public"."invitations_type_enum" AS ENUM('organization', 'department', 'project')`);
        await queryRunner.query(`CREATE TYPE "public"."invitations_status_enum" AS ENUM('pending', 'accepted', 'expired', 'revoked')`);
        await queryRunner.query(`CREATE TABLE "invitations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "token" character varying NOT NULL, "type" "public"."invitations_type_enum" NOT NULL DEFAULT 'organization', "organizationid" character varying NOT NULL, "departmentId" uuid, "roleId" uuid, "invitedById" uuid, "expiresAt" TIMESTAMP NOT NULL, "status" "public"."invitations_status_enum" NOT NULL DEFAULT 'pending', "message" text, "metadata" jsonb, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "organizationId" uuid, CONSTRAINT "UQ_e577dcf9bb6d084373ed3998509" UNIQUE ("token"), CONSTRAINT "PK_5dec98cfdfd562e4ad3648bbb07" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_97ab59cb592c7cec109741b592" ON "invitations" ("email") `);
        await queryRunner.query(`CREATE INDEX "IDX_e577dcf9bb6d084373ed399850" ON "invitations" ("token") `);
        await queryRunner.query(`CREATE INDEX "IDX_32e3e418052e793df589867b97" ON "invitations" ("organizationid") `);
        await queryRunner.query(`CREATE TABLE "organizations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "slug" character varying NOT NULL, "description" text, "settings" jsonb, "isActive" boolean NOT NULL DEFAULT true, "ownerId" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_963693341bd612aa01ddf3a4b68" UNIQUE ("slug"), CONSTRAINT "PK_6b031fcd0863e3f6b44230163f9" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_9b7ca6d30b94fef571cff87688" ON "organizations" ("name") `);
        await queryRunner.query(`CREATE INDEX "IDX_963693341bd612aa01ddf3a4b6" ON "organizations" ("slug") `);
        await queryRunner.query(`CREATE TYPE "public"."user_organizations_role_enum" AS ENUM('OWNER', 'ADMIN', 'MEMBER', 'GUEST')`);
        await queryRunner.query(`CREATE TABLE "user_organizations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "organizationId" uuid NOT NULL, "role" "public"."user_organizations_role_enum" NOT NULL DEFAULT 'MEMBER', "joinedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_481a3d21c68396d6b180ab9795d" UNIQUE ("userId", "organizationId"), CONSTRAINT "PK_51ed3f60fdf013ee5041d2d4d3d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_11d4cd5202bd8914464f4bec37" ON "user_organizations" ("userId") `);
        await queryRunner.query(`CREATE INDEX "IDX_71997faba4726730e91d514138" ON "user_organizations" ("organizationId") `);
        await queryRunner.query(`CREATE TYPE "public"."users_oauthprovider_enum" AS ENUM('google', 'github', 'local')`);
        await queryRunner.query(`CREATE TYPE "public"."users_legacyrole_enum" AS ENUM('USER', 'ADMIN', 'SUPER_ADMIN', 'SUDO_ADMIN', 'DEPARTMENT_HEAD', 'MANAGER', 'MEMBER', 'GUEST', 'TeamMember', 'ProjectManager', 'TeamLead')`);
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "username" character varying, "email" character varying NOT NULL, "password" character varying, "oauthProvider" "public"."users_oauthprovider_enum" NOT NULL DEFAULT 'local', "oauthId" character varying, "legacyRole" "public"."users_legacyrole_enum" NOT NULL DEFAULT 'USER', "roleId" uuid, "organizationId" uuid, "departmentId" uuid, "isActive" boolean NOT NULL DEFAULT true, "phone" character varying, "lastLoginAt" TIMESTAMP, "avatarUrl" character varying, "preferences" jsonb, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "teamId" uuid, CONSTRAINT "UQ_fe0bb3f6520ee0469504521e710" UNIQUE ("username"), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_fe0bb3f6520ee0469504521e71" ON "users" ("username") `);
        await queryRunner.query(`CREATE INDEX "IDX_97672ac88f789774dd47f7c8be" ON "users" ("email") `);
        await queryRunner.query(`CREATE INDEX "IDX_368e146b785b574f42ae9e53d5" ON "users" ("roleId") `);
        await queryRunner.query(`CREATE INDEX "IDX_f3d6aea8fcca58182b2e80ce97" ON "users" ("organizationId") `);
        await queryRunner.query(`CREATE INDEX "IDX_554d853741f2083faaa5794d2a" ON "users" ("departmentId") `);
        await queryRunner.query(`CREATE TYPE "public"."project_members_role_enum" AS ENUM('PROJECT_MANAGER', 'TEAM_LEAD', 'FRONTEND', 'BACKEND', 'TESTER', 'DEVOPS', 'MEMBER')`);
        await queryRunner.query(`CREATE TABLE "project_members" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "projectId" uuid NOT NULL, "userId" uuid NOT NULL, "role" "public"."project_members_role_enum" NOT NULL DEFAULT 'MEMBER', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_326b2a901eb18ac24eabc9b0581" UNIQUE ("projectId", "userId"), CONSTRAINT "PK_0b2f46f804be4aea9234c78bcc9" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_d19892d8f03928e5bfc7313780" ON "project_members" ("projectId") `);
        await queryRunner.query(`CREATE INDEX "IDX_08d1346ff91abba68e5a637cfd" ON "project_members" ("userId") `);
        await queryRunner.query(`CREATE TYPE "public"."projects_status_enum" AS ENUM('planning', 'active', 'completed', 'on_hold')`);
        await queryRunner.query(`CREATE TABLE "projects" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" text, "color" character varying, "managerId" uuid NOT NULL, "teamLeadId" uuid, "teamId" uuid NOT NULL, "workflowId" uuid, "startDate" TIMESTAMP, "endDate" TIMESTAMP, "status" "public"."projects_status_enum" NOT NULL DEFAULT 'active', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_6271df0a7aed1d6c0691ce6ac50" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_73bce33185b0ee43f6c985f0af" ON "projects" ("workflowId") `);
        await queryRunner.query(`CREATE TABLE "project_documents" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organizationId" uuid NOT NULL, "projectId" uuid, "name" character varying NOT NULL, "mimeType" character varying NOT NULL, "size" integer NOT NULL, "storageKey" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'pending', "roles" jsonb NOT NULL DEFAULT '[]'::jsonb, "uploaderId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_c0d7fa982569e84a809aa2ff5d2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_fd435129b17c6bec58159e5822" ON "project_documents" ("organizationId") `);
        await queryRunner.query(`CREATE TABLE "project_document_links" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "documentId" uuid NOT NULL, "projectId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_b49114cda14f6ad28a5341ee537" UNIQUE ("documentId", "projectId"), CONSTRAINT "PK_4f042f484aae70609f07d4a7a15" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "organization_resources" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organizationId" uuid NOT NULL, "name" character varying NOT NULL, "kind" character varying NOT NULL DEFAULT 'asset', "url" text, "ownerId" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_b6509c5f2ba7739b95704c13de8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_a80b6d7f8fb001d9bb5be15986" ON "organization_resources" ("organizationId") `);
        await queryRunner.query(`CREATE TABLE "project_resource_allocations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "resourceId" uuid NOT NULL, "projectId" uuid NOT NULL, "startDate" date NOT NULL, "endDate" date NOT NULL, "releasedAt" TIMESTAMP WITH TIME ZONE, "allocatedById" character varying NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_e7cc132562d66be0924e9b7caea" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_72203b7e2838122f28098d58a5" ON "project_resource_allocations" ("resourceId", "startDate", "endDate") `);
        await queryRunner.query(`CREATE TABLE "notifications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "type" character varying NOT NULL, "title" character varying NOT NULL, "body" text NOT NULL, "readAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_21e65af2f4f242d4c85a92aff4" ON "notifications" ("userId", "createdAt") `);
        await queryRunner.query(`CREATE TABLE "sessions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "token" character varying NOT NULL, "expiresAt" TIMESTAMP NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "userId" uuid, CONSTRAINT "PK_3238ef96f18b355b671619111bc" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."audit_logs_action_enum" AS ENUM('create', 'read', 'update', 'delete', 'login', 'logout', 'invite', 'assign', 'transition', 'export', 'import', 'permission_change')`);
        await queryRunner.query(`CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid, "action" "public"."audit_logs_action_enum" NOT NULL, "resource" character varying NOT NULL, "resourceId" character varying, "description" text, "oldValue" jsonb, "newValue" jsonb, "metadata" jsonb, "ipAddress" character varying, "userAgent" character varying, "organizationId" uuid, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_cfa83f61e4d27a87fcae1e025a" ON "audit_logs" ("userId") `);
        await queryRunner.query(`CREATE INDEX "IDX_cee5459245f652b75eb2759b4c" ON "audit_logs" ("action") `);
        await queryRunner.query(`CREATE INDEX "IDX_8769d5d852a6b56dd77186a1c6" ON "audit_logs" ("resource") `);
        await queryRunner.query(`CREATE INDEX "IDX_2d031e6155834882f54dcd6b4f" ON "audit_logs" ("organizationId") `);
        await queryRunner.query(`CREATE INDEX "IDX_c69efb19bf127c97e6740ad530" ON "audit_logs" ("createdAt") `);
        await queryRunner.query(`CREATE INDEX "IDX_5db7a2b9e2bd2563b2377c293c" ON "audit_logs" ("resource", "resourceId") `);
        await queryRunner.query(`CREATE INDEX "IDX_99e589da8f9e9326ee0d01a028" ON "audit_logs" ("userId", "createdAt") `);
        await queryRunner.query(`CREATE INDEX "IDX_9885c0f9a2e4081ebae4313d87" ON "audit_logs" ("organizationId", "createdAt") `);
        await queryRunner.query(`CREATE TYPE "public"."activity_logs_action_enum" AS ENUM('OrganizationCreated', 'MemberInvited', 'MemberAdded', 'MemberJoined', 'MemberRemoved', 'MemberRoleUpdated', 'TaskCreated', 'TaskStatusUpdated')`);
        await queryRunner.query(`CREATE TABLE "activity_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "action" "public"."activity_logs_action_enum" NOT NULL, "details" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "teamId" uuid, "actorId" uuid, "targetUserId" uuid, "taskId" uuid, CONSTRAINT "PK_f25287b6140c5ba18d38776a796" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."task_activities_type_enum" AS ENUM('created', 'updated', 'stage_changed', 'assigned', 'unassigned', 'comment_added', 'attachment_added', 'attachment_removed', 'priority_changed', 'due_date_changed', 'completed', 'reopened', 'archived', 'restored')`);
        await queryRunner.query(`CREATE TABLE "task_activities" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "taskId" uuid NOT NULL, "userId" uuid, "type" "public"."task_activities_type_enum" NOT NULL, "description" text, "details" jsonb, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_b7b39b92ce3a5cd42cf81a0dd3a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_7ecc3aa36f9f641e05c6584215" ON "task_activities" ("taskId") `);
        await queryRunner.query(`CREATE INDEX "IDX_f238146834d6ac2765abef2063" ON "task_activities" ("type") `);
        await queryRunner.query(`CREATE INDEX "IDX_7cc999fe542d518d2f9668e101" ON "task_activities" ("createdAt") `);
        await queryRunner.query(`CREATE INDEX "IDX_f76ab571dd5dac237dd32531af" ON "task_activities" ("taskId", "createdAt") `);
        await queryRunner.query(`CREATE TABLE "task_comments" ("chatVersion" bigint NOT NULL DEFAULT '0', "replyToMessageId" uuid, "pinnedAt" TIMESTAMP WITH TIME ZONE, "pinnedById" uuid, "chatUpdatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "clientMessageId" uuid, "chatSequence" BIGSERIAL NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "taskId" uuid NOT NULL, "userId" uuid, "content" text NOT NULL, "mentions" jsonb, "attachments" jsonb, "isEdited" boolean NOT NULL DEFAULT false, "isDeleted" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_83b99b0b03db29d4cafcb579b77" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_ba265816ca1d93f51083e06c52" ON "task_comments" ("taskId") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_04701aa94a87e2a22159b546f2" ON "task_comments" ("taskId", "userId", "clientMessageId") `);
        await queryRunner.query(`CREATE INDEX "IDX_0a2203f600be90963a165d1432" ON "task_comments" ("taskId", "createdAt") `);
        await queryRunner.query(`CREATE TABLE "worklogs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "projectId" uuid, "taskId" uuid, "workflowId" uuid, "description" text NOT NULL, "hours" numeric(5,2) NOT NULL DEFAULT '0', "logDate" date NOT NULL, "autoGenerated" boolean NOT NULL DEFAULT false, "otherWork" text, "confirmed" boolean NOT NULL DEFAULT false, "module" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_4d7cb5f6d19753603f7f0697544" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_ba3170a4dc89fccc118eaf73a3" ON "worklogs" ("userId") `);
        await queryRunner.query(`CREATE INDEX "IDX_7287b515f76f006a0e539af3a5" ON "worklogs" ("projectId") `);
        await queryRunner.query(`CREATE INDEX "IDX_a1ddeaf79d521904af538f4ebc" ON "worklogs" ("taskId") `);
        await queryRunner.query(`CREATE TABLE "channel_messages" ("chatVersion" bigint NOT NULL DEFAULT '0', "replyToMessageId" uuid, "pinnedAt" TIMESTAMP WITH TIME ZONE, "pinnedById" uuid, "chatUpdatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "clientMessageId" uuid, "chatSequence" BIGSERIAL NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "channelId" uuid NOT NULL, "userId" uuid NOT NULL, "body" text NOT NULL, "isDeleted" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_78c08df85633e14659b3bfcd3b7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_3d76c24eff9881b6f0ecd49f74" ON "channel_messages" ("channelId") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_3a921ddae20580d8e8dd391ef0" ON "channel_messages" ("channelId", "userId", "clientMessageId") `);
        await queryRunner.query(`CREATE TABLE "channel_members" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "channelId" uuid NOT NULL, "userId" uuid NOT NULL, "isMuted" boolean NOT NULL DEFAULT false, "joinedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_f21aaa9a3ea3b8c45a686a8b4f0" UNIQUE ("channelId", "userId"), CONSTRAINT "PK_95976b619edca48aed364c70c36" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_db73d12c31aa45d249f6efeaa0" ON "channel_members" ("channelId") `);
        await queryRunner.query(`CREATE INDEX "IDX_b497f2fef3c4a62173cdb6728e" ON "channel_members" ("userId") `);
        await queryRunner.query(`CREATE TYPE "public"."channels_type_enum" AS ENUM('public', 'private')`);
        await queryRunner.query(`CREATE TABLE "channels" ("allowedFileTypes" jsonb, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" text, "type" "public"."channels_type_enum" NOT NULL DEFAULT 'public', "teamId" uuid NOT NULL, "createdById" uuid, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_bc603823f3f741359c2339389f9" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_d01dd8a8e614e01b6ee2466466" ON "channels" ("name") `);
        await queryRunner.query(`CREATE INDEX "IDX_f476726cd3056699db8426d031" ON "channels" ("teamId") `);
        await queryRunner.query(`CREATE TYPE "public"."friendships_status_enum" AS ENUM('pending', 'accepted', 'blocked')`);
        await queryRunner.query(`CREATE TABLE "friendships" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "requesterId" uuid NOT NULL, "addresseeId" uuid NOT NULL, "status" "public"."friendships_status_enum" NOT NULL DEFAULT 'pending', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_ae267b922c295ac548dd498e540" UNIQUE ("requesterId", "addresseeId"), CONSTRAINT "PK_08af97d0be72942681757f07bc8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_4f47ed519abe1ced044af26042" ON "friendships" ("requesterId") `);
        await queryRunner.query(`CREATE INDEX "IDX_c6ee540bba37d2b09b12dddd28" ON "friendships" ("addresseeId") `);
        await queryRunner.query(`CREATE TABLE "direct_messages" ("chatVersion" bigint NOT NULL DEFAULT '0', "replyToMessageId" uuid, "pinnedAt" TIMESTAMP WITH TIME ZONE, "pinnedById" uuid, "chatUpdatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "clientMessageId" uuid, "chatSequence" BIGSERIAL NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "senderId" uuid NOT NULL, "recipientId" uuid NOT NULL, "body" text NOT NULL, "isRead" boolean NOT NULL DEFAULT false, "senderMuted" boolean NOT NULL DEFAULT false, "recipientMuted" boolean NOT NULL DEFAULT false, "isDeleted" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_8373c1bb93939978ef05ae650d1" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_7aedd4c96c0e01b95b87b8cea5" ON "direct_messages" ("senderId") `);
        await queryRunner.query(`CREATE INDEX "IDX_e4b881cca7070948913330d7e3" ON "direct_messages" ("recipientId") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_db6117fd0e19b2275983588b9d" ON "direct_messages" ("senderId", "recipientId", "clientMessageId") `);
        await queryRunner.query(`CREATE TYPE "public"."organization_permissions_permission_enum" AS ENUM('PROJECT_CREATE', 'TASK_CREATE', 'MEETING_SCHEDULE', 'WORKFLOW_TASK_CREATE', 'WORKFLOW_BOARD_EDIT', 'WORKFLOW_BOARD_ACCESS', 'CHANNEL_CREATE', 'CHANNEL_INVITE', 'DASHBOARD_ANALYTICS', 'VIEW_TEAM_ACTIVITY', 'VIEW_TEAM_ANALYTICS', 'VIEW_TEAM_PROGRESS', 'BROADCAST_SEND', 'BROADCAST_VIEW', 'MEMBER_MANAGE', 'ROLE_ASSIGN')`);
        await queryRunner.query(`CREATE TABLE "organization_permissions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "permission" "public"."organization_permissions_permission_enum" NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "teamId" uuid NOT NULL, "userId" uuid NOT NULL, "grantedById" uuid, CONSTRAINT "UQ_64552dadb1135cf0793544b541c" UNIQUE ("teamId", "userId", "permission"), CONSTRAINT "PK_0b3674af6e27e4e3a04721e8655" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."contact_submissions_status_enum" AS ENUM('NEW', 'READ', 'RESOLVED')`);
        await queryRunner.query(`CREATE TABLE "contact_submissions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(120) NOT NULL, "email" character varying(180) NOT NULL, "subject" character varying(160) NOT NULL, "message" text NOT NULL, "status" "public"."contact_submissions_status_enum" NOT NULL DEFAULT 'NEW', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5b7b44e69fd5866a5769aeeb9d8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "meeting_participants" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "meetingId" uuid NOT NULL, "userId" uuid, "guestName" character varying(120), "guestEmail" character varying(255), "isOrganizer" boolean NOT NULL DEFAULT false, "attended" boolean, CONSTRAINT "PK_994ee66a92de655fb478c038980" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_73193d0c84f0a62e423fc51302" ON "meeting_participants" ("meetingId") `);
        await queryRunner.query(`CREATE INDEX "IDX_7513a0c94f27d1ea7842a8be6e" ON "meeting_participants" ("userId") `);
        await queryRunner.query(`CREATE TABLE "meeting_notes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "meetingId" uuid NOT NULL, "authorId" uuid NOT NULL, "content" text NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_24248684e8ac266a4bc2ba64475" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_41fcbc1964cf3689c3df09c154" ON "meeting_notes" ("meetingId") `);
        await queryRunner.query(`CREATE TYPE "public"."mom_action_items_status_enum" AS ENUM('OPEN', 'DONE')`);
        await queryRunner.query(`CREATE TABLE "mom_action_items" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "momId" uuid NOT NULL, "description" text NOT NULL, "assigneeId" uuid, "dueDate" date, "convertedTaskId" uuid, "status" "public"."mom_action_items_status_enum" NOT NULL DEFAULT 'OPEN', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_a360d2bfe4ccad09d5cad670e06" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_9bac201cf5f021d2f555cbcaed" ON "mom_action_items" ("momId") `);
        await queryRunner.query(`CREATE TABLE "minutes_of_meeting" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "meetingId" uuid NOT NULL, "summary" text NOT NULL, "decisions" text, "generatedById" uuid, "isAutoDrafted" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_a287829d8ecfdc31ad82fd1d2ab" UNIQUE ("meetingId"), CONSTRAINT "REL_a287829d8ecfdc31ad82fd1d2a" UNIQUE ("meetingId"), CONSTRAINT "PK_e72778fbad7676ac8ba84052bc5" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."meetings_status_enum" AS ENUM('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')`);
        await queryRunner.query(`CREATE TYPE "public"."meetings_visibility_enum" AS ENUM('PRIVATE', 'PUBLIC')`);
        await queryRunner.query(`CREATE TABLE "meetings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "organizationId" uuid, "projectId" uuid, "channelId" uuid, "title" character varying(255) NOT NULL, "topic" character varying(100), "agenda" text, "scheduledAt" TIMESTAMP WITH TIME ZONE NOT NULL, "durationMins" integer NOT NULL DEFAULT '30', "status" "public"."meetings_status_enum" NOT NULL DEFAULT 'SCHEDULED', "visibility" "public"."meetings_visibility_enum" NOT NULL DEFAULT 'PRIVATE', "inviteToken" character varying, "allowGuestJoin" boolean NOT NULL DEFAULT false, "createdById" uuid NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_4a2374e133062bffd4fe28110c6" UNIQUE ("inviteToken"), CONSTRAINT "PK_aa73be861afa77eb4ed31f3ed57" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_c7e4077c35d8a6aca5bc46ff4e" ON "meetings" ("organizationId") `);
        await queryRunner.query(`CREATE INDEX "IDX_945e04d31be6d4cc5934b4668f" ON "meetings" ("projectId") `);
        await queryRunner.query(`CREATE INDEX "IDX_9ac370bcee79689bc2a393aeda" ON "meetings" ("topic") `);
        await queryRunner.query(`CREATE INDEX "IDX_4a2374e133062bffd4fe28110c" ON "meetings" ("inviteToken") `);
        await queryRunner.query(`CREATE INDEX "IDX_72dde91307ae781a66625c087e" ON "meetings" ("createdById") `);
        await queryRunner.query(`CREATE TABLE "project_messages" ("chatVersion" bigint NOT NULL DEFAULT '0', "replyToMessageId" uuid, "pinnedAt" TIMESTAMP WITH TIME ZONE, "pinnedById" uuid, "chatUpdatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "projectId" uuid NOT NULL, "userId" uuid NOT NULL, "clientMessageId" uuid NOT NULL, "chatSequence" BIGSERIAL NOT NULL, "body" text NOT NULL, "isDeleted" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_b1f2a06218031572ae003b431cc" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_408926904d0478f02f843658bb" ON "project_messages" ("projectId", "userId", "clientMessageId") `);
        await queryRunner.query(`CREATE TABLE "chat_attachments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "conversationKey" character varying NOT NULL, "uploaderId" uuid NOT NULL, "objectKey" character varying NOT NULL, "name" character varying(200) NOT NULL, "mimeType" character varying NOT NULL, "size" integer NOT NULL, "messageId" uuid, "status" character varying NOT NULL DEFAULT 'pending', "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_6fbf3f47e751dec051a7f7f4e1f" UNIQUE ("objectKey"), CONSTRAINT "PK_6752d3c3498926995b12c0a04bc" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_9edbacd37b2dc7659e75bc7288" ON "chat_attachments" ("conversationKey", "messageId") `);
        await queryRunner.query(`CREATE TABLE "chat_events" ("sequence" BIGSERIAL NOT NULL, "conversationKey" character varying NOT NULL, "messageId" uuid NOT NULL, CONSTRAINT "PK_79ef5458abeb5a34038b948c84f" PRIMARY KEY ("sequence"))`);
        await queryRunner.query(`CREATE INDEX "IDX_1a9b38b2b0ef9951160a9a05ad" ON "chat_events" ("conversationKey", "sequence") `);
        await queryRunner.query(`CREATE TABLE "role_permissions" ("roleId" uuid NOT NULL, "permissionId" uuid NOT NULL, CONSTRAINT "PK_d430a02aad006d8a70f3acd7d03" PRIMARY KEY ("roleId", "permissionId"))`);
        await queryRunner.query(`CREATE INDEX "IDX_b4599f8b8f548d35850afa2d12" ON "role_permissions" ("roleId") `);
        await queryRunner.query(`CREATE INDEX "IDX_06792d0c62ce6b0203c03643cd" ON "role_permissions" ("permissionId") `);
        await queryRunner.query(`ALTER TABLE "workflow_stage_members" ADD CONSTRAINT "FK_4b9deec256a3916d6b3c6055ac3" FOREIGN KEY ("stageId") REFERENCES "workflow_stages"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "workflow_stage_members" ADD CONSTRAINT "FK_ea41043c13a4700390e3b7876ac" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "workflow_stages" ADD CONSTRAINT "FK_7ba91b2307eebf28589757cdf40" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "workflows" ADD CONSTRAINT "FK_e5b97c3123140983764e48265f8" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "workflows" ADD CONSTRAINT "FK_dfbe0c638e46e7d85735319d19e" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "team_roles" ADD CONSTRAINT "FK_e97575e8898874f84605171e591" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "team_memberships" ADD CONSTRAINT "FK_82f21cea02fbb7f7a8451359673" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "team_memberships" ADD CONSTRAINT "FK_877c10e3c9b8f08221792692af6" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "team_memberships" ADD CONSTRAINT "FK_00dcecf0e0fa397fd4fbd22e027" FOREIGN KEY ("teamRoleId") REFERENCES "team_roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_e08fca67ca8966e6b9914bf2956" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_59b2c33d2a8cbfe6a2e6bc942ed" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_32af4d782a7656a3b2526259c61" FOREIGN KEY ("stageId") REFERENCES "workflow_stages"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_16f7d1a4b2676ca48c6c1a7b0ef" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_12c5f5304c7d7c4deb27046671d" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_9a16d2c86252529f622fa53f1e3" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_660898d912c6e71107e9ef8f38d" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tasks" ADD CONSTRAINT "FK_607de52438268ab19a406349427" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "departments" ADD CONSTRAINT "FK_9c12b32b01521c1c3595a55b106" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "departments" ADD CONSTRAINT "FK_f6414ec030ca08823b25e03cd9d" FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "roles" ADD CONSTRAINT "FK_0933e1dfb2993d672af1a98f08e" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "invitations" ADD CONSTRAINT "FK_b9139f00cebfadced76bca3084f" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "invitations" ADD CONSTRAINT "FK_10759e865c85874dd2b12138334" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "invitations" ADD CONSTRAINT "FK_7f2c37e6463b81cf0f2c72d2819" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "invitations" ADD CONSTRAINT "FK_b60325e5302be0dad38b423314c" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "user_organizations" ADD CONSTRAINT "FK_11d4cd5202bd8914464f4bec379" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "user_organizations" ADD CONSTRAINT "FK_71997faba4726730e91d514138e" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_368e146b785b574f42ae9e53d5e" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_f3d6aea8fcca58182b2e80ce979" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_554d853741f2083faaa5794d2ae" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_d1803064187c8f38e57a9c4984c" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_members" ADD CONSTRAINT "FK_d19892d8f03928e5bfc7313780c" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_members" ADD CONSTRAINT "FK_08d1346ff91abba68e5a637cfdb" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_239dec66b26610938a98a7b7bd3" FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_c2b14311dd25795d37b22a72a90" FOREIGN KEY ("teamLeadId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_2f789e58a882d8dd5b936c747c2" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_73bce33185b0ee43f6c985f0afb" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_documents" ADD CONSTRAINT "FK_fd435129b17c6bec58159e58227" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_documents" ADD CONSTRAINT "FK_f45c0dc27313262f03ef705df1d" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_documents" ADD CONSTRAINT "FK_14438c11f70bef65e332c04cab6" FOREIGN KEY ("uploaderId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_document_links" ADD CONSTRAINT "FK_f34807e67dcb7c07325e96066b5" FOREIGN KEY ("documentId") REFERENCES "project_documents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_document_links" ADD CONSTRAINT "FK_da8c66c38865d7d2f557b210737" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "organization_resources" ADD CONSTRAINT "FK_a80b6d7f8fb001d9bb5be159865" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "organization_resources" ADD CONSTRAINT "FK_b0e1d9f0bf698109b20396d0d23" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_resource_allocations" ADD CONSTRAINT "FK_0d7eb62964e14c12d2e93e2050f" FOREIGN KEY ("resourceId") REFERENCES "organization_resources"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_resource_allocations" ADD CONSTRAINT "FK_e259cd50d2cddff4ad9a8199c93" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "notifications" ADD CONSTRAINT "FK_692a909ee0fa9383e7859f9b406" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "sessions" ADD CONSTRAINT "FK_57de40bc620f456c7311aa3a1e6" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_cfa83f61e4d27a87fcae1e025ab" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_2d031e6155834882f54dcd6b4f5" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "activity_logs" ADD CONSTRAINT "FK_02f6615e03165f0eec2f6d0d532" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "activity_logs" ADD CONSTRAINT "FK_110bb0d32b7f65be46be37e2577" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "activity_logs" ADD CONSTRAINT "FK_ae103f11b0a3b6b45a58401d2ba" FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "activity_logs" ADD CONSTRAINT "FK_8cf9aa103237c8ad23f5c7d3513" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "task_activities" ADD CONSTRAINT "FK_7ecc3aa36f9f641e05c65842157" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "task_activities" ADD CONSTRAINT "FK_92bb45529d40941b5e7ac7bc2d8" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "task_comments" ADD CONSTRAINT "FK_ba265816ca1d93f51083e06c520" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "task_comments" ADD CONSTRAINT "FK_be77588a6727c9a27075b590048" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "worklogs" ADD CONSTRAINT "FK_ba3170a4dc89fccc118eaf73a37" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "worklogs" ADD CONSTRAINT "FK_7287b515f76f006a0e539af3a58" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "worklogs" ADD CONSTRAINT "FK_a1ddeaf79d521904af538f4ebce" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "worklogs" ADD CONSTRAINT "FK_6e068e429e550b91d5e5ecf6220" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "channel_messages" ADD CONSTRAINT "FK_3d76c24eff9881b6f0ecd49f743" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "channel_messages" ADD CONSTRAINT "FK_d6c78a3c30d905805cc9749bccd" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "channel_members" ADD CONSTRAINT "FK_db73d12c31aa45d249f6efeaa01" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "channel_members" ADD CONSTRAINT "FK_b497f2fef3c4a62173cdb6728ef" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "channels" ADD CONSTRAINT "FK_f476726cd3056699db8426d0310" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "channels" ADD CONSTRAINT "FK_be764a77b8e0ffc39f8816317d8" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "friendships" ADD CONSTRAINT "FK_4f47ed519abe1ced044af260420" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "friendships" ADD CONSTRAINT "FK_c6ee540bba37d2b09b12dddd282" FOREIGN KEY ("addresseeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "direct_messages" ADD CONSTRAINT "FK_7aedd4c96c0e01b95b87b8cea5a" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "direct_messages" ADD CONSTRAINT "FK_e4b881cca7070948913330d7e36" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "organization_permissions" ADD CONSTRAINT "FK_23f46384e1d59cd55436bcb531e" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "organization_permissions" ADD CONSTRAINT "FK_884aa7f412cd9cee938f0f2b9db" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "organization_permissions" ADD CONSTRAINT "FK_9de667c2c74c667bc06707cfd1a" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meeting_participants" ADD CONSTRAINT "FK_73193d0c84f0a62e423fc513027" FOREIGN KEY ("meetingId") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meeting_participants" ADD CONSTRAINT "FK_7513a0c94f27d1ea7842a8be6ea" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meeting_notes" ADD CONSTRAINT "FK_41fcbc1964cf3689c3df09c154f" FOREIGN KEY ("meetingId") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meeting_notes" ADD CONSTRAINT "FK_39e981e3bd570a49472f0779a58" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "mom_action_items" ADD CONSTRAINT "FK_9bac201cf5f021d2f555cbcaed2" FOREIGN KEY ("momId") REFERENCES "minutes_of_meeting"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "mom_action_items" ADD CONSTRAINT "FK_a7254a707d94d6de4d00a7db5d3" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "mom_action_items" ADD CONSTRAINT "FK_abe97ef064c3c75c63bcdeafce1" FOREIGN KEY ("convertedTaskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "minutes_of_meeting" ADD CONSTRAINT "FK_a287829d8ecfdc31ad82fd1d2ab" FOREIGN KEY ("meetingId") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "minutes_of_meeting" ADD CONSTRAINT "FK_b6b671b4a3edaa67effd5115721" FOREIGN KEY ("generatedById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meetings" ADD CONSTRAINT "FK_c7e4077c35d8a6aca5bc46ff4ed" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meetings" ADD CONSTRAINT "FK_945e04d31be6d4cc5934b4668f7" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meetings" ADD CONSTRAINT "FK_57f3ecb13c8136bef7f6c937898" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "meetings" ADD CONSTRAINT "FK_72dde91307ae781a66625c087e4" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_messages" ADD CONSTRAINT "FK_55c643c314713b8df0cd87b67d8" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_messages" ADD CONSTRAINT "FK_2690eb3ec33e112915a92a7e046" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "chat_attachments" ADD CONSTRAINT "FK_98b4d30c10d986d0abb3deacc82" FOREIGN KEY ("uploaderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_b4599f8b8f548d35850afa2d12c" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
        await queryRunner.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_06792d0c62ce6b0203c03643cdd" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
// Chat history performance indexes
await queryRunner.query(`
    CREATE INDEX "direct_messages_chat_history"
    ON "direct_messages" ("recipientId", "chatSequence")
`);

await queryRunner.query(`
    CREATE INDEX "channel_messages_chat_history"
    ON "channel_messages" ("channelId", "chatSequence")
`);

await queryRunner.query(`
    CREATE INDEX "task_comments_chat_history"
    ON "task_comments" ("taskId", "chatSequence")
`);

await queryRunner.query(`
    CREATE INDEX "project_messages_chat_history"
    ON "project_messages" ("projectId", "chatSequence")
`);

// Expired attachment cleanup index
await queryRunner.query(`
    CREATE INDEX "chat_attachments_expiry"
    ON "chat_attachments" ("expiresAt")
    WHERE "messageId" IS NULL
`);

// Attachment validation
await queryRunner.query(`
    ALTER TABLE "chat_attachments"
    ADD CONSTRAINT "chk_chat_attachment_size"
    CHECK ("size" > 0)
`);

await queryRunner.query(`
    ALTER TABLE "chat_attachments"
    ADD CONSTRAINT "chk_chat_attachment_status"
    CHECK ("status" IN ('pending', 'uploading', 'ready', 'deleted'))
`);

// Project document validation
await queryRunner.query(`
    ALTER TABLE "project_documents"
    ADD CONSTRAINT "chk_project_document_size"
    CHECK ("size" > 0)
`);

// Organization resource validation
await queryRunner.query(`
    ALTER TABLE "organization_resources"
    ADD CONSTRAINT "chk_organization_resource_kind"
    CHECK ("kind" IN ('asset', 'link'))
`);

// Resource allocation date validation
await queryRunner.query(`
    ALTER TABLE "project_resource_allocations"
    ADD CONSTRAINT "chk_resource_allocation_dates"
    CHECK ("endDate" >= "startDate")
`);   
 }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_06792d0c62ce6b0203c03643cdd"`);
        await queryRunner.query(`ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_b4599f8b8f548d35850afa2d12c"`);
        await queryRunner.query(`ALTER TABLE "chat_attachments" DROP CONSTRAINT "FK_98b4d30c10d986d0abb3deacc82"`);
        await queryRunner.query(`ALTER TABLE "project_messages" DROP CONSTRAINT "FK_2690eb3ec33e112915a92a7e046"`);
        await queryRunner.query(`ALTER TABLE "project_messages" DROP CONSTRAINT "FK_55c643c314713b8df0cd87b67d8"`);
        await queryRunner.query(`ALTER TABLE "meetings" DROP CONSTRAINT "FK_72dde91307ae781a66625c087e4"`);
        await queryRunner.query(`ALTER TABLE "meetings" DROP CONSTRAINT "FK_57f3ecb13c8136bef7f6c937898"`);
        await queryRunner.query(`ALTER TABLE "meetings" DROP CONSTRAINT "FK_945e04d31be6d4cc5934b4668f7"`);
        await queryRunner.query(`ALTER TABLE "meetings" DROP CONSTRAINT "FK_c7e4077c35d8a6aca5bc46ff4ed"`);
        await queryRunner.query(`ALTER TABLE "minutes_of_meeting" DROP CONSTRAINT "FK_b6b671b4a3edaa67effd5115721"`);
        await queryRunner.query(`ALTER TABLE "minutes_of_meeting" DROP CONSTRAINT "FK_a287829d8ecfdc31ad82fd1d2ab"`);
        await queryRunner.query(`ALTER TABLE "mom_action_items" DROP CONSTRAINT "FK_abe97ef064c3c75c63bcdeafce1"`);
        await queryRunner.query(`ALTER TABLE "mom_action_items" DROP CONSTRAINT "FK_a7254a707d94d6de4d00a7db5d3"`);
        await queryRunner.query(`ALTER TABLE "mom_action_items" DROP CONSTRAINT "FK_9bac201cf5f021d2f555cbcaed2"`);
        await queryRunner.query(`ALTER TABLE "meeting_notes" DROP CONSTRAINT "FK_39e981e3bd570a49472f0779a58"`);
        await queryRunner.query(`ALTER TABLE "meeting_notes" DROP CONSTRAINT "FK_41fcbc1964cf3689c3df09c154f"`);
        await queryRunner.query(`ALTER TABLE "meeting_participants" DROP CONSTRAINT "FK_7513a0c94f27d1ea7842a8be6ea"`);
        await queryRunner.query(`ALTER TABLE "meeting_participants" DROP CONSTRAINT "FK_73193d0c84f0a62e423fc513027"`);
        await queryRunner.query(`ALTER TABLE "organization_permissions" DROP CONSTRAINT "FK_9de667c2c74c667bc06707cfd1a"`);
        await queryRunner.query(`ALTER TABLE "organization_permissions" DROP CONSTRAINT "FK_884aa7f412cd9cee938f0f2b9db"`);
        await queryRunner.query(`ALTER TABLE "organization_permissions" DROP CONSTRAINT "FK_23f46384e1d59cd55436bcb531e"`);
        await queryRunner.query(`ALTER TABLE "direct_messages" DROP CONSTRAINT "FK_e4b881cca7070948913330d7e36"`);
        await queryRunner.query(`ALTER TABLE "direct_messages" DROP CONSTRAINT "FK_7aedd4c96c0e01b95b87b8cea5a"`);
        await queryRunner.query(`ALTER TABLE "friendships" DROP CONSTRAINT "FK_c6ee540bba37d2b09b12dddd282"`);
        await queryRunner.query(`ALTER TABLE "friendships" DROP CONSTRAINT "FK_4f47ed519abe1ced044af260420"`);
        await queryRunner.query(`ALTER TABLE "channels" DROP CONSTRAINT "FK_be764a77b8e0ffc39f8816317d8"`);
        await queryRunner.query(`ALTER TABLE "channels" DROP CONSTRAINT "FK_f476726cd3056699db8426d0310"`);
        await queryRunner.query(`ALTER TABLE "channel_members" DROP CONSTRAINT "FK_b497f2fef3c4a62173cdb6728ef"`);
        await queryRunner.query(`ALTER TABLE "channel_members" DROP CONSTRAINT "FK_db73d12c31aa45d249f6efeaa01"`);
        await queryRunner.query(`ALTER TABLE "channel_messages" DROP CONSTRAINT "FK_d6c78a3c30d905805cc9749bccd"`);
        await queryRunner.query(`ALTER TABLE "channel_messages" DROP CONSTRAINT "FK_3d76c24eff9881b6f0ecd49f743"`);
        await queryRunner.query(`ALTER TABLE "worklogs" DROP CONSTRAINT "FK_6e068e429e550b91d5e5ecf6220"`);
        await queryRunner.query(`ALTER TABLE "worklogs" DROP CONSTRAINT "FK_a1ddeaf79d521904af538f4ebce"`);
        await queryRunner.query(`ALTER TABLE "worklogs" DROP CONSTRAINT "FK_7287b515f76f006a0e539af3a58"`);
        await queryRunner.query(`ALTER TABLE "worklogs" DROP CONSTRAINT "FK_ba3170a4dc89fccc118eaf73a37"`);
        await queryRunner.query(`ALTER TABLE "task_comments" DROP CONSTRAINT "FK_be77588a6727c9a27075b590048"`);
        await queryRunner.query(`ALTER TABLE "task_comments" DROP CONSTRAINT "FK_ba265816ca1d93f51083e06c520"`);
        await queryRunner.query(`ALTER TABLE "task_activities" DROP CONSTRAINT "FK_92bb45529d40941b5e7ac7bc2d8"`);
        await queryRunner.query(`ALTER TABLE "task_activities" DROP CONSTRAINT "FK_7ecc3aa36f9f641e05c65842157"`);
        await queryRunner.query(`ALTER TABLE "activity_logs" DROP CONSTRAINT "FK_8cf9aa103237c8ad23f5c7d3513"`);
        await queryRunner.query(`ALTER TABLE "activity_logs" DROP CONSTRAINT "FK_ae103f11b0a3b6b45a58401d2ba"`);
        await queryRunner.query(`ALTER TABLE "activity_logs" DROP CONSTRAINT "FK_110bb0d32b7f65be46be37e2577"`);
        await queryRunner.query(`ALTER TABLE "activity_logs" DROP CONSTRAINT "FK_02f6615e03165f0eec2f6d0d532"`);
        await queryRunner.query(`ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_2d031e6155834882f54dcd6b4f5"`);
        await queryRunner.query(`ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_cfa83f61e4d27a87fcae1e025ab"`);
        await queryRunner.query(`ALTER TABLE "sessions" DROP CONSTRAINT "FK_57de40bc620f456c7311aa3a1e6"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_692a909ee0fa9383e7859f9b406"`);
        await queryRunner.query(`ALTER TABLE "project_resource_allocations" DROP CONSTRAINT "FK_e259cd50d2cddff4ad9a8199c93"`);
        await queryRunner.query(`ALTER TABLE "project_resource_allocations" DROP CONSTRAINT "FK_0d7eb62964e14c12d2e93e2050f"`);
        await queryRunner.query(`ALTER TABLE "organization_resources" DROP CONSTRAINT "FK_b0e1d9f0bf698109b20396d0d23"`);
        await queryRunner.query(`ALTER TABLE "organization_resources" DROP CONSTRAINT "FK_a80b6d7f8fb001d9bb5be159865"`);
        await queryRunner.query(`ALTER TABLE "project_document_links" DROP CONSTRAINT "FK_da8c66c38865d7d2f557b210737"`);
        await queryRunner.query(`ALTER TABLE "project_document_links" DROP CONSTRAINT "FK_f34807e67dcb7c07325e96066b5"`);
        await queryRunner.query(`ALTER TABLE "project_documents" DROP CONSTRAINT "FK_14438c11f70bef65e332c04cab6"`);
        await queryRunner.query(`ALTER TABLE "project_documents" DROP CONSTRAINT "FK_f45c0dc27313262f03ef705df1d"`);
        await queryRunner.query(`ALTER TABLE "project_documents" DROP CONSTRAINT "FK_fd435129b17c6bec58159e58227"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_73bce33185b0ee43f6c985f0afb"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_2f789e58a882d8dd5b936c747c2"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_c2b14311dd25795d37b22a72a90"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_239dec66b26610938a98a7b7bd3"`);
        await queryRunner.query(`ALTER TABLE "project_members" DROP CONSTRAINT "FK_08d1346ff91abba68e5a637cfdb"`);
        await queryRunner.query(`ALTER TABLE "project_members" DROP CONSTRAINT "FK_d19892d8f03928e5bfc7313780c"`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_d1803064187c8f38e57a9c4984c"`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_554d853741f2083faaa5794d2ae"`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_f3d6aea8fcca58182b2e80ce979"`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_368e146b785b574f42ae9e53d5e"`);
        await queryRunner.query(`ALTER TABLE "user_organizations" DROP CONSTRAINT "FK_71997faba4726730e91d514138e"`);
        await queryRunner.query(`ALTER TABLE "user_organizations" DROP CONSTRAINT "FK_11d4cd5202bd8914464f4bec379"`);
        await queryRunner.query(`ALTER TABLE "invitations" DROP CONSTRAINT "FK_b60325e5302be0dad38b423314c"`);
        await queryRunner.query(`ALTER TABLE "invitations" DROP CONSTRAINT "FK_7f2c37e6463b81cf0f2c72d2819"`);
        await queryRunner.query(`ALTER TABLE "invitations" DROP CONSTRAINT "FK_10759e865c85874dd2b12138334"`);
        await queryRunner.query(`ALTER TABLE "invitations" DROP CONSTRAINT "FK_b9139f00cebfadced76bca3084f"`);
        await queryRunner.query(`ALTER TABLE "roles" DROP CONSTRAINT "FK_0933e1dfb2993d672af1a98f08e"`);
        await queryRunner.query(`ALTER TABLE "departments" DROP CONSTRAINT "FK_f6414ec030ca08823b25e03cd9d"`);
        await queryRunner.query(`ALTER TABLE "departments" DROP CONSTRAINT "FK_9c12b32b01521c1c3595a55b106"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_607de52438268ab19a406349427"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_660898d912c6e71107e9ef8f38d"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_9a16d2c86252529f622fa53f1e3"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_12c5f5304c7d7c4deb27046671d"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_16f7d1a4b2676ca48c6c1a7b0ef"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_32af4d782a7656a3b2526259c61"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_59b2c33d2a8cbfe6a2e6bc942ed"`);
        await queryRunner.query(`ALTER TABLE "tasks" DROP CONSTRAINT "FK_e08fca67ca8966e6b9914bf2956"`);
        await queryRunner.query(`ALTER TABLE "team_memberships" DROP CONSTRAINT "FK_00dcecf0e0fa397fd4fbd22e027"`);
        await queryRunner.query(`ALTER TABLE "team_memberships" DROP CONSTRAINT "FK_877c10e3c9b8f08221792692af6"`);
        await queryRunner.query(`ALTER TABLE "team_memberships" DROP CONSTRAINT "FK_82f21cea02fbb7f7a8451359673"`);
        await queryRunner.query(`ALTER TABLE "team_roles" DROP CONSTRAINT "FK_e97575e8898874f84605171e591"`);
        await queryRunner.query(`ALTER TABLE "workflows" DROP CONSTRAINT "FK_dfbe0c638e46e7d85735319d19e"`);
        await queryRunner.query(`ALTER TABLE "workflows" DROP CONSTRAINT "FK_e5b97c3123140983764e48265f8"`);
        await queryRunner.query(`ALTER TABLE "workflow_stages" DROP CONSTRAINT "FK_7ba91b2307eebf28589757cdf40"`);
        await queryRunner.query(`ALTER TABLE "workflow_stage_members" DROP CONSTRAINT "FK_ea41043c13a4700390e3b7876ac"`);
        await queryRunner.query(`ALTER TABLE "workflow_stage_members" DROP CONSTRAINT "FK_4b9deec256a3916d6b3c6055ac3"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_06792d0c62ce6b0203c03643cd"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b4599f8b8f548d35850afa2d12"`);
        await queryRunner.query(`DROP TABLE "role_permissions"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_1a9b38b2b0ef9951160a9a05ad"`);
        await queryRunner.query(`DROP TABLE "chat_events"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9edbacd37b2dc7659e75bc7288"`);
        await queryRunner.query(`DROP TABLE "chat_attachments"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_408926904d0478f02f843658bb"`);
        await queryRunner.query(`DROP TABLE "project_messages"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_72dde91307ae781a66625c087e"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_4a2374e133062bffd4fe28110c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9ac370bcee79689bc2a393aeda"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_945e04d31be6d4cc5934b4668f"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c7e4077c35d8a6aca5bc46ff4e"`);
        await queryRunner.query(`DROP TABLE "meetings"`);
        await queryRunner.query(`DROP TYPE "public"."meetings_visibility_enum"`);
        await queryRunner.query(`DROP TYPE "public"."meetings_status_enum"`);
        await queryRunner.query(`DROP TABLE "minutes_of_meeting"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9bac201cf5f021d2f555cbcaed"`);
        await queryRunner.query(`DROP TABLE "mom_action_items"`);
        await queryRunner.query(`DROP TYPE "public"."mom_action_items_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_41fcbc1964cf3689c3df09c154"`);
        await queryRunner.query(`DROP TABLE "meeting_notes"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7513a0c94f27d1ea7842a8be6e"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_73193d0c84f0a62e423fc51302"`);
        await queryRunner.query(`DROP TABLE "meeting_participants"`);
        await queryRunner.query(`DROP TABLE "contact_submissions"`);
        await queryRunner.query(`DROP TYPE "public"."contact_submissions_status_enum"`);
        await queryRunner.query(`DROP TABLE "organization_permissions"`);
        await queryRunner.query(`DROP TYPE "public"."organization_permissions_permission_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_db6117fd0e19b2275983588b9d"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e4b881cca7070948913330d7e3"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7aedd4c96c0e01b95b87b8cea5"`);
        await queryRunner.query(`DROP TABLE "direct_messages"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c6ee540bba37d2b09b12dddd28"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_4f47ed519abe1ced044af26042"`);
        await queryRunner.query(`DROP TABLE "friendships"`);
        await queryRunner.query(`DROP TYPE "public"."friendships_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_f476726cd3056699db8426d031"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d01dd8a8e614e01b6ee2466466"`);
        await queryRunner.query(`DROP TABLE "channels"`);
        await queryRunner.query(`DROP TYPE "public"."channels_type_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b497f2fef3c4a62173cdb6728e"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_db73d12c31aa45d249f6efeaa0"`);
        await queryRunner.query(`DROP TABLE "channel_members"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3a921ddae20580d8e8dd391ef0"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3d76c24eff9881b6f0ecd49f74"`);
        await queryRunner.query(`DROP TABLE "channel_messages"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a1ddeaf79d521904af538f4ebc"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7287b515f76f006a0e539af3a5"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ba3170a4dc89fccc118eaf73a3"`);
        await queryRunner.query(`DROP TABLE "worklogs"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_0a2203f600be90963a165d1432"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_04701aa94a87e2a22159b546f2"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ba265816ca1d93f51083e06c52"`);
        await queryRunner.query(`DROP TABLE "task_comments"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_f76ab571dd5dac237dd32531af"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7cc999fe542d518d2f9668e101"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_f238146834d6ac2765abef2063"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7ecc3aa36f9f641e05c6584215"`);
        await queryRunner.query(`DROP TABLE "task_activities"`);
        await queryRunner.query(`DROP TYPE "public"."task_activities_type_enum"`);
        await queryRunner.query(`DROP TABLE "activity_logs"`);
        await queryRunner.query(`DROP TYPE "public"."activity_logs_action_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9885c0f9a2e4081ebae4313d87"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_99e589da8f9e9326ee0d01a028"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_5db7a2b9e2bd2563b2377c293c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c69efb19bf127c97e6740ad530"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_2d031e6155834882f54dcd6b4f"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_8769d5d852a6b56dd77186a1c6"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cee5459245f652b75eb2759b4c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cfa83f61e4d27a87fcae1e025a"`);
        await queryRunner.query(`DROP TABLE "audit_logs"`);
        await queryRunner.query(`DROP TYPE "public"."audit_logs_action_enum"`);
        await queryRunner.query(`DROP TABLE "sessions"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_21e65af2f4f242d4c85a92aff4"`);
        await queryRunner.query(`DROP TABLE "notifications"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_72203b7e2838122f28098d58a5"`);
        await queryRunner.query(`DROP TABLE "project_resource_allocations"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a80b6d7f8fb001d9bb5be15986"`);
        await queryRunner.query(`DROP TABLE "organization_resources"`);
        await queryRunner.query(`DROP TABLE "project_document_links"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_fd435129b17c6bec58159e5822"`);
        await queryRunner.query(`DROP TABLE "project_documents"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_73bce33185b0ee43f6c985f0af"`);
        await queryRunner.query(`DROP TABLE "projects"`);
        await queryRunner.query(`DROP TYPE "public"."projects_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_08d1346ff91abba68e5a637cfd"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d19892d8f03928e5bfc7313780"`);
        await queryRunner.query(`DROP TABLE "project_members"`);
        await queryRunner.query(`DROP TYPE "public"."project_members_role_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_554d853741f2083faaa5794d2a"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_f3d6aea8fcca58182b2e80ce97"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_368e146b785b574f42ae9e53d5"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_97672ac88f789774dd47f7c8be"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_fe0bb3f6520ee0469504521e71"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TYPE "public"."users_legacyrole_enum"`);
        await queryRunner.query(`DROP TYPE "public"."users_oauthprovider_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_71997faba4726730e91d514138"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_11d4cd5202bd8914464f4bec37"`);
        await queryRunner.query(`DROP TABLE "user_organizations"`);
        await queryRunner.query(`DROP TYPE "public"."user_organizations_role_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_963693341bd612aa01ddf3a4b6"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9b7ca6d30b94fef571cff87688"`);
        await queryRunner.query(`DROP TABLE "organizations"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_32e3e418052e793df589867b97"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e577dcf9bb6d084373ed399850"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_97ab59cb592c7cec109741b592"`);
        await queryRunner.query(`DROP TABLE "invitations"`);
        await queryRunner.query(`DROP TYPE "public"."invitations_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."invitations_type_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_0933e1dfb2993d672af1a98f08"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_648e3f5447f725579d7d4ffdfb"`);
        await queryRunner.query(`DROP TABLE "roles"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e1c00ca665105afbd50f900041"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_1c1e0637ecf1f6401beb9a68ab"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_89456a09b598ce8915c702c528"`);
        await queryRunner.query(`DROP TABLE "permissions"`);
        await queryRunner.query(`DROP TYPE "public"."permissions_scope_enum"`);
        await queryRunner.query(`DROP TYPE "public"."permissions_action_enum"`);
        await queryRunner.query(`DROP TYPE "public"."permissions_resource_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9c12b32b01521c1c3595a55b10"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_8681da666ad9699d568b3e9106"`);
        await queryRunner.query(`DROP TABLE "departments"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9a16d2c86252529f622fa53f1e"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_16f7d1a4b2676ca48c6c1a7b0e"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_32af4d782a7656a3b2526259c6"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_59b2c33d2a8cbfe6a2e6bc942e"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_396d500ff7f1b82771ddd812fd"`);
        await queryRunner.query(`DROP TABLE "tasks"`);
        await queryRunner.query(`DROP TYPE "public"."tasks_priority_enum"`);
        await queryRunner.query(`DROP TYPE "public"."tasks_status_enum"`);
        await queryRunner.query(`DROP TABLE "teams"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_00dcecf0e0fa397fd4fbd22e02"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_877c10e3c9b8f08221792692af"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_82f21cea02fbb7f7a845135967"`);
        await queryRunner.query(`DROP TABLE "team_memberships"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e97575e8898874f84605171e59"`);
        await queryRunner.query(`DROP TABLE "team_roles"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e5b97c3123140983764e48265f"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a911fb2e0cb9ea97b6c39e0708"`);
        await queryRunner.query(`DROP TABLE "workflows"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_7ba91b2307eebf28589757cdf4"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_98dd6a2dca6c53d13332ae3d8b"`);
        await queryRunner.query(`DROP TABLE "workflow_stages"`);
        await queryRunner.query(`DROP TYPE "public"."workflow_stages_visibility_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ea41043c13a4700390e3b7876a"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_4b9deec256a3916d6b3c6055ac"`);
        await queryRunner.query(`DROP TABLE "workflow_stage_members"`);
    }

}
