const {test}=require('node:test');
const assert=require('node:assert/strict');
const access=require('../dist/services/ProjectAccess');
const {AppDataSource:db}=require('../dist/config/data-source');
const {projectCalendar}=require('../dist/services/ProjectCalendarService');
test('calendar shows report schedules only with report permission',async()=>{
 const original={projectAccess:access.projectAccess,projectTasks:access.projectTasks,visibleStages:access.visibleStages,query:db.query,find:db.manager.find};
 let allowed=false;
 try{
  access.projectAccess=async()=>({project:{},manageMembers:false,can:p=>allowed&&p==='reports'});
  access.projectTasks=async()=>[];access.visibleStages=async()=>[];
  db.manager.find=async()=>[];
  db.query=async sql=>sql.includes('project_report_schedules')?[{id:'schedule',next_run:'2026-12-10'}]:[];
  assert.deepEqual(await projectCalendar('actor','org','project'),[]);
  allowed=true;
  assert.deepEqual(await projectCalendar('actor','org','project'),[{id:'report:schedule',name:'Scheduled report',day:'2026-12-10',kind:'report'}]);
 }finally{
  access.projectAccess=original.projectAccess;access.projectTasks=original.projectTasks;access.visibleStages=original.visibleStages;db.query=original.query;db.manager.find=original.find;
 }
});
