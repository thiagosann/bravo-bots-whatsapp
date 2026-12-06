# Análise · Visão "bot único por ecossistema" × o que já existe

> Autor: `arquiteto-bots` · 2026-12-06. Analisa `docs/visao-bot-unico.md` (texto da Muse, ainda **não aprovado** pelo Thiago).
> Base: `CLAUDE.md` (regras 1–7), `arquitetura.md`, `roadmap.md`, `integracoes.md`, `seguranca.md`, `clientes.md`, `custos.md`
> e o código em `bots/distribuidora/` (140 testes verdes em 2026-12-06, `node --test test/*.test.mjs`).
> **Decisões do Thiago já tomadas (2026-12-06, via gerente):** (1) fica em Node na Vercel, salvo motivo forte
> (viabilidade em `decisoes.md`); (2) "treinamento" = cada bot terá um arquivo Markdown de instruções
> (`bots/<bot>/instrucoes.md`) usado de fato pelo motor, com IA opcional e desligada; o formato desse arquivo será
> especificado pelo `dev-bots` junto com a implementação; (3) haverá um painel admin tipo CRM; (4) o 2º ramo fica para
> depois, a escolher. Nada aqui foi implantado, contratado ou mudado no código.

**Resumo em uma frase:** a visão é, na essência, o que o motor já é (um motor, uma configuração por cliente, roteiro
fixo, dados separados, painel por cliente); o que falta é o motor passar a ler as **instruções do bot**
(`bots/<bot>/instrucoes.md`: etapas, variações, regras de repasse) em vez do roteiro fixo de gás. Quatro pontos da
"arquitetura proposta" e dos "papéis" conflitam com regras do projeto: n8n/Evolution, IA como "treinamento",
Coexistência e Muse/Claude-Inbox; advocacia conflita com a regra 6.

---

## 1. Item a item

Legenda: **FEITO** (com o arquivo ou teste que prova) · **FALTA** (esforço em dias de `dev-bots`, só código e teste
automático; não inclui a parte manual da Meta) · **CONFLITA** (com qual regra ou decisão).

### 1.1 Núcleo comum

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| N1 | Saudação e identificação | **FEITO** | `lib/textos.js` (`saudacao`, `{loja}`), `menuProdutos` em `lib/fluxo.js`; nome do perfil oferecido no passo do nome. Testes: `roteiro.test.mjs` "pedido completo: ... nome do perfil"; `lgpd.test.mjs` "aviso de privacidade só na primeira mensagem do contato". |
| N2 | Triagem | **FALTA** (ver P4) | Hoje a "triagem" é fixa: escolher produto → quantidade → mais algum. Não há perguntas declaradas por segmento. |
| N3 | Coleta de dados (só o necessário) | **FEITO** | Nome, endereço/localização, referência, pagamento, troco (`passoBase`); limites `LIMITES_TEXTO`. Testes: `correcoes.test.mjs` "BUG-11/N-8: limites de texto livre"; regra de minimização em `dados.md` §8. |
| N4 | Confirmação com resumo | **FEITO** | `resumo()`, `perguntaConfirmar`, `pendencia()` (nunca grava pedido incompleto), Corrigir por parte. Testes: "BUG-01: validação central...", "Corrigir no resumo pergunta o que corrigir e mantém o resto do pedido". |
| N5 | Repasse para humano com o contexto | **FEITO** (ressalva) | "atendente" → aviso à equipe com link da conversa; tela Assumir/Responder/Devolver em `api/conversas.js`. Testes: `conversas.test.mjs` "pediu atendente: lista avisa e filtra; aviso à equipe traz o link da conversa", "assumir → robô em silêncio → responder pela tela → devolver ao robô". Ressalva: o aviso não leva o resumo do carrinho em andamento (está só no histórico); 0,5 dia. |
| N6 | Mensagem fora de horário | **FEITO** | `lib/horario.js`, `horario` na config. Testes: `horario.test.mjs` (4 testes, inclusive "aceitarAgendado: false"). |
| N7 | Registro de tudo | **FEITO** | Pedidos (`store.novoPedido`), conversas por 30 dias (`registrarEntrada/Saida`), contadores do dia (`aviso_falhou`, `envio_falhou`, `msg_falhou`, `equipe_vazia`), fila de falhas. Testes: "registra entrada (...) e saída do robô, com hora e direção"; `resiliencia.test.mjs`. "Tudo" tem limite de propósito: logs sem dado pessoal e retenção (`dados.md` §6). |

### 1.2 Pacote por ecossistema

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| P1 | Nome e segmento | **FALTA** · 0,5 d | `nome` existe na config; o segmento não é declarado em lugar nenhum. Entra no `instrucoes.md`. |
| P2 | Produtos e serviços, com variações | **FALTA** · 2–3 d | Produtos, preço e apelidos existem (`clientes/*/config.js`, teste "'gás' ambíguo mostra só as opções de gás"). Não há variação (com/sem vasilhame, tamanho) nem opções (sabores, borda). |
| P3 | Preços e formas de pagamento | **FEITO** | `produtos[].preco`, `pagamentos` (1 a 3, `troco`), chave Pix por variável. Testes: "Pix sem chave configurada avisa...", "BUG-14: troco...", "BUG-08: pedido grava nome e preço do item". |
| P4 | Perguntas de triagem em ordem | **FALTA** · 3–4 d | A ordem está fixa no `switch` de `passoBase` (produto → qtd → mais → endereço → referência → pagamento → troco → nome → confirmar). Passar a ordem para o `instrucoes.md` é o maior trabalho. |
| P5 | Dados obrigatórios | **FALTA** · 1 d | Hoje fixos em `pendencia()`. Precisa vir do `instrucoes.md` (ex.: endereço só se for entrega). |
| P6 | Regras de repasse | **FALTA** · 1–2 d | Só existem duas regras fixas: pedido confirmado → equipe; "atendente" → equipe. Faltam destino por regra (cozinha, vendedor), repasse por item/valor e "não entendi 3 vezes". |
| P7 | Tom de voz e mensagens padrão | **FEITO** (ressalva) | `TEXTOS_PADRAO` sobrescrevível por `textos` na config. Teste: "aviso de privacidade usa contato/link da config e pode ser sobrescrito". Ressalva: 6 perguntas ainda estão escritas no código (`perguntaQtd`, `perguntaMais`, `perguntaRef`, `perguntaTroco`, `perguntaNome`, Corrigir); 0,5 d. |
| P8 | Área de entrega ou agendamento | **FALTA** · 1–1,5 d (área); agendamento por horário fica para depois do MVP (3–5 d) | Existe `entrega.area` (só texto) e taxa única; pedido feito fora do horário fica agendado para a abertura (teste "BUG-04"). Falta taxa/recusa por bairro e marcação de horário (serviço). |

### 1.3 Exemplos da visão

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| E1 | Gás e água: P13, P45, água 20 L; endereço, pagamento, horário; vai para o vendedor | **FEITO** (menos o vasilhame) | `clientes/distribuidora-teste/config.js`; teste "pedido completo: 2 produtos, endereço curto recusado, dinheiro com troco". "Com ou sem vasilhame" depende de P2. |
| E2 | Advocacia | **CONFLITA** | Regra 6 (projeto do Caio separado; passa pelo Caio e pela frente Plataforma) e regra 3 (dado sensível). Ver §2.d. |
| E3 | Pizzaria | **FALTA** · adiado (decisão do Thiago: 2º ramo para depois, a escolher) | Exigiria tamanhos, sabores (meia a meia), bordas, entrega/retirada e observações. |

### 1.4 Arquitetura proposta

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| A1 | WhatsApp Business + Coexistência | **CONFLITA** | Decisão 3 do `roadmap.md` (chip novo dedicado) e decisão de 01/12 em `decisoes.md` (comprar chip novo); Coexistência exige ser Tech Provider ou Solution Partner. Ver §2.c. |
| A2 | n8n (ou Make, Typebot, Evolution API) | **CONFLITA** (resolvido pelo Thiago) | Regra 7 e o "API oficial da Meta" do `CLAUDE.md` (Evolution). Decisão: fica em Node na Vercel, salvo motivo forte. Ver §2.a. |
| A3 | IA com o núcleo + o pacote | **CONFLITA** (resolvido pelo Thiago) | Regra de ouro do `roadmap.md` ("roteiro fixo antes de IA"). Decisão: `instrucoes.md` por bot, IA opcional e desligada. Ver §2.b. |
| A4 | Dados por cliente | **FEITO** | Prefixo `t:<slug>:` obrigatório em `lib/store.js` (`criarStore`). Testes: `clientes.test.mjs` "isolamento: o mesmo contato em dois clientes tem sessões, pedidos, numeração e painéis separados"; `conversas.test.mjs` "isolamento: cliente A não vê nem age na conversa do cliente B". |
| A5 | MVP com WhatsApp + planilha ou painel simples; depois painel por cliente | **FEITO** | O painel por cliente já existe (`api/painel.js`, `/painel/<slug>`, `/painel/<slug>/conversas`). Planilha não é necessária; exportar CSV seria 0,5 d se o Thiago quiser. |

### 1.5 Papéis

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| R1 | Muse: canal com o Thiago; envia ao Claude pela Claude-Inbox | **CONFLITA** (pendência) | Não existe Claude-Inbox no repositório; regra 1 (credenciais) e fluxo de reporte ao master (`CLAUDE.md`, `sessoes.md`). Ver §2.e. |
| R2 | Claude: código, n8n e documentação | **CONFLITA** (só a parte n8n) | Código e documentação já são da equipe (`.claude/agents/`); n8n conflita com a regra 7. |
| R3 | Thiago valida e aprova cada ecossistema | **FEITO** | Regra 2; `ativo: false` ao nascer (OBS-27, `clientes/_modelo/config.js`; teste "npm run novo-cliente cria clientes/<slug>/config.js válido"). |

### 1.6 MVP

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| M1 | Núcleo no WhatsApp | **FEITO** (código) | `api/webhook.js`; testes `webhook.test.mjs` (25). Falta só a parte manual do Thiago na Meta (`passo-a-passo-thiago.md`, fase 1). |
| M2 | Pacote de gás e água | **FEITO** como configuração | `clientes/distribuidora-teste/config.js`. Vira o primeiro `instrucoes.md` sem mudar o comportamento (teste de referência antes da troca). |
| M3 | Triagem, coleta, confirmação e repasse | **FEITO** | Ver N3–N5; triagem declarativa é P4. |
| M4 | Registro dos pedidos | **FEITO** | `store.novoPedido`, painel do dia. Testes: `painel.test.mjs` (12). |
| M5 | 2º ecossistema de teste sem refazer o bot | **FALTA** · adiado (2º ramo para depois, a escolher) | O motor lendo `instrucoes.md` (P1–P8) é estimado em ~8–11 d [a refazer pelo `dev-bots` com o formato]. Critério quando vier: o 2º bot roda com os mesmos testes do núcleo. |

### 1.7 Depois do MVP

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| D1 | Biblioteca de pacotes | **FALTA** · 0,5–1 d por bot novo, depois do motor ler `instrucoes.md` | Um `bots/<bot>/instrucoes.md` por bot. |
| D2 | Cliente novo em minutos | **FEITO** (a parte do código) | `npm run novo-cliente` (`scripts/novo-cliente.mjs`; teste `novo-cliente.test.mjs`). O número na Meta, o nome de exibição e as variáveis levam de horas a dias e dependem do Thiago e da Meta (`clientes.md` §2–3). |
| D3 | Catálogo com botões, Pix e rastreio | **FALTA** · 3–5 d (só o Pix dinâmico, mais PSP contratado) | Botões e lista: feitos (teste "lista com 10+ produtos: no máximo 10 linhas e 'Falar com atendente' sempre presente"). Rastreio: "Saiu para entrega"/"Entregue" avisam o cliente e "cadê meu pedido" responde (testes em `painel.test.mjs` e "BUG-13"). Falta Pix com cobrança (opção B de `integracoes.md` §2), que exige PSP pago, com aprovação do Thiago (regra 4). |
| D4 | Recompra e lembrete | **FALTA** · 2–3 d, mais modelo aprovado e custo | Fora da janela de 24 h só vale modelo (template) aprovado; recompra é promoção, ou seja, **marketing** (R$ 0,3217 por mensagem, ~9× a utility) e exige opt-in (`integracoes.md` §1.2–1.3, `custos.md` §2, `seguranca.md` §5). |
| D5 | Relatórios por cliente | **FALTA** · 1,5–2 d | O painel mostra os pedidos e o total do dia; não há relatório do mês nem funil. Depende das métricas da §3. |
| D6 | Painel multi-cliente | **FEITO** (por cliente) | Cada cliente tem o seu painel com senha própria (teste "N-12: dois clientes com a mesma variável de senha... recusados"). O Thiago decidiu por um **painel admin tipo CRM**: escopo e esforço a especificar; precisa manter a separação por cliente (regra 3), login por pessoa e registro de quem viu o quê. |

### 1.8 Métricas

| # | Item | Situação | Prova ou motivo |
|---|---|---|---|
| X1 | Tempo do "oi" ao pedido | **FALTA** · 0,5 d | Ver §3. |
| X2 | % de conversas que viram pedido | **FALTA** · 0,5 d | Ver §3. |
| X3 | % de pedidos que chegam completos | **FALTA** · 0,5 d | Ver §3. |
| X4 | Tempo do vendedor por pedido | **FALTA** · 1 d | Ver §3. |
| X5 | Tempo para treinar um ecossistema (meta: horas) | **FALTA** · 0 d de código | É medida de processo: anotar no diário o início (instruções recebidas) e o fim (OK do Thiago) de cada bot. |

### 1.9 Contagem

| Seção | Itens | FEITO | FALTA | CONFLITA |
|---|---|---|---|---|
| Núcleo comum | 7 | 6 | 1 | 0 |
| Pacote | 8 | 2 | 6 | 0 |
| Exemplos | 3 | 1 | 1 | 1 |
| Arquitetura proposta | 5 | 2 | 0 | 3 |
| Papéis | 3 | 1 | 0 | 2 |
| MVP | 5 | 4 | 1 | 0 |
| Depois do MVP | 6 | 2 | 4 | 0 |
| Métricas | 5 | 0 | 5 | 0 |
| **Total** | **42** | **18** | **18** | **6** |

Os "próximos passos" da visão (aprovar → arquitetura e pacote → núcleo + piloto → teste com o vendedor → 2º
ecossistema → produto) cabem no `roadmap.md` atual: o passo 2 passa a ser o formato do `instrucoes.md` (a cargo do `dev-bots`); o passo 3 é a v0 (código
pronto, falta a parte da Meta); o passo 4 é a v1 (bloqueada também pela decisão 0, GLP × política da Meta); o passo 5
ficou para depois; o passo 6 é a v2.

---

## 2. Conflitos

### a. n8n / Make / Typebot / Evolution API × Node na Vercel com o repositório como fonte (regra 7)

**Confirmo o conflito.** A regra 7 diz que o código no repositório é a fonte e que a Vercel recebe o que está aqui.
Ferramentas de fluxo visual guardam a lógica **dentro da própria ferramenta** (editada pela tela), não no repositório;
o que roda deixa de ser o que está versionado e testado.

| Opção | Prós | Contras | Custo |
|---|---|---|---|
| **Motor atual (Node na Vercel)** | Já existe e é testado (140 testes, isolamento entre clientes, LGPD, idempotência, fila de falhas); tudo no repositório (regra 7); um deploy para vários clientes; nenhuma credencial fora da Vercel | Mudar fluxo exige código (é o que o `instrucoes.md` por bot resolve); depende da equipe de dev | Vercel Pro US$ 20/mês em produção (`custos.md` §2); no teste, US$ 0 |
| n8n (hospedado pela Bravo) | Editor visual; muitos conectores (planilha, e-mail) | Fluxo fica no banco do n8n, não no repositório (quebra a regra 7; exportar JSON ajuda, mas o editor vira a fonte de fato); refazer do zero o que já existe (assinatura, deduplicação, isolamento, apagar dados); mais um servidor e mais um lugar com o token da Meta; licença para uso comercial a conferir | servidor + manutenção [A CONFIRMAR]; licença [A CONFIRMAR] |
| n8n Cloud / Make | Sem servidor para manter | Tudo da linha acima, mais: dados do consumidor final passam por mais um operador (LGPD, `seguranca.md` §4.7), cobrança por execução que cresce com cada mensagem | [A CONFIRMAR] (nenhum preço consultado em fonte oficial) |
| Typebot | Bom construtor de conversa com botões | Mesma questão da fonte; integração com a Cloud API e o modelo multi-cliente teriam de ser refeitos e testados | [A CONFIRMAR] |
| Evolution API | Gratuita e popular para "WhatsApp barato" | **Não é a API oficial da Meta** (ver abaixo) | servidor [A CONFIRMAR] |

**Evolution API e o risco.** O `CLAUDE.md` define o objetivo como bots com a "API oficial da Meta", e `integracoes.md`
só trata da WhatsApp Cloud API (webhook assinado com `X-Hub-Signature-256`, modelos aprovados, número registrado), com
fonte oficial. A Evolution API é um projeto de terceiros, **não está na documentação da Meta**, e o modo mais usado
conecta um número como se fosse o WhatsApp Web, por biblioteca não oficial [A CONFIRMAR na documentação do próprio
projeto se ainda é o modo padrão]. Riscos: (1) bloqueio do número por uso não autorizado [A CONFIRMAR o trecho exato dos
Termos do WhatsApp]; se for o número do cliente, ele perde o canal de vendas; (2) não há assinatura da Meta nem garantias
de entrega e de modelos; (3) quebra sem aviso quando o WhatsApp muda; (4) contraria o `CLAUDE.md`. Se a Evolution for
usada no modo que conecta à própria Cloud API, ela vira só um intermediário a mais, sem ganho sobre o motor atual.

**Decisão do Thiago (2026-12-06):** posição de partida em **Node na Vercel**; só troca com motivo forte. Análise
curta de viabilidade registrada em `decisoes.md` (entrada "Node × n8n"). Evolution API fica descartada pelo risco
acima. Se um cliente quiser mandar o pedido para planilha ou ERP, o motor envia um webhook de saída (campo
`destinoPedidos.webhookEnv`, previsto em `arquitetura.md` §4.2); ali uma ferramenta externa pode entrar como
**destino**, nunca como o bot.

### b. "Treinamento" por agente de IA × roteiro fixo com IA opcional

**Conflito confirmado e resolvido pelo Thiago (2026-12-06):** cada bot terá um arquivo Markdown de instruções,
`bots/<bot>/instrucoes.md`, **usado de fato pelo motor**; a IA é opcional e fica **desligada**. Isso fica dentro do
`roadmap.md` ("roteiro fixo antes de IA") e de `integracoes.md` §3.1 (a IA traduz, o roteiro decide). O formato do
arquivo será especificado pelo `dev-bots` junto com a implementação.

O que a equipe deve garantir no `instrucoes.md` (pontos para o `dev-bots` considerar, não especificação):
1. **Estrutura fixa e validada no carregamento**: com a IA desligada, o motor precisa ler o MD de forma determinística
   (seções e listas com formato definido); arquivo fora do formato = bot fora do ar no teste, nunca em produção.
2. **Só dados e textos**: nada de token, senha, chave Pix ou telefone (regra 1); só nomes de variáveis da Vercel.
3. **No repositório**, com teste automático (regra 7): mudar o MD passa pelo `npm test` e, se o bot for de cliente
   ativo, pelo OK do Thiago (regra 2).
4. **Coleta mínima** (regra 3): o loader recusa pedir CPF, documento, dado de saúde etc.
5. **Compatibilidade**: o primeiro `instrucoes.md` (gás e água) deve reproduzir o roteiro de hoje; teste de
   referência gravado antes da troca e os 140 testes verdes depois.
6. **IA, quando um dia for ligada** (v3, por cliente): o mesmo `instrucoes.md` vira a base do prompt; a IA só devolve
   JSON validado contra o catálogo, nunca responde ao cliente nem cria pedido. Custo em `custos.md` §2 (Haiku 5.5:
   ≈ US$ 0,0003 por mensagem interpretada; compra mínima de US$ 5), só com aprovação do Thiago (regra 4).

### c. Coexistência (mesmo número no app e no bot)

Fatos (todos de [Onboard WhatsApp Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users.md);
os quatro primeiros já estão em `integracoes.md` §1.5, consultados em 2026-12-01; reconferidos e acrescidos na mesma
página em **2026-12-06**):

| Tema | O que a Meta diz |
|---|---|
| Requisitos | App WhatsApp Business **2.24.17** ou superior, e quem integra **precisa já ser Solution Partner ou Tech Provider**; entrada pelo *Embedded Signup* com registro de sessão. |
| Vazão | Número em coexistência tem vazão fixa de **20 mensagens/s**. |
| Limitações | Grupos, mensagens temporárias, visualização única, localização em tempo real e listas de transmissão não são suportados pela API (listas de transmissão ficam desativadas no app). Catálogo, pedidos, mensagens de ausência/saudação, respostas rápidas e etiquetas do app não são suportados pela API. |
| Preço | O que o app envia continua grátis; o que a API envia segue o preço da Cloud API. |
| Inatividade | Desconecta se o celular principal ficar **~14 dias** inativo (`PRIMARY_INACTIVITY`; aparelho companheiro: ~30 dias). |
| Novo (2026-12-06) | Embedded Signup v2 e v3 foram descontinuados em **15/10/2026**; é preciso usar a v4. |
| Novo (2026-12-06) | Depois da conexão, há **24 h** para sincronizar contatos e histórico; senão, o cliente precisa refazer o fluxo. As mensagens são espelhadas entre app e API; o que a equipe manda pelo app chega ao integrador como webhook `smb_message_echoes`. |
| Novo (2026-12-06) | A janela de 24 h só abre para mensagens recebidas **depois** da conexão; mensagens enviadas pelo app não abrem nem estendem a janela da API. |

**O que vale para a Bravo hoje:** a Bravo **não** é Tech Provider nem Solution Partner, então não pode oferecer
Coexistência por conta própria. Os requisitos e o prazo para virar Tech Provider não foram lidos nesta análise
[A CONFIRMAR em developers.facebook.com, página "Get started for Tech Providers"]. Usar um Solution Partner terceiro
traz custo [A CONFIRMAR] e mais um operador com acesso às conversas (LGPD). Mesmo com Coexistência, o motor teria de
mudar: ler `smb_message_echoes` para ficar quieto quando a equipe responde pelo app (senão bot e pessoa respondem ao
mesmo tempo), e lidar com a vazão de 20 mensagens/s e a desconexão por inatividade.

**Recomendação:** manter a decisão já tomada (chip novo dedicado ao bot, `decisoes.md` 2026-12-01; decisão 3 do
`roadmap.md`) e o atendimento humano pela tela de conversas, que já existe e responde pelo número do bot. Coexistência
fica para quando houver cliente que exija o mesmo número e a Bravo decidir virar Tech Provider. Lembrete: a pendência
P0 (GLP × política da Meta, `seguranca.md` §5) vale com ou sem Coexistência.

### d. Advocacia

**Confirmo o conflito com a regra 6.** O bot do escritório Caio Medeiros só começa com decisão do Caio e
alinhamento com a frente Plataforma, com repositório e banco separados do `thiagosann/CaioMedeirosAdvocacia` e do
`caiomedeiros-plataforma-dev` (`roadmap.md` v4; `arquitetura.md` §4.6: implantação própria). Nada disso muda por
causa da visão.

Se a advocacia entrasse **só como pacote genérico de teste com dados fictícios** (sem escritório real, sem SabioADV),
o pacote teria de respeitar:
- **OAB, Provimento 205/2021** (publicidade e marketing jurídico): bot sem parecer ou orientação sobre o caso, sem
  promessa ou estimativa de resultado, sem captação indevida (nada de abordar quem não escreveu, nada de "melhor
  escritório", nada de preço de apelo). [A CONFIRMAR o texto exato e alterações posteriores em oab.org.br, como já
  registrado em `seguranca.md` §6.]
- **LGPD:** o "resumo do caso" e os "documentos" da visão podem conter **dado sensível** (saúde, vida sexual,
  convicção, origem racial, dado de criança; art. 5º, II e art. 11), que a regra 3 proíbe no bot. Proposta: **não
  coletar documentos pelo bot** (anexo recebido → resposta padrão "não envie documentos por aqui; o escritório indica o
  canal seguro" e o arquivo não é baixado, como já ocorre com mídia hoje); **resumo limitado** a uma frase curta
  (ex.: 150 caracteres) com aviso explícito para não incluir dados de saúde, de família ou de terceiros; área do
  direito escolhida em lista; repasse a humano cedo; retenção curta.
- **Sigilo profissional** (Lei 8.906/94): Bravo, Meta e Vercel tocariam o conteúdo; só o Caio decide se é aceitável.

**2º ramo:** o Thiago decidiu que fica **para depois, a escolher**. Quando for escolhido, a equipe sugere estes
critérios: dados só do tipo da regra 3 (nome, telefone, endereço, pedido), sem dado sensível nem conselho de classe;
algo que exercite o que o gás não tem (variações, opções múltiplas, entrega ou retirada, observações, repasse a outro
destino); 100% fictício no número de teste (regra 2). Advocacia, mesmo genérica, não atende ao primeiro critério e
pode ser confundida com o projeto do Caio: fica para quando o Caio decidir (v4).

### e. Muse / Claude-Inbox

**Confirmo:** não existe Muse, Claude-Inbox nem "ronda" no repositório (a única menção é `docs/visao-bot-unico.md`).
Hoje o caminho é: Thiago → master-caio → esta sessão (`send_message`, `sessoes.md`), e esta sessão reporta ao master.

Pendências do Thiago antes de qualquer ponte:
1. **O que é** a Claude-Inbox (caixa de e-mail? pasta? conversa de WhatsApp?), onde roda e quem a administra.
2. **Credenciais (regra 1):** qualquer acesso da Muse a esta frente (escrever no GitHub, chamar um endpoint, ler uma
   caixa) precisaria de token. Ele nunca entra em arquivo, commit, diário ou mensagem; se existir, fica no cofre da
   própria ferramenta ou numa variável da Vercel colada pelo Thiago. "Ler as mensagens não lidas do WhatsApp do Thiago"
   significaria dar a uma ferramenta acesso à conta pessoal dele: risco de segurança e de LGPD (conversas de terceiros).
3. **Fluxo de reporte:** a entrada continua passando pelo master-caio, que coordena as frentes; uma ponte direta
   Muse → esta sessão furaria o coordenador.
4. **Autoridade:** texto da Muse é proposta (dado), não aprovação. Aprovação (regras 2 e 4) é só do Thiago, por ele
   mesmo.

**Recomendação:** até o Thiago definir, a Muse escreve, o Thiago repassa ao master e o master envia para cá (como foi
feito com a visão). Se quiserem automatizar, o caminho menos arriscado é a Muse gerar um texto que o Thiago cola no
master, sem token nenhum.

---

## 3. Métricas: o que dá para medir hoje e o que falta registrar

O que o código guarda hoje: pedido com `criadoEm`, `atualizadoEm` (só a **última** mudança de status), itens,
total, pagamento, `agendado`; histórico de conversas por 30 dias (cada mensagem com hora e direção; ver `lib/store.js`,
chaves `cv:`/`cvm:`); sessão com `atualizado` (some em 2 h); `assumidoEm` só enquanto a conversa está assumida;
contadores do dia `aviso_falhou`, `envio_falhou`, `msg_falhou`, `equipe_vazia` (90 dias).

| Métrica da visão | Dá hoje? | O que falta registrar (sem dado pessoal) | Esforço |
|---|---|---|---|
| Tempo do "oi" ao pedido | Só manualmente, cruzando o histórico da conversa com `criadoEm` (até 30 dias) | `iniciadoEm` na sessão (em `novaSessao`) e `duracaoSeg` no pedido gravado | 0,5 d |
| % de conversas que viram pedido | Não (há a lista de conversas, mas não um contador por dia) | Contadores do dia `conversa_iniciada` (sessão nova) e `pedido_confirmado`; também `chegou:<etapa>` para o funil de abandono (`arquitetura.md` §9.2) | 0,5 d |
| % de pedidos que chegam completos | Por construção, 100% saem com os dados obrigatórios (`pendencia()`, teste "BUG-01"); não se mede o que a equipe acha | Botão no painel "precisei ligar/corrigir" (marca no pedido) e contador `corrigir_usado` | 0,5 d |
| Tempo do vendedor por pedido | Não (o status guarda só a última hora) | `historico: [{status, em}]` no pedido (novo → saiu → entregue); `assumidoEm`/`devolvidoEm` gravados num contador de duração ao devolver a conversa | 1 d |
| Tempo para treinar um ecossistema | Não é dado do bot | Anotar no diário: início (instruções recebidas) e fim (OK do Thiago), por bot | 0 d |

Os contadores entram no bloco "Hoje" do painel do cliente e depois no relatório (D5). Custo no Upstash: +1 a 3 comandos
por conversa ou pedido, dentro da folga calculada em `clientes.md` §5.

---

## 4. Decisões do Thiago

Já tomadas em 2026-12-06 (via gerente): Node na Vercel salvo motivo forte; `instrucoes.md` por bot com IA desligada;
painel admin tipo CRM; 2º ramo para depois. Ainda em aberto:

1. Descartar Evolution API (não é a API oficial da Meta; risco de bloqueio do número).
2. Coexistência: manter o chip novo dedicado; não buscar Tech Provider agora.
3. Advocacia: fora do MVP, nem como pacote genérico; só com decisão do Caio e da frente Plataforma (regra 6).
4. Muse/Claude-Inbox: dizer o que é; até lá, a entrada segue Thiago → master → esta sessão, sem token.
5. Painel admin tipo CRM: quem acessa (Bravo, cliente ou ambos) e o que mostra, mantendo a separação por cliente.
6. Aprovar o registro das métricas da §3 (só horários e contadores, sem dado pessoal, 90 dias).
7. Lembrete: a decisão 0 (GLP × política da Meta) continua bloqueando a produção do gás.
