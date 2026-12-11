// TEST_DATABASE_URL must point to a disposable PostgreSQL database.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {AppDataSource: db} = require('../dist/config/data-source');
const router = require('../dist/routes/onboarding.routes').default;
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
    app.use((req,_res,next)=>{req.user={id:req.get('test-user')};next();});
    app.use(router,errorHandler);
    server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    async function request(user,method,path,body,status=200){
      const res=await fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{'test-user':user,'Content-Type':'application/json'},body:body && JSON.stringify(body)});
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
    const {OrganizationService}=require('../dist/services/OrganizationServiceClean');
    const [invitee]=await db.query("INSERT INTO users(name,email,password) VALUES ('Invitee',$1,'fixture') RETURNING id",['invitee-'+suffix+'@fixture.test']);
    const researcher=(await request(owner,'GET',path)).roles.find(role=>role.name==='Researcher');
    const customInvitation=await request(owner,'POST',path+'/invitations',{roleId:researcher.id},201);
    const token=new URL(customInvitation.inviteUrl).searchParams.get('token');
    const accepted=await new OrganizationService().joinViaInviteToken(invitee.id,token);
    assert.deepEqual(accepted.permissions,['TASK_CREATE']);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM team_memberships WHERE "userId"=$1',[invitee.id]))[0].n,1);
    await request(member,'POST','/join-requests',{code:setup.profile.code},202);
    await request(owner,'POST',path+'/requests/'+member,{approve:true});
    assert.equal((await request(owner,'GET',path)).members.length,3);
    await request(member,'GET',path,undefined,403);
    const employeePath=path+'/employees/'+member;
    const preview=await request(owner,'GET',employeePath+'/assignments');
    assert.deepEqual(preview,{teams:[],projects:[],tasks:[]});
    await request(owner,'POST',employeePath+'/changes',{
      kind:'transfer',changes:{primaryDepartmentId:setup.departments[0].id},reason:'Initial placement',keepAssignments:true,
    },201);
    const scheduled=await request(owner,'POST',employeePath+'/changes',{
      kind:'transfer',changes:{primaryDepartmentId:design.id},reason:'New assignment',keepAssignments:true,
      effectiveAt:new Date(Date.now()+60000).toISOString(),
    },201);
    assert.equal(scheduled.status,'scheduled');
    await db.query("UPDATE employment_changes SET effective_at=now()-interval '1 second' WHERE id=$1",[scheduled.id]);
    const {applyScheduledEmployment}=require('../dist/services/EmploymentService');
    await applyScheduledEmployment();
    await request(owner,'POST',employeePath+'/changes',{
      kind:'promotion',changes:{designation:'Lead Designer',grade:'L2'},reason:'Promotion',
    },201);
    const employee=(await request(owner,'GET',path+'/employees')).rows.find(row=>row.id===member);
    assert.equal(employee.primaryDepartmentId,design.id);
    assert.equal(employee.designation,'Lead Designer');
    const history=await request(owner,'GET',path+'/history?userId='+member);
    assert.equal(history.rows.find(row=>row.id===scheduled.id).previous.primaryDepartmentId,setup.departments[0].id);
    assert.equal(history.rows.find(row=>row.id===scheduled.id).status,'applied');
    await request(member,'GET',path+'/history?userId='+member,undefined,403);
    await request(member,'GET',path+'/history?export=csv',undefined,403);
    const {rows}=await request(owner,'GET',path+'/workload?from=2026-12-12&to=2026-12-12');
    assert.equal(rows.length,3);
    assert.equal(rows.find(row=>row.id===member).utilization,null);
    await request(owner,'PUT',path+'/profile',{name:'Studio',slug,policy:'invitation'});
    await request(member,'POST','/join-requests',{code:setup.profile.code},404);
  } finally {if(server)server.close();await db.destroy();}
});
