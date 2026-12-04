// Cole este arquivo no nó Code "Validar ficha" (Run Once for All Items).
const input = $input.first().json;
const body = input.body && typeof input.body === 'object' ? input.body : input;
const remoteJid = String(body.remoteJid || body.whatsapp_secretario || '').replace(/\D/g, '');
if (!/^55\d{10,11}$/.test(remoteJid)) throw new Error('WhatsApp do secretário inválido. Confira body.remoteJid.');
const media = String(body.file_base64 || '').replace(/^data:application\/pdf;base64,/i, '').replace(/\s/g, '');
if (!media || media.length > 28000000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(media) || media.length % 4 !== 0) throw new Error('Documento base64 inválido. Confira body.file_base64.');
// Check the PDF signature without depending on Buffer in the n8n sandbox.
if (!media.startsWith('JVBERi0')) throw new Error('O documento recebido não é PDF.');
const fileName = String(body.file_name || 'Ficha_DARPE.pdf').replace(/[\/\\\r\n]/g, '_');
if (!fileName.toLowerCase().endsWith('.pdf')) throw new Error('Nome do arquivo inválido.');
const text = value => String(value || '').replace(/[\r\n]+/g, ' ').replace(/[*_~`]/g, '').trim();
const caption = [
  'A paz de Deus!',
  '',
  '📄 *PEDIDO DE INSCRIÇÃO NO D.A.R.P.E.*',
  '',
  'Segue em anexo a ficha de inscrição para participação voluntária nos atendimentos do D.A.R.P.E. da Regional Itapevi.',
  '',
  '👤 *Voluntário:* ' + text(body.nome),
  '🏛️ *Comum:* ' + text(body.comum),
  '🎼 *Instrumento:* ' + (text(body.instrumento) || 'Não informado'),
  '📍 *Município:* ' + text(body.cidade),
  '',
  '⚠️ *ORIENTAÇÕES IMPORTANTES*',
  '',
  'Solicitamos que a ficha seja conferida, assinada pelo voluntário e encaminhada ao Ministério local para as devidas assinaturas.',
  '',
  'Após a conclusão das assinaturas, o documento deverá ser entregue à Secretaria Regional da Música, conforme as orientações recebidas.',
  '',
  'Deus abençoe!',
  '',
  '🎶 *Secretaria Regional da Música*',
  '*Regional Itapevi - D.A.R.P.E.*'
].join('\n');
return [{json: {remoteJid, media, fileName, caption}}];
