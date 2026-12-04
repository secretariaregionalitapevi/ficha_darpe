'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const workflow = JSON.parse(fs.readFileSync(require('node:path').join(__dirname, '../scripts/n8n/ficha-darpe.workflow.json'), 'utf8'));
const run = (name, json) => vm.runInNewContext(`(function(){${workflow.nodes.find(node => node.name === name).parameters.jsCode}\n})()`, {$input: {first: () => ({json})}});

test('fluxo n8n recebe POST, aguarda envio e usa o PDF e destinatário recebidos', () => {
 const webhook = workflow.nodes.find(node => node.name === 'Webhook');
 assert.equal(webhook.parameters.httpMethod, 'POST');
 assert.equal(webhook.parameters.responseMode, 'lastNode');
 const sender = workflow.nodes.find(node => node.name === 'Enviar documento');
 assert.equal(sender.parameters.instanceName, 'CCB');
 assert.equal(sender.credentials.evolutionApi.name, 'Evolution Mollyn');
 assert.notEqual(sender.credentials.evolutionApi.id, 'KaOBtjh9OSJSOcug');
 assert.equal(sender.parameters.remoteJid, '={{ $json.remoteJid }}');
 assert.equal(sender.parameters.media, '={{ $json.media }}');
 assert.equal(sender.parameters.fileName, '={{ $json.fileName }}');
 assert.equal(sender.parameters.caption, '={{ $json.caption }}');
 const body = {remoteJid: '5511999999999', nome: 'Pessoa fictícia', comum: 'BR-21-0001 - CENTRAL', instrumento: 'VIOLINO - DÓ', cidade: 'ITAPEVI', file_name: 'Ficha_DARPE_teste.pdf', file_base64: Buffer.from('%PDF-1.7 ficticio').toString('base64')};
 const [item] = run('Validar ficha', {body});
 assert.equal(item.json.remoteJid, body.remoteJid);
 assert.equal(item.json.media, body.file_base64);
 assert.equal(item.json.fileName, body.file_name);
 assert.equal(run('Validar ficha', body)[0].json.media, body.file_base64);
 assert.equal(run('Validar ficha', {body: {...body, file_base64: 'data:application/pdf;base64,' + body.file_base64}})[0].json.media, body.file_base64);
 assert.ok(item.json.caption.startsWith('A paz de Deus!\n\n📄 *PEDIDO DE INSCRIÇÃO NO D.A.R.P.E.*'));
 assert.ok(item.json.caption.includes('👤 *Voluntário:* Pessoa fictícia'));
 assert.ok(item.json.caption.includes('🏛️ *Comum:* ' + body.comum));
 assert.ok(item.json.caption.includes('🎼 *Instrumento:* VIOLINO - DÓ'));
 assert.ok(item.json.caption.includes('📍 *Município:* ITAPEVI'));
 assert.ok(item.json.caption.includes('encaminhada ao Ministério local'));
 assert.ok(item.json.caption.endsWith('*Regional Itapevi - D.A.R.P.E.*'));
 assert.throws(() => run('Validar ficha', {body: {...body, file_base64: 'pdf'}}), /base64 inválido/);
 assert.throws(() => run('Validar ficha', {body: {...body, remoteJid: ''}}), /WhatsApp/);
 assert.throws(() => run('Validar ficha', {body: {...body, file_base64: Buffer.from('texto').toString('base64')}}), /não é PDF/);
});

test('fluxo n8n só confirma documento aceito pela Evolution e não expõe resposta do provedor', () => {
 for (const response of [{key: {id: 'fake-id'}}, {data: {key: {id: 'fake-id'}}}, {success: true}, {data: {success: true}}]) {
  const [item] = run('Confirmar envio', response);
  assert.equal(JSON.stringify(item.json), '{"ok":true,"sent":true}');
 }
 for (const response of [{}, {success: false}, {error: 'erro'}, {success: false, key: {id: 'fake-id'}}, {success: true, data: {error: 'falha'}}]) {
  const [item] = run('Confirmar envio', response);
  assert.equal(item.json.sent, false);
  assert.equal(item.json.ok, false);
 }
 assert.equal(workflow.settings.saveDataSuccessExecution, 'none');
 assert.equal(workflow.settings.saveDataErrorExecution, 'none');
});
