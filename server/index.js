import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { makeStore } from './store.js';
import { createApp } from './app.js';
import { openAIProvider } from './agents.js';
dotenv.config({path:fileURLToPath(new URL('.env',import.meta.url)),quiet:true});
const env=process.env;
const store=env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? makeStore(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY):null;
const provider=env.OPENAI_API_KEY?openAIProvider(env.OPENAI_API_KEY,env.OPENAI_MODEL || 'gpt-4.1-mini'):null;
const secret=env.JWT_SECRET?.length>=32?env.JWT_SECRET:null;
const app=createApp({store,provider,secret,origins:(env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(s=>s.trim()),
  trustProxy:!!env.RENDER});
const port=Number(env.PORT || 4000);
app.listen(port,()=>console.log('InvoiceGuard API listening on port '+port));
