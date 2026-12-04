'use strict';
const {fail}=require('./domain');
async function lookupPostcode(cep,fetcher=fetch){
 if(!/^\d{8}$/.test(cep||''))fail('Informe um CEP com oito dígitos.');
 let response,data;try{response=await fetcher('https://viacep.com.br/ws/'+cep+'/json/',{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();data=await response.json();}catch{fail('Consulta de CEP indisponível. Preencha o endereço manualmente.',503);}
 if(data.erro)fail('CEP não encontrado. Confira ou preencha o endereço manualmente.',404);
 if(!data.localidade||!data.uf)fail('Endereço indisponível. Preencha manualmente.',503);
 return Object.fromEntries(Object.entries({logradouro:data.logradouro,bairro:data.bairro,cidade_endereco:data.localidade,uf:data.uf,ddd:data.ddd}).map(([key,value])=>[key,String(value||'').slice(0,180)]));
}
module.exports={lookupPostcode};
