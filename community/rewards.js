// All rewards are non-transferable community points. UTC calendar.
function mountRewards(router,{pool,session,wrap}){
 const admin=(req,res,next)=>req.communityMember.role==='admin'?next():res.sendStatus(403);
 const guard=wrap(async(req,res,next)=>{
 const r=await pool.query(`INSERT INTO community_auth_limits(key,hits,expires_at) VALUES($1,1,now()+interval '1 minute')
 ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN community_auth_limits.expires_at<=now() THEN 1 ELSE community_auth_limits.hits+1 END,
 expires_at=CASE WHEN community_auth_limits.expires_at<=now() THEN now()+interval '1 minute' ELSE community_auth_limits.expires_at END RETURNING hits`,['reward:'+req.communityMember.id]);
 if(r.rows[0].hits>20)return res.sendStatus(429);next();
 });
 async function locked(req,fn){
 const c=await pool.connect();
 try{await c.query('BEGIN');
 const id=req.communityMember.id;
 const m=await c.query("SELECT id,role FROM community_members WHERE id=$1 AND status='active' AND email_verified_at IS NOT NULL FOR UPDATE",[id]);
 if(!m.rowCount){await c.query('ROLLBACK');return null;}
 const result=await fn(c,id,m.rows[0]);await c.query('COMMIT');return result;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }
 async function config(c){const r=await c.query('SELECT key,points FROM community_reward_config');return Object.fromEntries(r.rows.map(x=>[x.key,x.points]));}
 async function award(c,id,key,points){
 if(!points)return 0;
 const r=await c.query('INSERT INTO community_points(member_id,event_key,points) VALUES($1,$2,$3) ON CONFLICT(member_id,event_key) DO NOTHING RETURNING id',[id,key,points]);return r.rowCount?points:0;
 }
 async function activity(c,id){
 const r=await c.query(`SELECT to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
 to_char(date_trunc('week',now() AT TIME ZONE 'UTC'),'YYYY-MM-DD') AS week,
 ARRAY(SELECT substring(event_key from 7) FROM community_points WHERE member_id=$1 AND event_key ~ '^daily:[0-9]{4}-[0-9]{2}-[0-9]{2}$' ORDER BY event_key DESC LIMIT 366) AS days`,[id]);
 const {day,week,days}=r.rows[0];const set=new Set(days);let streak=0;
 let cursor=new Date(day+'T00:00:00Z');if(!set.has(day))cursor.setUTCDate(cursor.getUTCDate()-1);
 while(set.has(cursor.toISOString().slice(0,10))&&streak<366){streak++;cursor.setUTCDate(cursor.getUTCDate()-1);}
 return {day,week,streak,checkedIn:set.has(day),weekDays:days.filter(d=>d>=week&&d<=day).length};
 }
 router.post(['/daily-check-in','/reward-check-in'],session,guard,wrap(async(req,res)=>{
 const result=await locked(req,async(c,id)=>{
 const cfg=await config(c),a=await activity(c,id);
 const daily=await award(c,id,'daily:'+a.day,cfg.daily);
 const after=await activity(c,id);
 const bonus=daily&&after.streak>0&&after.streak%7===0&&after.streak<366?await award(c,id,'streak:'+a.day,cfg.streak):0;
 return {awarded:daily+bonus,daily,bonus,streak:after.streak};
 });if(!result)return res.sendStatus(401);res.json(result);
 }));
 router.get('/rewards',session,wrap(async(req,res)=>{
 const id=req.communityMember.id,a=await activity(pool,id),cfg=await config(pool);
 const r=await pool.query('SELECT COALESCE(sum(points),0) AS points FROM community_points WHERE member_id=$1',[id]);
 const points=Number(r.rows[0].points);
 const claimed=await pool.query('SELECT event_key FROM community_points WHERE member_id=$1 AND event_key=ANY($2::text[])',[id,['challenge:daily:'+a.day,'challenge:weekly:'+a.week]]);
 const keys=new Set(claimed.rows.map(x=>x.event_key));
 res.json({...a,points,config:cfg,level:points>=5000?'Platinum':points>=1000?'Gold':points>=250?'Silver':'Bronze',badges:[...(a.streak>=7?['7-day streak']:[]),...(points>=1000?['1000 points']:[])],challenges:[{id:'daily',ready:a.checkedIn,claimed:keys.has('challenge:daily:'+a.day),points:cfg.daily_challenge},{id:'weekly',ready:a.weekDays>=5,claimed:keys.has('challenge:weekly:'+a.week),points:cfg.weekly_challenge}]});
 }));
 router.post('/challenge',session,guard,wrap(async(req,res)=>{
 const kind=req.body?.kind;if(!['daily','weekly'].includes(kind))return res.sendStatus(400);
 const result=await locked(req,async(c,id)=>{const a=await activity(c,id),cfg=await config(c);if(kind==='daily'?!a.checkedIn:a.weekDays<5)return {eligible:false,awarded:0};if(!cfg[kind+'_challenge'])return {eligible:true,awarded:0,disabled:true};return {eligible:true,awarded:await award(c,id,'challenge:'+kind+':'+(kind==='daily'?a.day:a.week),cfg[kind+'_challenge'])};});
 if(!result)return res.sendStatus(401);res.json(result);
 }));
 router.post('/referral-reward',session,guard,wrap(async(req,res)=>{
 const result=await locked(req,async(c,id)=>{
 const cfg=await config(c);
 const r=await c.query(`SELECT r.referred_id FROM community_referrals r JOIN community_members m ON m.id=r.referred_id
 WHERE r.referrer_id=$1 AND m.status='active' AND m.email_verified_at<=now()-interval '7 days'
 AND (SELECT count(*) FROM community_points p WHERE p.member_id=m.id AND p.event_key ~ '^daily:[0-9]{4}-[0-9]{2}-[0-9]{2}
 AND NOT EXISTS(SELECT 1 FROM community_points p WHERE p.member_id=$1 AND p.event_key='referral:'||r.referred_id::text)
 ORDER BY r.created_at LIMIT 20`,[id]);
 let awarded=0;for(const row of r.rows)awarded+=await award(c,id,'referral:'+row.referred_id,cfg.referral);return {awarded};
 });if(!result)return res.sendStatus(401);res.json(result);
 }));
 router.get('/points-history',session,wrap(async(req,res)=>{
 const before=req.query.before;if(before!==undefined&&(typeof before!=='string'||!/^\d{1,18}$/.test(before)))return res.sendStatus(400);
 const r=await pool.query('SELECT id,CASE WHEN event_key LIKE 'referral:%' THEN 'referral' ELSE event_key END AS event_key,points,created_at FROM community_points WHERE member_id=$1 AND ($2::bigint IS NULL OR id<$2) ORDER BY id DESC LIMIT 50',[req.communityMember.id,before||null]);res.json({items:r.rows,next:r.rows.length===50?r.rows[49].id:null});
 }));
 router.get('/leaderboard',session,wrap(async(req,res)=>{
 const r=await pool.query(`WITH scores AS (SELECT m.id,COALESCE(sum(p.points),0) points FROM community_members m LEFT JOIN community_points p ON p.member_id=m.id WHERE m.status='active' AND m.email_verified_at IS NOT NULL GROUP BY m.id)
 SELECT 'Member-'||left(md5(id::text),10) AS alias,points,RANK() OVER(ORDER BY points DESC) AS rank FROM scores ORDER BY points DESC,id LIMIT 50`);res.json({items:r.rows});
 }));
 router.get('/admin/rewards',session,admin,wrap(async(req,res)=>res.json(await config(pool))));
 router.post('/admin/rewards',session,admin,guard,wrap(async(req,res)=>{
 const {key,points}=req.body||{};if(!['daily','streak','daily_challenge','weekly_challenge','referral'].includes(key)||!Number.isInteger(points)||points<0||points>1000||key==='daily'&&points===0)return res.sendStatus(400);
 const result=await locked(req,async(c,id,m)=>{if(m.role!=='admin')return {denied:true};const r=await c.query('SELECT points FROM community_reward_config WHERE key=$1 FOR UPDATE',[key]);await c.query('UPDATE community_reward_config SET points=$2,updated_at=now() WHERE key=$1',[key,points]);await c.query('INSERT INTO community_reward_audit(admin_id,key,old_points,new_points) VALUES($1,$2,$3,$4)',[id,key,r.rows[0].points,points]);return {success:true};});
 if(!result)return res.sendStatus(401);if(result.denied)return res.sendStatus(403);res.json(result);
 }));
}
module.exports={mountRewards};
 AND p.created_at>=m.email_verified_at)>=3
 AND NOT EXISTS(SELECT 1 FROM community_points p WHERE p.member_id=$1 AND p.event_key='referral:'||r.referred_id::text)
 ORDER BY r.created_at LIMIT 20`,[id]);
 let awarded=0;for(const row of r.rows)awarded+=await award(c,id,'referral:'+row.referred_id,cfg.referral);return {awarded};
 });if(!result)return res.sendStatus(401);res.json(result);
 }));
 router.get('/points-history',session,wrap(async(req,res)=>{
 const before=req.query.before;if(before!==undefined&&(typeof before!=='string'||!/^\d{1,18}$/.test(before)))return res.sendStatus(400);
 const r=await pool.query('SELECT id,event_key,points,created_at FROM community_points WHERE member_id=$1 AND ($2::bigint IS NULL OR id<$2) ORDER BY id DESC LIMIT 50',[req.communityMember.id,before||null]);res.json({items:r.rows,next:r.rows.length===50?r.rows[49].id:null});
 }));
 router.get('/leaderboard',session,wrap(async(req,res)=>{
 const r=await pool.query(`WITH scores AS (SELECT m.id,COALESCE(sum(p.points),0) points FROM community_members m LEFT JOIN community_points p ON p.member_id=m.id WHERE m.status='active' AND m.email_verified_at IS NOT NULL GROUP BY m.id)
 SELECT 'Member-'||left(md5(id::text),10) AS alias,points,RANK() OVER(ORDER BY points DESC) AS rank FROM scores ORDER BY points DESC,id LIMIT 50`);res.json({items:r.rows});
 }));
 router.get('/admin/rewards',session,admin,wrap(async(req,res)=>res.json(await config(pool))));
 router.post('/admin/rewards',session,admin,guard,wrap(async(req,res)=>{
 const {key,points}=req.body||{};if(!['daily','streak','daily_challenge','weekly_challenge','referral'].includes(key)||!Number.isInteger(points)||points<0||points>1000||key==='daily'&&points===0)return res.sendStatus(400);
 const result=await locked(req,async(c,id,m)=>{if(m.role!=='admin')return {denied:true};const r=await c.query('SELECT points FROM community_reward_config WHERE key=$1 FOR UPDATE',[key]);await c.query('UPDATE community_reward_config SET points=$2,updated_at=now() WHERE key=$1',[key,points]);await c.query('INSERT INTO community_reward_audit(admin_id,key,old_points,new_points) VALUES($1,$2,$3,$4)',[id,key,r.rows[0].points,points]);return {success:true};});
 if(!result)return res.sendStatus(401);if(result.denied)return res.sendStatus(403);res.json(result);
 }));
}
module.exports={mountRewards};
