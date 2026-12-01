# Arquitetura (v0, ponto de partida em 01/12/2026)

> A completar pelo `arquiteto-bots`. Este é o retrato do que já existe.

## O que está no ar
- **Bot de teste da distribuidora** (`bots/distribuidora/`), Vercel (time Bravo Home, Hobby), banco **Upstash Redis** (a ligar pelo Thiago), WhatsApp **Cloud API** com número de teste da Meta.
- Endereços: webhook `https://bot-distribuidora-teste.vercel.app/api/webhook`, painel `https://bot-distribuidora-teste.vercel.app/painel` (senha).

## Fluxo de uma mensagem (hoje)
Cliente → Meta → `POST /api/webhook` → lê a etapa da conversa no Redis → `lib/fluxo.js` decide a resposta → envia pela API da Meta → grava a etapa. Pedido confirmado → grava no Redis → avisa a distribuidora no WhatsApp → aparece no painel.

## Peças
| Peça | Arquivo | Papel |
|---|---|---|
| Webhook | `api/webhook.js` | verificação, assinatura (opcional), deduplicação, orquestração |
| Roteiro | `lib/fluxo.js` | máquina de estados pura (testável sem a Meta) |
| Envio | `lib/wa.js` | texto, botões (até 3), lista (até 10) |
| Banco | `lib/store.js` | sessões (2 h), pedidos (90 dias), contador |
| Catálogo | `lib/catalogo.js` | produtos, preços, pagamentos (exemplo) |
| Painel | `api/painel.js` | pedidos do dia, mudar status |

## Pontos em aberto (para o arquiteto)
1. Motor multi-cliente: separar o roteiro genérico da configuração de cada cliente.
2. Banco definitivo: Redis basta para sessão; pedidos e relatórios pedem Postgres (Supabase pago ou Neon).
3. Aviso à distribuidora fora da janela de 24 h: modelo de mensagem aprovado.
4. Atendimento humano: com a API oficial o número não fica no app; a equipe responde por outro número ou por uma tela de atendimento.
5. IA opcional para texto livre ("manda 2 gás na rua tal").
6. Produção: número próprio, empresa verificada, token permanente, plano pago da Vercel (uso comercial).
