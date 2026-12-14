const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {AppDataSource:db}=require('../dist/config/data-source');
const {planningOptions,planningReport,iterations,updateIteration,flowReport}=require('../dist/services/ProjectPlanning');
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
      if(template.key==='kanban')stages[0].wipLimit=1;
      if(template.key==='waterfall')stages[0].approval=true;
      const plan={methodology:template.key,code:template.key,stages,visibility:'management'};
      const project=await createProject(owner.id,org,{name:template.name,plan,memberIds:[member.id]});
      const report=await planningReport(owner.id,org,project.id);
      assert.equal(report.version,1);
      assert.deepEqual(report.content.workflow,stages.map(s=>s.name));
      const actualStages=await db.query('SELECT id FROM workflow_stages WHERE "workflowId"=$1 ORDER BY "order"',[project.workflowId]);
      const [task]=await db.query('INSERT INTO tasks(name,"projectId","workflowId","stageId") VALUES($1,$2,$3,$4) RETURNING id',['Test',project.id,project.workflowId,actualStages[0].id]);
      if(template.key==='kanban'){
        await assert.rejects(db.query('INSERT INTO tasks(name,"projectId","workflowId","stageId") VALUES($1,$2,$3,$4)',['Extra',project.id,project.workflowId,actualStages[0].id]),/work-in-progress limit/);
        assert.equal((await flowReport(owner.id,org,project.id)).throughput,0);
      }
      if(template.key==='waterfall'){
        await assert.rejects(db.query('UPDATE tasks SET "stageId"=$1 WHERE id=$2',[actualStages[1].id,task.id]),/Phase approval required/);
        await db.query('INSERT INTO project_phase_approvals VALUES($1,$2,now())',[actualStages[0].id,owner.id]);
        await db.query('UPDATE tasks SET "stageId"=$1 WHERE id=$2',[actualStages[1].id,task.id]);
      }
      if(template.key==='scrum'){
        await updateIteration(owner.id,org,project.id,{action:'create',starts:'2026-12-01',ends:'2026-12-14',name:'Delivery'});
        const [iteration]=await iterations(owner.id,org,project.id);
        await updateIteration(owner.id,org,project.id,{action:'assign',iteration:iteration.id,task:task.id,points:3});
        await db.query("UPDATE tasks SET status='Done' WHERE id=$1",[task.id]);
        await updateIteration(owner.id,org,project.id,{action:'close',iteration:iteration.id,review:'Reviewed',retrospective:'Recorded'});
        const [closed]=await iterations(owner.id,org,project.id);
        assert.equal(closed.velocity,3);assert.deepEqual(closed.history.map(r=>r.remaining),[3,0]);
      }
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
