const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),express=require('express');const {Pool}=require('pg');const {createAuthRouter,passwordHash,hash,token}=require('./auth');const {encryptSecret,totp}=require('./admin-mfa');
test('staging MFA HTTP lifecycle, replay, unenrolled admin and elevated old session',async()=>{
 const u=new URL(process.env.URU_LOCAL_TEST_DATABASE_URL||'');if(u.hostname!=='127.0.0.1'||u.pathname!=='/uru_auth_test'||u.search||u.hash)throw Error('Local test database only');
 const root=new Pool({connectionString:u.href}),schema='mfa_'+crypto.randomUUID().replaceAll('-','');let pool,server,created=false;
 try{await root.query('CREATE SCHEMA '+schema);created=true;pool=new Pool({connectionString:u.href,options:'-c search_path='+schema});
 for(const file of require('./infrastructure').migrations)await pool.query(fs.readFileSync(path.join(__dirname,file),'utf8'));
 const key=crypto.randomBytes(32),secret=crypto.randomBytes(20),id=crypto.randomUUID(),other=crypto.randomUUID(),password='synthetic-password-123',ph=await passwordHash(password);
 for(const [uid,email] of [[id,'admin@example.test'],[other,'unconfigured@example.test']])await pool.query("INSERT INTO community_members(id,email,password_hash,display_name,status,email_verified_at,role) VALUES($1,$2,$3,'Synthetic','active',now(),'admin')",[uid,email,ph]);
 await pool.query('INSERT INTO community_admin_mfa(member_id,encrypted_secret) VALUES($1,$2)',[id,encryptSecret(secret,key,id)]);
 const old=token();await pool.query("INSERT INTO community_sessions(token_hash,member_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[hash(old),id]);
 const app=express();app.use(express.json());app.use(createAuthRouter({pool,origin:'https://staging.example.test',sendMail:async()=>{},adminMfaKey:key}));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 const login=(email,otp)=>fetch(base+'/login',{method:'POST',headers:{Origin:'https://staging.example.test','Content-Type':'application/json'},body:JSON.stringify({email,password,otp})});
 assert.equal((await fetch(base+'/admin/check',{headers:{Authorization:'Bearer '+old}})).status,401);
 assert.equal((await login('admin@example.test')).status,401);
 const otp=totp(secret,BigInt(Math.floor(Date.now()/30000)));const good=await login('admin@example.test',otp);assert.equal(good.status,200);const session=(await good.json()).token;
 assert.equal((await fetch(base+'/admin/check',{headers:{Authorization:'Bearer '+session}})).status,200);
 assert.equal((await login('admin@example.test',otp)).status,401);assert.equal((await login('unconfigured@example.test',otp)).status,401);
 }finally{if(server)await new Promise(r=>server.close(r));if(pool)await pool.end();if(created)await root.query('DROP SCHEMA '+schema+' CASCADE');await root.end();}
});
