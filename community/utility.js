// External education links only. No student identity, wallet, or activity data crosses the boundary.
const services=Object.freeze([{id:'kunju',name:'Kunju AI',url:'https://wa.me/arivonlearning'},{id:'maths',name:'Maths Quest',url:'https://game.arivonlearning.com'}]);
function mountUtility(router,{pool,session,wrap}){
 router.get('/utility',session,wrap(async(req,res)=>{
 const r=await pool.query('SELECT service,count(*)::int AS launch_days FROM community_utility_events WHERE member_id=$1 GROUP BY service',[req.communityMember.id]);
 res.json({services:services.map(s=>({...s,launchDays:r.rows.find(x=>x.service===s.id)?.launch_days||0,sso:false,verifiedActivity:false,rewards:false})),notice:'Launch days count requested external links, not verified educational activity.'});
 }));
 router.post('/utility/launch',session,wrap(async(req,res)=>{
 const service=services.find(x=>x.id===req.body?.service);if(!service)return res.sendStatus(400);
 await pool.query("INSERT INTO community_utility_events(member_id,service,event_type) SELECT id,$2,'outbound_launch' FROM community_members WHERE id=$1 AND status='active' AND email_verified_at IS NOT NULL ON CONFLICT DO NOTHING",[req.communityMember.id,service.id]);
 res.json({url:service.url});
 }));
 router.get('/admin/utility',session,wrap(async(req,res)=>{
 if(req.communityMember.role!=='admin')return res.sendStatus(403);
 const r=await pool.query("SELECT service,count(*)::int AS launch_days,count(DISTINCT member_id)::int AS members FROM community_utility_events WHERE event_date >= (now() AT TIME ZONE 'UTC')::date-29 GROUP BY service");
 res.json({periodDays:30,metric:'Requested link launches, deduplicated per member/service/day',items:r.rows});
 }));
 // Fail closed until an approved adult-only provider supports independently verified activity and standards-based SSO.
 router.post(['/utility/sso','/utility/verified-activity'],session,(req,res)=>res.status(503).json({error:'Provider integration not configured'}));
}
module.exports={mountUtility};
