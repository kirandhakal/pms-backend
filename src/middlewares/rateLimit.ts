import { RequestHandler } from 'express';
import { createHash } from 'crypto';
import { AppDataSource as db } from '../config/data-source';
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function rateLimit(scope:string,limit:number,seconds:number,byEmail=false):RequestHandler {
 return async(req,res,next)=>{try {
  const identity=byEmail?String(req.body?.email||'').trim().toLowerCase():(req.ip||req.socket.remoteAddress||'unknown');
  const key=digest(`${scope}:${identity}`);
  const rows=await db.query(`INSERT INTO api_rate_limits(key,hits,expires_at) VALUES($1,1,now()+$2 * interval '1 second') ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN api_rate_limits.expires_at<=now() THEN 1 ELSE api_rate_limits.hits+1 END, expires_at=CASE WHEN api_rate_limits.expires_at<=now() THEN EXCLUDED.expires_at ELSE api_rate_limits.expires_at END RETURNING hits`,[key,seconds]);
  if(rows[0].hits>limit){res.setHeader('Retry-After',String(seconds));res.status(429).json({message:'Too many requests. Please try again later.'});return;}
  // Opportunistic cleanup keeps the shared store bounded over time.
  if(Math.random()<0.01) await db.query('DELETE FROM api_rate_limits WHERE expires_at < now()');
  next();
 }catch(e){next(e);}};
}
