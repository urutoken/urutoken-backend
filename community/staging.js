// Explicit opt-in. Dedicated staging DB; never falls back to DATABASE_URL.
const {Pool}=require('pg');
const {createAuthRouter}=require('./auth');
function mountCommunity(app,env=process.env){
 if(env.COMMUNITY_AUTH_ENABLED!=='true')return false;
 if(env.COMMUNITY_ENV!=='staging')throw new Error('Community auth is staging only');
 if(!env.COMMUNITY_DATABASE_URL||env.COMMUNITY_DATABASE_URL===env.DATABASE_URL)throw new Error('Dedicated staging database required');
 const origin=new URL(env.COMMUNITY_ORIGIN);
 if(origin.protocol!=='https:'||origin.origin!==env.COMMUNITY_ORIGIN||['urutoken.com','www.urutoken.com'].includes(origin.hostname))throw new Error('Staging HTTPS origin required');
 if(!env.COMMUNITY_EMAIL_API_KEY||!env.COMMUNITY_EMAIL_FROM)throw new Error('Email configuration required');
 const {stagingDatabaseOptions,mountHealth}=require('./infrastructure');
 const adminMfaKey=require('./admin-mfa').keyFromEnv(env.COMMUNITY_ADMIN_MFA_KEY);
 const pool=new Pool(stagingDatabaseOptions(env));
 pool.on('error',()=>console.error('Community database idle connection error'));
 mountHealth(app,pool);
 if(env.COMMUNITY_DB_SCHEMA==='uru_private')app.use('/api/community/auth',async(req,res,next)=>{try{const r=await pool.query("SELECT current_user AS role, current_schema() AS schema, count(*)::int AS applied FROM community_migrations WHERE name=ANY($1::text[])",[require('./infrastructure').migrations]);const x=r.rows[0];if(x.role!=='uru_community_runtime'||x.schema!=='uru_private'||x.applied!==require('./infrastructure').migrations.length)return res.status(503).json({error:'Community database unavailable'});next();}catch{return res.status(503).json({error:'Community database unavailable'});}});
 const sendMail=async({email,purpose,token})=>{
   const subject=purpose==='verify'?'Verify your URU account':'Reset your URU password';
   const link=origin.origin+'/community/'+(purpose==='verify'?'verify':'reset')+'#token='+token;
   const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.COMMUNITY_EMAIL_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.COMMUNITY_EMAIL_FROM,to:[email],subject,text:subject+' (expires in 30 minutes): '+link}),signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw new Error('Email delivery rejected');
 };
 const path=require('node:path');
 const express=require('express');
 const ui=path.join(__dirname,'ui');
 require('./treasury').mountTreasury(app,env);
 app.use('/community',(req,res,next)=>{res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");res.set('Referrer-Policy','no-referrer');res.set('X-Content-Type-Options','nosniff');res.set('Cache-Control','no-store');next();});
 app.get(['/community','/community/','/community/verify','/community/reset'],(req,res)=>res.sendFile(path.join(ui,'index.html')));
 app.get('/community/member-proof',(req,res)=>res.sendFile(path.join(ui,'member-proof.html')));
 app.use('/community',express.static(ui,{index:false,dotfiles:'deny'}));
 app.use('/api/community/auth',createAuthRouter({pool,sendMail,origin:origin.origin,adminMfaKey}));
 return true;
}
module.exports={mountCommunity};
