const test=require('node:test');const assert=require('node:assert/strict');const {EventEmitter}=require('node:events');const {databaseOptions}=require('./db-security');const {paymentGuard}=require('./payment-guard');
test('TLS verification required and URL overrides rejected',()=>{assert.equal(databaseOptions({DATABASE_URL:'postgres://u:p@localhost/db'}).ssl.rejectUnauthorized,true);assert.throws(()=>databaseOptions({DATABASE_URL:'postgres://u:p@localhost/db?sslmode=disable'}));});
test('request limit and concurrent release',()=>{let time=0;const guard=paymentGuard({limit:2,maxConcurrent:1,now:()=>time});function request(){const res=new EventEmitter();res.set=()=>{};res.status=n=>{res.code=n;return res};res.json=()=>{};guard({ip:'test'},res,()=>res.code=200);return res;}const a=request();assert.equal(a.code,200);assert.equal(request().code,429);a.emit('finish');const b=request();assert.equal(b.code,200);b.emit('close');assert.equal(request().code,429);time=60001;assert.equal(request().code,200);});
test('canonical uniqueness in isolated postgres',async()=>{const {Client}=require('pg');const url=process.env.URU_LOCAL_TEST_DATABASE_URL;assert.ok(url);assert.equal(new URL(url).hostname,'127.0.0.1');const c=new Client({connectionString:url});await c.connect();try{await c.query('BEGIN');await c.query('CREATE TEMP TABLE purchases(tx_hash text)');await c.query('CREATE UNIQUE INDEX ON purchases(lower(tx_hash))');await c.query("INSERT INTO purchases VALUES ('0xabc')");const r=await c.query("INSERT INTO purchases VALUES ('0xABC') ON CONFLICT DO NOTHING");assert.equal(r.rowCount,0);}finally{await c.query('ROLLBACK');await c.end();}});

test('actual purchase and history routers fail closed without any database or blockchain access',async()=>{
 const express=require('express');
 const dbPath=require.resolve('../db');
 const buyPath=require.resolve('../routes/buy');
 const previous=require.cache[dbPath];
 const rpc=process.env.RPC_URL;
 delete process.env.RPC_URL;
 let server,queries=0;
 require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:{query:async()=>{queries++;throw Error('Database access forbidden in gate test');}}};
 try{
 const app=express();app.use(express.json());
 app.use('/buy',require('../routes/buy'));app.use('/user',require('../routes/user'));
 server=app.listen(0,'127.0.0.1');
 await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 const base='http://127.0.0.1:'+server.address().port;
 const response=await fetch(base+'/buy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({wallet:'0x'+'11'.repeat(20),tx_hash:'0x'+'22'.repeat(32),eligible:true})});
 assert.equal(response.status,503);assert.equal((await response.json()).error,'Presale compliance not operational');
 const history=await fetch(base+'/user/0x'+'11'.repeat(20));
 assert.equal(history.status,403);assert.equal(history.headers.get('cache-control'),'no-store');
 assert.equal(queries,0);
 }finally{
 if(server)await new Promise(resolve=>server.close(resolve));
 delete require.cache[buyPath];if(previous)require.cache[dbPath]=previous;else delete require.cache[dbPath];
 if(rpc===undefined)delete process.env.RPC_URL;else process.env.RPC_URL=rpc;
 }
});
