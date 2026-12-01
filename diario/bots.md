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
