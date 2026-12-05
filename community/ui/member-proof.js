'use strict';
(async()=>{const proof=new URLSearchParams(location.hash.slice(1)).get('proof');history.replaceState(null,'',location.pathname);
 const out=document.getElementById('proofResult');
 if(!proof||!/^[a-f0-9]{64}$/.test(proof)){out.textContent='Invalid or expired membership proof.';return;}
 try{const r=await fetch('/api/community/auth/member-proof/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({proof}),cache:'no-store'});if(!r.ok)throw Error();const x=await r.json();out.textContent=x.valid===true?'Active community membership confirmed.':'Invalid or expired membership proof.';}catch{out.textContent='Verification unavailable. Please retry with a fresh proof.';}
})();