// CI synthetic-only PostgreSQL backup/restore exercise. Fixed localhost service; no cloud credentials.
const {execFileSync}=require('node:child_process');
const {Pool}=require('pg');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const crypto=require('node:crypto');
async function drill(){
 const url=new URL(process.env.URU_LOCAL_TEST_DATABASE_URL||'');
 if(url.hostname!=='127.0.0.1'||url.port!=='5432'||url.pathname!=='/uru_auth_test'||url.username!=='uru_test'||url.password!=='disposable_ci_only'||url.search||url.hash||process.env.CI!=='true')throw Error('Synthetic CI database only');
 const suffix=crypto.randomBytes(8).toString('hex'),source='backup_'+suffix,target='restore_'+suffix;const dir=fs.mkdtempSync(path.join(os.tmpdir(),'uru-backup-'));const file=path.join(dir,'synthetic.dump');
 const root=new Pool({connectionString:url.href});let src,dst;const made=[];
 const command=(bin,args)=>execFileSync(bin,args,{env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'uru_test',PGPASSWORD:'disposable_ci_only',PGSSLMODE:'disable'},stdio:'pipe',timeout:60000});
 try{
 for(const name of [source,target]){await root.query('CREATE DATABASE '+name);made.push(name);}
 const u=new URL(url);u.pathname='/'+source;src=new Pool({connectionString:u.href});u.pathname='/'+target;dst=new Pool({connectionString:u.href});
 for(const name of require('./infrastructure').migrations)await src.query(fs.readFileSync(path.join(__dirname,name),'utf8'));
 const id=crypto.randomUUID();await src.query("INSERT INTO community_members(id,email,password_hash,display_name,status,email_verified_at) VALUES($1,'backup@example.test','disabled','Synthetic','active',now())",[id]);await src.query("INSERT INTO community_sessions(token_hash,member_id,expires_at) VALUES('synthetic-hash',$1,now()+interval '1 hour')",[id]);
 command('pg_dump',['--format=custom','--no-owner','--no-acl','--file',file,source]);const checksum=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 command('pg_restore',['--exit-on-error','--no-owner','--no-acl','--dbname',target,file]);
 const r=await dst.query("SELECT m.id,m.email,s.token_hash FROM community_members m JOIN community_sessions s ON s.member_id=m.id");if(r.rowCount!==1||r.rows[0].id!==id||r.rows[0].email!=='backup@example.test'||r.rows[0].token_hash!=='synthetic-hash')throw Error('Restore mismatch');
 await dst.query("DELETE FROM community_sessions WHERE member_id=$1",[id]);if((await dst.query('SELECT count(*)::int AS n FROM community_sessions')).rows[0].n!==0)throw Error('Revocation mismatch');
 console.log('Synthetic backup and restore passed; SHA256 '+checksum);
 }finally{if(src)await src.end();if(dst)await dst.end();for(const name of made.reverse())await root.query('DROP DATABASE '+name);await root.end();fs.rmSync(dir,{recursive:true,force:true});}
}
drill().catch(()=>{console.error('Synthetic backup drill failed');process.exitCode=1;});
