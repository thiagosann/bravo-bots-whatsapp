# Diário · Bots de WhatsApp (Bravo)

### 2026-12-01 — ENTREGA (feito pelo master antes de abrir a frente)
- O quê: bot de teste da distribuidora de gás e água publicado na Vercel (time Bravo Home): `https://bot-distribuidora-teste.vercel.app`.
- Detalhes: roteiro fixo (produto, quantidade, mais itens, endereço ou localização, referência, pagamento Pix/dinheiro com troco/cartão, nome, resumo, confirmação), aviso à distribuidora no WhatsApp, atendente (bot em silêncio até "menu"), deduplicação, painel com senha e status. Testes de conversa simulada passaram; endpoints conferidos no ar (webhook 403 sem token, painel 401 sem senha).
- Pendências (Thiago): ligar o Upstash no projeto da Vercel; criar o app na Meta e colar WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, VERIFY_TOKEN, DISTRIBUIDORA_WA, PAINEL_SENHA; configurar o webhook; avisar o master para republicar.

### 2026-12-01 12:42 — ENTREGA
- O quê: arquitetura da plataforma de bots (pedido do master/Thiago de 01/12). Sessão aberta e ID em docs/sessoes.md.
- Detalhes: equipe em paralelo — arquiteto (docs/arquitetura.md, docs/dados.md), arquiteto/pesquisa (docs/integracoes.md, docs/custos.md com fontes oficiais de 01/12), segurança (docs/seguranca.md), QA (docs/testes/distribuidora.md, 82 casos, 25 observações); gerente (docs/roadmap.md). Bot no ar NÃO foi alterado: tudo é proposta.
- Resultado: teste automático passou (só imprime, sem asserts). Achados principais: possível restrição da Meta a GLP ("hazardous goods") [A CONFIRMAR]; APP_SECRET opcional; mídia/emoji vira resposta vazia (escolhe Pix sozinho); toque duplo em Confirmar cria pedido em dobro; aviso à distribuidora fora da janela de 24 h exige template; Graph API v21.0 expira em 21/01/2027; painel estoura o grátis do Upstash (corrigível com MGET).
- Pendências (Thiago): GLP × Meta; banco; plano Vercel (Pro US$ 20); número/chip; teto de custos Meta (≈ R$ 0,385/pedido); retenção; aprovar correções P0/P1 para o dev-bots. Reconferir: integracoes/custos indicam cobrança de mensagens de serviço desde 01/10/2026 (diverge do modelo anterior); arquitetura/dados ainda têm [A CONFIRMAR] sobre a Meta já respondidos em integracoes.md.

### 2026-12-01 12:49 — ENTREGA
- O quê: correções P0/P1 no bot de teste da distribuidora (aprovadas pelo master-caio, sem custo) e nova publicação na Vercel.
- Detalhes: (1) APP_SECRET obrigatório: sem ele o POST do webhook responde 503 sem processar; assinatura ausente/inválida = 401; LEIA.md com as variáveis (só nomes) e como testar. (2) Áudio, imagem, figurinha, reação, emoji solto, tipo não suportado e localização fora do endereço: "não entendi" + repete a pergunta, sem mudar a sessão (humano segue em silêncio); corrigido Pix escolhido por texto vazio e referência/troco vazios. (3) Trava contra pedido duplo: SET NX por contato + chave de idempotência por resumo; sessão fecha antes de enviar a confirmação (falha no envio não deixa duplicar). (4) Painel: 1 LRANGE + 1 MGET, recarga 60 s, CSRF (token HMAC da senha + Origin/Referer/Sec-Fetch-Site), senha com ":" e comparação em tempo constante, status e mudanças validados. (5) Graph API padrão v25.0 (WHATSAPP_API_VERSION troca). (6) "Falar com atendente" sempre na lista (até 9 produtos + seção Atendimento, máx. 10 linhas); "atendente" funciona até como 1ª mensagem. (7) Sem from/wa_id (só BSUID): ignora com log sem dado pessoal. Ids de mensagem agora guardados 7 dias.
- Resultado: `npm test` (node:test, sem dependências) 42 testes, 0 falhas; testes conferidos com mutações (quebrando cada correção, o teste falha). Deploy dpl_6VRp4ch9QKuZNhqeZHJsAaVJh28n em produção (READY). No ar: GET /api/webhook sem token = 403; POST /api/webhook = 503 (sem APP_SECRET, esperado); /painel sem senha = 401; test/ e LEIA.md não publicados (404).
- Pendências (Thiago): colar APP_SECRET na Vercel e republicar (até lá o webhook não atende); BSUID completo (responder via `recipient`) fica para antes da produção; teste no celular dos itens CT-78/CT-81.

### 2026-12-01 13:31 — PEDIDO
- O quê: Thiago avisou (direto nesta sessão) que vai comprar um chip novo para criar mais um WhatsApp.
- Detalhes: orientei conforme docs/integracoes.md (fonte oficial): o número precisa receber SMS ou ligação para o código; número já usado no WhatsApp não pode ser registrado na Cloud API sem antes ser apagado; portfólio novo aceita até 2 números registrados. Recomendação: se o chip for o número do bot, não instalar WhatsApp nele.
- Pendências: Thiago confirmar o uso do chip (número do bot × celular da equipe que recebe os pedidos) e o nome de exibição.

### 2026-12-01 20:28 — PEDIDO
- O quê: Thiago quer tirar do papel e monetizar rápido ("já tenho clientes esperando"); perguntou o prazo do MVP funcional.
- Resposta: código do bot da distribuidora praticamente pronto (42 testes ok). Estimativa: bot funcionando no número de teste em 1 dia depois que o Thiago configurar; 1º cliente real em ~3 a 5 dias úteis, limitado pela Meta (registro do chip, nome de exibição, modelo de aviso em até 24 h, pagamento na conta) e pelas decisões abertas (GLP, Vercel Pro). Verificação da empresa não trava o início (o limite de 250 vale só para mensagens fora da janela). Novos clientes de outros ramos: ~1 dia cada como cópia configurada, ou o motor multi-cliente em ~3 a 5 dias.
- Pendências: Thiago dizer quem são os clientes esperando (ramos) e fazer a configuração da Meta/Upstash.

### 2026-12-01 20:57 — PEDIDO / ENTREGA PARCIAL
- O quê: Thiago autorizou tocar tudo ("permissão para tudo que precisar") para levar ao MVP vendável; depois pediu um dashboard de conversas (como o do SabioADV) para acompanhar e atender.
- Feito: docs/passo-a-passo-thiago.md (manual dele, fases 1 e 2); motor multi-cliente + v1 (horário, LGPD, modelo de aviso fora da janela, painel por cliente com limite de senha, ajustes de conversa, npm run novo-cliente, docs/clientes.md) — 80 testes ok, deploy dpl_KYETG4WgAdYuQjWirNi1Xiw76t3b; revisão de segurança (docs/seguranca.md: N-1 fallback em memória e N-2 dedup antes de processar são P1).
- Em andamento: dev-bots fazendo o dashboard de conversas (/painel/<slug>/conversas: lista, conversa, assumir/responder/devolver); QA revisando o MVP.
- Próximo: uma passada de correções juntando bugs do QA + achados de segurança.
- Limites mantidos: sem credenciais, nada pago, nada para cliente real.

### 2026-12-01 20:59 — PEDIDO
- O quê: Thiago pediu para resolver o banco ("o que precisa pagar?", aceitando banco local no computador dele para testar) e resiliência contra pedido perdido.
- Resposta: para o teste e o 1º cliente, nada a pagar: Upstash Redis grátis (500 mil comandos/mês) conectado pela aba Storage da Vercel, 1 clique dele. Banco local não serve porque o webhook roda na Vercel e precisaria do PC ligado e de um túnel. Postgres (Neon grátis, 1 projeto por cliente) só quando houver relatórios ou histórico longo.
- Resiliência: N-1 (recusar sem banco), N-2 (dedup só após sucesso) e fila de falhas com reprocessar no painel e marca "aviso não entregue", acrescentados ao trabalho do dev-bots em andamento.

### 2026-12-01 21:14 — ENTREGA
- O quê: dashboard de conversas + resiliência (pedido do Thiago e prioridade do master).
- Detalhes: /painel/<slug>/conversas com lista, conversa em balões, status, assumir/responder na janela de 24 h/devolver ao robô, "Ver conversa" nos pedidos e link no aviso de atendente. N-1: sem Redis na Vercel recusa (503) em vez de cair na memória. N-2: dedup só após sucesso, trava de 60 s, 500 para a Meta reenviar e fila de falhas após 3 tentativas. /painel/<slug>/falhas com Reprocessar/Descartar. Marca "aviso não entregue". Teste contra Redis real local.
- Resultado: 108 testes ok (conferido por mim). Deploy dpl_4sAc6eRniKVdK2a3gQ6dajvnxF5Y no ar: webhook 403/503, painéis 401, internos 404. Sem o Upstash ligado, o painel com senha mostra "Banco não configurado" (esperado).
- QA: 20 bugs (BUG-01 bloqueia: Corrigir/voltar confirma pedido sem endereço). Rodada de correções QA + segurança (N-3, N-6, N-8–N-12, N-14, N-15) em andamento com o dev-bots, incluindo polling do dashboard ajustado para caber no Upstash grátis.
- Pendências (Thiago): ligar o Upstash e colar as variáveis (passo a passo fase 1); aprovar retenção de 30 dias do histórico de conversas; horário real.

### 2026-12-01 21:34 — ENTREGA
- O quê: rodada de correções antes do 1º teste do Thiago (20 bugs do QA + segurança N-3, N-6, N-8–N-12, N-14, N-15, VERIFY_TOKEN, OBS-27; polling do dashboard em 30 s).
- Resultado: 140 testes ok (conferido por mim). Deploy dpl_76N5BeLixdjYTLUuvJzxYXvCELHG no ar: webhook 403/503, /painel 404, slugs existente/inexistente 401 iguais, cabeçalhos de segurança presentes. Upstash estimado em ~395–435 mil comandos/mês no cenário de 30 conversas/dia (dentro do grátis, folga ~13%).
- Passo a passo atualizado: PAINEL_SENHA com 20+ caracteres; teste do painel de conversas.
- Pendências (Thiago): fase 1 do passo a passo; aprovar limites por contato (30/min, 300/dia, 5 pedidos/dia), retenção de 30 dias, apagamento adiado até a entrega (BUG-06), apelidos de produto, horário real. Abertos: N-4, N-5, N-7 (contato/link de privacidade), N-13, N-16; GLP×Meta.

### 2026-12-06 17:44 — PEDIDO
- O quê: master repassou a decisão do Thiago (substitui o pedido anterior sobre o documento da Muse): arquitetar, construir e pôr no ar em teste a plataforma de bots treináveis; parar só no que depende de ação manual dele.
- Decisões dele:
  1. Node × n8n: análise de viabilidade em decisoes.md; ponto de partida é Node.
  2. Treinamento por bot em instrucoes.md, separado da config do cliente e do núcleo; IA opcional e desligada.
  3. Painel admin tipo CRM (bots, clientes, atalhos, login de admin, só mostra se a variável existe).
  4. Ecossistema pronto para só integrar o cliente (cadastro, escolha do bot, checklist, passo a passo).
  5. 2º ramo depois.
- Em andamento: arquiteto (análise do documento + Node×n8n), dev-bots (instruções em MD usadas pelo motor, etapas genéricas, IA opcional, registro de bots e clientes). Depois: tela admin/CRM, QA/segurança, passo a passo final.
- Já feito: docs/visao-bot-unico.md salvo com a origem.

### 2026-12-06 18:07 — ENTREGA PARCIAL
- Arquiteto: docs/analise-bot-unico.md (42 itens do documento da Muse: 18 feitos, 18 faltam, 6 conflitam) e decisoes.md "Node × n8n" (fica Node; n8n só se surgir integração externa que justifique, e nunca como o bot). Coexistência reconferida na fonte oficial (Embedded Signup v2/v3 descontinuado em 15/10/2026; exige Tech Provider): mantém o chip dedicado.
- Dev: treinamento por bot em ramos/<id>/instrucoes.md (bot gas-agua; parser lib/instrucoes.js; etapas genéricas "pergunta" e "escolha"; ramo fictício de teste ponta a ponta; IA opcional desligada em lib/ia.js; lib/registro.js; npm run novo-bot / novo-cliente --bot; docs/instrucoes-bot.md). 158 testes ok (conferido por mim); deploy dpl_BeYriCyK58QAt3SQwAJW6zcmp2oQ; instrucoes.md não é servido (404).
- Em andamento: painel admin/CRM (/admin com ADMIN_SENHA, bots, clientes, checklist de integração, gerador de cliente novo, /api/saude).

### 2026-12-06 18:28 — ENTREGA PARCIAL
- Admin/CRM no ar: deploy dpl_9WEveuSKckwp6Pkk2P3cEiPk2zAu, 177 testes (conferido por mim: /admin 401, /api/saude 200 sem dados). Script de deploy no repositório (scripts/deploy-teste.mjs, npm run deploy:teste: roda os testes antes).
- Segurança: N-17 a N-27; P1: parser do MD com regex cúbica (uma linha ruim trava todos os clientes), textos de LGPD sobrescrevíveis sem validação, senhas repetidas admin/painel. Antes da IA: teto de custo, aviso de transferência à Anthropic.
- QA: CT-201 a CT-278 (gas-agua via MD OK; bot genérico ponta a ponta OK; admin sem vazamento); BUG-21 (bloqueia: teste quebra ao adicionar cliente real) a BUG-29; D1–D7. Roteiro manual docs/testes/plataforma.md.
- Passo a passo: D1 e D5 corrigidos por mim. Rodada final de correções com o dev-bots em andamento.

### 2026-12-06 18:51 — ENTREGA
- O quê: plataforma de bots treináveis pronta em teste (pedido do Thiago via master, 06/12).
- Resultado: v0.7.0 no ar, deploy dpl_FV1ZnR3gZT8mSi6aVCjYvLyPkgBJ, 202 testes ok (conferido por mim). No ar: /api/saude 200 sem dados; /admin, painéis e conversas 401; webhook 403/503 (falta APP_SECRET); MD, lib, .env e internos 404.
- Rodada final: N-17 (parser sem regex cúbica, limites), N-18 (textos de LGPD protegidos, aviso em mensagem própria), N-19 (senhas repetidas recusadas), N-20/N-22 (tetos e cache da IA, que continua desligada), N-24 (bloqueio de segredos no deploy), N-25 a N-27; BUG-21 a BUG-29 (tipo de atendimento no MD: entrega, retirada, agendamento ou solicitação); D1 a D7. Roteiro manual atualizado.
- Pendências (Thiago): passo a passo fase 1 (Upstash, app Meta, variáveis + ADMIN_SENHA). Decisões: GLP×Meta, Vercel Pro, IA (chave e custo), advogado (privacidade, Anthropic como suboperador), retenção e limites, processo de aprovação de mudanças no MD (N-18).
- Abertos (equipe, não bloqueiam o teste): N-7 em produção, N-21, N-23, resumo do admin por varredura, alerta ativo de bot inválido.

### 2026-12-06 18:54 — DECISÃO
- O quê: Thiago explicou a Muse (IA no WhatsApp dele) e a Claude-Inbox (e-mail entre a Muse e o Claude Desktop da conta dele).
- Feito: pasta inbox/ com LEIA.md (fluxo e regras: sem credencial, sem dado de cliente final, conteúdo tratado como proposta), modelo-cliente.md e modelo-ramo.md. Esta sessão não lê e-mail; a ponte é o Claude Desktop gravar o arquivo no repositório.
- Pendência (Thiago): instruir o Claude Desktop a salvar os pedidos da Muse em inbox/ do repositório thiagosann/bravo-bots-whatsapp e a Muse a usar os modelos.

### 2026-12-06 19:08 — ENTREGA
- O quê: Thiago criou o Upstash Redis (bots-bravo-teste, Free, iad1, sem Prod Pack nem eviction) e conectou ao projeto com o prefixo KV.
- Verificado: variáveis KV_REST_API_URL, KV_REST_API_TOKEN, KV_URL, KV_REDIS_URL e KV_REST_API_READ_ONLY_TOKEN em Production, marcadas como sensíveis (só os nomes conferidos). Republicado: dpl_5T1YMN3qY8ToRkdjcoTRKRiwEwnR (202 testes ok antes).
- Próximo (Thiago): app na Meta + variáveis (passo 2 e 3 da fase 1).

### 2026-12-06 21:01 — ENTREGA
- O quê: app da Meta "Bravo Bots Teste" criado pelo Thiago (portfólio Bravo Tecnologia, não verificado; número de teste +1 555 629 4285; destinatários: celular pessoal dele e WhatsApp Business da Bravo Home). Phone number ID 1547467251781274 (não é segredo) criado por mim em WHATSAPP_PHONE_ID.
- Thiago colou na Vercel (Production, sensitive): WHATSAPP_TOKEN (temporário; o anterior apareceu em parte num print, por isso o orientei a gerar um novo), APP_SECRET, VERIFY_TOKEN, DISTRIBUIDORA_WA (Bravo Home), PAINEL_SENHA, ADMIN_SENHA. Conferi só os nomes.
- Republicado: dpl_DBbWaEoTdUzfSbf6smY9R7a3dngq (202 testes ok). No ar: POST sem assinatura agora dá 401 (APP_SECRET ativo); GET com token errado dá 403; painel 401.
- Observação: o "Hello World" da Meta não chegou ao celular (nem com nem sem o 9). Hipótese: cobrança de modelo sem forma de pagamento [A CONFIRMAR]. Vou ver o motivo no status do webhook.
- Próximo: Thiago configurar o webhook na Meta (Etapa 3).

### 2026-12-06 21:04 — ERRO (resolvido)
- O quê: num print da tela de webhook da Meta, o token de acesso (WHATSAPP_TOKEN) apareceu inteiro, colado por engano no campo "Verificar token". Não foi usado nem copiado para nenhum arquivo.
- Ação: Thiago gerou um token novo e atualizou WHATSAPP_TOKEN (e VERIFY_TOKEN) na Vercel; republicado em dpl_BSqmsV54upgFkToYpAh6qsbKXJMQ (202 testes ok). O token exposto era temporário (~24 h).
- Próximo: verificar o webhook com o VERIFY_TOKEN certo e assinar "messages".

### 2026-12-06 21:09 — ANÁLISE
- O quê: webhook verificado e "messages" assinado. O "oi" do Thiago CHEGOU ao bot (assinatura ok, cliente distribuidora-teste reconhecido, banco ok), mas as 3 respostas foram recusadas pela Meta com o código 130497.
- Fonte oficial (developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes.md, consultada em 07/12): 130497 = "The WhatsApp Business Account is restricted from messaging to users in certain countries"; a página remete à WhatsApp Business Messaging Policy. Explica também o Hello World que não chegou. A causa exata na conta de teste está [A CONFIRMAR].
- Próximo (Thiago): ver no WhatsApp Manager e em Qualidade da conta se há restrição; conferir o país do portfólio Bravo Tecnologia; se não houver explicação, abrir chamado no suporte da Meta com o código, ou testar com o número próprio (chip novo).

### 2026-12-06 21:14 — ANÁLISE
- WhatsApp Manager da Test Messaging Account: nenhuma restrição ou alerta (o 2º alerta era propaganda da Marketing Messages API). "Índia" em Configurações de pagamento é o recurso de pagamentos da Índia, não o país da conta (hipótese descartada). Número de teste +1 555-629-4285 com 0 mensagens enviadas e 3 de 5 destinatários (confirmado na tela: o limite é 5).
- Conclusão: entrada funciona de ponta a ponta; a saída para o Brasil é bloqueada pela Meta (130497) sem motivo visível na conta. Causa [A CONFIRMAR].
- Caminhos: (A) chamado no suporte da Meta com o erro 130497; (B, recomendado) registrar o chip novo como número próprio da Bravo. Nenhuma mudança de código é necessária.

### 2026-12-12 00:56 — PEDIDO
- O quê: noite de tora (master, a pedido do Thiago, 12/12): agentes rodando em paralelo, sem número real, sem custo, sem cliente.
- Em andamento:
  - dev-bots: admin/CRM v0.8.0 (página do bot com MD renderizado, bots sem cliente, histórico de 14 dias sem dado pessoal, filtro/ordenação, cache);
  - dev-bots: 3 modelos de 2º ramo sem ativar (lanchonete, salão/barbearia, loja; clínica e advocacia ficam de fora por LGPD/regra 6);
  - qa-bots: 40+ testes de conversa extras;
  - seguranca-bots: revisão com o sistema já configurado e checklist atualizado.
- Gerente: roadmap do que falta para ir ao ar; deploy de teste no fim, com tudo verde.

### 2026-12-12 01:05 — ENTREGA
- O quê: 3 modelos de 2º ramo SEM ativar (dev-bots): `ramos/lanchonete`, `ramos/salao-barbearia`, `ramos/loja` (status teste, 0.1.0, nenhum cliente, nada em `clientes/`). Comparação, exemplos de config fictícia, como ativar e a pergunta para o Thiago em `docs/ramos-modelos.md`. Clínica/saúde e advocacia ficaram de fora (LGPD dado sensível; regra 6).
- Detalhes: só etapas que o motor já tem. Achados N-32 da segurança aplicados (alergia não é anotada e vai para humano; salão pede o nome de quem agenda e não promete "não registrar"; nenhum modelo pede CPF/documento/cartão/banco no chat).
- Resultado: `test/ramos-modelos.test.mjs` 15/15 (carga, listarBots sem cliente, LGPD, limites do WhatsApp, 3 conversas ponta a ponta com aviso à equipe, repasses, novo-cliente gera config válida, exemplos do doc válidos). `npm test` 338/338 (com o trabalho em paralelo dos outros agentes). Sem deploy.
- Pendências: achado LGPD para o seguranca-bots: "apagar meus dados" não limpa `respostas` das perguntas genéricas (docs/ramos-modelos.md §5.1). Thiago escolhe o ramo.

### 2026-12-12 01:05 — ENTREGA
- O quê: admin/CRM v0.8.0 (dev-bots), sem deploy (o gerente publica no fim da noite).
- Detalhes: `/admin/bots/<id>` com as instruções do MD em seções (tom, triagem na ordem, dados, validações, repasse, proibido, mensagens em tabela), tudo escapado e erro do parser quando o MD é inválido; `/admin/bots` separa em uso, disponíveis sem cliente (status do MD) e com erro; `/admin/clientes/<slug>` com histórico de 14 dias em barras HTML/CSS (pedidos, total R$, conversas novas, avisos que falharam) e linha do tempo (versão, último webhook, último pedido só número e hora); `/admin/clientes` com busca/filtro/ordenação no servidor; cache de 60 s do resumo com "atualizado há X s" e botão Atualizar (POST com CSRF) — fecha N-27 (c) em parte (cache; o resumo de 7 dias ainda varre).
- Contadores novos (prefixo do cliente, 30 dias, criados já com prazo): `h:<dia>:pedidos|centavos|conversas` e `ult_pedido`. Custo Redis: +5 comandos por pedido, +2 por conversa nova, +1 a 3 por cancelamento no painel, 1 MGET por abertura da página do cliente.
- Testes: `test/admin-crm.test.mjs` (13 testes). Suíte dos arquivos do repositório: 230/230 verdes. Mutação em 5 pontos (escape do Tom, limpeza do cache no Atualizar, filtro por bot, prazo de 30 dias, contagem de conversa nova só sem sessão): cada uma derrubou exatamente 1 teste.
- Pendências: arquivos de teste do QA ainda não commitados (`conversa-extra*`) têm falhas próprias (não são do admin); deploy pelo gerente.

### 2026-12-12 01:07 — ENTREGA
- O quê: "apagar meus dados" cobre as respostas das etapas genéricas (dev-bots). Fecha docs/ramos-modelos.md §5.1 e N-33 em docs/seguranca.md §9.4.
- Detalhes: `anonimizarPedido` (lib/store.js) troca o valor de cada resposta genérica por "apagado" (rótulo fica), na hora (pedido concluído) ou ao concluir no painel (pedido em aberto, regra BUG-06). Conversas, sessão, marcas e fila de falhas do contato já eram limpas na hora (conferido no teste). Chave `pk:` de idempotência passou a usar hash (podia levar o telefone). Painel mostra "apagado"; admin segue 200.
- Resultado: test/lgpd-respostas.test.mjs 5/5 (lanchonete, salão, loja, _exemplo-teste + pedido já concluído), varrendo todas as chaves do Redis simulado do cliente; mutação (desfazer a correção) derruba os 5. npm test: 363 testes, 345 pass, 0 fail, 18 TODO (bugs conhecidos do QA). Sem deploy.
- Pendências: nenhuma.

### 2026-12-12 01:18 — ENTREGA
- O quê: v0.8.1 (dev-bots): correção dos BUG-30 a BUG-44 da rodada da noite (docs/testes/distribuidora.md §10.2 coluna "Situação" e §10.4).
- Detalhes: BUG-40 "cancelar" sem pedido em montagem olha o último pedido do contato (24 h): "novo" = cancela de fato (status Cancelado, sai do total do dia, anonimiza se havia pedido de apagar dados, equipe recebe "Cliente cancelou o pedido #N", painel mostra "cancelado pelo cliente"); "saiu" = não cancela, marca `pediuCancelar` (painel), avisa a equipe e responde que ela vai falar com o cliente. BUG-42/39 comandos sem pontuação/emoji. BUG-43 frase curta (até 60) com pedido/cortesia + frases dos ramos dentro de frase curta ("tenho alergia a camarão"); "Maria Pessoa"/"Rua Pessoa Anta" e texto longo não disparam. BUG-44 trava por contato no webhook (`lk:ct:<wa>` NX EX 20, espera até 4 s, senão 500 para a Meta reenviar; +2 comandos Redis por mensagem). Menores: pagamento em frase, plural/"z"/erro de 1 letra nos produtos (sem dependência), "Sim!"/"Pode confirmar.", quantidade decimal/negativa e por extenso até vinte (OBS-07 parcial), troco negativo/dois valores, "cadê meu pedido" em frase curta, localização sem coordenadas.
- Textos novos (lib/textos.js, documentados em docs/instrucoes-bot.md §3.4): `pedidoCancelado`, `cancelarSaiu`, `nadaCancelar`, `qtdInteira`, `trocoUmValor` (+ versões por tipo de atendimento).
- Resultado: npm test 382 testes, 380 ok, 0 falhas, 2 todo (OBS-07 troco por extenso e OBS-02 endereço sem número: PENDENTES, motivo no §10.4). 16 `todo` viraram testes normais; novo test/correcoes-081.test.mjs (18) + lanchonete BUG-43 em ramos-modelos. Mutação em 5 pontos (BUG-42, 44, 40, 43 frase, 43 limite): 5, 2, 4, 3 e 1 falhas; restaurado, verde. Suíte rodada 6 vezes seguidas sem falha (concorrência estável). 3 asserts da IA desligada ajustados: o roteiro agora oferece gás e água para "quero 2 botijões e uma água grande" em vez de "não encontrei".
- Pendências: deploy no projeto de teste (próxima entrada).

### 2026-12-12 01:22 — ENTREGA
- O quê: deploy da v0.8.1 no projeto de TESTE (`npm run deploy:teste`: rodou a suíte, 380 ok / 0 falhas / 2 todo, e publicou). Deploy `dpl_486PFHuLVnXS37WEcQWDwJtefuNy`.
- Conferido no ar (bot-distribuidora-teste.vercel.app): /api/saude = 0.8.1; webhook GET com token errado 403; POST sem assinatura 401; /admin, /admin/bots/gas-agua e /painel/distribuidora-teste 401 sem senha; package.json, lib/, clientes/, ramos/, test/, scripts/, vercel.json, .vercelignore e LEIA.md 404 (/api/webhook.js responde 403: é a própria função, sem código exposto). Nenhuma senha real usada; variáveis da Vercel não mexidas.
- Pendências: roteiro rápido no celular (§10.3) para BUG-40/42/43 no número de teste; OBS-07 (troco por extenso) e OBS-02 aguardam decisão.

### 2026-12-12 01:20 — ENTREGA (noite de tora)
- Resultado: v0.8.1 no ar em teste (dpl_486PFHuLVnXS37WEcQWDwJtefuNy), 382 testes, 0 falhas, 2 todo (conferido por mim: /api/saude 0.8.1; admin, painel e página do bot 401; ramos/ 404; webhook sem assinatura 401).
- Feito:
  - admin/CRM 0.8.0 (página do bot com MD, bots sem cliente, histórico de 14 dias sem dado pessoal, filtros, cache);
  - 3 modelos de 2º ramo sem ativar (lanchonete, salão/barbearia, loja) + docs/ramos-modelos.md;
  - 128 testes de conversa novos (QA) e BUG-30 a BUG-44 corrigidos na 0.8.1;
  - "apagar meus dados" cobre as respostas genéricas (N-33);
  - revisão de segurança da noite (§9, N-28 a N-33, regras R-1 a R-9, checklist §7 atualizado);
  - roadmap com o que falta para ir ao ar.
- Pendências (Thiago): chip novo ou resposta da Meta ao 130497; escolher o 2º ramo; aprovar R-1 a R-9; apagar as 3 variáveis KV sem uso; limpar os dados de teste antes do 1º cliente; OBS-02; as já conhecidas (GLP, Vercel Pro, pagamento Meta, token permanente, modelo, advogado).

### 2026-12-19 10:58 — PEDIDO
- O quê: master (a pedido do Thiago, 19/12): tocar todas as frentes em paralelo, sem credencial nova, sem cliente real, sem gasto.
- Em andamento (4 agentes em paralelo):
  - dev-bots: tela do atendente /painel/<slug>/atendente + modo demonstração público /demo com dados fictícios;
  - dev-bots: template genérico de cliente + 2º cliente-modelo inativo (clientes/modelo-lanchonete) + ficha de integração;
  - qa-bots: 50+ testes de conversa (ramos novos, cancelamento pós-pedido, regionalismos);
  - seguranca-bots: revisão da 0.8.1, critérios da demo e quadro LGPD em dados.md.
- Gerente: versão 0.9.0, deploy de teste e resumo ao master no fim.

### 2026-12-19 11:03 — ENTREGA
- O quê (dev-bots): template genérico de cliente + 2º cliente-modelo inativo + ficha de integração. Sem cliente real, número, custo, mudança de versão ou deploy.
- Detalhes:
  - `clientes/_modelo/config.js`: serve a qualquer ramo; marcas `// [atendimento entrega|retirada|agendamento|solicitacao]` além das `[bloco ...]`; cada campo com comentário e exemplo; nasce `ativo: false`, `status: "teste"`. `scripts/novo-cliente.mjs` aplica as marcas (aninhadas) pelo tipo do bot, tira `env.pix` de bot sem pagamento e diz o tipo na saída.
  - `clientes/modelo-lanchonete/config.js` (bot `lanchonete`, FICTÍCIO, inativo, preços e horário de exemplo, taxa 0, variáveis `*__MODELO_LANCHONETE` que não existem na Vercel), registrado em `clientes/index.js` depois da distribuidora (cliente padrão não muda).
  - `docs/clientes.md` §0.2 "Ficha do cliente" (o que pedir por tipo de atendimento + passo a passo ficha → config → variáveis → número → teste → produção, ~3 a 6 h de equipe); `inbox/modelo-cliente.md` cobre os 4 ramos; nota em `docs/ramos-modelos.md`.
  - Testes ajustados para não depender da lista de clientes: `admin.test.mjs` (contagem de inativos) e `ramos-modelos.test.mjs` (só cliente ATIVO conta como "bot em uso").
- Resultado: `test/cliente-modelo.test.mjs` (6 testes: config válida e inativa; webhook com o phone_id dele em silêncio mesmo com as variáveis criadas; painel igual a inexistente; admin "inativo" e checklist com ❌ nas variáveis; conversa ponta a ponta numa cópia ativa em memória até o pedido; variáveis exclusivas entre clientes; novo-cliente coerente para gas-agua, lanchonete, salao-barbearia, loja e um bot de retirada fictício). Suíte toda: 386 passam, 0 falham (2 TODO já conhecidos).
- Pendências: o gerador do `/admin/novo-cliente` (`lib/admin.js`) ainda usa a mesma previsão e `env.pix` para todos os tipos (não mexi: fora do pedido); feriado ainda não tem campo na config.

### 2026-12-19 11:11 — ENTREGA
- O quê: tela do atendente (/painel/<slug>/atendente) e demonstração com dados fictícios (/demo, /demo/pedidos, /demo/conversas), pedido do Thiago via master.
- Detalhes: HTML das telas movido para lib/telas.js (funções puras, usadas pelo painel real e pela demo); fila por urgência em lib/fila.js (pediu atendente → assumida → novo → saiu); ações pelo mudarStatus do painel; versão dos pedidos (pdv) para o polling (1 MGET a cada 30 s; fila = 7 comandos só quando muda). Demo sem store/clientes/wa/ia/process.env, só GET/HEAD (escrita = 405), sem form, CSP connect-src/form-action 'none', noindex/nofollow/noarchive, faixa do servidor. Corrigida a cor dos balões do cliente nas conversas (.b.b valia para todos). Commits bb4efb6, 7998958, b2b1626. Versão não mudou; sem deploy.
- Resultado: npm test 501 testes, 489 ok, 0 falha, 12 todo (do QA). Novos: test/atendente.test.mjs (11) e test/demo.test.mjs (6). Mutação em 6 pontos (ordem da fila, CSRF, wa.me na demo, import e chamada do store na demo, faixa): todas pegas.
- Pendências: reservar o slug "demo" em validarCliente (lib/clientes.js, outra frente); decisão do Thiago sobre enviar o link da demo a prospectos (seguranca.md 7-F); conferir no ar depois do deploy (/demo 200, POST /demo 405, /painel/<slug>/atendente 401).

### 2026-12-19 11:24 — ENTREGA
- O quê (dev-bots): rodada final de 19/12, versão 0.9.0, com deploy de teste. Commit de código/testes/docs 982714d.
- Detalhes:
  - QA: BUG-45 (escolha genérica por frase: "vou retirar", "construção", "quero tintas"), BUG-46 (frases curtas de cancelar: "preciso cancelar", "cancela aí", "desisti", "não quero mais"; no "mais algum item?" "não quero mais" segue = só isso), BUG-47 (nome sem pontuação/emoji/cortesia), BUG-48 ("dois galão", "3 botijões" já anotam a quantidade), BUG-49 ("bujão"/"bujao" na config de teste e no MD gas-agua), BUG-50 ("gas 13", "P 13"), BUG-51 (decisão: com atendente chamado/assumido, "cancelar" aplica o cancelamento pós-pedido do próprio número, avisa a equipe e a conversa CONTINUA com a equipe; sem pedido, resposta neutra e a mensagem fica na conversa), BUG-52 ("é só isso mesmo", "mais nada", "pode fechar"), BUG-53 ("cadê meu orçamento/horário").
  - Segurança: N-34 (1 aviso de "pediu cancelar o que já saiu" a cada 10 min por pedido), N-35 (limites.avisosEquipeDia, padrão 200 — valor é decisão do Thiago; acima disso só contador avisos_suprimidos + alerta no /admin), N-37 (ativo obrigatório; inativo em conflito sai sozinho; slugs demo/admin/api reservados), N-39 (trava com dono via EVAL Lua, com GET+DEL de reserva; timeout de 8 s no envio à Meta), N-40 (contato_ocupado fora da fila de falhas; máx. 5 itens por contato), N-42 (em etapa de texto livre só frase de intenção chama atendente). Fila do atendente com pedidos de até 2 dias antes ainda novo/saiu (custo da fila: 9 comandos).
  - Não implementados (dependem do Thiago): N-36 (prazo do histórico por mensagem) e N-44 (texto de reembolso Pix).
  - Docs: testes/distribuidora.md §11.2.1, seguranca.md §10.2 e §10.2.1 (RESOLVIDO com o teste), §7 F2/H1/H2, clientes.md (limites, ativo, custo da fila), ramos-modelos.md, arquitetura.md.
- Resultado: suíte 521 testes, 519 ok, 0 falhas, 2 todo (OBS-07, OBS-02), rodada 2x + 1x dentro do deploy. Os testes novos/ex-todo falham com o código anterior (conferido com git stash: 27 falhas). Redis real (EVAL) ok. Deploy dpl_4SGGNkGxKbgpjhntJq75R6ThbzjV. No ar: /api/saude 0.9.0; /demo 200 com a faixa DEMONSTRAÇÃO e X-Robots-Tag noindex,nofollow,noarchive; POST /demo 405; /demo/x 404; /painel/distribuidora-teste/atendente 401; /admin 401; webhook GET token errado 403, POST sem assinatura 401; arquivos internos (lib, clientes, package.json, test, scripts, ramos, .vercelignore, docs) 404; /demo sem wa.me, tel:, KV_, Bearer nem 10+ dígitos.
- Pendências: decisão do Thiago sobre N-35 (valor do teto), N-36 e N-44; conferir no celular o roteiro rápido do §11.3 (BUG-46, 51, 52, 48, 49); EVAL no plano do Upstash [A CONFIRMAR] (há reserva GET+DEL).

### 2026-12-19 11:25 — ENTREGA (rodada de 19/12)
- Resultado: v0.9.0 no ar em teste (dpl_4SGGNkGxKbgpjhntJq75R6ThbzjV), 521 testes, 0 falhas, 2 todo. Conferido por mim: /api/saude 0.9.0; /demo 200 com a faixa; POST /demo 405; /demo/x 404; atendente e admin 401; arquivos internos 404; na página /demo não aparece wa.me, tel:, KV_, Bearer nem sequência de 10+ dígitos.
- Feito:
  - tela do atendente /painel/<slug>/atendente;
  - demonstração pública /demo (critérios F1–F12 da segurança);
  - template genérico de cliente para os 4 bots e 2º cliente-modelo inativo modelo-lanchonete;
  - ficha do cliente em clientes.md;
  - +96 testes do QA, BUG-45 a BUG-53 corrigidos;
  - segurança N-34/35/37/39/40/42 resolvidos;
  - quadro LGPD em dados.md §10 com 14 perguntas ao advogado.
- Incidente menor: um stash descartado no checkout compartilhado; as mudanças foram recuperadas pelo commit e não houve perda. Orientação: sem stash, add só dos próprios arquivos.
- Pendências (Thiago): N-36 (prazo das conversas), N-35 (valor do teto, padrão 200), N-44 (texto do Pix), liberar ou não o link /demo a prospectos, advogado, e as anteriores (chip/130497, GLP, Vercel Pro, token permanente, modelo, 2º ramo).
