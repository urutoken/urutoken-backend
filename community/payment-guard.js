function paymentGuard({limit=10,windowMs=60000,maxKeys=10000,maxConcurrent=8,now=Date.now}={}){
 const keys=new Map();let active=0;
 return (req,res,next)=>{
 const time=now();for(const [k,v] of keys)if(v.until<=time)keys.delete(k);
 const key=req.ip||req.socket.remoteAddress||'unknown';let entry=keys.get(key);
 if(!entry){if(keys.size>=maxKeys)return res.status(429).json({error:'Request limit reached'});entry={hits:0,until:time+windowMs};keys.set(key,entry);}
 if(entry.hits>=limit||active>=maxConcurrent){res.set('Retry-After','60');return res.status(429).json({error:'Request limit reached'});}
 entry.hits++;active++;let released=false;const release=()=>{if(!released){released=true;active--;}};res.once('finish',release);res.once('close',release);next();
 };
}
module.exports={paymentGuard};
