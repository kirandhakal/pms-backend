const {test}=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const routes=require('../dist/routes').default;
const {AppDataSource:db}=require('../dist/config/data-source');
const {rateLimit}=require('../dist/middlewares/rateLimit');
const {errorHandler}=require('../dist/middlewares/errorHandler');
test('public contact validates and saves; administration and throttling stay protected',async()=>{
 const originalQuery=db.query,originalRepo=db.getRepository;let hits=1,saved;
 db.query=async()=>[{hits}];db.getRepository=()=>({create:row=>row,save:async row=>{saved=row;return row;}});
 const app=express();app.use(express.json());app.use('/api',rateLimit('contact-test',3,60),routes);app.use(errorHandler);
 const server=app.listen(0,'127.0.0.1');
 try{
  await new Promise(resolve=>server.once('listening',resolve));
  const url=`http://127.0.0.1:${server.address().port}/api/contact`;
  const post=body=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post({})).status,400);
  assert.equal((await post({name:' Tester ',email:'test@example.org',subject:'Contact test',message:'Hello'})).status,201);assert.equal(saved.name,'Tester');
  assert.equal((await fetch(url)).status,401);
  assert.equal((await fetch(url+'/id',{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{"status":"READ"}'})).status,401);
  hits=4;const blocked=await post({});assert.equal(blocked.status,429);assert.equal(blocked.headers.get('retry-after'),'60');
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.query=originalQuery;db.getRepository=originalRepo;}
});
