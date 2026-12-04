'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {makePdf,filename}=require('../src/pdf');
const {validate}=require('../src/domain');
const {COMMONS,payload}=require('./fixtures');
test('PDF é gerado com os dados da ficha e nome de arquivo com nome e comum congregação',async()=>{const record={id:'test',cidade:'ITAPEVI',created_at:'2026-11-27T12:34:00Z',dados:validate({...payload(),bairro:"Alphaville Industrial"},COMMONS)};const bytes=await makePdf(record);assert.ok(bytes.subarray(0,5).equals(Buffer.from('%PDF-')));assert.ok(bytes.length>3000);assert.equal(filename(record),'JOÃO DA SILVA - BR-21-0001 - CENTRAL.pdf');if(process.env.DARPE_WRITE_ARTIFACTS==='1'){fs.mkdirSync(path.join(__dirname,'../artifacts'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../artifacts/ficha-darpe-validacao.pdf'),bytes);}});
