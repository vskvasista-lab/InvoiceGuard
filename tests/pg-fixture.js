// Minimal test transport for the exact PostgREST requests issued by makeStore.
// SQL, grants, ownership predicates, unique indexes and RPCs execute in real WASM PostgreSQL.
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import express from 'express';
import { makeStore } from '../server/store.js';
export async function listen(app,port=0){
  const server=await new Promise((resolve,reject)=>{const s=app.listen(port,'127.0.0.1',()=>resolve(s));s.on('error',reject);});
  return {url:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(resolve=>{server.close(resolve);server.closeIdleConnections();})};
}
export async function pgFixture() {
  const db=new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  const dir=new URL('../supabase/migrations/',import.meta.url);
  for(const file of (await readdir(dir)).sort()){
    const sql=await readFile(new URL(file,dir),'utf8');await db.exec(sql);await db.exec(sql);
  }
  await db.exec('set role service_role');
  const app=express();app.use(express.json({limit:'4mb'}));
  const ident=s=>{if(!/^[a-z_]+$/.test(s))throw Error('Unsupported test identifier');return '"'+s+'"';};
  const columns=s=>!s||s==='*'?'*':s.split(',').map(ident).join(',');
  app.post('/rest/v1/rpc/:fn',async(req,res)=>{
    try{const entries=Object.entries(req.body);
      const params=entries.map(([k],i)=>ident(k)+' => $'+(i+1)).join(',');
      await db.query('select '+ident(req.params.fn)+'('+params+')',entries.map(e=>e[1]));res.status(204).end();
    }catch(e){res.status(400).json({code:e.code,message:e.message});}
  });
  app.all('/rest/v1/:table',async(req,res)=>{
    try {
      const params=[],push=v=>{params.push(v);return '$'+params.length;};
      const table=ident(req.params.table);
      const filters=Object.entries(req.query).filter(([k])=>!['select','order','limit','columns'].includes(k));
      const where=filters.map(([key,val])=>{
        const dot=val.indexOf('.'),op={eq:'=',neq:'<>',lt:'<'}[val.slice(0,dot)];
        if(!op)throw Error('Unsupported test predicate');return ident(key)+op+push(val.slice(dot+1));
      });
      const clause=where.length?' where '+where.join(' and '):'';
      const fields=columns(req.query.select);
      let sql;
      if(req.method==='GET'){
        sql='select '+fields+' from '+table+clause;
        if(req.query.order)sql+=' order by '+req.query.order.split(',').map(part=>{const [key,dir]=part.split('.');return ident(key)+(dir==='desc'?' desc':' asc');}).join(',');
        if(req.query.limit)sql+=' limit '+push(Number(req.query.limit));
      }else if(req.method==='POST'){
        const rows=Array.isArray(req.body)?req.body:[req.body], keys=Object.keys(rows[0]);
        sql='insert into '+table+'('+keys.map(ident).join(',')+') values '+rows.map(r=>'('+keys.map(k=>push(r[k])).join(',')+')').join(',')+' returning '+fields;
      }else if(req.method==='PATCH'){
        sql='update '+table+' set '+Object.entries(req.body).map(([k,v])=>ident(k)+'='+push(v)).join(',')+clause+' returning '+fields;
      }else return res.sendStatus(405);
      const {rows}=await db.query(sql,params);
      if(req.headers.accept?.includes('vnd.pgrst.object'))return res.json(rows[0] || null);
      res.json(rows);
    }catch(e){res.status(400).json({code:e.code,message:e.message});}
  });
  const http=await listen(app);
  return {db,store:makeStore(http.url,'test-service'),url:http.url,close:async()=>{await http.close();await db.close();}};
}
