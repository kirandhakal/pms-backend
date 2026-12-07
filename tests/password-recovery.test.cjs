const {test}=require('node:test');
const assert=require('node:assert/strict');
process.env.PASSWORD_RESET_SECRET='test-only-secret';
const {createHmac}=require('crypto');
const {AppDataSource:db}=require('../dist/config/data-source');
const router=require('../dist/routes/password-recovery.routes').default;
const {rateLimit,digest}=require('../dist/middlewares/rateLimit');
async function call(path,body){let status=200,data;const handler=router.stack.find(x=>x.route?.path===path).route.stack.at(-1).handle;await handler({body},{setHeader(){},status(n){status=n;return this},json(v){data=v;}},e=>{throw e;});return {status,data};}
test('OTP attempts, one-time verification, token replay, session revocation and rate limits',async()=>{
 const oldTx=db.transaction,oldQuery=db.query;
 const email='test@example.com';let row={otp_hash:createHmac('sha256',process.env.PASSWORD_RESET_SECRET).update(email+':123456').digest('hex'),attempts:0,expires_at:new Date(Date.now()+60000)};let updates=[];
 const m={query:async(sql,args)=>{if(sql.startsWith('SELECT'))return row?[row]:[];if(sql.includes('attempts=attempts+1'))row.attempts++;if(sql.includes('SET token_hash')){row.token_hash=args[1];row.token_expires_at=new Date(Date.now()+60000);}if(sql.startsWith('DELETE'))row=null;},findOne:async()=>({id:'user'}),update:async(e,...args)=>updates.push([e.name,...args])};db.transaction=fn=>fn(m);
 try{
  assert.equal((await call('/verify-reset-otp',{email,otp:'000000'})).status,400);assert.equal(row.attempts,1);
  row.attempts=5;assert.equal((await call('/verify-reset-otp',{email,otp:'123456'})).status,400);
  row.attempts=0;row.expires_at=new Date(0);assert.equal((await call('/verify-reset-otp',{email,otp:'123456'})).status,400);
  row.expires_at=new Date(Date.now()+60000);const result=await call('/verify-reset-otp',{email,otp:'123456'});assert.equal(result.status,200);assert.equal(row.token_hash,digest(result.data.resetToken));
  assert.equal((await call('/verify-reset-otp',{email,otp:'123456'})).status,400);
  assert.equal((await call('/reset-password',{email,resetToken:'a'.repeat(64),newPassword:'long-password-123'})).status,400);
  assert.equal((await call('/reset-password',{email,resetToken:result.data.resetToken,newPassword:'long-password-123'})).status,200);
  assert.equal(updates[0][0],'User');assert.equal(updates[1][0],'Session');assert.deepEqual(updates[1][2],{isActive:false});
  assert.equal((await call('/reset-password',{email,resetToken:result.data.resetToken,newPassword:'long-password-123'})).status,400);
  let next=false,status;db.query=async()=>[{hits:11}];await rateLimit('test',10,60)({ip:'127.0.0.1',socket:{}},{setHeader(){},status(n){status=n;return this},json(){}},()=>next=true);assert.equal(status,429);assert.equal(next,false);
 }finally{db.transaction=oldTx;db.query=oldQuery;}
});
