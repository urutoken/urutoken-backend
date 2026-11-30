const test=require('node:test');
const assert=require('node:assert/strict');
const {passwordHash,passwordMatches,normalizeEmail,validPassword,hash,token}=require('./auth');
test('email normalization and validation',()=>{assert.equal(normalizeEmail(' Alice@Example.com '),'alice@example.com');assert.equal(normalizeEmail('bad'),null);});
test('password policy',()=>{assert.equal(validPassword('short'),false);assert.equal(validPassword('long-password-123'),true);assert.equal(validPassword('x'.repeat(257)),false);});
test('password hashing and verification',async()=>{const p='long-password-123';const a=await passwordHash(p),b=await passwordHash(p);assert.notEqual(a,b);assert.equal(await passwordMatches(p,a),true);assert.equal(await passwordMatches('wrong-password-123',a),false);});
test('tokens and digests',()=>{const a=token(),b=token();assert.match(a,/^[a-f0-9]{64}$/);assert.notEqual(a,b);assert.notEqual(hash(a),a);assert.equal(hash(a),hash(a));});
