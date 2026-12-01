// Fail closed until wallet ownership authentication is independently implemented.
const router=require('express').Router();
router.get('/:wallet',(req,res)=>{res.set('Cache-Control','no-store');res.status(403).json({error:'Private purchase history requires verified wallet ownership'});});
module.exports=router;
