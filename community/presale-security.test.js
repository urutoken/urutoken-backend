const test=require('node:test');const assert=require('node:assert/strict');const {verifyPurchase,savePurchase,iface}=require('./presale-security');
const wallet='0x1111111111111111111111111111111111111111',sale='0x2222222222222222222222222222222222222222',zero='0x0000000000000000000000000000000000000000',hash='0x'+'ab'.repeat(32),blockHash='0x'+'cd'.repeat(32);
const input={wallet,tx_hash:hash};
function mock(overrides={},asset='0xdac17f958d2ee523a2206206994597c13d831ec7'){
const event=iface.encodeEventLog(iface.getEvent('PurchasedWithToken'),[wallet,asset,1000000n,10n**18n,25n*10n**18n,zero,0n]);
return {getNetwork:async()=>({chainId:1n}),getTransactionReceipt:async()=>({status:1,hash,blockNumber:10,blockHash,logs:[{address:sale,...event}],...overrides}),getBlock:async x=>({number:20,hash:blockHash})};
}
test('finalized USDT receipt converts units',async()=>{const p=await verifyPurchase(mock(),sale,input);assert.equal(p.amount,'1.0');assert.equal(p.tokens,'25.0');});
test('wrong chain and unfinalized receipts rejected',async()=>{const p=mock();p.getNetwork=async()=>({chainId:56n});await assert.rejects(verifyPurchase(p,sale,input),/Wrong blockchain/);const q=mock({blockNumber:30});await assert.rejects(verifyPurchase(q,sale,input),/not finalized/);});
test('reject malformed hash and mismatched buyer',async()=>{await assert.rejects(verifyPurchase(mock(),sale,{...input,tx_hash:'0x12'}),/Invalid transaction/);await assert.rejects(verifyPurchase(mock(),sale,{...input,wallet:sale}),/Buyer mismatch/);});
test('reject failed receipt, wrong emitter and unknown asset',async()=>{await assert.rejects(verifyPurchase(mock({status:0}),sale,input),/Invalid receipt/);await assert.rejects(verifyPurchase(mock(),wallet,input),/Exactly one/);await assert.rejects(verifyPurchase(mock({},sale),sale,input),/Unsupported/);});
test('reject ambiguous events and noncanonical block',async()=>{const p=mock();const r=await p.getTransactionReceipt();await assert.rejects(verifyPurchase(mock({logs:[...r.logs,...r.logs]}),sale,input),/Exactly one/);const q=mock();q.getBlock=async()=>({number:20,hash:'other'});await assert.rejects(verifyPurchase(q,sale,input),/canonical/);});
test('duplicate purchase never updates existing row',async()=>{const p=await verifyPurchase(mock(),sale,input);let n=0;const pool={query:async sql=>{assert.ok(!/DO UPDATE/i.test(sql));return {rowCount:n++?1:0}}};assert.deepEqual(await savePurchase(pool,p),{created:false});await assert.rejects(savePurchase({query:async()=>({rowCount:0})},p),/reconciliation/);});
