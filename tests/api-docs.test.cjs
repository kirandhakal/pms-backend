const {test}=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const helmet=require('helmet');
const {docsRouter,specification}=require('../dist/docs/router');
test('OpenAPI describes nested routes, unique operations, path parameters and login schema',()=>{
 assert.equal(specification.openapi,'3.1.0');const ids=new Set();
 for(const [path,methods] of Object.entries(specification.paths))for(const operation of Object.values(methods)){
  assert(!ids.has(operation.operationId));ids.add(operation.operationId);
  for(const match of path.matchAll(/\{(\w+)\}/g))assert(operation.parameters.some(p=>p.in==='path'&&p.required&&p.name===match[1]));
 }
 assert(ids.size>180);assert(specification.paths['/auth/forgot-password'].post);
 assert(specification.paths['/projects/{id}/workflow/config'].put);
 assert(specification.paths['/auth/login'].post.requestBody.content['application/json'].schema.required.includes('email'));
 assert.deepEqual(specification.paths['/contact'].post.security,[]);
});
test('Swagger assets and specification are served locally under Helmet',async()=>{
 const app=express();app.use(helmet());app.use('/api/docs/',docsRouter);
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 try{const base=`http://127.0.0.1:${server.address().port}/api/docs/`;
  for(const resource of ['','swagger-init.js','swagger-ui-bundle.js','swagger-ui.css','openapi.json']){
   const response=await fetch(base+resource);assert.equal(response.status,200,resource);
   if(resource==='')assert.match(await response.text(),/id="swagger-ui"/);
   if(resource==='openapi.json')assert.equal((await response.json()).openapi,'3.1.0');
  }
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
