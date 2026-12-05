// Development-only workflow. No identity documents, DOB, country or provider data collected.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function eligibility(){return {eligible:false,identity:'unverified',age:'unverified',country:'policy_not_configured',aml:'not_screened',sanctions:'not_screened',provider:'disabled',reason:'Presale compliance not operational'};}
function mountCompliance(router,{pool,session,wrap}){
 const admin=(req,res,next)=>req.communityMember.role==='admin'?next():res.sendStatus(403);
 router.get('/compliance',session,wrap(async(req,res)=>{
 const r=await pool.query('SELECT status,updated_at FROM community_compliance WHERE member_id=$1',[req.communityMember.id]);
 res.json({request:r.rows[0]||null,...eligibility()});
 }));
 router.post('/compliance/request',session,wrap(async(req,res)=>{
 if(!req.body||Object.keys(req.body).length!==1||req.body.adultAcknowledgement!==true)return res.sendStatus(400);
 const id=req.communityMember.id;
 await pool.query(`WITH changed AS (INSERT INTO community_compliance(member_id) VALUES($1) ON CONFLICT(member_id) DO NOTHING RETURNING member_id)
 INSERT INTO community_compliance_audit(actor_id,member_id,action) SELECT $1,member_id,'request' FROM changed`,[id]);
 res.json(eligibility());
 }));
 router.post('/compliance/withdraw',session,wrap(async(req,res)=>{
 if(Object.keys(req.body||{}).length)return res.sendStatus(400);
 await pool.query(`WITH changed AS (UPDATE community_compliance SET status='withdrawn',updated_at=now() WHERE member_id=$1 AND status<>'withdrawn' RETURNING member_id)
 INSERT INTO community_compliance_audit(actor_id,member_id,action) SELECT $1,member_id,'withdraw' FROM changed`,[req.communityMember.id]);res.json(eligibility());
 }));
 router.get('/admin/compliance',session,admin,wrap(async(req,res)=>{
 const r=await pool.query("SELECT member_id,status,updated_at FROM community_compliance ORDER BY updated_at DESC LIMIT 100");
 const audit=await pool.query("SELECT actor_id,member_id,action,created_at FROM community_compliance_audit ORDER BY id DESC LIMIT 100");
 res.json({items:r.rows,audit:audit.rows,...eligibility()});
 }));
 router.post('/admin/compliance/review',session,admin,wrap(async(req,res)=>{
 const {memberId,decision}=req.body||{};
 if(Object.keys(req.body||{}).length!==2||typeof memberId!=='string'||!uuid.test(memberId)||!['reject','reopen'].includes(decision)||memberId.toLowerCase()===req.communityMember.id.toLowerCase())return res.sendStatus(400);
 const r=await pool.query(`WITH actor AS (SELECT id FROM community_members WHERE id=$1 AND role='admin' AND status='active' AND email_verified_at IS NOT NULL FOR UPDATE),
 changed AS (UPDATE community_compliance SET status=$3,updated_at=now() WHERE member_id=$2 AND status=$4 AND EXISTS(SELECT 1 FROM actor) RETURNING member_id)
 INSERT INTO community_compliance_audit(actor_id,member_id,action) SELECT $1,member_id,$5 FROM changed RETURNING id`,[req.communityMember.id,memberId,decision==='reject'?'rejected':'pending',decision==='reject'?'pending':'rejected',decision]);
 if(!r.rowCount)return res.sendStatus(409);res.json(eligibility());
 }));
 router.post(['/compliance/provider','/admin/compliance/approve'],session,(req,res)=>res.status(503).json(eligibility()));
}
module.exports={mountCompliance,eligibility};
