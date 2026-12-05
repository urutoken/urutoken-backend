// Community administration only; never touches token, purchase, or treasury tables.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const csvCell=v=>'"'+String(v??'').replace(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/,"'$&").replaceAll('"','""')+'"';
function mountAdmin(router,{pool,session,wrap}){
 const admin=(req,res,next)=>req.communityMember.role==='admin'?next():res.sendStatus(403);
 const audit=(c,id,action,target,detail)=>c.query('INSERT INTO community_admin_audit(admin_id,action,target_id,detail) VALUES($1,$2,$3,$4)',[id,action,target,JSON.stringify(detail)]);
 async function mutate(req,res,fn){
 const c=await pool.connect();try{await c.query('BEGIN');
 const actor=await c.query("SELECT id FROM community_members WHERE id=$1 AND role='admin' AND status='active' AND email_verified_at IS NOT NULL FOR UPDATE",[req.communityMember.id]);
 if(!actor.rowCount){await c.query('ROLLBACK');return res.sendStatus(403);}
 const result=await fn(c,req.communityMember.id);await c.query('COMMIT');return res.status(result.status||200).json(result.data||{success:true});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }
 const statsSql=`SELECT count(*) AS total,count(*) FILTER(WHERE status='active' AND email_verified_at IS NOT NULL) AS verified_active,count(*) FILTER(WHERE status='pending') AS pending,count(*) FILTER(WHERE status='suspended') AS suspended,
 count(*) FILTER(WHERE created_at>=now()-interval '1 day') AS registrations_24h,
 count(*) FILTER(WHERE created_at>=now()-interval '7 days') AS registrations_7d,
 count(*) FILTER(WHERE created_at>=now()-interval '30 days') AS registrations_30d,
 (SELECT count(DISTINCT p.member_id) FROM community_points p JOIN community_members m ON m.id=p.member_id WHERE m.status='active' AND p.event_key LIKE 'daily:%' AND p.created_at>=now()-interval '7 days') AS engaged_7d,
 (SELECT count(*) FROM community_referrals) AS referrals,
 (SELECT COALESCE(sum(points),0) FROM community_points) AS issued_points,
 (SELECT count(*) FROM community_points WHERE event_key LIKE 'referral:%') AS rewarded_referrals FROM community_members`;
 router.get('/admin/analytics',session,admin,wrap(async(req,res)=>{
 const [stats,growth]=await Promise.all([pool.query(statsSql),pool.query(`SELECT to_char(g.day_start,'YYYY-MM-DD') AS "day", (SELECT count(*) FROM community_members WHERE created_at >= (g.day_start AT TIME ZONE 'UTC') AND created_at < ((g.day_start + interval '1 day') AT TIME ZONE 'UTC')) AS registrations FROM generate_series(date_trunc('day',now() AT TIME ZONE 'UTC')-interval '29 days',date_trunc('day',now() AT TIME ZONE 'UTC'),interval '1 day') AS g(day_start) ORDER BY g.day_start`)]);
 res.json({stats:stats.rows[0],growth:growth.rows});
 }));
 router.get('/admin/members',session,admin,wrap(async(req,res)=>{
 const q=req.query.q??'',status=req.query.status??'all',offset=Number(req.query.offset??0);
 if(typeof q!=='string'||q.length>100||!['all','active','pending','suspended'].includes(status)||!Number.isSafeInteger(offset)||offset<0||offset>100000)return res.sendStatus(400);
 const r=await pool.query(`SELECT m.id,m.display_name,m.email,m.role,m.status,m.created_at,m.email_verified_at,
 (SELECT COALESCE(sum(points),0) FROM community_points WHERE member_id=m.id) points,
 (SELECT count(*) FROM community_referrals WHERE referrer_id=m.id) referrals,
 EXISTS(SELECT 1 FROM community_auth_limits WHERE key='reward:'||m.id::text AND hits>20 AND expires_at>now()) AS rate_limit_flag
 FROM community_members m WHERE ($1='' OR strpos(lower(m.email),lower($1))>0 OR strpos(lower(m.display_name),lower($1))>0 OR m.id::text=$1)
 AND ($2='all' OR m.status=$2) ORDER BY m.created_at DESC,m.id LIMIT 51 OFFSET $3`,[q,status,offset]);
 res.json({items:r.rows.slice(0,50),next:r.rows.length>50?offset+50:null});
 }));
 router.post('/admin/member-status',session,admin,wrap(async(req,res)=>{
 const {id,status,reason}=req.body||{};if(typeof id!=='string'||!uuid.test(id)||!['active','suspended'].includes(status)||typeof reason!=='string'||!reason.trim()||reason.length>300)return res.sendStatus(400);
 return mutate(req,res,async(c,actor)=>{
 const r=await c.query('SELECT id,role,status,email_verified_at FROM community_members WHERE id=$1 FOR UPDATE',[id]);const m=r.rows[0];
 if(!m)return {status:404};if(m.role==='admin'||m.id===actor||!m.email_verified_at||m.status==='pending')return {status:403};
 if(m.status===status)return {data:{success:true,changed:false}};
 await c.query('UPDATE community_members SET status=$2 WHERE id=$1',[id,status]);
 await c.query('DELETE FROM community_sessions WHERE member_id=$1',[id]);
 await c.query('DELETE FROM community_auth_tokens WHERE member_id=$1',[id]);
 await c.query('DELETE FROM community_member_proofs WHERE member_id=$1',[id]);
 await audit(c,actor,'member_status',id,{old:m.status,new:status,reason:reason.trim()});return {data:{success:true,changed:true}};
 });
 }));
 router.get('/announcements',session,wrap(async(req,res)=>{const r=await pool.query('SELECT id,title,body,published_at FROM community_announcements WHERE archived_at IS NULL ORDER BY id DESC LIMIT 30');res.json({items:r.rows});}));
 router.post('/admin/announcements',session,admin,wrap(async(req,res)=>{
 const {title,body}=req.body||{};if(typeof title!=='string'||typeof body!=='string'||!title.trim()||!body.trim()||title.length>120||body.length>2000)return res.sendStatus(400);
 return mutate(req,res,async(c,actor)=>{const r=await c.query('INSERT INTO community_announcements(title,body,author_id) VALUES($1,$2,$3) RETURNING id',[title.trim(),body.trim(),actor]);await audit(c,actor,'announcement_publish',null,{id:r.rows[0].id});return {data:{success:true,id:r.rows[0].id}};});
 }));
 router.post('/admin/announcement-archive',session,admin,wrap(async(req,res)=>{
 const id=req.body?.id;if(typeof id!=='string'||!/^\d{1,18}$/.test(id))return res.sendStatus(400);
 return mutate(req,res,async(c,actor)=>{const r=await c.query('UPDATE community_announcements SET archived_at=now() WHERE id=$1 AND archived_at IS NULL RETURNING id',[id]);if(!r.rowCount)return {status:404};await audit(c,actor,'announcement_archive',null,{id});return {};});
 }));
 router.get('/admin/audit',session,admin,wrap(async(req,res)=>{
 const r=await pool.query('SELECT id,admin_id,action,target_id,detail,created_at FROM community_admin_audit ORDER BY id DESC LIMIT 100');
 const rewards=await pool.query('SELECT id,admin_id,key,old_points,new_points,created_at FROM community_reward_audit ORDER BY id DESC LIMIT 100');res.json({items:r.rows,rewards:rewards.rows});
 }));
 router.post('/admin/export',session,admin,wrap(async(req,res)=>{
 const c=await pool.connect();try{await c.query('BEGIN');const actor=req.communityMember.id;
 const a=await c.query("SELECT id FROM community_members WHERE id=$1 AND role='admin' AND status='active' AND email_verified_at IS NOT NULL FOR UPDATE",[actor]);if(!a.rowCount){await c.query('ROLLBACK');return res.sendStatus(403);}
 const r=await c.query('SELECT id,display_name,status,role,created_at FROM community_members ORDER BY created_at DESC,id LIMIT 10001');
 if(r.rows.length>10000){await c.query('ROLLBACK');return res.status(409).json({error:'Export exceeds 10000 rows'});}
 const csv=['id,name,status,role,created_at',...r.rows.map(m=>[m.id,m.display_name,m.status,m.role,m.created_at.toISOString()].map(csvCell).join(','))].join('\r\n');
 await audit(c,actor,'member_export',null,{rows:r.rows.length});await c.query('COMMIT');res.json({csv,rows:r.rows.length});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
}
module.exports={mountAdmin,csvCell};
