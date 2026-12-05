// Staging-only infrastructure checks; no provisioning or network calls at import.
const {databaseOptions}=require('./db-security');
const migrations=Object.freeze(['001_schema.sql','002_auth.sql','003_rewards.sql','004_admin.sql','005_utility.sql','006_compliance.sql','007_wallet.sql','008_purchase_history.sql','009_utility_catalog.sql','010_member_proof.sql','011_security.sql','012_session_security.sql']);
function stagingDatabaseOptions(env){
 if(env.COMMUNITY_ENV!=='staging'||!env.COMMUNITY_DATABASE_URL)throw Error('Dedicated staging database required');
 const options=databaseOptions({DATABASE_URL:env.COMMUNITY_DATABASE_URL,DATABASE_CA:env.COMMUNITY_DB_CA});
 const target=u=>{const x=new URL(u);return [x.hostname.toLowerCase(),x.port||'5432',decodeURIComponent(x.pathname)].join('|');};
 if(env.DATABASE_URL&&target(env.COMMUNITY_DATABASE_URL)===target(env.DATABASE_URL))throw Error('Staging database must be separate');
 const schema=env.COMMUNITY_DB_SCHEMA;
 if(schema!==undefined&&schema!=='uru_private')throw Error('Invalid private schema');
 const u=new URL(env.COMMUNITY_DATABASE_URL);
 if(schema&&(!['uru_community_runtime'].includes(decodeURIComponent(u.username).split('.')[0])||u.search))throw Error('Private schema requires restricted runtime URL without overrides');
 return {...options,...(schema?{options:'-c search_path=uru_private,pg_catalog'}:{}),max:10,idle_in_transaction_session_timeout:15000,idleTimeoutMillis:30000};
}
function mountHealth(app,pool,{local=false}={}){
 app.get('/api/community/health/live',(req,res)=>{res.set('Cache-Control','no-store');res.json({status:'ok'});});
 let pending=null;
 app.get('/api/community/health/ready',async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(!pending){pending=(async()=>{
 try{const r=await pool.query(local?'SELECT 1 AS ok':"SELECT count(*)::int AS applied FROM community_migrations WHERE name=ANY($1::text[])",local?[]:[migrations]);
 const ready=local?r.rows[0]?.ok===1:r.rows[0]?.applied===migrations.length;
 if(!ready)console.error('Community readiness: migration count mismatch');
 return ready;}catch(e){const code=typeof e?.code==='string'&&/^[A-Z0-9_]{1,64}$/.test(e.code)?e.code:'UNKNOWN';console.error('Community readiness database error code='+code);return false;}
 })().finally(()=>{pending=null;});}
 const ok=await pending;res.status(ok?200:503).json({status:ok?'ready':'not_ready'});
 });
}
module.exports={stagingDatabaseOptions,migrations,mountHealth};
