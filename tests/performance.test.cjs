const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeScore,weightedScore,calculateMetrics,definitionSchema}=require('../dist/services/PerformanceService');
test('weighted scoring excludes unavailable metrics and respects direction',()=>{
 assert.equal(normalizeScore(5,10,'lower'),100);
 assert.equal(normalizeScore(20,10,'lower'),50);
 assert.equal(normalizeScore(5,10,'higher'),50);
 assert.equal(weightedScore([{score:null,weight:90},{score:80,weight:10}]),80);
 assert.equal(weightedScore([{score:null,weight:100}]),null);
});
test('empty projects have unavailable performance rather than zero',()=>{
 const def=definitionSchema.parse({name:'Delivery',metric:'on_time',target:100,weight:30,direction:'higher',minimumSamples:1});
 const result=calculateMetrics([def],[],[],[],{from:'2026-12-01',to:'2026-12-31'},'scrum');
 assert.equal(result.score,null);assert.equal(result.completeness,0);
 assert.equal(result.metrics[0].reason,'Insufficient recorded data');
});
