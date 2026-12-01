// Read-only Uniswap V2 pool observation. No signing, trading, or wallet connection.
const {ethers}=require('ethers');
const TOKEN='0x536813344cbe215491ef635d883f54102055ea87';
const WALLET='0x2235a11939709969563a123aef7984ab893a35d2';
const FACTORY='0x5c69bee701ef814a2b6a3edd4b1652cb9cc5aa6f';
const QUOTES=['0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2','0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48','0xdac17f958d2ee523a2206206994597c13d831ec7'];
const ERC=['function balanceOf(address) view returns(uint256)','function decimals() view returns(uint8)','function totalSupply() view returns(uint256)','function LIQUIDITY_WALLET() view returns(address)'];
const PAIR=['function token0() view returns(address)','function token1() view returns(address)','function getReserves() view returns(uint112,uint112,uint32)','function totalSupply() view returns(uint256)','function balanceOf(address) view returns(uint256)'];
function empty(status='unconfigured'){return {status,chainId:1,token:TOKEN,sourceDeclaredWallet:WALLET,observed:null,pools:[],lock:null,circulatingSupply:null,usdMarketPrice:null,coverage:'Uniswap V2 Ethereum WETH, USDC and USDT pairs only; other DEXs and V3/V4 not assessed'};}
async function liquiditySnapshot(provider){
 if(!provider)return empty();
 if((await provider.getNetwork()).chainId!==1n)throw Error('Wrong chain');
 const finalized=await provider.getBlock('finalized');if(!finalized)throw Error('No finalized block');
 const blockTag=finalized.number,opts={blockTag};
 if(await provider.getCode(TOKEN,blockTag)==='0x')throw Error('Missing token');
 const t=new ethers.Contract(TOKEN,ERC,provider);
 const [wallet,decimals,supply,balance]=await Promise.all([t.LIQUIDITY_WALLET(opts),t.decimals(opts),t.totalSupply(opts),t.balanceOf(WALLET,opts)]);
 if(wallet.toLowerCase()!==WALLET||decimals!==18n)throw Error('Unexpected token identity');
 const f=new ethers.Contract(FACTORY,['function getPair(address,address) view returns(address)'],provider);
 const pools=[];
 for(const quote of QUOTES){
 const pair=await f.getPair(TOKEN,quote,opts);
 if(pair===ethers.ZeroAddress)continue;
 if(await provider.getCode(pair,blockTag)==='0x')throw Error('Missing pair code');
 const p=new ethers.Contract(pair,PAIR,provider);
 const [a,b,r,lp,held]=await Promise.all([p.token0(opts),p.token1(opts),p.getReserves(opts),p.totalSupply(opts),p.balanceOf(WALLET,opts)]);
 const x=a.toLowerCase(),y=b.toLowerCase();
 if(!((x===TOKEN&&y===quote)||(y===TOKEN&&x===quote))||held>lp)throw Error('Pair mismatch');
 const d=await new ethers.Contract(quote,ERC,provider).decimals(opts);
 if(d>36n)throw Error('Unexpected decimals');
 pools.push({address:pair,quote,uruReserve:ethers.formatUnits(x===TOKEN?r[0]:r[1],18),quoteReserve:ethers.formatUnits(x===TOKEN?r[1]:r[0],Number(d)),lpSupply:ethers.formatUnits(lp,18),walletLpBalance:ethers.formatUnits(held,18),lock:null});
 }
 return {...empty('observed'),observed:{block:blockTag,blockHash:finalized.hash,blockTimestamp:finalized.timestamp,totalSupply:ethers.formatUnits(supply,18),walletBalance:ethers.formatUnits(balance,18)},pools};
}
module.exports={empty,liquiditySnapshot};
