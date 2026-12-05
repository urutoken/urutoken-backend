'use strict';
const $=id=>document.getElementById(id);
function line(parent,text,tag='p'){const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;}
async function refresh(){
 $('refresh').disabled=true;$('status').textContent='Loading…';$('live').replaceChildren();$('history').replaceChildren();
 try{
 const response=await fetch('/api/community/treasury',{cache:'no-store'});if(!response.ok)throw Error('Unavailable');const d=await response.json();
 $('allocations').replaceChildren();for(const a of d.allocations){const row=document.createElement('div');row.className='allocation';line(row,a.name+' · '+a.percent+'% · '+a.documentedTokens+' URU');const p=document.createElement('progress');p.max=100;p.value=a.percent;p.setAttribute('aria-label',a.name+' allocation');row.append(p);$('allocations').append(row);}
 $('vesting').textContent='Documented vesting: '+d.documentedVestingDays+' days. Actual locked balance and vesting schedule not verified.';
 $('status').textContent=d.status==='observed'?'Ethereum RPC snapshot (not an independent audit)':d.status==='unconfigured'?'Live RPC not configured. Documentation only.':'Live data unavailable. Documentation only.';
 if(d.live){line($('live'),'Finalized block: '+d.live.block);if(Number.isSafeInteger(d.live.blockTimestamp)&&d.live.blockTimestamp>0&&d.live.blockTimestamp<8640000000000)line($('live'),'Block time (UTC): '+new Date(d.live.blockTimestamp*1000).toISOString());if(/^0x[0-9a-f]{64}$/i.test(d.live.blockHash||''))line($('live'),'Block hash: '+d.live.blockHash);line($('live'),'On-chain total supply: '+d.live.totalSupply+' URU');const t=d.live.treasury;if(t){line($('live'),'Configured treasury: '+t.address);line($('live'),t.identity);line($('live'),'ETH: '+t.eth);line($('live'),'URU: '+t.uru);line($('live'),'Signature threshold: '+t.threshold+' of '+t.owners.length);for(const owner of t.owners)line($('live'),owner);const a=document.createElement('a');a.href='https://etherscan.io/address/'+t.address;a.textContent='Treasury transaction history on Etherscan';a.rel='noreferrer';$('history').append(a);}else line($('live'),'Treasury address not configured.');}
 }catch(e){$('status').textContent='Snapshot unavailable. No live values shown.';}
}
const quotes={'0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2':'WETH','0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48':'USDC','0xdac17f958d2ee523a2206206994597c13d831ec7':'USDT'};
const amount=v=>typeof v==='string'&&/^\d+(\.\d+)?$/.test(v)&&v.length<100?v:null;
function metric(parent,label,value){const el=document.createElement('div');el.className='liq-metric';line(el,label,'small');line(el,value??'Unverified','strong');parent.append(el);}
function link(parent,address,label){if(typeof address!=='string'||!/^0x[0-9a-f]{40}$/i.test(address))return;const a=document.createElement('a');a.href='https://etherscan.io/address/'+address;a.textContent=label;a.rel='noreferrer';parent.append(a);}
async function refreshLiquidity(){
 const metrics=$('liqMetrics'),pools=$('liqPools');metrics.replaceChildren();pools.replaceChildren();$('liqCoverage').textContent='';$('liqStatus').textContent='Loading…';
 try{
 const response=await fetch('/api/community/liquidity',{cache:'no-store'});if(!response.ok)throw Error('Unavailable');const d=await response.json();
 $('liqCoverage').textContent='Coverage: Uniswap V2 Ethereum WETH, USDC and USDT pairs only. Other pools are not assessed.';
 if(d.status!=='observed'||d.chainId!==1||!Number.isSafeInteger(d.observed?.block)||!Array.isArray(d.pools)){ $('liqStatus').textContent='No verified blockchain snapshot available.';return;}
 const o=d.observed;$('liqStatus').textContent='RPC observation at finalized block '+o.block+' (not an independent audit)';
 if(Number.isSafeInteger(o.blockTimestamp)&&o.blockTimestamp>0&&o.blockTimestamp<8640000000000)line(metrics,'Block time: '+new Date(o.blockTimestamp*1000).toISOString());
 metric(metrics,'Observed total supply',amount(o.totalSupply)===null?null:o.totalSupply+' URU');
 metric(metrics,'Liquidity wallet token balance',amount(o.walletBalance)===null?null:o.walletBalance+' URU');
 metric(metrics,'Circulating supply',null);metric(metrics,'USD market price',null);metric(metrics,'LP lock status',null);
 if(!d.pools.length)line(pools,'No pairs found within the specified coverage at this block. This does not establish that no DEX pools exist.');
 for(const p of d.pools){const q=quotes[p.quote];if(!q||!/^0x[0-9a-f]{40}$/i.test(p.address)||[p.uruReserve,p.quoteReserve,p.lpSupply,p.walletLpBalance].some(x=>amount(x)===null))continue;const row=document.createElement('div');row.className='liq-pool';line(row,'URU / '+q,'h3');line(row,'URU reserve: '+p.uruReserve);line(row,q+' reserve: '+p.quoteReserve);line(row,'LP total supply: '+p.lpSupply);line(row,'Liquidity wallet LP balance: '+p.walletLpBalance);line(row,'Lock status: unverified');link(row,p.address,'Pool contract on Etherscan');pools.append(row);}
 }catch(e){metrics.replaceChildren();pools.replaceChildren();$('liqStatus').textContent='Liquidity snapshot unavailable. No live values shown.';}
}
async function refreshToken(){
 const out=$('tokenObservation'),status=$('tokenObservationStatus');out.replaceChildren();status.textContent='Loading…';
 try{const r=await fetch('/api/community/token',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();
 if(d.status!=='observed'||d.chainId!==1||!d.observed){status.textContent=d.status==='unconfigured'?'Live RPC not configured.':'Live token observation unavailable.';return;}
 const o=d.observed;status.textContent='Ethereum RPC observation · not an independent audit';
 for(const [label,value] of [['Name',o.name],['Symbol',o.symbol],['Decimals',o.decimals],['Finalized block',o.block],['Block time (UTC)',new Date(o.blockTimestamp*1000).toISOString()],['Fetched at',o.fetchedAt],['Block hash',o.blockHash],['Runtime bytecode hash',o.bytecodeHash],['Current supply',o.totalSupply+' URU'],['Maximum supply constant',o.maxSupply+' URU'],['Difference from maximum',o.supplyDifference+' URU'],['Current owner',o.owner],['Owner code status',o.ownerType],['Owner matches published initial address',o.ownerMatchesSource?'Yes':'No'],['Current transaction limit',o.maxTx+' URU'],['Current wallet limit',o.maxWallet+' URU']])line(out,label+': '+value);
 link(out,o.owner,'Owner address on Etherscan');
 for(const w of o.wallets){line(out,w.label+' · observed balance: '+w.balance+' URU');link(out,w.address,'View address on Etherscan');}
 }catch{out.replaceChildren();status.textContent='Token observation unavailable. No live values shown.';}
}
async function refreshVesting(){
 const out=$('vestingObservation'),status=$('vestingObservationStatus');out.replaceChildren();status.textContent='Loading…';
 try{const r=await fetch('/api/community/vesting',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();
 if(d.status!=='observed'||d.chainId!==1||!Array.isArray(d.observed?.wallets)){status.textContent=d.status==='unconfigured'?'Live vesting RPC not configured.':'Live vesting observation unavailable.';return;}
 const o=d.observed;status.textContent='Ethereum RPC schedule observation · not an independent lock audit';
 line(out,'Finalized block: '+o.block);line(out,'Block time (UTC): '+new Date(o.blockTimestamp*1000).toISOString());line(out,'Block hash: '+o.blockHash);
 for(const w of o.wallets){const card=document.createElement('div');card.className='liq-pool';line(card,w.label+' vesting','h3');
 for(const [label,value] of [['Vesting address',w.address],['Current beneficiary / owner',w.owner],['Published initial beneficiary',w.publishedInitialBeneficiary],['Beneficiary matches source',w.beneficiaryMatchesSource?'Yes':'No'],['Start (UTC)',new Date(w.start*1000).toISOString()],['End (UTC)',new Date(w.end*1000).toISOString()],['Duration',w.durationDays+' days'],['Published allocation',w.documentedAllocation+' URU'],['Observed wallet balance',w.observedBalance+' URU'],['Released',w.released+' URU'],['Currently releasable',w.releasable+' URU'],['Schedule-unvested',w.scheduleUnvested+' URU'],['Vested total',w.vested+' URU'],['Balance plus released',w.balancePlusReleased+' URU'],['Allocation matches',w.allocationMatches?'Yes':'No'],['Runtime bytecode hash',w.bytecodeHash]])line(card,label+': '+value);
 const p=document.createElement('progress');p.max=100;p.value=w.elapsedPercent;p.setAttribute('aria-label',w.label+' schedule elapsed');card.append(p);line(card,'Schedule elapsed: '+w.elapsedPercent+'%');link(card,w.address,'Vesting contract on Etherscan');link(card,w.owner,'Current beneficiary on Etherscan');out.append(card);}
 }catch{out.replaceChildren();status.textContent='Vesting observation unavailable. No live values shown.';}
}
async function refreshProof(){
 const out=$('proofMetrics'),status=$('proofStatus');out.replaceChildren();status.textContent='Loading…';
 try{const r=await fetch('/api/community/treasury-proof',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();
 if(d.status!=='observed'||d.chainId!==1||!d.observed){status.textContent=d.status==='unconfigured'?'Live treasury proof RPC not configured.':'Live treasury proof unavailable.';return;}
 const o=d.observed;status.textContent='Finalized Ethereum RPC observation · not an independent audit';
 line(out,'Finalized block: '+o.block);line(out,'Block time (UTC): '+new Date(o.blockTimestamp*1000).toISOString());line(out,'Block hash: '+o.blockHash);
 for(const [label,a] of [['Token contract owner',o.owner],['Configured presale treasury',o.treasury]]){
 const card=document.createElement('div');card.className='liq-pool';line(card,label,'h3');if(!a){line(card,'Not configured — official treasury address requires separate confirmation.');out.append(card);continue;}
 line(card,'Address: '+a.address);line(card,'ETH balance: '+a.eth);line(card,'URU balance: '+a.uru);line(card,'Safe interface: '+a.safeStatus);
 if(a.safe){line(card,'Signature threshold: '+a.safe.threshold+' of '+a.safe.owners.length);line(card,'Reported Safe version: '+a.safe.version);line(card,'Safe nonce: '+a.safe.nonce);for(const owner of a.safe.owners){line(card,'Owner: '+owner);link(card,owner,'Owner on Etherscan');}}
 link(card,a.address,'Account and transaction history on Etherscan');out.append(card);}
 const liq=document.createElement('div');liq.className='liq-pool';line(liq,'Liquidity allocation wallet','h3');line(liq,'Token balance: '+o.wallet.balance+' URU (not pool reserves)');link(liq,o.wallet.address,'Liquidity wallet on Etherscan');out.append(liq);
 line(out,'Uniswap V2 covered pairs: WETH, USDC, USDT','h3');if(!o.pools.length)line(out,'No pairs found in this limited factory search. Other pools and exchanges were not assessed.');
 for(const p of o.pools){const card=document.createElement('div');card.className='liq-pool';line(card,'URU / '+p.symbol,'h3');for(const [label,value] of [['URU reserve',p.uruReserve],['Quote reserve',p.quoteReserve],['Two-sided reserves',p.hasTwoSidedReserves?'Yes':'No'],['LP supply',p.lpSupply],['Allocation-wallet LP balance',p.walletLp],['Wallet LP share',p.walletSharePercent===null?'Unavailable':p.walletSharePercent+'%'],['Zero-address LP balance',p.zeroAddressLp],['Dead-address LP balance',p.deadAddressLp],['Lock status','Unverified']])line(card,label+': '+value);link(card,p.address,'Pair contract and history on Etherscan');out.append(card);}
 line(out,'Circulating supply: unverified. Market price: unverified.');
 }catch{out.replaceChildren();status.textContent='Treasury proof unavailable. No live values shown.';}
}
async function refreshAll(){$('refresh').disabled=true;try{await Promise.all([refresh(),refreshLiquidity(),refreshToken(),refreshVesting(),refreshProof()]);}finally{$('refresh').disabled=false;}}
$('refresh').addEventListener('click',refreshAll);refreshAll();
