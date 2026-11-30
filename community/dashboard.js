// Authenticated member features. Points are non-transferable, not URU tokens.
function mountDashboard(router,{pool,session,wrap}){
 router.get('/dashboard',session,wrap(async(req,res)=>{
 const id=req.communityMember.id;
 const r=await pool.query(`WITH scores AS (
 SELECT m.id,COALESCE(SUM(p.points),0) AS points FROM community_members m
 LEFT JOIN community_points p ON p.member_id=m.id WHERE m.status='active' AND m.email_verified_at IS NOT NULL GROUP BY m.id
 ), ranks AS (SELECT id,points,RANK() OVER(ORDER BY points DESC) AS rank,COUNT(*) OVER() AS members FROM scores)
 SELECT r.points,r.rank,r.members,m.display_name,m.created_at,
 EXISTS(SELECT 1 FROM community_points WHERE member_id=$1 AND event_key='daily:'||to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD')) AS checked_in,
 (SELECT count(*) FROM community_referrals WHERE referrer_id=$1) AS referrals,
 EXISTS(SELECT 1 FROM community_referrals WHERE referred_id=$1) AS referred
 FROM ranks r JOIN community_members m ON m.id=r.id WHERE r.id=$1`,[id]);
 if(!r.rowCount)return res.sendStatus(401);
 const d=r.rows[0];
 res.json({uruId:'URU-'+id.toUpperCase(),name:d.display_name,joinedAt:d.created_at,points:d.points,rank:d.rank,members:d.members,checkedIn:d.checked_in,referrals:d.referrals,referred:d.referred,referralCode:id});
 }));
 router.post('/daily-check-in',session,wrap(async(req,res)=>{
 const r=await pool.query(`INSERT INTO community_points(member_id,event_key,points)
 SELECT id,'daily:'||to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD'),50 FROM community_members WHERE id=$1 AND status='active' AND email_verified_at IS NOT NULL
 ON CONFLICT(member_id,event_key) DO NOTHING RETURNING id`,[req.communityMember.id]);
 res.json({awarded:r.rowCount?50:0});
 }));
 router.post('/profile',session,wrap(async(req,res)=>{
 const name=req.body?.name;
 if(typeof name!=='string'||!name.trim()||name.trim().length>80)return res.sendStatus(400);
 await pool.query("UPDATE community_members SET display_name=$2 WHERE id=$1 AND status='active'",[req.communityMember.id,name.trim()]);
 res.json({success:true});
 }));
 router.post('/referral',session,wrap(async(req,res)=>{
 const code=req.body?.code;
 if(typeof code!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)||code.toLowerCase()===req.communityMember.id)return res.sendStatus(400);
 const r=await pool.query(`INSERT INTO community_referrals(referred_id,referrer_id)
 SELECT a.id,b.id FROM community_members a,community_members b WHERE a.id=$1 AND b.id=$2 AND a.status='active' AND b.status='active' AND a.email_verified_at IS NOT NULL AND b.email_verified_at IS NOT NULL AND b.created_at<a.created_at
 ON CONFLICT(referred_id) DO NOTHING RETURNING referred_id`,[req.communityMember.id,code]);
 if(!r.rowCount)return res.sendStatus(409);
 res.json({success:true});
 }));
}
module.exports={mountDashboard};
