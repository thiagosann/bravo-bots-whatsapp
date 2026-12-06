# Decisões (só acrescentar)

- 2026-12-01 · Thiago · Bot de teste da distribuidora na Vercel da Bravo, com Upstash Redis (Supabase da Bravo já usa os 2 projetos grátis) e pedido entregue no WhatsApp da distribuidora + painel web. Catálogo de exemplo.
- 2026-12-01 · Thiago · Abrir uma frente própria (sessão + equipe de agentes) para a arquitetura da plataforma de bots da Bravo, separada do projeto do Caio.
- 2026-12-01 · master-caio (pelo Thiago) · Aprovadas as correções P0/P1 no bot de teste (APP_SECRET obrigatório, mídia, trava de pedido duplo, painel, Graph v25.0, atendente sempre visível) com testes com asserts antes do deploy. Decisões 0–5 (GLP×Meta, banco, Vercel Pro, número, custos, retenção) com o Thiago.
- 2026-12-01 · Thiago · Comprar um chip novo para mais um número de WhatsApp (uso a confirmar: número do bot ou celular da equipe).
- 2026-12-06 · Thiago · Node × n8n: análise de viabilidade (arquiteto-bots). Posição de partida: Node na Vercel; só troca com motivo forte.

  | Critério | Node na Vercel (hoje) | n8n |
  |---|---|---|
  | Custo | US$ 0 no teste; Vercel Pro US$ 20/mês em produção (`custos.md`) | servidor próprio (custo e manutenção [A CONFIRMAR]) ou n8n Cloud pago [A CONFIRMAR preço]; licença para uso comercial [A CONFIRMAR] |
  | Manutenção | um deploy, sem servidor; atualizações pelo repositório | mais um sistema para atualizar, proteger e monitorar |
  | Multi-cliente | pronto: cliente pelo `phone_number_id`, prefixo `t:<slug>:`, painel por cliente, testes de isolamento | a refazer em fluxos visuais; isolamento entre clientes sem teste automático |
  | Testes automáticos | 140 testes (roteiro, LGPD, segurança, idempotência, fila de falhas) rodando a cada mudança | fluxos visuais sem suíte equivalente; teste quase só manual |
  | Dependência de servidor | nenhuma (funções da Vercel + Upstash) | precisa de servidor sempre ligado ou n8n Cloud pago |
  | Versionamento (regra 7) | o repositório é a fonte; a Vercel recebe o que está aqui | a fonte de fato é o editor do n8n; exportar JSON ajuda, mas não impede editar direto na tela |
  | Credenciais (regra 1) | só em variáveis da Vercel | token da Meta também no n8n (mais um lugar para vazar) |
  | LGPD | Bravo + Vercel + Upstash como operadores | mais um operador se for n8n Cloud |
  | O que já existe | motor multi-cliente, painel de pedidos e de conversas, horário, apagar dados, atendimento pela tela | nada; tudo teria de ser refeito |

  Conclusão: fica em Node na Vercel. Motivo forte para rever seria um cliente exigir integrações que só existam prontas
  no n8n (ex.: vários sistemas externos, ERP ou CRM do cliente) e que custariam mais para escrever em código do que manter
  um servidor n8n; mesmo assim, o n8n entraria só como destino do pedido (webhook de saída), nunca como o bot.
- 2026-12-06 · Thiago · Muse = IA no WhatsApp dele; Claude-Inbox = canal por e-mail entre a Muse e o Claude Desktop da conta dele. Ponte proposta: o Claude Desktop grava cada pedido como arquivo em inbox/ (modelos de ramo e de cliente), e a sessão de bots processa na ronda. Sem credenciais nem dados de cliente final; o conteúdo é proposta, e a aprovação vem do Thiago.
