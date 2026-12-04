# Ficha D.A.R.P.E — Regional Itapevi

Aplicativo mobile independente do painel administrativo, com a mesma UI/UX e arquitetura do APP_CARTAS: entrada, estilos e busca da comum reutilizados, formulário com resumo e revisão em diálogo, Node.js 22, PWA, sessão privada, emissão de PDF e histórico do navegador.

## Acesso e execução

Destino: `APP_FICHA_DARPE`, independente de `APP_CARTAS` e `APP_VISITAS_CCB`.

```powershell
npm.cmd install
npm.cmd start
```

Endereço local: **http://127.0.0.1:3011/ficha_darpe/**. `/` e `/ficha_darpe` redirecionam para esse endereço. `PORT` permite trocar a porta. O Django e o servidor das cartas não precisam estar rodando.

No Windows, `INICIAR_DARPE.cmd` inicia o servidor em segundo plano, confirma a resposta e abre o navegador externo padrão. O script não reutiliza nem encerra outros aplicativos na porta.

## Configuração do banco

Copie `.env.example` para `.env` e configure o Supabase usado pela secretaria. O `.env` é privado e não deve ser publicado. Este aplicativo usa sua própria `SESSION_SECRET`, diferente das cartas.

Execute no SQL Editor do Supabase, nesta ordem:

1. `scripts/001_ficha_darpe.sql` — fichas de inscrição e conferência da secretaria.
2. `scripts/002_mobile_emissoes.sql` — sessão privada, idempotência, geração e armazenamento do PDF no bucket privado `fichas-darpe`.
3. `scripts/003_fichas_assinadas.sql` — integração com o painel raiz, digitalização e conclusão somente após conferência das assinaturas. Este arquivo já inclui o complemento 002; em instalações com a tabela de inscrições existente, pode ser executado diretamente.

Os arquivos podem ser reaplicados em sequência. O complemento 003 corresponde à migração `068_darpe_fichas_assinadas.sql` do painel raiz: execute um deles no banco compartilhado. Ele acrescenta a etapa documental aos cadastros existentes, preservando sua situação operacional. Não reaplique as migrações antigas depois do complemento 003, pois elas contêm versões anteriores dos triggers.

O diretório de comuns vem de `visitas_comuns`, o SAM de `musica_acompanhamento_aluno` e os nomes dos responsáveis de `cartas_ministerio_comuns`, a mesma relação utilizada nas cartas. Selecionar a comum carrega automaticamente ancião (inclusive o de assistência), cooperador do ofício, encarregado regional e encarregado local. Os campos ficam vinculados ao cadastro ministerial. A busca usa `common_code`, inclusive na ordenação, porque essa tabela não possui coluna `id`.

O servidor consulta novamente essa relação antes de emitir e conserva os nomes oficiais no snapshot da ficha, sem confiar em nomes enviados pelo navegador. Relação incompleta ou consulta indisponível bloqueia a revisão/emissão; não gera PDF com responsáveis em branco. O texto autorizado “Sem Cooperador do Ofício” é preservado somente quando já consta na relação. Alterar a comum invalida consultas anteriores e limpa os responsáveis, evitando misturar nomes de outra localidade. `DIRECTORY_SUPABASE_URL` e `DIRECTORY_SUPABASE_SECRET_KEY` permitem usar um diretório externo ao banco de emissão.

## Fluxo

Função → administração → busca e seleção da comum → formulário com identificação, endereço, contato, funções e declarações → resumo e revisão → emissão → Minhas fichas.

As funções iniciais são Músico, Organista e Encarregado. A ficha também preserva as marcações de Ministério, Atendente e Colaborador do modelo fornecido. Músico e Organista são mutuamente exclusivos. Nome, nível e instrumento selecionados no SAM são revalidados no servidor; preenchimentos manuais são identificados como declarados e aguardam conferência.

O PDF preserva os campos, a declaração e as assinaturas do modelo `FICHA_INSCRICAO_DARPE.docx`, com o cabeçalho institucional obrigatório. Nunca simula assinaturas nem aprova o cadastro. Após a emissão, o servidor envia o PDF ao webhook n8n configurado em `FICHA_DARPE_WHATSAPP_WEBHOOK_URL`; o domínio público de webhook é `webhooks.regionalitapevi.com.br`, separado do painel administrativo em `workflows.regionalitapevi.com.br`. O n8n encaminha a ficha ao WhatsApp informado no formulário, que pertence ao secretário responsável por coletar as assinaturas.

### Correção do fluxo n8n

O arquivo `scripts/n8n/ficha-darpe.workflow.json` corrige o fluxo exportado **Ficha Cadastro DARPE**: recebe POST, valida o PDF em `body.file_base64`, usa o secretário de `body.remoteJid` e o nome de `body.file_name`, e aguarda a confirmação da Evolution antes de responder ao aplicativo. O fluxo exportado anteriormente recebia GET, continha um destinatário fixo e enviava o texto `pdf` como mídia.

No editor do fluxo existente, substitua os nós pela importação do JSON corrigido, confira a credencial **Evolution Mollyn** e a instância **CCB**, salve e publique/ative. Preserve o caminho do webhook; não mantenha dois fluxos ativos no mesmo caminho. A importação está inativa para permitir a conferência antes da ativação. O arquivo contém apenas a referência da credencial, sem sua chave. Não importe como dados de teste uma ficha real. A aplicação da correção não exige executar o fluxo nem enviar WhatsApp.

Os testes `tests/n8n.test.js` validam o contrato e executam os nós de código com dados fictícios, sem conexão ao n8n ou à Evolution. Para reconstruir o JSON preservando as referências de uma exportação, use `node scripts/build-n8n-ficha-workflow.mjs CAMINHO_DO_JSON_EXPORTADO`.

## Independência e gestão

O formulário, a sessão, o histórico, a PWA e o gerador PDF pertencem integralmente a este aplicativo. O painel regional é opcional para o uso público. Configure `ADMIN_PANEL_URL` com o endereço absoluto da gestão para exibir o link **Administração**.

Quando conectado ao mesmo Supabase, as fichas aparecem automaticamente na gestão regional `/darpe/inscricoes/`, com os mesmos componentes de painel e gráficos das cartas, filtros e exportações. A secretaria anexa a ficha digitalizada, abre o documento e confirma todas as assinaturas. Só então o sistema conclui a inscrição e vincula o cadastro existente ou cria o novo cadastro oficial, sem duplicidade. O histórico mobile mostra a etapa real da secretaria. Não há conclusão automática na emissão ou no upload. Os dados pessoais dos registros existentes são preservados. O acesso municipal exclusivo Música das cartas não concede permissão DARPE.

Os cadastros DARPE existentes também têm o campo de documento no painel raiz. Novos cadastros manuais começam como rascunhos inativos e são ativados depois da conferência do documento. Os registros antigos conservam a situação operacional anterior enquanto a documentação é regularizada.

O cookie `darpe_visitor` é exclusivo de `/ficha_darpe`. PDFs e histórico são consultados apenas pela sessão proprietária. Limpar cookies remove o acesso do navegador, mas mantém os documentos na secretaria. Duplicidade é protegida no banco por CPF/comum; reenvios da mesma solicitação e sessão recuperam o resultado. Falhas de geração podem ser retomadas pela mesma ficha aberta. Registros interrompidos em `PROCESSING` precisam de conferência antes de serem marcados `FAILED` para retomada.

## Instalação no celular e publicação

Em HTTPS, use **Instalar** quando o navegador oferecer a opção. No iPhone/iPad, use Safari → Compartilhar → Adicionar à Tela de Início. O app instalado abre em janela própria, com nome e ícones próprios e escopo `/ficha_darpe/`.

Manifesto, service worker, cookies e cache são exclusivos do DARPE e não interferem no APP_CARTAS. A PWA não salva fichas, dados pessoais, sessões, respostas da API nem PDFs no cache, localStorage ou IndexedDB. Sem internet, mostra uma página para tentar novamente. Uma atualização não recarrega automaticamente formulários em andamento.

Há configuração Vercel incluída. Publique este diretório como um projeto independente e configure suas variáveis no provedor, incluindo `NODE_ENV=production` e uma `SESSION_SECRET` aleatória de pelo menos 32 caracteres. A rota pública será `https://SEU-DOMINIO/ficha_darpe/`; nenhum domínio ou deploy foi criado automaticamente.

## Validação

```powershell
npm.cmd test
npm.cmd run validate:sql
```

Os testes HTTP usam serviços simulados; o teste SQL usa PostgreSQL isolado em memória (PGlite), sem tocar o banco real. Para gerar o PDF fictício de conferência em `artifacts/`, execute os testes com `DARPE_WRITE_ARTIFACTS=1`. A pasta de artefatos não integra o deploy.
