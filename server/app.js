import express from 'express';
import { confirmPasswordAccount, googleAccount, verifyGoogle } from './google.js';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { PublicError, id } from './domain.js';
import { parseUpload } from './csv.js';
import { executeRun, initialState, DEADLINE_MS } from './agents.js';

const authFields=z.strictObject({email:z.email().max(254).transform(s=>s.toLowerCase()),password:z.string().min(8).refine(s=>Buffer.byteLength(s)<=72,'Password must fit within 72 UTF-8 bytes.')});
const runFields=z.strictObject({invoiceId:id,goal:z.string().trim().min(5).max(1000),requestId:z.uuid()});
const reviewFields=z.strictObject({action:z.enum(['approve','reject','clarify']),note:z.string().trim().max(500)});
const dummyHash=bcrypt.hashSync('invalid-login-placeholder',12);
export function createApp({store,provider,secret,origins,googleClientId=null,trustProxy=false}) {
  const app=express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy',1);
  // Earlier studio builds call the backend origin directly. Route those requests
  // through the same authentication, rate limits and handlers as the current UI.
  app.use((req,_res,next)=>{
    if (/^\/(?:health|auth|invoices|uploads|samples|runs)(?:\/|$)/.test(req.path)) {
      req.url='/api'+req.url;
    }
    next();
  });
  app.use(helmet(),cors({origin:(origin,cb)=>cb(null,!origin || origins.includes(origin))}),express.json({limit:'160kb'}));
  app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  app.get('/api/health',(_req,res)=>res.json({backend:'online',aiConfigured:!!provider,databaseConfigured:!!store,authConfigured:!!secret,googleClientId}));
  app.use('/api',(_req,_res,next)=> !store || !secret ? next(new PublicError(503,'Workspace requires a configured database and JWT secret.')) : next());
  app.use('/api/auth',rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:'draft-7',legacyHeaders:false,
    message:{error:'Too many authentication attempts. Try again later.'}}));
  const session = user=>({token:jwt.sign({sub:user.id},secret,{algorithm:'HS256',expiresIn:'8h',issuer:'invoiceguard',audience:'workspace'}),email:user.email});
  app.post('/api/auth/google',async(req,res)=>{
    if(!googleClientId) throw new PublicError(503,'Google sign-in needs a configured web client ID.');
    const {credential,password,receipt}=z.strictObject({credential:z.string().min(1).max(16384),
      password:authFields.shape.password.optional(),receipt:z.string().max(2048).optional()}).parse(req.body);
    const identity=await verifyGoogle(credential,googleClientId);
    try{return res.json(session(await googleAccount(store,identity)));}
    catch(e){if(e.status!==409)throw e;}
    const linked=await confirmPasswordAccount(store,identity,{password,receipt},secret);
    if(linked.confirmationEmail)return res.status(409).json({code:'confirm_password',email:linked.confirmationEmail,error:'Confirm your InvoiceGuard password to continue with Google.'});
    res.json({...session(linked.user),receipt:linked.receipt});
  });
  app.post('/api/auth/register',async(req,res)=>{
    const {email,password}=authFields.parse(req.body);
    const password_hash=await bcrypt.hash(password,12);
    try {const user=await store.addUser({email,password_hash});res.status(201).json(session(user));}
    catch(e){if(e.status===409) throw new PublicError(409,'Account could not be created with these details.');throw e;}
  });
  app.post('/api/auth/login',async(req,res)=>{
    const fields=authFields.safeParse(req.body);
    if(!fields.success) throw new PublicError(401,'Invalid email or password.');
    const user=await store.userByEmail(fields.data.email);
    const valid=await bcrypt.compare(fields.data.password,user?.password_hash || dummyHash);
    if(!user || !valid) throw new PublicError(401,'Invalid email or password.');
    res.json(session(user));
  });
  app.use('/api',(req,_res,next)=>{
    try {
      const token=(req.get('Authorization') || '').match(/^Bearer (\S+)$/)?.[1];
      const claims=jwt.verify(token,secret,{algorithms:['HS256'],audience:'workspace',issuer:'invoiceguard'});
      req.owner=z.uuid().parse(claims.sub);
      next();
    } catch {next(new PublicError(401,'Sign in to access this workspace.'));}
  });
  app.get('/api/invoices',async(req,res)=>res.json(await store.invoices(req.owner)));
  app.post('/api/samples',async(req,res)=>{await store.seed(req.owner);res.json(await store.invoices(req.owner));});
  app.post('/api/uploads',async(req,res)=>{
    const {csv}=z.strictObject({csv:z.string()}).parse(req.body);
    const rows=parseUpload(csv);
    const fresh=[];
    for(const [index,row] of rows.entries()){
      const existing=await store.record(req.owner,'invoices',row.id);
      if (!existing) {
        if (/^INV-10[1-4](-H)?$/.test(row.id)) throw new PublicError(400,'Row '+(index+2)+': load the synthetic samples before importing their reserved IDs.');
        fresh.push(row);
      } else if (Object.keys(row).some(k=>k!=='source' && row[k]!==existing[k])) {
        throw new PublicError(409,'Row '+(index+2)+': record_id '+row.id+' already exists with different data. Give the changed invoice a new record_id and upload it again.');
      }
    }
    if(fresh.length) await store.upload(req.owner,fresh);
    res.json({inserted:fresh.length,ids:rows.map(r=>r.id)});
  });
  app.post('/api/runs',async(req,res)=>{
    const values=runFields.parse(req.body);
    await store.recover(req.owner);
    const prior=await store.byRequest(req.owner,values.requestId);
    if(prior) {
      if(prior.goal!==values.goal || prior.invoice_id!==values.invoiceId) throw new PublicError(409,'This request identifier was already used.');
      return res.json({id:prior.id});
    }
    if(!provider) throw new PublicError(503,'AI not configured');
    const invoice=await store.record(req.owner,'invoices',values.invoiceId);
    if(!invoice || invoice.source==='history') throw new PublicError(404,'Invoice unavailable.');
    let run;
    try {
      run=await store.createRun(req.owner,{invoice_id:values.invoiceId,goal:values.goal,request_id:values.requestId,
        snapshot:initialState(),deadline:new Date(Date.now()+DEADLINE_MS).toISOString()});
    } catch(e) {
      if(e.status!==409) throw e;
      const same=await store.byRequest(req.owner,values.requestId);
      if(same && same.goal===values.goal && same.invoice_id===values.invoiceId) return res.json({id:same.id});
      throw new PublicError(409,'One investigation is already active. Open it in History.');
    }
    // Deadline recovery also handles a database outage during the final status write.
    void executeRun({store,owner:req.owner,run,provider}).catch(()=>console.error('Run persistence unavailable; deadline recovery applies.'));
    res.status(202).json({id:run.id});
  });
  app.get('/api/runs',async(req,res)=>{await store.recover(req.owner);res.json(await store.history(req.owner));});
  app.get('/api/runs/:id',async(req,res)=>{
    const key=z.uuid().parse(req.params.id);
    await store.recover(req.owner);
    const run=await store.run(req.owner,key);
    if(!run) throw new PublicError(404,'Investigation unavailable.');
    const [events,decision]=await Promise.all([store.events(req.owner,key),store.decision(req.owner,key)]);
    const {worker,request_id,...publicRun}=run;
    res.json({...publicRun,events,decision});
  });
  app.post('/api/runs/:id/review',async(req,res)=>{
    const key=z.uuid().parse(req.params.id);
    const {action,note}=reviewFields.parse(req.body);
    if(action==='clarify' && !note) throw new PublicError(400,'Add a clarification question.');
    const run=await store.run(req.owner,key);
    if(!run) throw new PublicError(404,'Investigation unavailable.');
    if(run.status!=='awaiting_review') throw new PublicError(409,'A verified, reviewable run is required.');
    await store.decide(req.owner,key,action,note);
    res.json(await store.decision(req.owner,key));
  });
  app.use((_req,res)=>res.status(404).json({error:'Endpoint unavailable.'}));
  app.use((e,_req,res,_next)=>{
    if(e instanceof z.ZodError) return res.status(400).json({error:e.issues.map(i=>i.path.join('.')+' '+i.message).join(', ').slice(0,500)});
    if(e.type==='entity.too.large') return res.status(413).json({error:'Request too large.'});
    if(e.type==='entity.parse.failed') return res.status(400).json({error:'Malformed JSON.'});
    res.status(e instanceof PublicError?e.status:500).json({error:e instanceof PublicError?e.message:'Request failed. Please try again.'});
  });
  return app;
}
