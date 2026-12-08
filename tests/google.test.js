import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT} from 'jose';
import {confirmPasswordAccount,googleAccount,verifyGoogle} from '../server/google.js';
import bcrypt from 'bcryptjs';
import {randomUUID} from 'node:crypto';
import {PublicError} from '../server/domain.js';

test('existing workspace requires its password before remembering a verified Google subject',async()=>{
  const user={id:randomUUID(),email:'reader@example.test',password_hash:await bcrypt.hash('test-password',4)};
  const store={userByEmail:async email=>email===user.email?user:null};
  const identity={sub:'111',email:user.email};
  const confirm=(fields,who=identity)=>confirmPasswordAccount(store,who,fields,'fixture-secret');
  assert.deepEqual(await confirm({}),{confirmationEmail:user.email});
  await assert.rejects(confirm({password:'wrong-password'}),{status:401});
  const {receipt,user:linked}=await confirm({password:'test-password'});
  assert.equal(linked.id,user.id);
  assert.equal((await confirm({receipt})).user.id,user.id);
  assert.deepEqual(await confirm({receipt},{...identity,sub:'222'}),{confirmationEmail:user.email});
  assert.deepEqual(await confirm({receipt:'invalid'}),{confirmationEmail:user.email});
});

test('Google credentials must be signed, current, verified and issued for this client',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const audience='invoiceguard-test.apps.googleusercontent.com';
  const base={sub:'1048576',email:'person@example.test',email_verified:true,aud:audience,iss:'https://accounts.google.com',exp:Math.floor(Date.now()/1000)+60};
  const sign=(changes={})=>new SignJWT({...base,...changes}).setProtectedHeader({alg:'RS256'}).setIssuedAt().sign(privateKey);
  const identity=await verifyGoogle(await sign(),audience,publicKey);
  assert.equal(identity.sub,base.sub);
  for(const changes of [{aud:'different'},{iss:'different'},{exp:1},{email_verified:false}]){
    await assert.rejects(verifyGoogle(await sign(changes),audience,publicKey),{status:401});
  }
  const wrong=await generateKeyPair('RS256');
  await assert.rejects(verifyGoogle(await sign(),audience,wrong.publicKey),{status:401});
});
test('Google signup and returning sign-in share an owner and preserve password-account boundaries',async()=>{
  const users=[];
  const store={userById:async id=>users.find(u=>u.id===id),addUser:async user=>{
    if(users.some(u=>u.email===user.email))throw new PublicError(409,'Conflict');
    users.push(user);return user;
  }};
  const identity={email:'reader@example.test',sub:'111'};
  const [first,second]=await Promise.all([googleAccount(store,identity),googleAccount(store,identity)]);
  assert.equal(first.id,second.id);assert.equal(users.length,1);
  assert.equal((await googleAccount(store,{...identity,email:'updated@example.test'})).id,first.id);
  await assert.rejects(googleAccount(store,{...identity,sub:'222'}),{status:409});
});
