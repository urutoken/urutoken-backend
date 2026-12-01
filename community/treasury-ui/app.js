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
 if(d.live){line($('live'),'Block: '+d.live.block);line($('live'),'On-chain total supply: '+d.live.totalSupply+' URU');const t=d.live.treasury;if(t){line($('live'),'Configured treasury: '+t.address);line($('live'),t.identity);line($('live'),'ETH: '+t.eth);line($('live'),'URU: '+t.uru);line($('live'),'Signature threshold: '+t.threshold+' of '+t.owners.length);for(const owner of t.owners)line($('live'),owner);const a=document.createElement('a');a.href='https://etherscan.io/address/'+t.address;a.textContent='Treasury transaction history on Etherscan';a.rel='noreferrer';$('history').append(a);}else line($('live'),'Treasury address not configured.');}
 }catch(e){$('status').textContent='Snapshot unavailable. No live values shown.';}finally{$('refresh').disabled=false;}
}
$('refresh').addEventListener('click',refresh);refresh();
