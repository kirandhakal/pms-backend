const {test}=require('node:test');
const assert=require('node:assert/strict');
const {availableHours}=require('../dist/services/CapacityService');
test('capacity counts only configured workdays including period boundaries',()=>{
 assert.equal(availableHours('2026-12-07','2026-12-13',8,[1,2,3,4,5]),40);
 assert.equal(availableHours('2026-12-12','2026-12-13',8,[1,2,3,4,5]),0);
 assert.equal(availableHours('2026-12-07','2026-12-07',4,[1]),4);
});
