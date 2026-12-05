require('dotenv').config();
const {Pool}=require('pg');
const fs=require('node:fs');
const path=require('node:path');
async function main(){
 const e=process.env;
 if(e.COMMUNITY_ENV!=='staging'||!e.COMMUNITY_DATABASE_URL||e.COMMUNITY_DATABASE_URL===e.DATABASE_URL||e.COMMUNITY_MIGRATION_APPROVED!=='yes')throw new Error('Explicit dedicated staging migration approval required');
 if(e.COMMUNITY_DB_SCHEMA)throw new Error('Private cloud schema migrations require separate authorized database administration');
 const {stagingDatabaseOptions,migrations}=require('./infrastructure');
 const pool=new Pool(stagingDatabaseOptions(e));
 const c=await pool.connect();
 try{
 await c.query('BEGIN');
 await c.query('SELECT pg_advisory_xact_lock(847291)');
 await c.query('CREATE TABLE IF NOT EXISTS community_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
 for(const name of migrations){
 const found=await c.query('SELECT name FROM community_migrations WHERE name=$1',[name]);
 if(found.rowCount)continue;
 const sql=fs.readFileSync(path.join(__dirname,name),'utf8').replace(/^\s*(?:--[^\n]*\n\s*)?BEGIN;\s*/i,'').replace(/COMMIT;\s*$/i,'');
 await c.query(sql);
 await c.query('INSERT INTO community_migrations(name) VALUES($1)',[name]);
 }
 await c.query('COMMIT');console.log('Community migrations complete');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();await pool.end();}
}
main().catch(()=>{console.error('Community migration failed');process.exitCode=1;});
