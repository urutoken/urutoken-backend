// Allowlisted destinations only; education and financial services remain separate.
const services=Object.freeze([
 {id:'kunju',name:'Kunju AI',category:'education',url:'https://wa.me/arivonlearning'},
 {id:'maths',name:'Maths Quest',category:'education',url:'https://game.arivonlearning.com'},
 {id:'radar',name:'URU Radar',category:'adult_finance'},
 {id:'retail',name:'Retail Rewards',category:'commerce'},
 {id:'marketplace',name:'Ecosystem Marketplace',category:'commerce'},
 {id:'partners',name:'Partner Services',category:'commerce'}
]);
function mountUtility(router,{pool,session,wrap}){
 async function catalog(c=pool){const r=await c.query('SELECT service,status FROM community_utility_catalog');return services.map(({url,...s})=>({...s,status:r.rows.find(x=>x.service===s.id)?.status||'disabled',canActivate:!!url}));}
 router.get('/utility',session,wrap(async(req,res)=>{
 const r=await pool.query('SELECT service,count(*)::int AS launch_days FROM community_utility_events WHERE member_id=$1 GROUP BY service',[req.communityMember.id]);
 res.json({services:(await catalog()).map(s=>({...s,launchDays:r.rows.find(x=>x.service===s.id)?.launch_days||0,sso:false,verifiedActivity:false,rewards:false})),notice:'Launch days count requested external links, not verified educational activity.'});
 }));
 router.post('/utility/launch',session,wrap(async(req,res)=>{
 const service=services.find(x=>x.id===req.body?.service);if(!service)return res.sendStatus(400);
 if(!service.url)return res.sendStatus(503);
 const c=await pool.connect();
 try{await c.query('BEGIN');
 const r=await c.query('SELECT status FROM community_utility_catalog WHERE service=$1 FOR SHARE',[service.id]);
 if(r.rows[0]?.status!=='available'){await c.query('ROLLBACK');return res.sendStatus(503);}
 await c.query("INSERT INTO community_utility_events(member_id,service,event_type) SELECT id,$2,'outbound_launch' FROM community_members WHERE id=$1 AND status='active' AND email_verified_at IS NOT NULL ON CONFLICT DO NOTHING",[req.communityMember.id,service.id]);
 await c.query('COMMIT');res.json({url:service.url});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
 router.get('/admin/utility',session,wrap(async(req,res)=>{
 if(req.communityMember.role!=='admin')return res.sendStatus(403);
 const r=await pool.query("SELECT service,count(*)::int AS launch_days,count(DISTINCT member_id)::int AS members FROM community_utility_events WHERE event_date >= (now() AT TIME ZONE 'UTC')::date-29 GROUP BY service");
 const history=await pool.query("SELECT detail,created_at FROM community_admin_audit WHERE action='utility_status' ORDER BY id DESC LIMIT 20");
 res.json({periodDays:30,metric:'Requested link launches, deduplicated per member/service/day',items:r.rows,services:await catalog(),history:history.rows});
 }));
 router.post('/admin/utility/status',session,wrap(async(req,res)=>{
 if(req.communityMember.role!=='admin')return res.sendStatus(403);
 const {service,status,reason}=req.body||{};const s=services.find(x=>x.id===service);
 if(!s||!['available','coming_soon','disabled'].includes(status)||typeof reason!=='string'||!reason.trim()||reason.length>300||(!s.url&&status==='available'))return res.sendStatus(400);
 const c=await pool.connect();
 try{await c.query('BEGIN');
 const actor=await c.query("SELECT id FROM community_members WHERE id=$1 AND role='admin' AND status='active' AND email_verified_at IS NOT NULL FOR SHARE",[req.communityMember.id]);
 if(!actor.rowCount){await c.query('ROLLBACK');return res.sendStatus(403);}
 const old=await c.query('SELECT status FROM community_utility_catalog WHERE service=$1 FOR UPDATE',[service]);
 if(!old.rowCount){await c.query('ROLLBACK');return res.sendStatus(503);}
 if(old.rows[0].status!==status){await c.query('UPDATE community_utility_catalog SET status=$2 WHERE service=$1',[service,status]);
 await c.query("INSERT INTO community_admin_audit(admin_id,action,detail) VALUES($1,'utility_status',$2)",[req.communityMember.id,JSON.stringify({service,previous:old.rows[0].status,status,reason:reason.trim()})]);}
 await c.query('COMMIT');res.json({service,status});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
 router.post(['/utility/sso','/utility/verified-activity'],session,(req,res)=>res.status(503).json({error:'Provider integration not configured'}));
}
module.exports={mountUtility};
