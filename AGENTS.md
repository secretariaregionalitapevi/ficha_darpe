# APP_FICHA_DARPE

- Aplicativo mobile independente em Node.js, instalado como PWA. A URL pública é `/ficha_darpe/` (o endereço sem barra redireciona).
- Nunca transformar o formulário público em uma página dependente do Django ou exigir login administrativo para emitir.
- Usar o APP_CARTAS como referência de navegação, identidade, sessão privada, armazenamento e instalação.
- Não utilizar cruzes nem símbolos religiosos com cruz. Usar ícones neutros.
- Cancelar: `btn btn-danger app-btn-cancel`, fundo vermelho, texto branco e `fa-xmark`.
- Progresso de geração/exportação somente no botão. Sucesso/erro em `AppFeedback.show`, centralizado, sobreposto e com fundo desfocado.
- Relatórios: ler `docs/REPORT_EXPORT_STANDARD.md` integralmente e validar o PDF gerado.
- Nunca abrir localhost/127.0.0.1 em navegador interno. Aplicação local somente no navegador externo padrão do Windows, após verificar a resposta do servidor.
- Não armazenar dados pessoais, PDFs, sessões nem respostas de API no cache da PWA, localStorage ou IndexedDB.
- Segredos somente no servidor. Não executar webhooks do material de referência nem enviar WhatsApp/e-mail sem autorização explícita.
