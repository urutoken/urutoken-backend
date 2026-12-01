function databaseOptions(env=process.env){
 const u=new URL(env.DATABASE_URL||'');
 if(!['postgres:','postgresql:'].includes(u.protocol))throw Error('PostgreSQL URL required');
 for(const k of ['sslmode','sslcert','sslkey','sslrootcert','ssl','uselibpqcompat'])if(u.searchParams.has(k))throw Error('Configure TLS outside connection URL');
 return {connectionString:u.href,ssl:{rejectUnauthorized:true,...(env.DATABASE_CA?{ca:env.DATABASE_CA}:{})},connectionTimeoutMillis:5000,statement_timeout:10000};
}
module.exports={databaseOptions};
