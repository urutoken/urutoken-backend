// Stage 13D. Bounded, read-only Ethereum JSON-RPC. No signer, wallet, or transaction methods.
const {ethers}=require('ethers');
const TOKEN='0x536813344cbe215491ef635d883f54102055ea87';
const INITIAL_OWNER='0x21f831882d744a5cbb44df09da1b6c1b6d0e08b8';
const SUPPLY=1000000000n*10n**18n;
const ABI=['function name() view returns(string)','function symbol() view returns(string)','function decimals() view returns(uint8)','function totalSupply() view returns(uint256)','function MAX_SUPPLY() view returns(uint256)','function owner() view returns(address)','function MULTISIG_OWNER() view returns(address)','function maxTxAmount() view returns(uint256)','function maxWalletAmount() view returns(uint256)','function teamVestingWallet() view returns(address)','function reserveVestingWallet() view returns(address)','function LIQUIDITY_WALLET() view returns(address)','function balanceOf(address) view returns(uint256)'];
const iface=new ethers.Interface(ABI);
const allowed=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call','eth_getBalance']);
function readOnlyRpc(endpoint,fetcher=fetch){
 const u=new URL(endpoint);if(u.protocol!=='https:'||u.username||u.password||u.hash)throw Error('HTTPS RPC endpoint required');
 let id=0;
 return async(method,params=[])=>{
 if(!allowed.has(method))throw Error('RPC method prohibited');
 const requestId=++id;
 const r=await fetcher(u.href,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params}),signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw Error('RPC unavailable');
 const reader=r.body.getReader();let n=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>524288)throw Error('RPC response too large');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 const x=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(x.id!==requestId||x.jsonrpc!=='2.0'||x.error||!Object.hasOwn(x,'result'))throw Error('Invalid RPC response');return x.result;
 };
}
const quantity=x=>{if(typeof x!=='string'||!/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(x)||x.length>66)throw Error('Invalid quantity');return BigInt(x);};
const code=x=>{if(typeof x!=='string'||!/^0x(?:[0-9a-f]{2})*$/i.test(x))throw Error('Invalid bytecode');return x;};
function empty(status='unconfigured'){return {status,chainId:1,token:TOKEN,observed:null,source:'https://github.com/urutoken/urutoken-smart-contract/blob/main/Urutoken.sol',scope:'Single RPC observation; deployed bytecode equivalence and audit not established'};}
async function observeToken(rpc,now=Date.now()){
 if(!rpc)return empty();
 if(quantity(await rpc('eth_chainId'))!==1n)throw Error('Wrong chain');
 const b=await rpc('eth_getBlockByNumber',['finalized',false]);
 if(!b||!/^0x[0-9a-f]{64}$/i.test(b.hash||''))throw Error('Invalid finalized block');
 const number=quantity(b.number),timestamp=quantity(b.timestamp),age=Math.floor(now/1000)-Number(timestamp);
 if(number>BigInt(Number.MAX_SAFE_INTEGER)||number===0n||!Number.isSafeInteger(Number(timestamp))||age< -60||age>3600)throw Error('Stale or invalid finalized block');
 const tag=b.number,tokenCode=code(await rpc('eth_getCode',[TOKEN,tag]));if(tokenCode==='0x')throw Error('Missing token bytecode');
 const call=async(name,args=[])=>{const raw=await rpc('eth_call',[{to:TOKEN,data:iface.encodeFunctionData(name,args)},tag]);return iface.decodeFunctionResult(name,raw)[0];};
 const names=['name','symbol','decimals','totalSupply','MAX_SUPPLY','owner','MULTISIG_OWNER','maxTxAmount','maxWalletAmount','teamVestingWallet','reserveVestingWallet','LIQUIDITY_WALLET'];
 const [name,symbol,decimals,total,max,owner,initialOwner,maxTx,maxWallet,team,reserve,liquidity]=await Promise.all(names.map(n=>call(n)));
 if(name!=='Urutoken'||symbol!=='URU'||decimals!==18n||max!==SUPPLY||total>max||initialOwner.toLowerCase()!==INITIAL_OWNER||new Set([team,reserve,liquidity].map(x=>x.toLowerCase())).size!==3||[team,reserve,liquidity].includes(ethers.ZeroAddress))throw Error('Unexpected token identity');
 const [ownerCode,liquidityBalance,teamBalance,reserveBalance]=await Promise.all([rpc('eth_getCode',[owner,tag]),call('balanceOf',[liquidity]),call('balanceOf',[team]),call('balanceOf',[reserve])]);
 if(liquidityBalance+teamBalance+reserveBalance>total)throw Error('Invalid balances');
 const again=await rpc('eth_getBlockByNumber',[tag,false]);if(!again||again.hash!==b.hash||again.number!==tag)throw Error('Block changed');
 const fmt=x=>ethers.formatUnits(x,18);
 return {...empty('observed'),observed:{name,symbol,decimals:Number(decimals),block:Number(number),blockHash:b.hash,blockTimestamp:Number(timestamp),fetchedAt:new Date(now).toISOString(),bytecodeHash:ethers.keccak256(tokenCode),totalSupply:fmt(total),maxSupply:fmt(max),supplyDifference:fmt(max-total),owner,ownerType:owner===ethers.ZeroAddress?'zero_address':code(ownerCode)==='0x'?'no_code_at_block':'contract_code_present',initialOwner,ownerMatchesSource:owner.toLowerCase()===INITIAL_OWNER,maxTx:fmt(maxTx),maxWallet:fmt(maxWallet),wallets:[{label:'Team vesting address',address:team,balance:fmt(teamBalance)},{label:'Reserve vesting address',address:reserve,balance:fmt(reserveBalance)},{label:'Liquidity address',address:liquidity,balance:fmt(liquidityBalance)}]}};
}
module.exports={readOnlyRpc,observeToken,empty,iface,TOKEN,INITIAL_OWNER};
