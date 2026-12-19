# Como adicionar um cliente ao bot

> Motor multi-cliente em `bots/distribuidora/` (um deploy na Vercel, projeto `bot-distribuidora-teste`, atende vários números).
> Cada cliente = uma pasta `clientes/<slug>/config.js` + algumas variáveis na Vercel. Nenhum código novo.
> Cada cliente usa um **bot** (ramo) treinado em Markdown: `ramos/<id>/instrucoes.md` (tom, triagem, mensagens, repasse).
> O cliente guarda os dados do negócio; o bot guarda o jeito de atender. Formato do bot: `instrucoes-bot.md`.
> Regras do CLAUDE.md valem aqui: credencial só na Vercel (quem cola é o Thiago), nada para cliente real sem o OK do Thiago,
> nada pago sem aprovação, fato da Meta só com fonte oficial (o que não tem fonte está marcado [A CONFIRMAR]).

## 0. Antes de começar
- OK do Thiago para o cliente (regra 2) e, para cliente real, o termo de tratamento de dados (LGPD) com ele (`seguranca.md` §4).
- Escolher o **slug**: curto, minúsculas, números e "-" (ex.: `pizzaria-centro`). Vira o endereço do painel
  (`/painel/pizzaria-centro`) e o prefixo das chaves no banco (`t:pizzaria-centro:`). Não muda depois.
- Separação de dados: no mesmo deploy os clientes ficam no mesmo Redis, separados por prefixo (testado por
  `test/clientes.test.mjs`). Para cliente que exigir isolamento total (e para o escritório Caio Medeiros), usar
  deploy próprio (`arquitetura.md` §4.5 e §4.6).

## 0.1 Fluxo de integração pelo painel admin (`/admin`, senha `ADMIN_SENHA`)
O admin não grava nada: o repositório continua sendo a fonte única (regra 7). Ele gera o arquivo e mostra o que falta.
1. **`/admin/novo-cliente`**: preencher nome, slug (sugerido pelo nome), bot (só os válidos aparecem), dias e horário, taxa,
   pagamentos e área. "Gerar config" mostra o `clientes/<slug>/config.js`, as 2 linhas para o `clientes/index.js`, os
   **nomes** das variáveis a criar e o comando equivalente (`npm run novo-cliente -- <slug> --bot <id> "Nome"`, que cria o
   arquivo e registra no índice de uma vez). "Baixar config.js" baixa o arquivo. O cliente nasce `ativo: false`, `status: "teste"`.
2. **Repositório**: um dos dois caminhos, **não os dois** (D3):
   - **baixar** o `config.js`, colocá-lo em `bots/distribuidora/clientes/<slug>/config.js` e acrescentar as 2 linhas mostradas
     em `bots/distribuidora/clientes/index.js`; **ou**
   - **rodar o comando** dentro de `bots/distribuidora` (é lá que fica o `package.json`; na raiz do repositório o `npm run`
     não existe): `cd bots/distribuidora && npm run novo-cliente -- <slug> --bot <id> "Nome"`. Ele cria o arquivo e registra
     no índice; se o arquivo já tiver sido colocado à mão, ele recusa com "clientes/<slug> já existe" e não muda nada.
   Depois: trocar os produtos de exemplo (se o bot tiver produtos) e preencher `privacidade`; `npm test` verde; commit; publicar.
3. **Vercel** (só o Thiago cola os valores): criar as variáveis com os nomes que o admin mostrou; publicar de novo.
4. **`/admin/clientes/<slug>`** (checklist): cada ❌ diz o que fazer e onde (Vercel › Settings › Environment Variables com o
   nome exato; Meta › WhatsApp › Configuration com o link do webhook para copiar; modelo de aviso; horário; privacidade).
   O item "Webhook já recebeu mensagem deste número" vira ✅ com a hora quando chega o primeiro "oi" do celular de teste.
5. **Ativar**: com tudo ✅ e o OK do Thiago, `ativo: true` no config, commit e publicar. Depois, acompanhar em `/admin`
   (alertas) e `/admin/clientes` (pedidos do dia e da semana, conversas, "precisa de atendente").
O admin mostra só números por cliente; pedidos e conversas ficam no `/painel/<slug>`, com a senha do cliente.
As seções abaixo detalham cada passo.

**Uso do admin no dia a dia (0.8.0):**
- **Escolher o bot**: `/admin/bots` separa os bots em uso, os **disponíveis, sem cliente** (modelos prontos em `ramos/`, com
  o status do MD) e os com erro. `/admin/bots/<id>` mostra o treinamento do bot em seções legíveis (tom, triagem na ordem,
  dados obrigatórios, validações, repasse, proibido e a tabela de mensagens), para conferir com o cliente antes de cadastrar.
  Para mudar algo, edita-se o MD no repositório (o admin só mostra).
- **Achar um cliente**: `/admin/clientes` tem busca por nome ou slug, filtro por bot e por situação (teste, produção,
  inativo) e ordenação por nome, pedidos de hoje ou último webhook. O endereço guarda o filtro (dá para salvar nos favoritos).
- **Acompanhar um cliente**: `/admin/clientes/<slug>` mostra os últimos 14 dias em barras (pedidos, total em R$, conversas
  novas e avisos que falharam) e a linha do tempo (versão em uso, último webhook, último pedido só com número e hora).
  Só números: nome, telefone e endereço continuam só no painel do cliente.
- **Números "velhos"**: o resumo fica guardado até 60 s (economia de comandos no Redis); a tela diz há quantos segundos e o
  botão **Atualizar agora** busca de novo.

## 0.2 Ficha do cliente (o que pedir ao dono do negócio)

Preencher antes de criar a config. Modelo para copiar: `inbox/modelo-cliente.md` (uma ficha por cliente, em
`inbox/`). **Nada de segredo na ficha:** telefones da equipe, chave Pix e senhas vão direto para o Thiago, que cola na
Vercel; a ficha só diz *quantos* celulares e *se* tem Pix. Exemplo completo e fictício já no repositório:
`bots/distribuidora/clientes/modelo-lanchonete/config.js` (inativo).

**Para todos os ramos**

| Pedir | Vira na config | Observação |
|---|---|---|
| Nome do negócio como o cliente final conhece | `nome` (até 60) | entra na saudação "Olá! Aqui é a ..." |
| Nome de exibição do número no WhatsApp | (na Meta, não na config) | aprovado pela Meta [A CONFIRMAR regras de nome de exibição em developers.facebook.com] |
| Cidade/fuso | `fuso` | `America/Fortaleza` se for no Ceará |
| Horário por dia da semana (com intervalo de almoço, se houver) e feriados em que fecha | `horario.semana` | feriado ainda não tem campo: fechar o dia no config na véspera |
| Aceita pedido/solicitação fora do horário para quando abrir? | `horario.aceitarAgendado` | lanche costuma ser "não" |
| Quantos celulares da equipe recebem os avisos (e quem atende pelo painel de conversas) | `EQUIPE_WA__<SLUG>` (Vercel) | números só com o Thiago |
| Contato do responsável pelos dados e link da política de privacidade (se tiver) | `privacidade` | sem isso o checklist fica ❌ (N-7) |
| Prazo de guarda dos dados combinado no termo (LGPD) | `retencaoDias`, `retencaoConversasDias` | padrão 90 e 30 dias |
| Número que vai ser usado no bot (novo ou que pode sair do app do WhatsApp) | `WA_PHONE_ID__<SLUG>` | ver §3: o número sai do app comum [A CONFIRMAR coexistência] |

**Por tipo de atendimento** (o bot define o tipo; `docs/ramos-modelos.md` compara os modelos)

| Tipo (bots) | Pedir também | Vira na config |
|---|---|---|
| `entrega` (`gas-agua`, `lanchonete`) | Produtos/cardápio com preço e apelidos que os clientes usam (até 9 aparecem na lista); bairros atendidos; taxa de entrega; tempo de entrega; formas de pagamento (até 3; troco?; tem Pix?) | `produtos`, `entrega.area`, `entrega.taxa`, `entrega.previsao`, `pagamentos`, `PIX_CHAVE__<SLUG>` |
| `retirada` (bot sem endereço) | Produtos com preço; tempo para ficar pronto; formas de pagamento | `produtos`, `entrega.previsao` (taxa 0), `pagamentos` |
| `agendamento` (`salao-barbearia`) | Serviços com preço de tabela (até 9); como a equipe confirma o horário e em quanto tempo; nomes dos profissionais (só se o cliente quiser que o bot cite) | `produtos` (serviços), `entrega: { taxa: 0, previsao: "" }` |
| `solicitacao` (`loja`) | Categorias de produto (ficam no MD do bot: cópia do bot se forem outras); quem responde os orçamentos e em quanto tempo | nada além do comum (sem produtos, preço ou pagamento) |

**Da ficha à produção (estimativa de tempo de trabalho da equipe, sem custo novo)**

| Passo | Quem | Tempo | Pronto quando |
|---|---|---|---|
| 1. Ficha preenchida com o dono | Bravo + dono | 30 a 60 min (conversa) | todos os campos da ficha do ramo respondidos |
| 2. Config: `npm run novo-cliente -- <slug> --bot <id> "Nome"`, trocar os exemplos pelos dados da ficha | dev | 30 a 90 min (cardápio grande: mais) | `npm test` verde; commit; publicado com `ativo: false` |
| 3. Variáveis na Vercel (`WA_PHONE_ID__`, `EQUIPE_WA__`, `PAINEL_SENHA__`, opcionais `PIX_CHAVE__`, `WA_TOKEN__`) | Thiago | 15 min | checklist `/admin/clientes/<slug>` sem ❌ de variável |
| 4. Número na Meta (§3): registrar, copiar o Phone number ID, modelo de aviso | Thiago | 30 min a alguns dias (verificação da empresa e aprovação do modelo dependem da Meta) [A CONFIRMAR prazos] | item "Webhook já recebeu mensagem" ✅ |
| 5. Teste (§4) com os celulares cadastrados, `ativo: true` só com o OK do Thiago | QA + dono | 1 a 2 h | roteiro de teste do ramo passou; dono conferiu textos e preços |
| 6. Produção: `status: "producao"` no cliente **e** no bot | Thiago (OK), dev | 15 min + acompanhamento da 1ª semana | OK do Thiago, termo LGPD assinado, plano da Vercel/Upstash adequado (custo em `custos.md` [A CONFIRMAR]) |

Total de trabalho da equipe: **cerca de 3 a 6 h** por cliente de um ramo que já tem bot (bate com `ramos-modelos.md`),
mais o tempo de espera da Meta. Ramo sem bot: somar o treinamento do bot (`instrucoes-bot.md` §4).

## 1. Escolher (ou treinar) o bot
Bots disponíveis: as pastas de `bots/distribuidora/ramos/` (hoje: `gas-agua`, `lanchonete`, `salao-barbearia` e `loja`,
todos em `teste`). Ramo novo: `npm run novo-bot -- <id> --ramo "<ramo>"` e seguir `instrucoes-bot.md` §4.

## 1.1 Criar a configuração
```
cd bots/distribuidora
npm run novo-cliente -- pizzaria-centro --bot gas-agua "Pizzaria Centro"
```
Cria `clientes/pizzaria-centro/config.js` (cópia comentada de `clientes/_modelo/config.js`, já com `bot`, `ativo: false`
e `status: "teste"`) e registra o cliente em `clientes/index.js`. `--bot` é obrigatório; bot inexistente ou com MD
inválido = recusa. A config segue o bot (BUG-28): bot sem a etapa `produto` não ganha `produtos`; sem `pagamento`, não ganha
`pagamentos` nem `env.pix`; sem `produto` nem `endereco`, não ganha `entrega` (igual ao gerador do `/admin/novo-cliente`).
E segue o **tipo de atendimento** do bot (marcas `// [atendimento ...]` no `_modelo`): `entrega` traz taxa, área e
"Cartão na entrega"; `retirada` traz taxa 0 e previsão "pronto em"; `agendamento` traz serviços de exemplo e
`entrega: { taxa: 0, previsao: "" }`; `solicitacao` não traz produtos, pagamentos nem entrega. Edite a cópia:

| Campo | O que preencher |
|---|---|
| `ativo` | **obrigatório** desde a 0.9.0 (N-37): `true` ou `false`; sem a linha o cliente é recusado (não atende nem abre painel). Nasce `false` (OBS-27): o bot não atende e o painel não abre. Mude para `true` só depois de trocar os produtos de exemplo, conferir tudo e ter o OK do Thiago. Cliente inativo que repita variável ou número de um ativo sai sozinho (o ativo continua). Slugs reservados: `demo`, `admin`, `api` |
| `status` | `"teste"` (padrão) ou `"producao"`. Produção só com o OK do Thiago, e o bot também tem de estar `producao` (senão a config é recusada) |
| `bot` | id do bot (pasta em `ramos/`). Bot inexistente ou inválido = cliente recusado na carga |
| `nome` | nome mostrado ao cliente final e no painel (até 60 caracteres: entra na saudação) |
| `fuso` | fuso do negócio (`America/Fortaleza`, `America/Sao_Paulo`...) |
| `produtos` | id, nome, preço (só os 9 primeiros aparecem na lista do WhatsApp); `apelidos` opcionais. Só exigido se o bot tem a etapa `produto` |
| `pagamentos` | 1 a 3 formas (`troco: true` pergunta o troco; id `pix` mostra a chave). Só exigido se o bot tem a etapa `pagamento` |
| `entrega` | `taxa` (R$), `previsao` (texto, até 60), `area` (opcional, até 120, mostrado na pergunta do endereço). Só exigido com `produto` |
| `horario` | faixas por dia e `aceitarAgendado` (padrão: aceita e avisa "será entregue a partir das HH:MM"); sem o bloco = 24 h |
| `modeloAviso` | nome e idioma do modelo aprovado na Meta (padrão `aviso_novo_pedido`, `pt_BR`); `null` desliga |
| `retencaoDias` | prazo dos dados pessoais nos pedidos (combinar no contrato; padrão 90) |
| `conversas` | `true` (padrão) liga o dashboard de conversas e o registro das mensagens; `false` desliga |
| `retencaoConversasDias` | prazo do histórico das conversas, contado da última atividade (padrão 30; proposta a aprovar; 1 a 365) |
| `privacidade` | contato do responsável (até 200) e link da política (até 300); aparecem no aviso de privacidade |
| `limites` | opcional (N-3): `{ msgsPorMinuto: 30, msgsPorDia: 300, pedidosPorDia: 5 }` por contato (esses são os padrões). `avisosEquipeDia` (N-35, 0.9.0): teto de avisos à equipe por dia **por cliente**, padrão 200; acima dele nada é enviado à equipe (o pedido fica no painel marcado "aviso não entregue" e o `/admin` mostra o alerta "teto de avisos à equipe"). **O valor final é decisão do Thiago** (custo de modelo fora da janela de 24 h × risco de perder aviso) |
| `textos` | só os textos que este cliente quer diferentes dos do bot (mesmas chaves do MD; lista em `instrucoes-bot.md` §3.4 e `lib/textos.js`). Valem as mesmas regras do MD: chave desconhecida, marcador que a chave não aceita, texto acima do limite do WhatsApp ou texto de LGPD sem os marcadores obrigatórios = cliente recusado (`instrucoes-bot.md` §3.2 e §3.4) |
| `ia` | `{ ativa: false }` (padrão). `true` só com `IA_ATIVA`/`ANTHROPIC_API_KEY` na Vercel e valor aprovado pelo Thiago (`instrucoes-bot.md` §5). Tetos opcionais (N-20): `maxPorDia` (100), `maxPorContatoDia` (5), `disjuntorFalhas` (5), `pausaMin` (10) |
| `env` | **nomes** das variáveis da Vercel (já vêm preenchidos pelo script) |

Rode `npm test`: o teste `config dos clientes do repositório é válida` acusa campo errado (e "bots do repositório" acusa MD do bot inválido).

## 2. Variáveis na Vercel (só os nomes; quem cola os valores é o Thiago)
Vercel › projeto `bot-distribuidora-teste` › Settings › Environment Variables. Para o slug `pizzaria-centro` o sufixo é `PIZZARIA_CENTRO`:

| Variável | Obrigatória | Valor |
|---|---|---|
| `WA_PHONE_ID__PIZZARIA_CENTRO` | sim | "Phone number ID" do número do cliente (app da Meta › WhatsApp › Configuração da API) |
| `EQUIPE_WA__PIZZARIA_CENTRO` | sim | celular(es) da equipe que recebe pedidos, só dígitos com 55 (vírgula para vários) |
| `PAINEL_SENHA__PIZZARIA_CENTRO` | sim | senha do painel, 20+ caracteres aleatórios |
| `PIX_CHAVE__PIZZARIA_CENTRO` | não | chave Pix (sem ela, a confirmação diz "Pix na entrega") |
| `WA_TOKEN__PIZZARIA_CENTRO` | não | token próprio; sem ele vale o `WHATSAPP_TOKEN` geral (mesma conta Meta) |

As variáveis gerais já existentes (`WHATSAPP_TOKEN`, `VERIFY_TOKEN`, `APP_SECRET`, Redis) servem a todos os clientes.
Depois de criar ou mudar variável, é preciso publicar de novo.

**Senhas diferentes (N-19).** `ADMIN_SENHA` e cada `PAINEL_SENHA__<SLUG>` têm de ser diferentes entre si (gerenciador de
senhas, 32+ caracteres). Se duas forem iguais, os painéis afetados (e o admin, se for a dele) respondem 503 "senhas
repetidas" para quem acerta a senha, e o `/admin` mostra o alerta com os slugs (nunca o valor).

**Cliente `distribuidora-teste`: nomes legados E novos (D2).** Só para este cliente, cada variável aceita dois nomes; vale o
primeiro que existir:

| Para | Nome novo (padrão de todo cliente) | Nome legado (aceito) |
|---|---|---|
| número | `WA_PHONE_ID__DISTRIBUIDORA_TESTE` | `WHATSAPP_PHONE_ID` |
| equipe | `EQUIPE_WA__DISTRIBUIDORA_TESTE` | `DISTRIBUIDORA_WA` |
| senha do painel | `PAINEL_SENHA__DISTRIBUIDORA_TESTE` | `PAINEL_SENHA` |
| Pix | `PIX_CHAVE__DISTRIBUIDORA_TESTE` | `PIX_CHAVE` |
| token próprio | `WA_TOKEN__DISTRIBUIDORA_TESTE` | (`WHATSAPP_TOKEN`, o geral) |

Quem já criou os nomes legados não precisa renomear: o checklist do admin (`/admin/clientes/distribuidora-teste`) mostra
✅ com "(nome antigo, aceito; o novo é ...)". Se os dois existirem, vale o novo. Para clientes novos, só os nomes novos.

## 3. Número na Meta
1. No mesmo app da Meta (o webhook já aponta para `https://bot-distribuidora-teste.vercel.app/api/webhook`), adicionar o
   número do cliente e registrá-lo (código por SMS ou ligação; número em uso no WhatsApp precisa ser apagado antes;
   `integracoes.md` §1.5). Copiar o "Phone number ID" para `WA_PHONE_ID__<SLUG>`.
2. Se o número estiver em outra conta do WhatsApp Business (WABA), essa conta precisa estar inscrita no app para mandar os
   webhooks **[A CONFIRMAR o passo exato na documentação oficial]**. O bot descobre o cliente pelo
   `value.metadata.phone_number_id` de cada webhook; número sem cliente configurado é ignorado (só log).
3. Modelo de aviso à equipe (para pedido que chega quando a equipe não falou com o bot nas últimas 24 h,
   `integracoes.md` §1.2 e §1.3): criar na conta do número **[A CONFIRMAR se o modelo é por WABA]**,
   categoria **Utilidade**, idioma **Português (BR)** (`pt_BR`), nome `aviso_novo_pedido`, corpo:

```
Novo pedido #{{1}} recebido pelo WhatsApp.
Cliente: {{2}}
Total: {{3}}
Veja o endereço e os itens no painel: {{4}}
Atualize o status no painel quando o pedido sair para entrega.
```
   Exemplos pedidos pela Meta na revisão: {{1}} `123`, {{2}} `Maria`, {{3}} `R$ 110,00`,
   {{4}} `https://bot-distribuidora-teste.vercel.app/painel/distribuidora-teste`.
   O texto não começa nem termina com variável **[A CONFIRMAR regra na doc de modelos]**. Aprovação em até 24 h;
   só modelo `APPROVED` é enviado. Enquanto não aprovado, o aviso fora da janela fica no log e no contador
   "Avisos à equipe que falharam neste dia" do painel. Cada modelo enviado é cobrado como mensagem de utilidade
   (preço em `custos.md`, [A CONFIRMAR] o valor vigente).

## 4. Testar
0. `/admin/clientes/<slug>`: nenhum ❌ além dos que dependem do teste no ar (webhook) e de decisões pendentes.
1. `npm test` verde.
2. Publicar (só arquivos de runtime, ver `bots/distribuidora/LEIA.md`).
3. Conferir: `/painel/<slug>` pede senha (401) e abre com a senha do cliente; a senha de outro cliente não abre. Se aparecer
   "Senha do painel fraca", a senha tem menos de 20 caracteres: trocar na Vercel e publicar de novo.
4. Do celular cadastrado como testador: "oi" → saudação com o nome do cliente, aviso de privacidade e produtos dele;
   fazer um pedido; ver o aviso no celular da equipe e o pedido no painel; "Saiu para entrega" avisa o cliente.
5. Fora do horário configurado: "oi" mostra "Estamos fechados agora" com o horário de abertura.
6. "apagar meus dados" → confirmação → pedidos concluídos ficam sem nome/telefone/endereço no painel; pedido em aberto fica
   marcado "🗑️ cliente pediu para apagar os dados" e é anonimizado quando a equipe marca Entregue ou Cancelado.
7. "atendente" → a equipe recebe o aviso com o link → abrir `/painel/<slug>/conversas`, **Assumir**, responder, conferir que
   o robô fica quieto, **Devolver ao robô** e ver o menu chegar no celular de teste.

## 5. Dashboard de conversas
Endereço: `/painel/<slug>/conversas` (mesma senha do painel; link "Conversas" no topo do painel de pedidos e "Ver conversa"
em cada pedido). Como usar:
1. Abrir no computador ou no celular. Digitar no campo "usuário" o nome de quem está atendendo (aparece nas notas
   "Fulano assumiu a conversa") e a senha do painel.
2. A lista mostra as conversas pela última atividade; o selo vermelho **Pediu atendente** e o filtro "Só quem precisa de
   atendente" mostram quem está esperando. O WhatsApp da equipe também recebe o aviso com o link da conversa.
3. Abrir a conversa → **Assumir conversa** (o robô para de responder a esse contato) → escrever na caixa e **Enviar**.
   A mensagem sai pelo número do robô. Só funciona até 24 h depois da última mensagem do cliente (regra da Meta,
   `integracoes.md` §1.2); fora disso a caixa fica desligada.
4. Ao terminar, **Devolver ao robô**: o cliente volta ao menu. Se ninguém devolver, o silêncio do robô termina 24 h depois
   da última mensagem, ou quando o cliente manda *menu*.

LGPD: o histórico guarda o texto das conversas (nada de mídia, só marcadores como "[áudio]") por `retencaoConversasDias`;
"apagar meus dados" apaga tudo do contato. Telefone mascarado na lista (botão "ver telefone" na conversa). Avisar no
termo com o cliente que as conversas ficam registradas por esse prazo.

**Custo no Upstash (estimativa revisada em 2026-12-02; preço e cota do plano em `custos.md`: grátis até 500 mil comandos/mês):**

| O quê | Comandos |
|---|---|
| Mensagem recebida (registro no histórico) | +8 |
| Mensagem enviada ao contato (robô, atendente, avisos) | +7 |
| Status de entrega (entregue e lida; "enviada" já sai no envio) | 3 cada, ~6 por mensagem enviada |
| Tela aberta, visível e em uso, sem novidade | **1 a cada 30 s = 120/h** (antes 360/h). Aba escondida = 0. 10 min sem tocar na tela = pausa = 0 |
| Recarga quando algo muda | lista 4; a conversa aberta (+4, +2 ao marcar como lida) só quando ela mesma mudou ou a cada 2 min |

Cenário (30 conversas/dia com ~10 mensagens recebidas e ~10 enviadas cada, tela aberta 10 h/dia), por mês:

| Parte | Comandos/mês |
|---|---|
| Registro das conversas: 300 recebidas × 8 + 300 enviadas × 7 + 600 status × 3 = 6,3 mil/dia | ~189 mil |
| Tela: 1.200 ciclos/dia × 1 comando (+ ~60/dia de senha fora do cache da instância) | ~38 mil |
| Recargas: ~300/dia (conversas concentradas em ~2,5 h de atividade, 1 recarga por ciclo de 30 s) × ~5 | ~45 mil |
| **Dashboard (pior caso: tela em uso as 10 h)** | **~272 mil** |
| Bot (30 pedidos/dia: ~86 comandos por pedido = 9 mensagens × ~8 (trava/marca do N-2, limites do N-3, sessão) + ~14 para gravar e avisar) | ~77 mil |
| Painel de pedidos aberto 12 h/dia (recarga 60 s × 4 comandos: LRANGE, MGET, MGET de contadores, LLEN) | ~86 mil |
| **Total** | **~435 mil (87% do grátis; folga ~65 mil)** |

Com a pausa por inatividade cobrindo metade do dia (uso real), tela e recargas caem pela metade: **~395 mil (79%)**.
Antes deste ajuste (polling 10 s, conversa recarregada a cada mudança) o mesmo cenário dava ~550 mil (acima do grátis).
O que mais pesa é o registro das mensagens (proporcional ao movimento, não à tela). Se o movimento crescer (ex.: 60
conversas/dia), o registro dobra e passa do grátis: aí as opções são registrar só o status "lida" (−27 mil/mês por 30
conversas), `conversas: false`, ou o pay-as-you-go (US$ 0,20 por 100 mil comandos, [A CONFIRMAR] em
upstash.com/pricing/redis), que só com aprovação do Thiago (regra 4). Números são estimativa (contagem pelo código e pelos
testes "custo no Redis"), não medição: conferir no console do Upstash na primeira semana real.

## 5.1 Tela do atendente (celular)
Endereço: `/painel/<slug>/atendente` (mesma senha do painel; links "Pedidos", "Conversas" e "Atendente" no topo das três
telas). Feita para a pessoa da equipe deixar aberta no celular durante o expediente. Uma fila só, em ordem de urgência:
1. **Pediram atendente** (vermelho): quem pediu e ninguém assumiu. **Assumir** (o robô para de responder a esse contato e
   abre a conversa) ou **Responder** (abre a conversa; responder também assume).
2. **Em atendimento** (azul): conversas já assumidas, com o nome de quem assumiu. **Responder** abre a conversa.
3. **Pedidos novos** (amarelo): nº, itens resumidos, total e pagamento, endereço curto, nome, há quanto tempo.
   **Saiu para entrega** (avisa o cliente), **Conversa** e **Cancelar** (pede confirmação).
4. **Saíram para entrega** (azul): **Entregue** (avisa o cliente), **Conversa**, **Cancelar**.

Dentro de cada grupo, quem espera há mais tempo vem primeiro. Entregues e cancelados saem da fila (continuam em Pedidos).
Pedido agendado para outro dia não entra na fila (a tela diz quantos há e aponta para Pedidos). A fila é a do dia de hoje.
Os botões fazem o mesmo que os do painel de pedidos (mesmas regras: novo → saiu → entregue; cancelar só antes de entregue).
Digitar no campo "usuário" da senha o nome de quem atende (aparece em "Atendendo: Fulano" e nas notas da conversa).

Atualização automática: a cada 30 s a tela pergunta só a versão (conversas + pedidos, **1 comando** no Redis) e só relê a
fila quando algo mudou (**9 comandos** desde a 0.9.0: versões, pedidos de hoje e dos 2 dias anteriores ainda novo/saiu, conversas). Aba escondida = 0; 10 min sem tocar na tela =
pausa até o próximo toque. Gravar pedido ou mudar status marca a versão dos pedidos na mesma ida ao Redis (+1 comando).

**Custo no Upstash da tela do atendente** (mesmo cenário da seção 5: 30 conversas e 30 pedidos/dia, tela em uso 10 h/dia):
| Parte | Comandos/mês |
|---|---|
| Tela sem novidade: 1.200 ciclos/dia × 1 | ~36 mil |
| Recargas da fila: a versão das conversas muda a cada mensagem; no pico (~2,5 h) há novidade quase todo ciclo: ~300/dia × 7 | ~63 mil |
| Versão dos pedidos (+1 por pedido gravado ou status mudado: ~90/dia) | ~3 mil |
| **Total (pior caso, tela em uso as 10 h)** | **~100 mil** (com a pausa cobrindo metade do dia: ~50 mil) |

Somado ao cenário da seção 5 (~395 mil com a pausa), fica **~445 mil (89% do grátis)** se a mesma pessoa deixar
Atendente **e** Conversas abertas o dia todo; o uso esperado é uma tela por vez (a de Conversas só quando abre a conversa).
Mais de uma pessoa com a tela aberta multiplica a parte da tela. Se passar do grátis, a melhora seguinte é uma versão só
para "pediu atendente/assumiu" (a fila deixaria de recarregar a cada mensagem comum). Preço e cota em `custos.md` [A CONFIRMAR].

## 5.2 Demonstração com dados fictícios (para mostrar a clientes)
Endereços (sem senha): `/demo` (= `/demo/atendente`), `/demo/pedidos`, `/demo/conversas`. No teste:
`https://bot-distribuidora-teste.vercel.app/demo` (depois do próximo deploy). Mostram as mesmas telas do painel com uma
loja inventada ("Distribuidora Exemplo (fictícia)", "Cliente Exemplo 1"..., "Rua Exemplo, 101, Bairro Demonstração,
Cidade Fictícia", telefones `+55 (00) •••••-0101`), com a faixa roxa fixa **"DEMONSTRAÇÃO — dados fictícios"** no topo.
Os botões não fazem nada além de mostrar "Na demonstração nada é salvo". A demo não lê nem grava no banco, não lê
variáveis, não chama a Meta e não aparece no Google (`noindex, nofollow, noarchive`; `robots.txt` bloqueia tudo).
Regras (docs/seguranca.md 7-F): **mandar o link só a quem a Bravo escolher** (não publicar em site ou perfil; decisão do
Thiago se pode ir a prospectos); nunca colocar nela print, nome ou número de cliente real. Desligar: tirar as linhas
`/demo` do `vercel.json` e publicar.

## 6. Mensagens com erro (fila de falhas)
Quando o robô não consegue processar uma mensagem (ex.: Redis fora do ar), o webhook responde 500 e a Meta reenvia. Na 3ª
falha a mensagem vai para a fila do cliente e o painel de pedidos mostra "X mensagens com erro". Em `/painel/<slug>/falhas`:
**Reprocessar** (não duplica pedido) ou **Descartar**. A fila guarda até 200 mensagens por 7 dias. Pedido gravado cujo
aviso não chegou (ao cliente ou à equipe) aparece com "⚠️ aviso não entregue": ligar ou chamar o cliente.

## 7. Desligar um cliente
`ativo: false` na config (o bot fica em silêncio com o número) e publicar. Para apagar os dados, apagar as chaves
`t:<slug>:*` no Redis (com OK do Thiago).
