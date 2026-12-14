import { Task } from "../entities/Task";
import { TaskActivity, TaskActivityType } from "../entities/TaskActivity";
import { orgCan, organizationGrants } from "../services/OrganizationGrants";
import { organizationWorkload, organizationWorkloadQuery } from "../services/OrganizationWorkload";
import { activeEmployee, assignmentPreview, employmentInput, employmentPermission, recordTeamChange, scheduleEmployment, setEmploymentStatus } from "../services/EmploymentService";
import { User } from "../entities/User";
import { csvCell } from "../services/ReportArchiveService";
import { departmentInput, departmentResponsibilities, lockOrganization, saveDepartment } from "../services/DepartmentService";
import { Router, ErrorRequestHandler } from "express";
import { randomBytes, randomUUID } from "crypto";
import { z } from "zod";
import { AppDataSource as db } from "../config/data-source";
import { CREATOR_CONTROLLED_PERMISSIONS, PermissionKey } from "../constants/access";
import { ApiError } from "../middlewares/errorHandler";
import { validateBody } from "../middlewares/validate";
import { sendInvitationEmail } from "../utils/mailer";
import { Invitation } from "../entities/Invitation";
import { ActivityLog, ActivityAction } from "../entities/ActivityLog";
import { Organization } from "../entities/Organization";
import { Team } from "../entities/Team";
import { Department } from "../entities/Department";
import { TeamRole } from "../entities/TeamRole";
import { UserOrganization, OrgMemberRole } from "../entities/UserOrganization";

const router = Router();
const name = z.string().trim().min(1).max(100);
const profile = z.object({
    name, slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80).optional(),
    description: z.string().trim().max(2000).default(""), type: z.string().max(100).default(""),
    industry: z.string().max(100).default(""), logo: z.union([z.url({protocol:/^https$/}),z.literal("")]).default(""),
    timezone: z.string().max(80).refine(value => { try { new Intl.DateTimeFormat("en",{timeZone:value}); return true; } catch { return false; } }).default("UTC"),
    contactEmail: z.union([z.email(), z.literal("")]).default(""),
    contactPhone: z.string().trim().max(80).default(""),
    workingHours: z.number().min(0).max(24).optional(),
    workingDays: z.array(z.number().int().min(0).max(6)).max(7).refine(days=>new Set(days).size===days.length).optional(),
    policy: z.enum(["approval","invitation"]).default("approval")
});
const defaults = ["Organization Owner","Organization Admin","Project Manager","Department Head","Team Lead","Team Member","Reviewer","Viewer"];
const workgroup = z.object({id:z.uuid().optional(),name,departmentIds:z.array(z.uuid()).max(100),memberIds:z.array(z.uuid()).max(500),leaderId:z.uuid().nullable()});
const roleInput = z.object({id:z.uuid().optional(),name,permissions:z.array(z.enum(PermissionKey)).max(50)});
const inviteInput = z.object({email:z.email().optional(), roleId:z.uuid().optional()});

const creation = profile.extend({
    departments: z.array(departmentInput.pick({name:true, description:true, code:true}).extend({creatorHead:z.boolean().optional()})).max(50).default([]),
});
router.post("/", validateBody(creation), async (req,res) => {
    const {name,slug,description,policy,departments,...details}=creation.parse(req.body);
    const id=randomUUID();
    const org=await db.transaction(async m=>{
        await m.insert(Team,{id,name,createdById:req.user!.id});
        const organization=await m.save(Organization,{id,name,slug:slug ?? ((name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "org")+"-"+id.slice(0,8)),description,settings:{branding:{logo:details.logo}},ownerId:req.user!.id});
        await m.insert(UserOrganization,{organizationId:id,userId:req.user!.id,role:OrgMemberRole.OWNER});
        await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
            VALUES($1,$2,$2,'enrollment','Organization created',now(),'applied','{}')`,[id,req.user!.id]);
        await m.query("INSERT INTO organization_profiles(org_id,code,policy,details) VALUES($1,$2,$3,$4)",[id,randomBytes(6).toString("hex").toUpperCase(),policy,details]);
        for (const {creatorHead, ...department} of departments) {
            await saveDepartment(m, id, {...department, managerId:creatorHead ? req.user!.id : null});
        }
        await m.insert(TeamRole,defaults.map(name=>({organizationId:id,name,isSystem:true})));
        await m.save(ActivityLog,{actor:{id:req.user!.id},team:{id},action:ActivityAction.ORGANIZATION_CREATED,details:`Created ${name}`});
        return organization;
    });
    res.status(201).json(org);
});

router.post("/join-requests",validateBody(z.object({code:z.string().trim().regex(/^[a-fA-F0-9]{12}$/)})),async(req,res)=>{
    const rows=await db.query(`SELECT p.org_id FROM organization_profiles p JOIN organizations o ON o.id=p.org_id
        WHERE p.code=$1 AND p.policy='approval' AND o."isActive"`,[req.body.code.trim().toUpperCase()]);
    if (!rows.length) throw new ApiError("Code is invalid or requests are closed.",404);
    await db.query(`INSERT INTO organization_join_requests(org_id,user_id) SELECT $1,$2 WHERE NOT EXISTS
        (SELECT 1 FROM user_organizations WHERE "organizationId"=$1 AND "userId"=$2) ON CONFLICT DO NOTHING`,[rows[0].org_id,req.user!.id]);
    res.status(202).json({message:"Request received."});
});

const setupPermissions = [
    PermissionKey.ORG_SETTINGS,PermissionKey.DEPARTMENT_MANAGE,PermissionKey.EMPLOYEE_ASSIGN,
    PermissionKey.ROLE_ASSIGN,PermissionKey.MEMBER_MANAGE,PermissionKey.EMPLOYEE_TRANSFER,
    PermissionKey.EMPLOYEE_PROMOTE,PermissionKey.EMPLOYMENT_HISTORY,PermissionKey.ORG_WORKLOAD,PermissionKey.ORG_REPORT_EXPORT,
];
const employeePermissions = [
    PermissionKey.MEMBER_MANAGE,PermissionKey.EMPLOYEE_ASSIGN,PermissionKey.EMPLOYEE_TRANSFER,
    PermissionKey.EMPLOYEE_PROMOTE,PermissionKey.EMPLOYMENT_HISTORY,
];
function requireSetup(...permissions:PermissionKey[]): import("express").RequestHandler {
    return (_req,res,next)=>{
        if(!permissions.some(permission=>res.locals.can(permission))) throw new ApiError("Organization permission required",403);
        next();
    };
}
// Keep every setup operation under the same organization-scoped authority check.
router.use("/:orgId/setup",async(req,res,next)=>{
    if (!z.uuid().safeParse(req.params.orgId).success) throw new ApiError("Invalid organization.",400);
    const organizationId = String(req.params.orgId);
    const selected=req.get("X-Organization-Id");
    if(selected && selected!==organizationId) throw new ApiError("Organization not found",404);
    const membership=await db.getRepository(UserOrganization).findOneBy({organizationId,userId:req.user!.id,employmentStatus:"active"});
    if (!await db.manager.existsBy(Organization,{id:organizationId,isActive:true})) throw new ApiError("Organization not found",404);
    if (!membership) throw new ApiError("Active organization membership required",403);
    const grants=await organizationGrants(db.manager,organizationId,req.user!.id);
    res.locals.can=(key:PermissionKey)=>orgCan(membership.role,grants,key);
    if(!setupPermissions.some(key=>res.locals.can(key))) throw new ApiError("Organization permission required",403);
    res.locals.owner=membership.role===OrgMemberRole.OWNER;
    res.set("Cache-Control","private, no-store");
    next();
});
router.get("/:orgId/setup",async(req,res)=>{
    const id=req.params.orgId;
    const [profile,departments,teams,roles,members,requests,projects]=await Promise.all([
        db.query(`SELECT o.name,o.slug,o.description,p.code,p.policy,coalesce(p.details,'{}'::jsonb) AS details FROM organizations o LEFT JOIN organization_profiles p ON p.org_id=o.id WHERE o.id=$1`,[id]),
        db.getRepository(Department).findBy({organizationId:id}),
        db.query("SELECT * FROM organization_workgroups WHERE org_id=$1 ORDER BY name",[id]),
        db.query('SELECT r.id,r.name,coalesce(p.permissions,ARRAY[]::text[]) AS permissions FROM team_roles r LEFT JOIN organization_role_permissions p ON p.role_id=r.id WHERE r."organizationId"=$1 ORDER BY r.name',[id]),
        db.query('SELECT u.id,u.name FROM users u JOIN user_organizations m ON m."userId"=u.id WHERE m."organizationId"=$1 AND m."employmentStatus"=\'active\' AND u."isActive" ORDER BY u.name',[id]),
        db.query("SELECT u.id,u.name FROM users u JOIN organization_join_requests r ON r.user_id=u.id WHERE r.org_id=$1 ORDER BY r.requested_at",[id]),
        db.query('SELECT id,name FROM projects WHERE "teamId"=$1 ORDER BY name',[id])
    ]);
    const abilities=setupPermissions.filter(key=>res.locals.can(key));
    res.json({profile:{...profile[0],code:res.locals.can(PermissionKey.MEMBER_MANAGE)?profile[0].code:undefined},
        departments,teams:res.locals.can(PermissionKey.EMPLOYEE_ASSIGN)||res.locals.can(PermissionKey.EMPLOYEE_TRANSFER)
            ||res.locals.can(PermissionKey.EMPLOYMENT_HISTORY)||res.locals.can(PermissionKey.ORG_WORKLOAD)?teams:[],
        roles:res.locals.can(PermissionKey.ROLE_ASSIGN)||res.locals.can(PermissionKey.MEMBER_MANAGE)?roles:[],
        members,requests:res.locals.can(PermissionKey.MEMBER_MANAGE)?requests:[],projects:res.locals.can(PermissionKey.ORG_WORKLOAD)?projects:[],abilities});
});
router.put("/:orgId/setup/profile",requireSetup(PermissionKey.ORG_SETTINGS),validateBody(profile),async(req,res)=>{
    const {name,slug,description,policy,...details}=profile.parse(req.body);
    const id=req.params.orgId;
    await db.transaction(async m=>{
        const current = await lockOrganization(m,String(id));
        await m.update(Organization,id,{name,slug,description,settings:{
            ...current.settings,branding:{...current.settings?.branding,logo:details.logo},
        }});
        await m.update(Team,id,{name});
        await m.query(`INSERT INTO organization_profiles(org_id,code,details,policy) VALUES($1,$4,$2,$3)
            ON CONFLICT(org_id) DO UPDATE SET details=organization_profiles.details || EXCLUDED.details,policy=EXCLUDED.policy`,
            [id,details,policy,randomBytes(6).toString("hex").toUpperCase()]);
    });
    res.json({message:"Saved"});
});
router.post("/:orgId/setup/departments",requireSetup(PermissionKey.DEPARTMENT_MANAGE),validateBody(departmentInput),async(req,res)=>{
    const department = await db.transaction(m => saveDepartment(m, String(req.params.orgId), req.body));
    res.json(department);
});
router.get("/:orgId/setup/departments/:id",requireSetup(PermissionKey.DEPARTMENT_MANAGE),async(req,res)=>{
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new ApiError("Invalid department",400);
    res.json(await departmentResponsibilities(db.manager, String(req.params.orgId), id.data));
});
router.post("/:orgId/setup/departments/:id/archive",requireSetup(PermissionKey.DEPARTMENT_MANAGE),validateBody(z.object({replacementId:z.uuid().nullable()})),async(req,res)=>{
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new ApiError("Invalid department",400);
    const org = String(req.params.orgId);
    const replacementId: string | null = req.body.replacementId;
    await db.transaction(async m => {
        await lockOrganization(m, org);
        const preview = await departmentResponsibilities(m, org, id.data);
        if (!preview.department.isActive) return;
        if (replacementId === id.data || (replacementId && !await m.existsBy(Department,{id:replacementId,organizationId:org,isActive:true}))) {
            throw new ApiError("Choose a different active department",400);
        }
        if (preview.children.length) throw new ApiError("Move active child departments before archiving",409);
        const openTasks=preview.tasks.filter((task:{status:string})=>task.status!=="Done");
        if (!replacementId && (preview.members.length || preview.teams.length || openTasks.length)) {
            throw new ApiError("Choose a replacement department for members, teams, and open tasks",409);
        }
        if (replacementId) {
            for(const task of openTasks) {
                const updated=await m.update(Task,{id:task.id,departmentId:id.data},{departmentId:replacementId});
                if(updated.affected) await m.save(TaskActivity,{taskId:task.id,userId:req.user!.id,type:TaskActivityType.UPDATED,
                    description:"Department archived",details:{fieldName:"departmentId",oldValue:id.data,newValue:replacementId}});
            }
            await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,previous,changes)
                SELECT $1,"userId",$4,'transfer','Department archived',now(),'applied',
                jsonb_build_object('primaryDepartmentId',$2::uuid),jsonb_build_object('primaryDepartmentId',$3::uuid)
                FROM user_organizations WHERE "organizationId"=$1 AND "primaryDepartmentId"=$2 AND "employmentStatus"='active'`,
                [org,id.data,replacementId,req.user!.id]);
            await m.update(UserOrganization,{organizationId:org,primaryDepartmentId:id.data,employmentStatus:"active"},{primaryDepartmentId:replacementId});
            await m.query(`UPDATE organization_workgroups SET department_ids=ARRAY(
                SELECT DISTINCT unnest(array_replace(department_ids,$2::uuid,$3::uuid))
            ) WHERE org_id=$1 AND archived_at IS NULL AND $2=ANY(department_ids)`,[org,id.data,replacementId]);
        }
        await m.update(Department,{id:id.data,organizationId:org},{isActive:false});
    });
    res.json({message:"Archived"});
});
router.post("/:orgId/setup/teams",requireSetup(PermissionKey.EMPLOYEE_ASSIGN),validateBody(workgroup),async(req,res)=>{
    const team=workgroup.parse(req.body), org=String(req.params.orgId);
    const people=[...new Set([...team.memberIds,...(team.leaderId?[team.leaderId]:[])])];
    await db.transaction(async m=>{
        await lockOrganization(m,org);
        const [valid]=await m.query(`SELECT NOT EXISTS(SELECT unnest($2::uuid[]) EXCEPT SELECT id FROM departments WHERE "organizationId"=$1 AND "isActive")
            AND NOT EXISTS(SELECT unnest($3::uuid[]) EXCEPT SELECT membership."userId" FROM user_organizations membership
                JOIN users u ON u.id=membership."userId" WHERE membership."organizationId"=$1 AND membership."employmentStatus"='active' AND u."isActive") AS ok`,[org,team.departmentIds,people]);
        if(!valid.ok) throw new ApiError("Choose active departments and members from this organization.",400);
        const params=[org,team.name,team.departmentIds,team.leaderId,people];
        const [previous]=team.id ? await m.query("SELECT member_ids,leader_id FROM organization_workgroups WHERE org_id=$1 AND id=$2 AND archived_at IS NULL",[org,team.id]) : [];
        if(team.id&&!previous) throw new ApiError("Team not found",404);
        let teamId=team.id;
        if(teamId) {
            await m.query("UPDATE organization_workgroups SET name=$2,department_ids=$3,leader_id=$4,member_ids=$5 WHERE org_id=$1 AND id=$6",[...params,teamId]);
        } else {
            const [row]=await m.query("INSERT INTO organization_workgroups(org_id,name,department_ids,leader_id,member_ids) VALUES($1,$2,$3,$4,$5) RETURNING id",params);
            teamId=row.id;
        }
        await recordTeamChange(m,org,teamId!,req.user!.id,{members:previous?.member_ids??[],leader:previous?.leader_id??null},{members:people,leader:team.leaderId});
    });
    res.json({message:"Saved"});
});
router.post("/:orgId/setup/teams/:id/archive",requireSetup(PermissionKey.EMPLOYEE_ASSIGN),async(req,res)=>{
    const org=String(req.params.orgId), id=z.uuid().safeParse(req.params.id);
    if(!id.success) throw new ApiError("Invalid team",400);
    await db.transaction(async m=>{
        await lockOrganization(m,org);
        const [team]=await m.query("SELECT member_ids,leader_id,archived_at FROM organization_workgroups WHERE org_id=$1 AND id=$2",[org,id.data]);
        if(!team) throw new ApiError("Team not found",404);
        if(team.archived_at) return;
        await m.query("UPDATE organization_workgroups SET archived_at=now() WHERE org_id=$1 AND id=$2",[org,id.data]);
        await recordTeamChange(m,org,id.data,req.user!.id,{members:team.member_ids,leader:team.leader_id},{members:[],leader:null});
    });
    res.json({message:"Archived"});
});
router.post("/:orgId/setup/roles",requireSetup(PermissionKey.ROLE_ASSIGN),validateBody(roleInput),async(req,res)=>{
    const input=roleInput.parse(req.body), organizationId=String(req.params.orgId);
    if (!res.locals.owner && input.permissions.some(p=>CREATOR_CONTROLLED_PERMISSIONS.has(p))) throw new ApiError("Only the owner can grant these permissions.",403);
    await db.transaction(async m=>{
        let role=input.id ? await m.findOneBy(TeamRole,{id:input.id,organizationId}) : m.create(TeamRole,{organizationId});
        if(!role) throw new ApiError("Role not found",404);
        role.name=input.name; role=await m.save(role);
        await m.query("INSERT INTO organization_role_permissions VALUES($1,$2) ON CONFLICT(role_id) DO UPDATE SET permissions=excluded.permissions",[role.id,input.permissions]);
    });
    res.json({message:"Saved"});
});
router.post("/:orgId/setup/requests/:userId",requireSetup(PermissionKey.MEMBER_MANAGE),validateBody(z.object({approve:z.boolean()})),async(req,res)=>{
    const orgId=String(req.params.orgId), userId=String(req.params.userId);
    if(!z.uuid().safeParse(userId).success) throw new ApiError("Invalid applicant",400);
    await db.transaction(async m=>{
        const [,count]=await m.query("DELETE FROM organization_join_requests WHERE org_id=$1 AND user_id=$2",[orgId,userId]);
        if(!count) throw new ApiError("Request no longer pending",404);
        if(req.body.approve && !await m.existsBy(UserOrganization,{userId,organizationId:orgId})) {
            await m.insert(UserOrganization,{userId,organizationId:orgId,role:OrgMemberRole.MEMBER});
            await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
                VALUES($1,$2,$3,'enrollment','Joining request approved',now(),'applied','{}')`,[orgId,userId,req.user!.id]);
        }
    });
    res.json({message:"Request reviewed"});
});
router.post("/:orgId/setup/invitations",requireSetup(PermissionKey.MEMBER_MANAGE),validateBody(inviteInput),async(req,res)=>{
    const {email,roleId}=inviteInput.parse(req.body), organizationId=String(req.params.orgId);
    const [role]=roleId ? await db.query('SELECT r.id,p.permissions FROM team_roles r LEFT JOIN organization_role_permissions p ON p.role_id=r.id WHERE r.id=$1 AND r."organizationId"=$2',[roleId,organizationId]) : [];
    if(roleId && !role) throw new ApiError("Unknown role",400);
    if (!res.locals.owner && role?.permissions?.some((p:PermissionKey)=>CREATOR_CONTROLLED_PERMISSIONS.has(p))) throw new ApiError("Only the owner can grant these permissions.",403);
    const token=randomBytes(32).toString("hex"), expiresAt=new Date(Date.now()+7*86400000);
    await db.getRepository(Invitation).save({email:email?.toLowerCase() || "link@invite.local",organizationId,organization:{id:organizationId},token,expiresAt,invitedById:req.user!.id,metadata:{isLinkInvite:!email,teamRoleId:roleId,permissions:role?.permissions ?? [],legacyRole:"MEMBER"}});
    const url=new URL("/join",process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000");
    url.searchParams.set("token",token);
    let emailSent=false;
    if(email){try{await sendInvitationEmail(email,url.href,"Member",expiresAt);emailSent=true;}catch{ /* The same invitation remains available to copy. */ }}
    res.status(201).json({inviteUrl:url.href,emailSent});
});
const directoryQuery = z.object({ page:z.coerce.number().int().min(1).max(10000).default(1), q:z.string().trim().max(100).default(""),department:z.uuid().optional(),export:z.enum(["csv"]).optional() });
router.get("/:orgId/setup/employees",requireSetup(...employeePermissions),async(req,res)=>{
    const filter=directoryQuery.safeParse(req.query);
    if(!filter.success) throw new ApiError("Invalid directory filter",400);
    const {page,q,department,export:format}=filter.data;
    if(format && (!res.locals.can(PermissionKey.ORG_REPORT_EXPORT)||!res.locals.can(PermissionKey.EMPLOYMENT_HISTORY))) {
        throw new ApiError("Employment history and report export permissions required",403);
    }
    const rows=await db.query(`SELECT u.id,u.name,u.email,m."joinedAt",m.designation,CASE WHEN $4 THEN m.grade END AS grade,
        CASE WHEN $4 THEN m."employeeIdentifier" END AS "employeeIdentifier",m."reportingManagerId",
        m."primaryDepartmentId",m."employmentStatus",m.role,d.name AS department
        FROM user_organizations m JOIN users u ON u.id=m."userId" LEFT JOIN departments d ON d.id=m."primaryDepartmentId"
        WHERE m."organizationId"=$1 AND ($2='' OR strpos(lower(u.name),lower($2))>0 OR strpos(lower(u.email),lower($2))>0)
        AND ($5::uuid IS NULL OR m."primaryDepartmentId"=$5)
        ORDER BY u.name,u.id LIMIT 26 OFFSET $3`,[req.params.orgId,q,(page-1)*25,
        res.locals.can(PermissionKey.EMPLOYMENT_HISTORY)||res.locals.can(PermissionKey.EMPLOYEE_PROMOTE),department??null]);
    if(format) {
        const columns=["name","department","designation","employmentStatus","joinedAt"];
        const csv=[columns.join(","),...rows.slice(0,25).map((row:Record<string,unknown>)=>columns.map(key=>csvCell(row[key])).join(","))].join("\r\n");
        return res.json({csv});
    }
    res.json({rows:rows.slice(0,25),hasMore:rows.length>25});
});
router.post("/:orgId/setup/employees",requireSetup(PermissionKey.MEMBER_MANAGE),validateBody(z.object({email:z.email()})),async(req,res)=>{
    const org=String(req.params.orgId);
    await db.transaction(async m=>{
        await lockOrganization(m,org);
        const user=await m.createQueryBuilder(User,"u").where('lower(u.email)=lower(:email) AND u."isActive"',{email:req.body.email}).getOne();
        if(!user) throw new ApiError("No eligible account found for this email",404);
        if(await m.existsBy(UserOrganization,{organizationId:org,userId:user.id})) throw new ApiError("Account already enrolled",409);
        await m.insert(UserOrganization,{organizationId:org,userId:user.id,role:OrgMemberRole.MEMBER});
        await m.query(`INSERT INTO employment_changes(org_id,user_id,actor_id,kind,reason,effective_at,status,changes)
            VALUES($1,$2,$3,'enrollment','Existing account enrolled',now(),'applied','{}')`,[org,user.id,req.user!.id]);
    });
    res.status(201).json({message:"Member enrolled"});
});
router.get("/:orgId/setup/employees/:userId/assignments",requireSetup(PermissionKey.EMPLOYEE_TRANSFER),async(req,res)=>{
    const org=String(req.params.orgId), id=String(req.params.userId);
    if(!z.uuid().safeParse(id).success) throw new ApiError("Invalid employee",400);
    await activeEmployee(db.manager,org,id);
    res.json(await assignmentPreview(db.manager,org,id));
});
router.post("/:orgId/setup/employees/:userId/changes",validateBody(employmentInput),async(req,res)=>{
    const id=String(req.params.userId);
    if(!z.uuid().safeParse(id).success) throw new ApiError("Invalid employee",400);
    res.status(201).json(await scheduleEmployment(String(req.params.orgId),id,req.user!.id,req.body));
});
router.post("/:orgId/setup/employees/:userId/status",requireSetup(PermissionKey.MEMBER_MANAGE),validateBody(z.object({
    status:z.enum(["active","inactive"]),reason:z.string().trim().min(1).max(500),
})),async(req,res)=>{
    const id=String(req.params.userId);
    if(!z.uuid().safeParse(id).success) throw new ApiError("Invalid employee",400);
    await setEmploymentStatus(String(req.params.orgId),id,req.user!.id,req.body.status,req.body.reason);
    res.json({message:"Employment status updated"});
});
router.post("/:orgId/setup/changes/:id/cancel",async(req,res)=>{
    const id=String(req.params.id);
    if(!z.uuid().safeParse(id).success) throw new ApiError("Invalid change",400);
    const [change]=await db.query("SELECT kind FROM employment_changes WHERE org_id=$1 AND id=$2",[req.params.orgId,id]);
    if(!change || !res.locals.can(employmentPermission(change.kind))) throw new ApiError("Organization permission required",403);
    const [,count]=await db.query("UPDATE employment_changes SET status='cancelled',resolved_at=now(),resolved_by=$3 WHERE org_id=$1 AND id=$2 AND status='scheduled' AND effective_at>now()",[req.params.orgId,id,req.user!.id]);
    if(!count) throw new ApiError("Future change not found",404);
    res.json({message:"Cancelled"});
});
router.get("/:orgId/setup/history",requireSetup(PermissionKey.EMPLOYMENT_HISTORY),async(req,res)=>{
    const filter=z.object({userId:z.uuid().optional(),from:z.iso.date().optional(),to:z.iso.date().optional(),
        kind:z.enum(["enrollment","transfer","promotion","team","project","deactivation","reactivation","profile"]).optional(),teamId:z.uuid().optional(),page:z.coerce.number().int().min(1).max(10000).default(1),export:z.enum(["csv"]).optional()}).safeParse(req.query);
    if(!filter.success) throw new ApiError("Invalid history filter",400);
    if(filter.data.export && !res.locals.can(PermissionKey.ORG_REPORT_EXPORT)) throw new ApiError("Organization report export permission required",403);
    const {userId,teamId,kind,from,to,page}=filter.data;
    const rows=await db.query(`SELECT e.*,u.name AS employee,a.name AS actor FROM employment_changes e
        LEFT JOIN users u ON u.id=e.user_id LEFT JOIN users a ON a.id=e.actor_id
        WHERE org_id=$1 AND ($2::uuid IS NULL OR user_id=$2) AND ($3::date IS NULL OR effective_at >= $3)
        AND ($4::date IS NULL OR effective_at < $4::date + 1)
        AND ($6::text IS NULL OR e.changes->>'teamId'=$6) AND ($7::text IS NULL OR e.kind=$7)
        ORDER BY effective_at DESC,e.id DESC LIMIT 26 OFFSET $5`,[req.params.orgId,userId??null,from??null,to??null,(page-1)*25,teamId??null,kind??null]);
    if(filter.data.export) {
        const columns=["employee","actor","kind","effective_at","recorded_at","status","reason","previous","changes"];
        const csv=[columns.join(","),...rows.slice(0,25).map((row:Record<string,unknown>)=>columns.map(key=>
            csvCell(key==="previous"||key==="changes"?JSON.stringify(row[key]):row[key])).join(","))].join("\r\n");
        res.json({csv});
        return;
    }
    res.json({rows:rows.slice(0,25),hasMore:rows.length>25});
});
router.get("/:orgId/setup/invitations",requireSetup(PermissionKey.MEMBER_MANAGE),async(req,res)=>{
    const rows=await db.query(`SELECT id,email,"expiresAt" FROM invitations WHERE organizationid=$1
        AND status='pending' AND "expiresAt">now() AND NOT coalesce((metadata->>'isLinkInvite')::boolean,false)
        ORDER BY "createdAt" DESC LIMIT 100`,[req.params.orgId]);
    res.json(rows);
});
router.get("/:orgId/setup/workload",requireSetup(PermissionKey.ORG_WORKLOAD),async(req,res)=>{
    const input=organizationWorkloadQuery.and(z.object({export:z.enum(["csv"]).optional(),page:z.coerce.number().int().min(1).max(10000).default(1)})).safeParse(req.query);
    if(!input.success) throw new ApiError("Choose valid filters and a date range of at most one year",400);
    if(input.data.export && !res.locals.can(PermissionKey.ORG_REPORT_EXPORT)) throw new ApiError("Organization report export permission required",403);
    const report = await organizationWorkload(String(req.params.orgId),input.data);
    if(input.data.export) {
        const csv = ["Employee,Department,Available hours,Allocated hours,Utilization %",
            ...report.rows.map((row:{name:string;department:string|null;available:number;allocated:number;utilization:number|null})=>
                [row.name,row.department,row.available,row.allocated,row.utilization].map(csvCell).join(","))].join("\r\n");
        return res.json({csv});
    }
    const offset=(input.data.page-1)*25;
    res.json({...report,rows:report.rows.slice(offset,offset+25),hasMore:report.rows.length>offset+25,
        totals:{available:report.rows.reduce((sum:number,row:{available:number})=>sum+row.available,0),
            allocated:report.rows.reduce((sum:number,row:{allocated:number})=>sum+row.allocated,0)}});
});
const setupError: ErrorRequestHandler = (error, _req, res, next) => {
    if(error.code === "23505") { res.status(409).json({message:"This slug or name is already in use."}); return; }
    next(error);
};
router.use(setupError);
export default router;
