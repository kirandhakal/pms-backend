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
    const org=await request(owner,'POST','/',{name:'Studio',slug},201);
    await request(owner,'POST','/',{name:'Another',slug},409);
    const path='/'+org.id+'/setup';
    await request(member,'GET',path,undefined,403);
    const setup=await request(owner,'GET',path);
    assert.equal(setup.roles.length,8);assert.match(setup.profile.code,/^[A-F0-9]{12}$/);
    await request(owner,'POST',path+'/departments',{name:'Design'});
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
    await request(owner,'PUT',path+'/profile',{name:'Studio',slug,policy:'invitation'});
    await request(member,'POST','/join-requests',{code:setup.profile.code},404);
  } finally {if(server)server.close();await db.destroy();}
});
