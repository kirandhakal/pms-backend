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
    policy: z.enum(["approval","invitation"]).default("approval")
});
const defaults = ["Organization Owner","Organization Admin","Project Manager","Department Head","Team Lead","Team Member","Reviewer","Viewer"];
const workgroup = z.object({id:z.uuid().optional(),name,departmentIds:z.array(z.uuid()).max(100),memberIds:z.array(z.uuid()).max(500),leaderId:z.uuid().nullable()});
const roleInput = z.object({id:z.uuid().optional(),name,permissions:z.array(z.enum(PermissionKey)).max(50)});
const inviteInput = z.object({email:z.email().optional(), roleId:z.uuid().optional()});

router.post("/", validateBody(profile), async (req,res) => {
    const {name,slug,description,policy,...details}=profile.parse(req.body);
    const id=randomUUID();
    const org=await db.transaction(async m=>{
        await m.insert(Team,{id,name,createdById:req.user!.id});
        const organization=await m.save(Organization,{id,name,slug:slug ?? ((name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "org")+"-"+id.slice(0,8)),description,ownerId:req.user!.id});
        await m.insert(UserOrganization,{organizationId:id,userId:req.user!.id,role:OrgMemberRole.OWNER});
        await m.query("INSERT INTO organization_profiles(org_id,code,policy,details) VALUES($1,$2,$3,$4)",[id,randomBytes(6).toString("hex").toUpperCase(),policy,details]);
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

// Keep every setup operation under the same organization-scoped authority check.
router.use("/:orgId/setup",async(req,res,next)=>{
    if (!z.uuid().safeParse(req.params.orgId).success) throw new ApiError("Invalid organization.",400);
    const membership=await db.getRepository(UserOrganization).findOneBy({organizationId:String(req.params.orgId),userId:req.user!.id});
    if (!membership || ![OrgMemberRole.OWNER,OrgMemberRole.ADMIN].includes(membership.role)) throw new ApiError("Organization administrator required.",403);
    res.locals.owner=membership.role===OrgMemberRole.OWNER;
    next();
});
router.get("/:orgId/setup",async(req,res)=>{
    const id=req.params.orgId;
    const [profile,departments,teams,roles,members,requests]=await Promise.all([
        db.query("SELECT o.name,o.slug,o.description,p.* FROM organizations o JOIN organization_profiles p ON p.org_id=o.id WHERE o.id=$1",[id]),
        db.getRepository(Department).findBy({organizationId:id}),
        db.query("SELECT * FROM organization_workgroups WHERE org_id=$1 ORDER BY name",[id]),
        db.query('SELECT r.id,r.name,coalesce(p.permissions,ARRAY[]::text[]) AS permissions FROM team_roles r LEFT JOIN organization_role_permissions p ON p.role_id=r.id WHERE r."organizationId"=$1 ORDER BY r.name',[id]),
        db.query('SELECT u.id,u.name FROM users u JOIN user_organizations m ON m."userId"=u.id WHERE m."organizationId"=$1 ORDER BY u.name',[id]),
        db.query("SELECT u.id,u.name FROM users u JOIN organization_join_requests r ON r.user_id=u.id WHERE r.org_id=$1 ORDER BY r.requested_at",[id])
    ]);
    res.json({profile:profile[0],departments,teams,roles,members,requests});
});
router.put("/:orgId/setup/profile",validateBody(profile),async(req,res)=>{
    const {name,slug,description,policy,...details}=profile.parse(req.body);
    const id=req.params.orgId;
    await db.transaction(async m=>{
        await m.update(Organization,id,{name,slug,description});
        await m.update(Team,id,{name});
        await m.query("UPDATE organization_profiles SET details=$2,policy=$3 WHERE org_id=$1",[id,details,policy]);
    });
    res.json({message:"Saved"});
});
router.post("/:orgId/setup/departments",validateBody(z.object({name,id:z.uuid().optional()})),async(req,res)=>{
    const repo=db.getRepository(Department);
    if(req.body.id){
        const result=await repo.update({id:req.body.id,organizationId:String(req.params.orgId)},{name:req.body.name.trim()});
        if(!result.affected) throw new ApiError("Department not found",404);
    } else await repo.insert({organizationId:String(req.params.orgId),name:req.body.name.trim()});
    res.json({message:"Saved"});
});
router.post("/:orgId/setup/teams",validateBody(workgroup),async(req,res)=>{
    const team=workgroup.parse(req.body), org=req.params.orgId;
    const people=[...new Set([...team.memberIds,...(team.leaderId?[team.leaderId]:[])])];
    const [valid]=await db.query(`SELECT NOT EXISTS(SELECT unnest($2::uuid[]) EXCEPT SELECT id FROM departments WHERE "organizationId"=$1)
        AND NOT EXISTS(SELECT unnest($3::uuid[]) EXCEPT SELECT "userId" FROM user_organizations WHERE "organizationId"=$1) AS ok`,[org,team.departmentIds,people]);
    if(!valid.ok) throw new ApiError("Choose departments and members from this organization.",400);
    const params=[org,team.name,team.departmentIds,team.leaderId,people];
    if(team.id){
        const [,count]=await db.query("UPDATE organization_workgroups SET name=$2,department_ids=$3,leader_id=$4,member_ids=$5 WHERE org_id=$1 AND id=$6",[...params,team.id]);
        if(!count) throw new ApiError("Team not found",404);
    }else await db.query("INSERT INTO organization_workgroups(org_id,name,department_ids,leader_id,member_ids) VALUES($1,$2,$3,$4,$5)",params);
    res.json({message:"Saved"});
});
router.post("/:orgId/setup/roles",validateBody(roleInput),async(req,res)=>{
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
router.post("/:orgId/setup/requests/:userId",validateBody(z.object({approve:z.boolean()})),async(req,res)=>{
    const orgId=String(req.params.orgId), userId=String(req.params.userId);
    if(!z.uuid().safeParse(userId).success) throw new ApiError("Invalid applicant",400);
    await db.transaction(async m=>{
        const [,count]=await m.query("DELETE FROM organization_join_requests WHERE org_id=$1 AND user_id=$2",[orgId,userId]);
        if(!count) throw new ApiError("Request no longer pending",404);
        if(req.body.approve) await m.createQueryBuilder().insert().into(UserOrganization).values({userId,organizationId:orgId,role:OrgMemberRole.MEMBER}).orIgnore().execute();
    });
    res.json({message:"Request reviewed"});
});
router.post("/:orgId/setup/invitations",validateBody(inviteInput),async(req,res)=>{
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
const setupError: ErrorRequestHandler = (error, _req, res, next) => {
    if(error.code === "23505") { res.status(409).json({message:"This slug or name is already in use."}); return; }
    next(error);
};
router.use(setupError);
export default router;
