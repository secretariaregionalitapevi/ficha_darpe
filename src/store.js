'use strict';
const {ROLES,city,code,norm,personView,fail}=require('./domain');
const {requireMinistry}=require('../public/ministry');
const headers=key=>key.startsWith('sb_')?{apikey:key}:{apikey:key,Authorization:`Bearer ${key}`};
const matchesQuery=(row,q)=>norm(q).split(' ').filter(Boolean).every(term=>norm(row.nome).includes(term));
class Store {
 constructor(env=process.env,fetcher=fetch){this.env=env;this.fetch=fetcher;this.url=env.SUPABASE_URL?.replace(/\/$/,'');this.key=env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY;this.cached=null;}
 get configured(){return !!(this.url&&this.key);}
 async api(route,{method='GET',body,directory=false,extra={}}={}){
  const url=directory?(this.env.DIRECTORY_SUPABASE_URL||this.url):this.url,key=directory?(this.env.DIRECTORY_SUPABASE_SECRET_KEY||this.key):this.key;
  if(!url||!key)fail('Configure o Supabase no servidor para continuar.',503);
  let response;try{response=await this.fetch(url.replace(/\/$/,'')+route,{method,headers:{...headers(key),'Content-Type':'application/json',...extra},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});}catch{fail('Não foi possível conectar ao serviço. Tente novamente.',503);}
  const data=response.status===204?null:await response.json().catch(()=>null);
  if(!response.ok&&route.startsWith('/rest/v1/darpe_inscricoes')&&['42703','PGRST204','PGRST205'].includes(data?.code))throw Object.assign(Error('A emissão aguarda a atualização do banco DARPE pela administração. Seus dados permanecem no formulário; não é necessário preenchê-los novamente.'),{status:503,code:data.code});
  if(!response.ok)throw Object.assign(Error(response.status===409?'Já existe uma ficha para estes dados.':'Não foi possível consultar ou salvar os dados. Confira a configuração e a instalação do banco.'),{status:response.status===409?409:503,code:data?.code});return data;
 }
 async rows(table,query={},directory=false){if(!/^[a-z_][a-z0-9_]*$/.test(table))throw Error('Tabela inválida.');const all=[];for(let offset=0;;offset+=1000){const page=await this.api(`/rest/v1/${table}?`+new URLSearchParams({select:'*',order:'id.asc',...query,limit:'1000',offset:String(offset)}),{directory});if(!Array.isArray(page))fail('Resposta inválida do serviço.',503);all.push(...page);if(page.length<1000)return all;}}
 async commons(){if(this.cached&&this.cached.until>Date.now())return this.cached.rows;const rows=(await this.rows('visitas_comuns',{select:'comum,cidade',order:'comum.asc'},true)).filter(r=>r.comum&&city(r.cidade)).map(r=>({comum:r.comum,municipio:city(r.cidade)}));this.cached={rows,until:Date.now()+300000};return rows;}
 async samRows(common,id=null){const params={select:'id,nome_aluno,comum_congregacao,municipio,instrumento,tonalidade,nivel,cargo_ministerio,status',order:'nome_aluno.asc,id.asc',comum_congregacao:/^BR-\d{2}-\d{4}$/.test(code(common))?'ilike.*'+code(common)+'*':'eq.'+common};if(id)params.id='eq.'+id;return this.rows('musica_acompanhamento_aluno',params,true);}
 async people(common,type,q='',id=null){return(await this.samRows(common,id)).map(row=>personView(row,type,common)).filter(Boolean).filter(row=>matchesQuery(row,q)).slice(0,20);}
 async peopleSearch(common,type,q=''){const rows=await this.samRows(common);const people=rows.map(row=>personView(row,type,common)).filter(Boolean).filter(row=>matchesQuery(row,q)).slice(0,20);const other_roles=people.length?[]:Object.keys(ROLES).filter(other=>other!==type&&rows.some(row=>{const view=personView(row,other,common);return view&&matchesQuery(view,q);}));return {people,other_roles};}
 async ministry(common){const rows=await this.rows('cartas_ministerio_comuns',{select:'common_code,anciao,cooperador,regional,encarregado',common_code:'eq.'+code(common),deleted_at:'is.null',order:'common_code.asc'},true);if(rows.length>1)fail('Há mais de uma relação ministerial para esta comum. Solicite a conferência antes de emitir.',409);const row=rows[0];return requireMinistry({anciao:row?.anciao,cooperador:row?.cooperador,encarregado_regional:row?.regional,encarregado_local:row?.encarregado});}
 async findOwn(owner,id){const [row]=await this.rows('darpe_inscricoes',{id:'eq.'+id,owner_session:'eq.'+owner});return row||null;}
 async list(owner){return this.rows('darpe_inscricoes',{owner_session:'eq.'+owner,select:'id,nome_completo,comum,cidade,status,inscricao_status,observacao,pdf_status,created_at,dados',order:'created_at.desc,id.asc'});}
 async reserve(record){
  try {return {record:(await this.api('/rest/v1/darpe_inscricoes',{method:'POST',body:record,extra:{Prefer:'return=representation'}}))[0],generate:true};}
  catch(error){if(error.status!==409)throw error;
   const [previous]=await this.rows('darpe_inscricoes',{request_key:'eq.'+record.request_key,owner_session:'eq.'+record.owner_session});
   if(previous){if(previous.payload_hash!==record.payload_hash)fail('Esta ficha já foi enviada. Inicie outra ficha para alterar os dados.',409);if(previous.pdf_status==='READY')return {record:previous,generate:false};
    if(previous.pdf_status==='FAILED'){const [claimed]=await this.api('/rest/v1/darpe_inscricoes?'+new URLSearchParams({id:'eq.'+previous.id,owner_session:'eq.'+record.owner_session,pdf_status:'eq.FAILED'}),{method:'PATCH',body:{pdf_status:'PROCESSING'},extra:{Prefer:'return=representation'}});if(claimed)return {record:claimed,generate:true};}
    fail('Esta ficha está sendo gerada. Atualize Minhas fichas antes de tentar novamente.',409);
   }
   fail('Já existe uma inscrição pendente ou recebida para este CPF e comum. Consulte Minhas fichas ou procure a Secretaria do DARPE.',409);
  }
 }
 async updatePdf(id,owner,patch){return this.api('/rest/v1/darpe_inscricoes?'+new URLSearchParams({id:'eq.'+id,owner_session:'eq.'+owner}),{method:'PATCH',body:patch});}
 async upload(path,pdf){const safe=path.split('/').map(encodeURIComponent).join('/');const response=await this.fetch(`${this.url}/storage/v1/object/${this.env.STORAGE_BUCKET||'fichas-darpe'}/${safe}`,{method:'POST',headers:{...headers(this.key),'Content-Type':'application/pdf','x-upsert':'true'},body:pdf,signal:AbortSignal.timeout(20000)});if(!response.ok)fail('Não foi possível guardar o PDF. Tente enviar novamente sem alterar os dados.',503);}
 async document(path){const safe=path.split('/').map(encodeURIComponent).join('/');const response=await this.fetch(`${this.url}/storage/v1/object/authenticated/${this.env.STORAGE_BUCKET||'fichas-darpe'}/${safe}`,{headers:headers(this.key),signal:AbortSignal.timeout(20000)});if(!response.ok)fail('Não foi possível abrir a ficha. Tente novamente.',503);return Buffer.from(await response.arrayBuffer());}
}
module.exports={Store,headers};
