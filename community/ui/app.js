'use strict';
const $=id=>document.getElementById(id);
let session='',data=null,linkToken='',rewardState=null,historyCursor=null,refreshVersion=0,adminOffset=null,adminQuery={},adminVersion=0;
const pending=new Set();
let adminModeAllowed=false;
function setWorkspace(mode){const admin=adminModeAllowed&&mode==='admin';$('dashboard').classList.toggle('admin-workspace',admin);$('memberMode').setAttribute('aria-pressed',String(!admin));$('adminMode').setAttribute('aria-pressed',String(admin));}
$('memberMode').addEventListener('click',()=>setWorkspace('member'));
$('adminMode').addEventListener('click',()=>setWorkspace('admin'));
const fragment=new URLSearchParams(location.hash.slice(1));linkToken=fragment.get('token')||'';
const invitation=new URLSearchParams(location.search).get('ref')||'';
history.replaceState(null,'',location.pathname);
const message=t=>{$('status').textContent=t;};
const fields=form=>Object.fromEntries(new FormData(form));
async function api(route,body){
 const headers={};if(session)headers.Authorization='Bearer '+session;
 if(body!==undefined)headers['Content-Type']='application/json';
 const requestSession=session;
 const r=await fetch('/api/community/auth/'+route,{method:body===undefined?'GET':'POST',headers,cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(requestSession!==session)throw Error('Session changed. Please retry.');
 if(!r.ok){if(r.status===401&&session){session='';showAccess();}throw Error('Request failed ('+r.status+'). Check your details or try again.');}
 return r.json();
}
function showAccess(){ clearMemberProof(); adminModeAllowed=false;$('adminModeNav').hidden=true;setWorkspace('member');clearWallet(); clearCompliance(); $('utilityStats').replaceChildren();$('utilityCards').replaceChildren();$('utilityAdmin').replaceChildren();$('utilityAdmin').hidden=true;clearAdmin();$('announcements').replaceChildren();refreshVersion++;$('access').hidden=false;$('dashboard').hidden=true;$('logout').hidden=true;data=null;rewardState=null;historyCursor=null;$('rewardAdmin').hidden=true;for(const id of ['history','leaderboard','rewardSummary','badges','currentConfig'])$(id).replaceChildren();}
async function refresh(){
 const version=++refreshVersion;
 const [dashboard,rewards,history,board,member]=await Promise.all(['dashboard','rewards','points-history','leaderboard','me'].map(route=>api(route)));
 if(version!==refreshVersion)return;
 adminModeAllowed=member.role==='admin';$('adminModeNav').hidden=!adminModeAllowed;if(!adminModeAllowed)setWorkspace('member');data=dashboard;rewardState=rewards;$('access').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;
 for(const [id,value] of Object.entries({welcome:'Welcome, '+data.name,name:data.name,uid:data.uruId,joined:'Member since '+new Date(data.joinedAt).toLocaleDateString(),points:data.points,members:data.members,rank:'#'+data.rank,referrals:data.referrals}))$(id).textContent=value;
 $('checkin').disabled=data.checkedIn;$('checkin').textContent=data.checkedIn?'Checked in today':'Check in';
 $('profile').elements.name.value=data.name;$('referral').hidden=data.referred;
 if(invitation&&!$('referral').elements.code.value)$('referral').elements.code.value=invitation;
 $('rewardSummary').textContent=rewards.level+' member · '+rewards.streak+' day streak · '+rewards.weekDays+'/5 weekly check-ins · '+rewards.config.daily+' points per check-in';
 $('badges').textContent=rewards.badges.length?'Achievements: '+rewards.badges.join(' · '):'No achievements yet';
 renderList('leaderboard',board.items.map(x=>'#'+x.rank+' '+x.alias+' — '+x.points+' points'));
 renderHistory(history,false);
 $('rewardAdmin').hidden=true;$('currentConfig').textContent='';
 clearAdmin();
 await loadAnnouncements(version);
 await loadUtility(member.role,version);
 await loadCompliance(member.role,version);
 await loadWallet(version);
 if(version!==refreshVersion)return;
 if(member.role==='admin'){const cfg=await api('admin/rewards');if(version!==refreshVersion)return;$('currentConfig').textContent=Object.entries(cfg).map(([k,v])=>k+': '+v).join(' · ');$('rewardAdmin').hidden=false;await loadAdmin();}
 syncControls();
}
function renderList(id,items,append=false){const list=$(id);if(!append)list.replaceChildren();for(const text of items){const li=document.createElement('li');li.textContent=text;list.append(li);}}
function renderHistory(result,append){renderList('history',result.items.map(x=>new Date(x.created_at).toLocaleString()+' · '+x.event_key.split(':').slice(0,2).join(' ')+' · +'+x.points+' points'),append);historyCursor=result.next;}
function syncControls(){
 if(!data||!rewardState)return;
 for(const kind of ['daily','weekly']){const x=rewardState.challenges.find(c=>c.id===kind),id=kind+'Challenge',el=$(id);el.disabled=pending.has(id)||!x||!x.ready||x.claimed||x.points===0;el.textContent=x?.claimed?'Already claimed':(x?.points===0?'Reward disabled':'Claim '+kind+' challenge (+'+(x?.points??0)+')');}
 $('checkin').disabled=pending.has('checkin')||rewardState.checkedIn;
 $('referralReward').disabled=pending.has('referralReward')||rewardState.config.referral===0;
 $('moreHistory').disabled=pending.has('moreHistory')||!historyCursor;
}
function action(id,fn,event='click'){$(id).addEventListener(event,async e=>{e.preventDefault();if(pending.has(id))return;pending.add(id);const control=event==='submit'?e.submitter:e.currentTarget;if(control)control.disabled=true;try{await fn(e);}catch(err){message(err.message);}finally{pending.delete(id);if(control)control.disabled=false;syncControls();}});}
action('login',async()=>{const r=await api('login',fields($('login')));session=r.token;$('login').reset();await refresh();message('Signed in.');},'submit');
action('register',async()=>{await api('register',fields($('register')));message('If eligible, a verification email will arrive.');},'submit');
action('resend',async()=>{await api('resend-verification',fields($('register')));message('If eligible, a verification email will arrive.');});
action('forgot',async()=>{await api('forgot-password',fields($('register')));message('If eligible, a password reset email will arrive.');});
action('activate',async()=>{await api('verify',{...fields($('activate')),token:linkToken});linkToken='';$('activate').reset();$('activate').hidden=true;message('Account activated. Sign in.');},'submit');
action('reset',async()=>{await api('reset-password',{...fields($('reset')),token:linkToken});linkToken='';$('reset').reset();$('reset').hidden=true;message('Password updated. Sign in.');},'submit');
action('logout',async()=>{await api('logout',{});session='';showAccess();message('Signed out.');});
action('checkin',async()=>{const r=await api('daily-check-in',{});await refresh();message(r.awarded?r.awarded+' points added.':'Already checked in.');});
action('profile',async()=>{await api('profile',fields($('profile')));await refresh();message('Profile saved.');},'submit');
action('referral',async()=>{await api('referral',fields($('referral')));await refresh();message('Invitation recorded.');},'submit');
action('copy',async()=>{const u=new URL('/community/',location.origin);u.searchParams.set('ref',data.referralCode);await navigator.clipboard.writeText(u.href);message('Referral link copied.');});
action('resetRequest',async()=>{try{await api('logout',{});}finally{session='';showAccess();message('Enter your email below and select Forgot password.');}});
if(linkToken&&location.pathname.endsWith('/verify'))$('activate').hidden=false;
if(linkToken&&location.pathname.endsWith('/reset'))$('reset').hidden=false;

for(const kind of ['daily','weekly'])action(kind+'Challenge',async()=>{const r=await api('challenge',{kind});await refresh();message(r.awarded?r.awarded+' points added.':r.eligible?'No additional points awarded.':'Challenge not completed yet.');});
action('referralReward',async()=>{const r=await api('referral-reward',{});await refresh();message(r.awarded?r.awarded+' referral points added.':'No eligible unclaimed referral rewards.');});
action('moreHistory',async()=>{const cursor=historyCursor,version=refreshVersion;if(!cursor)return;const r=await api('points-history?before='+encodeURIComponent(cursor));if(version===refreshVersion)renderHistory(r,true);});
action('rewardConfig',async()=>{const f=fields($('rewardConfig'));if(f.points==='')throw Error('Enter points.');await api('admin/rewards',{key:f.key,points:Number(f.points)});await refresh();message('Reward policy saved.');},'submit');

function clearAdmin(){
 adminVersion++;adminOffset=null;adminQuery={};$('adminPanel').hidden=true;
 for(const id of ['adminStats','adminGrowth','adminMembers','adminAudit'])$(id).replaceChildren();
 for(const id of ['adminSearch','adminStatus','adminPublish','adminArchive'])$(id).reset();
}
function line(parent,text,tag='p'){const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;}
async function loadAnnouncements(version=refreshVersion){
 const r=await api('announcements');if(version!==refreshVersion)return;
 const box=$('announcements');box.replaceChildren();
 if(!r.items.length)line(box,'No announcements yet.');
 for(const x of r.items){const a=document.createElement('div');a.className='admin-row';line(a,x.title,'h3');line(a,x.body);line(a,'#'+x.id+' · '+new Date(x.published_at).toLocaleString(),'small');box.append(a);}
}
async function loadMembers(append=false){
 const version=adminVersion,qs=new URLSearchParams({...adminQuery,offset:String(append?adminOffset:0)});
 const r=await api('admin/members?'+qs);if(version!==adminVersion)return;
 const box=$('adminMembers');if(!append)box.replaceChildren();
 for(const m of r.items){const a=document.createElement('div');a.className='admin-row';line(a,m.display_name+' · '+m.status,'h3');line(a,m.email);line(a,'ID: '+m.id,'small');line(a,m.role+' · '+m.points+' points · '+m.referrals+' referrals');
 if(m.rate_limit_flag)line(a,'Review flag: reward request limit exceeded. Not proof of abuse.');
 if(m.role!=='admin'&&m.email_verified_at&&m.status!=='pending'){const b=document.createElement('button');b.type='button';b.textContent='Select '+(m.status==='active'?'suspension':'reactivation');b.addEventListener('click',()=>{const f=$('adminStatus');f.elements.id.value=m.id;f.elements.status.value=m.status==='active'?'suspended':'active';f.elements.reason.focus();});a.append(b);}box.append(a);}
 adminOffset=r.next;$('adminMore').disabled=adminOffset===null;
}
async function loadAdmin(){
 const version=++adminVersion;
 try{
 const [r,a]=await Promise.all([api('admin/analytics'),api('admin/audit')]);if(version!==adminVersion)return;
 const labels={total:'All accounts',verified_active:'Verified active accounts',pending:'Pending verification',suspended:'Suspended',registrations_24h:'Registrations · 24h',registrations_7d:'Registrations · 7d',registrations_30d:'Registrations · 30d',engaged_7d:'Checked in · 7d',referrals:'Recorded referrals',issued_points:'Issued points',rewarded_referrals:'Rewarded referrals'};
 const box=$('adminStats');box.replaceChildren();for(const [key,value] of Object.entries(r.stats)){const card=document.createElement('div');card.className='admin-row';line(card,labels[key]||key,'small');line(card,value,'h2');box.append(card);}
 const growth=$('adminGrowth');growth.replaceChildren();const max=Math.max(1,...r.growth.map(x=>Number(x.registrations)));for(const d of r.growth){const row=document.createElement('div');row.className='growth-row';line(row,d.day,'span');const bar=document.createElement('progress');bar.max=max;bar.value=Number(d.registrations);bar.setAttribute('aria-label',d.day+' registrations');row.append(bar);line(row,d.registrations,'span');growth.append(row);}
 const log=$('adminAudit');log.replaceChildren();line(log,'Recent admin actions','h3');for(const x of a.items)line(log,new Date(x.created_at).toLocaleString()+' · '+x.action+' · '+(x.target_id||'')+' · '+JSON.stringify(x.detail));line(log,'Reward policy changes','h3');for(const x of a.rewards)line(log,new Date(x.created_at).toLocaleString()+' · '+x.key+': '+x.old_points+' → '+x.new_points);
 await loadMembers();if(version===adminVersion)$('adminPanel').hidden=false;
 }catch(e){clearAdmin();throw e;}
}
action('adminSearch',async()=>{adminQuery=fields($('adminSearch'));adminVersion++;await loadMembers();},'submit');
action('adminMore',async()=>{if(adminOffset!==null)await loadMembers(true);$('adminMore').disabled=adminOffset===null;});
action('adminStatus',async()=>{const f=fields($('adminStatus'));if(!confirm('Apply '+f.status+' to this community account? Existing sessions will be revoked.'))return;await api('admin/member-status',f);$('adminStatus').reset();await loadAdmin();message('Account status updated.');},'submit');
action('adminPublish',async()=>{if(!confirm('Publish this announcement to verified community members?'))return;await api('admin/announcements',fields($('adminPublish')));$('adminPublish').reset();await loadAnnouncements();await loadAdmin();message('Announcement published.');},'submit');
action('adminArchive',async()=>{await api('admin/announcement-archive',fields($('adminArchive')));await loadAnnouncements();await loadAdmin();message('Announcement archived.');},'submit');
action('adminReload',loadAdmin);
action('adminExport',async()=>{if(!confirm('Export the limited member report to this device? Keep it confidential.'))return;const r=await api('admin/export',{});const u=URL.createObjectURL(new Blob([r.csv],{type:'text/csv;charset=utf-8'}));try{const a=document.createElement('a');a.href=u;a.download='uru-members.csv';a.click();}finally{URL.revokeObjectURL(u);}await loadAdmin();message('CSV report generated.');});

const utilityUrls={kunju:'https://wa.me/arivonlearning',maths:'https://game.arivonlearning.com'};
const statusText={available:'Available',coming_soon:'Coming soon',disabled:'Disabled'};
async function loadUtility(role,version){
 const r=await api('utility');if(version!==refreshVersion)return;
 const el=$('utilityCards');el.replaceChildren();$('utilityStats').replaceChildren();
 for(const [category,label] of [['education','Learning services'],['adult_finance','Adult-only financial tools (not available)'],['commerce','Future commerce and partners']]){
 const group=document.createElement('section');group.className='utility-group';line(group,label,'h3');const grid=document.createElement('div');grid.className='utility-grid';group.append(grid);el.append(group);
 for(const s of r.services.filter(x=>x.category===category)){const card=document.createElement('div');card.className='utility-card';line(card,s.name,'h4');line(card,statusText[s.status]||'Disabled');if(s.category==='education')line(card,s.launchDays+' recorded launch days');
 if(s.status==='available'&&utilityUrls[s.id]){const b=document.createElement('button');b.type='button';b.textContent='Open '+s.name+' (record launch request)';b.onclick=async()=>{b.disabled=true;try{await launchUtility(s.id);}catch(e){message(e.message);}finally{b.disabled=false;}};card.append(b);}
 grid.append(card);}
 }
 const a=$('utilityAdmin');a.replaceChildren();a.hidden=true;
 if(role==='admin'){const x=await api('admin/utility');if(version!==refreshVersion)return;line(a,'Utility manager','h3');
 for(const s of x.services){const form=document.createElement('form');line(form,s.name,'h4');const select=document.createElement('select');select.setAttribute('aria-label','Status for '+s.name);for(const [value,label] of Object.entries(statusText)){if(value==='available'&&!s.canActivate)continue;const opt=document.createElement('option');opt.value=value;opt.textContent=label;select.append(opt);}select.value=s.status;const reason=document.createElement('input');reason.required=true;reason.maxLength=300;reason.placeholder='Reason for change';reason.setAttribute('aria-label','Reason for '+s.name);const b=document.createElement('button');b.textContent='Save status';form.append(select,reason,b);form.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{await api('admin/utility/status',{service:s.id,status:select.value,reason:reason.value});await refresh();message('Utility status saved.');}catch(err){message(err.message);}finally{b.disabled=false;}};a.append(form);}
 line(a,'Utility launch requests · last 30 days','h3');for(const s of x.items)line(a,s.service+' · '+s.launch_days+' launch days · '+s.members+' members');line(a,'Recent utility status changes','h3');for(const h of x.history)line(a,h.detail.service+' · '+h.detail.previous+' → '+h.detail.status+' · '+h.detail.reason);a.hidden=false;}
}
async function launchUtility(service){const version=refreshVersion;const r=await api('utility/launch',{service});if(version!==refreshVersion)return;if(!utilityUrls[service]||r.url!==utilityUrls[service])throw Error('Unexpected destination');const a=document.createElement('a');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Continue to '+service;const el=$('utilityStats');el.replaceChildren(a);a.focus();message('Launch request recorded. Select Continue to open the service.');}


function clearCompliance(){ $('complianceStatus').textContent='Not checked.';$('complianceQueue').replaceChildren();$('complianceAdmin').hidden=true;$('complianceRequest').reset();$('complianceReview').reset();}
async function loadCompliance(role,version){
 clearCompliance();
 const d=await api('compliance');if(version!==refreshVersion)return;
 $('complianceStatus').textContent='Request: '+(d.request?.status||'not requested')+' · Presale unavailable';
 if(role!=='admin')return;
 const r=await api('admin/compliance');if(version!==refreshVersion)return;
 for(const x of r.items){line($('complianceQueue'),x.member_id+' · '+x.status);}
 line($('complianceQueue'),'Recent review history','h3');
 for(const x of r.audit)line($('complianceQueue'),x.action+' · '+x.member_id+' · '+x.created_at);
 $('complianceAdmin').hidden=false;
}
action('complianceRequest',async()=>{await api('compliance/request',{adultAcknowledgement:$('complianceRequest').elements.adult.checked});await refresh();message('Information request recorded; verification unavailable.');},'submit');
action('complianceWithdraw',async()=>{await api('compliance/withdraw',{});await refresh();message('Information request withdrawn.');});
action('complianceReview',async()=>{await api('admin/compliance/review',fields($('complianceReview')));await refresh();message('Review recorded; approval unavailable.');},'submit');

let purchaseCursor=null,purchaseVersion=0;
function clearPurchases(){purchaseVersion++;purchaseCursor=null;$('purchaseItems').replaceChildren();$('purchaseLoad').hidden=true;$('purchaseMore').hidden=true;$('walletHistory').textContent='Unavailable — link a verified wallet first.';}
function clearWallet(){clearPurchases(); $('walletStatus').textContent='Not linked.';$('walletUnlink').reset();$('walletUnlink').hidden=true;$('walletConnect').hidden=false; }
async function loadWallet(version){const r=await api('wallet');if(version!==refreshVersion)return;clearWallet();if(r.link){$('walletStatus').textContent='Verified: '+r.link.wallet;$('walletConnect').hidden=true;$('walletUnlink').hidden=false;$('purchaseLoad').hidden=false;$('walletHistory').textContent='Ready to load verified records.';}}
action('walletConnect',async()=>{
 const active=session,p=window.ethereum;
 if(!p||typeof p.request!=='function')throw Error('Open this page in a compatible Ethereum wallet browser.');
 const accounts=await p.request({method:'eth_requestAccounts'});
 if(active!==session||!active)throw Error('Session changed.');
 const wallet=accounts?.[0];if(typeof wallet!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(wallet))throw Error('No valid wallet selected.');
 if(await p.request({method:'eth_chainId'})!=='0x1')throw Error('Select Ethereum mainnet in your wallet. No transaction is needed.');
 if(active!==session)throw Error('Session changed.');
 const c=await api('wallet/challenge',{wallet});
 if(active!==session)throw Error('Session changed.');
 const hex='0x'+Array.from(new TextEncoder().encode(c.message),b=>b.toString(16).padStart(2,'0')).join('');
 const signature=await p.request({method:'personal_sign',params:[hex,wallet]});
 if(active!==session)throw Error('Session changed.');
 await api('wallet/verify',{nonce:c.nonce,signature});await refresh();message('Wallet ownership verified.');
});
action('walletUnlink',async()=>{const f=$('walletUnlink'),password=f.elements.password.value;f.reset();clearPurchases();await api('wallet/unlink',{password});await refresh();message('Wallet unlinked.');},'submit');

async function loadPurchases(append){
 const version=++purchaseVersion,active=session;
 if(!append){$('purchaseItems').replaceChildren();purchaseCursor=null;}
 const r=await api('wallet/purchases'+(append&&purchaseCursor?'?before='+encodeURIComponent(purchaseCursor):''));
 if(version!==purchaseVersion||active!==session)return;
 const box=$('purchaseItems');
 for(const p of r.items){
 const row=document.createElement('div');row.className='admin-row';
 line(row,p.tokens+' URU','h3');line(row,'Payment: '+p.amount+' '+p.currency);line(row,'Purchase date (UTC): '+new Date(p.purchased_at).toISOString());
 if(/^0x[0-9a-f]{64}$/.test(p.tx_hash)){line(row,p.tx_hash);const a=document.createElement('a');a.href='https://etherscan.io/tx/'+p.tx_hash;a.target='_blank';a.rel='noopener noreferrer';a.textContent='View on Etherscan';row.append(a);}
 box.append(row);
 }
 purchaseCursor=r.next;$('purchaseMore').hidden=!purchaseCursor;
 $('walletHistory').textContent=box.childElementCount?'Verified records only.':'No verified records available. History may be incomplete.';
}
action('purchaseLoad',()=>loadPurchases(false));action('purchaseMore',()=>loadPurchases(true));

// Stage 13C: proof token exists only in memory and user-selected card/link.
var memberProof=null;
function clearMemberProof(){memberProof=null;$('proofCard').hidden=true;$('proofLink').removeAttribute('href');$('proofExpiry').textContent='';const c=$('memberCardCanvas');c.getContext('2d').clearRect(0,0,c.width,c.height);}
function drawMemberCard(p){const c=$('memberCardCanvas'),ctx=c.getContext('2d');ctx.fillStyle='#102b29';ctx.fillRect(0,0,1000,630);ctx.strokeStyle='#d4af37';ctx.lineWidth=6;ctx.strokeRect(20,20,960,590);ctx.fillStyle='#fce188';ctx.font='bold 42px Arial';ctx.fillText('URU ECOSYSTEM',55,85);ctx.font='24px Arial';ctx.fillText('COMMUNITY MEMBERSHIP',55,130);ctx.fillStyle='#f7f4ea';ctx.font='bold 34px Arial';ctx.fillText(data.name,55,210,520);ctx.font='22px monospace';ctx.fillText(data.uruId,55,270,520);ctx.font='22px Arial';ctx.fillText('Member since '+new Date(data.joinedAt).toLocaleDateString(),55,320,520);ctx.fillText('Not government ID or KYC',55,410,520);ctx.fillText('QR expires: '+new Date(p.expiresAt).toLocaleString(),55,480,880);ctx.fillText('Share only if you choose. Local QR works on this PC only.',55,550,880);const unit=Math.floor(350/(p.size+8)),side=(p.size+8)*unit,x=600,y=100;ctx.fillStyle='#fff';ctx.fillRect(x,y,side,side);ctx.fillStyle='#000';for(let r=0;r<p.size;r++)for(let col=0;col<p.size;col++)if(p.modules[r*p.size+col])ctx.fillRect(x+(col+4)*unit,y+(r+4)*unit,unit,unit);}
action('issueProof',async()=>{const p=await api('member-proof/issue',{});const u=new URL(p.url);if(u.origin!==location.origin||u.pathname!=='/community/member-proof'||!Number.isInteger(p.size)||p.size<21||p.size>177||p.modules.length!==p.size*p.size)throw Error('Invalid proof response');memberProof=p;drawMemberCard(p);$('proofLink').href=p.url;$('proofExpiry').textContent='Expires '+new Date(p.expiresAt).toLocaleString()+' · generating another proof revokes the old one.';$('proofCard').hidden=false;message('Membership QR generated.');});
action('revokeProof',async()=>{await api('member-proof/revoke',{});clearMemberProof();message('Membership QR revoked.');});
action('downloadCard',async()=>{if(!memberProof||Date.parse(memberProof.expiresAt)<=Date.now())throw Error('Generate a fresh QR proof first.');const a=document.createElement('a');a.download='URU-membership-card.png';a.href=$('memberCardCanvas').toDataURL('image/png');a.click();});
