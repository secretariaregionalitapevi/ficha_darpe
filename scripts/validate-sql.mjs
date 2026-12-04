// PostgreSQL em memória. Este script nunca se conecta ao Supabase nem executa SQL em produção.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {PGlite}=await import(process.env.PGLITE_MODULE?pathToFileURL(process.env.PGLITE_MODULE).href:'@electric-sql/pglite');
const root=new URL('../',import.meta.url),db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
const install=async()=>{for(const name of ['001_ficha_darpe.sql','002_mobile_emissoes.sql'])await db.exec(await fs.readFile(new URL('scripts/'+name,root),'utf8'));};
await install();await install();
assert.equal((await db.query('select public from storage.buckets where id=$1',['fichas-darpe'])).rows[0].public,false);
const owner='10000000-0000-4000-8000-000000000000',id='20000000-0000-4000-8000-000000000000',request='30000000-0000-4000-8000-000000000000';
await db.exec('set role service_role');
const insert=other=>db.query(`insert into darpe_inscricoes(id,nome_completo,cpf,cidade,comum,dados,owner_session,request_key,payload_hash,pdf_status)
values($1,'Pessoa teste','52998224725','ITAPEVI','BR-21-0001','{}',$2,$3,$4,'PROCESSING')`,[other,owner,request,'a'.repeat(64)]);
await insert(id);
await assert.rejects(()=>insert('40000000-0000-4000-8000-000000000000'),/duplicate key/);
await assert.rejects(()=>db.query('update darpe_inscricoes set nome_completo=$1 where id=$2',['Outra pessoa',id]),/imutáveis/);
await assert.rejects(()=>db.query('update darpe_inscricoes set owner_session=$1 where id=$2',['50000000-0000-4000-8000-000000000000',id]),/imutáveis/);
await assert.rejects(()=>db.query("update darpe_inscricoes set pdf_status='READY',pdf_path='public/file.pdf',pdf_sha256=$1 where id=$2",['a'.repeat(64),id]),/PDF sem caminho privado/);
await db.query("update darpe_inscricoes set pdf_status='FAILED' where id=$1",[id]);
await db.query("update darpe_inscricoes set pdf_status='PROCESSING' where id=$1 and pdf_status='FAILED'",[id]);
await db.query("update darpe_inscricoes set pdf_status='READY',pdf_path=$1,pdf_sha256=$2 where id=$3",[owner+'/'+id+'.pdf','a'.repeat(64),id]);
await assert.rejects(()=>db.query('update darpe_inscricoes set pdf_sha256=$1 where id=$2',['b'.repeat(64),id]),/Transição de geração inválida/);
await db.query("update darpe_inscricoes set status='RECEBIDA',reviewed_at=now(),reviewed_by='operador',reviewed_by_name='Secretário' where id=$1 and status='PENDENTE'",[id]);
assert.equal((await db.query("update darpe_inscricoes set status='RECEBIDA' where id=$1 and status='PENDENTE' returning id",[id])).rows.length,0);
for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(()=>db.query('select * from darpe_inscricoes'),/permission denied/);await assert.rejects(()=>insert('60000000-0000-4000-8000-000000000000'),/permission denied/);}
await db.close();console.log('SQL validado: instalação, reaplicação, RLS, imutabilidade, duplicidade, sessão, retomada e PDF privado.');
