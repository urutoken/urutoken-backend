const test=require('node:test');
const assert=require('node:assert/strict');
const {ethers}=require('ethers');
const {liquiditySnapshot,empty}=require('./liquidity');
const token='0x536813344cbe215491ef635d883f54102055ea87',wallet='0x2235a11939709969563a123aef7984ab893a35d2',factory='0x5c69bee701ef814a2b6a3edd4b1652cb9cc5aa6f',usdc='0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',pair='0x1111111111111111111111111111111111111111';
const iface=new ethers.Interface(['function balanceOf(address) view returns(uint256)','function decimals() view returns(uint8)','function totalSupply() view returns(uint256)','function LIQUIDITY_WALLET() view returns(address)','function getPair(address,address) view returns(address)','function token0() view returns(address)','function token1() view returns(address)','function getReserves() view returns(uint112,uint112,uint32)']);
function mock({chain=1n,found=true,reverse=false,badPair=false,missing=false,overheld=false,wrongWallet=false}={}){
 return {getNetwork:async()=>({chainId:chain}),getBlock:async tag=>{assert.equal(tag,'finalized');return {number:42,hash:'0x'+'ab'.repeat(32),timestamp:1700000000}},getCode:async(a,b)=>{assert.equal(b,42);return missing?'0x':'0x01'},call:async tx=>{
 assert.equal(tx.blockTag,42);const a=tx.to.toLowerCase(),f=iface.getFunction(tx.data.slice(0,10)),args=iface.decodeFunctionData(f,tx.data);
 let v;
 switch(f.name){
 case 'LIQUIDITY_WALLET':v=[wrongWallet?pair:wallet];break;
 case 'decimals':v=[a===usdc?6:18];break;
 case 'totalSupply':v=[a===token?1000000000n*10n**18n:100n*10n**18n];break;
 case 'balanceOf':assert.equal(args[0].toLowerCase(),wallet);v=[(a===token?200n:overheld?101n:10n)*10n**18n];break;
 case 'getPair':assert.equal(a,factory);assert.equal(args[0].toLowerCase(),token);v=[found&&args[1].toLowerCase()===usdc?pair:ethers.ZeroAddress];break;
 case 'token0':v=[badPair?wallet:reverse?usdc:token];break;
 case 'token1':v=[reverse?token:usdc];break;
 case 'getReserves':v=reverse?[5000000n,1000n*10n**18n,0]:[1000n*10n**18n,5000000n,0];break;
 default:throw Error('Unexpected call');
 }return iface.encodeFunctionResult(f,v);
 }};
}
test('unconfigured returns no asserted market values',async()=>{const d=await liquiditySnapshot(null);assert.equal(d.status,'unconfigured');assert.equal(d.observed,null);assert.deepEqual(d.pools,[]);assert.equal(d.lock,null);assert.equal(d.circulatingSupply,null);assert.equal(d.usdMarketPrice,null);});
test('finalized pool observation handles token order and stablecoin decimals',async()=>{for(const reverse of [false,true]){const d=await liquiditySnapshot(mock({reverse}));assert.equal(d.observed.block,42);assert.equal(d.observed.walletBalance,'200.0');assert.equal(d.pools.length,1);assert.equal(d.pools[0].uruReserve,'1000.0');assert.equal(d.pools[0].quoteReserve,'5.0');assert.equal(d.pools[0].lpSupply,'100.0');assert.equal(d.pools[0].walletLpBalance,'10.0');assert.equal(d.pools[0].lock,null);assert.equal(d.usdMarketPrice,null);assert.equal(d.circulatingSupply,null);}});
test('empty covered factory search is not a global no-pool claim',async()=>{const d=await liquiditySnapshot(mock({found:false}));assert.equal(d.status,'observed');assert.deepEqual(d.pools,[]);assert.match(d.coverage,/only/);});
test('reject invalid chain, missing code, mismatched identity and impossible pool balances',async()=>{for(const [opts,pattern] of [[{chain:56n},/Wrong chain/],[{missing:true},/Missing token/],[{wrongWallet:true},/Unexpected token identity/],[{badPair:true},/Pair mismatch/],[{overheld:true},/Pair mismatch/]])await assert.rejects(liquiditySnapshot(mock(opts)),pattern);});
test('unavailable response never returns placeholder price or lock amount',()=>{const d=empty('unavailable');assert.equal(d.observed,null);assert.equal(d.usdMarketPrice,null);assert.equal(d.lock,null);});
