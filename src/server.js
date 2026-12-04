'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
for(const name of ['.env.local','.env']){const file=path.join(root,name);if(fs.existsSync(file))process.loadEnvFile(file);}
const {Store}=require('./store');
const {BASE,ROLES,FUNCTIONS,FIELDS,CONSENT,DECLARATION,city,uuid,validate,fail,fingerprint,localDay}=require('./domain');
const {visitorSession,csrfToken,equal}=require('./session');
const {makePdf,filename}=require('./pdf');
const {requireMinistry}=require('../public/ministry');
const {lookupPostcode}=require('./postcode');
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});res.end(JSON.stringify(data));};
async function body(req){let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>24000)fail('A ficha excede o tamanho permitido.',413);}try{const data=JSON.parse(text);if(!data||Array.isArray(data)||typeof data!=='object')fail('Dados inválidos.');return data;}catch(error){if(error.status)throw error;fail('Dados inválidos.');}}
function createHandler({store=new Store(),pdf=makePdf,env=process.env}={}){
 const secret=env.SESSION_SECRET||store.key;
 const production=env.NODE_ENV==='production';
 return async function handler(req,res){
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  try{
   const url=new URL(req.url,'http://app.invalid'),route=url.pathname;
   if((route==='/'||route===BASE)&&['GET','HEAD'].includes(req.method)){res.writeHead(302,{Location:BASE+'/','Cache-Control':'no-store'});return res.end();}
   if(route===BASE+'/api/health'&&req.method==='GET')return json(res,200,{ok:true,app:'ficha-darpe',base:BASE,configured:store.configured});
   if(route.startsWith(BASE+'/api/')){
    if(!store.configured||!secret)fail('Configure a conexão do aplicativo com o Supabase no servidor.',503);
    if(production&&(!env.SESSION_SECRET||env.SESSION_SECRET.length<32))fail('Configure a chave privada de sessão do aplicativo.',503);
    const owner=visitorSession(req,res,secret,production);
    if(!['GET','POST'].includes(req.method))fail('Método não permitido.',405);
    if(req.method==='POST'){
     if(!equal(req.headers['x-csrf-token'],csrfToken(owner,secret)))fail('Sessão inválida. Recarregue o aplicativo e tente novamente.',403);
     if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail('Origem da solicitação inválida.',403);
    }
    if(route===BASE+'/api/bootstrap'&&req.method==='GET')return json(res,200,{commons:await store.commons(),roles:ROLES,functions:FUNCTIONS,fields:FIELDS,consent:CONSENT,declaration:DECLARATION,csrf:csrfToken(owner,secret),today:localDay(),admin_url:/^https?:\/\//.test(env.ADMIN_PANEL_URL||'')?env.ADMIN_PANEL_URL:production?null:'http://127.0.0.1:8000/darpe/inscricoes/'});
    if(route===BASE+'/api/cep'&&req.method==='GET')return json(res,200,{address:await lookupPostcode(url.searchParams.get('cep'))});
    if(route===BASE+'/api/people'&&req.method==='GET'){
     const type=url.searchParams.get('funcao'),common=url.searchParams.get('comum'),q=(url.searchParams.get('q')||'').trim().slice(0,120);
     if(!Object.hasOwn(ROLES,type)||!(await store.commons()).some(row=>row.comum===common))fail('Selecione a função e uma comum válida.');
     if(q.length<2)return json(res,200,{people:[]});
     return json(res,200,{people:await store.people(common,type,q)});
    }
    if(route===BASE+'/api/ministry'&&req.method==='GET'){
     const common=url.searchParams.get('comum');if(!(await store.commons()).some(row=>row.comum===common))fail('Selecione uma comum válida.');return json(res,200,{ministry:await store.ministry(common)});
    }
    if(route===BASE+'/api/fichas'&&req.method==='GET')return json(res,200,{fichas:(await store.list(owner)).map(row=>({id:row.id,nome:row.nome_completo,comum:row.comum,municipio:row.cidade,funcao:row.dados.funcao,status:row.status,inscricao_status:row.inscricao_status||'PENDENTE_DOCUMENTO',observacao:row.observacao,pdf_status:row.pdf_status,created_at:row.created_at}))});
    if(route===BASE+'/api/fichas'&&req.method==='POST'){
     const raw=await body(req);if(!uuid(raw.request_key))fail('Identificação de envio inválida. Recarregue o aplicativo.');
     const commonList=await store.commons();
     const canonical=commonList.find(row=>row.comum===raw.comum_congregacao&&city(row.municipio)===city(raw.cidade));
     if(!canonical)fail('Selecione uma comum válida da Regional Itapevi.');
     const ministry=requireMinistry(await store.ministry(canonical.comum));
     const canonicalRaw={...raw,...ministry};
     let data=validate(canonicalRaw,commonList);
     if(data.pessoa_id){const [person]=await store.people(data.comum_congregacao,data.funcao,'',data.pessoa_id);if(!person)fail('A pessoa selecionada não está mais disponível nesta comum. Confira o cadastro.',409);
      const instrument=[person.instrumento,person.tonalidade].filter(Boolean).join(' - ');
      if(!person.nivel||!instrument)fail('O SAM não possui nível e instrumento completos. Preencha manualmente e solicite conferência à secretaria.');
      data=validate({...canonicalRaw,nome_completo:person.nome,nivel_sam:person.nivel,instrumento_oficializado:instrument},commonList);
     }
     data.ministerio_origem={fonte:'cartas_ministerio_comuns',comum:canonical.comum};
     const saved=await store.reserve({id:crypto.randomUUID(),request_key:raw.request_key,owner_session:owner,payload_hash:fingerprint(data),nome_completo:data.nome_completo,cpf:data.cpf,comum:data.comum_congregacao,cidade:data.cidade,dados:data,status:'PENDENTE',pdf_status:'PROCESSING'});
     const record=saved.record;
     if(saved.generate){try{
       const bytes=await pdf(record),file=`${owner}/${record.id}.pdf`;
       await store.upload(file,bytes);await store.updatePdf(record.id,owner,{pdf_status:'READY',pdf_path:file,pdf_sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
      }catch(error){await store.updatePdf(record.id,owner,{pdf_status:'FAILED'}).catch(()=>{});throw error;}}
     return json(res,saved.generate?201:200,{id:record.id,status:'PENDENTE',pdf:BASE+`/api/fichas/${record.id}/document`});
    }
    const match=route.match(new RegExp('^'+BASE+'/api/fichas/([a-f0-9-]{36})/document$'));
    if(match&&uuid(match[1])&&req.method==='GET'){
     const record=await store.findOwn(owner,match[1]);if(!record||record.pdf_status!=='READY'||!record.pdf_path)fail('Ficha não disponível nesta sessão.',404);
     if(!record.pdf_path.startsWith(owner+'/'))fail('Ficha não disponível nesta sessão.',404);
     const bytes=await store.document(record.pdf_path);if(crypto.createHash('sha256').update(bytes).digest('hex')!==record.pdf_sha256)fail('O arquivo não passou na verificação de integridade. Procure a secretaria.',503);
     const printed=await pdf(record);
     res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'private, no-store','Content-Disposition':`attachment; filename="Ficha_DARPE.pdf"; filename*=UTF-8''${encodeURIComponent(filename(record))}`});return res.end(printed);
    }
    fail('Recurso não encontrado.',404);
   }
   if(!['GET','HEAD'].includes(req.method))fail('Método não permitido.',405);
   if(!route.startsWith(BASE+'/'))fail('Não encontrado.',404);
   const relative=route.slice(BASE.length+1)||'index.html';
   if(!/^[a-zA-Z0-9_./-]+$/.test(relative)||relative.split('/').some(part=>part==='..'||part.startsWith('.')))fail('Não encontrado.',404);
   const file=path.resolve(root,'public',relative);if(!file.startsWith(path.join(root,'public')+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())fail('Não encontrado.',404);
   const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'};
   const headers={'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'};
   if(relative==='sw.js')headers['Service-Worker-Allowed']=BASE+'/';
   res.writeHead(200,headers);if(req.method==='HEAD')return res.end();fs.createReadStream(file).pipe(res);
  }catch(error){if(!res.headersSent)json(res,error.status||500,{error:error.status?error.message:'Não foi possível concluir. Tente novamente.'});else res.destroy();}
 };
}
const handler=createHandler();
if(require.main===module)http.createServer(handler).listen(Number(process.env.PORT||3011),'127.0.0.1',()=>console.log('Ficha DARPE disponível em http://127.0.0.1:'+(process.env.PORT||3011)+BASE+'/'));
module.exports=handler;module.exports.createHandler=createHandler;
