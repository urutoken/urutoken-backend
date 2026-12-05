// Short-lived bearer proof of active community membership, not identity or KYC.
const {randomBytes,createHash}=require('node:crypto');
const QRCode=require('qrcode');
const hash=s=>createHash('sha256').update(s).digest('hex');
function mountMemberProof(router,{pool,session,wrap,verificationOrigin}){
 const origin=new URL(verificationOrigin);
 if(origin.origin!==verificationOrigin||!(origin.protocol==='https:'||verificationOrigin==='http://127.0.0.1:8765'))throw Error('Invalid member proof origin');
 router.post('/member-proof/issue',session,wrap(async(req,res)=>{
 const token=randomBytes(32).toString('hex'),url=origin.origin+'/community/member-proof#proof='+token;
 const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules;
 const r=await pool.query(`INSERT INTO community_member_proofs(member_id,token_hash,expires_at)
 SELECT id,$2,now()+interval '10 minutes' FROM community_members WHERE id=$1 AND status='active' AND email_verified_at IS NOT NULL
 ON CONFLICT(member_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,expires_at=EXCLUDED.expires_at RETURNING expires_at`,[req.communityMember.id,hash(token)]);
 if(!r.rowCount)return res.sendStatus(401);
 res.json({url,expiresAt:r.rows[0].expires_at,size:qr.size,modules:Array.from(qr.data)});
 }));
 router.post('/member-proof/revoke',session,wrap(async(req,res)=>{
 await pool.query('DELETE FROM community_member_proofs WHERE member_id=$1',[req.communityMember.id]);res.json({success:true});
 }));
 router.post('/member-proof/check',wrap(async(req,res)=>{
 const token=req.body?.proof;if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return res.json({valid:false});
 const r=await pool.query(`SELECT 1 FROM community_member_proofs p JOIN community_members m ON m.id=p.member_id
 WHERE p.token_hash=$1 AND p.expires_at>now() AND m.status='active' AND m.email_verified_at IS NOT NULL`,[hash(token)]);
 res.json({valid:r.rowCount===1});
 }));
}
module.exports={mountMemberProof};
