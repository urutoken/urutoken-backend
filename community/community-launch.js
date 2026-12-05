// Isolated free-community candidate; deliberately NOT a production entrypoint.
const express=require('express');
const {mountCommunity}=require('./staging');
function createCommunityCandidate(env=process.env,mount=mountCommunity){
 if(env.COMMUNITY_ENV!=='staging'||env.COMMUNITY_AUTH_ENABLED!=='true')throw Error('Approved staging configuration required; production disabled');
 const app=express();app.disable('x-powered-by');
 app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});next();});
 app.use(express.json({limit:'16kb'}));
 app.all(['/api/buy','/api/buy/*','/api/user','/api/user/*','/api/presale','/api/presale/*'],(req,res)=>res.status(503).json({error:'Financial features disabled'}));
 app.get('/',(req,res)=>res.redirect(302,'/community/'));
 if(!mount(app,env))throw Error('Community not mounted');
 app.use((err,req,res,next)=>{if(res.headersSent)return next(err);res.status(err.type==='entity.too.large'?413:500).json({error:'Request unavailable'});});
 return app;
}
if(require.main===module){try{const app=createCommunityCandidate();const port=Number(process.env.PORT||5000);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');app.listen(port,()=>console.log('Community staging candidate started'));}catch{console.error('Community candidate startup blocked');process.exitCode=1;}}
module.exports={createCommunityCandidate};
