const test=require('node:test');
const assert=require('node:assert/strict');
const {provisionFounder}=require('./founder-provision');
const {totp,decryptSecret}=require('./admin-mfa');
const secret=Buffer.alloc(20,7),key=Buffer.alloc(32,9),now=1700000000000;
const otp=totp(secret,BigInt(Math.floor(now/30000)));
const id='00000000-0000-4000-8000-000000000001';
function fixture(role='member',fail=false){
 const calls=[];
 const c={async query(sql,args){calls.push([sql,args]);if(sql.startsWith('SELECT'))return {rowCount:1,rows:[{id,role}]};if(fail&&sql.startsWith('UPDATE'))throw Error('synthetic failure');return {rowCount:1};},release(){}};
 return {calls,pool:{async connect(){return c;}}};
}
test('confirmed founder promotion encrypts secret and revokes sessions',async()=>{
 const {pool,calls}=fixture();
 await provisionFounder(pool,{secret,key,otp,now});
 const insert=calls.find(([s])=>s.startsWith('INSERT INTO community_admin_mfa'));
 assert.deepEqual(decryptSecret(insert[1][1],key,id),secret);
 assert.ok(calls.some(([s])=>s.startsWith('DELETE FROM community_sessions')));
 assert.equal(calls.at(-1)[0],'COMMIT');
});
test('incorrect OTP performs no database operations',async()=>{
 const {pool,calls}=fixture();
 await assert.rejects(provisionFounder(pool,{secret,key,otp:'invalid',now}));
 assert.equal(calls.length,0);
});
test('existing admin cannot be silently reprovisioned',async()=>{
 const {pool,calls}=fixture('admin');
 await assert.rejects(provisionFounder(pool,{secret,key,otp,now}));
 assert.equal(calls.at(-1)[0],'ROLLBACK');
});
test('database failure rolls back promotion',async()=>{
 const {pool,calls}=fixture('member',true);
 await assert.rejects(provisionFounder(pool,{secret,key,otp,now}));
 assert.equal(calls.at(-1)[0],'ROLLBACK');
});
