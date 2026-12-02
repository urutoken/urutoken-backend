// Stage 11N.3: real public-site verification against the local integrated bundle.
// Requires the existing loopback preview launcher, extracted website-preview and local Playwright.
// No external requests, transaction calls, form submissions, or cloud configuration.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const base='http://127.0.0.1:8765';
const root=path.resolve(__dirname,'../website-preview');
async function pages(dir){
 const entries=await fs.readdir(dir,{withFileTypes:true});
 const results=[];
 for(const e of entries){
 const p=path.join(dir,e.name);
 if(e.isDirectory())results.push(...await pages(p));
 else if(e.isFile()&&e.name.endsWith('.html'))results.push(p);
 }
 return results;
}
test('original public website: desktop/mobile rendering, links and safe integration',{timeout:240000},async()=>{
 await fs.access(path.join(root,'URU_PREVIEW_ONLY.txt'));
 const files=await pages(root);
 assert.ok(files.length>=25,'Full sanitized original website bundle required');
 const out=path.resolve(__dirname,'../public-preview-screenshots');
 await fs.mkdir(out,{recursive:true});
 const browser=await chromium.launch({headless:true});
 const failures=[],external=new Set(),checked=new Set(),anchors=new Map(),pendingAnchors=[];
 try{
 for(const width of [1440,390]){
 const context=await browser.newContext({viewport:{width,height:900}});
 await context.route('**/*',route=>{
 const req=route.request(),u=new URL(req.url());
 if(u.origin!==base){external.add(u.origin);return route.abort();}
 if(!['GET','HEAD'].includes(req.method())){failures.push('Unexpected write: '+req.url());return route.abort();}
 return route.continue();
 });
 const page=await context.newPage();
 page.on('pageerror',e=>failures.push('Page error: '+e.message));
 page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400)failures.push('HTTP '+r.status()+' '+r.url());});
 for(const file of files){
 const rel=path.relative(root,file).split(path.sep).join('/');
 const url=base+'/'+rel.split('/').map(encodeURIComponent).join('/');
 const response=await page.goto(url,{waitUntil:'load',timeout:15000});
 assert.equal(response.status(),200,rel);
 const info=await page.evaluate(()=>({
 width:document.documentElement.scrollWidth,
 title:document.title,
 forms:document.querySelectorAll('form').length,
 scripts:document.querySelectorAll('script').length,
 ids:[...document.querySelectorAll('[id]')].map(x=>x.id),
 names:[...document.querySelectorAll('a[name]')].map(x=>x.name),
 images:[...document.images].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.getAttribute('src')),
 links:[...document.querySelectorAll('a[href]')].map(a=>a.href)
 }));
 if(info.width>width+1)failures.push('Horizontal overflow: '+rel+' at '+width+'px: '+info.width);
 if(info.forms||info.scripts)failures.push('Unexpected active public content: '+rel);
 if(!info.title.trim())failures.push('Missing page title: '+rel);
 for(const img of info.images)failures.push('Broken image: '+rel+' '+img);
 anchors.set(new URL(url).pathname,new Set([...info.ids,...info.names]));
 for(const href of info.links){
 const u=new URL(href);
 if(u.origin!==base){external.add(u.origin);continue;}
 if(u.hash)pendingAnchors.push({from:rel,to:u.pathname,hash:decodeURIComponent(u.hash.slice(1))});
 u.hash='';
 if(checked.has(u.href))continue;
 checked.add(u.href);
 const r=await context.request.get(u.href,{maxRedirects:0,timeout:15000});
 if(r.status()>=400||r.status()<200)failures.push('Broken link: '+rel+' -> '+u.pathname+' '+r.status());
 if(r.status()>=300)failures.push('Unexpected redirect: '+u.pathname);
 }
 await page.screenshot({path:path.join(out,rel.replaceAll('/','_')+'-'+width+'.png'),fullPage:true});
 }
 await context.close();
 }
 for(const a of pendingAnchors){
 const key=a.to==='/'?'/index.html':a.to.endsWith('/')?a.to+'index.html':a.to;
 if(anchors.has(key)&&!anchors.get(key).has(a.hash))failures.push('Missing anchor: '+a.from+' -> '+a.to+'#'+a.hash);
 }
 const report={scope:'Local sanitized preview only',pages:files.length,viewports:[1440,390],localLinks:checked.size,externalOriginsNotVerified:[...external],failures};
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));
 assert.deepEqual(failures,[]);
 }finally{await browser.close();}
});
