// Stage 11D: actual local HTTP server, disposable PostgreSQL, Chromium.
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {mkdir}=require('node:fs/promises');
const {chromium}=require('playwright');
const base='http://127.0.0.1:8765';
const headers={Origin:base,'Content-Type':'application/json'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('local preview runtime and browser verification',{timeout:120000},async()=>{
 const child=spawn(process.execPath,['community/local-preview.js'],{env:{PATH:process.env.PATH||'',SystemRoot:process.env.SystemRoot||''},stdio:['ignore','pipe','pipe']});
 let output='',errors='',browser;child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>errors+=b);
 const exited=new Promise(resolve=>child.once('exit',resolve));
 try{
 for(let i=0;i<100&&!/admin login:/.test(output);i++){if(child.exitCode!==null)throw Error('Preview exited: '+errors);await sleep(250);}
 const credentials=Object.fromEntries([...output.matchAll(/(member|admin) login: ([^ ]+) \/ ([a-f0-9]{36})/g)].map(m=>[m[1],{email:m[2],password:m[3]}]));
 assert.ok(credentials.member&&credentials.admin,'Both demo accounts must start');
 const post=(url,body,extra={})=>fetch(base+url,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
 const auth='/api/community/auth';
 assert.equal((await post('/api/buy',{})).status,503);
 assert.equal((await fetch(base+'/api/user/example')).status,503);
 assert.equal((await post(auth+'/register',{email:'external@invalid.example'})).status,400);
 assert.equal((await post(auth+'/login',credentials.member,{Origin:'https://wrong.example'})).status,403);
 const member=await (await post(auth+'/login',credentials.member)).json();
 assert.ok(member.token);
 const bearer={Authorization:'Bearer '+member.token};
 assert.equal((await fetch(base+auth+'/admin/check',{headers:bearer})).status,403);
 const compliance=await fetch(base+auth+'/compliance',{headers:bearer});
 assert.equal(compliance.status,200);
 assert.equal((await compliance.json()).eligible,false);
 assert.equal((await post(auth+'/register',{email:'browser@example.test'})).status,200);
 const inbox=await (await fetch(base+'/preview-mail')).json();
 const verify=inbox.find(x=>x.email==='browser@example.test'&&x.purpose==='verify');
 assert.ok(verify&&verify.link.startsWith(base+'/community/verify#token='));
 await mkdir('preview-screenshots',{recursive:true});
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:900}});
 const signer=require('ethers').Wallet.createRandom();
 await context.exposeBinding('demoSign',async(_source,hex,wallet)=>{assert.equal(wallet.toLowerCase(),signer.address.toLowerCase());const bytes=require('ethers').getBytes(hex);assert.match(Buffer.from(bytes).toString('utf8'),/^URU wallet ownership verification\n/);return signer.signMessage(bytes);});
 await context.addInitScript(({address})=>{window.ethereum={request:async({method,params})=>{if(method==='eth_requestAccounts')return [address];if(method==='eth_chainId')return '0x1';if(method==='personal_sign')return window.demoSign(...params);throw Error('Unexpected wallet method: '+method);}};},{address:signer.address});
 const page=await context.newPage();const failures=[];
 // Poll from Node instead of evaluating strings inside the CSP-protected page.
 async function waitText(selector,predicate){const end=Date.now()+15000;let value;do{value=await page.locator(selector).textContent({timeout:5000});if(predicate(value))return;await sleep(100);}while(Date.now()<end);assert.fail('Timed out waiting for '+selector+'; last text: '+value);}

 page.on('pageerror',e=>failures.push(e.message));
 page.on('console',m=>{if(m.type()==='error')failures.push(m.text());});
 await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 async function signIn(role){
 await page.goto(base+'/community/');
 await page.locator('#login input[name=email]').fill(credentials[role].email);
 await page.locator('#login input[name=password]').fill(credentials[role].password);
 await page.locator('#login button').click();
 await waitText('#status',v=>v==='Signed in.');
 assert.ok(await page.locator('#dashboard').isVisible());
 assert.ok((await page.locator('#uid').textContent()).startsWith('URU-'));
 }
 async function capture(name){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow: '+name);await page.screenshot({path:'preview-screenshots/'+name+'.png',fullPage:true});}
 for(const width of [1440,390]){
 await page.setViewportSize({width,height:900});
 await signIn('member');
 assert.equal(await page.locator('#adminPanel').isVisible(),false);
 assert.equal(await page.locator('#complianceAdmin').isVisible(),false);
 assert.match(await page.locator('#complianceStatus').textContent(),/Presale unavailable/);
 await page.locator('#complianceRequest input[name=adult]').check();
 await page.locator('#complianceRequest button').click();
 await waitText('#status',v=>v==='Information request recorded; verification unavailable.');
 await capture('compliance-member-'+width);
 await page.locator('#walletConnect').click();
 await waitText('#status',v=>v==='Wallet ownership verified.');
 assert.equal(await page.locator('#walletStatus').textContent(),'Verified: '+signer.address.toLowerCase());
 assert.match(await page.locator('#walletHistory').textContent(),/Ready to load/);
 await page.locator('#purchaseLoad').click();
 await waitText('#walletHistory',v=>v==='No verified records available. History may be incomplete.');
 assert.equal(await page.locator('#purchaseItems').count(),1);
 assert.equal(await page.locator('#purchaseItems a').count(),0);
 await capture('purchase-history-'+width);
 // Insert synthetic evidence through the same reconciliation engine, directly into the disposable schema.
 const {Pool}=require('pg');
 const fixturePool=new Pool({connectionString:'postgres://uru_preview:uru_local_preview_only@127.0.0.1:55439/uru_preview',ssl:false});
 try {
 const schemas=await fixturePool.query("SELECT nspname FROM pg_namespace WHERE nspname ~ '^preview_[0-9a-f]{32}
 await capture('wallet-member-'+width);
 await page.locator('#walletUnlink input[name=password]').fill(credentials.member.password);
 await page.locator('#walletUnlink button').click();
 await waitText('#status',v=>v==='Wallet unlinked.');
 assert.equal(await page.locator('#walletStatus').textContent(),'Not linked.');
 assert.equal(await page.locator('#purchaseLoad').isVisible(),false);
 assert.equal(await page.locator('#purchaseItems').textContent(),'');
 assert.match(await page.locator('#walletHistory').textContent(),/Unavailable/);
 if(width===1440){await page.locator('#checkin').click();await waitText('#points',v=>Number(v)>0);}
 await capture('member-'+width);
 await page.locator('#logout').click();await page.locator('#access').waitFor({state:'visible'});
 await signIn('admin');assert.ok(await page.locator('#adminPanel').isVisible());assert.ok(await page.locator('#complianceAdmin').isVisible());assert.match(await page.locator('#complianceQueue').textContent(),/pending/);await capture('admin-'+width);await capture('compliance-admin-'+width);
 await page.locator('#logout').click();await page.locator('#access').waitFor({state:'visible'});
 await page.goto(base+'/community/treasury/');
 await waitText('#liqStatus',v=>v==='No verified blockchain snapshot available.');
 assert.match(await page.locator('#status').textContent(),/Documentation only/);
 await capture('treasury-liquidity-'+width);
 }
 await page.goto(verify.link);
 await page.locator('#activate input[name=name]').fill('Browser Test');
 await page.locator('#activate input[name=password]').fill('local-browser-test-password');
 await page.locator('#activate button').click();
 await waitText('#status',v=>v==='Account activated. Sign in.');
 assert.equal((await post(auth+'/forgot-password',{email:'browser@example.test'})).status,200);
 const reset=(await (await fetch(base+'/preview-mail')).json()).find(x=>x.email==='browser@example.test'&&x.purpose==='reset');
 assert.ok(reset);await page.goto(reset.link);
 await page.locator('#reset input[name=password]').fill('local-browser-reset-password');
 await page.locator('#reset button').click();
 await waitText('#status',v=>v==='Password updated. Sign in.');
 assert.equal((await post(auth+'/login',{email:'browser@example.test',password:'local-browser-reset-password'})).status,200);
 assert.deepEqual(failures,[]);
 }finally{if(browser)await browser.close();child.kill('SIGTERM');await Promise.race([exited,sleep(4000)]);if(child.exitCode===null)child.kill('SIGKILL');}
});
");
 assert.equal(schemas.rowCount,1,'Expected exactly one disposable preview schema');
 const schema=schemas.rows[0].nspname;
 const c=await fixturePool.connect();
 try{
 await c.query('SET search_path TO '+schema);
 const {iface}=require('./presale-security');
 const sale='0x'+'22'.repeat(20),tx='0x'+'ab'.repeat(32),blockHash='0x'+'cd'.repeat(32),zero='0x'+'00'.repeat(20);
 const event=iface.encodeEventLog(iface.getEvent('PurchasedWithETH'),[signer.address,10n**17n,10n**18n,25n*10n**18n,zero,0n]);
 const provider={getNetwork:async()=>({chainId:1n}),getTransactionReceipt:async()=>({status:1,hash:tx,blockNumber:10,blockHash,logs:[{address:sale,...event}]}),getBlock:async x=>({number:x==='finalized'?20:10,hash:blockHash,timestamp:1700000000})};
 const {reconcilePurchase}=require('./purchase-sync');
 assert.deepEqual(await reconcilePurchase({provider,pool:c,contract:sale,input:{wallet:signer.address,tx_hash:tx},environment:'staging'}),{created:true});
 assert.deepEqual(await reconcilePurchase({provider,pool:c,contract:sale,input:{wallet:signer.address,tx_hash:tx},environment:'staging'}),{created:false});
 await page.locator('#purchaseLoad').click();
 await waitText('#walletHistory',v=>v==='Verified records only.');
 assert.match(await page.locator('#purchaseItems').textContent(),/25(?:\.0+)? URU/);
 assert.match(await page.locator('#purchaseItems').textContent(),/2023-11-14/);
 assert.equal(await page.locator('#purchaseItems a').getAttribute('href'),'https://etherscan.io/tx/'+tx);
 // Explicitly mark the artifact as synthetic without weakening production rendering.
 await page.locator('#walletHistory').evaluate(el=>{el.textContent='SYNTHETIC TEST DATA — NOT A REAL PURCHASE';});
 await capture('purchase-history-synthetic-'+width);
 await c.query('DELETE FROM community_verified_purchases WHERE tx_hash=$1',[tx]);
 }finally{c.release();}
 }finally{await fixturePool.end();}

 await capture('wallet-member-'+width);
 await page.locator('#walletUnlink input[name=password]').fill(credentials.member.password);
 await page.locator('#walletUnlink button').click();
 await waitText('#status',v=>v==='Wallet unlinked.');
 assert.equal(await page.locator('#walletStatus').textContent(),'Not linked.');
 assert.equal(await page.locator('#purchaseLoad').isVisible(),false);
 assert.equal(await page.locator('#purchaseItems').textContent(),'');
 assert.match(await page.locator('#walletHistory').textContent(),/Unavailable/);
 if(width===1440){await page.locator('#checkin').click();await waitText('#points',v=>Number(v)>0);}
 await capture('member-'+width);
 await page.locator('#logout').click();await page.locator('#access').waitFor({state:'visible'});
 await signIn('admin');assert.ok(await page.locator('#adminPanel').isVisible());assert.ok(await page.locator('#complianceAdmin').isVisible());assert.match(await page.locator('#complianceQueue').textContent(),/pending/);await capture('admin-'+width);await capture('compliance-admin-'+width);
 await page.locator('#logout').click();await page.locator('#access').waitFor({state:'visible'});
 await page.goto(base+'/community/treasury/');
 await waitText('#liqStatus',v=>v==='No verified blockchain snapshot available.');
 assert.match(await page.locator('#status').textContent(),/Documentation only/);
 await capture('treasury-liquidity-'+width);
 }
 await page.goto(verify.link);
 await page.locator('#activate input[name=name]').fill('Browser Test');
 await page.locator('#activate input[name=password]').fill('local-browser-test-password');
 await page.locator('#activate button').click();
 await waitText('#status',v=>v==='Account activated. Sign in.');
 assert.equal((await post(auth+'/forgot-password',{email:'browser@example.test'})).status,200);
 const reset=(await (await fetch(base+'/preview-mail')).json()).find(x=>x.email==='browser@example.test'&&x.purpose==='reset');
 assert.ok(reset);await page.goto(reset.link);
 await page.locator('#reset input[name=password]').fill('local-browser-reset-password');
 await page.locator('#reset button').click();
 await waitText('#status',v=>v==='Password updated. Sign in.');
 assert.equal((await post(auth+'/login',{email:'browser@example.test',password:'local-browser-reset-password'})).status,200);
 assert.deepEqual(failures,[]);
 }finally{if(browser)await browser.close();child.kill('SIGTERM');await Promise.race([exited,sleep(4000)]);if(child.exitCode===null)child.kill('SIGKILL');}
});
