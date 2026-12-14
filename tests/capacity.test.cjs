const {test}=require('node:test');
const assert=require('node:assert/strict');
const {availableHours}=require('../dist/services/CapacityService');
test('capacity counts only configured workdays including period boundaries',()=>{
 assert.equal(availableHours('2026-12-07','2026-12-13',8,[1,2,3,4,5]),40);
 assert.equal(availableHours('2026-12-12','2026-12-13',8,[1,2,3,4,5]),0);
 assert.equal(availableHours('2026-12-07','2026-12-07',4,[1]),4);
});
const {scheduledEffort,periodCapacity}=require('../dist/services/WorkloadService');
test('multi-week estimates are apportioned once, completed and unknown work stay distinct',()=>{
 const task={status:'Todo',startDate:'2026-12-07',dueDate:'2026-12-18',metadata:{estimatedHours:80}};
 assert.equal(scheduledEffort(task,20,'2026-12-07','2026-12-11',[1,2,3,4,5]).hours,30);
 assert.equal(scheduledEffort(task,20,'2026-12-14','2026-12-18',[1,2,3,4,5]).hours,30);
 assert.equal(scheduledEffort({...task,status:'Done'},20,'2026-12-07','2026-12-11',[1,2,3,4,5]).hours,0);
 assert.equal(scheduledEffort({...task,startDate:undefined},20,'2026-12-07','2026-12-11',[1,2,3,4,5]).unscheduled,60);
 assert.equal(scheduledEffort({...task,metadata:{}},20,'2026-12-07','2026-12-11',[1,2,3,4,5]).unknown,true);
});
test('overlapping leave and commitments never make capacity negative',()=>{
 assert.equal(periodCapacity('2026-12-07','2026-12-11',8,[1,2,3,4,5],[{starts:'2026-12-07',ends:'2026-12-07',hours:8},{starts:'2026-12-07',ends:'2026-12-08',hours:4}]),28);
});
