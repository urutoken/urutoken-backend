const {ethers}=require('ethers');
const TOKEN='0x536813344CbE215491EF635D883f54102055Ea87'.toLowerCase();
const allocations=[['Ecosystem',35],['Presale',15],['Development',15],['Team',15],['Liquidity',10],['Reserve',10]].map(([name,percent])=>({name,percent,documentedTokens:String(percent*10000000)}));
const ERC20=['function totalSupply() view returns (uint256)','function decimals() view returns (uint8)','function symbol() view returns (string)','function balanceOf(address) view returns (uint256)'];
const SAFE=['function getOwners() view returns (address[])','function getThreshold() view returns (uint256)'];
function documented(){return {chainId:1,token:TOKEN,documentedSupply:'1000000000',allocations,documentedVestingDays:1095,source:'https://github.com/urutoken/urutoken-smart-contract/blob/main/README.md',vesting:{status:'unverified',lockedTokens:null},history:{status:'explorer_only'},live:null};}
async function snapshot(provider,safeAddress){
 const result=documented();
 if(!provider)return {...result,status:'unconfigured'};
 const network=await provider.getNetwork();if(network.chainId!==1n)throw Error('Wrong chain');
 const finalized=await provider.getBlock('finalized');
 if(!finalized||!Number.isSafeInteger(finalized.number)||finalized.number<0||!/^0x[0-9a-f]{64}$/i.test(finalized.hash||'')||!Number.isSafeInteger(finalized.timestamp)||finalized.timestamp<=0)throw Error('Invalid finalized block');
 const block=finalized.number;
 const code=await provider.getCode(TOKEN,block);if(code==='0x')throw Error('Token code missing');
 const t=new ethers.Contract(TOKEN,ERC20,provider);
 const [supply,decimals,symbol]=await Promise.all([t.totalSupply({blockTag:block}),t.decimals({blockTag:block}),t.symbol({blockTag:block})]);
 if(decimals!==18n||symbol!=='URU')throw Error('Unexpected token identity');
 result.live={block,blockHash:finalized.hash,blockTimestamp:finalized.timestamp,totalSupply:ethers.formatUnits(supply,18),treasury:null};
 if(safeAddress){
 const address=ethers.getAddress(safeAddress);
 if(await provider.getCode(address,block)==='0x')throw Error('Treasury contract code missing');
 const safe=new ethers.Contract(address,SAFE,provider);
 const [owners,threshold,eth,uru]=await Promise.all([safe.getOwners({blockTag:block}),safe.getThreshold({blockTag:block}),provider.getBalance(address,block),t.balanceOf(address,{blockTag:block})]);
 if(new Set(owners.map(x=>x.toLowerCase())).size!==owners.length||owners.some(x=>x===ethers.ZeroAddress)||threshold<1n||threshold>BigInt(owners.length))throw Error('Invalid threshold');
 result.live.treasury={address,owners:Array.from(owners),threshold:Number(threshold),eth:ethers.formatEther(eth),uru:ethers.formatUnits(uru,18),identity:'configured address; Safe interface checked, ownership not independently verified',historyUrl:'https://etherscan.io/address/'+address};
 }
 return {...result,status:'observed'};
}
function mountTreasury(app,env=process.env){
 const express=require('express'),path=require('node:path');
 if(env.COMMUNITY_ENV!=='staging')return false;
 let provider=null;
 if(env.COMMUNITY_TREASURY_RPC_URL){
 const url=new URL(env.COMMUNITY_TREASURY_RPC_URL);if(url.protocol!=='https:')throw Error('HTTPS RPC required');
 const request=new ethers.FetchRequest(url.href);request.timeout=8000;
 provider=new ethers.JsonRpcProvider(request,undefined,{batchMaxCount:1});
 }
 const tokenObserver=require('./token-observation');
 const tokenRpc=env.COMMUNITY_TREASURY_RPC_URL?tokenObserver.readOnlyRpc(env.COMMUNITY_TREASURY_RPC_URL):null;
 let tokenCache=null,tokenUntil=0,tokenPending=null;
 app.get('/api/community/token',async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(tokenCache&&Date.now()<tokenUntil)return res.json(tokenCache);
 if(!tokenPending)tokenPending=tokenObserver.observeToken(tokenRpc).catch(()=>tokenObserver.empty('unavailable')).then(x=>{tokenCache=x;tokenUntil=Date.now()+60000;return x;}).finally(()=>{tokenPending=null;});
 res.json(await tokenPending);
 });
 const vestingObserver=require('./vesting-observation');
 let vestCache=null,vestUntil=0,vestPending=null;
 app.get('/api/community/vesting',async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(vestCache&&Date.now()<vestUntil)return res.json(vestCache);
 if(!vestPending)vestPending=vestingObserver.observeVesting(tokenRpc).catch(()=>vestingObserver.empty('unavailable')).then(x=>{vestCache=x;vestUntil=Date.now()+60000;return x;}).finally(()=>{vestPending=null;});
 res.json(await vestPending);
 });
 const proofObserver=require('./treasury-proof');
 let proofCache=null,proofUntil=0,proofPending=null;
 app.get('/api/community/treasury-proof',async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(proofCache&&Date.now()<proofUntil)return res.json(proofCache);
 if(!proofPending)proofPending=proofObserver.observeProof(tokenRpc,env.COMMUNITY_TREASURY_SAFE_ADDRESS).catch(()=>proofObserver.empty('unavailable')).then(x=>{proofCache=x;proofUntil=Date.now()+60000;return x;}).finally(()=>{proofPending=null;});
 res.json(await proofPending);
 });
 let cached=null,until=0,pending=null;
 app.get('/api/community/treasury',async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(Date.now()<until&&cached)return res.json(cached);
 if(!pending)pending=snapshot(provider,env.COMMUNITY_TREASURY_SAFE_ADDRESS).catch(()=>({...documented(),status:'unavailable'})).then(x=>{cached=x;until=Date.now()+60000;return x;}).finally(()=>{pending=null;});
 res.json(await pending);
 });
 const {liquiditySnapshot,empty}=require('./liquidity');
 let liquidityCache=null,liquidityUntil=0,liquidityPending=null;
 app.get('/api/community/liquidity',async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(Date.now()<liquidityUntil&&liquidityCache)return res.json(liquidityCache);
 if(!liquidityPending)liquidityPending=liquiditySnapshot(provider).catch(()=>empty('unavailable')).then(x=>{liquidityCache=x;liquidityUntil=Date.now()+60000;return x;}).finally(()=>{liquidityPending=null;});
 res.json(await liquidityPending);
 });
 app.use('/community/treasury',(req,res,next)=>{res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");res.set('Referrer-Policy','no-referrer');res.set('X-Content-Type-Options','nosniff');next();});
 const dir=path.join(__dirname,'treasury-ui');
 app.get(['/community/treasury','/community/treasury/'],(req,res)=>res.sendFile(path.join(dir,'index.html')));
 app.use('/community/treasury',express.static(dir,{index:false,dotfiles:'deny'}));
 return true;
}
module.exports={documented,snapshot,mountTreasury};
