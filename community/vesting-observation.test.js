const test=require('node:test'),assert=require('node:assert/strict');const {observeVesting,observeVestingAt,tokenAbi,vestAbi,plans,START,DURATION}=require('./vesting-observation');const {TOKEN}=require('./token-observation');
const unit=10n**18n,addresses=['0x'+'11'.repeat(20),'0x'+'22'.repeat(20)],hash='0x'+'ab'.repeat(32);
function fixture({elapsed=DURATION/2n,released=10n*unit,wrong=false,ownerChanged=false,extra=0n,changed=false}={}){
 const timestamp=START+elapsed,block=42,tag='0x2a';
 const o={block,blockTimestamp:Number(timestamp),blockHash:hash,fetchedAt:new Date(Number(timestamp)*1000).toISOString(),wallets:plans.map((p,i)=>({label:p.label+' vesting address',address:addresses[i]}))};
 const rpc=async(method,params)=>{if(method==='eth_getCode')return '0x6000';if(method==='eth_getBlockByNumber')return {number:tag,hash:changed?'0x'+'cd'.repeat(32):hash};
 assert.equal(method,'eth_call');assert.equal(params[1],tag);const tx=params[0];const isToken=tx.to.toLowerCase()===TOKEN,abi=isToken?tokenAbi:vestAbi,fn=abi.getFunction(tx.data.slice(0,10)),args=abi.decodeFunctionData(fn,tx.data);
 let i=isToken?(fn.name==='teamVestingWallet'?0:fn.name==='reserveVestingWallet'?1:addresses.findIndex(a=>a.toLowerCase()===args[0].toLowerCase())):addresses.indexOf(tx.to.toLowerCase());
 const allocation=plans[i].allocation+extra,balance=allocation-released,vested=allocation*(elapsed<0n?0n:elapsed>DURATION?DURATION:elapsed)/DURATION;
 const v={teamVestingWallet:addresses[0],reserveVestingWallet:addresses[1],balanceOf:balance,owner:ownerChanged?'0x'+'33'.repeat(20):plans[i].beneficiary,start:START,duration:wrong?DURATION+1n:DURATION,end:START+DURATION,released,releasable:vested-released,vestedAmount:vested};
 return abi.encodeFunctionResult(fn,[v[fn.name]]);};return {rpc,o};
}
test('unconfigured returns no values',async()=>assert.equal((await observeVesting(null)).observed,null));
test('linear vesting distinguishes balance, release and unvested',async()=>{const {rpc,o}=fixture();const x=await observeVestingAt(rpc,o);assert.equal(x.status,'observed');const w=x.observed.wallets[0];assert.equal(w.released,'10.0');assert.equal(w.releasable,'74999990.0');assert.equal(w.scheduleUnvested,'75000000.0');assert.equal(w.elapsedPercent,50);assert.equal(w.durationDays,1095);assert.equal(w.allocationMatches,true);});
test('before start and after end',async()=>{for(const [elapsed,expected] of [[-1n,'0.0'],[DURATION+1n,'150000000.0']]){const {rpc,o}=fixture({elapsed,released:0n});assert.equal((await observeVestingAt(rpc,o)).observed.wallets[0].releasable,expected);}});
test('owner and allocation deviations surfaced',async()=>{const {rpc,o}=fixture({ownerChanged:true,extra:unit});const w=(await observeVestingAt(rpc,o)).observed.wallets[0];assert.equal(w.beneficiaryMatchesSource,false);assert.equal(w.allocationMatches,false);});
test('schedule mismatch, invalid arithmetic and changed block rejected',async()=>{for(const opts of [{wrong:true},{released:100000000n*unit},{changed:true}]){const {rpc,o}=fixture(opts);await assert.rejects(observeVestingAt(rpc,o));}});
