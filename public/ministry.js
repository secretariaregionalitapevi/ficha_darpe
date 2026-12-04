'use strict';
((root,factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DarpeMinistry=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
 const LABELS={anciao:'Ancião',cooperador:'Cooperador do Ofício',encarregado_regional:'Encarregado Regional',encarregado_local:'Encarregado Local'};
 const KEYS=Object.keys(LABELS);
 function requireMinistry(raw){
  const values=Object.fromEntries(KEYS.map(key=>[key,typeof raw?.[key]==='string'?raw[key].trim():'']));
  const missing=KEYS.filter(key=>!values[key]||/^(?:não informado|nao informado|não cadastrado|nao cadastrado|[-—])$/i.test(values[key]));
  if(missing.length)throw Object.assign(Error('A relação ministerial da comum está incompleta: '+missing.map(key=>LABELS[key]).join(', ')+'. Solicite a atualização da mesma relação utilizada nas cartas antes de emitir a ficha.'),{status:409});
  return values;
 }
 function createController({fetchMinistry,setFields,onState=()=>{}}){
  let version=0,pending=null,state={common:'',status:'empty',values:{},message:'Selecione a comum para carregar automaticamente os responsáveis.'};
  const snapshot=()=>({...state,values:{...state.values}});
  function publish(next){state=next;setFields({...state.values});onState(snapshot());return snapshot();}
  function clear(){version++;pending=null;return publish({common:'',status:'empty',values:{},message:'Selecione a comum para carregar automaticamente os responsáveis.'});}
  function load(common,{force=false}={}){
   if(!common)return Promise.resolve(clear());
   if(!force&&state.common===common&&state.status==='ready')return Promise.resolve(publish(state));
   if(!force&&state.common===common&&state.status==='loading'){publish(state);return pending;}
   const requestVersion=++version;
   publish({common,status:'loading',values:{},message:'Consultando automaticamente o ministério da comum...'});
   pending=(async()=>{
    try{const values=requireMinistry(await fetchMinistry(common));if(requestVersion===version)publish({common,status:'ready',values,message:'Responsáveis carregados automaticamente pela comum. Confira os nomes antes de emitir.'});}
    catch(error){if(requestVersion===version)publish({common,status:'error',values:{},message:error.message||'Não foi possível consultar o ministério. Tente novamente.'});}
    return snapshot();
   })();return pending;
  }
  return {load,clear,snapshot,isReady:common=>state.status==='ready'&&state.common===common};
 }
 return {KEYS,LABELS,requireMinistry,createController};
});
