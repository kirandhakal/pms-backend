const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {AppDataSource:db}=require('../dist/config/data-source');
const {planningOptions,planningReport}=require('../dist/services/ProjectPlanning');
const {createProject,listProjects}=require('../dist/services/ProjectManagementService');
test('project creation snapshots templates, preserves revisions and rolls back invalid plans',{skip:!process.env.TEST_DATABASE_URL},async()=>{
  db.setOptions({url:process.env.TEST_DATABASE_URL,synchronize:false});
  await db.initialize();
  try {
    await db.runMigrations();
    const org=randomUUID();
    const [owner,member]=await db.query("INSERT INTO users(name,email,password) VALUES ('Owner',$1,'fixture'),('Member',$2,'fixture') RETURNING id",[org+'@owner.test',org+'@member.test']);
    await db.query("INSERT INTO teams(id,name) VALUES ($1,'Example')",[org]);
    await db.query('INSERT INTO organizations(id,name,slug,"ownerId") VALUES ($1,$2,$3,$4)',[org,'Example',org,owner.id]);
    await db.query('INSERT INTO user_organizations("organizationId","userId",role) VALUES ($1,$2,\'MEMBER\')',[org,member.id]);
    const {templates}=await planningOptions(owner.id,org);
    assert.equal(templates.length,6);
    let custom;
    for(const template of templates){
      const stages=(template.stages.length?template.stages:['Collect evidence','Publish findings']).map(name=>({name,method:template.key==='hybrid'?'agile':undefined}));
      const plan={methodology:template.key,code:template.key,stages,visibility:'management'};
      const project=await createProject(owner.id,org,{name:template.name,plan,memberIds:[member.id]});
      const report=await planningReport(owner.id,org,project.id);
      assert.equal(report.version,1);
      assert.deepEqual(report.content.workflow,stages.map(s=>s.name));
      if(template.key==='custom')custom={project,plan};
    }
    assert.deepEqual(await listProjects(member.id,org),[]);
    await assert.rejects(planningReport(member.id,org,custom.project.id),e=>e.statusCode===403);
    await assert.rejects(createProject(owner.id,org,{name:'Duplicate',plan:custom.plan}),e=>e.statusCode===409);
    assert.equal((await listProjects(owner.id,org)).length,6);
    assert.equal((await planningReport(owner.id,org,custom.project.id,'Approved plan')).version,2);
    const history=await db.query('SELECT content FROM project_planning_reports WHERE project_id=$1 ORDER BY version',[custom.project.id]);
    assert.deepEqual(history.map(r=>r.content.notes),['','Approved plan']);
    assert.equal(await planningReport(owner.id,org,(await createProject(owner.id,org,{name:'Legacy'})).id),null);
  } finally {await db.destroy();}
});
