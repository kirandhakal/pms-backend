// TEST_DATABASE_URL must point to a disposable PostgreSQL database.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {AppDataSource: db} = require('../dist/config/data-source');
const router = require('../dist/routes/organization.routes').default;
const {errorHandler} = require('../dist/middlewares/errorHandler');

test('onboarding, tenant isolation, invitations and approval', {skip:!process.env.TEST_DATABASE_URL}, async()=>{
  db.setOptions({url:process.env.TEST_DATABASE_URL,synchronize:false});
  await db.initialize();
  let server;
  try {
    await db.runMigrations();
    const suffix=require('node:crypto').randomUUID();
    const slug='studio-'+suffix;
    const accounts=await db.query("INSERT INTO users(name,email,password) VALUES ('Owner',$1,'fixture'),('Member',$2,'fixture') RETURNING id",['owner-'+suffix+'@fixture.test','member-'+suffix+'@fixture.test']);
    const [owner,member]=accounts.map(u=>u.id);
    const app=express();app.use(express.json());
    const {generateToken}=require('../dist/utils/auth');
    const tokens=new Map();
    for(const {id} of accounts){
      const token=generateToken({id});
      await db.query(`INSERT INTO sessions("userId",token,"expiresAt") VALUES($1,$2,now()+interval '1 hour')`,[id,token]);
      tokens.set(id,token);
    }
    app.use('/projects',require('../dist/routes/project.routes').default);
    app.use(router,errorHandler);
    server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    async function request(user,method,path,body,status=200,workspace){
      const res=await fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{Authorization:'Bearer '+tokens.get(user),'Content-Type':'application/json',...(workspace && {'X-Organization-Id':workspace})},body:body && JSON.stringify(body)});
      const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));return data;
    }
    const org=await request(owner,'POST','/',{name:'Studio',slug,departments:[{name:'Operations',description:'Initial department',creatorHead:true}]},201);
    await request(owner,'POST','/',{name:'Another',slug},409);
    const path='/'+org.id+'/setup';
    await request(member,'GET',path,undefined,403);
    const setup=await request(owner,'GET',path);
    assert.equal(setup.roles.length,8);assert.match(setup.profile.code,/^[A-F0-9]{12}$/);
    assert.equal(setup.departments[0].managerId,owner);
    await request(owner,'POST',path+'/departments',{name:'operations'},409);
    await request(owner,'POST',path+'/departments',{name:'Design',parentId:setup.departments[0].id});
    const design=(await request(owner,'GET',path)).departments.find(d=>d.name==='Design');
    await request(owner,'POST',path+'/departments',{id:setup.departments[0].id,name:'Operations',parentId:design.id},400);
    const {departments}=await request(owner,'GET',path);
    const team={name:'Experience',leaderId:owner,memberIds:[owner],departmentIds:[departments[0].id]};
    await request(owner,'POST',path+'/teams',{...team,memberIds:[member]},400);
    await request(owner,'POST',path+'/teams',team);
    await request(owner,'POST',path+'/roles',{name:'Researcher',permissions:['TASK_CREATE']});
    const invitation=await request(owner,'POST',path+'/invitations',{},201);
    assert.ok(new URL(invitation.inviteUrl).searchParams.get('token'));
    const [invitee]=await db.query("INSERT INTO users(name,email,password) VALUES ('Invitee',$1,'fixture') RETURNING id",['invitee-'+suffix+'@fixture.test']);
    const researcher=(await request(owner,'GET',path)).roles.find(role=>role.name==='Researcher');
    const customInvitation=await request(owner,'POST',path+'/invitations',{roleId:researcher.id},201);
    const token=new URL(customInvitation.inviteUrl).searchParams.get('token');
    const inviteeToken=generateToken({id:invitee.id});
    await db.query(`INSERT INTO sessions("userId",token,"expiresAt") VALUES($1,$2,now()+interval '1 hour')`,[invitee.id,inviteeToken]);
    tokens.set(invitee.id,inviteeToken);
    const accepted=await request(invitee.id,'POST','/join',{token});
    assert.deepEqual(accepted.permissions,['TASK_CREATE']);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM team_memberships WHERE "userId"=$1',[invitee.id]))[0].n,1);
    await request(member,'POST','/join-requests',{code:setup.profile.code},202);
    await request(owner,'POST',path+'/requests/'+member,{approve:true});
    assert.equal((await request(owner,'GET',path)).members.length,3);
    await request(member,'GET',path,undefined,403);
    const employeePath=path+'/employees/'+member;
    const preview=await request(owner,'GET',employeePath+'/assignments');
    assert.deepEqual(preview.teams,[]);assert.deepEqual(preview.projects,[]);assert.deepEqual(preview.tasks,[]);
    await request(owner,'POST',employeePath+'/changes',{
      kind:'transfer',changes:{primaryDepartmentId:setup.departments[0].id},reason:'Initial placement',keepAssignments:true,assignmentVersion:preview.version,
    },201);
    const scheduled=await request(owner,'POST',employeePath+'/changes',{
      kind:'transfer',changes:{primaryDepartmentId:design.id},reason:'New assignment',keepAssignments:true,assignmentVersion:preview.version,
      effectiveAt:new Date(Date.now()+60000).toISOString(),
    },201);
    assert.equal(scheduled.status,'scheduled');
    await db.query("UPDATE employment_changes SET effective_at=now()-interval '1 second' WHERE id=$1",[scheduled.id]);
    const {applyScheduledEmployment}=require('../dist/services/EmploymentService');
    await Promise.all([applyScheduledEmployment(),applyScheduledEmployment()]);
    await request(owner,'POST',employeePath+'/changes',{
      kind:'promotion',changes:{designation:'Lead Designer',grade:'L2'},reason:'Promotion',
    },201);
    const employee=(await request(owner,'GET',path+'/employees')).rows.find(row=>row.id===member);
    assert.equal(employee.primaryDepartmentId,design.id);
    assert.equal(employee.designation,'Lead Designer');
    assert.equal(employee.role,'MEMBER');
    await request(member,'POST',employeePath+'/changes',{kind:'promotion',changes:{role:'ADMIN'},reason:'Role change'},403);
    await request(owner,'DELETE','/'+org.id+'/members/'+owner,undefined,400);
    await request(owner,'POST',path+'/teams',{name:'Research',leaderId:null,memberIds:[member],departmentIds:[design.id]});
    await request(owner,'POST',path+'/teams',{name:'Delivery',leaderId:null,memberIds:[member],departmentIds:[design.id]});
    const {teams}=await request(owner,'GET',employeePath+'/assignments');
    assert.equal(teams.length,2);
    const teamHistory=await request(owner,'GET',path+'/history?teamId='+teams[0].id);
    assert.equal(teamHistory.rows[0].changes.isMember,true);
    await request(owner,'POST',path+'/teams/'+teams[0].id+'/archive',{});
    const archivedTeamHistory=await request(owner,'GET',path+'/history?teamId='+teams[0].id);
    assert.equal(archivedTeamHistory.rows[0].changes.isMember,false);
    assert.equal((await request(owner,'GET',employeePath+'/assignments')).teams.length,1);
    const history=await request(owner,'GET',path+'/history?userId='+member);
    assert.equal(history.rows.find(row=>row.id===scheduled.id).previous.primaryDepartmentId,setup.departments[0].id);
    assert.equal(history.rows.find(row=>row.id===scheduled.id).status,'applied');
    await request(member,'GET',path+'/history?userId='+member,undefined,403);
    await request(member,'GET',path+'/history?export=csv',undefined,403);
    await db.query(`UPDATE employment_changes SET effective_at=CASE WHEN id=$2 THEN '2025-02-03'::timestamptz ELSE '2025-01-01'::timestamptz END
      WHERE org_id=$1 AND user_id=$3 AND (kind='enrollment' OR changes ? 'primaryDepartmentId')`,[org.id,scheduled.id,member]);
    await db.query(`UPDATE user_organizations SET "joinedAt"='2025-01-01' WHERE "organizationId"=$1 AND "userId"=$2`,[org.id,member]);
    const january=await request(owner,'GET',path+'/workload?structure=historical&department='+setup.departments[0].id+'&employee='+member+'&from=2025-01-01&to=2025-01-31');
    assert.equal(january.rows[0].available,184);
    const {rows}=await request(owner,'GET',path+'/workload?from=2026-12-12&to=2026-12-12');
    assert.equal(rows.length,3);
    assert.equal(rows.find(row=>row.id===member).utilization,null);
    const project=await request(owner,'POST','/projects',{name:'Shared project',memberIds:[member]},201,org.id);
    const task=await request(owner,'POST','/projects/'+project.id+'/tasks',{name:'Shared task',assigneeId:owner,
      startDate:'2027-01-04',dueDate:'2027-01-08',workload:{estimatedHours:20},
      effortShares:[{userId:owner,percentage:25},{userId:member,percentage:75}]},201,org.id);
    await request(owner,'PATCH','/projects/'+project.id+'/tasks/'+task.id,
      {effortShares:[{userId:owner,percentage:25},{userId:member,percentage:50}]},400,org.id);
    const unestimated=await request(owner,'POST','/projects/'+project.id+'/tasks',{name:'Unestimated task',assigneeId:member},201,org.id);
    const shared=await request(owner,'GET',path+'/workload?from=2027-01-04&to=2027-01-08&project='+project.id);
    assert.equal(shared.rows.find(row=>row.id===owner).allocated,5);
    assert.equal(shared.rows.find(row=>row.id===member).allocated,15);
    assert.equal(shared.rows.find(row=>row.id===member).available,40);
    assert.equal(shared.counts.unestimated,1);
    const handover=await request(owner,'GET',employeePath+'/assignments');
    await request(owner,'POST',employeePath+'/changes',{
      kind:'transfer',changes:{projectRemovals:[project.id]},reason:'Incomplete handover',keepAssignments:true,assignmentVersion:handover.version,
    },409);
    await request(owner,'POST',employeePath+'/changes',{
      kind:'transfer',changes:{projectRemovals:[project.id],taskReassignments:[{taskId:task.id,userId:owner},{taskId:unestimated.id,userId:owner}]},
      reason:'Project handover',keepAssignments:true,assignmentVersion:handover.version,
    },201);
    await request(member,'GET','/projects/'+project.id,undefined,403,org.id);
    assert.equal((await request(owner,'GET',employeePath+'/assignments')).tasks.length,0);
    const statusPath=path+'/employees/'+invitee.id+'/status';
    await request(owner,'POST',statusPath,{status:'inactive',reason:'End of assignment'});
    await request(invitee.id,'GET','/'+org.id+'/members',undefined,403,org.id);
    const statusHistory=await request(owner,'GET',path+'/history?userId='+invitee.id);
    assert.equal(statusHistory.rows[0].kind,'deactivation');
    await request(owner,'POST',statusPath,{status:'active',reason:'Returned'});
    await request(invitee.id,'GET','/'+org.id+'/members',undefined,200,org.id);
    await request(owner,'PUT','/'+org.id+'/members/'+member+'/permissions',{permissions:['EMPLOYMENT_HISTORY']});
    assert.ok((await request(member,'GET',path+'/history')).rows.length);
    await request(member,'GET',path+'/history?export=csv',undefined,403);
    await request(member,'POST',path+'/departments',{name:'Unauthorized department'},403);
    await request(owner,'PUT','/'+org.id+'/members/'+member+'/permissions',{permissions:[]});
    await request(member,'GET',path+'/history',undefined,403);
    const foreign=await request(owner,'POST','/',{name:'Second workspace',departments:[{name:'Foreign department'}]},201);
    const foreignSetup=await request(owner,'GET','/'+foreign.id+'/setup');
    const latest=await request(owner,'GET',employeePath+'/assignments');
    await request(owner,'POST',employeePath+'/changes',{
      kind:'transfer',changes:{primaryDepartmentId:foreignSetup.departments[0].id},
      reason:'Cross-organization reference',keepAssignments:true,assignmentVersion:latest.version,
    },400);
    await request(owner,'POST',path+'/departments/'+design.id+'/archive',{replacementId:null},409);
    await request(owner,'POST',path+'/departments/'+design.id+'/archive',{replacementId:setup.departments[0].id});
    const archived=await request(owner,'GET',path+'/departments/'+design.id);
    assert.equal(archived.department.isActive,false);
    assert.equal((await request(owner,'GET',path+'/employees')).rows.find(row=>row.id===member).primaryDepartmentId,setup.departments[0].id);
    const stale=await request(owner,'POST',employeePath+'/changes',{
      kind:'promotion',changes:{designation:'Scheduled title'},reason:'Schedule before a competing change',
      effectiveAt:new Date(Date.now()+60000).toISOString(),
    },201);
    await request(owner,'POST',employeePath+'/changes',{
      kind:'promotion',changes:{designation:'Current title'},reason:'Competing update',
    },201);
    await db.query("UPDATE employment_changes SET effective_at=now()-interval '1 second' WHERE id=$1",[stale.id]);
    await applyScheduledEmployment();
    const conflict=(await request(owner,'GET',path+'/history?kind=promotion')).rows.find(row=>row.id===stale.id);
    assert.equal(conflict.status,'conflict');
    assert.equal((await request(owner,'GET',path+'/employees')).rows.find(row=>row.id===member).designation,'Current title');
    const next=await request(owner,'POST',employeePath+'/changes',{
      kind:'promotion',changes:{designation:'Principal Designer'},reason:'Planned designation',
      effectiveAt:new Date(Date.now()+60000).toISOString(),
    },201);
    await request(owner,'POST',path+'/changes/'+next.id+'/cancel',{});
    assert.equal((await request(owner,'GET',path+'/history?kind=promotion')).rows.find(row=>row.id===next.id).status,'cancelled');
    await request(owner,'POST',employeePath+'/changes',{kind:'promotion',changes:{role:'ADMIN'},reason:'Explicitly assign administrator'},201);
    const promoted=(await request(owner,'GET',path+'/employees')).rows.find(row=>row.id===member);
    assert.equal(promoted.role,'ADMIN');
    await request(member,'GET',path+'/workload?from=2027-01-04&to=2027-01-08&export=csv',undefined,403);
    await request(owner,'PUT',path+'/profile',{name:'Studio',slug,policy:'invitation'});
    await request(member,'POST','/join-requests',{code:setup.profile.code},404);
  } finally {if(server)server.close();await db.destroy();}
});
