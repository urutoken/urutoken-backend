// Run only against a disposable local PostgreSQL database. Never use cloud credentials.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {Pool}=require('pg');
const express=require('express');
const {createAuthRouter}=require('./auth');
test('real PostgreSQL and HTTP authentication lifecycle',async()=>{
 const url=new URL(process.env.URU_LOCAL_TEST_DATABASE_URL||'postgres://localhost:5432/uru_auth_test');
 if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.pathname!=='/uru_auth_test'||url.search||url.hash)throw Error('Dedicated local test database required');
 const schema='test_'+randomUUID().replaceAll('-','');
 const root=new Pool({connectionString:url.href});
 let pool,server;
 try{
 await root.query('CREATE SCHEMA '+schema);
 pool=new Pool({connectionString:url.href,options:'-c search_path='+schema});
 for(const file of ['001_schema.sql','002_auth.sql','003_rewards.sql'])await pool.query(fs.readFileSync(path.join(__dirname,file),'utf8'));
 const mail=[];
 const origin='https://staging.example.test';
 const app=express();app.use(express.json({limit:'16kb'}));
 app.use(createAuthRouter({pool,origin,sendMail:async m=>{mail.push(m)}}));
 server=app.listen(0,'127.0.0.1');
 await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)});
 const base='http://127.0.0.1:'+server.address().port;
 async function req(route,body,session,source=origin){
 const headers={Origin:source};if(body!==undefined)headers['Content-Type']='application/json';if(session)headers.Authorization='Bearer '+session;
 const response=await fetch(base+route,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 const result=await response.text();return {status:response.status,data:response.headers.get('content-type')?.includes('application/json')?JSON.parse(result):result};
 }
 const email='member@example.test',attacker='attacker-password-123',password='owner-password-123',newPassword='reset-password-123';
 assert.equal((await req('/register',{email,password:attacker,name:'Attacker',role:'admin'})).status,200);
 const verify=mail.at(-1).token;
 assert.equal((await req('/login',{email,password:attacker})).status,401);
 assert.equal((await req('/verify',{token:verify})).status,400);
 assert.equal((await req('/verify',{token:verify,password,name:'Owner',role:'admin'})).status,200);
 assert.equal((await req('/verify',{token:verify,password,name:'Owner'})).status,400);
 assert.equal((await req('/login',{email,password:attacker})).status,401);
 const login=await req('/login',{email,password});assert.equal(login.status,200);assert.equal(login.data.member.role,'member');
 const session=login.data.token;
 // Stage 3 member dashboard and points regression checks.
 assert.equal((await req('/dashboard')).status,401);
 const initial=await req('/dashboard',undefined,session);
 assert.equal(initial.status,200);assert.equal(Number(initial.data.points),0);assert.equal(Number(initial.data.members),1);
 assert.equal((await req('/daily-check-in',{},session,'https://wrong.example')).status,403);
 const daily=await Promise.all([req('/daily-check-in',{},session),req('/daily-check-in',{},session)]);
 assert.ok(daily.every(x=>x.status===200));assert.equal(daily.reduce((sum,x)=>sum+x.data.awarded,0),50);
 assert.equal((await req('/daily-check-in',{},session)).data.awarded,0);
 assert.equal((await req('/profile',{name:'Updated Owner',role:'admin'},session)).status,200);
 assert.equal((await req('/profile',{name:' '},session)).status,400);
 const dashboard=await req('/dashboard',undefined,session);
 assert.equal(dashboard.status,200);assert.equal(dashboard.data.name,'Updated Owner');assert.equal(Number(dashboard.data.points),50);assert.equal(Number(dashboard.data.rank),1);assert.equal(dashboard.data.checkedIn,true);
 assert.equal((await req('/referral',{code:dashboard.data.referralCode},session)).status,400);
 assert.equal((await req('/referral',{code:'bad'},session)).status,400);
 const inviter=randomUUID();
 await pool.query("INSERT INTO community_members(id,email,password_hash,display_name,status,email_verified_at,created_at) VALUES($1,$2,$3,$4,'active',now(),now()-interval '1 day')",[inviter,'inviter@example.test','disabled','Inviter']);
 assert.equal((await req('/referral',{code:inviter},session)).status,200);
 assert.equal((await req('/referral',{code:inviter},session)).status,409);
 const finalDashboard=await req('/dashboard',undefined,session);
 assert.equal(finalDashboard.data.referred,true);assert.equal(Number(finalDashboard.data.members),2);

 // Stage 4: rewards and policy controls.
 assert.equal((await req('/rewards')).status,401);
 let rewards=await req('/rewards',undefined,session);
 assert.equal(rewards.status,200);assert.equal(rewards.data.streak,1);
 assert.equal(rewards.data.level,'Bronze');
 assert.equal((await req('/challenge',{kind:'invalid'},session)).status,400);
 assert.equal((await req('/challenge',{kind:'weekly'},session)).data.eligible,false);
 const claims=await Promise.all([req('/challenge',{kind:'daily'},session),req('/challenge',{kind:'daily'},session)]);
 assert.ok(claims.every(x=>x.status===200));assert.equal(claims.reduce((a,x)=>a+x.data.awarded,0),20);
 const hist=await req('/points-history',undefined,session);
 assert.equal(hist.status,200);assert.equal(hist.data.items.length,2);
 assert.equal((await req('/points-history?before=bad',undefined,session)).status,400);
 const board=await req('/leaderboard',undefined,session);
 assert.equal(board.status,200);assert.equal(Number(board.data.items[0].points),70);assert.match(board.data.items[0].alias,/^Member-/);
 assert.equal((await req('/admin/rewards',undefined,session)).status,403);
 assert.equal((await req('/admin/rewards',{key:'daily',points:999},session)).status,403);
 await pool.query("UPDATE community_members SET role='admin' WHERE email=$1",[email]);
 assert.equal((await req('/admin/rewards',{key:'daily',points:0},session)).status,400);
 assert.equal((await req('/admin/rewards',{key:'daily',points:60},session)).status,200);
 assert.equal((await req('/admin/rewards',undefined,session)).data.daily,60);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM community_reward_audit')).rows[0].n),1);
 await pool.query("UPDATE community_members SET role='member' WHERE email=$1",[email]);
 assert.match(login.data.member.uruId,/^URU-/);
 assert.equal((await req('/me',undefined,session)).status,200);
 assert.equal((await req('/me')).status,401);
 assert.equal((await req('/admin/check',undefined,session)).status,403);
 await pool.query("UPDATE community_members SET role='admin' WHERE email=$1",[email]);
 assert.equal((await req('/admin/check',undefined,session)).status,200);
 await pool.query("UPDATE community_members SET role='member' WHERE email=$1",[email]);
 assert.equal((await req('/logout',{},session,'https://wrong.example')).status,403);
 assert.equal((await req('/forgot-password',{email})).status,200);
 const reset=mail.at(-1).token;
 assert.equal((await req('/reset-password',{token:reset,password:newPassword})).status,200);
 assert.equal((await req('/reset-password',{token:reset,password:newPassword})).status,400);
 assert.equal((await req('/me',undefined,session)).status,401);
 const second=await req('/login',{email,password:newPassword});assert.equal(second.status,200);
 assert.equal((await req('/logout',{},second.data.token)).status,200);
 assert.equal((await req('/me',undefined,second.data.token)).status,401);
 const third=await req('/login',{email,password:newPassword});assert.equal(third.status,200);
 await pool.query("UPDATE community_members SET status='suspended' WHERE email=$1",[email]);
 assert.equal((await req('/me',undefined,third.data.token)).status,401);
 }finally{
 if(server)await new Promise(resolve=>server.close(resolve));
 if(pool)await pool.end();
 await root.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await root.end();
 }
});
