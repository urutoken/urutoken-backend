// Stage 13E: observed VestingWallet interface and linear schedule arithmetic, never release transactions.
const {ethers}=require('ethers');
const {observeToken,TOKEN}=require('./token-observation');
const START=1779667200n,DURATION=1095n*86400n,UNIT=10n**18n;
const plans=[
 {label:'Team',getter:'teamVestingWallet',beneficiary:'0x0e0667dc12961c0220cd253329a62b959f1b8187',allocation:150000000n*UNIT},
 {label:'Reserve',getter:'reserveVestingWallet',beneficiary:'0xf805aef66b224af754ae575b9ed3775fdF99C6bf'.toLowerCase(),allocation:100000000n*UNIT}
];
const tokenAbi=new ethers.Interface(['function teamVestingWallet() view returns(address)','function reserveVestingWallet() view returns(address)','function balanceOf(address) view returns(uint256)']);
const vestAbi=new ethers.Interface(['function owner() view returns(address)','function start() view returns(uint256)','function duration() view returns(uint256)','function end() view returns(uint256)','function released(address) view returns(uint256)','function releasable(address) view returns(uint256)','function vestedAmount(address,uint64) view returns(uint256)']);
const fmt=x=>ethers.formatUnits(x,18);
function empty(status='unconfigured'){return {status,chainId:1,token:TOKEN,observed:null,scope:'Single RPC observation and interface consistency only; not independent bytecode verification, immutable lock proof or audit.'};}
async function observeVestingAt(rpc,o){
 const tag=ethers.toQuantity(o.block),time=BigInt(o.blockTimestamp);
 const call=async(to,abi,name,args=[])=>abi.decodeFunctionResult(name,await rpc('eth_call',[{to,data:abi.encodeFunctionData(name,args)},tag]))[0];
 const wallets=[];
 for(const p of plans){
 const address=await call(TOKEN,tokenAbi,p.getter);
 if(address===ethers.ZeroAddress||address.toLowerCase()!==o.wallets.find(w=>w.label===p.label+' vesting address')?.address.toLowerCase())throw Error('Vesting reference mismatch');
 const code=await rpc('eth_getCode',[address,tag]);if(typeof code!=='string'||!/^0x(?:[0-9a-f]{2})+$/i.test(code))throw Error('Missing vesting bytecode');
 const [owner,start,duration,end,released,releasable,vested,balance]=await Promise.all([
 ...['owner','start','duration','end'].map(n=>call(address,vestAbi,n)),
 call(address,vestAbi,'released',[TOKEN]),call(address,vestAbi,'releasable',[TOKEN]),call(address,vestAbi,'vestedAmount',[TOKEN,time]),call(TOKEN,tokenAbi,'balanceOf',[address])]);
 if(start!==START||duration!==DURATION||end!==start+duration||duration===0n)throw Error('Unexpected vesting schedule');
 const historical=balance+released;
 const elapsed=time<=start?0n:time>=end?duration:time-start;
 const expected=historical*elapsed/duration;
 if(vested!==expected||released>vested||releasable!==vested-released||releasable>balance)throw Error('Inconsistent vesting arithmetic');
 wallets.push({label:p.label,address,owner,publishedInitialBeneficiary:p.beneficiary,beneficiaryMatchesSource:owner.toLowerCase()===p.beneficiary,bytecodeHash:ethers.keccak256(code),start:Number(start),end:Number(end),durationDays:Number(duration/86400n),documentedAllocation:fmt(p.allocation),observedBalance:fmt(balance),released:fmt(released),releasable:fmt(releasable),vested:fmt(vested),scheduleUnvested:fmt(balance-releasable),balancePlusReleased:fmt(historical),allocationMatches:historical===p.allocation,elapsedPercent:Number(elapsed*10000n/duration)/100});
 }
 if(wallets[0].address.toLowerCase()===wallets[1].address.toLowerCase())throw Error('Duplicate vesting address');
 const again=await rpc('eth_getBlockByNumber',[tag,false]);if(!again||again.hash!==o.blockHash||again.number!==tag)throw Error('Block changed');
 return {...empty('observed'),observed:{block:o.block,blockHash:o.blockHash,blockTimestamp:o.blockTimestamp,fetchedAt:o.fetchedAt,wallets}};
}
async function observeVesting(rpc,now=Date.now()){
 if(!rpc)return empty();
 const d=await observeToken(rpc,now);
 return observeVestingAt(rpc,d.observed);
}
module.exports={observeVesting,observeVestingAt,empty,tokenAbi,vestAbi,plans,START,DURATION};
