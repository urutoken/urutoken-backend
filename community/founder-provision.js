'use strict';
const {encryptSecret,matchingCounter}=require('./admin-mfa');
const FOUNDER='contact@urutoken.com';
// Trusted operator only; never expose as an HTTP endpoint.
// Secret must be generated securely and confirmed on the owner's device first.
async function provisionFounder(pool,{secret,key,otp,now=Date.now()}){
 if(!Buffer.isBuffer(key)||key.length!==32||!Buffer.isBuffer(secret)||secret.length<20||secret.length>64)throw Error('Invalid MFA configuration');
 const counter=matchingCounter(secret,otp,now);
 if(counter===null)throw Error('MFA confirmation failed');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const r=await c.query("SELECT id,role FROM community_members WHERE email=$1 AND status='active' AND email_verified_at IS NOT NULL FOR UPDATE",[FOUNDER]);
  if(r.rowCount!==1||r.rows[0].role!=='member')throw Error('Verified unpromoted founder required');
  const id=r.rows[0].id;
  await c.query('INSERT INTO community_admin_mfa(member_id,encrypted_secret,last_counter) VALUES($1,$2,$3)',[id,encryptSecret(secret,key,id),counter.toString()]);
  await c.query("UPDATE community_members SET role='admin' WHERE id=$1",[id]);
  await c.query('DELETE FROM community_sessions WHERE member_id=$1',[id]);
  await c.query('DELETE FROM community_member_proofs WHERE member_id=$1',[id]);
  await c.query("INSERT INTO community_admin_audit(admin_id,action,target_id,detail) VALUES($1,'founder_provision',$1,'{}')",[id]);
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
module.exports={provisionFounder};
