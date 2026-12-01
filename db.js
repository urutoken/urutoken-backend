const {Pool}=require('pg');require('dotenv').config();const {databaseOptions}=require('./community/db-security');
module.exports=new Pool(databaseOptions());
