// Offline/operator-invoked staging reconciliation only. No signer, payment endpoint or automatic import.
const {ethers}=require('ethers');
const {verifyPurchase,normalizeInput}=require('./presale-security');
async function reconcilePurchase({provider,pool,contract,input,environment}){
 if(environment!=='staging')throw Error('Staging reconciliation only');
 if(!ethers.isAddress(contract||'')||contract.toLowerCase()===ethers.ZeroAddress)throw Error('Explicit presale contract required');
 const {hash,wallet}=normalizeInput(input);
 const receipt=await provider.getTransactionReceipt(hash);
 if(!receipt||!/^0x[0-9a-f]{64}$/i.test(receipt.blockHash||''))throw Error('Missing receipt evidence');
 const p=await verifyPurchase(provider,contract,{wallet,tx_hash:hash});
 const block=await provider.getBlock(receipt.blockNumber);
 const finalized=await provider.getBlock('finalized');
 if(!block||!finalized||block.number!==receipt.blockNumber||block.hash!==receipt.blockHash||finalized.number<block.number||!Number.isSafeInteger(block.timestamp)||block.timestamp<=0||block.timestamp>Math.floor(Date.now()/1000))throw Error('Invalid canonical block timestamp');
 const again=await provider.getTransactionReceipt(hash);
 if(!again||again.blockHash!==receipt.blockHash||again.blockNumber!==receipt.blockNumber||again.status!==1)throw Error('Receipt changed during verification');
 const values=[p.tx_hash,p.wallet,contract.toLowerCase(),receipt.blockHash.toLowerCase(),p.currency,p.amount,p.tokens,new Date(block.timestamp*1000).toISOString()];
 const result=await pool.query('INSERT INTO community_verified_purchases(tx_hash,wallet,contract_address,chain_id,block_hash,currency,amount,tokens,purchased_at) VALUES($1,$2,$3,1,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING tx_hash',values);
 if(result.rowCount)return {created:true};
 const existing=await pool.query('SELECT tx_hash FROM community_verified_purchases WHERE tx_hash=$1 AND wallet=$2 AND contract_address=$3 AND chain_id=1 AND block_hash=$4 AND currency=$5 AND amount=$6::numeric AND tokens=$7::numeric AND purchased_at=$8::timestamptz',values);
 if(existing.rowCount!==1)throw Error('Conflicting verified record; manual reconciliation required');
 return {created:false};
}
module.exports={reconcilePurchase};
