// Cole este arquivo no nó Code "Confirmar envio" (Run Once for All Items).
const result = $input.first().json;
const data = result.data && typeof result.data === 'object' ? result.data : result;
const failed = result.error || data.error || result.success === false || result.ok === false || data.success === false || data.ok === false;
const accepted = result.key?.id || data.key?.id || result.success === true || result.ok === true || data.success === true || data.ok === true;
// A missing key alone must not throw HTTP 500 after the document has been sent.
if (failed || !accepted) return [{json: {ok: false, sent: false, error: 'O provedor não confirmou a aceitação do documento. Confira a saída do nó Enviar documento antes de reenviar.'}}];
return [{json: {ok: true, sent: true}}];
