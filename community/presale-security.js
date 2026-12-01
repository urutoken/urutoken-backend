// Read-only receipt verification; no signer or token transfer.
const {ethers}=require('ethers');
const abi=["event PurchasedWithETH(address indexed buyer,uint256 ethAmount,uint256 usdValue,uint256 uruAmount,address indexed referrer,uint256 referralBonus)","event PurchasedWithToken(address indexed buyer,address indexed token,uint256 tokenAmount,uint256 usdValue,uint256 uruAmount,address indexed referrer,uint256 referralBonus)"];
const iface=new ethers.Interface(abi);
const assets=new Map(Object.entries({
"0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2":['WETH',18],
"0xdac17f958d2ee523a2206206994597c13d831ec7":['USDT',6],
"0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48":['USDC',6],
"0x6b175474e89094c44da98b954eedeac495271d0f":['DAI',18],
"0x2260fac5e5542a773aa44fbcfedf7c193bc2c599":['WBTC',8],
"0x514910771af9ca656af840dff83e8264ecf986ca":['LINK',18],
"0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9":['AAVE',18],
"0x1f9840a85d5af5bf1d1762f925bddadc4201f984":['UNI',18]}));
class VerificationError extends Error{constructor(status,message){super(message);this.status=status;}}
function reject(status,message){throw new VerificationError(status,message);}
function normalizeInput(body){
 const hash=body?.tx_hash??body?.txHash,wallet=body?.wallet;
 if(typeof hash!=='string'||!/^0x[0-9a-f]{64}$/i.test(hash))reject(400,'Invalid transaction hash');
 if(typeof wallet!=='string'||!ethers.isAddress(wallet))reject(400,'Valid buyer wallet required');
 return {hash:hash.toLowerCase(),wallet:wallet.toLowerCase()};
}
async function verifyPurchase(provider,presaleAddress,input){
 if(!ethers.isAddress(presaleAddress||''))reject(503,'Presale contract not configured');
 const address=presaleAddress.toLowerCase();
 const {hash,wallet}=normalizeInput(input);
 if((await provider.getNetwork()).chainId!==1n)reject(503,'Wrong blockchain network');
 const receipt=await provider.getTransactionReceipt(hash);
 if(!receipt)reject(404,'Transaction not found');
 if(receipt.status!==1||receipt.hash.toLowerCase()!==hash)reject(400,'Invalid receipt');
 const finalized=await provider.getBlock('finalized');
 if(!finalized||receipt.blockNumber>finalized.number)reject(409,'Transaction not finalized');
 const canonical=await provider.getBlock(receipt.blockNumber);
 if(!canonical||canonical.hash!==receipt.blockHash)reject(409,'Receipt block not canonical');
 const matches=[];
 for(const log of receipt.logs){
 if(log.address.toLowerCase()!==address)continue;
 let event;try{event=iface.parseLog(log);}catch{continue;}
 if(event)matches.push(event);
 }
 if(matches.length!==1)reject(400,'Exactly one presale purchase event required');
 const e=matches[0],a=e.args;
 if(a.buyer.toLowerCase()!==wallet)reject(400,'Buyer mismatch');
 if(a.usdValue<=0n||a.uruAmount<=0n)reject(400,'Invalid purchase values');
 const eth=e.name==='PurchasedWithETH';
 const asset=eth?['ETH',18]:assets.get(a.token.toLowerCase());
 if(!asset)reject(400,'Unsupported payment asset');
 const raw=eth?a.ethAmount:a.tokenAmount;if(raw<=0n)reject(400,'Invalid payment amount');
 return {wallet,currency:asset[0],amount:ethers.formatUnits(raw,asset[1]),usd_value:ethers.formatUnits(a.usdValue,18),tokens:ethers.formatUnits(a.uruAmount,18),tx_hash:hash,status:'confirmed'};
}
async function savePurchase(pool,p){
 const values=[p.wallet,p.currency,p.amount,p.usd_value,p.tokens,p.tx_hash,p.status];
 const result=await pool.query('INSERT INTO purchases(wallet,currency,amount,usd_value,tokens,tx_hash,status) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(tx_hash) DO NOTHING RETURNING tx_hash',values);
 if(result.rowCount)return {created:true};
 const existing=await pool.query('SELECT tx_hash FROM purchases WHERE lower(tx_hash)=$1 AND lower(wallet)=$2 AND currency=$3 AND amount::numeric=$4::numeric AND usd_value::numeric=$5::numeric AND tokens::numeric=$6::numeric AND status=$7',[p.tx_hash,p.wallet,p.currency,p.amount,p.usd_value,p.tokens,p.status]);
 if(existing.rowCount!==1)reject(409,'Existing purchase requires reconciliation');
 return {created:false};
}
module.exports={verifyPurchase,savePurchase,normalizeInput,VerificationError,iface};
