'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),crypto=require('node:crypto');
const {createHandler}=require('../src/server');
const {COMMONS,payload}=require('./fixtures');
const {visitorSession,csrfToken}=require('../src/session');
const SECRET='test-secret-32-characters-exclusive-darpe';
async function app(t,overrides={},envOverrides={},fetcher=fetch){
 const records=new Map(),bytes=Buffer.from('%PDF-1.7 test');let uploads=0;
 const store={configured:true,key:SECRET,commons:async()=>COMMONS,people:async()=>[],ministry:async()=>({anciao:'Ancião da relação',cooperador:'Cooperador da relação',encarregado_regional:'Regional da relação',encarregado_local:'Local da relação'}),list:async owner=>[...records.values()].filter(r=>r.owner_session===owner),reserve:async record=>{record.created_at='2026-11-27T12:00:00Z';records.set(record.id,record);return {record,generate:true};},upload:async()=>{uploads++;},updatePdf:async(id,owner,patch)=>Object.assign(records.get(id),patch),findOwn:async(owner,id)=>{const record=records.get(id);return record?.owner_session===owner?record:null;},document:async()=>bytes,...overrides};
 const server=http.createServer(createHandler({store,pdf:async()=>bytes,env:{SESSION_SECRET:SECRET,...envOverrides},fetcher}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));const origin='http://127.0.0.1:'+server.address().port;
 const boot=await fetch(origin+'/ficha_darpe/api/bootstrap');const cookie=boot.headers.get('set-cookie').split(';')[0];const data=await boot.json();return {origin,cookie,csrf:data.csrf,store,records,bytes,uploads:()=>uploads};
}
test('app independente serve raiz, prefixo, manifesto e todos os assets',async t=>{const ctx=await app(t);for(const path of ['/','/ficha_darpe']){const response=await fetch(ctx.origin+path,{redirect:'manual'});assert.equal(response.status,302);assert.equal(response.headers.get('location'),'/ficha_darpe/');}const response=await fetch(ctx.origin+'/ficha_darpe/');const html=await response.text();assert.equal(response.status,200);assert.ok(html.includes('Ficha DARPE'));assert.ok(!html.includes('{%'));for(const match of html.matchAll(/(?:href|src)="(\/ficha_darpe\/[^"#]+)"/g)){assert.equal((await fetch(ctx.origin+match[1])).status,200,match[1]);}const manifest=await(await fetch(ctx.origin+'/ficha_darpe/manifest.webmanifest')).json();assert.equal(manifest.scope,'/ficha_darpe/');assert.equal(manifest.display,'standalone');assert.equal((await fetch(ctx.origin+'/.env')).status,404);assert.equal((await fetch(ctx.origin+'/ficha_darpe/.env')).status,404);});
test('cookie exclusivo DARPE não compartilha a sessão do Cartas',()=>{let value;visitorSession({headers:{cookie:'cartas_visitor=not-used'}},{setHeader:(name,header)=>value=header},SECRET);assert.ok(value.startsWith('darpe_visitor='));assert.ok(value.includes('Path=/ficha_darpe;'));assert.ok(value.includes('HttpOnly'));assert.ok(value.includes('SameSite=Strict'));});
test('emissão revalida dados, preserva snapshot, armazena PDF e restringe histórico/documento',async t=>{const ctx=await app(t);const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(payload())});assert.equal(response.status,201);const result=await response.json();assert.equal(ctx.uploads(),1);const record=ctx.records.get(result.id);assert.equal(record.status,'PENDENTE');assert.equal(record.pdf_status,'READY');assert.equal(record.pdf_sha256,crypto.createHash('sha256').update(ctx.bytes).digest('hex'));const document=await fetch(ctx.origin+result.pdf,{headers:{Cookie:ctx.cookie}});assert.equal(document.status,200);assert.equal(document.headers.get('cache-control'),'private, no-store');assert.equal((await fetch(ctx.origin+result.pdf)).status,404);const own=await(await fetch(ctx.origin+'/ficha_darpe/api/fichas',{headers:{Cookie:ctx.cookie}})).json();assert.equal(own.fichas.length,1);assert.equal(own.fichas[0].cpf,undefined);const other=await(await fetch(ctx.origin+'/ficha_darpe/api/fichas')).json();assert.deepEqual(other.fichas,[]);});
test('emissão envia PDF e dados do secretário ao webhook configurado',async t=>{
 let webhook;
 const webhookFetch=async(url,options)=>{webhook={url,options};return new Response(JSON.stringify({ok:true}),{status:200,headers:{'Content-Type':'application/json'}});};
 const ctx=await app(t,{}, {FICHA_DARPE_WHATSAPP_WEBHOOK_URL:'https://workflows.regionalitapevi.com.br/webhook/ficha-darpe'}, webhookFetch);
 const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(payload())});
 assert.equal(response.status,201);
 assert.equal(webhook.url,'https://workflows.regionalitapevi.com.br/webhook/ficha-darpe');
 const body=JSON.parse(webhook.options.body);
 assert.equal(body.remoteJid,'5511912345678');
 assert.equal(body.instrumento,'VIOLINO - DÓ');
 assert.equal(body.file_name,'JOÃO DA SILVA - BR-21-0001 - CENTRAL.pdf');
 assert.equal(body.file_base64,ctx.bytes.toString('base64'));
 assert.equal((await response.json()).whatsapp.sent,true);
});
test('webhook n8n inexistente retorna diagnóstico sem impedir a emissão',async t=>{
 const webhookFetch=async()=>new Response('Webhook not found',{status:404});
 const ctx=await app(t,{}, {FICHA_DARPE_WHATSAPP_WEBHOOK_URL:'https://workflows.regionalitapevi.com.br/webhook/inativo'}, webhookFetch);
 const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(payload())});
 assert.equal(response.status,201);
 const result=await response.json();
 assert.equal(result.whatsapp.sent,false);
 assert.equal(result.whatsapp.status,404);
 assert.match(result.whatsapp.error,/Ative o fluxo/);
});
test('falhas do webhook preservam PDF e retornam diagnóstico seguro',async t=>{
 const cases=[
  {fetcher:async()=>new Response('{"success":false,"error":"segredo do provedor"}',{status:200}),message:/retornou falha/},
  {fetcher:async()=>new Response('segredo do provedor',{status:401}),message:/autenticação/},
  {fetcher:async()=>{throw Object.assign(new TypeError('fetch failed'),{cause:{code:'ENOTFOUND'}});},message:/DNS/},
  {fetcher:async()=>{throw Object.assign(new Error('timeout'),{name:'TimeoutError'});},message:/tempo limite/}
 ];
 for(const scenario of cases){
  const ctx=await app(t,{}, {FICHA_DARPE_WHATSAPP_WEBHOOK_URL:'https://example.invalid/webhook/test'},scenario.fetcher);
  const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(payload())});
  assert.equal(response.status,201);
  const result=await response.json();
  assert.equal(result.whatsapp.sent,false);
  assert.match(result.whatsapp.error,scenario.message);
  assert.ok(!JSON.stringify(result).includes('segredo do provedor'));
  assert.equal([...ctx.records.values()][0].pdf_status,'READY');
 }
});

test('CSRF e origem inválidos bloqueiam gravação',async t=>{const ctx=await app(t);const send=headers=>fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'Content-Type':'application/json',...headers},body:JSON.stringify(payload())});assert.equal((await send({})).status,403);assert.equal((await send({'X-CSRF-Token':ctx.csrf,Origin:'https://foreign.invalid'})).status,403);assert.equal(ctx.records.size,0);});
test('SAM é reconsultado no servidor e substitui dados adulterados no navegador',async t=>{const personId='22222222-2222-4222-8222-222222222222';const ctx=await app(t,{people:async(common,type,q,id)=>id===personId?[{id:personId,nome:'Pessoa do SAM',instrumento:'Clarinete',tonalidade:'Sib',nivel:'Oficializado'}]:[]});const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify({...payload(),pessoa_id:personId})});assert.equal(response.status,201);const record=[...ctx.records.values()][0];assert.equal(record.nome_completo,'Pessoa do SAM');assert.equal(record.dados.instrumento_oficializado,'CLARINETE - SIB');assert.equal(record.dados.sam_origem,'SAM');});
test('falha de armazenamento permite retomada sem marcar PDF pronto',async t=>{const ctx=await app(t,{upload:async()=>{throw Error('storage unavailable');}});const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(payload())});assert.equal(response.status,500);assert.equal([...ctx.records.values()][0].pdf_status,'FAILED');});
test('hash divergente bloqueia download corrompido',async t=>{const ctx=await app(t);const id='33333333-3333-4333-8333-333333333333';const owner=ctx.cookie.split('=')[1].split('.')[0];ctx.records.set(id,{id,owner_session:owner,pdf_status:'READY',pdf_path:`${owner}/${id}.pdf`,pdf_sha256:'bad',dados:{funcao:'musico'}});assert.equal((await fetch(ctx.origin+`/ficha_darpe/api/fichas/${id}/document`,{headers:{Cookie:ctx.cookie}})).status,503);});
test('emissão busca novamente o ministério da comum e preserva nomes canônicos no snapshot',async t=>{let calls=0;const ministry={anciao:'Ancião da assistência',cooperador:'Sem Cooperador do Ofício',encarregado_regional:'Regional cadastrado',encarregado_local:'Local cadastrado'};const ctx=await app(t,{ministry:async common=>{assert.equal(common,COMMONS[0].comum);calls++;return ministry;}});const raw={...payload(),anciao:'Nome adulterado',cooperador:'',encarregado_local:'',encarregado_regional:''};const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(raw)});assert.equal(response.status,201);assert.equal(calls,1);const record=[...ctx.records.values()][0];for(const [key,value]of Object.entries(ministry))assert.equal(record.dados[key],value);assert.equal(record.dados.ministerio_origem.fonte,'cartas_ministerio_comuns');});
test('relação ministerial incompleta bloqueia emissão e não grava nem gera PDF',async t=>{const ctx=await app(t,{ministry:async()=>({anciao:'Ancião'})});const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(payload())});assert.equal(response.status,409);assert.equal(ctx.records.size,0);assert.equal(ctx.uploads(),0);assert.match((await response.json()).error,/relação ministerial.*incompleta/);});
test('endpoint do ministério só consulta uma comum selecionada no catálogo',async t=>{let calls=0;const ctx=await app(t,{ministry:async()=>{calls++;return {};}});const response=await fetch(ctx.origin+'/ficha_darpe/api/ministry?comum=Inventada',{headers:{Cookie:ctx.cookie}});assert.equal(response.status,400);assert.equal(calls,0);});

test('bairro longo preserva a emissão da ficha',async t=>{const ctx=await app(t);const raw={...payload(),bairro:'ALPHAVILLE INDUSTRIAL'};const response=await fetch(ctx.origin+'/ficha_darpe/api/fichas',{method:'POST',headers:{Cookie:ctx.cookie,'X-CSRF-Token':ctx.csrf,'Content-Type':'application/json'},body:JSON.stringify(raw)});assert.equal(response.status,201);assert.equal(ctx.records.size,1);});

test('endpoint de busca informa categoria alternativa quando não há resultado na função selecionada',async t=>{const ctx=await app(t,{peopleSearch:async()=>({people:[],other_roles:['organista']})});const response=await fetch(ctx.origin+'/ficha_darpe/api/people?'+new URLSearchParams({funcao:'musico',comum:COMMONS[0].comum,q:'Vanessa'}),{headers:{Cookie:ctx.cookie}});assert.equal(response.status,200);assert.deepEqual(await response.json(),{people:[],other_roles:['organista']});});
