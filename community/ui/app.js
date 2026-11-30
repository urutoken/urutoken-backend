'use strict';
const $=id=>document.getElementById(id);
let session='',data=null,linkToken='';
const fragment=new URLSearchParams(location.hash.slice(1));linkToken=fragment.get('token')||'';
const invitation=new URLSearchParams(location.search).get('ref')||'';
history.replaceState(null,'',location.pathname);
const message=t=>{$('status').textContent=t;};
const fields=form=>Object.fromEntries(new FormData(form));
async function api(route,body){
 const headers={};if(session)headers.Authorization='Bearer '+session;
 if(body!==undefined)headers['Content-Type']='application/json';
 const r=await fetch('/api/community/auth/'+route,{method:body===undefined?'GET':'POST',headers,cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!r.ok){if(r.status===401&&session){session='';showAccess();}throw Error('Request failed ('+r.status+'). Check your details or try again.');}
 return r.json();
}
function showAccess(){$('access').hidden=false;$('dashboard').hidden=true;$('logout').hidden=true;data=null;}
async function refresh(){
 data=await api('dashboard');$('access').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;
 for(const [id,value] of Object.entries({welcome:'Welcome, '+data.name,name:data.name,uid:data.uruId,joined:'Member since '+new Date(data.joinedAt).toLocaleDateString(),points:data.points,members:data.members,rank:'#'+data.rank,referrals:data.referrals}))$(id).textContent=value;
 $('checkin').disabled=data.checkedIn;$('checkin').textContent=data.checkedIn?'Checked in today':'Check in';
 $('profile').elements.name.value=data.name;$('referral').hidden=data.referred;
 if(invitation&&!$('referral').elements.code.value)$('referral').elements.code.value=invitation;
}
function action(id,fn,event='click'){$(id).addEventListener(event,async e=>{e.preventDefault();const control=event==='submit'?e.submitter:e.currentTarget;if(control)control.disabled=true;try{await fn(e); }catch(err){message(err.message);}finally{if(control&&id!=='checkin')control.disabled=false;if(id==='checkin'&&(!data||!data.checkedIn))$('checkin').disabled=false;}});}
action('login',async()=>{const r=await api('login',fields($('login')));session=r.token;$('login').reset();await refresh();message('Signed in.');},'submit');
action('register',async()=>{await api('register',fields($('register')));message('If eligible, a verification email will arrive.');},'submit');
action('resend',async()=>{await api('resend-verification',fields($('register')));message('If eligible, a verification email will arrive.');});
action('forgot',async()=>{await api('forgot-password',fields($('register')));message('If eligible, a password reset email will arrive.');});
action('activate',async()=>{await api('verify',{...fields($('activate')),token:linkToken});linkToken='';$('activate').reset();$('activate').hidden=true;message('Account activated. Sign in.');},'submit');
action('reset',async()=>{await api('reset-password',{...fields($('reset')),token:linkToken});linkToken='';$('reset').reset();$('reset').hidden=true;message('Password updated. Sign in.');},'submit');
action('logout',async()=>{await api('logout',{});session='';showAccess();message('Signed out.');});
action('checkin',async()=>{const r=await api('daily-check-in',{});await refresh();message(r.awarded?'50 points added.':'Already checked in.');});
action('profile',async()=>{await api('profile',fields($('profile')));await refresh();message('Profile saved.');},'submit');
action('referral',async()=>{await api('referral',fields($('referral')));await refresh();message('Invitation recorded.');},'submit');
action('copy',async()=>{const u=new URL('/community/',location.origin);u.searchParams.set('ref',data.referralCode);await navigator.clipboard.writeText(u.href);message('Referral link copied.');});
action('resetRequest',async()=>{try{await api('logout',{});}finally{session='';showAccess();message('Enter your email below and select Forgot password.');}});
if(linkToken&&location.pathname.endsWith('/verify'))$('activate').hidden=false;
if(linkToken&&location.pathname.endsWith('/reset'))$('reset').hidden=false;
