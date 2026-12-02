const test=require('node:test');
const assert=require('node:assert/strict');
const {ethers}=require('ethers');
const {documented,snapshot}=require('./treasury');
const addr='0x1111111111111111111111111111111111111111';
const owners=['0x2222222222222222222222222222222222222222','0x3333333333333333333333333333333333333333'];
function mock(chainId=1n,threshold=2n){
 const iface=new ethers.Interface(['function totalSupply() view returns(uint256)','function decimals() view returns(uint8)','function symbol() view returns(string)','function balanceOf(address) view returns(uint256)','function getOwners() view returns(address[])','function getThreshold() view returns(uint256)']);
 const values={totalSupply:[1000000000n*10n**18n],decimals:[18],symbol:['URU'],balanceOf:[123n*10n**18n],getOwners:[owners],getThreshold:[threshold]};
 return {getNetwork:async()=>({chainId}),getBlock:async(tag)=>{assert.equal(tag,'finalized');return {number:42,hash:'0x'+'ab'.repeat(32),timestamp:1700000000}},getCode:async(a,b)=>{assert.equal(b,42);return '0x01'},getBalance:async(a,b)=>{assert.equal(b,42);return 10n**18n},call:async(tx)=>{assert.equal(tx.blockTag,42);const f=iface.getFunction(tx.data.slice(0,10));return iface.encodeFunctionResult(f,values[f.name]);}};
}
test('documented allocations sum to 100%, vesting remains unverified',()=>{const d=documented();assert.equal(d.allocations.reduce((s,a)=>s+a.percent,0),100);assert.equal(d.allocations.reduce((s,a)=>s+BigInt(a.documentedTokens),0n),1000000000n);assert.equal(d.vesting.lockedTokens,null);});
test('unconfigured snapshot does not invent balances',async()=>{const d=await snapshot(null);assert.equal(d.status,'unconfigured');assert.equal(d.live,null);});
test('reject non-Ethereum chain',async()=>assert.rejects(snapshot(mock(56n),addr),/Wrong chain/));
test('snapshot reports observed supply and Safe interface without ownership claim',async()=>{const d=await snapshot(mock(),addr);assert.equal(d.live.block,42);assert.equal(d.live.blockHash,'0x'+'ab'.repeat(32));assert.equal(d.live.blockTimestamp,1700000000);assert.equal(d.live.totalSupply,'1000000000.0');assert.equal(d.live.treasury.eth,'1.0');assert.equal(d.live.treasury.uru,'123.0');assert.equal(d.live.treasury.threshold,2);assert.equal(d.live.treasury.owners.length,2);assert.equal(d.vesting.status,'unverified');});
test('reject impossible multisig threshold',async()=>assert.rejects(snapshot(mock(1n,3n),addr),/Invalid threshold/));

test('reject missing or malformed finalized block',async()=>{for(const block of [null,{number:42,hash:'bad',timestamp:1700000000}])await assert.rejects(snapshot({...mock(),getBlock:async()=>block},addr),/Invalid finalized block/);});
