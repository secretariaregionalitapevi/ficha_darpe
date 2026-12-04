import fs from 'node:fs';
import path from 'node:path';

// Read an exported workflow, preserving credential references, never credential secrets.
const source = process.argv[2];
if (!source) throw new Error('Informe o caminho do JSON exportado do fluxo Ficha Cadastro DARPE.');
const original = JSON.parse(fs.readFileSync(source, 'utf8'));
const webhook = original.nodes.find(node => node.type === 'n8n-nodes-base.webhook');
const sender = original.nodes.find(node => node.parameters?.operation === 'send-document');
if (!webhook || !sender) throw new Error('O fluxo precisa ter um webhook e um nó Enviar documento.');
// User-confirmed connection. Never carry the ID from a different credential.
const currentCredential = sender.credentials?.evolutionApi;
const credentials = {evolutionApi: currentCredential?.name === 'Evolution Mollyn'
  ? currentCredential : {name: 'Evolution Mollyn'}};

const prepareCode = fs.readFileSync(new URL('./n8n/validar-ficha.js', import.meta.url), 'utf8');
const confirmCode = fs.readFileSync(new URL('./n8n/confirmar-envio.js', import.meta.url), 'utf8');
const workflow = {
  name: original.name,
  nodes: [
    {id: webhook.id, name: 'Webhook', type: webhook.type, typeVersion: webhook.typeVersion,
      webhookId: webhook.webhookId, position: [0, 0],
      parameters: {httpMethod: 'POST', path: webhook.parameters.path, responseMode: 'lastNode', responseData: 'firstEntryJson', options: {}}},
    {id: 'prepare-ficha', name: 'Validar ficha', type: 'n8n-nodes-base.code', typeVersion: 2,
      position: [240, 0], parameters: {jsCode: prepareCode}},
    {id: sender.id, name: 'Enviar documento', type: sender.type, typeVersion: sender.typeVersion,
      position: [480, 0], credentials,
      parameters: {resource: 'messages-api', operation: 'send-document', instanceName: 'CCB',
        remoteJid: '={{ $json.remoteJid }}', media: '={{ $json.media }}', fileName: '={{ $json.fileName }}',
        mimetype: 'application/pdf', caption: '={{ $json.caption }}', options_message: {}}},
    {id: 'confirm-ficha', name: 'Confirmar envio', type: 'n8n-nodes-base.code', typeVersion: 2,
      position: [720, 0], parameters: {jsCode: confirmCode}}
  ],
  connections: {
    Webhook: {main: [[{node: 'Validar ficha', type: 'main', index: 0}]]},
    'Validar ficha': {main: [[{node: 'Enviar documento', type: 'main', index: 0}]]},
    'Enviar documento': {main: [[{node: 'Confirmar envio', type: 'main', index: 0}]]}
  },
  settings: {executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveManualExecutions: false},
  active: false,
  pinData: {}
};
const output = path.resolve('scripts/n8n/ficha-darpe.workflow.json');
fs.mkdirSync(path.dirname(output), {recursive: true});
fs.writeFileSync(output, JSON.stringify(workflow, null, 2) + '\n');
console.log(output);
