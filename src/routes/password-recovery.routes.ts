import { Router, Request, Response, NextFunction } from 'express';
import { randomInt, randomBytes, createHmac, timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { AppDataSource as db } from '../config/data-source';
import { User } from '../entities/User';
import { Session } from '../entities/Session';
import { hashPassword } from '../utils/auth';
import { sendMail } from '../utils/mailer';
import { digest, rateLimit } from '../middlewares/rateLimit';
const router=Router();
const emailSchema=z.object({email:z.string().trim().toLowerCase().max(254).pipe(z.email())});
const otpSchema=emailSchema.extend({otp:z.string().regex(/^\d{6}$/)});
const resetSchema=emailSchema.extend({resetToken:z.string().regex(/^[a-f0-9]{64}$/),newPassword:z.string().min(12).max(128)});
const otpHash=(email:string,otp:string)=>{
 const secret=process.env.PASSWORD_RESET_SECRET||process.env.JWT_SECRET||process.env.ACCESS_TOKEN_SECRET;
 if(!secret) throw new Error('Password recovery requires PASSWORD_RESET_SECRET or JWT_SECRET');
 return createHmac('sha256',secret).update(`${email}:${otp}`).digest('hex');
};
const wrap=(fn:(req:Request,res:Response)=>Promise<unknown>)=>async(req:Request,res:Response,next:NextFunction)=>{try{res.setHeader('Cache-Control','no-store');await fn(req,res);}catch(e){if(e instanceof z.ZodError){res.status(400).json({message:'Please provide valid recovery details. Passwords must contain 12–128 characters.'});return;}next(e);}};
router.post('/forgot-password',rateLimit('recovery-ip',10,900),rateLimit('recovery-email',3,3600,true),wrap(async(req,res)=>{
 const {email}=emailSchema.parse(req.body);
 const otp=String(randomInt(100000,1000000));const hash=otpHash(email,otp);
 const user=await db.getRepository(User).findOne({where:{email,isActive:true}});
 if(user){
  await db.query(`INSERT INTO password_recovery(email,otp_hash,expires_at) VALUES($1,$2,now()+interval '10 minutes') ON CONFLICT(email) DO UPDATE SET otp_hash=$2,expires_at=EXCLUDED.expires_at,attempts=0,token_hash=NULL,token_expires_at=NULL`,[email,hash]);
  // Delivery runs outside the response path so SMTP timing cannot identify accounts.
  void sendMail(email,'Your password reset code',`<p>Your password reset code is <strong>${otp}</strong>.</p><p>It expires in 10 minutes. Never share this code. If you did not request this, ignore this email.</p>`).catch(()=>console.error('Password recovery email delivery failed'));
 }
 res.json({message:'If an active account exists, a verification code will be emailed to you.'});
}));
router.post('/verify-reset-otp',rateLimit('verify-ip',30,900),rateLimit('verify-email',10,900,true),wrap(async(req,res)=>{
 const {email,otp}=otpSchema.parse(req.body);const hash=otpHash(email,otp);
 const token=randomBytes(32).toString('hex');
 const valid=await db.transaction(async m=>{
  const rows=await m.query('SELECT * FROM password_recovery WHERE email=$1 FOR UPDATE',[email]);const row=rows[0];
  if(!row||row.attempts>=5||new Date(row.expires_at).getTime()<=Date.now()||row.token_hash)return false;
  await m.query('UPDATE password_recovery SET attempts=attempts+1 WHERE email=$1',[email]);
  if(!timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(row.otp_hash,'hex')))return false;
  await m.query(`UPDATE password_recovery SET token_hash=$2,token_expires_at=now()+interval '10 minutes' WHERE email=$1`,[email,digest(token)]);return true;
 });
 if(!valid){res.status(400).json({message:'Invalid or expired code. Request a new code.'});return;}
 res.json({resetToken:token});
}));
router.post('/reset-password',rateLimit('reset-ip',20,900),wrap(async(req,res)=>{
 const {email,resetToken,newPassword}=resetSchema.parse(req.body);
 const password=await hashPassword(newPassword);
 const valid=await db.transaction(async m=>{
  const rows=await m.query('SELECT * FROM password_recovery WHERE email=$1 FOR UPDATE',[email]);const row=rows[0];
  if(!row?.token_hash||!row.token_expires_at||new Date(row.token_expires_at).getTime()<=Date.now()||!timingSafeEqual(Buffer.from(digest(resetToken),'hex'),Buffer.from(row.token_hash,'hex')))return false;
  const user=await m.findOne(User,{where:{email,isActive:true}});if(!user)return false;
  await m.update(User,user.id,{password});await m.update(Session,{user:{id:user.id}},{isActive:false});
  await m.query('DELETE FROM password_recovery WHERE email=$1',[email]);return true;
 });
 if(!valid){res.status(400).json({message:'Invalid or expired reset session. Request a new code.'});return;}
 res.json({message:'Password reset successfully. Sign in with your new password.'});
}));
export default router;
