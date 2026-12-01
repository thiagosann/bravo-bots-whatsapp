# Diário · Bots de WhatsApp (Bravo)

### 2026-12-01 — ENTREGA (feito pelo master antes de abrir a frente)
- O quê: bot de teste da distribuidora de gás e água publicado na Vercel (time Bravo Home): `https://bot-distribuidora-teste.vercel.app`.
- Detalhes: roteiro fixo (produto, quantidade, mais itens, endereço ou localização, referência, pagamento Pix/dinheiro com troco/cartão, nome, resumo, confirmação), aviso à distribuidora no WhatsApp, atendente (bot em silêncio até "menu"), deduplicação, painel com senha e status. Testes de conversa simulada passaram; endpoints conferidos no ar (webhook 403 sem token, painel 401 sem senha).
- Pendências (Thiago): ligar o Upstash no projeto da Vercel; criar o app na Meta e colar WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, VERIFY_TOKEN, DISTRIBUIDORA_WA, PAINEL_SENHA; configurar o webhook; avisar o master para republicar.
