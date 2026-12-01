const express=require('express');
const {ethers}=require('ethers');
const pool=require('../db');
const {verifyPurchase,savePurchase,VerificationError}=require('../community/presale-security');
const router=express.Router();
const provider=process.env.RPC_URL?new ethers.JsonRpcProvider(process.env.RPC_URL):null;
router.post('/',async(req,res)=>{
 try{
 if(!provider)return res.status(503).json({success:false,error:'Verification unavailable'});
 const purchase=await verifyPurchase(provider,process.env.PRESALE_CONTRACT_ADDRESS,req.body);
 const result=await savePurchase(pool,purchase);
 res.json({success:true,message:'Finalized purchase recorded',created:result.created,purchase});
 }catch(e){
 if(e instanceof VerificationError)return res.status(e.status).json({success:false,error:e.message});
 return res.status(503).json({success:false,error:'Verification unavailable'});
 }
});
module.exports=router;
