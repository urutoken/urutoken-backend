const {randomBytes}=require('node:crypto');
const {ethers}=require('ethers');
function mountWallet(router,{pool,session,wrap,origin}){
 const address=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{40}$/.test(x)&&ethers.isAddress(x)?x.toLowerCase():null;
 const exact=(b,keys)=>b&&Object.keys(b).sort().join(',')===keys;
 router.get('/wallet',session,wrap(async(req,res)=>{
 const r=await pool.query('SELECT wallet,verified_at FROM community_wallet_links WHERE member_id=$1',[req.communityMember.id]);
 res.json({link:r.rows[0]||null,presaleEligible:false,historyAvailable:false});
 }));
 router.get('/wallet/purchases',session,wrap(async(req,res)=>{
 if(Object.keys(req.query).some(k=>k!=='before'))return res.sendStatus(400);
 const before=req.query.before;
 if(before!==undefined&&(typeof before!=='string'||!/^0x[0-9a-f]{64}$/.test(before)))return res.sendStatus(400);
 // Recheck session, active membership and wallet link in the same statement as the private read.
 const result=await pool.query(`WITH owner AS (
 SELECT l.wallet FROM community_wallet_links l JOIN community_members m ON m.id=l.member_id
 JOIN community_sessions s ON s.member_id=m.id
 WHERE m.id=$1 AND s.token_hash=$2 AND s.expires_at>now() AND m.status='active' AND m.email_verified_at IS NOT NULL
 ), cursor_row AS (SELECT p.purchased_at,p.tx_hash FROM community_verified_purchases p JOIN owner o ON o.wallet=p.wallet WHERE p.tx_hash=$3),
 page AS (SELECT p.tx_hash,p.currency,p.amount::text,p.tokens::text,p.purchased_at FROM community_verified_purchases p JOIN owner o ON o.wallet=p.wallet
 WHERE $3::text IS NULL OR (p.purchased_at,p.tx_hash)<(SELECT purchased_at,tx_hash FROM cursor_row)
 ORDER BY p.purchased_at DESC,p.tx_hash DESC LIMIT 51)
 SELECT EXISTS(SELECT 1 FROM owner) AS linked, EXISTS(SELECT 1 FROM cursor_row) AS cursor_valid,
 COALESCE((SELECT json_agg(page ORDER BY purchased_at DESC,tx_hash DESC) FROM page),'[]'::json) AS items`,[req.communityMember.id,req.sessionHash,before||null]);
 const row=result.rows[0];if(!row.linked)return res.sendStatus(403);
 if(before&&!row.cursor_valid)return res.sendStatus(400);
 const items=row.items.slice(0,50);
 res.json({items,next:row.items.length>50?items.at(-1).tx_hash:null,scope:'verified-records-only',presaleEligible:false});
 }));
 router.post('/wallet/challenge',session,wrap(async(req,res)=>{
 const wallet=address(req.body?.wallet);if(!wallet||wallet===ethers.ZeroAddress||!exact(req.body,'wallet'))return res.sendStatus(400);
 if((await pool.query('SELECT 1 FROM community_wallet_links WHERE member_id=$1',[req.communityMember.id])).rowCount)return res.sendStatus(409);
 const nonce=randomBytes(32).toString('hex'),expires=new Date(Date.now()+300000).toISOString(),id=req.communityMember.id;
 const message=['URU wallet ownership verification',origin,'Ethereum chain ID: 1','Account: URU-'+id.toUpperCase(),'Wallet: '+wallet,'Nonce: '+nonce,'Expires: '+expires,'Purpose: link wallet only. No transaction, payment or token approval.'].join('\n');
 await pool.query('INSERT INTO community_wallet_challenges(member_id,session_hash,wallet,nonce,message,expires_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(member_id) DO UPDATE SET session_hash=EXCLUDED.session_hash,wallet=EXCLUDED.wallet,nonce=EXCLUDED.nonce,message=EXCLUDED.message,expires_at=EXCLUDED.expires_at',[id,req.sessionHash,wallet,nonce,message,expires]);
 res.json({nonce,message,expires});
 }));
 router.post('/wallet/verify',session,wrap(async(req,res)=>{
 const {nonce,signature}=req.body||{};if(!exact(req.body,'nonce,signature')||typeof nonce!=='string'||!/^[0-9a-f]{64}$/.test(nonce)||typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))return res.sendStatus(400);
 const id=req.communityMember.id,c=await pool.connect();
 try{
 await c.query('BEGIN');
 const m=await c.query("SELECT id FROM community_members WHERE id=$1 AND status='active' AND email_verified_at IS NOT NULL FOR UPDATE",[id]);
 const active=await c.query('SELECT 1 FROM community_sessions WHERE token_hash=$1 AND member_id=$2 AND expires_at>now() FOR UPDATE',[req.sessionHash,id]);
 if(!m.rowCount||!active.rowCount){await c.query('ROLLBACK');return res.sendStatus(401);}
 const r=await c.query('DELETE FROM community_wallet_challenges WHERE member_id=$1 AND session_hash=$2 AND nonce=$3 AND expires_at>now() RETURNING wallet,message',[id,req.sessionHash,nonce]);
 if(!r.rowCount){await c.query('ROLLBACK');return res.sendStatus(409);}
 const {wallet,message}=r.rows[0];let signer;try{signer=ethers.verifyMessage(message,signature).toLowerCase();}catch{}
 if(signer!==wallet){await c.query('COMMIT');return res.sendStatus(400);}
 const link=await c.query('INSERT INTO community_wallet_links(member_id,wallet) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING wallet',[id,wallet]);
 await c.query('COMMIT');if(!link.rowCount)return res.sendStatus(409);
 res.json({wallet,presaleEligible:false,historyAvailable:false});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
 router.post('/wallet/unlink',session,wrap(async(req,res)=>{
 if(!exact(req.body,'password'))return res.sendStatus(400);
 const {validPassword,passwordMatches}=require('./auth');
 if(!validPassword(req.body.password))return res.sendStatus(400);
 const id=req.communityMember.id,c=await pool.connect();
 try{
 await c.query('BEGIN');
 const m=await c.query("SELECT password_hash FROM community_members WHERE id=$1 AND status='active' FOR UPDATE",[id]);
 if(!m.rowCount||!await passwordMatches(req.body.password,m.rows[0].password_hash)){await c.query('ROLLBACK');return res.sendStatus(403);}
 const active=await c.query('SELECT 1 FROM community_sessions WHERE token_hash=$1 AND member_id=$2 AND expires_at>now() FOR UPDATE',[req.sessionHash,id]);
 if(!active.rowCount){await c.query('ROLLBACK');return res.sendStatus(401);}
 await c.query('DELETE FROM community_wallet_challenges WHERE member_id=$1',[id]);
 await c.query('DELETE FROM community_wallet_links WHERE member_id=$1',[id]);
 await c.query('COMMIT');res.json({success:true});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }));
}
module.exports={mountWallet};
