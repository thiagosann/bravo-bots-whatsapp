# Segurança, privacidade e políticas (seguranca-bots)

**Revisão de 19/12/2026 (versão 0.8.1 no ar): seção 10 (achados N-34 a N-44, critérios do modo demonstração público, do cliente-modelo inativo e da tela do atendente); checklist da seção 7 com as partes F, G e H; quadro LGPD consolidado em `docs/dados.md` §10.**
**Revisão da noite de 12/12/2026 (sistema já com variáveis): seção 9 (achados N-28 a N-32, regra de segredo exposto R-1 a R-9, revisão dos ramos e do admin novos); checklist da seção 7 atualizado.**
**Terceira revisão em 2026-12-06 (seção 1.2.2: MD/parser, IA, admin, registro, saúde, deploy; achados N-17 a N-27; checklist final na seção 7). Rodada final do dev-bots no mesmo dia: situação de N-17 a N-27 na seção 1.2.3 (versão 0.7.0, 202 testes, deploy `dpl_FV1ZnR3gZT8mSi6aVCjYvLyPkgBJ`).** Segunda revisão, 2026-12-01, sobre o motor multi-cliente de `bots/distribuidora/` (api/, lib/, clientes/, scripts/, vercel.json, .vercelignore, public/) e sobre o deploy em https://bot-distribuidora-teste.vercel.app. Nenhum código foi alterado: as correções abaixo são propostas. `npm test`: 80 testes passando (Node 22 local). **Atualização de 2026-12-02 (dev-bots): situação de cada achado em 1.2.1.**
Regra: sem fonte oficial, o item fica [A CONFIRMAR]. Nada aqui é parecer jurídico.
Linhas citadas (arquivo:linha) são de `bots/distribuidora/`.

## 1. Resumo por prioridade

### 1.1 Status dos achados da revisão anterior

| Prio | Achado anterior | Status | Onde está agora |
|---|---|---|---|
| P0 | Gás GLP pode cair em "hazardous goods" da Meta | ABERTO (depende do Thiago) | seção 5; `clientes/distribuidora-teste/config.js:331-332` vende P13/P45 |
| P0 | Sem `APP_SECRET` o webhook aceitava qualquer POST | RESOLVIDO | `api/webhook.js:129-132` (503 sem segredo, 401 com assinatura ruim, HMAC com `timingSafeEqual` em :18-23). Confirmado no ar: POST sem assinatura = 503 |
| P0 | Sem aviso de privacidade | RESOLVIDO no código; PARCIAL na operação | `lib/fluxo.js` `avisoPrivacidade`/`comAviso`/`passo`; `lib/textos.js:268`. `privacidade.contato` e `link` estão vazios em `clientes/distribuidora-teste/config.js:353` (ver N-7) |
| P0 | Sem rotina de apagamento | RESOLVIDO com ressalvas | `lib/store.js:89-99`, `api/webhook.js:80-85`. Ressalvas em 3.3 (N-4) |
| P1 | Painel: comparação não constante, sem limite, senha com ":" | RESOLVIDO | `api/painel.js:164-171` (hash + `timingSafeEqual`, senha com ":" ok), `:186-202` (10 erros/15 min por IP+cliente, 429). Pendente: tamanho mínimo da senha não é imposto (N-9) |
| P1 | Painel expõe telefone/endereço de qualquer dia | PARCIAL | `api/painel.js:223,233-234`: `?dia=` livre, limitado só pela retenção (90 dias); telefone completo na tela |
| P1 | POST do painel sem CSRF | RESOLVIDO | `api/painel.js:173-185` (token HMAC por cliente + Origin/Sec-Fetch-Site), `:256`; `n` validado `:258`; status só pelas transições de `PROXIMOS` `:154,261` |
| P1 | Retenção de 90 dias sem decisão | PARCIAL | agora configurável por cliente (`lib/store.js:39-42`, `config.js:352`), mas o padrão segue 90 e ninguém decidiu |
| P1 | Token temporário da Meta | ABERTO (Thiago) | variável `WHATSAPP_TOKEN` / `WA_TOKEN__<SLUG>` |
| P2 | Log com dado pessoal | RESOLVIDO | `lib/log.js`; todos os `log(...)` só levam slug, número do pedido e código de erro (`api/webhook.js:34,41,46,48,55,65,72,89,91,104,114,117,123,136`; `api/painel.js:268`). `lib/wa.js:202` não inclui corpo da resposta da Meta |
| P2 | Webhook sempre 200 e pedido perdido em falha | RESOLVIDO (2026-12-01, N-2) | 500 para a Meta reenviar, fila de falhas na 3ª falha (`resiliencia.test.mjs`) |
| P2 | Deduplicação marca antes de concluir | RESOLVIDO (2026-12-01, N-2) | marca só no fim, trava de 60 s (`resiliencia.test.mjs`; BUG-07 em `correcoes.test.mjs`) |
| P2 | `VERIFY_TOKEN` com `===` | RESOLVIDO (2026-12-02) | `api/webhook.js` `igualSeguro` (hash + `timingSafeEqual`); teste "P3: VERIFY_TOKEN comparado em tempo constante" (`seguranca.test.mjs`) |
| P2 | Sem limite de taxa por telefone | RESOLVIDO (2026-12-02, N-3) | ver N-3 abaixo |
| P2 | Redis sem separação por cliente | PARCIAL | prefixo `t:<slug>:` obrigatório e validado (`lib/store.js:32,40-41`), teste de isolamento existe; mesmo banco/token Redis para todos (N-5) |
| P3 | Sem cabeçalhos de segurança | RESOLVIDO (2026-12-02, N-6) | `vercel.json` (todas as rotas) e `comSeg()` em `api/painel.js` (painel e conversas); conferido no ar |
| P3 | `meta refresh` com dado em tela | ABERTO (aceito) | `api/painel.js:240` (60 s) |
| P3 | Segredo colado no repositório | PARCIAL | `.gitignore` cobre `.env*`; varredura do histórico (23 commits, todas as branches) sem segredo; secret scanning do GitHub ainda precisa ser ativado pelo Thiago |
| P3 | Fallback em memória sem erro (achado 10 da seção 3 antiga) | RESOLVIDO (2026-12-01, N-1) | `lib/store.js` `bancoOk`/`semBanco` (`resiliencia.test.mjs`) |

### 1.2 Achados novos

| Prio | Id | Achado | Onde | Correção proposta |
|---|---|---|---|---|
| P1 | N-1 | Sem Redis configurado, em produção, o bot "funciona" na memória da função: perde pedidos, sessão, deduplicação, limite de senha e apagamento sem nenhum erro. Um `KV_REST_API_*` esquecido ou com nome errado derruba toda a proteção em silêncio | `lib/store.js:5-13,19-30` | Em `VERCEL_ENV=production` (ou `NODE_ENV=production`), `cmd()` lança erro se faltar URL/token; webhook e painel respondem 503 e logam `redis_ausente`. Teste novo |
| P1 | N-2 | Falha ao processar uma mensagem (Redis fora, exceção) é engolida: cliente fica sem resposta e, como o id da mensagem já foi marcado, a repetição da Meta é descartada. O pedido some sem alerta | `api/webhook.js:73,123,138` | Liberar a marca `m:<id>` no `catch` (ou marcar só ao fim); somar contador `erro_processar` do dia e mostrar no painel como o `aviso_falhou`; responder ao cliente "tive um problema, mande *oi* de novo" quando o envio ainda for possível |
| P2 | N-3 | Sem limite de volume por contato: um contato (ou número descartável) manda mensagens sem parar, cada uma gera resposta paga/ocupa Redis; também pode confirmar vários pedidos falsos seguidos, cada um avisa a equipe | `api/webhook.js:70-109`, `lib/store.js` | Contador por telefone (ex.: 30 mensagens/10 min, 5 pedidos/dia) com `INCR`+`EXPIRE`; acima disso, silêncio e log `limite_contato`. Valores a definir com o Thiago |
| P2 | N-4 | "Apagar meus dados" deixa rastros ou depende de índice: (a) só anonimiza pedidos listados em `c:<tel>:p`, criado só a partir desta versão; pedidos antigos sem índice ficam com dado pessoal; (b) `m:<wamid>`, `w:<wamid>` e `pk:<chave>` (até 7 dias/24 h) não são removidos; o wamid pode conter o número do remetente [A CONFIRMAR, sem fonte oficial]; (c) `rl:<hash do IP>` guarda hash de IP por 15 min; (d) o aviso à equipe e o modelo já enviados no WhatsApp da distribuidora ficam fora do alcance do bot | `lib/store.js:59,62,89-99,104`, `api/webhook.js:80-85` | (a) em produção real não há pedido antigo; ao ir para cliente real, o índice já existe. (b) aceitável com prazo curto; documentar no aviso/contrato. (d) já descrito em 4.5 item 6: dizer ao cliente final que a cópia no WhatsApp da loja é da loja |
| P2 | N-5 | Todos os clientes compartilham o mesmo token do Redis, o mesmo projeto Vercel, o mesmo `APP_SECRET` (um só: não funciona com apps Meta diferentes) e, por padrão, o mesmo `WHATSAPP_TOKEN` (`lib/clientes.js:178`). Vazou um, vazam todos. Prefixo evita erro de código, não vazamento de credencial. CLAUDE.md regra 3 aceita "namespace por cliente"; para clientes com controladores diferentes e dado real, o risco residual é decisão do Thiago | `lib/clientes.js:178`, `lib/store.js:5-6`, `api/webhook.js:129` | Para o 1º cliente real que não seja da Bravo: token de Meta próprio (`WA_TOKEN__<SLUG>` obrigatório, sem fallback para o geral) e banco Redis separado, ou aceitar por escrito no contrato. Manter o app Meta só com administradores da Bravo (quem tem o `APP_SECRET` forja payload de qualquer cliente) |
| P2 | N-6 | Painel: sem `X-Frame-Options`/CSP, a página autenticada pode ser embutida em outro site (clickjacking sobre botões Saiu/Entregue/Cancelar, que também mandam WhatsApp ao cliente). O token CSRF não protege contra isso | `vercel.json:6`, `api/painel.js:204` | Cabeçalhos em `vercel.json`: `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. Remover `target=_blank` sem `noreferrer` não é necessário com a política acima |
| P2 | N-7 | Aviso de privacidade sem contato nem link: a Meta e a LGPD (art. 9) esperam identificação do controlador e canal do titular. Hoje o texto só diz "escreva apagar meus dados" | `clientes/distribuidora-teste/config.js:353`, `lib/textos.js:268` | Preencher `privacidade.contato` e `privacidade.link` antes de cliente real; fazer `validarCliente` recusar cliente com `ativo !== false` e sem esses dois campos quando `VERCEL_ENV=production`. Falta página de política (Thiago + advogado) |
| P2 | N-8 | Texto livre do cliente (nome, endereço, referência, troco) sem limite de tamanho e reenviado à equipe com `preview_url` ligado: um link plantado em "referência" vira prévia clicável no WhatsApp da loja (phishing contra a equipe); sessão e pedido crescem sem teto | `lib/fluxo.js` etapas `endereco`/`referencia`/`troco`/`nome`; `api/webhook.js:31` | Cortar em 200 caracteres (nome 60, troco 20); remover `preview: true` do aviso de pedido ou só ligá-lo no link do painel; opcional: tirar URLs do texto livre |
| P2 | N-9 | Tamanho da senha do painel (20+) é só texto de documentação; nada impede `PAINEL_SENHA=123` | `lib/clientes.js:182`, `api/painel.js:164-171` | `autorizado` recusa (e loga `senha_fraca`) se `senha().length < 20`; teste novo. Gerar a senha (gerenciador de senhas) e nunca reaproveitar entre clientes |
| P3 | N-10 | Painel confirma se um slug existe (404 x 401) e `/painel` redireciona para o slug do cliente padrão. Revela nomes de clientes a quem testa slugs | `api/painel.js:208-215` | Responder 401 igual para slug desconhecido sem credencial; e `/painel` sem slug sem redirecionar para cliente real |
| P3 | N-11 | `/painel/<slug>` continua servindo dados de cliente com `ativo: false` | `lib/clientes.js:161` (`clientePorSlug` não filtra `ativo`) | Filtrar `ativo !== false` no painel ou exigir só leitura |
| P3 | N-12 | `validarCliente` não impede que dois clientes apontem para a mesma variável de senha/equipe/Pix (senha única entre clientes; o `phoneId` repetido já falha fechado em `lib/clientes.js:165-171`) | `lib/clientes.js:131-158` | Teste/validação: nomes `env.senhaPainel` e `env.equipe` distintos entre clientes ativos |
| P3 | N-13 | Painel sem registro de quem mudou o status (senha compartilhada) e sem logout; limite de senha por IP: IPv6 pode girar de endereço e o hash do IP não tem sal | `api/painel.js:188-191,262` | Aceitável no teste. Para produção: log `status_alterado` (pedido, status; sem IP). Limite por /64 para IPv6. Confirmar que a Vercel sobrescreve `X-Forwarded-For` com o IP real [A CONFIRMAR em vercel.com/docs/headers/request-headers]; o código usa o primeiro item (`api/painel.js:189`), correto só se a Vercel substitui o cabeçalho |
| P3 | N-14 | Exceção em `GET /painel` (Redis fora) não é tratada; a mensagem do Upstash (`redis: ...`) cai no log da Vercel e a página dá 500 genérico. Chaves têm telefone, e erros do Redis podem citá-las | `lib/store.js:16`, `api/painel.js:219-248` | `try/catch` no GET/POST do painel com `log("erro_painel", {codigo})` e página "tente de novo"; em `cmd()` lançar erro sem repetir o texto do Redis. `fetch` do Redis sem `AbortSignal.timeout` (:14) |
| P3 | N-15 | Node `>=20` em `package.json:6`: o Node 20 saiu de suporte em abril de 2026 [A CONFIRMAR em nodejs.org/en/about/previous-releases e na lista de runtimes da Vercel]. Não há dependências npm (nada a auditar), então o risco é só o runtime | `package.json:6` | Subir para 22 (ou 24) e conferir em Vercel › Settings › Node.js Version |
| P3 | N-16 | Direito de acesso/portabilidade (art. 18, II e V) não tem comando; só apagar | `lib/fluxo.js` | Atender manualmente (4.5) até existir comando "meus dados" |

### 1.2.1 Situação dos achados novos (rodada de correções do dev-bots, 2026-12-02)

`npm test`: 140 testes verdes (108 anteriores + 32 novos em `test/correcoes.test.mjs` e `test/seguranca.test.mjs`). Cada
correção abaixo tem teste que falha sem ela (mutação conferida em N-3, N-10, P3 e no "senha errada sem banco"). Deploy
de produção `dpl_76N5BeLixdjYTLUuvJzxYXvCELHG` conferido no ar.

| Id | Situação | Onde / teste |
|---|---|---|
| N-1 | **RESOLVIDO** (2026-12-01) | `resiliencia.test.mjs` "N-1: ..." |
| N-2 | **RESOLVIDO** (2026-12-01) | `resiliencia.test.mjs` "N-2: ..." e fila de falhas |
| N-3 | **RESOLVIDO** | `limites` por cliente (padrão 30 msgs/min, 300/dia, 5 pedidos/dia), chaves com hash do telefone (somem em até 2 dias), acima do limite ignora com log `limite_contato`/`limite_pedidos` sem dado pessoal e avisa 1 vez por janela. Testes "N-3: ..." (2). Valores padrão a confirmar com o Thiago |
| N-4 | ABERTO (aceito) | sem mudança nesta rodada |
| N-5 | ABERTO (decisão do Thiago) | sem mudança |
| N-6 | **RESOLVIDO** | `X-Frame-Options: DENY`, CSP com `frame-ancestors 'none'` (painel: `default-src 'none'`...), `nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy`, em `vercel.json` e nas respostas. Teste "N-6: ..." |
| N-7 | ABERTO | depende de `privacidade.contato`/`link` reais (Thiago + advogado) |
| N-8 | **RESOLVIDO** | limites: endereço 200, referência 120, nome 60, troco 20 (nome do perfil cortado em 60); aviso à equipe com `preview_url: false`. Teste "BUG-11/N-8: ..." |
| N-9 | **RESOLVIDO** | em produção (`VERCEL`), senha < 20 caracteres: painel e conversas respondem 503 "Senha do painel fraca" a quem tem a senha (sem senha/errada: 401). Teste "N-9: ..." |
| N-10 | **RESOLVIDO** | slug inexistente = 401 idêntico ao do cliente existente (também com senha errada e sem banco); `/painel` sem cliente = 404 sem revelar nenhum slug. Testes "N-10/N-11: ...", "N-10: /painel sem cliente...", "BUG-16: ..." e N-1 (senha errada sem banco) |
| N-11 | **RESOLVIDO** | cliente `ativo: false` não abre painel nem conversas (401 igual a inexistente). Teste "N-10/N-11: ..." |
| N-12 | **RESOLVIDO** | a mesma variável de senha, equipe ou Pix em dois clientes = os dois recusados na carga (log `variavel_em_mais_de_um_cliente`). Teste "N-12: ..." |
| N-13 | PARCIAL (2026-12-06) | IP do limite confiável: a Vercel sobrescreve `X-Forwarded-For` (fonte oficial, ver 1.2.2); sobra IPv6 e log de quem muda status |
| N-14 | **RESOLVIDO** | `try/catch` em GET/POST do painel e das conversas (500 "erro temporário", log `erro_painel` só com o código), `fetch` do Redis com `AbortSignal.timeout(5000)` e erro sem chave/texto do Redis. Teste "N-14: ..." |
| N-15 | **RESOLVIDO** | `engines.node` = `">=22"`; deploy aceito pela Vercel (aviso dela: ">=22" sobe sozinho a cada versão maior; o projeto está em 26.x). Teste "N-15: ..." |
| N-16 | ABERTO | atendimento manual (4.5) |
| P3 VERIFY_TOKEN | **RESOLVIDO** | ver tabela 1.1 |
| OBS-27 | **RESOLVIDO** | `npm run novo-cliente` cria o cliente com `ativo: false` (`novo-cliente.test.mjs`) |

### 1.2.2 Terceira revisão (2026-12-06): bots por MD, IA, admin, registro, saúde e deploy

Escopo: `lib/instrucoes.js`, `lib/bots.js`, `lib/registro.js`, `lib/ia.js`, `api/admin.js`, `lib/admin.js`, `api/saude.js`, `scripts/deploy-teste.mjs`, `vercel.json`, `.vercelignore`, mais o deploy no ar (só GET e 1 POST sem assinatura). Nenhum código alterado. `npm test`: 177 testes verdes (Node 22). Nenhuma senha foi tentada (sem força bruta).

**Status dos achados que estavam abertos**

| Id | Status em 2026-12-06 | Observação |
|---|---|---|
| P0 GLP/Meta | ABERTO (Thiago) | sem mudança; continua o maior risco de negócio (seção 5) |
| N-4 apagamento | ABERTO (aceito) | `m:`/`w:`/`pk:` por até 7 dias; documentar no contrato |
| N-5 credencial compartilhada | ABERTO (Thiago) | agora também vale para a chave da IA (uma só para todos os clientes, ver N-20) |
| N-7 contato/link de privacidade | ABERTO | o checklist do admin já mostra o item (`lib/admin.js:81`), mas `validarCliente` ainda não recusa produção sem os dois campos |
| N-13 IP do limite de senha | **PARCIAL** | a Vercel **sobrescreve** `X-Forwarded-For` e não repassa IP externo (fonte oficial: vercel.com/docs/headers/request-headers, lida em 2026-12-06), então usar o primeiro item (`api/admin.js:32`, `api/painel.js`) é correto e o IP é confiável. Sobra: IPv6 gira de endereço (limitar por /64) e atrás de NAT um atacante bloqueia a equipe (429 vale até para a senha certa, `api/admin.js:53`). Isso muda se algum dia houver proxy na frente (Cloudflare): aí o cabeçalho passa a ser do proxy |
| N-16 acesso/portabilidade | ABERTO | manual |
| Retenção 90 dias, `?dia=` livre, telefone completo no painel | ABERTO (decisão do Thiago) | sem mudança |
| Token temporário da Meta, secret scanning | ABERTO (Thiago) | sem mudança |

**O que foi conferido e está correto nesta rodada**
- **Admin só agrega (modelo cumprido).** Nenhum caminho de `api/admin.js` devolve telefone, nome de cliente final, endereço, texto de conversa ou valor de variável. `resumoAdmin` (`lib/store.js:295-318`) lê pedidos e conversas só para contar e devolve números e horas; as variáveis passam por `temEnv`/`tamanhoEnv` (`lib/admin.js:10-11`), só existência e tamanho; o que aparece é o NOME da variável. O que é texto (nome do negócio, nome do bot, erro de carga, `detalhe` do checklist) passa por `esc()`; o único script usa nonce e não usa `innerHTML`; a CSP é `default-src 'none'` com nonce. Os testes `admin.test.mjs` ("nenhuma resposta contém valor de variável", "isolamento", "escape") cobrem isso.
- **Sem enumeração de slugs no admin.** Verificado no ar: `/admin`, `/admin/clientes`, `/admin/clientes/<slug>`, `/admin/bots`, `/admin/novo-cliente`, `/api/admin?p=bots` e POST sem senha = 401 idêntico (17 bytes). Slug existente e inexistente em `/painel/<slug>` = 401 idêntico; `/painel` = 404 sem nome. Sem `ADMIN_SENHA` o admin dá 401 para tudo (`api/admin.js:50`).
- **Basic auth + CSRF + limite do admin:** hash dos dois lados com `timingSafeEqual` (`:55`), CSRF por HMAC mais Origin/Sec-Fetch-Site (`:69-74`, reaproveita `origemOk`), 10 erros por 15 min por hash de IP no Redis com fallback em memória (`:35-45`), 20+ caracteres imposto na Vercel (`:63`).
- **MD não injeta HTML:** o texto do MD vai para o WhatsApp como texto puro; no painel de pedidos o rótulo das perguntas passa por `esc()` dentro de `<pre>` (`api/painel.js:~168`); em conversas tudo é `textContent` (`api/conversas.js:7`); no admin tudo escapado. MD não muda preço, total, taxa nem pagamento (vêm da config do cliente).
- **MD empacotado, mas não servido (no ar):** `/ramos/gas-agua/instrucoes.md`, `/ramos/_modelo/...`, `/lib/ia.js`, `/lib/bots.js`, `/clientes/.../config.js`, `/scripts/deploy-teste.mjs`, `/package.json`, `/vercel.json`, `/.vercelignore`, `/LEIA.md`, `/test/...`, `/.env`, `/.git/config` = 404. Que o MD está dentro do pacote da função prova-se porque `webhook` e `admin` (que importam `lib/bots.js`, que lê `ramos/` na carga) respondem 503/401 em vez de 500. `ramos/_*/` fora do deploy (`.vercelignore:7`).
- **`/api/saude`** devolve só `{"ok":true,"versao":"0.6.0","commit":null}` (no ar e em `api/saude.js`): sem cliente, sem variável, sem leitura de banco, não carrega bots. Aceito: revela a versão do motor.
- **Registro (`lib/registro.js`):** devolve só booleanos de variável, nome e bot; não copia `process.env`.
- **IA desligada hoje:** exige `IA_ATIVA=1` + `ANTHROPIC_API_KEY` + `ia.ativa: true` no cliente + bot com pedido (`lib/ia.js:15-16`); `distribuidora-teste` tem `ia.ativa: false`. Para a API vai só o texto da mensagem (até 500 caracteres), o MD do bot e o catálogo, sem telefone nem nome do perfil (`lib/ia.js:27-45`, teste "sem dados do contato"); a chave só vai no cabeçalho e nunca é logada; timeout de 2,5 s (teto 8 s) com `AbortController`; qualquer falha, recusa ou JSON ruim = `null` e o roteiro segue (`:52-79`). A resposta da IA é filtrada contra o catálogo (id existente, quantidade 1 a `quantidade.max`); preço e total nunca vêm da IA; o roteiro sempre mostra o resumo e exige "Confirmar" (`lib/fluxo.js:461-463`), então uma injeção não fecha pedido sozinha.
- **`scripts/deploy-teste.mjs`:** não tem credencial (usa `VERCEL_TOKEN` do ambiente ou o proxy da sessão; `"dummy"` como valor de reserva); publica só no projeto fixo `PROJ`/`TEAM`/`NOME`; roda `npm test` com `execSync` antes e para se falhar (`:16`); sem `--ir` só lista os arquivos. Pontos fracos em N-24.

**Achados novos**

| Prio | Id | Achado | Onde | Correção proposta |
|---|---|---|---|---|
| P1 | N-17 | **Um MD pode travar todos os clientes (ReDoS cúbico).** A regex de título de seção `^##\s+(.+?)\s*#*\s*$` demora tempo cúbico em linha de título com muitos espaços no fim. Medido aqui: 1000 espaços = 0,14 s, 2000 = 1,1 s, 4000 = 10 s; 20000 não terminou em 2 min. O MD é lido na carga do módulo (`lib/bots.js:29`), importada por webhook, painel, conversas e admin: uma única linha ruim em QUALQUER bot trava a partida de todas as funções (todos os clientes, não só os do bot). Vem de commit (acidente de colar texto ou ato mal-intencionado); o `npm test` do deploy também trava, o que ao menos impede a publicação por `deploy:teste`, mas não impede um deploy pela integração Git da Vercel, se ela estiver ligada [A CONFIRMAR] | `lib/instrucoes.js:63` (também `:38` percorre o arquivo inteiro sem limite) | Antes de qualquer regex: recusar arquivo > 64 KB e linha > 2000 caracteres (erro do bot, só ele fica fora); trocar a regex por `l.startsWith("##")` + `trim()` + remoção manual de `#` finais. Teste novo com 100000 espaços (tem de falhar em < 100 ms). Documentar o limite em `docs/instrucoes-bot.md` |
| P1 | N-18 | **MD ou `textos` do cliente podem mudar textos de LGPD sem revisão.** `CHAVES_MENSAGEM` inclui `avisoPrivacidade`, `apagarPergunta`, `apagarFeito`, `apagarPendente`, `limiteMensagens`...; nada confere que o aviso ainda tem `{dias}` e "apagar meus dados", nem que `apagarFeito` não promete algo falso. O próprio teste `lgpd.test.mjs:29` troca o aviso por "Aviso próprio da {loja}." e passa. Além disso, mensagem longa pode empurrar o aviso para fora do corte da Meta (1024 caracteres em botões/lista, `lib/wa.js:39,41`), e o aviso some em silêncio | `lib/instrucoes.js:28-29,103-110`, `lib/clientes.js:114`, `lib/fluxo.js:154-164`, `lib/wa.js:39-41` | Lista de chaves protegidas (`avisoPrivacidade`, `apagar*`): o parser do MD recusa; a config do cliente só pode sobrescrever se o texto contiver `{dias}` e "apagar meus dados" (validação em `validarCliente`). Mandar o aviso como mensagem de texto separada (limite 4096) em vez de colar na primeira. Regra de processo: mudança em `ramos/**` e em `textos` exige o OK do Thiago registrado em `docs/decisoes.md` (CODEOWNERS no GitHub) |
| P1 | N-19 | **A senha do admin pode ser igual à de um painel de cliente (ou duas senhas de clientes iguais) e nada alerta.** A seção 3.5 afirma "separada das senhas dos clientes", mas é só convenção: `validarCliente` compara apenas NOMES de variável (N-12), nunca os valores. Quem conhece a senha de um cliente e ela for igual à do admin vê os agregados de todos | `lib/admin.js:22-31,57-61,90-103`, `lib/clientes.js:153-163` | Em `itensGlobais` e `alertasCliente`, comparar os valores por hash (em memória, sem exibir) entre `ADMIN_SENHA` e cada `senhaPainel`, e entre clientes: item vermelho "senha repetida em X e Y" (sem mostrar o valor). Em produção, o admin responde 503 se `ADMIN_SENHA` for igual a qualquer senha de painel. Teste novo. Gerar cada senha com gerenciador (32+ caracteres aleatórios) |
| P1 (antes de ligar a IA) | N-20 | **IA sem teto de custo.** Só há o limite por contato (30 msgs/min, 300/dia, `lib/clientes.js:150`); cada mensagem de texto livre no passo do produto pode chamar a API (`api/webhook.js:147`). Números descartáveis (cada um com 300/dia) e as repetições de N-22 não têm limite por cliente nem global; a chave é uma só para todos os clientes (N-5). Preço do modelo [A CONFIRMAR] em docs/custos.md | `lib/ia.js:52-57`, `api/webhook.js:147`, `lib/clientes.js:150` | Controles mínimos (todos antes de `IA_ATIVA=1`): (1) contador `t:<slug>:ia:<dia>` com `INCR`+`EXPIRE`; acima de `cfg.ia.maxPorDia` (padrão 100) a IA não é chamada e o roteiro segue; (2) máximo de 5 chamadas por contato/dia; (3) disjuntor: 5 falhas seguidas = IA pausada 10 min (log `ia_pausada`); (4) contador de chamadas e de falhas no painel admin (só números); (5) chave Anthropic exclusiva deste projeto, com **limite de gasto mensal definido pelo Thiago no console da Anthropic** [A CONFIRMAR onde fica a opção]; (6) log de tokens usados por cliente (sem texto). Teste: acima do limite, `fetch` não é chamado |
| P1 (antes de ligar a IA) | N-21 | **O texto livre do cliente final vai para um terceiro (Anthropic) e o aviso de privacidade não diz isso.** O comentário de `lib/ia.js:5` diz "nada de endereço", mas o passo do produto aceita qualquer texto de até 500 caracteres e o cliente pode escrever nome, endereço ou outro dado ali. É um suboperador novo (transferência internacional, art. 33) que não está no contrato nem em 4.6. Retenção e treino da API [A CONFIRMAR em docs.anthropic.com / política de privacidade e termos comerciais; não afirmar "não guarda" sem fonte] | `lib/ia.js:44`, `lib/fluxo.js:274-285` (`precisaIA`), `lib/textos.js:17` | Antes de ligar: (a) aviso de privacidade com uma frase ("mensagens de pedido podem ser lidas por um sistema de IA de terceiros para entender o pedido"), só quando `ia.ativa`; (b) incluir a Anthropic como suboperador no contrato e na 4.6; (c) a IA só roda na 1ª mensagem do contato após o aviso; (d) mascarar sequências de 8+ dígitos e e-mails antes de enviar; (e) corrigir o comentário. Decisão do Thiago + advogado |
| P2 | N-22 | **IA chamada de novo em cada repetição** (a Meta reenvia até 3 vezes após erro 500, e "Reprocessar" do painel passa de novo): custo e latência multiplicados no pior momento (banco fora). **Injeção de prompt:** o pior efeito é a IA devolver `intencao: "atendente"` (avisa a equipe, no máximo 1 aviso por 10 min por contato) ou até `quantidade.max` unidades (20 por padrão, até 99 se o MD mandar) de itens do catálogo; o cliente vê o resumo e confirma. Texto do cliente e instruções do MD vão juntos no mesmo prompt (`system` vs `user` ajuda, não é garantia) | `api/webhook.js:129,147`, `lib/ia.js:30-44`, `lib/fluxo.js:373` | Não chamar a IA em `reprocessar` nem na repetição da mesma mensagem (guardar o resultado na marca `m:<id>` por 60 s). Limitar a IA a no máximo 10 unidades por item e 3 itens. Manter a confirmação final obrigatória (teste que garante que nenhum caminho da IA cria pedido sem "Confirmar") |
| P2 | N-23 | **Identificadores da IA sem fonte oficial conferida.** `claude-haiku-5-5`, `anthropic-version: 2026-10-21`, `thinking: {type:"disabled"}` e `output_config` não foram confirmados nesta revisão. Se algum estiver errado, toda chamada falha (o roteiro segue, sem dano), mas o log só mostra `http_400` | `lib/ia.js:10-12,41-42` | **[A CONFIRMAR]** na documentação oficial da Anthropic antes de ligar; um teste manual com 1 chamada real (aprovado pelo Thiago) e o log `ia_ok`/`ia_falhou` por motivo |
| P2 | N-24 | **`deploy-teste.mjs` envia do disco, não do git, e só filtra pelo `.vercelignore`.** Um `.env`, `.env.local`, chave ou arquivo de anotação que esteja na pasta (o `.gitignore` cobre o git, não este script) seria enviado à Vercel; o script também aceita `node_modules` só se estiver ignorado, e imprime a lista mas não pede confirmação. Publica com `target: "production"` no projeto de teste (aceitável, é o único) | `scripts/deploy-teste.mjs:9-14,26` | Lista de bloqueio fixa no código (`.env*`, `*.pem`, `*.key`, `.git/`, `.vercel/`, `node_modules/`, `*.log`) que aborta o deploy se achar algo assim; conferir que `TEAM`/`PROJ` batem com o projeto de teste antes de publicar; `npm test` roda com o ambiente da pessoa: nunca exportar `ANTHROPIC_API_KEY`/Redis reais na sessão que roda o deploy (os testes limpam o Redis, `test/ajuda.mjs:4`, mas não a chave da IA) |
| P2 | N-25 | **Bot com MD inválido deixa o cliente mudo sem alerta ativo.** O erro vai para o log (`bot_invalido`) e para `/admin/bots`, mas `clientesValidos()` tira o cliente e o webhook responde 200 "cliente desconhecido" sem log do slug (`api/webhook.js:235`): as mensagens dos clientes finais somem sem resposta e sem reenvio da Meta. Em produção isso é indisponibilidade silenciosa | `lib/clientes.js:164-169`, `api/webhook.js:235`, `lib/bots.js:32` | Distinguir "phone_id desconhecido" de "cliente com configuração inválida" (log `cliente_invalido` com slug e motivo); card vermelho no admin (já existe) mais o contador do dia; para cliente em produção, o `npm test` do deploy tem de carregar TODOS os ramos e falhar se algum estiver inválido (conferir que `instrucoes.test.mjs` já faz isso para os de `ramos/`) |
| P3 | N-26 | **Parser usa `in` em objetos comuns:** `- constructor: texto` na Triagem é aceito como etapa (`sequencia[0]` vira uma função; medido) e `validacoes` aceita nomes como `toString` (erro não tratado, o bot só fica fora). Falha só em tempo de conversa daquele bot. A seção "Proibido" **não é aplicada pelo roteiro**: só vira texto do prompt da IA e documentação; não deve ser vendida ao cliente como bloqueio | `lib/instrucoes.js:121,131,171,183,332` | Trocar por `Object.hasOwn` (ou `Map`); escrever em `docs/instrucoes-bot.md` que "Proibido" é orientação para a IA, não filtro |
| P3 | N-27 | Detalhes do admin: (a) o token CSRF é determinístico (HMAC da senha) e nunca muda até a senha mudar; se vazar em print, vale como pista para ataque offline à senha (inviável com 20+ aleatórios); (b) `registrarFalhaSenha` faz `INCR` e `EXPIRE` em dois comandos: se o segundo falhar, o IP fica bloqueado sem prazo (`lib/store.js:328`); (c) cada abertura do admin lê TODOS os pedidos de 7 dias e TODAS as conversas de cada cliente só para contar (`lib/store.js:295-316`): custo e tempo crescem com o uso e todos os dados pessoais passam pela memória da função do admin (não saem, mas ampliam o impacto de um bug futuro) | `api/admin.js:69`, `lib/store.js:295-331` | (a) incluir um sal aleatório guardado no Redis e rotacionável; (b) `SET chave 1 EX seg NX` + `INCR`, ou script único; (c) contadores incrementais por dia (`t:<slug>:n:<dia>`) em vez de varredura; até lá, cachear o resumo por 60 s |

### 1.2.3 Situação de N-17 a N-27 depois da rodada final (dev-bots, 2026-12-06)

Código na versão 0.7.0 (commits `544fce6` e `ee21cc6`). `npm test`: **202 testes, 202 verdes** (Node 22). Cada correção tem
teste que **falha sem ela**: 20 mutações (desfazer a correção e rodar o teste) conferidas, todas falharam como esperado.
Publicado com `npm run deploy:teste` em `dpl_FV1ZnR3gZT8mSi6aVCjYvLyPkgBJ` e conferido no ar (abaixo).

| Id | Situação | O que mudou | Teste (falha sem a correção) |
|---|---|---|---|
| N-17 | **RESOLVIDO** | `lib/instrucoes.js`: antes de qualquer leitura, arquivo > 64 KB (`MAX_ARQUIVO`) e linha > 2000 caracteres (`MAX_LINHA`) = erro claro com arquivo e linha; títulos, itens, atributos, cabeçalho, "escolhas" e comentários lidos por operação de string (`lerTitulo`, `lerItem`, `separar`, `lerAtributo`, `indexOf`), sem regex com retrocesso. Só o bot ruim fica fora | `parser-limites.test.mjs` "N-17: linha patológica..." (20 mil espaços recusada em < 100 ms; 7 linhas patológicas de até 2000 caracteres em < 100 ms cada; com a regex antiga o caso cúbico leva ~950 ms) e "N-17: arquivo acima de 64 KB..." |
| N-18 | **RESOLVIDO** (parte de código) | `lib/textos.js` `LGPD_OBRIGATORIO`: `avisoPrivacidade` só com `{dias}`, `{contato}`, `{link}` e "apagar meus dados"; `apagarPergunta` com "apagar"; `apagarFeito` com `{n}` e "apagad"; `apagarPendente` com `{pedidos}` e "apagad"; `apagarDesistiu*` com "nada foi apagado". Vale no MD (parser) e em `textos` da config (`validarCliente`); documentado em `instrucoes-bot.md` §3.4. O aviso sai em **mensagem de texto própria** (`lib/fluxo.js` `comAviso`), nunca dentro do corpo de 1024 | `lgpd.test.mjs` "N-18: aviso ... em mensagem PRÓPRIA", "N-18: saudação longa não corta...", "N-18: aviso e apagar* só podem ser reescritos..." · Pendente (processo, não código): OK do Thiago registrado para mudança em `ramos/**` e `textos`; CODEOWNERS |
| N-19 | **RESOLVIDO** | `lib/clientes.js` `senhasRepetidas()` compara **hashes** (SHA-256 com prefixo, em memória) de `ADMIN_SENHA` e de cada senha de painel. Painel com senha repetida = 503 "senhas repetidas" só para quem acerta a senha (`api/painel.js` `entrar`, vale para pedidos, falhas e conversas); admin com a senha de um painel = 503 com os slugs (só para quem acerta); `/admin` mostra o item "Senhas diferentes (admin e cada painel)" e o alerta no cartão do cliente; checklist "Senha do painel diferente das outras". Nunca exibe valor | `senhas-ia.test.mjs` "N-19: dois painéis com a mesma senha..." e "N-19: ADMIN_SENHA igual à senha de um painel..." |
| N-20 | **RESOLVIDO (preparado; IA continua desligada)** | `lib/ia.js` `consultarIA`: teto por cliente/dia (`ia.maxPorDia`, padrão 100), por contato/dia (`ia.maxPorContatoDia`, 5), disjuntor (`ia.disjuntorFalhas` falhas seguidas, 5, pausam por `ia.pausaMin`, 10 min; log `ia_pausada`); acima do teto a API não é chamada (log `ia_bloqueada`). Contadores `ia_chamada`, `ia_falhou`, `ia_bloqueada` e "pausada" em `/admin/clientes` (só números). Faixas validadas na config | `senhas-ia.test.mjs` "N-20: teto por cliente/dia e por contato/dia...", "N-20: disjuntor...", "N-20: config da IA validada" · Pendente [T]: limite de gasto no console da Anthropic, chave exclusiva, log de tokens |
| N-21 | ABERTO | fora desta rodada (aviso com a frase da IA, mascarar números/e-mails, suboperador): decisão do Thiago + advogado antes de ligar a IA | — |
| N-22 | **RESOLVIDO** (cache) | Resultado da IA guardado por id de mensagem (`t:<slug>:ia:r:<id>`, 7 dias, só `{intencao, itens}` filtrados); reenvio da Meta e "Reprocessar" do painel usam o guardado e não chamam a API | `senhas-ia.test.mjs` "N-22: reenvio da Meta (mesmo id) e 'Reprocessar'..." · Pendente: limitar a IA a 10 unidades/3 itens (hoje vale `quantidade.max`, e a confirmação final continua obrigatória) |
| N-23 | ABERTO | identificadores da API da Anthropic sem conferência na fonte oficial; nenhuma chamada real feita | — |
| N-24 | **RESOLVIDO** | `scripts/deploy-teste.mjs`: lista de bloqueio fixa no código (`.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`, `.git/`, `.vercel/`, `node_modules/`, `*.log`, `.npmrc`, chave SSH, nome com secret/token/senha/password/credential), conferida sobre o que **seria enviado** (depois do `.vercelignore`); achou = lista, "RECUSADO" e sai com erro antes do `npm test` e da publicação (também no modo só-listar) | `rodada-final.test.mjs` "N-24: deploy-teste recusa e para..." · Pendente: conferir `TEAM`/`PROJ` antes de publicar |
| N-25 | **RESOLVIDO** | Mensagem para o número de um cliente com bot de MD inválido = log `bot_invalido` com `bot` e `cliente` (sem telefone nem nome); config inválida por outro motivo = `cliente_invalido` com o slug; número de ninguém continua `cliente_desconhecido`. Na carga, `bot_invalido` também sai com cada cliente afetado. Checklist aponta o MD (BUG-26). `npm test` já carrega todos os ramos | `rodada-final.test.mjs` "N-25/BUG-26..." · Pendente: alerta ativo (contador do dia/aviso), hoje só log + admin |
| N-26 | **RESOLVIDO** | `Object.hasOwn` no parser (seções, etapas, atributos, dados, validações, faixas) e em `validarCliente` (`textos`, `limites`); "Proibido" documentado como orientação para a IA, não filtro (`instrucoes-bot.md` §3.9) | `parser-limites.test.mjs` "N-26: nomes do protótipo..." |
| N-27 | **RESOLVIDO** (a) e (b) | (a) `lib/csrf.js`: token `<t>.<nonce>.<hmac>` com carimbo de tempo (vale 12 h), 12 bytes aleatórios por página e HMAC de chave derivada da senha + escopo (admin ou `painel:<slug>`); vencido, adulterado, de outro cliente ou de outra senha = 403. (b) `incrComPrazo` = `SET chave 0 EX seg NX` + `INCR` numa ida só (pipeline) no limite de senha do painel e do admin, no contador de pedidos por contato e nos contadores do dia | `rodada-final.test.mjs` "N-27: token CSRF..." e "N-27: limite de senha cria o contador JÁ com prazo..." · Pendente (c): contadores incrementais no resumo do admin em vez de varrer pedidos/conversas |

**Conferido no ar (`dpl_FV1ZnR3gZT8mSi6aVCjYvLyPkgBJ`, 2026-12-06, só GET e POST sem assinatura):** `/api/saude` = 200
`{"ok":true,"versao":"0.7.0","commit":null}`; `GET /api/webhook` sem token ou com token errado = 403; `POST /api/webhook`
(sem e com assinatura ruim) = 503 (o projeto de teste ainda não tem `APP_SECRET`); `/painel` = 404; `/painel/<slug>`,
`/falhas`, `/conversas` e `/painel/nao-existe` = 401; `/admin`, `/admin/bots`, `/admin/clientes`, `/admin/clientes/<slug>`,
`/admin/novo-cliente`, `/api/admin?p=bots`, senha errada e POST sem senha = 401; `/ramos/...md`, `/lib/*.js`,
`/clientes/.../config.js`, `/scripts/...`, `/package.json`, `/vercel.json`, `/.vercelignore`, `/LEIA.md`, `/test/...`,
`/.env`, `/.git/config` = 404; cabeçalhos `X-Frame-Options: DENY`, CSP com `frame-ancestors 'none'` (admin com nonce),
`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Robots-Tag`, HSTS e `Cache-Control: no-store` nos
painéis presentes. Nenhuma senha foi tentada.

### 1.3 O que foi verificado e está correto
- **Isolamento entre clientes:** o cliente vem só de `value.metadata.phone_number_id` (`api/webhook.js:113`) depois da assinatura; id desconhecido, inativo ou repetido em dois clientes = ignorado (`lib/clientes.js:165-171`). Forjar um `phone_number_id` exige o `APP_SECRET` (assinatura cobre o corpo inteiro). Todas as chaves do Redis passam por `k()` com prefixo `t:<slug>:` e o slug é validado (`lib/store.js:32,40-41`); slug não aceita ":" nem maiúsculas, então `t:a:` e `t:a-b:` nunca colidem. Painel: slug do caminho com regex `[a-z0-9-]+` e busca exata na lista (`api/painel.js:160,214`); a senha, o token CSRF e o limite de tentativas são por cliente (`:176,193`), então a senha de A não abre B. Pedido `n` é sequência por cliente (`pedido:seq` com prefixo).
- **Injeção em HTML do painel:** todo valor vindo do cliente passa por `esc()` (`api/painel.js:150`): nome, telefone, endereço, referência, troco, agendado, status, links (`:231-235`). `mapa` é montado pelo servidor (`lib/fluxo.js` `mapa()`), começa em `https://`. Os demais interpolados (`n`, `dia`, `slug`, totais) são número, regex ou cadastro. Nome da loja escapado no `<title>` e `<h1>`. Sem JavaScript na página. Falta só a CSP como defesa em profundidade (N-6).
- **Arquivos públicos (testado no ar com GET):** `/` 404; `/robots.txt` 200; `/lib/store.js`, `/clientes/distribuidora-teste/config.js`, `/package.json`, `/vercel.json`, `/.vercelignore`, `/LEIA.md`, `/test/...`, `/scripts/...`, `/.git/config` todos 404. `GET /api/webhook` sem token = 403, com token errado = 403. `/painel` = 302, `/painel/distribuidora-teste` sem senha = 401 com `WWW-Authenticate`, `/painel/x` = 404, `/painel/..%2fapi` = 404. POST sem assinatura = 503 (variáveis ainda não colocadas). Vercel já manda HSTS.
- **Segredos:** nenhum segredo no código, nos testes nem no histórico git; config do cliente só tem nomes de variáveis (`lib/clientes.js:178-182` lê pelo nome).
- **Logs:** ver tabela 1.1; nenhuma linha registra telefone, nome, endereço, texto ou chave Pix.
- **Templates/avisos:** o modelo `aviso_novo_pedido` leva só número, nome, total e link do painel (`api/webhook.js:43`); sem endereço nem telefone. O texto livre à equipe leva nome, telefone, endereço (necessário para entregar, vai ao WhatsApp da própria loja, controladora). O cliente nunca recebe dado de outro cliente final.
- **Aviso de privacidade:** aparece na 1ª mensagem de cada contato por `retencaoDias` e some quando a pessoa pede para apagar.
- **Dependências:** `package.json` sem `dependencies`; nada a atualizar ou auditar.

## 2. Inventário de segredos

Atualização do motor multi-cliente: as variáveis por cliente têm nome `WA_PHONE_ID__<SLUG>`, `WA_TOKEN__<SLUG>`, `EQUIPE_WA__<SLUG>`, `PAINEL_SENHA__<SLUG>`, `PIX_CHAVE__<SLUG>` (o cliente `distribuidora-teste` aceita os nomes legados `WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `PIX_CHAVE` **e** os novos `*__DISTRIBUIDORA_TESTE`; vale o novo se existirem os dois; o checklist do admin mostra ✅ para qualquer um dos dois e diz qual está em uso; D2, `docs/clientes.md` §2). Na tabela abaixo, `WHATSAPP_PHONE_ID`, `PAINEL_SENHA`, `DISTRIBUIDORA_WA` e `PIX_CHAVE` valem também para os nomes novos de cada cliente. `WHATSAPP_TOKEN` é o token geral usado quando o cliente não tem o seu (`lib/clientes.js:178`); `VERIFY_TOKEN`, `APP_SECRET` e o Redis são únicos do deploy. O `PIX_CHAVE` é lido por `ctx.pixChave()` (`lib/clientes.js:181`), não existe `lib/catalogo.js`. Em 2026-12-12 as variáveis `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `APP_SECRET`, `VERIFY_TOKEN`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `ADMIN_SENHA` e o Redis (`KV_*`) estão colocadas no projeto de teste (Production, Sensitive); o webhook responde 401 sem assinatura.

Regra geral: todos ficam só nas variáveis de ambiente da Vercel (projeto do cliente). Quem cola é o Thiago. Nunca em arquivo, commit, diário, chat ou print. Se alguém colar um segredo em qualquer lugar: avisar, não usar, pedir revogação imediata.

| Variável | Para que serve | Sensibilidade | Quem tem acesso | Rotação | Se vazar |
|---|---|---|---|---|---|
| `WHATSAPP_TOKEN` | Enviar mensagens como o número da empresa | Crítica | Thiago (Vercel, Meta) | Temporário (teste) dura ~24 h [A CONFIRMAR]; produção: token de Usuário do Sistema, rotacionar a cada 90 dias ou na saída de alguém | Gerar novo token no Gerenciador de Negócios, revogar o antigo, atualizar na Vercel, reimplantar, conferir uso indevido nos logs e na cobrança |
| `WHATSAPP_PHONE_ID` | Identifica o número remetente | Baixa (identificador, não dá acesso sozinho) | Thiago | Não rotaciona | Sem ação além de verificar que o token está protegido |
| `VERIFY_TOKEN` | Handshake de verificação do webhook | Média | Thiago | Trocar quando mudar de equipe ou se vazar; valor aleatório longo | Gerar outro, atualizar na Vercel e no painel da Meta |
| `APP_SECRET` | Chave que assina os webhooks (HMAC) | Crítica | Thiago (Painel do app Meta) | Redefinir no app da Meta se vazar; exige atualizar na Vercel ao mesmo tempo | Redefinir no app Meta, atualizar na Vercel, reimplantar; enquanto isso, tratar pedidos recentes como suspeitos |
| `PAINEL_SENHA` | Acesso ao painel de pedidos | Alta (dá acesso a telefone e endereço) | Thiago e quem a distribuidora designar | Trocar a cada 90 dias e quando alguém sair da equipe da distribuidora | Trocar na Vercel, reimplantar, avisar a distribuidora; revisar se status de pedidos foram alterados |
| `DISTRIBUIDORA_WA` | Número(s) que recebem os avisos de pedido | Média (dado pessoal do dono, e define quem é ignorado pelo bot) | Thiago | Quando o número mudar | Alterar; se alguém usar esse número para se passar pela distribuidora, o bot o ignora, então trocar |
| `PIX_CHAVE` | Chave Pix mostrada ao cliente ao pagar [confirmar uso no catálogo; aparece em `lib/catalogo.js` ou como variável] | Média (pública por natureza, mas é dado do cliente da Bravo) | Thiago | Quando a distribuidora trocar a chave | Trocar a chave junto ao banco; atualizar a variável |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL` / `_TOKEN`) | Acesso total de leitura e escrita ao Redis com todos os dados pessoais | Crítica | Thiago (Vercel, Upstash) | Rotacionar token no Upstash a cada 90 dias ou se vazar | Rotacionar no Upstash, atualizar na Vercel, reimplantar; avaliar notificação de incidente (4.7) |
| `ADMIN_SENHA` | Acesso ao painel admin da Bravo (`/admin`): agregados de vendas de todos os clientes e checklist | Alta (dado comercial de todos os clientes; não dá acesso a dados pessoais) | Só a Bravo (Thiago e sócio) | 20+ caracteres aleatórios; trocar a cada 90 dias e na saída de alguém | Trocar na Vercel e publicar; nenhum painel de cliente é afetado |
| `ANTHROPIC_API_KEY` / `IA_ATIVA` | Chave da IA opcional (hoje desligada) e a chave geral que a liga (`=1`) | Crítica (gera custo e envia texto de clientes finais a um terceiro) | Só o Thiago | Chave exclusiva do projeto, com limite de gasto no console; rotacionar a cada 90 dias | Revogar no console, remover `IA_ATIVA`, publicar; conferir cobrança (N-20, N-21) |
| `WHATSAPP_API_VERSION` | Versão da Graph API | Nenhuma | Thiago | Atualizar ao fim do suporte da versão [A CONFIRMAR em developers.facebook.com] | n/a |

Boas práticas:
- Marcar as variáveis sensíveis como "Sensitive" na Vercel (valor não reaparece depois de salvo) [A CONFIRMAR disponibilidade no plano].
- Uma conta/app/token por cliente; não reaproveitar `WHATSAPP_TOKEN` entre clientes.
- Permissões mínimas do token: `whatsapp_business_messaging` (enviar). `whatsapp_business_management` só se for gerenciar modelos pela API. Não pedir `business_management` amplo sem necessidade [A CONFIRMAR lista na documentação oficial: developers.facebook.com/docs/whatsapp/cloud-api].
- Token permanente: criar Usuário do Sistema no Gerenciador de Negócios, atribuir só o ativo (conta WhatsApp) necessário. Verificação da empresa é requisito de produção [A CONFIRMAR].
- Acesso à Vercel, Meta e Upstash com autenticação em dois fatores, na conta da Bravo.
- Quem entra ou sai da equipe: revisar acessos e trocar `PAINEL_SENHA`.

## 3. Detalhes dos achados que pedem mais explicação

### 3.1 Falha silenciosa (N-1 e N-2)
`cmd()` (`lib/store.js:10-18`) decide pela presença das variáveis do Redis: se não existirem, usa `Map` em memória. Na Vercel cada execução pode ser outra instância, então sessão, deduplicação, limite de senha e apagamento "funcionam" só às vezes. Em produção isso tem de ser erro. Em paralelo, `processarMensagem` marca o id da mensagem (`:73`) antes de tudo; se algo depois falhar, o `catch` de `:123` só loga e a Meta, ao reenviar, é descartada como "repetida". Resultado combinado: um Redis instável faz o pedido sumir sem que ninguém saiba. Correção em duas partes (liberar a marca no erro e contar o erro do dia), mais o alerta no painel.

### 3.2 Painel
Autenticação, limite e CSRF estão corretos. O que falta é defesa em profundidade (cabeçalhos, N-6), senha mínima (N-9), tratar exceções (N-14) e a política de exposição: telefone completo e `?dia=` de até 90 dias para quem tem a senha. Opções: mascarar o telefone na lista (o botão WhatsApp já abre o contato) e limitar a 7 dias. Decisão do Thiago com o cliente.

### 3.3 Apagar meus dados (como funciona hoje)
1. O cliente escreve "apagar meus dados" (variações em `RE_APAGAR`); o bot pergunta e só apaga com "Sim, apagar". A identidade é o próprio número do WhatsApp.
2. `apagarTitular` (`lib/store.js:89-99`) lê o índice `c:<tel>:p`, e para cada pedido cujo telefone confere apaga nome, telefone, endereço, referência, localização, mapa e troco, mantendo itens, total e datas, e marca `anonimizadoEm`. Depois remove sessão (`s:`), marca de pedido em andamento (`sx:`), marca de contato (`c:<tel>:v`), índice (`c:<tel>:p`) e trava de atendente (`at:`).
3. O painel mostra "Dados pessoais apagados a pedido do cliente" e o bot não avisa mais o cliente sobre status desse pedido (telefone vazio).
4. Não sobra dado pessoal em: índice do dia `d:<dia>` (só números de pedido), contadores `f:` (só contagem), `pedido:seq`.
5. O que sobra e por quê: ver N-4 (ids de mensagem por até 7 dias, `pk:` por 24 h, hash de IP por 15 min, cópias já enviadas ao WhatsApp da loja e à Meta).

### 3.4 Dedução de custo/abuso (N-3)
Cada mensagem recebida gera pelo menos uma mensagem enviada. Hoje a janela de 24 h aberta pelo cliente torna a resposta de serviço, mas preço e limite são [A CONFIRMAR em developers.facebook.com/docs/whatsapp/pricing]. Um limite por contato protege custo, Redis e a equipe.

### 3.5 Painel admin (`/admin`) — modelo de acesso
- **Quem acessa**: só a Bravo, com a senha `ADMIN_SENHA` (variável da Vercel, 20+ caracteres; colada pelo Thiago). É
  separada das senhas dos clientes por convenção e não abre os painéis deles; **desde 2026-12-06 o código compara por hash e, se o valor for igual ao de um painel, desliga o admin e esse painel (503 "senhas repetidas") e alerta no `/admin` (N-19, seção 1.2.3)**.
- **Autenticação**: Basic auth (o mesmo esquema dos painéis, realm próprio "Admin Bravo"), comparação em tempo constante.
  Sem `ADMIN_SENHA` = 401 para tudo, igual a senha errada (nenhuma dica). Na Vercel, senha com menos de 20 caracteres = 503
  "senha fraca" só para quem acerta. 10 erros em 15 min por IP = 429; a chave é global (`adm:rl:<hash do IP>`, sem IP em claro
  e sem dado de cliente); sem banco, o limite fica na memória da instância (mais fraco: cada instância conta o seu).
  Sem "sair" e sem expiração (limite do Basic auth; trocar por cookie assinado se precisar, ver o LEIA).
- **CSRF**: todo POST exige token (HMAC da `ADMIN_SENHA`) e mesma origem (Origin/Referer; `Sec-Fetch-Site: cross-site` = 403).
  O único POST (gerar config) não grava nada no servidor.
- **Cabeçalhos**: CSP com nonce por resposta (`default-src 'none'`, script e style só com o nonce, `frame-ancestors 'none'`),
  `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `no-store`, `noindex`. Todo texto vindo de
  config/MD (nome do cliente, do bot, erro de carga) é escapado; o script não usa innerHTML.
- **O que o admin VÊ**: bots (nome, id, ramo, versão, status, erro de carga), clientes (nome, slug, bot, situação), se cada
  variável existe (sim/não) e o tamanho mínimo da senha (ok/fraca), os **nomes** das variáveis, e por cliente só agregados:
  quantidade e total de pedidos de hoje e de 7 dias, conversas ativas, "precisa de atendente", contadores de falha do dia,
  tamanho da fila de falhas e horas (última mensagem, último webhook).
- **O que o admin NÃO vê**: valor de nenhuma variável (token, segredo, senha, chave Pix, phone_id, celulares da equipe,
  Redis), nome, telefone, endereço ou itens de pedido, texto de conversa, conteúdo da fila de falhas. Testado em
  `test/admin.test.mjs` (valores falsos únicos injetados e procurados em todo o HTML; dados pessoais de pedidos e conversas
  procurados em todas as telas). Os números saem das funções do store do próprio cliente (`resumoAdmin`, prefixo `t:<slug>:`).
- **Dados novos guardados**: `t:<slug>:ult_webhook` (hora da última mensagem recebida, 90 dias, sem dado do contato) e
  `adm:rl:<hash>` (contador de senha errada, 15 min).
- **Risco residual**: quem tem a `ADMIN_SENHA` sabe quantos pedidos e quanto cada cliente vendeu (dado comercial dos clientes
  da Bravo): tratar a senha como crítica, rotacionar a cada 90 dias e na saída de alguém. `/api/saude` é pública e só diz
  versão e commit.

## 4. LGPD (Lei 13.709/2018)

Fonte oficial: planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm. Orientações da ANPD: gov.br/anpd. Interpretação sujeita a advogado [A CONFIRMAR].

### 4.1 Dados coletados hoje
| Dado | Origem | Onde fica | Por quê |
|---|---|---|---|
| Telefone (WhatsApp) | Meta, automático | sessão (2 h), pedido (90 dias) | identificar o cliente e responder |
| Nome do perfil WhatsApp | Meta, automático | sessão e pedido | tratar o cliente pelo nome |
| Endereço escrito, referência | digitado pelo cliente | pedido (90 dias) | entregar |
| Localização (latitude/longitude, nome/endereço) | enviada pelo cliente | pedido (90 dias), link de mapa | entregar |
| Itens, total, forma de pagamento, troco | conversa | pedido (90 dias) | pedido e cobrança |
| **Texto das mensagens recebidas e enviadas** (até 2000 caracteres cada, até 300 por contato), nome do perfil, telefone em claro na ficha da conversa | automático, para a tela de conversas e o atendimento humano | `cv:`/`cvm:` etc. (`retencaoConversasDias`, padrão 30; ver N-36) | atender o contato e dar contexto à equipe. **Corrige o que estava escrito antes ("o texto não é guardado"): desde a tela de conversas ele é guardado** |
| Respostas das etapas genéricas (observação, preferência, descrição) | digitadas pelo cliente | sessão (2 h) e pedido (90 dias); viram "apagado" no apagamento (N-33) | pedido |

Não coletar dado sensível (saúde, religião, etc.) nem CPF sem necessidade. Hoje o bot não pede nada disso. Texto livre pode receber qualquer coisa: o campo "referência" e mensagens podem conter dado indevido; orientar o cliente a não enviar dados desnecessários.
Geolocalização precisa é dado pessoal (não sensível pela LGPD), mas merece cuidado; só guardar se o cliente enviar.

### 4.2 Base legal provável [A CONFIRMAR com advogado]
- Execução de contrato / procedimentos preliminares a pedido do titular (art. 7º, V): dados necessários para atender o pedido.
- Legítimo interesse (art. 7º, IX) para guardar histórico e contato de pós-venda, com teste de necessidade.
- Consentimento (art. 7º, I) só para marketing/recontato. O bot não envia propaganda hoje; não enviar sem opt-in separado.
- Obrigação legal/fiscal (art. 7º, II) para guardar comprovante de venda por prazo fiscal da distribuidora [A CONFIRMAR com contador].

### 4.3 Aviso de privacidade ao cliente (início da conversa)
Mostrar na primeira mensagem de cada cliente novo (e ao pedir endereço), sem bloquear o atendimento. Texto sugerido:

> Olá! Sou o assistente de pedidos da *[Nome da distribuidora]*. Para entregar, vou guardar seu nome, telefone, endereço e pedido por até *[30/90] dias*, só para atender você. Não vendemos seus dados. Para ver, corrigir ou apagar, é só escrever *apagar meus dados* ou falar com *[contato do responsável]*. Política completa: *[link]*.

Status: o aviso e o comando "apagar meus dados" JÁ estão implementados (`lib/fluxo.js`, `lib/textos.js:268-271`); o aviso sai na 1ª mensagem do contato e inclui o prazo de retenção. Pendências: preencher `privacidade.contato` e `privacidade.link` por cliente e publicar a página de política (Thiago + advogado; link exigido pela Meta para o app, [A CONFIRMAR]).

### 4.4 Retenção (conforme `lib/store.js`)
> Atualização 19/12: a tabela abaixo é a de 06/12 e não lista conversas (`cv*`), contadores `h:`, fila de falhas, limites por contato nem `ia:`. **O quadro completo e atual é `docs/dados.md` §10.**

| Dado | Hoje | Proposta |
|---|---|---|
| Sessão da conversa (`s:`) | 2 h | manter 2 h |
| Pedido (`p:<n>`), índice do dia (`d:<dia>`), índice do contato (`c:<tel>:p`) e marca de contato (`c:<tel>:v`) | `retencaoDias` por cliente, padrão 90, contados da criação (mudar status não renova) | definir com a distribuidora; sugestão 30 dias para o dado pessoal; manter só total/itens agregados por mais tempo |
| Marca de mensagem processada (`m:`), envios (`w:`) | 7 dias | manter (a Meta pode reenviar por até 7 dias, `docs/integracoes.md` §1.1) |
| Trava de pedido (`pk:`), pedido em andamento (`sx:`) | 24 h | manter |
| Contadores do dia (`f:`) | 90 dias | sem dado pessoal; manter |
| Limite de senha (`rl:`) | 15 min | manter (hash de IP) |
| Logs da Vercel | [A CONFIRMAR plano] | sem dado pessoal nos logs (verificado no código) |
| Backups do Upstash | [A CONFIRMAR] | verificar se existem e por quanto tempo |

### 4.5 Direitos do titular e apagamento
Direitos (art. 18): confirmação, acesso, correção, anonimização/eliminação, portabilidade, informação, revogação. Prazo de resposta: [A CONFIRMAR regulamento da ANPD; a lei fala em formato simplificado imediato ou declaração completa em até 15 dias].
- **Apagar/anonimizar:** automático pelo comando "apagar meus dados" (detalhe em 3.3). Fora do bot, se o pedido chegar ao responsável da distribuidora: Bravo roda o mesmo procedimento (`apagarTitular`) com o telefone, registra data/tipo/quem executou sem dado pessoal e responde ao titular.
- **Acesso, correção, portabilidade:** manuais (N-16). Pedido vem do próprio número; a Bravo exporta os pedidos do índice `c:<tel>:p` e envia ao titular.
- Lembrar: mensagens já enviadas ficam no WhatsApp do cliente, no da distribuidora e na Meta; a Bravo não controla isso.

### 4.6 Separação por cliente
- Hoje: um deploy, um banco Redis e um `APP_SECRET` para todos os clientes, com prefixo `t:<slug>:` em toda chave (regra 3 do CLAUDE.md aceita namespace). Isso cobre erro de código (verificado, 3.1 e 1.3), não vazamento de credencial (N-5). Para cliente real de outro controlador: token Meta e, de preferência, banco/projeto Vercel próprios, ou risco aceito por escrito.
- Variáveis, `PAINEL_SENHA` e `DISTRIBUIDORA_WA` distintos por cliente.
- Nada de dado de cliente real em ambiente de teste ou no repositório. O repositório do Caio e o banco `caiomedeiros-plataforma-dev` ficam totalmente fora.
- Upstash/Vercel são operadores/subprocessadores; região dos dados: [A CONFIRMAR]. Transferência internacional (art. 33) pode se aplicar se servidores estiverem fora do Brasil [A CONFIRMAR com advogado]. A Meta também trata dados fora do Brasil.

### 4.7 Papéis e contrato
- **Controlador:** a distribuidora (cliente da Bravo) decide finalidades e meios do tratamento dos dados de seus clientes finais.
- **Operador:** a Bravo, que trata os dados em nome do controlador (art. 5º, VII, e art. 39). A Meta e provedores (Vercel, Upstash) são suboperadores/terceiros [A CONFIRMAR enquadramento].
- Se a Bravo definir finalidades próprias (ex.: usar dados para outro fim), vira controladora; evitar.
- Necessário antes de cliente real: **contrato ou termo de tratamento de dados** com a distribuidora cobrindo: finalidade, dados, prazo de retenção, medidas de segurança, subprocessadores, apoio a pedidos de titulares, aviso de incidente (art. 48; prazo regulado pela ANPD [A CONFIRMAR]), devolução/eliminação ao fim. Redação pelo advogado.
- Encarregado (DPO): o controlador indica; pequenos agentes podem ter regime simplificado [A CONFIRMAR resolução ANPD sobre agentes de pequeno porte].
- Plano de incidente: quem avisa quem (Thiago, sócio, controlador), registro, avaliação de risco.

## 5. Políticas da Meta

Consultado em 2026-12-01 (página oficial, redirecionada de business.whatsapp.com/policy):
- WhatsApp Business Messaging Policy: https://whatsappbusiness.com/policy/ (antiga business.whatsapp.com/policy)
- Commerce Policy: https://whatsappbusiness.com/policy/commerce-policy retornou 404 em 2026-12-01; conferir o endereço atual [A CONFIRMAR]. Também verificar developers.facebook.com/docs/whatsapp e facebook.com/policies.

O que a política diz (lido na página):
- **Opt-in:** só enviar a quem forneceu o número e deu permissão ("received opt-in permission from the recipient"). Cada empresa escolhe o método e responde pelo cumprimento legal. Boas práticas: opt-in separado por categoria de mensagem, explicar como sair e respeitar o pedido de saída.
- **Modelos (templates):** conversas iniciadas pela empresa só com Message Template aprovado. Resposta a mensagem do cliente é livre dentro da janela de atendimento de 24 h; fora dela, só modelo aprovado. A Meta pode revisar, pausar ou rejeitar modelos.
- **Impacto no projeto:** o bot só responde a quem escreve (janela de 24 h), então não precisa de opt-in prévio para atendimento. O aviso ao dono da distribuidora fora da janela de 24 h exige modelo aprovado (ponto 3 da arquitetura). Não enviar promoção ou recontato sem opt-in e modelo.
- **Bens proibidos:** a política lista, entre outros, armas de fogo, álcool e tabaco (com exceções por país), drogas, produtos médicos e de saúde, animais vivos, "hazardous goods and materials" (bens e materiais perigosos), moeda, apostas, produtos adultos e serviços financeiros como empréstimo consignado/cobrança. A Meta aplica a seu critério, independentemente de licença local.
- **Gás GLP e água:** a página não cita gás, GLP ou inflamáveis nominalmente. "Hazardous goods and materials" é a categoria mais próxima. Se GLP é considerado perigoso para fins da política, o negócio pode ser vetado e o número banido. Água mineral não é citada. **[A CONFIRMAR]**: consultar o suporte da Meta ou um BSP/parceiro oficial por escrito antes de investir em produção. Plano B: se houver risco, vender só água no canal ou usar outro canal para gás.
- Há também termos de uso da WhatsApp Business Platform e da Meta para Desenvolvedores [A CONFIRMAR leitura completa], limites de mensagens por qualidade/nível, e requisitos de verificação da empresa e de política de privacidade do app [A CONFIRMAR em developers.facebook.com].
- Preços por conversa/mensagem mudaram nos últimos anos; qualquer valor é [A CONFIRMAR] em developers.facebook.com/docs/whatsapp/pricing; nada pago sem aprovação do Thiago.
- Conteúdo: não pedir dados sensíveis, números de cartão, senhas ou documentos pelo WhatsApp [A CONFIRMAR regra exata]; já é regra deste projeto (coleta mínima). Pix: mostrar chave, nunca pedir comprovante com dados bancários além do necessário.

## 6. Escritório Caio Medeiros (futuro, não iniciar)

Nada entra sem decisão do Caio e sem passar pela frente Plataforma. Repositório, banco e contas separados.
- **Publicidade na advocacia:** Provimento 205/2021 do Conselho Federal da OAB (marketing jurídico), https://www.oab.org.br [A CONFIRMAR texto atual e eventuais alterações; consultar o Código de Ética e Disciplina]. Pontos a checar: captação de clientela, mensagens não solicitadas e comunicação em massa/impulsionamento, conteúdo informativo vs mercantilização, linguagem do bot (sem promessa de resultado, sem sugestão de "melhor", sem preço de apelo).
- **Sigilo profissional (Estatuto da Advocacia, Lei 8.906/94, art. 7º, 34 e Código de Ética):** conversas com cliente são protegidas por sigilo; o bot e seus operadores (Bravo, Meta, Vercel) tocam esse conteúdo. Avaliar se é compatível e como contratar [A CONFIRMAR com o Caio/OAB].
- **Dado sensível (LGPD art. 5º, II e art. 11):** casos podem envolver saúde, vida sexual, convicção, origem racial, dados de criança. Exige base legal específica (art. 11), minimização e segurança reforçada; muito mais exigente do que o bot de gás.
- **SabioADV hoje:** o escritório usa o SabioADV; o bot não pode puxar nem gravar dados de lá sem decisão do Caio e acordo com o fornecedor.
- **Decisões necessárias do Caio:** escopo do bot (só triagem/horário/agendamento, sem conteúdo de caso), local de armazenamento, retenção, quem é controlador, mensagens permitidas, contrato com operador.
- Meta: a política de "serviços profissionais" tem requisitos próprios [A CONFIRMAR].

## 7. Checklist final "antes do primeiro cliente real" (atualizado em 2026-12-19; partes F, G e H novas)

Legenda: **[T]** = só o Thiago pode fazer (credencial, contrato, dinheiro, decisão); **[E]** = a equipe faz (dev-bots, qa-bots, arquiteto-bots, seguranca-bots). Marcar cada item com data e responsável no diário. Nada vai para cliente real sem o OK do Thiago registrado em `docs/decisoes.md` (regra 2 do CLAUDE.md). `[x]` = feito; `[~]` = parcial (diz o que falta).

**A. Meta e conta (todas [T])**
- [ ] [T] Resposta por escrito da Meta ou de um parceiro oficial sobre vender gás GLP e água no WhatsApp [A CONFIRMAR]; plano B decidido (P0)
- [ ] [T] **Envio liberado:** erro 130497 (saída para o Brasil bloqueada, sem causa visível no WhatsApp Manager, diário 06/12) resolvido por chamado à Meta ou pelo número próprio. Sem isso o bot recebe e não responde. Ao abrir chamado: mandar só WABA ID, Phone Number ID, código do erro e `fbtrace_id`; nunca token, `APP_SECRET` nem print de Configuração da API (R-1, seção 9.2)
- [x] [T] App Meta "Bravo Bots Teste" criado; webhook verificado e `messages` assinado (06/12). Número de teste +1 555 629 4285, 3 de 5 destinatários
- [ ] [T] Empresa verificada no Gerenciador de Negócios (hoje "não verificado"); **número próprio** (chip novo, sem WhatsApp instalado) registrado na Cloud API, nome de exibição aprovado
- [ ] [T] **Token permanente:** Usuário do Sistema (employee, só o ativo da conta WhatsApp), permissões `whatsapp_business_messaging` (+ `whatsapp_business_management` só se gerenciar modelos pela API), expiração escolhida e anotada, um por cliente se o controlador for diferente (N-5). Hoje `WHATSAPP_TOKEN` é temporário (~24 h [A CONFIRMAR]) e o bot fica mudo quando expira
- [x] [T] Variáveis na Vercel (Production, Sensitive): `WHATSAPP_TOKEN` (temporário, trocado após o incidente de 06/12), `WHATSAPP_PHONE_ID` (nome legado), `APP_SECRET`, `VERIFY_TOKEN`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `ADMIN_SENHA`, Redis `KV_*` (só nomes conferidos). Verificado no ar em 12/12: POST sem assinatura = 401
- [ ] [T] `PIX_CHAVE`, `WA_*__<SLUG>` do cliente real; senhas (`ADMIN_SENHA` e cada `PAINEL_SENHA`) com 32+ caracteres aleatórios, **diferentes entre si** (N-19). Abrir `/admin` uma vez logado e conferir que o item "Senhas diferentes" e o tamanho estão verdes (a equipe nunca vê o valor)
- [ ] [T] Remover do projeto Vercel as variáveis do Redis que o código não usa (`KV_URL`, `KV_REDIS_URL`, `KV_REST_API_READ_ONLY_TOKEN`; o código lê só `KV_REST_API_URL` e `KV_REST_API_TOKEN`, `lib/store.js:7-8`) se a integração permitir [A CONFIRMAR se a Vercel as recria]
- [ ] [T] Modelo de mensagem de aviso aprovado na Meta (4 parâmetros) e política de privacidade informada no app [A CONFIRMAR]
- [ ] [T] Duplo fator em Meta, Vercel, Upstash, GitHub e Anthropic; secret scanning e push protection ligados no GitHub (repositório hoje sem segredo: varredura de 12/12, ver 9.2)
- [ ] [T] Vercel Pro (uso comercial; Hobby é para uso pessoal [A CONFIRMAR em vercel.com/legal/terms]); preview deployments sem variáveis de Production e com proteção [A CONFIRMAR]

**B. Código e testes**
- [x] [E] Webhook falha fechado sem `APP_SECRET`; painel com comparação constante, limite e CSRF; logs sem dado pessoal; aviso e "apagar meus dados"; isolamento `t:<slug>:`; N-1, N-2, N-3, N-6, N-8, N-9, N-10, N-11, N-12, N-14, N-15 (rodadas anteriores)
- [x] [E] Admin só com agregados, sem valor de variável, CSRF, limite, CSP com nonce (testado e conferido no ar, de novo em 12/12 com as variáveis colocadas)
- [x] [E] N-17, N-18 (código), N-19, N-20, N-22, N-24, N-25 (log), N-26, N-27 a e b (dev-bots, 06/12, 1.2.3)
- [ ] [E] N-7 `validarCliente` recusa cliente ativo em produção sem `privacidade.contato` e `link`
- [ ] [E] N-18 (processo): CODEOWNERS e OK do Thiago em `docs/decisoes.md` para mudança em `ramos/**` e `textos`
- [ ] [E] N-28 a N-32 da seção 9 (alerta de token expirado, regra de varredura de segredos, requisitos das páginas novas do admin, perguntas de saúde nos ramos)
- [ ] [E] Conferir o deploy no ar depois de cada mudança (GET: 404 nos arquivos, 401 no admin e no painel, `/api/saude` 200); feito em 12/12 para 0.7.0; repetir a cada deploy
- [ ] [E] Apagamento testado ponta a ponta no ar com número de teste e dado fictício; QA roda o roteiro completo (`docs/testes/distribuidora.md`). Hoje a saída está bloqueada (130497), então só dá para testar o que não depende de resposta
- [ ] [E] Alerta ativo para falha de processamento, bot inválido (N-25) e token vencido (N-28); hoje só painel, admin e log
- [ ] [E] **(19/12)** N-34 aviso de "cancelar" com pedido já saído sem limite; N-35 teto diário de avisos por cliente; N-36 prazo das mensagens do histórico imposto na gravação; N-37 `ativo` obrigatório e cliente inativo sem derrubar o ativo; N-39 trava com dono e `enviar` com timeout; N-40 fila de falhas sem `contato_ocupado`
- [ ] [E] **(19/12)** Corrigir o texto de `docs/dados.md` §2 e `seguranca.md` §4.4 (feito nesta revisão nos dois; conferir se alguém copiou a versão antiga para contrato ou aviso)

**C. IA (só se for ligar; hoje está desligada e deve ficar assim até tudo abaixo)**
- [ ] [E] N-22 limite de 10 unidades/3 itens e teste de que nenhum caminho da IA cria pedido sem "Confirmar"
- [ ] [E] N-21 (d) mascarar número longo e e-mail antes de enviar; aviso de privacidade com a frase da IA
- [ ] [T] Aprovar o custo mensal e criar chave Anthropic exclusiva com limite de gasto no console [A CONFIRMAR onde]; colar `ANTHROPIC_API_KEY` e `IA_ATIVA=1`
- [ ] [T] Incluir a Anthropic como suboperador no contrato (N-21); advogado avalia transferência internacional
- [ ] [E] N-23 conferir modelo, versão da API e parâmetros na documentação oficial; 1 chamada real de teste aprovada pelo Thiago
- [ ] [T] Só então `ia: { ativa: true }` no cliente (OK registrado em `docs/decisoes.md`)

**D. LGPD e contrato (todas [T], com advogado)**
- [ ] [T] Contrato/termo de tratamento de dados com a distribuidora (finalidade, dados, retenção, subprocessadores: Meta, Vercel, Upstash, Anthropic se ligada; incidente; devolução). **Advogado ainda não contratado**
- [ ] [T] Controlador, contato do responsável (`privacidade.contato`) e encarregado definidos; página da política publicada (`privacidade.link`)
- [ ] [T] `retencaoDias` e janela de `?dia=` / máscara do telefone no painel decididos com a distribuidora
- [ ] [T] Token Meta próprio e banco/projeto separados por cliente de outro controlador, ou risco aceito por escrito (N-5)
- [ ] [T] Região dos dados (Upstash está em iad1, EUA) e transferência internacional avaliadas [A CONFIRMAR]; backups do Upstash e logs da Vercel verificados
- [ ] [T] Plano de incidente escrito (quem avisa quem; prazo da ANPD [A CONFIRMAR]); inclui a regra de segredo exposto (9.2)
- [ ] [T] Dados de teste (conversas do celular do Thiago e do WhatsApp da Bravo Home no Redis): apagar com "apagar meus dados" ou limpar o banco antes do 1º cliente real

**E. Operação**
- [ ] [T] Custos aprovados (Vercel Pro, Upstash, Meta, Anthropic se ligada) [valores A CONFIRMAR]
- [ ] [T] Equipe da distribuidora treinada: senha do painel, atendimento humano, "apagar dados"; número de teste e celulares cadastrados só no teste
- [ ] [E] Revisão trimestral desta lista e rotação de senhas e tokens a cada 90 dias (ou antes, conforme a expiração do token)

**F. Modo demonstração público (`/demo/...`) — o gerente confere ANTES de divulgar o link e a cada deploy que mexa em `api/painel.js`, `api/conversas.js` ou `vercel.json`** (N-38; desenho e porquês em 10.3). Marcar cada item com data. Nada disto exige senha: tudo é GET.
- [ ] F1 **Zero acesso a dado real:** o código da demo não importa `lib/store.js`, `lib/clientes.js` (nem `clientes/index.js`), `lib/wa.js` nem `lib/ia.js`, e não lê `process.env`. Conferir com `grep -nE "store|clientes|process\.env|wa\.js|ia\.js|fetch|painel\.js|conversas\.js|atendente\.js" api/demo.js` e olhando os `import` de cada arquivo que ele importa (`lib/telas.js` hoje importa só `fluxo`, `bots` e `tempo`: sem ambiente, sem banco, sem clientes) (zero resultado fora de comentário) e com teste que define variáveis falsas do Redis e da Meta, troca o `fetch` por uma função que falha, pede a demo e vê 200 sem nenhuma chamada
- [ ] F2 **Só o caminho decide:** a demo existe só em `/demo/...`; `?c=`, `?slug=`, `?demo=`, `?dia=` e cabeçalhos não mudam de cliente nem ligam o painel real; `/api/painel?c=<slug real>` e `/painel/<slug real>` continuam 401 sem senha; `/demo/<slug real>` e `/demo/<qualquer coisa>` = 404 igual (não confirma slug); o slug `demo` é reservado (`validarCliente` recusa cliente com esse slug)
- [ ] F3 **Sem escrita:** só GET e HEAD (POST, PUT, DELETE, PATCH = 405); nenhum `<form>` que envie, nenhum `fetch` de escrita no script; botões de ação (Saiu, Entregue, Cancelar, Enviar, Assumir) desligados ou só visuais, sem rede; nenhum `Set-Cookie`; nenhum token CSRF verdadeiro (gerar token exigiria a senha)
- [ ] F4 **Fora de buscadores:** `X-Robots-Tag: noindex, nofollow, noarchive` na resposta de toda rota `/demo` e `<meta name="robots" content="noindex,nofollow,noarchive">`; `robots.txt` continua `Disallow: /` (impede o robô de ler o noindex, então o link não pode ser publicado em página aberta nem em perfil; é para mostrar a quem a Bravo escolher); sem sitemap; a demo não é citada em `/api/saude`
- [ ] F5 **Faixa de demonstração:** em toda tela, no topo, fixa, sem botão de fechar, contraste de leitura (AA, [A CONFIRMAR] com ferramenta), texto sugerido: "DEMONSTRAÇÃO. Dados fictícios. Isto não é um painel real nem um atendimento real e nada aqui envia mensagem." `<title>` começa com "Demonstração"; a faixa vem do servidor (não depende de script)
- [ ] F6 **Nada que pareça real:** nomes tipo "Cliente Exemplo 1", "Atendente Demo"; endereços "Rua Exemplo, 100, Bairro Demonstração, Cidade Fictícia"; telefones só no formato `+55 00 00000-0000` ou `•••• 0000` (DDD 00 não existe; não usar número "inventado" que possa ser de alguém [A CONFIRMAR se há faixa oficial reservada para ficção no Brasil; não afirmar]); sem link `wa.me`, `tel:` ou `mailto:`; negócio fictício que não coincide com empresa real (busca rápida do nome); preços e itens não copiados dos clientes reais; chave Pix escrita como `CHAVE-PIX-DEMO`; pedidos e conversas com texto inofensivo e sem dado de saúde, documento ou menor de idade
- [ ] F7 **Não se confunde com o bot da Meta:** nenhum número de WhatsApp (nem o de teste +1 555 629 4285, nem celulares da equipe) em lugar nenhum da página; nenhum botão "Falar no WhatsApp" ou "Abrir conversa"; a demo não usa logo, ícone nem cor de marca do WhatsApp/Meta para parecer o aplicativo (marcas só em texto descritivo; regras de uso de marca [A CONFIRMAR] em facebook.com/brand); nenhuma rota de webhook, verificação ou assinatura sob `/demo`; frase "simulação: não envia mensagens"
- [ ] F8 **Sem IA, sem processar texto digitado no servidor:** nenhuma chamada à Anthropic; se houver simulador de conversa, ele roda no navegador ou numa função pura (`passo()` com configuração fixa da demo, sem store, sem log do texto, sem `ia`), com limite de 200 caracteres por mensagem e sem gravar nada
- [ ] F9 **Cabeçalhos e escape:** CSP mínima (`default-src 'none'; style-src 'unsafe-inline'` ou nonce; script só com nonce, se existir; `img-src 'none'` ou `'self'`; `connect-src 'none'`; `form-action 'none'`; `frame-ancestors 'none'; base-uri 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`; sem script, fonte ou imagem de terceiros; todo texto passa por `esc()` mesmo vindo da fixture; `Cache-Control` explícito (público e curto é aceitável porque não há dado real)
- [ ] F10 **Custo e abuso:** nenhum comando no Redis (nem contador de visitas, nem limite por IP guardado no banco); sem chamada paga; sem log de IP; página leve; sem endpoint que aceite texto e devolva eco (reflexão)
- [ ] F11 **Interruptor:** desligar a demo = remover as linhas `/demo` do `vercel.json` (e o arquivo), sem variável de ambiente nova. A demo não aparece no `/admin`, não está em `clientes/index.js` e não conta como cliente
- [ ] F12 **Conferência no ar (só GET, poucas requisições):** `/demo` = 200 com a faixa e `X-Robots-Tag`; `/demo/nao-existe` = 404; `POST /demo` = 405; `/painel/distribuidora-teste` = 401; `/admin` = 401; `/api/saude` = 200 com a versão nova; no corpo de cada página da demo, **zero** ocorrência de: `KV_`, `t:`, `phone`, `wa.me`, `tel:`, `@`, `Bearer`, o slug e o nome de qualquer cliente real, o número de teste, sequência de 10 ou mais dígitos; um teste automático (`test/demo.test.mjs`) repete essas buscas

**G. Tela do atendente (`/painel/<slug>/atendente`) — dados reais, então vale tudo do painel (N-43)**
- [ ] G1 Passa por `resolver` + `entrar` (senha do cliente, limite de 10 erros/15 min, 401 igual para slug inexistente, **inativo** e senha errada; 503 para senha fraca ou repetida); sem rota alternativa que pule a checagem (conferir o rewrite no `vercel.json`)
- [ ] G2 Todo POST (assumir, devolver, responder, enviar) com CSRF do escopo do painel e `origemOk`; o nome do atendente vem do usuário do Basic auth já limpo (`usuarioPainel`, 30 caracteres) e é escapado; sem GET que altere estado
- [ ] G3 Todo texto de cliente final (mensagens, nome do perfil, observações) com `esc()` ou `textContent`; sem `innerHTML`; links só `https://`; telefone mascarado na lista (`mascarar`) e inteiro só dentro da conversa aberta; nada de telefone na URL (usar o id `cv` de 20 hex, que é pseudônimo e não segredo, N-41)
- [ ] G4 Responder só dentro da janela de 24 h (a regra de `JANELA_MS` continua valendo) e só ao contato daquela conversa; resposta é registrada com `por`; limite de tamanho do texto (4096) e por minuto por atendente; erro da Meta não vaza no HTML
- [ ] G5 Nenhuma chave nova com dado pessoal sem prazo; `Cache-Control: no-store`; CSP do painel; sem `meta refresh` que recarregue com dado em tela sem necessidade
- [ ] G6 Teste que prova: cliente A não abre conversa de B (mesmo com id certo); cliente `ativo: false` = 401; senha errada = 401 sem pista

**H. Cliente-modelo inativo (`clientes/modelo-lanchonete`) e template genérico (N-37)** — desenho em 10.4
- [ ] H1 `ativo: false` **escrito** no arquivo (omitir o campo = ativo, hoje); `status: "teste"`; `bot` existente e em teste; sem preço real, telefone, Pix ou nome de empresa real
- [ ] H2 Variáveis só com nomes próprios (`WA_PHONE_ID__MODELO_LANCHONETE`, `WA_TOKEN__MODELO_LANCHONETE` sem o `WHATSAPP_TOKEN` geral na lista, `EQUIPE_WA__MODELO_LANCHONETE`, `PAINEL_SENHA__MODELO_LANCHONETE`, `PIX_CHAVE__MODELO_LANCHONETE`) e **nenhum** dos nomes legados (`WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `PIX_CHAVE`). Cliente inativo também entra no teste de conflito: repetir um nome com o cliente ativo tira **os dois** do ar (hoje `lib/clientes.js` `conflitosEnv`)
- [ ] H3 Teste: com as variáveis do modelo preenchidas com valores falsos e um POST assinado para o `phone_number_id` dele, a resposta é 200, **nenhum** `fetch` sai, **nenhum** comando de escrita vai ao Redis do modelo, e o log traz só `cliente_desconhecido`; `/painel/modelo-lanchonete`, `/falhas`, `/conversas` e `/atendente` = 401 igual ao de slug inexistente; o `/admin` mostra "inativo" sem alerta vermelho e **não** cria chave no Redis só por listar
- [ ] H4 O modelo e o template genérico não aparecem na demo pública, no `/admin` como cliente em produção nem em qualquer lista que vá a cliente; `clientes/_modelo/` continua fora do deploy (`.vercelignore`)
- [ ] H5 Para ativar um cliente: OK do Thiago em `docs/decisoes.md`, N-7 resolvido (contato e link), variáveis criadas pelo Thiago, número verificado, senha 32+ e diferente das outras; só então `ativo: true`

**Escritório Caio Medeiros:** fora desta lista; nada entra sem decisão do Caio (seção 6).

## 8. Depende do Thiago (resumo)
1. Meta/parceiro: GLP e água por escrito (P0) e plano B.
2. Colar todos os segredos na Vercel, senhas diferentes de 32+ caracteres, 2FA em todas as contas, Usuário do Sistema, secret scanning no GitHub.
3. Aprovar para o dev-bots: N-17, N-18, N-19 (P1, bloqueiam cliente real), N-7, N-24, N-25 (P2).
4. IA: decidir se liga; se sim, aprovar custo, criar chave com limite de gasto, aceitar a Anthropic como suboperador e autorizar a chamada de teste (N-20 a N-23). Enquanto não: `IA_ATIVA` fica sem valor.
5. Advogado: contrato de tratamento, base legal, aviso de privacidade, transferência internacional.
6. Decidir retenção, janela de dias e máscara de telefone no painel, limites por contato, banco/token por cliente (N-5).
7. Aprovar custos (Vercel comercial, Upstash, Meta).
8. Caio: qualquer decisão sobre o escritório.

10. (19/12) Decidir: prazo real das conversas (30 dias desde a última mensagem ou desde cada mensagem, N-36), teto diário de avisos por cliente (N-35), texto de cancelamento quando o cliente já pagou por Pix (N-44), se o link da demonstração pode ser enviado a prospectos (7-F) e a quem; levar ao advogado o quadro de `docs/dados.md` §10.4.

9. (12/12) Número próprio e resolver o 130497; token permanente de Usuário do Sistema; remover variáveis KV não usadas; limpar dados de teste antes do 1º cliente; aprovar as regras R-1 a R-9 (seção 9.2); contratar advogado; Vercel Pro.

## 9. Revisão da noite 12/12 (seguranca-bots, 2026-12-12)

Escopo: versão 0.7.0 no ar (`https://bot-distribuidora-teste.vercel.app`) agora com variáveis; incidente do token; entregas paralelas da noite. Nenhum código alterado. Teste no ar só com poucas requisições simples; **nenhuma senha real foi tentada** (2 senhas inventadas, 1 em `/admin` e 1 em `/painel/distribuidora-teste`; sem força bruta). Não foi enviada nenhuma requisição assinada (não tenho nem devo ter o `APP_SECRET`).

### 9.1 O que mudou com as variáveis colocadas

**Conferido no ar (12/12, GET e POST simples)**

| Requisição | Antes (06/12) | Agora (12/12) | Avaliação |
|---|---|---|---|
| `GET /api/saude` | 200 | 200 `{"ok":true,"versao":"0.7.0","commit":null}`, `no-store` | ok |
| `GET /api/webhook` token errado | 403 | 403 | ok |
| `POST /api/webhook` sem assinatura | 503 | **401 "bad signature"** | esperado: `APP_SECRET` ativo, falha fechado |
| `POST /api/webhook` assinatura inválida (`sha256=00`) | 503 | 401 | ok |
| `OPTIONS` e `PUT /api/webhook` | n/t | 405 | ok |
| `/admin`, `/api/admin?p=bots`, `POST /admin/novo-cliente` sem senha | 401 | 401 | ok |
| `/painel/distribuidora-teste`, `/painel/nao-existe`, `/painel/distribuidora-teste/conversas` | 401 | 401 (mesmo corpo de 17 bytes) | ok, sem enumeração |
| Senha errada inventada (1x admin, 1x painel) | n/t | 401, 17 bytes, igual a "sem senha" | ok |
| `/painel` | 404 | 404 sem nome de cliente | ok |
| `/lib/store.js`, `/ramos/gas-agua/instrucoes.md`, `/.env` | 404 | 404 | ok |

Cabeçalhos presentes em todas as respostas: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy`, `X-Robots-Tag: noindex, nofollow`, HSTS (`max-age=63072000; includeSubDomains; preload`), CSP (`frame-ancestors 'none'; base-uri 'none'` nas rotas comuns; `default-src 'none'` nos painéis; admin com nonce por resposta), `Cache-Control: no-store` nos painéis e no `/api/saude`. Observações menores: (a) 403/401/404 do webhook e 404 de arquivos saem com `Cache-Control: public, max-age=0, must-revalidate` (sem dado, aceitável); (b) o `realm` do Basic auth do painel repete o slug do caminho (`Painel nao-existe`), igual para slug real e falso, então não enumera; confirmar que o slug é filtrado por `[a-z0-9-]` antes de ir ao cabeçalho (o teste N-10 cobre, reconferir se mudarem a rota).

**Não testável por mim** (exige senha ou assinatura): respostas 200 do admin e dos painéis, CSRF com sessão, resposta do webhook a mensagem assinada. Ficam cobertas pelos 202 testes automáticos; uma conferência manual do Thiago basta (checklist 7-A).

**O que muda agora que o sistema está configurado**

| Id | Prio | Achado | Ação |
|---|---|---|---|
| N-28 | P2 | **Token temporário vence e o bot fica mudo sem alerta.** `WHATSAPP_TOKEN` temporário dura ~24 h [A CONFIRMAR]; depois, todo envio falha (`envio_cliente_falhou`, `enviarSemQuebrar` engole o erro e o webhook responde 200), a Meta não reenvia, pedidos podem ser gravados sem confirmação ao cliente e o aviso à equipe vira `aviso_falhou`. Hoje o envio já está bloqueado por 130497, o que mascararia o problema | [E] contar `envio_falhou` por código no dia e mostrar no `/admin` como alerta vermelho (códigos de autenticação da Meta, [A CONFIRMAR em error-codes oficiais]); [T] token permanente antes de qualquer cliente |
| N-29 | P2 | **Dados reais de teste já estão no Redis.** Com o webhook processando, nome do perfil, telefone e texto do celular do Thiago e do WhatsApp da Bravo Home ficam em Upstash (Free, iad1, EUA) por até 90 dias. É dado de pessoas reais, ainda que da própria Bravo | [T] só cadastrar destinatários da Bravo; não dar o número de teste a terceiros; ao fim do teste, "apagar meus dados" de cada número e limpar o banco antes do 1º cliente real |
| N-30 | P2 | **Variáveis do Redis sobrando.** A integração criou `KV_URL`, `KV_REDIS_URL` (com credencial de escrita completa) e `KV_REST_API_READ_ONLY_TOKEN`; o código só lê `KV_REST_API_URL` e `KV_REST_API_TOKEN` (`lib/store.js:7-8`). Cada credencial a mais aumenta o estrago de um vazamento (print, log, painel da Vercel aberto) | [T] remover as não usadas se a Vercel permitir [A CONFIRMAR se a integração as recria]; todas já estão como Sensitive |
| N-13 (atualização) | P3 | Com o admin respondendo 200, o limite de 10 erros em 15 min por IP vale também para a **senha certa** (429): o Thiago pode se bloquear por 15 min digitando errado, e quem estiver atrás do mesmo NAT também. Sem log de login bem-sucedido | aceito no teste; para produção, log `admin_login` (sem IP) e contador de 429 no `/admin` |
| OBS | P3 | Senha < 20 caracteres em produção = 503 "senha fraca" mesmo para quem acerta; senha repetida = 503 (N-19). Se o admin ou um painel responder 503 depois da troca de senha, é isso e não falha da Vercel | [T] conferir tamanho no checklist do `/admin` |
| OBS | P3 | Variáveis estão só em **Production**: deploy de Preview (ramo, PR) não tem `APP_SECRET`, então o webhook falha fechado (503); ok. Se um dia colarem as variáveis também em Preview, URLs de preview passam a aceitar o webhook e abrir painéis com a mesma senha | [T] manter só Production; proteção de preview [A CONFIRMAR em vercel.com/docs/deployment-protection] |
| OBS | info | O erro 130497 não é incidente de segurança. Não contornar por BSP/"serviço de aluguel de número" não verificado, nem aceitar pedido de suporte para enviar token ou acesso ao app; usar só os canais oficiais da Meta | [T] |

### 9.2 Incidente do token exposto (06/12): revisão e regra de processo

**O que houve (diário 06/12 21:04):** num print da tela de webhook da Meta, o `WHATSAPP_TOKEN` apareceu inteiro, colado por engano no campo "Verificar token". O valor não foi copiado para arquivo, commit ou diário. O Thiago gerou token novo, atualizou `WHATSAPP_TOKEN` e `VERIFY_TOKEN` na Vercel e republicou.

**Avaliação**
- Causa raiz: campo errado (um token de acesso colado onde vai o verify token) somado a print da tela com o valor visível. Não foi falha de código.
- Impacto: token **temporário** (~24 h [A CONFIRMAR]); já venceu (passaram 6 dias), então o risco do valor antigo está encerrado **se** a validade for essa. Pendência de registro: onde o print circulou (chat com a equipe, ferramenta externa, galeria do celular, nuvem) [A CONFIRMAR com o Thiago]; apagar de onde for possível. Gerar token novo no painel da Meta pode não invalidar o anterior até ele vencer [A CONFIRMAR em developers.facebook.com]; por isso o prazo curto do temporário era a proteção.
- Varredura de 12/12: nenhum token (padrão `EAA...`), chave de IA, GitHub ou AWS no repositório, no histórico (`git log -S`) nem no diário.
- O que correu bem: quem viu avisou, não usou, pediu a troca e registrou sem o valor (regra 1 do CLAUDE.md funcionou).
- O que faltou: regra escrita sobre prints, token de duração longa tinha de ser de usuário do sistema (revogável), e conferência de uso indevido não foi registrada.

**Regras de processo propostas (R-1 a R-9)** — o Thiago aprova; depois entram no `docs/passo-a-passo-thiago.md` e no CLAUDE.md da frente

| Id | Regra |
|---|---|
| R-1 | **Nunca tirar print, gravar ou compartilhar tela** de: "Configuração da API" / "API Setup" (mostra o token temporário), Configurações do app > Básico (App Secret), geração de token de Usuário do Sistema, Vercel > Environment Variables com "Show" aberto, painel do Upstash (token REST), e qualquer campo onde um segredo foi colado. Para pedir ajuda, mostrar só a tela de resultado (status, mensagem de erro). |
| R-2 | **Antes de enviar um print, olhar o print inteiro.** Segredo visível (mesmo parcial) = recortar ou refazer. Tokens da Meta costumam começar com "EAA" [A CONFIRMAR formato; não é garantia]. |
| R-3 | **Segredo só vai da fonte para o campo da Vercel.** Nunca passa por chat, e-mail, notas, WhatsApp ou Claude-Inbox. Conferir o rótulo do campo antes de colar: "Verificar token" (webhook) não é o token de acesso. |
| R-4 | **Token temporário só para o 1º teste do dia.** Qualquer uso contínuo = token de Usuário do Sistema, só o ativo necessário (menor privilégio), com expiração definida e anotada; rotação a cada 60–90 dias conforme a expiração escolhida, e na saída de alguém. |
| R-5 | **Resposta a exposição (até 1 hora):** (1) avisar a equipe; (2) revogar: temporário, gerar novo e conferir se o antigo parou [A CONFIRMAR]; usuário do sistema, "Revogar token" no Gerenciador de Negócios; `APP_SECRET`, redefinir no app; senha, trocar; (3) atualizar a Vercel e republicar; (4) conferir uso indevido: mensagens enviadas e gasto no WhatsApp Manager, logs da Vercel (`assinatura_invalida`, `envio_falhou`); (5) registrar ERRO no diário **sem o valor, nem parcial**; (6) apagar o print/mensagem de onde der, mas tratar o segredo como queimado. |
| R-6 | **Quem vir um segredo** (print, chat, arquivo): não copiar, não repetir, não usar, avisar e pedir revogação (reforça a regra 1 do CLAUDE.md). Prints são dado sensível e não vão para ferramenta externa. |
| R-7 | **Suporte da Meta ou de parceiro:** mandar só WABA ID, Phone Number ID, código do erro e `fbtrace_id`. Nunca token, `APP_SECRET`, senha nem acesso ao app. |
| R-8 | **Varredura automática (proposta [E], sem custo):** ligar secret scanning e push protection no GitHub [T]; `npm run varredura` que procura padrões de segredo nos arquivos e no `diario/` antes de cada commit; registrar a varredura do histórico a cada rodada (feita em 12/12). |
| R-9 | **Revisão após incidente:** em até 1 dia, registrar causa, impacto e regra nova (este item é o registro do incidente de 06/12). |

Item de checklist (7-A): "Nenhum segredo em print, chat ou arquivo; token permanente de Usuário do Sistema com data de expiração anotada; última varredura de segredos (data)". Entra também na revisão trimestral.

### 9.3 Entregas paralelas da noite: critérios de revisão

**Estado no momento desta revisão:** o `git pull` de 12/12 trouxe só diário e roadmap (`d0c132d`); as entregas da noite estavam **no diretório de trabalho, ainda sem commit** (`lib/admin.js`, `lib/store.js`, `api/painel.js`, `api/webhook.js`, `ramos/lanchonete/`, `ramos/salao-barbearia/`, `ramos/loja/`). Li esses arquivos como estavam; o que o dev-bots mudar depois exige nova conferência. Ainda **não existe** a rota `/admin/bots/<id>` em `api/admin.js` nem o rewrite em `vercel.json` (só a função `secoesBot`), então a parte de tela não pôde ser revisada.

**A. Páginas novas do admin (MD renderizado, histórico)**

| Id | Prio | Requisito | Por quê |
|---|---|---|---|
| N-31 | P1 | MD renderizado no admin: escapar **todo** HTML antes de converter (sem HTML cru, sem `<script>`, `<img>`, `<iframe>`); links só `https:` e `mailto:` (nunca `javascript:` ou `data:`), com `rel="noopener noreferrer"`; sem imagem remota; sem `innerHTML` com texto não escapado; manter a CSP com nonce (`default-src 'none'`, `img-src 'none'`); limite de tamanho (o parser já recusa > 64 KB e linha > 2000) e de profundidade de listas; conversão sem regex com retrocesso (N-17). Testes com `<script>alert(1)</script>`, `[x](javascript:alert(1))`, `<img src=x onerror=...>` e 100 mil espaços | O MD vem de commit (equipe) hoje, mas amanhã pode vir do Claude-Inbox/Muse (`inbox/`), que é entrada não confiável |
| N-31 | P1 | Rotas novas passam pelas mesmas funções de `api/admin.js`: Basic auth em tempo constante, limite de senha, 401 idêntico, CSRF em POST, sem aceitar o slug do cliente como credencial. Nada de rota nova fora de `/admin/*` e `api/admin.js` (rewrite em `vercel.json`) | Cada rota sem a checagem vira porta aberta |
| N-31 | P1 | **"Histórico" tem de ser só metadado ou agregado**: versões do MD (data, hash, autor), alterações de configuração e série diária de contadores (pedidos, falhas) são aceitáveis. Se for histórico de **conversas ou pedidos** (telefone, nome, endereço, texto), **viola o modelo da seção 3.5** ("admin só agrega"): precisa decisão do Thiago, máscara do telefone, retenção própria, e continuar só no painel de cada cliente (senha do cliente) | A senha do admin é da Bravo e não do controlador dos dados; o admin vendo dado pessoal mistura clientes |
| N-31 | P2 | O admin não exibe valor de variável, `phoneId`, celular da equipe, chave Pix nem preço do cliente na página do MD; "histórico" não guarda texto digitado por cliente final. Ampliar os testes `admin.test.mjs` para varrer as novas telas atrás de telefone, nome, endereço e dos valores falsos de variável | Mantém a prova de 06/12 |
| P3 | | Se houver edição do MD pelo admin (não há hoje; gerar config não grava nada), ela vira escrita e exige: CSRF, registro de quem mudou, OK do Thiago para `ramos/**` (N-18, CODEOWNERS) e nenhum caminho que grave direto em produção sem passar por `npm test` | Escrita no admin muda o risco |

**B. Os 3 modelos de ramo — LGPD e políticas da Meta**

Fonte lida em 2026-12-12: WhatsApp Business Messaging Policy, `https://whatsappbusiness.com/policy` (lida por ferramenta que resume a página; **não é leitura integral**, e a página de Commerce Policy `https://whatsappbusiness.com/policy/commerce-policy` segue dando 404, então a lista exata de produtos/serviços restritos continua **[A CONFIRMAR]** em developers.facebook.com/facebook.com/policies). Do que a política diz: é proibido pedir ou compartilhar número completo de cartão, de conta financeira e documentos de identificação pessoais ou outros identificadores sensíveis; empresa precisa de avisos e consentimentos necessários e de política de privacidade publicada; proibidos armas de fogo, tabaco, drogas (prescrição e recreativas), produtos adultos, namoro, marketing multinível, crédito de curto prazo, "independentemente de licença"; **álcool, medicamentos sem receita e jogos online são verticais regulados**: só em países listados, só na plataforma de negócios e nunca para menores de 18 [A CONFIRMAR se o Brasil está na lista]; envio de informação de saúde/telemedicina é restrito onde a regulação proíbe; opt-in por categoria.

| Ramo | O que coleta (esperado) | Risco LGPD | Risco Meta | Regra para a equipe |
|---|---|---|---|---|
| **Lanchonete** | nome, telefone, endereço ou retirada, itens, pagamento, troco | **Dado de saúde** se o bot perguntar alergia, intolerância, restrição alimentar ligada à pessoa (art. 5º II e art. 11) [A CONFIRMAR com advogado]; observação livre também recebe isso | **Bebida alcoólica** no cardápio = vertical regulada (só países listados, só maior de 18, sem verificação de idade pelo bot) [A CONFIRMAR]; promoção/cupom fora da janela exige modelo e opt-in | **Não perguntar alergia.** Se o negócio precisar, tratar como item do cardápio ("sem glúten", "sem lactose") e o aviso de "observação" dizer para não enviar dado de saúde. Sem álcool no catálogo do bot até decisão do Thiago com a Meta |
| **Salão/barbearia** | nome, telefone, serviço, data e hora, profissional | Agenda recorrente forma perfil de hábitos (reter pouco); campo "observações" recebe alergia, gravidez, condição de pele, tratamento (saúde, sensível); **criança**: nome e dados de menor exigem cuidado (art. 14, melhor interesse e consentimento de um dos pais) | Procedimento estético invasivo (toxina, preenchimento, micropigmentação) pode ser tratado como serviço de saúde [A CONFIRMAR]; lembrete de horário fora da janela de 24 h = modelo `utility` aprovado e opt-in; "volte sempre" é marketing (opt-in separado) | Não perguntar histórico de saúde nem idade; para criança, pedir o nome do responsável; `retencaoDias` menor (sugestão 30 [T]); lembrete só com opt-in registrado e modelo aprovado; ficar nos serviços de beleza comuns |
| **Loja** | nome, telefone, endereço, itens, pagamento; troca/devolução com nº do pedido | CPF para nota, chave Pix para reembolso e dados de cartão são dados financeiros/identificadores: **não pedir no bot** (a política da Meta proíbe cartão e conta completos e IDs; CPF [A CONFIRMAR]); foto de documento ou comprovante com dados bancários | **Categoria do produto manda**: armas, tabaco, drogas, adulto, medicamento, suplemento e cosmético de saúde, falsificado/réplica, animais [A CONFIRMAR lista oficial] podem vetar o número inteiro | Cadastrar a categoria do negócio antes de ativar; nota fiscal e reembolso fora do WhatsApp; bot ignora mídia e diz para não enviar documentos |

Regras comuns aos 3 ramos (valem para qualquer bot novo):
1. A seção "Proibido" do MD é orientação, **não filtro** (N-26): o campo livre (`pergunta`, referência, observação) aceita qualquer coisa; por isso o texto do pedido deve avisar "não envie dados de saúde, documentos ou senhas" e o painel mostra o texto com `esc()`.
2. Cada `pergunta` livre nova é uma coleta nova: listar no aviso de privacidade e no contrato; nada de CPF, documento, cartão, saúde, religião, orientação sexual, dado de criança além do mínimo.
3. `atendimento` correto (entrega, retirada, agendamento, solicitação) para o aviso de privacidade e "apagar meus dados" fazerem sentido (D7); `avisoPrivacidade`, `apagar*` só com os marcadores obrigatórios (N-18).
4. Dados fictícios nos modelos: nenhum nome, telefone, endereço, preço ou Pix reais; `status: teste` até o OK do Thiago (`producao` só com o OK em `docs/decisoes.md`).
5. Bot novo só entra em cliente real depois de: este quadro revisado, QA, e consulta [A CONFIRMAR] à Meta se a categoria do negócio é permitida.

**Resultado da conferência (arquivos lidos em 12/12, sem commit):**

*Admin (histórico e página do bot)*
- **Histórico: aprovado como agregado.** `historicoAdmin`, `somarHistorico` e `descontarCancelado` (`lib/store.js`) guardam só contadores por dia (`h:<dia>:pedidos|centavos|conversas`), criados com prazo de 30 dias (`SET 0 EX NX` + soma), mais `ult_pedido` (`{n, em}`, sem pessoa). Nenhuma chave nova tem telefone, nome ou texto; a leitura é 1 `MGET`. Fica dentro do modelo da seção 3.5. Pontos: (a) o total em R$ por dia é dado comercial do cliente (já aceito para quem tem `ADMIN_SENHA`); (b) o contador "conversas" é gravado no webhook antes do aviso de privacidade e do apagamento, sem dado pessoal, sem efeito em "apagar meus dados"; (c) `DECR` pode deixar o contador abaixo de zero, mas a leitura limita a 0 (`num()`); (d) falha de histórico só vira log `historico_falhou` com código, sem derrubar pedido. Incluir `h:` no inventário de chaves da seção 4.4 (retenção 30 dias, sem dado pessoal).
- **"MD renderizado": desenho seguro.** `secoesBot` (`lib/admin.js`) **não converte Markdown em HTML**: devolve seções de texto simples (tom, triagem, dados, validações, repasse, proibido, mensagens, instruções da IA) e o comentário diz que quem desenha escapa tudo. É a melhor opção (sem renderizador de MD, sem `javascript:`). Condições para aprovar (N-31): a tela usar `esc()` em **todo** campo (inclusive `detalhes`, `texto`, listas de palavras, mensagens) e quebra de linha por CSS (`white-space: pre-wrap`), sem `innerHTML`; rota protegida pela mesma `autorizado`/limite/401 idêntico; mostrar só o texto efetivo do bot, nunca `process.env` nem a config do cliente; teste com `<script>` e `<img onerror>` dentro de um MD de teste, e o teste existente que varre as telas atrás de telefone, nome, endereço e valores de variável ampliado para a página nova. Um `ramos/_*/` de teste fica fora do deploy (`.vercelignore`), então a página só lista bots empacotados.
- Busca, filtro e ordenação de `/admin/clientes` (`lerFiltros`, `filtrarClientes`): parâmetros viram valores de lista fechada ou texto de até 60 caracteres usado só em `includes`; sem regex dinâmica; sem ReDoS. A tela precisa escapar o valor de `busca` ao devolvê-lo no campo (reflexão); conferir quando a rota estiver pronta.

*Ramos (arquivos lidos)*
| Ramo | Aprovado | Ressalvas (LGPD e Meta) |
|---|---|---|
| Lanchonete (`atendimento: entrega`) | Aviso de privacidade correto (nome, telefone, pedido, endereço se entrega); `apagar*` com marcadores; "Proibido" já veta CPF, documento, cartão, saúde e **bebida alcoólica** (vertical regulada da Meta, seção 5) | **P2 contradição:** "Proibido" diz "dar orientação sobre alergia: anotar como observação", e a pergunta `observacao` é livre ("sem cebola, ..."): o cliente vai escrever alergia (dado de saúde, art. 5º II) e o bot a grava no pedido, no painel e no aviso à equipe, apesar de o "Proibido" vetar dado de saúde. Ajustar: a pergunta e o aviso dizem "não escreva dados de saúde; para alergia fale com a equipe (*atendente*)"; palavras como alergia/intolerância/celíaco levam a `atendente` em vez de gravar [E]; texto final com advogado [T]. Aviso de privacidade deve citar "observações do pedido" |
| Salão/barbearia (`agendamento`) | Sem endereço, sem pagamento, sem CPF; aviso já diz "Não pedimos documento nem dado de saúde"; "Proibido" veta saúde, foto, menor sem responsável, "horário marcado" (evita promessa); histórico não é lembrete (sem mensagem ativa, sem opt-in necessário hoje) | **P2:** "se o cliente contar algo assim, não registrar" **não é cumprível**: `registrarEntrada` grava todo texto recebido no histórico de conversas (30 dias [conferir]) e o campo `preferencia` (120 caracteres) é livre; "Proibido" é orientação, não filtro (N-26). Trocar a promessa por "o profissional conversa no atendimento" sem afirmar que não foi registrado, e avisar na pergunta: "não conte dados de saúde por aqui". **Criança:** `nome` = "quem vai ser atendido" pode ser menor; trocar para "nome de quem está pedindo" e deixar o atendido para a conversa humana [E] (art. 14). **Meta:** manter só serviços de beleza comuns; estética invasiva e produtos de saúde [A CONFIRMAR] fora do catálogo. Lembrete automático de horário (futuro) = modelo `utility` aprovado + opt-in registrado (seção 5) |
| Loja (`solicitacao`, orçamento) | Melhor desenho dos três: não coleta endereço nem pagamento; "Proibido" veta CPF, CNPJ, documento, endereço completo, cartão, saúde; vende "produto controlado ou proibido" fica de fora; troca, devolução e nota fiscal vão para o vendedor | **P2:** o vendedor "pede na conversa" endereço, CPF/CNPJ para nota: essa parte acontece no WhatsApp e o histórico do painel guarda tudo por 30 dias; acordar com o cliente que documento não deve ser enviado pelo chat (política da Meta proíbe pedir IDs e dados financeiros completos [A CONFIRMAR regra exata]) e usar canal próprio de nota fiscal. **Meta:** categorias de exemplo são material de construção (sem restrição conhecida); trocar a lista de `opcoes` para outra loja exige reler a lista de bens restritos [A CONFIRMAR] |

Itens comuns confirmados: os 3 estão em `status: teste`, sem cliente, sem preço nem Pix no MD (ficam na config); `atendimento` declarado; os textos de LGPD mantêm `{dias}`, `{contato}`, `{link}` e "apagar meus dados" (N-18). Nenhum pede CPF, documento ou dado de cartão. Falta, para os 3: `docs/decisoes.md` com o OK do Thiago antes de qualquer cliente real e consulta [A CONFIRMAR] à Meta sobre a categoria do negócio.

*Tabelas desta seção* — "Resultado" é parcial: o que o dev-bots alterar depois não foi visto.

### 9.4 Resumo dos achados novos (N-28 a N-32)

| Id | Prio | Resumo | Responsável |
|---|---|---|---|
| N-28 | P2 | Token temporário vence e o bot fica mudo sem alerta ativo | [E] alerta; [T] token permanente |
| N-29 | P2 | Dado real de teste já está no Redis (US, 90 dias); limpar antes do 1º cliente | [T] |
| N-30 | P2 | Variáveis do Redis não usadas (`KV_URL`, `KV_REDIS_URL`, read-only) ampliam o vazamento | [T] |
| N-31 | P1 (antes de publicar) | Página do bot no admin: desenho aprovado (texto simples, sem converter MD); falta a rota, `esc()` em tudo, mesmas checagens e teste de escape; histórico aprovado (só contadores, 30 dias) | [E] |
| N-32 | P2 | Ramos novos: lanchonete grava alergia como observação (contradiz o "Proibido"); salão promete "não registrar" saúde (o histórico registra tudo) e pergunta nome de quem é atendido (pode ser criança); loja deixa CPF/endereço para o vendedor no chat. Ajustar textos, palavras que levam a atendente, aviso | [E] texto; [T] advogado e consulta à Meta sobre categoria |
| N-33 | P2 | RESOLVIDO (2026-12-12): "apagar meus dados" não apagava as respostas das etapas genéricas (texto livre: observação, preferência, descrição) guardadas no pedido/solicitação. Agora `anonimizarPedido` troca cada valor por "apagado" (rótulo fica), na hora ou ao concluir o pedido em aberto (BUG-06); a chave de idempotência `pk:` vai com hash. Teste `test/lgpd-respostas.test.mjs` varre todas as chaves do cliente (docs/ramos-modelos.md §5.1) | [E] feito |

## 10. Revisão de 19/12/2026 (seguranca-bots): versão 0.8.1, demonstração pública, cliente inativo, LGPD

Escopo: código da 0.8.1 (`api/webhook.js`, `lib/fluxo.js`, `lib/store.js`, `lib/clientes.js`, `api/painel.js`, `api/conversas.js`, `vercel.json`) e o desenho do que os outros agentes estão construindo hoje (tela do atendente, `/demo`, `clientes/modelo-lanchonete`, template genérico). **Nenhum código foi alterado.** No ar (`https://bot-distribuidora-teste.vercel.app`), só GET simples e poucos, sem senha: `/api/saude` = 200; `/demo` e `/demo/gas-agua` = 404 (a demo ainda não está publicada); `/painel/modelo-lanchonete` = 401 de 17 bytes, igual ao de qualquer slug inexistente; `/robots.txt` = `Disallow: /`. O que os agentes de hoje ainda não commitaram **não foi lido**: onde o texto abaixo diz "critério", vale para quando o código existir (seção 7, partes F, G e H), e o gerente confere no fim.

### 10.1 O que entrou na 0.8.1: conferido e correto

- **Cancelar o pedido de outra pessoa: não dá.** O pedido procurado vem de `st.ultimoPedido(e.de)` (`api/webhook.js:235`), que exige `p.telefone === wa`; `e.de` é o número do remetente dentro de um corpo assinado com o `APP_SECRET`. Só se cancela o último pedido do **próprio número**, e só até 24 h depois de feito (`CANCELAR_HORAS`) e se estiver `novo` ou `saiu`. Quem tem o número da equipe cai antes em "da equipe" (`:150`). Fica de pé a premissa de que a Meta entrega `from` autêntico [A CONFIRMAR em developers.facebook.com, "messages" do webhook].
- **Pedido já na rua não é cancelado sozinho** (`saiu` só marca `pediuCancelar` e avisa a equipe); `novo` sai do histórico do dia (`descontarCancelado`, que não deixa o contador abaixo de zero na leitura) e, se o cliente tinha pedido para apagar os dados, é anonimizado na hora (`:244`).
- **Normalização de comandos** (`norm`, `tp` sem pontuação e emoji): todas as regras novas são ancoradas (`^...$`) ou só rodam em frase de até 60 caracteres (`MAX_FRASE_CURTA`); `RE_APAGAR` só até 80. **Sem risco de ReDoS** (nenhuma regra com grupo repetido aninhado sobre texto longo; o `( \S+){0,4}` do repasse é limitado a 4 e a 60 caracteres). "Apagar meus dados" continua exigindo confirmação ("Sim, apagar") e vale só para o número de quem pede.
- **Logs novos** (`pedido_cancelado_pelo_cliente`, `cliente_pediu_cancelar_saiu`, `confirmacao_simultanea`, `limite_*`): só slug e número do pedido, sem telefone, nome ou texto.
- **Contadores do histórico do admin** (`h:<dia>:pedidos|centavos|conversas`, `ult_pedido`, `ult_webhook`): só números e horas, com prazo de 30/90 dias criados junto (`SET 0 EX NX` + soma); nenhuma chave nova tem pessoa. O admin continua só com agregados (seção 3.5 e 9.3). `apagar meus dados` não precisa mexer neles.
- **"Apagar respostas genéricas"** (N-33) segue válido: `anonimizarPedido` troca cada valor por "apagado" e o teste varre todas as chaves.
- **Trava por contato** (`ct:<telefone>`, 20 s, espera de 4 s): impede duas mensagens do mesmo contato de correrem juntas; um contato só trava **ele mesmo** (a chave é do remetente), então não serve para derrubar o atendimento de outra pessoa.

### 10.2 Achados novos (N-34 em diante)

| Prio | Id | Achado | Onde | Correção proposta |
|---|---|---|---|---|
| P1 (antes de publicar a demo) | N-38 | **Modo demonstração público.** Hoje `api/painel.js` e `api/conversas.js` resolvem o cliente por caminho **e** por `?c=`, e o `vercel.json` põe tudo atrás de `/api/*`. Uma demo feita "ligando um modo" nesses arquivos pode, por erro de condição, abrir o painel real sem senha ou misturar dados. O desenho seguro é a demo **não passar pelo código de dados**: página própria, dados fixos no arquivo, sem `lib/store.js`/`lib/clientes.js`/`process.env` | `vercel.json` (rewrites), `api/painel.js:48-52`, `api/conversas.js:20-24` | Critérios F1 a F12 da seção 7 e 10.3. Reservar o slug `demo` em `validarCliente`. Teste automático `test/demo.test.mjs` que roda com variáveis falsas e `fetch` que falha |
| P2 | N-34 | **"Cancelar" com pedido já em `saiu` não tem limite**: cada mensagem "cancelar" (até 30/min e 300/dia por contato, N-3) grava de novo o pedido e **manda outro aviso à equipe** (`api/webhook.js:249-252`); "novo" só avisa uma vez porque depois vira `cancelado`. Um cliente irritado, ou um script, enche o WhatsApp da loja. O repasse a atendente tem trava de 10 min (`atendenteRecente`), este caso não | `api/webhook.js:248-253` | `SET NX EX 600` por contato+pedido (`cs:<hash>`); repetição = só a resposta ao cliente ("a equipe já foi avisada"), sem novo aviso à equipe. Teste com 5 "cancelar" seguidos = 1 aviso |
| P2 | N-35 | **Sem teto diário de avisos à equipe por cliente.** Os limites são por contato (N-3: 30/min, 300/dia, 5 pedidos/dia, 1 repasse/10 min); números descartáveis multiplicam isso sem fim. Cada pedido falso gera aviso à equipe e, **fora da janela de 24 h**, um modelo de mensagem **pago** (`avisarPorModelo`) [A CONFIRMAR preço em developers.facebook.com/docs/whatsapp/pricing]. A assinatura do webhook protege de forjar a Meta, não de gente real escrevendo muito | `api/webhook.js:51-69`, `lib/clientes.js` (`LIMITES_PADRAO`) | `limites.avisosPorDia` por cliente (padrão sugerido 200 [T decide]); acima disso o pedido é gravado e aparece no painel, mas a equipe recebe **um** aviso "muitos pedidos hoje, confira o painel" e o admin mostra alerta. Contador `f:<dia>:avisos` |
| P2 | N-36 | **Prazo do histórico de conversas não é imposto por mensagem, e a documentação dizia que o texto não é guardado.** (a) `cv:<id>` tem o prazo da **lista inteira** renovado a cada mensagem nova (`EXPIRE`, `lib/store.js:157,168`); as mensagens velhas só saem quando alguém **abre** a conversa (`lerConversa`, `:207-210`). Quem escreve a cada 3 semanas mantém mensagens de meses; (b) `cvm:<id>` guarda **telefone em claro e nome do perfil** (`:155`); (c) `docs/dados.md` §2 e a seção 4.4 não listavam nada disso | `lib/store.js:152-176,200-216` | Na gravação, cortar por idade (ler a ponta velha da lista e `LTRIM`), ou documentar "até 30 dias desde a **última** mensagem" e levar ao contrato; decisão do Thiago. Quadro corrigido em `docs/dados.md` §10 |
| P2 | N-37 | **Cliente inativo: três brechas de configuração.** (a) `ativo` omitido vale **ativo** (`c.ativo !== false`, `lib/clientes.js:clientePorSlug`/`clientePorPhoneId`); um template que perca a linha `ativo: false` nasce vivo; (b) `conflitosEnv` e a checagem de `phoneId` repetido contam clientes **inativos**: um cliente-modelo que reuse `PAINEL_SENHA`, `EQUIPE_WA`/`DISTRIBUIDORA_WA`, `PIX_CHAVE` ou o `phoneId` de outro **tira os dois do ar** (falha fechada, mas derruba o ativo); (c) o token cai no `WHATSAPP_TOKEN` geral se faltar o próprio | `lib/clientes.js:clientesValidos, conflitosEnv, clientePorPhoneId, contexto` | `validarCliente`: `ativo` obrigatório e booleano; inativo que repete variável de um ativo é recusado **sozinho** (o ativo continua); cliente com `status: "teste"` e `ativo: false` sem fallback para token geral. Critérios H1 a H5 |
| P2 | N-43 | **Tela do atendente** manda mensagem ao cliente final em nome da loja, com dados reais. Antes de abrir: critérios G1 a G6 da seção 7 (mesma autenticação, CSRF, escape, janela de 24 h, nada de telefone na URL). Código ainda não existia no momento da revisão | `/painel/<slug>/atendente` (novo) | Revisar o código quando commitado; testes de isolamento A/B e de cliente inativo |
| P3 | N-39 | **Trava sem dono e envio sem prazo.** (a) `destravar` faz `DEL` sem conferir quem é o dono (`lib/store.js:225`, `api/webhook.js:135`): se uma execução passar dos 20 s da trava, a seguinte pega a trava e a anterior, ao terminar, **solta a trava da outra**, e uma terceira mensagem corre junto; (b) `fetch` da Meta em `lib/wa.js:14` **não tem timeout**: uma resposta lenta segura a execução e a trava | `lib/store.js:224-225`, `api/webhook.js:118-136`, `lib/wa.js:14` | Guardar um valor aleatório na trava e soltar só se for o mesmo (script `EVAL` do Upstash [A CONFIRMAR suporte no plano]); `AbortSignal.timeout(8000)` no envio. O efeito prático é raro (a idempotência do pedido e `conf:` protegem o dinheiro), por isso P3 |
| P3 | N-40 | **Fila de falhas guarda dado pessoal por causa de contenção.** Erro `contato_ocupado` (trava) conta como falha da mensagem (`contarTentativa`); na 3ª, o `value` bruto (telefone, nome, texto) vai para a fila por 7 dias. Um contato que dispara rajadas pode ocupar os 200 lugares da fila e empurrar falhas legítimas para fora | `api/webhook.js:122,260-271`, `lib/store.js:137-140` | Não enfileirar `contato_ocupado` (só pedir reenvio); no máximo 5 itens por contato na fila |
| P3 | N-41 | **Hash do telefone não é anonimização.** `idConversa`, `idLimite` e `idChave` são `sha256` truncado **sem segredo** de um número com poucos dígitos: quem tiver a lista de números reproduz o hash (força bruta de 10^11 possibilidades é trivial). O id da conversa aparece em links enviados à equipe pelo WhatsApp. Não há vazamento hoje (o painel exige senha), mas **não se pode chamar de anonimizado** em aviso, contrato ou resposta a titular | `lib/store.js:80-84` | Tratar como dado pessoal (já tratado: some com "apagar meus dados" ou por prazo); opcional: `HMAC` com um segredo (nova variável colada pelo Thiago). Escrever "pseudonimizado" nos documentos |
| P3 | N-42 | **Repasse em frase curta pode disparar sem querer** e "humano" pode ficar sem dono. A frase "falar com o porteiro, pessoa gente boa" (≤ 60 caracteres) casa com `pedido + até 4 palavras + pessoa` e, **em qualquer etapa**, manda a conversa para `humano` (confirmado rodando `passo()` na etapa de referência: vira `humano` e avisa a equipe): o robô fica em silêncio (2 h; 24 h se assumida) e a referência digitada não é gravada. Se ninguém assumir, o cliente espera sem resposta | `lib/fluxo.js:175-200,443` | Em etapas de texto livre (endereço, referência, observação), só valer "atendente" exato ou o botão; alerta no admin para "pediu atendente há mais de 15 min sem dono" (o contador `precisaAtendente` já existe, falta a idade). Caso de teste para o QA |
| P3 | N-44 | **Cancelar não pergunta nem fala de dinheiro.** Uma palavra cancela um pedido `novo` já pago por Pix; o reembolso é da loja e o texto ao cliente não avisa. É regra de negócio, não de segurança | `lib/textos.js:16` | Decisão do Thiago: acrescentar "se você já pagou por Pix, a equipe fala com você sobre o reembolso" quando `pagamento` for Pix; não prometer prazo |

**Situação dos pendentes anteriores (sem mudança):** P0 GLP/Meta, N-4, N-5, N-7, N-16, N-21, N-23, N-28, N-29, N-30, N-31 (rota/escape da página do bot: o admin 0.8.0 já está no ar com 401), N-32 (textos dos ramos: o dev ajustou lanchonete e salão em 12/12; reconferir quando um ramo for ativado).

### 10.3 Modo demonstração público: desenho e por quê

**Princípio:** a demo é uma página que **não sabe que o resto existe**. Se ela não tem como ler o Redis, as variáveis ou a lista de clientes, nenhum erro de condição a faz vazar dado real. Por isso o desenho preferido, em ordem:

1. **Melhor:** arquivos estáticos (`public/demo/...`) ou uma função só da demo, com os dados num arquivo de fixture dentro dela, **sem importar nada de `lib/` que toque banco, ambiente ou clientes**. Reaproveitar só funções puras (`esc`, `brl`, `mascarar`).
2. **Aceitável:** reaproveitar o HTML do painel real passando uma fixture, **desde que** a função de desenho receba os dados por argumento e a rota `/demo` nunca construa `ctx` (nem chame `resolver`, `clientePorSlug`, `contexto` ou `criarStore`).
3. **Não aceitar:** um parâmetro, cabeçalho ou slug que "liga o modo demo" dentro de `api/painel.js`/`api/conversas.js` e depois cai no mesmo caminho do painel real. Um `if` errado ali abre o painel real sem senha.

**Riscos que os critérios F1 a F12 fecham:** leitura de dado real (F1, F2); gravação ou ação com efeito (F3); aparecer no Google (F4); alguém achar que é o sistema do cliente (F5, F6, F7); abuso de custo (F8, F10); confundir com o número da Meta e levar mensagem de gente real para a demo (F7); clickjacking e injeção (F9); não conseguir desligar (F11); prova no ar (F12). A seção 7-F é a lista que o gerente confere no fim.

Pontos específicos do projeto:
- `vercel.json` aplica `X-Robots-Tag: noindex, nofollow` e os demais cabeçalhos a **todas** as rotas, e `public/robots.txt` tem `Disallow: /`: a demo herda isso; o item F4 só pede conferir e acrescentar `noarchive` e a meta na página. Observação: com `Disallow: /` o robô não lê o `noindex`; as duas camadas juntas são aceitáveis se o link não for publicado; quem recebe o link recebe da Bravo.
- O CSP global do `vercel.json` (`frame-ancestors 'none'; base-uri 'none'`) é fraco para uma página com script; a demo deve mandar o seu próprio CSP (F9).
- O slug `demo` precisa estar reservado; senão um cliente real chamado `demo` colidiria com a rota.
- A demo mostra **como o painel parece**, não o que o bot responde com IA; a IA está desligada e fica fora (F8).
- Uso comercial: mostrar a demo a prospectos é decisão do Thiago; **nunca** colocar nela print, nome ou número de cliente real (regra 2 do CLAUDE.md).

### 10.4 Cliente-modelo inativo (`clientes/modelo-lanchonete`) e template genérico

Garantias que **já existem no código** (conferidas):
- `clientePorPhoneId` devolve `null` para `ativo === false` (`lib/clientes.js`); o webhook responde 200 "cliente desconhecido" sem enviar nada nem gravar nada (`api/webhook.js:288-294`); a Meta não reenvia.
- `clientePorSlug` filtra `ativo !== false`: `/painel/<slug>`, `/falhas` e `/conversas` respondem 401 igual a slug inexistente (N-10/N-11; teste existente).
- `npm run novo-cliente` cria sempre com `ativo: false` (OBS-27) e `clientes/_modelo/` fica fora do deploy (`.vercelignore`).
- O prefixo `t:<slug>:` é obrigatório, então um cliente-modelo nunca escreve nem lê chave de outro.

O que **falta** e vira critério (N-37, seção 7-H): `ativo` explícito e validado; variáveis com nomes próprios e **sem** os nomes legados nem o token geral; teste de "inativo nunca responde"; o `/admin` não pode criar chave só por listar; o modelo não aparece na demo nem em lista de cliente; ativação só com o OK do Thiago. Uma opção ainda mais segura, se a equipe concordar: **não** importar o modelo em `clientes/index.js` até ele ser ativado (fora do código executado, é impossível responder); o teste de carga passa a usar o arquivo direto.

### 10.5 O que ficou sem teste e por quê

Nenhuma senha foi tentada; nenhum POST assinado enviado (não tenho `APP_SECRET`). As respostas 200 do admin e dos painéis, o CSRF com sessão e o envio real de mensagens continuam cobertos só pelos testes automáticos e por conferência manual do Thiago. A tela do atendente, a demo e o cliente-modelo ainda não estavam commitados quando esta seção foi escrita.

### 10.6 Leitura parcial do que os outros agentes tinham no disco (não commitado, sem `api/demo.js` ainda)

Li só para orientar o gerente; **não é aprovação** (o código muda até o fim do dia). Reconferir com `git pull` e a lista 7-F/7-G.
- **Bom:** o desenho é o 2 de 10.3. `lib/telas.js` virou a casa do HTML e importa só `fluxo`, `bots` e `tempo` (nada de `store`, `clientes` ou `process.env`); `api/atendente.js` usa `resolver` + `entrar` + `csrfOk` e desenha texto de cliente com `textContent`; a fixture vai em `<script type="application/json">` com `<` trocado por `\u003c` (`jsonNaPagina`), que fecha a injeção por `</script>`; na demo o `meta refresh` some e a faixa "DEMONSTRAÇÃO" vem do servidor.
- **Corrigir antes de publicar a demo (F3, F6, F7, F9):** (a) `htmlPedidos` (`lib/telas.js:52-54`) continua desenhando, com `demo: true`, o link `https://wa.me/<telefone>` e o `<form method="post">` com token CSRF; na demo o link e o formulário têm de sair (ou ficar desabilitados e sem `href`/`action`), e a rota `/demo/*` tem de responder 405 a POST; (b) `cspComScript` (`:16`) permite `connect-src 'self'`, `img-src 'self'` e `form-action 'self'`: para a demo usar `connect-src 'none'; img-src 'none'; form-action 'none'`, já que os dados vão embutidos; (c) a meta da demo diz `noindex,nofollow`: acrescentar `noarchive` (o cabeçalho `X-Robots-Tag` do `vercel.json` já cobre `noindex, nofollow`); (d) `api/demo.js` e os rewrites `/demo` ainda não existem: conferir F2 (nada de `?c=`) quando existirem; (e) o link "Atendente" e as abas na demo têm de apontar só para `/demo/...` (hoje `ROTAS_DEMO` faz isso; testar que não sobra `/painel/` em nenhuma página da demo).
- **Atendente (G):** `api/atendente.js` repete `rota()` com `[^/]+` e `decodeURIComponent` como o painel (BUG-16: qualquer segmento conta como slug, nunca vira cliente padrão: ok); confirmar quando commitado que o POST `acao` exige `csrfOk` e que o `por`/usuário passa por `usuarioPainel`; o rewrite `/painel/:slug/atendente` ainda não está no `vercel.json`.
- **Modelo de cliente (H), commit `1a6a47f`:** `clientes/modelo-lanchonete/config.js` está no índice com `ativo: false`, `status: "teste"` e variáveis só dele (`*__MODELO_LANCHONETE`, nenhum nome legado): **H1 e H2 atendidos**, com um desvio: `token` ainda cai em `WHATSAPP_TOKEN` (`["WA_TOKEN__MODELO_LANCHONETE", "WHATSAPP_TOKEN"]`); inativo não envia nada, mas, ao ativar, esse fallback reaproveitaria o token geral (N-5): tirar o fallback ou exigir o token próprio na ativação. `test/cliente-modelo.test.mjs` cobre: webhook com o `phone_id` do modelo não responde nem com a variável criada (H3, parte do webhook), admin mostra "inativo", conversa ponta a ponta só com **cópia ativa em memória**, e "nenhuma config usa a mesma variável de outra". Falta conferir no teste: que **nenhum `fetch` e nenhum comando de escrita no Redis** acontecem para o inativo, que `/painel/modelo-lanchonete` (e `/falhas`, `/conversas`, `/atendente`) dão 401 igual ao de slug inexistente, e que listar no `/admin` não cria chave. `ativo` omitido continua valendo como ativo (N-37 a): `validarCliente` ainda não exige o campo.
