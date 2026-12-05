const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const hash = t => crypto.createHash('sha256').update(t).digest('hex');
const token = () => crypto.randomBytes(32).toString('hex');
const validToken = t => typeof t === 'string' && /^[a-f0-9]{64}$/.test(t);
const validPassword = p => typeof p === 'string' && p.length >= 12 && Buffer.byteLength(p) <= 256;
const normalizeEmail = e => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) ? e.trim().toLowerCase() : null;
async function passwordHash(p) {
 const salt = crypto.randomBytes(16).toString('hex');
 const key = await scrypt(p,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return salt+':'+key.toString('hex');
}
async function passwordMatches(p, stored) {
 if (!validPassword(p) || typeof stored !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
 const [salt,key] = stored.split(':');
 const derived = await scrypt(p,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return crypto.timingSafeEqual(derived,Buffer.from(key,'hex'));
}
const publicMember = m => ({uruId:'URU-'+m.id.toUpperCase(),name:m.display_name,role:m.role});
function createAuthRouter({pool,sendMail,origin,verificationOrigin=origin,adminMfaKey=null}) {
 const express=require('express');
 if (!pool || typeof sendMail !== 'function' || !/^https:\/\/[^/]+$/.test(origin)) throw new Error('Auth configuration missing');
 const router=express.Router();
 const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
 const ok=res=>res.json({success:true});
 router.use((req,res,next)=>{
   res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
   if(req.method!=='GET' && req.get('origin')!==origin) return res.sendStatus(403);
   next();
 });
 const limit=wrap(async(req,res,next)=>{
   const email=normalizeEmail(req.body?.email)||'';
   const keys=['ip:'+hash(req.ip),'email:'+hash(email)];
   for(const key of keys.slice(0,email?2:1)){
     const r=await pool.query(`INSERT INTO community_auth_limits(key,hits,expires_at) VALUES($1,1,now()+interval '15 minutes')
       ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN community_auth_limits.expires_at<=now() THEN 1 ELSE community_auth_limits.hits+1 END,
       expires_at=CASE WHEN community_auth_limits.expires_at<=now() THEN now()+interval '15 minutes' ELSE community_auth_limits.expires_at END RETURNING hits`,[key]);
     if(r.rows[0].hits>(key.startsWith('ip:')?30:8)) return res.sendStatus(429);
   } next();
 });
 async function issue(id,email,purpose){
   const raw=token();
   await pool.query(`INSERT INTO community_auth_tokens(token_hash,member_id,purpose,expires_at) VALUES($1,$2,$3,now()+interval '30 minutes')
     ON CONFLICT(member_id,purpose) DO UPDATE SET token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at`,[hash(raw),id,purpose]);
   await sendMail({email,purpose,token:raw});
 }
 const session=wrap(async(req,res,next)=>{
   const header=req.get('authorization')||'';
   const raw=header.startsWith('Bearer ')?header.slice(7):'';
   if(!validToken(raw)) return res.sendStatus(401);
   const r=await pool.query(`UPDATE community_sessions s SET last_seen_at=now() FROM community_members m WHERE s.member_id=m.id AND s.token_hash=$1 AND s.expires_at>now() AND s.last_seen_at>now()-interval '30 minutes' AND m.status='active' AND m.email_verified_at IS NOT NULL AND (NOT $2::boolean OR m.role<>'admin' OR s.admin_mfa_verified) RETURNING m.id,m.display_name,m.role`,[hash(raw),!!adminMfaKey]);
   if(!r.rowCount) return res.sendStatus(401);
   req.communityMember=r.rows[0]; req.sessionHash=hash(raw); next();
 });
 router.post('/register',limit,wrap(async(req,res)=>{
   const email=normalizeEmail(req.body?.email);
   if(!email)return res.sendStatus(400);
   // Pending accounts have no usable password; activation sets credentials.
   const r=await pool.query("INSERT INTO community_members(id,email,password_hash,display_name) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id",[crypto.randomUUID(),email,'disabled','Pending member']);
   if(r.rowCount)await issue(r.rows[0].id,email,'verify');
   ok(res);
 }));
 router.post('/resend-verification',limit,wrap(async(req,res)=>{
   const email=normalizeEmail(req.body?.email);if(!email)return res.sendStatus(400);
   const r=await pool.query("SELECT id FROM community_members WHERE email=$1 AND status='pending'",[email]);
   if(r.rowCount)await issue(r.rows[0].id,email,'verify');ok(res);
 }));
 router.post('/verify',limit,wrap(async(req,res)=>{
   const raw=req.body?.token,p=req.body?.password,n=req.body?.name;
   if(!validToken(raw)||!validPassword(p)||typeof n!=='string'||!n.trim()||n.trim().length>80)return res.sendStatus(400);
   const newHash=await passwordHash(p);
   const r=await pool.query(`WITH consumed AS (DELETE FROM community_auth_tokens WHERE token_hash=$1 AND purpose='verify' AND expires_at>now() RETURNING member_id)
     UPDATE community_members SET status='active',email_verified_at=now(),password_hash=$2,display_name=$3,role='member' WHERE id IN (SELECT member_id FROM consumed) AND status='pending' RETURNING id`,[hash(raw),newHash,n.trim()]);
   if(!r.rowCount)return res.sendStatus(400);ok(res);
 }));
 router.post('/login',limit,wrap(async(req,res)=>{
   const email=normalizeEmail(req.body?.email),p=req.body?.password;if(!email||!validPassword(p))return res.sendStatus(401);
   const r=await pool.query('SELECT id,display_name,role,status,email_verified_at,password_hash FROM community_members WHERE email=$1',[email]);
   const m=r.rows[0];const dummy='0'.repeat(32)+':'+ '0'.repeat(128);
   const stored=m?.password_hash;
   const matches=await passwordMatches(p,typeof stored==='string'&&/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)?stored:dummy);
   if(!matches||!m||m.status!=='active'||!m.email_verified_at)return res.sendStatus(401);
   const raw=token();
   const c=await pool.connect();
   try {
     await c.query('BEGIN');
     const locked=await c.query("SELECT id,role FROM community_members WHERE id=$1 AND password_hash=$2 AND status='active' AND email_verified_at IS NOT NULL FOR UPDATE",[m.id,m.password_hash]);
     if(!locked.rowCount){await c.query('ROLLBACK');return res.sendStatus(401);}
     const needsMfa=!!adminMfaKey&&locked.rows[0].role==='admin';
     if(needsMfa&&!await require('./admin-mfa').consume(c,m.id,req.body?.otp,adminMfaKey)){await c.query('ROLLBACK');return res.status(401).json({error:'Admin verification required'});}
     await c.query("INSERT INTO community_sessions(token_hash,member_id,expires_at,admin_mfa_verified) VALUES($1,$2,now()+interval '8 hours',$3)",[hash(raw),m.id,needsMfa]);
     await c.query('COMMIT');
   } catch(e){await c.query('ROLLBACK');throw e;} finally{c.release();}
   res.json({token:raw,expiresIn:28800,member:publicMember(m)});
 }));
 router.post('/forgot-password',limit,wrap(async(req,res)=>{
   const email=normalizeEmail(req.body?.email);if(!email)return res.sendStatus(400);
   const r=await pool.query("SELECT id FROM community_members WHERE email=$1 AND status='active'",[email]);
   if(r.rowCount)await issue(r.rows[0].id,email,'reset');ok(res);
 }));
 router.post('/reset-password',limit,wrap(async(req,res)=>{
   const raw=req.body?.token,p=req.body?.password;if(!validToken(raw)||!validPassword(p))return res.sendStatus(400);
   const newHash=await passwordHash(p),c=await pool.connect();
   try{
     await c.query('BEGIN');
     const r=await c.query("DELETE FROM community_auth_tokens WHERE token_hash=$1 AND purpose='reset' AND expires_at>now() RETURNING member_id",[hash(raw)]);
     if(!r.rowCount){await c.query('ROLLBACK');return res.sendStatus(400);}
     const id=r.rows[0].member_id;
     const updated=await c.query("UPDATE community_members SET password_hash=$1 WHERE id=$2 AND status='active'",[newHash,id]);
     await c.query('DELETE FROM community_sessions WHERE member_id=$1',[id]);
     await c.query('DELETE FROM community_member_proofs WHERE member_id=$1',[id]);
     await c.query('COMMIT'); if(!updated.rowCount)return res.sendStatus(400);ok(res);
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
 router.get('/me',session,(req,res)=>res.json(publicMember(req.communityMember)));
 router.post('/logout',session,wrap(async(req,res)=>{await pool.query('DELETE FROM community_sessions WHERE token_hash=$1',[req.sessionHash]);ok(res);}));
 // Central admin namespace guard, independent of UI and individual route guards.
 // Disabled approval endpoint remains fail-closed (503) for authenticated users.
 router.use('/admin',session,wrap(async(req,res,next)=>{
 if(req.path==='/compliance/approve')return next();
 if(req.communityMember.role!=='admin')return res.sendStatus(403);
 const key='admin-api:'+req.communityMember.id;
 const r=await pool.query(`INSERT INTO community_auth_limits(key,hits,expires_at) VALUES($1,1,now()+interval '1 minute')
 ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN community_auth_limits.expires_at<=now() THEN 1 ELSE LEAST(community_auth_limits.hits+1,1000000) END,
 expires_at=CASE WHEN community_auth_limits.expires_at<=now() THEN now()+interval '1 minute' ELSE community_auth_limits.expires_at END RETURNING hits`,[key]);
 if(r.rows[0].hits>120){res.set('Retry-After','60');return res.sendStatus(429);}next();
 }));
 router.get('/admin/check',session,(req,res)=>req.communityMember.role==='admin'?ok(res):res.sendStatus(403));
 require('./dashboard').mountDashboard(router,{pool,session,wrap});
 require('./member-proof').mountMemberProof(router,{pool,session,wrap,verificationOrigin});
 require('./rewards').mountRewards(router,{pool,session,wrap});
 require('./admin').mountAdmin(router,{pool,session,wrap});
 require('./utility').mountUtility(router,{pool,session,wrap});
 require('./compliance').mountCompliance(router,{pool,session,wrap});
 require('./wallet').mountWallet(router,{pool,session,wrap,origin});
 router.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.status(500).json({error:'Authentication service error'});});
 return router;
}
module.exports={createAuthRouter,passwordHash,passwordMatches,normalizeEmail,validPassword,hash,token};
