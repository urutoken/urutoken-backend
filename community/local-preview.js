// Disposable local preview. Does not load dotenv, production server, payment routes or cloud credentials.
const express=require('express');
const {Pool}=require('pg');
const {randomUUID,randomBytes}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {createAuthRouter,passwordHash}=require('./auth');
const {mountTreasury}=require('./treasury');
const origin='http://127.0.0.1:8765';
async function start(){
 const url='postgres://uru_preview:uru_local_preview_only@127.0.0.1:55439/uru_preview';
 const root=new Pool({connectionString:url,ssl:false,connectionTimeoutMillis:3000});
 const schema='preview_'+randomUUID().replaceAll('-','');
 let pool,server;let created=false;
 async function close(){if(server)await new Promise(r=>server.close(r));if(pool)await pool.end();if(created)await root.query('DROP SCHEMA '+schema+' CASCADE');await root.end();}
 try{
 await root.query('CREATE SCHEMA '+schema);created=true;
 pool=new Pool({connectionString:url,ssl:false,connectionTimeoutMillis:3000,statement_timeout:10000,options:'-c search_path='+schema});
 for(const file of ['001_schema.sql','002_auth.sql','003_rewards.sql','004_admin.sql','005_utility.sql','006_compliance.sql','007_wallet.sql','008_purchase_history.sql','009_utility_catalog.sql','010_member_proof.sql','011_security.sql','012_session_security.sql'])await pool.query(fs.readFileSync(path.join(__dirname,file),'utf8'));
 const accounts=[];
 for(const role of ['member','admin']){
 const email=role+'@example.test',password=randomBytes(18).toString('hex');
 await pool.query("INSERT INTO community_members(id,email,password_hash,display_name,status,email_verified_at,role) VALUES($1,$2,$3,$4,'active',now(),$5)",[randomUUID(),email,await passwordHash(password),'Demo '+role,role]);
 accounts.push({role,email,password});
 }
 const mail=[];const app=express();app.disable('x-powered-by');
 app.use((req,res,next)=>{if(req.get('host')!=='127.0.0.1:8765')return res.sendStatus(403);res.set('Cache-Control','no-store');res.set('Referrer-Policy','no-referrer');res.set('X-Content-Type-Options','nosniff');if(req.method!=='GET'&&req.get('origin')!==origin)return res.sendStatus(403);next();});
 app.use(express.json({limit:'16kb'}));
 require('./infrastructure').mountHealth(app,pool,{local:true});
 // Optional sanitized website bundle, extracted locally into website-preview.
 const website=path.resolve(__dirname,'../website-preview');
 if(fs.existsSync(path.join(website,'URU_PREVIEW_ONLY.txt'))&&fs.existsSync(path.join(website,'index.html'))){
 app.use((req,res,next)=>{
 if(req.path.startsWith('/community')||req.path.startsWith('/api')||req.path.startsWith('/preview-mail'))return next();
 if(req.method!=='GET'&&req.method!=='HEAD')return res.sendStatus(405);
 res.set('Content-Security-Policy',"default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
 next();
 },(req,res,next)=>{
 if(req.path.startsWith('/community')||req.path.startsWith('/api')||req.path.startsWith('/preview-mail'))return next();
 return express.static(website,{dotfiles:'deny',index:'index.html',redirect:false})(req,res,next);
 });
 }
 app.get('/',(req,res)=>res.type('text').send('URU LOCAL TEST ONLY\nCommunity: '+origin+'/community/\nTreasury and liquidity: '+origin+'/community/treasury/\nSimulated email: '+origin+'/preview-mail\nNo payments, no wallet connections, no live data.'));
 app.get('/preview-mail',(req,res)=>res.json(mail.map(m=>({email:m.email,purpose:m.purpose,link:origin+'/community/'+(m.purpose==='verify'?'verify':'reset')+'#token='+m.token}))));
 app.use('/api/buy',(req,res)=>res.sendStatus(503));
 app.use('/api/user',(req,res)=>res.sendStatus(503));
 // Fixed public endpoint, explicit CLI opt-in only. No .env or paid credentials.
 const liveRead=process.argv.includes('--live-read-only');
 mountTreasury(app,{COMMUNITY_ENV:'staging',...(liveRead?{COMMUNITY_TREASURY_RPC_URL:'https://ethereum-rpc.publicnode.com'}:{})});
 app.get('/api/community/preview-health',(req,res)=>res.json({local:true,liveRead}));
 app.use('/community',(req,res,next)=>{res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");next();});
 const ui=path.join(__dirname,'ui');
 app.get(['/community','/community/','/community/verify','/community/reset'],(req,res)=>res.sendFile(path.join(ui,'index.html')));
 app.get('/community/member-proof',(req,res)=>res.sendFile(path.join(ui,'member-proof.html')));
 app.use('/community',express.static(ui,{index:false,dotfiles:'deny'}));
 // Existing auth router requires HTTPS origin. Translate only the exact verified loopback origin after host/origin checks above.
 app.use('/api/community/auth',(req,res,next)=>{if(req.get('origin')===origin)req.headers.origin='https://local-preview.invalid';if(['register','resend-verification','forgot-password'].includes(req.path.slice(1))&&(!/^[a-z0-9._+-]+@example\.test$/i.test(req.body?.email||'')))return res.sendStatus(400);next();},createAuthRouter({pool,origin:'https://local-preview.invalid',verificationOrigin:origin,sendMail:async m=>{mail.push(m);if(mail.length>100)mail.shift();}}));
 server=app.listen(8765,'127.0.0.1');
 await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 console.log('LOCAL TEST ONLY — '+origin);for(const a of accounts)console.log(a.role+' login: '+a.email+' / '+a.password);
 let closing=false;for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{if(closing)return;closing=true;try{await close();}finally{process.exit(0);}});
 }catch(e){await close();throw e;}
}
if(require.main===module)start().catch(e=>{console.error('Local preview failed:',e.message);process.exitCode=1;});
