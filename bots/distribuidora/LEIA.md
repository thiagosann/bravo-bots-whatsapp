# Bot de pedidos pelo WhatsApp (motor multi-cliente)

Bot de pedidos pela API oficial do WhatsApp (Meta), publicado na Vercel (projeto `bot-distribuidora-teste`).
Um deploy atende **vários clientes**: cada um tem uma configuração em `clientes/<slug>/config.js` e é reconhecido pelo
número que recebeu a mensagem (`value.metadata.phone_number_id`). Código-fonte único: esta pasta.
Como adicionar um cliente: `docs/clientes.md`. Cada cliente usa um **bot** (ramo) treinado num Markdown
(`ramos/<id>/instrucoes.md`: tom, triagem, mensagens, dados obrigatórios, repasse, proibido); formato e como treinar um
bot novo: `docs/instrucoes-bot.md`.

## Estrutura
- `api/webhook.js`: endereço que a Meta chama (`/api/webhook`): verificação, assinatura, cliente pelo `phone_number_id`,
  todas as mensagens do lote em ordem, status de envio (`failed`), aviso à equipe com modelo fora da janela de 24 h.
- `api/painel.js`: painel por cliente (`/painel/<slug>`, senha do cliente; `/painel` sozinho = 404 pedindo o endereço
  completo, sem revelar cliente) e fila de falhas (`/painel/<slug>/falhas`). Cabeçalhos de segurança em toda resposta.
- `api/conversas.js`: dashboard de conversas (`/painel/<slug>/conversas`) e seus endpoints JSON (mesma senha e CSRF).
- `api/atendente.js`: tela do atendente (`/painel/<slug>/atendente`) e seus endpoints JSON (mesma senha e CSRF); a ordem
  da fila é a função pura `montarFila` de `lib/fila.js`.
- `api/demo.js`: demonstração pública com dados fictícios (`/demo`, `/demo/pedidos`, `/demo/conversas`); dados em
  `lib/demo.js`. Não importa store, clientes, wa nem ia e não lê variáveis.
- `lib/telas.js`: HTML das telas do painel (pedidos, conversas, atendente) como funções puras que recebem os dados prontos
  (usadas pelo painel real e pela demo), mais `esc`, cabeçalhos de segurança e CSP.
- `ramos/<id>/instrucoes.md`: treinamento de cada bot (hoje `gas-agua`). `ramos/_modelo/` (modelo do `novo-bot`) e
  `ramos/_exemplo-teste/` (ramo fictício dos testes) não são carregados nem publicados.
- `lib/instrucoes.js`: parser do MD (sem dependências; MD inválido = erro com arquivo e linha). `lib/bots.js`: registro dos
  bots (lido na carga) e `mensagem(cfg, chave)` (config do cliente > MD do bot > padrão do motor).
- `lib/fluxo.js`: roteiro da conversa (função pura `passo(sessão, entrada, config)`), guiado pelo bot do cliente: ordem e
  ativação das etapas, dados obrigatórios, validações, gatilhos de repasse. Etapas: as do ramo de pedidos + genéricas
  `pergunta` e `escolha`. `lib/textos.js`: textos padrão do motor.
- `lib/ia.js`: IA opcional, **desligada** (só com `IA_ATIVA=1`, `ANTHROPIC_API_KEY` e `ia.ativa` na config).
- `api/admin.js`: painel admin da Bravo (`/admin`, senha `ADMIN_SENHA`): visão geral, bots, clientes (só agregados),
  checklist de integração por cliente e gerador de config. Lógica sem HTTP em `lib/admin.js`. Seção "Painel admin" abaixo.
- `api/saude.js`: `GET /api/saude` pública, sem dados: `{ok, versao, commit}` para conferir o deploy (`lib/versao.js`).
- `lib/registro.js`: `listarBots()` e `listarClientes()` usadas pelo admin (variáveis só como sim/não).
- `lib/clientes.js`: carrega e valida as configs, acha o cliente, lê as variáveis pelo nome. `lib/horario.js`: aberto/fechado.
- `lib/store.js`: Redis (Upstash) com prefixo `t:<slug>:` em todas as chaves; memória só no teste local (na Vercel, sem
  Redis, tudo para com 503 "banco não configurado"). Também guarda o histórico das conversas e a fila de falhas.
- `lib/wa.js`: envio (texto, botões, lista, modelo) e leitura do webhook. `lib/tempo.js`, `lib/log.js` (log sem dado pessoal).
- `clientes/index.js`: lista de clientes (o primeiro é o padrão). `clientes/_modelo/config.js`: modelo comentado.
- `scripts/novo-cliente.mjs`: `npm run novo-cliente -- <slug> --bot <id> ["Nome"]`. `scripts/novo-bot.mjs`:
  `npm run novo-bot -- <id> --ramo "<ramo>" ["Nome"]`.
- `public/`: única pasta servida como arquivo estático (só `robots.txt`); o código não fica público.

## Variáveis de ambiente (só na Vercel, nunca em arquivo)

Aqui ficam **só os nomes**. Os valores são colados pelo Thiago em Vercel › projeto › Settings › Environment Variables.
Depois de mudar uma variável, é preciso publicar de novo para valer.

Gerais (valem para todos os clientes):

| Variável | Obrigatória | Para que serve / onde achar |
|---|---|---|
| `WHATSAPP_TOKEN` | sim | Token da Cloud API (token permanente de usuário do sistema na produção). Um token serve a todos os números da mesma conta; um cliente pode ter o seu (`WA_TOKEN__<SLUG>`). |
| `VERIFY_TOKEN` | sim | Texto escolhido por nós e cadastrado no campo "Verify token" do webhook. Sem ele o `GET /api/webhook` responde 403. |
| `APP_SECRET` | **sim** | Chave secreta do app da Meta (Configurações › Básico). Confere a assinatura `X-Hub-Signature-256`. **Sem ela o webhook recusa todo POST (503)**; com ela, assinatura ausente ou inválida = 401. |
| `WHATSAPP_API_VERSION` | não | Versão da Graph API (ex.: `v26.0`). Padrão no código: `v25.0` (`docs/integracoes.md` §1.8). |
| `IA_ATIVA` / `ANTHROPIC_API_KEY` | não | IA opcional (`docs/instrucoes-bot.md` §5). Sem as duas (e sem `ia: { ativa: true }` no cliente) nada muda. Custo a aprovar pelo Thiago. `IA_TIMEOUT_MS` opcional (padrão 2500). |
| `ADMIN_SENHA` | para usar o `/admin` | Senha do painel admin da Bravo, **20+ caracteres** (na Vercel, menor que isso = 503 "senha fraca" só para quem acerta). Sem ela o `/admin` responde 401 para tudo. Só a Bravo conhece; nunca a dos clientes. |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | sim em produção | Upstash Redis (também aceita `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`). Sem elas o bot usa memória, que se perde a cada execução: **só serve para teste local**. |

Por cliente (`<SLUG>` = slug em maiúsculas com `_`, ex.: `PIZZARIA_CENTRO`; os nomes ficam em `env` da config):

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `WA_PHONE_ID__<SLUG>` | sim | "Phone number ID" do número do cliente. É assim que o bot sabe de qual cliente é a mensagem. |
| `EQUIPE_WA__<SLUG>` | sim | Celular(es) da equipe que recebe pedidos e "pediu atendente" (só dígitos com 55, vírgula para vários). Mensagens desses números são ignoradas pelo bot. |
| `PAINEL_SENHA__<SLUG>` | sim | Senha do painel do cliente, **20+ caracteres** (em produção, menor que isso o painel recusa com "Senha do painel fraca"). Pode conter ":". Cada cliente com a sua variável: dois clientes com a mesma variável de senha, equipe ou Pix são recusados na carga. |
| `PIX_CHAVE__<SLUG>` | não | Chave Pix mostrada a quem escolher Pix (sem ela: "Pix na entrega"). |
| `WA_TOKEN__<SLUG>` | não | Token próprio do cliente; sem ele vale `WHATSAPP_TOKEN`. |

**Compatibilidade (cliente `distribuidora-teste`, D2)**: este cliente aceita os nomes legados **e** os novos. Os antigos
continuam valendo e não precisam ser renomeados: `WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `PIX_CHAVE`. Se
existir `WA_PHONE_ID__DISTRIBUIDORA_TESTE` (ou `EQUIPE_WA__…`, `PAINEL_SENHA__…`, `PIX_CHAVE__…`, `WA_TOKEN__…`), o nome
novo tem prioridade. O checklist do admin aceita os dois: com o legado, o item fica ✅ e diz "(nome antigo, aceito; o novo
é …)". Tabela completa em `docs/clientes.md` §2. Clientes novos usam só os nomes novos.

**Senhas (N-19)**: `ADMIN_SENHA` e cada senha de painel diferentes entre si. Repetida = painel(is) e/ou admin respondem 503
"senhas repetidas" só para quem acerta a senha; `/admin` alerta (item "Senhas diferentes") com os slugs, nunca o valor.

## O que o bot faz (resumo)
Abaixo, o bot `gas-agua` (distribuidora). Textos, ordem das perguntas, dados obrigatórios, limites e gatilhos de
atendente vêm de `ramos/gas-agua/instrucoes.md`; os comandos, LGPD, horário, limites por contato e resiliência são do núcleo.
- Roteiro: produto (lista, nome digitado ou apelido como "botijão"; "gás" ambíguo mostra as opções; número solto não
  escolhe produto) → quantidade → mais → endereço ou localização → referência → pagamento (troco no dinheiro) → nome →
  resumo → Confirmar / Corrigir (por item) / Cancelar.
- **Validação central** (BUG-01/02): o resumo só aparece, e o pedido só é criado, com produtos, endereço (ou localização),
  pagamento, troco válido (maior que o total atual) e nome. Faltou algo: o bot diz o que falta e pergunta só aquilo.
  "voltar" na primeira pergunta de uma correção volta à lista do Corrigir sem apagar o valor antigo.
- Limites de texto livre (N-8): endereço 200, referência 120, nome 60, troco 20 caracteres. Troco gravado como número
  ("1.000" = mil; igual ao total = não precisa de troco). Totais arredondados em centavos.
- Taxa de entrega aparece como linha "Entrega" no resumo, no aviso à equipe e no painel. O pedido grava nome, preço de cada
  item e a taxa da época: mudar o preço na config não altera pedidos antigos.
- Comandos em qualquer etapa: `menu`, `voltar`, `cancelar` ("cancela", "quero cancelar"), `atendente`, `apagar meus dados`
  (também com pontuação e frases como "excluir minha conta", "esqueça meus dados"), `horário`, `ajuda` e `cadê meu pedido`
  (responde a situação do último pedido); sim/não por texto ("s", "n", "não") nas perguntas de sim/não. "oi", "12345678" e
  similares não viram endereço nem nome.
- Limites por contato (N-3; `limites` na config, padrão 30 mensagens/min, 300/dia e 5 pedidos/dia): acima disso o bot
  ignora a mensagem (log `limite_contato` sem dado pessoal) e avisa 1 vez por janela; o 6º pedido do dia é recusado com
  a sugestão de falar com a equipe.
- Horário de funcionamento por cliente: fora do horário avisa e (padrão) aceita pedido agendado para a abertura. O pedido
  agendado fica no painel **do dia da entrega** e também no do dia em que foi feito (marcado "agendado para dd/mm"; só
  soma no total do dia da entrega). Fechado e sem agendamento: "menu" apaga a sessão antiga.
- LGPD: aviso de privacidade na 1ª mensagem do contato; `apagar meus dados` apaga a sessão e anonimiza os pedidos;
  pedidos guardam dados pessoais por `retencaoDias` (padrão 90) contados da criação. Desistir ([Não]) volta ao pedido em
  andamento.
- **Apagar com pedido em aberto (BUG-06):** pedido com status Novo ou Saiu para entrega **não** é anonimizado na hora: fica
  marcado "apagar após concluir" (o painel mostra "🗑️ cliente pediu para apagar os dados") e é anonimizado no momento em
  que a equipe marca Entregue ou Cancelado no painel. O cliente recebe: "O pedido em andamento #N ainda precisa do seu
  nome, telefone e endereço para a entrega. Esses dados serão apagados logo depois que ele for entregue ou cancelado."
  Todo o resto (sessão, conversa, falhas, pedidos já concluídos) é apagado na hora. O aviso de "Entregue" a esse cliente
  sai sem recriar o histórico de conversa. Se o pedido nunca for concluído, os dados saem pelo prazo normal de retenção.
- Aviso à equipe: texto livre; se a Meta recusar (na hora ou por status `failed`), manda o modelo `aviso_novo_pedido`;
  falha final aparece no painel ("Avisos à equipe que falharam neste dia").
- Equipe sem número (`EQUIPE_WA__<SLUG>` vazia): log `equipe_vazia` (erro, sem dado pessoal), contadores "aviso que falhou"
  e "equipe vazia" no painel com alerta vermelho; ao pedir atendente o cliente ouve um texto neutro ("ficou registrado"),
  não "avisei a equipe".
- Painel: pedidos do dia, navegação entre dias, total do dia, mudar status (Saiu/Entregue avisam o cliente no WhatsApp),
  limite de 10 senhas erradas por IP (bloqueio de 15 min), "Ver conversa" em cada pedido, marca "⚠️ aviso não entregue"
  quando a confirmação ao cliente ou o aviso à equipe falhou (na hora ou depois, pelo status `failed` da Meta).
- Resiliência (N-1 e N-2 de `docs/seguranca.md`):
  - Sem Redis na Vercel (`VERCEL=1` ou `VERCEL_ENV=production`): webhook responde 503 sem processar, painel e conversas
    mostram "Banco não configurado". A memória só vale fora da Vercel (testes).
  - A marca "mensagem já processada" (`m:<id>`) só é gravada no fim, com sucesso. Enquanto processa, fica uma trava de 60 s
    (a mesma mensagem não roda em paralelo). Se der erro, a trava sai e o webhook responde **500** para a Meta reenviar o
    lote; as mensagens do lote que deram certo não repetem e o pedido não duplica (chave de idempotência da sessão).
    Na 3ª falha da mesma mensagem ela vai para a **fila de falhas** e a resposta volta a ser 200 (sem loop de reenvio).
    Política de reenvio da Meta (prazo e intervalo) [A CONFIRMAR em developers.facebook.com, webhooks].
  - Fila de falhas (`t:<slug>:falhas`, 7 dias, até 200): guarda o `value` bruto da mensagem (tem dado pessoal; nunca vai
    para o log). O painel de pedidos mostra "X mensagens com erro" → `/painel/<slug>/falhas`: **Reprocessar** (passa pelo
    robô de novo, com a mesma idempotência: não duplica pedido) ou **Descartar**. "apagar meus dados" limpa as falhas do contato.

## Dashboard de conversas (`/painel/<slug>/conversas`)

Para a equipe acompanhar as conversas e, quando preciso, atender pelo mesmo número do robô. Mesma senha do painel
(o "usuário" digitado na janela de senha vira o nome do atendente nas notas: "Ana assumiu a conversa").

- **Lista** (esquerda; no celular é a primeira tela): nome do perfil, telefone mascarado, última mensagem, hora, etapa do
  robô ou "Atendimento humano", não lidas e o selo vermelho **Pediu atendente**. Filtro "Só quem precisa de atendente".
- **Conversa** (direita; no celular abre por cima, com "← Conversas"): balões do cliente, do robô e do atendente, horário,
  status de entrega (✓ enviada, ✓✓ entregue, ✓✓ lida, ⚠ falhou) e "ver telefone".
- **Assumir conversa**: o robô fica em silêncio com o contato (a sessão assumida dura 24 h desde a última mensagem; o
  cliente pode sair mandando *menu*). **Responder** (só dentro da janela de 24 h desde a última mensagem do cliente; fora
  dela a caixa fica desligada com a explicação) assume sozinho se ninguém assumiu. **Devolver ao robô**: volta ao menu e,
  dentro da janela, o cliente recebe o menu com o texto `devolvido`.
- O aviso "Cliente pediu atendente" no WhatsApp da equipe continua e agora traz o link direto da conversa.
- Atualização: a página consulta a cada 30 s só a versão das conversas (1 comando no Redis) e recarrega a lista quando algo
  mudou; a conversa aberta só recarrega se ela mesma mudou (ou a cada 2 min, para os ✓✓). Aba escondida: não consulta.
  10 min sem mexer na tela: pausa ("Atualização pausada") até o próximo toque.
- O que é guardado: texto das mensagens (mídia não é baixada: só "[áudio]", "[imagem]" etc.), por `retencaoConversasDias`
  (padrão 30, **proposta a aprovar**) contados da última atividade, até 300 mensagens por contato. "apagar meus dados"
  apaga histórico, índice, não lidas e status. `conversas: false` na config desliga tudo.
- Custo no Redis: estimativa em `docs/clientes.md` ("Dashboard de conversas").

## Tela do atendente (`/painel/<slug>/atendente`)

Tela única para a pessoa da equipe no celular, mesma senha, CSRF e limite de tentativas do painel. Uma fila em ordem de
urgência (`lib/fila.js`): (1) conversas que pediram atendente e ninguém assumiu, (2) conversas assumidas, (3) pedidos
"novo", (4) pedidos "saiu"; dentro de cada grupo, quem espera há mais tempo primeiro. Cartão com o essencial (nº, itens
resumidos, total, pagamento, endereço curto, nome, há quanto tempo) e botões grandes: **Assumir** e **Responder** (usam a
tela e o endpoint de conversas que já existem), **Saiu para entrega**, **Entregue**, **Cancelar** (mesma regra e mesmo
aviso ao cliente do painel de pedidos: `mudarStatus` em `api/painel.js`). Sem telefone completo na fila; tudo desenhado
com `textContent` (nunca `innerHTML`); CSP com nonce. Pedido agendado para outro dia fica fora (só a contagem).
Endpoints (mesma senha): `GET .../atendente/estado` → `{v}` (1 `MGET`: `cvi:v` das conversas + `pdv`, versão dos pedidos,
marcada na mesma ida do `SET` ao gravar pedido ou mudar status); `GET .../atendente/fila` → `{v, fila, outrosDias}` (7
comandos); `POST .../atendente/acao` (`csrf`, `n`, `status` = saiu | entregue | cancelado). Polling igual ao das conversas:
30 s só a versão, fila só quando mudou, nada com a aba escondida, pausa depois de 10 min sem uso. Custo: `docs/clientes.md` §5.1.

## Demonstração (`/demo`)

`/demo` (= `/demo/atendente`), `/demo/pedidos` e `/demo/conversas` desenham as mesmas telas (`lib/telas.js`) com os dados
**fictícios** de `lib/demo.js` e a faixa fixa "DEMONSTRAÇÃO — dados fictícios", sem senha. Não importa `lib/store.js`,
`lib/clientes.js`, `lib/wa.js` nem `lib/ia.js`, não lê `process.env`, não chama rede e não grava log. Só GET e HEAD
(POST/PUT/PATCH/DELETE = 405); nenhum `<form>`; os botões só mostram "Na demonstração nada é salvo" no navegador.
`/demo/<qualquer outra coisa>` = 404 igual. Cabeçalhos: os do painel + `X-Robots-Tag: noindex, nofollow, noarchive` e
CSP com `connect-src 'none'`, `form-action 'none'`, `img-src 'none'` e script só com nonce. Os dados vão embutidos em
`<script type="application/json">` (`jsonNaPagina` troca `<` por `\u003c`) e as horas como "minutos atrás". Critérios e
porquês: `docs/seguranca.md` 7-F; testes: `test/demo.test.mjs` (varre as páginas atrás de dado real) e
`test/atendente.test.mjs`. Desligar: remover as linhas `/demo` do `vercel.json`. Pendente: reservar o slug `demo` em
`validarCliente` (lib/clientes.js, outra frente).

## Painel admin (`/admin`)

Tela da Bravo para acompanhar todos os clientes e integrar um novo sem abrir o código. Funciona no celular, sem
bibliotecas. Senha: variável `ADMIN_SENHA` (o "usuário" da janela de senha é ignorado).

| Endereço | O que mostra |
|---|---|
| `/admin` | contadores (bots carregados/com erro; clientes em teste, produção e inativos), o que falta na configuração geral (`WHATSAPP_TOKEN`, `APP_SECRET`, `VERIFY_TOKEN`, Redis, `ADMIN_SENHA` 20+) e alertas por cliente: variável faltando, senha do painel fraca, equipe vazia, avisos que falharam hoje, mensagens com erro na fila, config inválida |
| `/admin/bots` | cada bot: nome, id, ramo, versão, status, tipo de atendimento, etapas e clientes que o usam, em três grupos: **em uso**, **disponíveis, sem cliente** (modelos de `ramos/` que nenhum cliente usa, com o status do MD: teste/produção) e **com erro de carga** (erro escapado e cortado em 300 caracteres). Pastas começadas por `_` ficam fora |
| `/admin/bots/<id>` | página do bot: nome, ramo, versão, status, atendimento, clientes (links) e as **instruções do MD como o motor leu**, em seções: Tom, Triagem (etapas na ordem, com o texto de cada uma, "texto padrão" quando o MD não escreve e os atributos de pergunta/escolha), Dados obrigatórios, Validações (valor e padrão do motor), Repasse, Proibido, Mensagens (tabela chave → texto) e Instruções para IA. Tudo escapado (nada do MD vira HTML; sem `innerHTML`). MD inválido: o erro do parser e o arquivo como texto puro |
| `/admin/clientes` | busca (nome ou slug, sem acento), filtro por bot e por situação e ordenação (nome, pedidos hoje, último webhook), tudo no servidor pela query string (`?busca=&bot=&situacao=&ordem=`). Cada cliente: nome, slug, bot, situação, número configurado (sim/não, nunca o valor), pedidos de hoje e dos últimos 7 dias (quantidade e total, sem cancelados, pelo dia da entrega), conversas ativas (24 h), "precisa de atendente", hora da última mensagem recebida, IA hoje (chamadas / teto do dia, falhas, bloqueadas pelo teto, "pausada" pelo disjuntor; N-20); atalhos para o checklist, `/painel/<slug>` e `/painel/<slug>/conversas` |
| `/admin/clientes/<slug>` | **histórico de 14 dias** em barras (HTML/CSS, sem biblioteca): pedidos por dia, total em R$ por dia (dia da entrega; cancelado pelo painel sai), conversas novas por dia (mensagem sem atendimento aberto; a sessão vence em 2 h) e avisos que falharam por dia, com a tabela dos números; **linha do tempo de operação** (versão do motor e commit, desde quando a instância roda, último webhook com mensagem, último pedido só com número e hora, último dia com aviso que falhou). Nada de nome, telefone ou endereço. Depois, o checklist de integração ✅/❌ (config, bot e status compatível, variáveis do cliente e gerais, senha 20+, webhook já recebeu mensagem deste número e quando, modelo de aviso, horário, aviso de privacidade N-7, ativo, status) com a instrução de cada pendência (onde fazer e o NOME exato da variável) e o link do webhook para copiar |
| `/admin/novo-cliente` | formulário (nome, slug sugerido, bot válido, dias e horário, taxa, pagamentos, área) que **gera** o `clientes/<slug>/config.js` (copiar ou baixar), as 2 linhas do `clientes/index.js`, os nomes das variáveis a criar e o comando equivalente `npm run novo-cliente`. Não grava nada no servidor |

**Por que Basic auth (e não cookie de sessão).** É o mesmo esquema dos painéis dos clientes, já testado (comparação em
tempo constante, limite de tentativas, CSRF): não há token de sessão para guardar, assinar, expirar ou roubar, nem tela de
login própria para manter, e não depende do banco (o admin abre mesmo sem Redis, para mostrar o que falta configurar). A
senha vai em cada pedido, sempre por HTTPS (a Vercel só serve HTTPS). O realm é outro (`Admin Bravo`), então o navegador
guarda a senha do admin separada da dos painéis. Limites aceitos: não há "sair" (fechar o navegador ou a aba anônima
encerra) e não há expiração por tempo; se isso incomodar, trocar por cookie assinado (HMAC derivado da `ADMIN_SENHA`,
HttpOnly, Secure, SameSite=Strict, 8 h) é uma mudança só em `entrar()` de `api/admin.js`.

Regras de acesso: sem `ADMIN_SENHA` = 401 para tudo, igual a senha errada (nenhuma dica de que falta configurar); 10 senhas
erradas em 15 min por IP = 429 (chave global `adm:rl:<hash do IP>` no Redis, sem dado de cliente; sem banco, o limite fica
na memória da instância); na Vercel, `ADMIN_SENHA` com menos de 20 caracteres = 503 "senha fraca" só para quem acerta.
Todo POST exige token CSRF (HMAC da `ADMIN_SENHA`) e mesma origem. Cabeçalhos de segurança e CSP com nonce em toda resposta
(`script-src` e `style-src` só com o nonce; o único script, a sugestão de slug, só mexe em `value`).

**Isolamento (decisão).** O admin vê só agregados por cliente (contagens, totais em R$, horas) lidos pelas funções do store
do próprio cliente (`resumoAdmin()`, `ultimoWebhook()`, prefixo `t:<slug>:`); nenhuma chave é montada fora do store. Nome,
telefone, endereço de pedido e texto de conversa nunca aparecem no admin (testado). Os atalhos para `/painel/<slug>` e
`/conversas` pedem a senha do próprio cliente: a senha do admin não abre dados detalhados. Sem banco configurado, o admin
mostra o que vem do repositório e das variáveis (bots, clientes, sim/não) e "banco não configurado" nos números.

**Cache do resumo (N-27 c).** Os números de `/admin` e `/admin/clientes` (o `resumoAdmin()` de cada cliente) ficam 60 s em
memória por instância: abrir de novo nesse prazo não manda nenhum comando ao Redis. A tela diz "Números atualizados há X s"
e tem o botão **Atualizar agora** (POST com CSRF e mesma origem; limpa o cache e volta para a mesma tela com o filtro; só
volta para endereços `/admin` e `/admin/clientes`). Resultado com erro de banco não fica guardado; cliente novo na lista
renova na hora. Limite: cada instância da Vercel tem o seu cache (duas abas podem cair em instâncias diferentes).

**Histórico (contadores diários, sem dado pessoal).** Chaves do próprio cliente, com prazo de 30 dias criado junto
(`SET chave 0 EX 2592000 NX` + soma no mesmo pipeline): `t:<slug>:h:<dia>:pedidos`, `t:<slug>:h:<dia>:centavos` (total em
centavos) e `t:<slug>:h:<dia>:conversas`; mais `t:<slug>:ult_pedido` = `{n, em}` (90 dias). Os avisos que falharam vêm do
contador que já existia (`t:<slug>:f:<dia>:aviso_falhou`, 90 dias). Custo em comandos do Redis (o Upstash cobra por
comando; pipeline economiza tempo, não comandos): **pedido novo +5** (2 do contador de pedidos, 2 do total, 1 do último
pedido); **conversa nova +2** (só na mensagem sem sessão aberta; as outras mensagens não custam nada a mais); **pedido
cancelado pelo painel +1 a 3** (EXISTS, e DECR + DECRBY se o dia ainda tem contador); **abrir `/admin/clientes/<slug>`: 1
comando** (um MGET de 58 chaves, que também substitui o GET do carimbo do webhook que o checklist fazia). Ex.: 50 pedidos
e 80 conversas novas por dia = 250 + 160 = 410 comandos/dia por cliente (~12,3 mil/mês). Contadores existem desde a 0.8.0:
dias anteriores aparecem zerados. Falha ao somar nunca atrapalha o atendimento nem desfaz o pedido (só log
`historico_falhou`). Pedido apagado pelo titular (LGPD) continua contado (é só número).

**Carimbo do webhook.** Cada mensagem recebida grava `t:<slug>:ult_webhook` (só a hora; no máximo 1 gravação por minuto
por instância; falha só vira log). É o "webhook já recebeu mensagem deste número" do checklist e a "última mensagem" da
lista de clientes.

## Como rodar os testes

Precisa de Node 22 ou mais novo (`engines` no `package.json`; a Vercel usa a versão mais nova disponível que atenda,
hoje com aviso de que sobe sozinha a cada versão maior). Não há dependências para instalar.

```
cd bots/distribuidora
npm test
```

Os testes (`test/*.test.mjs`, `node:test`) simulam conversas completas sem chamar a Meta nem o Redis:
variáveis fictícias, Redis em memória, `fetch` para a Meta interceptado e relógio fixo. Incluem o teste de isolamento
entre dois clientes. `test/redis-real.test.mjs` roda o store e o webhook contra um `redis-server` local de verdade (por uma
ponte HTTP no formato da REST do Upstash, só local); sem `redis-server` instalado ele é pulado. Bots em Markdown: `test/instrucoes.test.mjs` (parser, bots do repositório, distribuidora vinda do MD, sobrescrita
pela config, novo-bot), `test/ramo-generico.test.mjs` (2º ramo só com etapas genéricas, ponta a ponta), `test/ia.test.mjs`
(IA desligada e ligada com `fetch` simulado; nenhuma chamada real), `test/registro.test.mjs` (listas do admin sem valores) e
`test/admin.test.mjs` (login, limite, CSRF, nenhum valor de variável nas telas, checklist, isolamento, escape, gerador
aceito pelo loader, carimbo do webhook e `/api/saude`), `test/admin-crm.test.mjs` (0.8.0: página do bot com o MD escapado e
injeção de HTML no MD, MD inválido, bots sem cliente, contadores diários com prazo, histórico e linha do tempo sem dado
pessoal, filtro/ordenação, cache de 60 s e "Atualizar agora" com CSRF). Rodada final de 2026-12-06: `test/parser-limites.test.mjs` (N-17
limites e tempo, N-26, BUG-22, BUG-25, BUG-29, `atendimento`), `test/rodada-final.test.mjs` (BUG-23/24 no painel e ao cliente,
BUG-27, BUG-28, N-25/BUG-26, N-24, N-27, D2) e `test/senhas-ia.test.mjs` (N-19, N-20, N-22). Regra da frente: toda mudança de fluxo vem com teste e o `npm test` tem de passar antes de publicar.

## Publicar

Só o que está no repositório vai para a Vercel (sem editar arquivos direto na Vercel). Comando: `cd bots/distribuidora &&
npm run deploy:teste` (lista os arquivos, confere a lista de bloqueio, roda `npm test` e só então publica no projeto de
teste). **Lista de bloqueio fixa (N-24)**, além do `.vercelignore`: `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`,
`.git/`, `.vercel/`, `node_modules/`, `*.log`, `.npmrc`, chave SSH e qualquer arquivo com `secret`, `token`, `senha`,
`password` ou `credential` no nome: se algum desses fosse enviado, o script lista, recusa e para (nada é testado nem
publicado). Vão só os arquivos de runtime:
`api/`, `lib/`, `clientes/index.js`, `clientes/<slug>/config.js`, `ramos/<id>/instrucoes.md`, `public/`, `package.json`,
`vercel.json` (`test/`, `scripts/`, `clientes/_modelo/`, `ramos/_*/` e este arquivo ficam de fora, ver `.vercelignore`).
Os MD dos bots entram nas funções por `functions › includeFiles` do `vercel.json` e não são servidos como arquivo. Depois de publicar, conferir:
`GET /api/webhook` sem token = 403; `POST /api/webhook` sem `APP_SECRET` (ou sem Redis) = 503 (ou 401 com assinatura errada);
`/painel` = 404 ("use o endereço completo"); `/painel/<slug>`, `/painel/<slug>/falhas`, `/painel/<slug>/conversas` e
`/painel/<slug>/conversas/lista|estado|ver`, `/painel/<slug>/atendente` e `/painel/<slug>/atendente/estado|fila` sem senha ou com senha errada = 401 (com a senha certa e sem Redis: 503
"banco não configurado"; com senha de menos de 20 caracteres: 503 "senha do painel fraca"); `/painel/nao-existe` e
`/painel/<slug inativo>` = o mesmo 401; cabeçalhos `X-Frame-Options: DENY`, `Content-Security-Policy` com
`frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` presentes;
`/admin`, `/admin/bots`, `/admin/bots/<id>`, `/admin/clientes`, `/admin/clientes/<slug>` e `/admin/novo-cliente` sem senha = 401 (sem
`ADMIN_SENHA` configurada, o mesmo 401, sem dica); `/api/saude` = 200 com `{ok, versao, commit}` e nenhum nome de cliente;
`/demo` = 200 com a faixa "DEMONSTRAÇÃO" e `X-Robots-Tag: noindex, nofollow, noarchive`, `/demo/nao-existe` = 404 e
`POST /demo` = 405; `/lib/fluxo.js`, `/clientes/index.js`, `/ramos/gas-agua/instrucoes.md` e `/ramos/` = 404. Se a pasta `ramos/` não for empacotada, a
função nem carrega (o `GET /api/webhook` daria 500 em vez de 403): o 403 confirma que os bots foram lidos.
