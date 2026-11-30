'use strict';
const $=id=>document.getElementById(id);
let session='',data=null,linkToken='',rewardState=null,historyCursor=null,refreshVersion=0;
const pending=new Set();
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
function showAccess(){refreshVersion++;$('access').hidden=false;$('dashboard').hidden=true;$('logout').hidden=true;data=null;rewardState=null;historyCursor=null;$('rewardAdmin').hidden=true;for(const id of ['history','leaderboard','rewardSummary','badges','currentConfig'])$(id).replaceChildren();}
async function refresh(){
 const version=++refreshVersion;
 const [dashboard,rewards,history,board,member]=await Promise.all(['dashboard','rewards','points-history','leaderboard','me'].map(route=>api(route)));
 if(version!==refreshVersion)return;
 data=dashboard;rewardState=rewards;$('access').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;
 for(const [id,value] of Object.entries({welcome:'Welcome, '+data.name,name:data.name,uid:data.uruId,joined:'Member since '+new Date(data.joinedAt).toLocaleDateString(),points:data.points,members:data.members,rank:'#'+data.rank,referrals:data.referrals}))$(id).textContent=value;
 $('checkin').disabled=data.checkedIn;$('checkin').textContent=data.checkedIn?'Checked in today':'Check in';
 $('profile').elements.name.value=data.name;$('referral').hidden=data.referred;
 if(invitation&&!$('referral').elements.code.value)$('referral').elements.code.value=invitation;
 $('rewardSummary').textContent=rewards.level+' member · '+rewards.streak+' day streak · '+rewards.weekDays+'/5 weekly check-ins · '+rewards.config.daily+' points per check-in';
 $('badges').textContent=rewards.badges.length?'Achievements: '+rewards.badges.join(' · '):'No achievements yet';
 renderList('leaderboard',board.items.map(x=>'#'+x.rank+' '+x.alias+' — '+x.points+' points'));
 renderHistory(history,false);
 $('rewardAdmin').hidden=true;$('currentConfig').textContent='';
 if(member.role==='admin'){const cfg=await api('admin/rewards');if(version!==refreshVersion)return;$('currentConfig').textContent=Object.entries(cfg).map(([k,v])=>k+': '+v).join(' · ');$('rewardAdmin').hidden=false;}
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
