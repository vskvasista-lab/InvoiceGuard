import {createRemoteJWKSet,jwtVerify} from 'jose';
import {v5 as uuidv5} from 'uuid';
import {randomBytes} from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {z} from 'zod';
import {PublicError} from './domain.js';

const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
export async function verifyGoogle(credential,audience,keySet=keys){
  try {
    const {payload}=await jwtVerify(credential,keySet,{algorithms:['RS256'],audience,
      issuer:['https://accounts.google.com','accounts.google.com'],requiredClaims:['sub','iat','exp']});
    return z.object({sub:z.string().min(1).max(255),email:z.email().max(254),email_verified:z.literal(true)}).parse(payload);
  } catch(e) {
    if(e.code==='ERR_JWKS_TIMEOUT' || e instanceof TypeError) throw new PublicError(503,'Google verification is unavailable. Try again.');
    throw new PublicError(401,'Google could not verify this sign-in.');
  }
}

export async function googleAccount(store,{sub,email}){
  // A namespaced UUID keeps Google subjects stable alongside randomly assigned password-account IDs.
  const id=uuidv5('https://accounts.google.com/'+sub,uuidv5.URL);
  const existing=await store.userById(id);
  if(existing)return existing;
  const password_hash=await bcrypt.hash(randomBytes(32).toString('hex'),12);
  try{return await store.addUser({id,email:email.toLowerCase(),password_hash});}
  catch(e){
    if(e.status!==409)throw e;
    const concurrent=await store.userById(id);
    if(concurrent)return concurrent;
    throw new PublicError(409,'This email already has an InvoiceGuard account. Use its original sign-in method.');
  }
}

// Remember proof of both identities on this browser. This receipt cannot open a
// workspace by itself: every sign-in still requires a freshly verified Google token.
export async function confirmPasswordAccount(store,identity,{password,receipt},secret){
  const email=identity.email.toLowerCase();
  const user=await store.userByEmail(email);
  if(!user || user.id[14]!=='4')throw new PublicError(409,'Use the Google account originally used to create this workspace.');
  const options={issuer:'invoiceguard',audience:'google-password-link'};
  if(receipt){
    let proof;
    try{proof=jwt.verify(receipt,secret,{...options,algorithms:['HS256']});}catch{ /* Ask for the password again. */ }
    if(proof?.sub===user.id && proof.google===identity.sub)return {user};
  }
  if(!password)return {confirmationEmail:email};
  if(!await bcrypt.compare(password,user.password_hash))throw new PublicError(401,'Incorrect InvoiceGuard password. Try again.');
  return {user,receipt:jwt.sign({sub:user.id,google:identity.sub},secret,{...options,algorithm:'HS256',expiresIn:'30d'})};
}
