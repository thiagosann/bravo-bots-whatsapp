# Roadmap · Plataforma de bots de WhatsApp (Bravo)

> Mantido pelo `gerente-bots`. Criado em 2026-12-01. Detalhes técnicos em `arquitetura.md`, `dados.md`, `integracoes.md`; riscos em `seguranca.md`; custos em `custos.md`; testes em `testes/`.
> Regra de ouro: **roteiro fixo antes de IA; um motor, vários clientes por configuração; nada para cliente real sem o OK do Thiago.**

## Visão geral

| Versão | Nome | Para quem | Depende de decisão do Thiago |
|---|---|---|---|
| v0 | Bot de teste | Número de teste da Meta, celulares cadastrados | Ligar Upstash, criar app na Meta, colar variáveis |
| v1 | Produção da distribuidora | Clientes reais da distribuidora | Número, plano da Vercel, banco, custos Meta, OK final |
| v2 | Motor multi-cliente | 2º cliente em diante | Modelo comercial, banco definitivo por cliente |
| v3 | IA opcional | Clientes que pedirem texto livre | Custo de IA por cliente |
| v4 | Escritório Caio Medeiros | Atendimento do escritório (hoje SabioADV) | **Decisão do Caio** + frente Plataforma |

---

## ▶ O que falta para ir ao ar (atualizado em 12/12)

**Situação:** o código está pronto e no ar em teste. O webhook recebe as mensagens reais do celular do Thiago (Upstash, app da Meta, variáveis e webhook feitos em 06–07/12), mas **a Meta bloqueia as respostas** do número de teste para o Brasil (erro 130497, sem restrição visível na conta; chamado aberto pelo Thiago).

| # | Falta | De quem | Bloqueia |
|---|---|---|---|
| 1 | **Chip novo** registrado como número próprio (sem WhatsApp instalado) → trocar `WHATSAPP_PHONE_ID` | Thiago (equipe troca e publica) | teste de ponta a ponta |
| 2 | Resposta da Meta ao chamado do erro 130497 (alternativa ao item 1) | Meta | teste de ponta a ponta |
| 3 | Roteiro manual `docs/testes/plataforma.md` no celular, com OK/FALHOU | Thiago + QA | liberar para cliente |
| 4 | **GLP × política da Meta** (pergunta por escrito) | Thiago | gás em produção |
| 5 | **Vercel Pro** (US$ 20/mês; o Hobby não permite uso comercial) | Thiago | cliente real |
| 6 | Forma de pagamento na conta do WhatsApp (Meta) | Thiago | cliente real |
| 7 | Token permanente (usuário do sistema) no lugar do temporário | Thiago | cliente real |
| 8 | Modelo `aviso_novo_pedido` aprovado na Meta | Thiago | aviso fora da janela de 24 h |
| 9 | Advogado: aviso de privacidade (contato/link), contrato de tratamento, retenção | Thiago | cliente real |
| 10 | Dados reais da distribuidora: catálogo, preços, horário, área, celulares da equipe | Thiago → equipe | cliente real |
| 11 | OK explícito do Thiago para liberar (`status: "producao"`) | Thiago | cliente real |

Do lado da equipe não há bloqueio de código (v0.9.0 no ar em teste desde 19/12, 521 testes; inclui tela do atendente, demonstração pública em /demo com dados fictícios e o 2º cliente-modelo inativo `modelo-lanchonete`). Ainda dá para a equipe adiantar: N-7 em produção e N-21/N-23 antes da IA (`seguranca.md`); OBS-02 e troco por extenso (pedem decisão); limpar os dados de teste do Redis antes do 1º cliente (N-29); e o 2º ramo, quando o Thiago escolher entre os modelos de `docs/ramos-modelos.md` (lanchonete, salão/barbearia, loja; sugestão: lanchonete).

**Decisões novas para o Thiago (19/12):** prazo das conversas (30 dias desde a última mensagem ou por mensagem; N-36); teto de avisos à equipe por dia (padrão 200; N-35); texto do cancelamento já pago por Pix (N-44); se o link /demo pode ir a prospectos; levar as 14 perguntas de `dados.md` §10 ao advogado.

**Decisões de 12/12:** escolher o 2º ramo e um negócio piloto; aprovar as regras R-1 a R-9 de segredos (`seguranca.md` §9.2); apagar as 3 variáveis KV que o código não usa; regra do endereço sem número (OBS-02).

---

## v0 · Bot de teste (agora)
**Estado (06/12):** plataforma v0.7.0 no ar em teste (`dpl_FV1ZnR3gZT8mSi6aVCjYvLyPkgBJ`, 202 testes): bots treinados por `ramos/<bot>/instrucoes.md` (gas-agua), etapas genéricas, IA opcional desligada com tetos, painel admin/CRM `/admin`, checklist de integração, gerador de cliente, `npm run deploy:teste`. Falta só o manual do Thiago (`docs/passo-a-passo-thiago.md`). 2º ramo: depois, a escolher.

**Estado anterior (02/12):** código v1 + motor multi-cliente + dashboard de conversas publicados (140 testes, deploy `dpl_76N5BeLixdjYTLUuvJzxYXvCELHG`). Falta só a parte manual do Thiago (`docs/passo-a-passo-thiago.md`, fase 1). Itens de v1 e v2 no código já foram adiantados: endurecimento, horário, LGPD, modelo de aviso, painel por cliente, conversas com atendimento pela tela, resiliência (fila de falhas).

Entregas:
- [x] Roteiro fixo (produto → quantidade → mais itens → endereço/localização → referência → pagamento → troco → nome → confirmar).
- [x] Aviso do pedido no WhatsApp da distribuidora + painel com senha.
- [x] Teste automático de conversa (`bots/distribuidora/teste-conversa.mjs`).
- [x] Upstash ligado no projeto da Vercel (Thiago, 06/12).
- [x] App da Meta, número de teste, variáveis e webhook (Thiago, 06–07/12). Mensagens chegam ao bot; as respostas são bloqueadas pela Meta (130497).
- [ ] Roteiro manual `docs/testes/distribuidora.md` executado no celular, com OK/FALHOU por caso (QA).

**Pronto quando:** pedido completo feito do celular cadastrado chega no WhatsApp da distribuidora e no painel; todos os casos "só no celular" do roteiro de QA passam.

## v1 · Produção da distribuidora
Entregas (propostas; nada é feito sem aprovação):
1. **Endurecimento** (dev + segurança, ver `seguranca.md`): `APP_SECRET` obrigatório; painel com login melhor que senha única em Basic auth; logs sem dado pessoal; versão da Graph API em variável e atualizada; dia em fuso de Fortaleza confiável.
2. **Número próprio** da distribuidora (ou novo chip) registrado na Cloud API, nome de exibição aprovado, empresa verificada se necessário, **token permanente** (usuário do sistema).
3. **Modelo de mensagem aprovado** para avisar a distribuidora (e o cliente) fora da janela de 24 h.
4. **Catálogo real**, horário de funcionamento, área/taxa de entrega e mensagem fora do horário.
5. **Aviso de privacidade** no início da conversa e procedimento de apagamento (LGPD).
6. **Plano da Vercel compatível com uso comercial** e banco definido (ver decisões abaixo).
7. **Observabilidade mínima:** contagem de pedidos, erros de envio, alerta quando o envio falhar.

**Pronto quando:** checklist "antes de cliente real" de `seguranca.md` todo marcado; roteiro de QA 100% OK no número de produção com celulares da equipe; custos mensais aprovados pelo Thiago; **OK explícito do Thiago** para abrir aos clientes; uma semana de operação assistida sem pedido perdido.

## v2 · Motor multi-cliente
Entregas:
- Separar `motor/` (roteiro genérico, envio, webhook, painel) de `clientes/<slug>/` (catálogo, textos, horários, pagamentos, destino dos pedidos, atendentes).
- Roteamento pelo `phone_number_id` recebido no webhook → configuração do cliente.
- Dados separados por cliente (namespace/projeto por cliente — regra 3 do CLAUDE.md).
- Painel por cliente; atendimento humano pela tela (caixa de entrada) dentro da janela de 24 h.
- Teste automático por cliente rodando a cada mudança.

**Pronto quando:** distribuidora migrada para o motor sem mudança visível para os clientes dela; 2º cliente configurado só com arquivo de configuração (sem mexer no motor); teste de isolamento prova que um cliente não vê dado do outro.

## v3 · IA opcional
Entregas:
- Camada de IA (Claude API) só para **entender texto livre** ("manda 2 gás na rua tal") e converter no formato do roteiro; o roteiro continua decidindo e confirmando.
- Liga/desliga por cliente; limite de gasto por cliente; queda para o roteiro se a IA falhar.
- Conjunto de frases reais anonimizadas para medir acerto antes de ligar.

**Pronto quando:** acerto medido acima da meta combinada [A DEFINIR] no conjunto de teste; custo por pedido conhecido e aprovado; nenhum pedido confirmado sem o resumo de confirmação.

## v4 · Escritório Caio Medeiros
- Só começa com **decisão do Caio** e alinhamento com a frente Plataforma; repositório e banco separados do `thiagosann/CaioMedeirosAdvocacia` e do `caiomedeiros-plataforma-dev`.
- Requisitos específicos: Provimento 205/2021 da OAB (publicidade), sigilo profissional, nada de dado sensível pelo bot, encaminhamento a humano cedo; integração ou substituição do SabioADV a decidir.

**Pronto quando:** [A DEFINIR com o Caio].

---

## Decisões em aberto (do Thiago)
| # | Decisão | Opções | Recomendação da equipe | Quando |
|---|---|---|---|---|
| 0 | **GLP × política da Meta** | Perguntar por escrito à Meta/parceiro se gás de cozinha é "hazardous goods" | Perguntar antes da v1 (risco de banimento do número) — `seguranca.md` | já |
| 1 | Banco definitivo | Só Upstash Redis × Redis (sessão/trava) + Postgres por cliente (pedidos) | Redis com prefixo por cliente já; Postgres (Neon Free, 1 projeto por cliente) na v1/v2 — `dados.md` | antes da v1 |
| 2 | Plano da Vercel | Hobby × Pro | **Pro, US$ 20/mês** (Hobby é só uso não comercial) — `custos.md` | antes da v1 |
| 3 | Número de produção | Número atual da distribuidora × chip novo | Chip novo dedicado (número na Cloud API sai do app; coexistência exige parceiro) — `integracoes.md` | antes da v1 |
| 4 | Custos Meta / IA | Teto mensal | Meta ≈ R$ 0,385/pedido após 1.000 msgs grátis (≈ R$ 311/mês com 30 pedidos/dia); IA desligada na v1 — `custos.md` | antes da v1 / v3 |
| 5 | Uma implantação para todos × uma por cliente | — | Uma para todos, dados separados; escritório separado — `arquitetura.md` | v2 |
| 6 | Retenção e "apagar meus dados" | — | Pedido 90 dias, anônimo 2 anos, contato 12 meses sem pedido — `dados.md` (validar com advogado) | antes da v1 |
