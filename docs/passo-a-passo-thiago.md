# Passo a passo do Thiago (o que é manual)

> Mantido pelo `gerente-bots`. Ordem pensada para colocar o bot no ar o mais rápido possível. Marque cada caixa ao terminar e avise na sessão de bots ("fiz até o passo X").
> **Credenciais:** cole só nas variáveis da Vercel. Nunca no chat, no GitHub ou no WhatsApp.
> Fontes da Meta: `docs/integracoes.md` (todas oficiais, consultadas em 01/12/2026).

Projeto na Vercel: **bot-distribuidora-teste** (time Bravo Home) · Settings › Environment Variables.
Endereços: admin `https://bot-distribuidora-teste.vercel.app/admin` (visão de todos os bots e clientes + checklist de integração) · webhook `https://bot-distribuidora-teste.vercel.app/api/webhook` · painel `https://bot-distribuidora-teste.vercel.app/painel/distribuidora-teste` (use sempre o endereço completo; `/painel` sozinho não abre nada). Conversas: `/painel/distribuidora-teste/conversas`.

---

## Fase 1 · Bot funcionando no número de teste (≈ 1–2 h, grátis)

### 1. Banco (Upstash Redis)
- [ ] Vercel › projeto `bot-distribuidora-teste` › **Storage** › Create/Connect › **Upstash Redis** (plano grátis) › conectar ao projeto (ambiente Production).
- [ ] Conferir que apareceram as variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN` (a Vercel cria sozinha).

### 2. App na Meta
- [ ] Entrar em **developers.facebook.com** › My Apps › **Create App** › tipo **Business** › adicionar o produto **WhatsApp**. Vincular ao portfólio empresarial (Business Manager) da Bravo ou da distribuidora.
- [ ] WhatsApp › **API Setup**: a Meta cria um **número de teste**. Anote o **Phone number ID** (não é o número, é um ID).
- [ ] Em **To**, cadastre os celulares que vão testar (o seu, o do sócio, o celular que recebe os pedidos) e confirme o código que chega em cada um.
- [ ] Copie o **token temporário** (vale ~24 h; serve só para testar hoje).
- [ ] App › **Configurações › Básico** › **Chave secreta do app** (App Secret) › Mostrar.

### 3. Variáveis na Vercel (Settings › Environment Variables, ambiente Production)
| Variável | O que colar |
|---|---|
| `WHATSAPP_TOKEN` | token (temporário agora; permanente na fase 2) |
| `WHATSAPP_PHONE_ID` | Phone number ID do passo 2 |
| `APP_SECRET` | chave secreta do app (**obrigatória**: sem ela o bot recusa tudo) |
| `VERIFY_TOKEN` | uma palavra secreta inventada por você (ex.: 20 letras aleatórias) |
| `DISTRIBUIDORA_WA` | celular(es) que recebem os pedidos, só números com 55 e DDD, separados por vírgula (ex.: `5588999990000`) |
| `PAINEL_SENHA` | senha do painel, **20 caracteres ou mais** (menor que isso o painel recusa: "senha fraca") |
| `PIX_CHAVE` | opcional: chave Pix mostrada ao cliente |
| `ADMIN_SENHA` | senha do painel admin da Bravo, **20+ caracteres** e **diferente** de `PAINEL_SENHA` |

- [ ] Avisar na sessão de bots: **"variáveis coladas"**. A gente republica (as variáveis só valem depois de uma nova publicação).

### 4. Ligar o webhook
- [ ] Meta › WhatsApp › **Configuration** › Webhook › Edit: URL `https://bot-distribuidora-teste.vercel.app/api/webhook` e o mesmo `VERIFY_TOKEN` › Verify and save.
- [ ] Em Webhook fields, **Subscribe** no campo **messages**.

### 5. Testar
- [ ] Abrir `/admin` (usuário qualquer, senha = `ADMIN_SENHA`) › Clientes › `distribuidora-teste`: o checklist deve estar ✅ em tudo o que é seu (variáveis, número, webhook). O item "aviso de privacidade com contato/link" fica ❌ até o advogado entregar o texto e a equipe preencher; isso não impede o teste. O `distribuidora-teste` aceita tanto os nomes de variável desta página quanto os novos (`WA_PHONE_ID__DISTRIBUIDORA_TESTE` etc.).
- [ ] Do seu celular cadastrado, mande "oi" para o número de teste e faça um pedido completo.
- [ ] Conferir: pedido chega no(s) celular(es) de `DISTRIBUIDORA_WA` e aparece no painel (usuário = seu nome, que aparece como atendente; senha = `PAINEL_SENHA`).
- [ ] Testar o painel de conversas: pedir "atendente" pelo celular, abrir o link do aviso, **Assumir**, responder, **Devolver ao robô**.
- [ ] Seguir o roteiro manual de `docs/testes/distribuidora.md` (parte "só no celular") ou só avisar que a equipe guia.

---

## Fase 2 · Primeiro cliente real (≈ 3–5 dias úteis, a maior parte é espera da Meta)

### 6. Decisões e contratações (só você aprova)
- [ ] **Gás × política da Meta:** perguntar por escrito (suporte da Meta Business ou um parceiro oficial) se venda/entrega de **gás de cozinha (GLP)** pelo WhatsApp Business é permitida. Sem isso, há risco de banimento do número. Água não tem esse risco.
- [ ] **Vercel Pro** (US$ 20/mês): os termos do plano grátis (Hobby) não permitem uso comercial.
- [ ] **Forma de pagamento na conta do WhatsApp (Meta)**: Meta Business Suite › Configurações › Pagamentos. Sem ela, depois das 1.000 mensagens de atendimento grátis do mês, a Meta para de entregar.
- [ ] Aprovar o teto de custo da Meta: ≈ R$ 0,035 por mensagem (≈ R$ 0,385 por pedido) depois das 1.000 grátis por número/mês (`docs/custos.md`).

### 7. Número próprio (chip novo)
- [ ] Chip ativo num celular qualquer, **sem instalar WhatsApp nele** (número que já está no WhatsApp não pode ser registrado sem antes ser apagado).
- [ ] Meta › WhatsApp › API Setup (ou WhatsApp Manager) › **Add phone number** › nome de exibição (nome do negócio, ex.: "Distribuidora X") › receber o código por **SMS ou ligação** › confirmar.
- [ ] Aguardar o nome de exibição ser aprovado e o número ficar **Connected**.
- [ ] Trocar `WHATSAPP_PHONE_ID` na Vercel pelo ID do número novo (distribuidora-teste) — ou, para um cliente novo, criar `WA_PHONE_ID__<SLUG>`, `EQUIPE_WA__<SLUG>` e `PAINEL_SENHA__<SLUG>` (opcionais `PIX_CHAVE__<SLUG>`, `WA_TOKEN__<SLUG>`), conforme `docs/clientes.md`.

### 8. Token permanente
- [ ] business.facebook.com › Configurações do negócio › **Usuários do sistema** › Adicionar (função *Funcionário*) › Atribuir ativos: o app e a conta do WhatsApp.
- [ ] **Gerar token** › app › permissões `whatsapp_business_messaging` e `whatsapp_business_management` › sem expiração › colar em `WHATSAPP_TOKEN` na Vercel.

### 9. Modelo de mensagem do aviso de pedido
Serve para o aviso chegar à equipe mesmo quando o celular da equipe não falou com o bot nas últimas 24 h.
- [ ] WhatsApp Manager › **Modelos de mensagem** › Criar:
  - Categoria: **Utilidade** (Utility) · Nome: `aviso_novo_pedido` · Idioma: **Português (BR)** (`pt_BR`)
  - Corpo (copie exatamente):
    ```
    Novo pedido #{{1}} recebido pelo WhatsApp.
    Cliente: {{2}}
    Total: {{3}}
    Veja o endereço e os itens no painel: {{4}}
    Atualize o status no painel quando o pedido sair para entrega.
    ```
  - Exemplos para a Meta: `{{1}}` = 15 · `{{2}}` = Maria · `{{3}}` = R$ 124,00 · `{{4}}` = https://bot-distribuidora-teste.vercel.app/painel/distribuidora-teste
- [ ] Aguardar **Aprovado** (até 24 h). Sem conteúdo promocional, senão vira Marketing (≈ 9× mais caro).

### 10. Dados do cliente real
- [ ] **Horário de funcionamento real**: hoje está de exemplo (seg–sáb 07:00–20:00, dom 08:00–12:00); fora dele o bot avisa "fechado" e aceita pedido agendado.
- [ ] Mandar para a equipe (pode ser numa planilha ou foto): produtos e preços, taxa de entrega, bairros atendidos, horário de funcionamento, formas de pagamento, chave Pix, celulares que recebem pedidos, nome que aparece no WhatsApp.
- [ ] Combinar com o cliente o prazo de guarda dos dados (proposta: pedido completo 90 dias; depois só anônimo) e o termo de tratamento de dados (LGPD; idealmente revisado por advogado).

### 11. Liberar
- [ ] Teste completo no número próprio com os celulares da equipe.
- [ ] **Seu OK explícito** na sessão de bots: "pode liberar para clientes".
- [ ] Divulgar o número para os clientes da distribuidora.

---

## Novos clientes
Cada cliente novo: dados do passo 10 + um número (passo 7) + uma variável ou duas na Vercel. O passo a passo técnico fica em `docs/clientes.md`.

---

## Integrar um cliente novo (depois do primeiro)

Tudo do lado do código já está pronto: o motor atende vários clientes, cada um com o **bot** do seu ramo (treinado em `ramos/<bot>/instrucoes.md`) e a **config** do negócio (`clientes/<slug>/config.js`). O que falta é sempre manual seu:

C1. **Mande à equipe os dados do negócio:** nome, ramo (qual bot: hoje só `gas-agua`; outro ramo = a equipe treina um bot novo), produtos e preços, horário, área/taxa, pagamentos, chave Pix, celulares da equipe que recebem os avisos.
   - Alternativa: abra `/admin/novo-cliente`, preencha e mande o arquivo gerado. A equipe faz o commit e publica (o repositório é a fonte).
C2. **Número:** chip novo, sem WhatsApp instalado › Meta › WhatsApp Manager › **Add phone number** › nome de exibição › código por SMS/ligação. Anote o **Phone number ID**.
C3. **Variáveis na Vercel** (Settings › Environment Variables › Production). `<SLUG>` = slug do cliente em maiúsculas, com `_` no lugar de `-` (o `/admin/clientes/<slug>` mostra os nomes exatos):
   - `WA_PHONE_ID__<SLUG>`: Phone number ID do passo C2
   - `EQUIPE_WA__<SLUG>`: celulares da equipe do cliente (55 + DDD + número, separados por vírgula)
   - `PAINEL_SENHA__<SLUG>`: senha do painel desse cliente (20+ caracteres, única)
   - opcionais: `PIX_CHAVE__<SLUG>`, `WA_TOKEN__<SLUG>` (só se o número estiver em outra conta da Meta)
C4. **Webhook:** se o número está na mesma conta/app da Meta, nada a fazer (o mesmo webhook atende todos). Se for outra conta: Meta › WhatsApp › Configuration › mesma URL e `VERIFY_TOKEN`, campo **messages**.
C5. **Modelo de mensagem** `aviso_novo_pedido` aprovado na conta desse número (mesmo texto do passo 9 da fase 2).
C6. **Avise "cliente X pronto"**: a equipe ativa o cliente (`ativo: true`), publica e confere o checklist no `/admin/clientes/<slug>`.
C7. **Teste** do seu celular no número novo (roteiro em `docs/testes/plataforma.md`) e **seu OK** para liberar (`status: "producao"`).
