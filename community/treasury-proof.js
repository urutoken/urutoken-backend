// Stage 13F: read-only owner and liquidity evidence, pinned to one finalized block.
const {ethers}=require('ethers');
const {observeToken,TOKEN}=require('./token-observation');
const FACTORY='0x5c69bee701ef814a2b6a3edd4b1652cb9cc5aa6f';
const WALLET='0x2235a11939709969563a123aef7984ab893a35d2';
const DEAD='0x000000000000000000000000000000000000dead';
const QUOTES=[['WETH','0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',18],['USDC','0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',6],['USDT','0xdac17f958d2ee523a2206206994597c13d831ec7',6]];
const ABI=new ethers.Interface(['function getOwners() view returns(address[])','function getThreshold() view returns(uint256)','function nonce() view returns(uint256)','function VERSION() view returns(string)','function balanceOf(address) view returns(uint256)','function getPair(address,address) view returns(address)','function token0() view returns(address)','function token1() view returns(address)','function factory() view returns(address)','function getReserves() view returns(uint112,uint112,uint32)','function totalSupply() view returns(uint256)','function decimals() view returns(uint8)']);
const fmt=x=>ethers.formatUnits(x,18);
const lower=x=>x.toLowerCase();
const addr=x=>ethers.getAddress(x);
const quantity=x=>{if(typeof x!=='string'||!/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(x)||x.length>66)throw Error('Invalid quantity');return BigInt(x);};
function empty(status='unconfigured'){return {status,chainId:1,observed:null,circulatingSupply:null,scope:'Uniswap V2 WETH/USDC/USDT only. Safe interface observation is not proof of canonical deployment, custody, or locked liquidity.'};}
async function observeAt(rpc,o,configuredTreasury){
 const tag=ethers.toQuantity(o.block);
 const call=async(to,name,args=[])=>ABI.decodeFunctionResult(name,await rpc('eth_call',[{to,data:ABI.encodeFunctionData(name,args)},tag]));
 const get=async(to,name,args=[]) => (await call(to,name,args))[0];
 const code=async(a)=>{const x=await rpc('eth_getCode',[a,tag]);if(typeof x!=='string'||!/^0x(?:[0-9a-f]{2})*$/i.test(x))throw Error('Invalid code');return x;};
 const account=async(address)=>{
 const a=addr(address);
 const [bytecode,eth,uru]=await Promise.all([code(a),rpc('eth_getBalance',[a,tag]),get(TOKEN,'balanceOf',[a])]);
 const base={address:a,eth:fmt(quantity(eth)),uru:fmt(uru),bytecodeHash:bytecode==='0x'?null:ethers.keccak256(bytecode),safe:null,safeStatus:'not_observed'};
 if(bytecode==='0x'){base.safeStatus='no_code';return base;}
 try{
 const [owners,threshold,nonce,version]=await Promise.all(['getOwners','getThreshold','nonce','VERSION'].map(n=>get(a,n)));
 if(!owners.length||owners.length>100||new Set(owners.map(lower)).size!==owners.length||owners.some(x=>x===ethers.ZeroAddress)||threshold<1n||threshold>BigInt(owners.length)||typeof version!=='string'||version.length>64)throw Error('Invalid Safe interface');
 base.safe={owners:Array.from(owners),threshold:Number(threshold),nonce:nonce.toString(),version};
 base.safeStatus='interface_observed';
 }catch{base.safeStatus='interface_unavailable';}
 return base;
 };
 const owner=await account(o.owner);
 const treasury=configuredTreasury?(lower(configuredTreasury)===lower(o.owner)?owner:await account(configuredTreasury)):null;
 const walletRef=o.wallets.find(x=>x.label==='Liquidity address');
 if(!walletRef||lower(walletRef.address)!==WALLET)throw Error('Liquidity address mismatch');
 const walletBalance=await get(TOKEN,'balanceOf',[WALLET]);
 if(ethers.parseUnits(walletRef.balance,18)!==walletBalance)throw Error('Wallet balance mismatch');
 if(await code(FACTORY)==='0x')throw Error('Missing factory');
 const pools=[];
 for(const [symbol,quote,decimals] of QUOTES){
 const pair=await get(FACTORY,'getPair',[TOKEN,quote]);
 if(pair===ethers.ZeroAddress)continue;
 if(await code(pair)==='0x')throw Error('Missing pair code');
 const [a,b,factory,r,lp,held,zero,dead,d]=await Promise.all([get(pair,'token0'),get(pair,'token1'),get(pair,'factory'),call(pair,'getReserves'),get(pair,'totalSupply'),get(pair,'balanceOf',[WALLET]),get(pair,'balanceOf',[ethers.ZeroAddress]),get(pair,'balanceOf',[DEAD]),get(quote,'decimals')]);
 if(lower(factory)!==FACTORY||!((lower(a)===TOKEN&&lower(b)===quote)||(lower(b)===TOKEN&&lower(a)===quote))||held+zero+dead>lp||d!==BigInt(decimals))throw Error('Pair mismatch');
 const uru=lower(a)===TOKEN?r[0]:r[1],q=lower(a)===TOKEN?r[1]:r[0];
 pools.push({address:pair,symbol,quote,uruReserve:fmt(uru),quoteReserve:ethers.formatUnits(q,decimals),lpSupply:fmt(lp),walletLp:fmt(held),zeroAddressLp:fmt(zero),deadAddressLp:fmt(dead),walletSharePercent:lp===0n?null:Number(held*10000n/lp)/100,lockStatus:'unverified',hasTwoSidedReserves:uru>0n&&q>0n});
 }
 const block=await rpc('eth_getBlockByNumber',[tag,false]);if(!block||block.hash!==o.blockHash||block.number!==tag)throw Error('Block changed');
 return {...empty('observed'),observed:{block:o.block,blockHash:o.blockHash,blockTimestamp:o.blockTimestamp,fetchedAt:o.fetchedAt,owner,treasury,treasuryStatus:treasury?'configured_address_observed':'not_configured',wallet:{address:WALLET,balance:fmt(walletBalance)},pools}};
}
async function observeProof(rpc,configuredTreasury,now=Date.now()){if(!rpc)return empty();const d=await observeToken(rpc,now);return observeAt(rpc,d.observed,configuredTreasury);}
module.exports={observeProof,observeAt,empty,ABI,FACTORY,WALLET,QUOTES,DEAD};
