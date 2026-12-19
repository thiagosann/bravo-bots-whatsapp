# Testes do bot da distribuidora (gás e água)

Responsável: `qa-bots`. Código: `bots/distribuidora/`, **versão 0.7.0** (plataforma: bots por Markdown, admin, IA opcional desligada), estado de **2026-12-06**.
**`npm test`: 202 testes, 202 verdes** (rodada final do dev-bots, 2026-12-06; deploy de teste `dpl_FV1ZnR3gZT8mSi6aVCjYvLyPkgBJ`).
As seções 1 a 8 são o roteiro original (motor multi-cliente, 2026-12-01, versão 0.3.0, 80 testes na época) e continuam valendo como casos; a seção 9 é a da plataforma, com a situação de cada BUG novo (9.6) e das divergências (9.8). O que está errado fica na seção 4/9.6 (BUG-nn) e o que depende de decisão na seção 5 (OBS-nn).

## 1. Estado do teste automático (2026-12-01)

Comando: `cd bots/distribuidora && npm test` (`node --test test/*.test.mjs`). Usa Redis em memória, Meta simulada (`test/ajuda.mjs`) e relógio fixo (quarta 02/12/2026 10:00 em Fortaleza). Nada sai para a Meta.
**Resultado (em 2026-12-01): 80 testes, 80 verdes, 0 falhas.** Hoje (2026-12-06, versão 0.7.0): 202 testes, 202 verdes; os arquivos novos da plataforma e da rodada final estão no `bots/distribuidora/LEIA.md` ("Testes"). O antigo `teste-conversa.mjs` não existe mais; os arquivos agora são:

| Arquivo | O que cobre (nº da saída do `npm test`) |
|---|---|
| `avisos.test.mjs` (1-6) | Aviso à equipe: texto recusado cai no modelo `aviso_novo_pedido` (4 parâmetros); modelo recusado ou ausente só conta "aviso que falhou" e o painel mostra; status `failed` da Meta dispara o modelo uma vez; atendente não usa o modelo de pedido; nunca manda modelo a quem não é da equipe |
| `clientes.test.mjs` (7-13) | Config válida/errada; isolamento entre dois clientes (sessão, pedidos, numeração, painel); `phone_number_id` desconhecido ignorado; variável nova tem prioridade sobre a antiga; mesmo `phone_number_id` em dois clientes = nenhum atende; lote de mensagens; `/painel` redireciona e slug desconhecido = 404 |
| `horario.test.mjs` (14-17) | `situacao()` no fuso; fechado aceita pedido agendado; aberto não agenda; `aceitarAgendado:false` |
| `lgpd.test.mjs` (18-22) | Aviso de privacidade só na 1ª mensagem; contato/link da config; "apagar meus dados" (confirma, apaga, anonimiza só os do contato); "não" não apaga; prazos de retenção |
| `novo-cliente.test.mjs` (23) | `npm run novo-cliente` cria config válida e registra no índice |
| `painel.test.mjs` (24-34) | Senha, 401, senha com ":", 1 LRANGE + 1 MGET, CSRF, mudança de status válida, limite de 10 senhas erradas (429), navegação de dias, total do dia, aviso ao cliente em "Saiu"/"Entregue" |
| `roteiro.test.mjs` (35-45) | Cancelar por frases; sim/não por texto; referência "não"; troco; nome "ok"; "voltar"; "Corrigir" por parte; gás ambíguo; sessão expirada avisa; atendente repetido; Pix sem chave |
| `webhook.test.mjs` (46-80) | GET de verificação; 503 sem `APP_SECRET`; assinatura; pedido completo; mensagem repetida; localização + Pix; atendente; mensagem da distribuidora; áudio em cada etapa; imagem/figurinha/reação/emoji/não suportado/localização no pagamento; confirmação dupla (3 testes) e falha no envio; versão da Graph API; lista com 10+ produtos; "atendente" como 1ª mensagem; mensagem sem `from` |

**O automático não cobre** (por isso os scripts exploratórios da seção 4 e o celular da seção 6): Redis real (Upstash), expiração real de 2 h, vários endereços/formatos de número, mudança de preço depois do pedido, taxa de entrega diferente de zero, Corrigir + voltar, meia-noite/domingo no painel, `?dia=` inválido, equipe sem número, falha de Redis, frases de "apagar meus dados" com pontuação, `horario.semana` vazio, slug com maiúscula no painel.

Legenda das colunas: **Auto** = coberto pelo `npm test` (`sim` + arquivo, `parcial`, `não`). **Cel.** = só vale de verdade no número de teste da Meta (`sim`) ou basta rodar o código e repetir uma vez no celular (`não`). **Expl.** = verificado por script descartável do QA (fora do repo) nesta rodada.

Notação: `[Botão]` = toque; `(lista) X` = item da lista "Ver produtos"; `"texto"` = digitado. Produtos de exemplo (`distribuidora-teste`): Gás P13 R$ 110, Gás P45 R$ 420, Água 20 L R$ 14, Água 10 L R$ 9; taxa 0; pagamentos Pix, Dinheiro, Cartão na entrega. Horário de teste: seg-sáb 07:00-20:00, dom 08:00-12:00, `aceitarAgendado: true`.

## 2. Casos de teste

### 2.1 Caminho feliz e itens

| Nº | Entrada | Resultado esperado (código atual) | Auto | Cel. |
|---|---|---|---|---|
| CT-01 | "oi" > (lista) Gás P13 > [2] > [Não, continuar] > "Rua das Flores, 123, Centro" > "casa azul" > [Cartão na entrega] > [Pode usar] > [Confirmar] | Saudação com lista (na 1ª mensagem do contato, aviso de privacidade no corpo); pergunta qtd; "Anotado"; endereço; referência; total e pagamento; nome do perfil; resumo; "Pedido #N recebido, previsão 30 a 50 minutos". Equipe recebe "NOVO PEDIDO #N" com `wa.me`. Aparece no painel como "Novo". | parcial: pedido com dinheiro/troco e com Pix (webhook.test); cartão não | sim |
| CT-02 | Gás P13 [2] > [Adicionar outro] > Água 20 L "3" > [Não, continuar] > resto igual | Resumo com 2 linhas e total R$ 262,00 | sim (webhook.test pedido completo) | não |
| CT-03 | Os 4 produtos, 1 de cada | Total R$ 553,00 | não | não |
| CT-04 | Gás P13 [2] > [Adicionar outro] > Gás P13 [1] | **Substitui** (não soma): fica 1x; o repetido vai para o fim da lista; sem aviso de troca. Ver OBS-09. Expl. | não | não |
| CT-05 | Pix com `PIX_CHAVE` definida | Confirmação traz "Chave Pix: ... (R$ total)" | sim (roteiro.test Pix com chave) | sim |
| CT-06 | Pix **sem** chave | Confirmação diz "O Pix (R$ x) é feito na entrega." (OBS-14 resolvida) | sim (roteiro.test) | não |
| CT-07 | Total grande (Gás P45 x20 = R$ 8.400) | Aceito, sem limite de valor. Valores acima de mil saem sem separador ("R$ 8400,00"). | não | não |
| CT-08 | Taxa de entrega > 0 (config `entrega.taxa: 5`) | Pergunta de pagamento mostra "(com entrega de R$ 5,00)", mas resumo, aviso da equipe e painel mostram só os itens e um total maior (R$ 220 + 5 = R$ 225). Ver BUG-09. Expl. | não | não |
| CT-09 | Centavos: produto R$ 9,90 x3 + 0,10 + 0,20 + taxa 0,30 | Total gravado 30.300000000000004 (exibido R$ 30,30). Ver BUG-14. Expl. | não | não |

### 2.2 Voltar, corrigir e cancelar

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-10 | No resumo, [Corrigir] | Lista "O que você quer corrigir?" (Produtos, Endereço, Pagamento, Nome). O resto do pedido é mantido. | sim (roteiro.test Corrigir) | sim |
| CT-11 | "corrigir" ou "não" digitado no resumo | Igual ao CT-10. "ok"/"sim" confirma. Na lista, "endereço"/"nome" digitados funcionam; "o endereço" não (repete a lista). Expl. | parcial | não |
| CT-12 | "voltar" em cada etapa | Volta uma etapa com a pergunta dela e **nunca é gravado como valor**. No produto sem itens repete o menu. Em humano: silêncio. | sim (roteiro.test voltar) | não |
| CT-13 | "menu", "inicio", "recomecar", "novo pedido" em qualquer etapa | Zera e mostra a saudação com a lista. Expl. (9 etapas) | parcial | sim |
| CT-14 | [Cancelar] no resumo | "Pedido cancelado." Nada vai para a equipe. | sim (roteiro.test cancelar) | sim |
| CT-15 | "cancelar", "cancela", "quero cancelar", "cancelar pedido", "pode cancelar o pedido por favor" em cada etapa | Cancela em todas, mesmo nas de texto livre. Expl. (9 etapas) | sim (roteiro.test) | não |
| CT-16 | "cancelar" em modo atendente | Responde "Pedido cancelado" e **sai do modo humano** (o robô volta a falar). Ver OBS-13. Expl. | não | não |
| CT-17 | Cancelar pelo painel | Muda o status; o cliente **não** é avisado (decisão pendente, OBS-16) | sim (painel.test) | não |
| CT-18 | Corrigir > Produtos: escolher outro produto e quantidade | Itens zerados e refeitos; volta ao resumo com chave nova. **Troco antigo não é revalidado** (BUG-02). Expl. | parcial (roteiro.test Corrigir) | não |
| CT-19 | Corrigir > Endereço: digitar novo / mandar localização | Volta direto ao resumo (referência é pedida de novo antes). Expl. | parcial | sim (localização) |
| CT-20 | Corrigir > Pagamento: Dinheiro > troco; ou Pix | Volta ao resumo; troco zerado ao reescolher. Expl. | parcial | não |
| CT-21 | Corrigir > Nome | Volta ao resumo com o novo nome. Expl. | parcial | não |
| CT-22 | **Corrigir > Endereço > "voltar" > [Não, continuar] > [Confirmar]** | **Pedido é confirmado sem endereço e sem localização.** Ver BUG-01. Expl. | não | não |
| CT-23 | Corrigir > Pagamento (dinheiro, troco 300) > "voltar" > responder referência | Resumo volta com "Dinheiro · sem troco" (troco perdido). Ver BUG-01. Expl. | não | não |
| CT-24 | "voltar" duas vezes após a quantidade e escolher outro produto | O item antigo continua no pedido (fica 2 linhas). Ver BUG-20. Expl. | não | não |
| CT-25 | "menu" no meio do Corrigir | Zera tudo (carrinho perdido). Expl. | não | não |

### 2.3 Texto em vez de botão

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-30 | Produto digitado: "gás", "agua" | Mais de um produto combina: mostra só as opções (Gás P13/P45; Água 20/10) com "Falar com atendente". Expl. | sim (roteiro.test gás ambíguo) | não |
| CT-31 | "p13", "p45", "gás p13", "Água 10 L" | Escolhe o único produto que combina | parcial | não |
| CT-32 | "botijão", "quero um botijão de gás", "quero 2 gás e 1 água", "2 gás" | Não reconhece: repete o menu **sem dizer que não entendeu**. A config de teste não tem `apelidos`. Ver OBS-06 / BUG-13. Expl. | não | não |
| CT-33 | "a", "l" (letra solta) | Não escolhe produto (OBS-06 parcial resolvida) | sim (roteiro.test) | não |
| CT-34 | "2", "3" no passo do produto (cliente pensando em quantidade) | "2" escolhe Água 20 L e "3" escolhe Gás P13 (por coincidir com "13"), sem avisar; "1" mostra opções. Ver BUG-12. Expl. | não | não |
| CT-35 | Quantidade: "3", "  4 ", "20", "3x", "2 galões", "05", "+3" | Aceitos (lê o número do começo) | parcial ("3") | não |
| CT-36 | Quantidade: "0", "21", "dois", "abc", "0x10" | "Me diga a quantidade em número, de 1 a 20." + botões; produto mantido. "1,5" vira 1; "1e1" vira 1. Ver OBS-07. Expl. | não | não |
| CT-37 | "Quer mais?": "sim", "não", "nao", "continuar", "só isso", "adicionar outro", "nada" | Reconhecidos | sim (roteiro.test sim/não) | não |
| CT-38 | Pagamento digitado: "pix", "dinheiro", "cartão", "p", "d", "c" | Reconhece pelo começo do nome ou id. "credito", "débito" não reconhecem (repete a pergunta) | parcial | não |
| CT-39 | Troco: "300", "R$ 250,00", "250 reais", "300,50" | Aceitos se maiores que o total; o texto digitado é gravado como veio | sim ("300"; roteiro.test) | não |
| CT-40 | Troco: "n", "não", "sem troco", "não preciso", "valor certo" | Sem troco | sim (roteiro.test) | não |
| CT-41 | Troco: "sim" | Pergunta "Para quanto é o troco?" | sim (roteiro.test) | não |
| CT-42 | Troco menor que o total ("200" com total 220), texto sem número ("duzentos e cinquenta") | Não aceita; repete com o total na mensagem | sim (roteiro.test) | não |
| CT-43 | Troco: "troco p/ 300", "1.000", "2 notas de 100", "220" (igual ao total) | "troco p/ 300" é aceito e vira "troco para troco p/ 300"; "1.000" é lido como 1,00 e recusado; "2 notas de 100" não reconhecido; "220" igual ao total é aceito. Ver BUG-14. Expl. | não | não |
| CT-44 | Resumo: "sim", "ok", "confirmar", "isso", "pode ser" | Confirma. "não" abre a lista do Corrigir | sim (roteiro.test) | não |

### 2.4 Endereço, localização e referência

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-50 | Endereço "abc", "Centro" (menos de 8 caracteres) | "Preciso do endereço completo" | sim (webhook.test "abc") | não |
| CT-51 | "Rua das Flores", "aaaaaaaa", "12345678", "oi tudo bem", "cadê meu pedido" | **Aceitos como endereço** (regra: 8+ caracteres). Ver OBS-02 / BUG-13. Expl. | não | não |
| CT-52 | Localização "Localização atual" (sem nome) | Aceita; resumo "(localização enviada)"; equipe recebe "(localização)" + link do Google Maps | parcial (simulada com nome "Casa") | **sim** |
| CT-53 | Localização de um lugar com nome/endereço | Endereço = "nome · endereço"; resumo mostra só o nome ("Casa"); mapa vai para a equipe | parcial | **sim** |
| CT-54 | Localização na referência, pagamento, troco, nome ou resumo | "Não entendi" + repete a pergunta; a localização não é gravada | sim (webhook.test localização no pagamento) | sim |
| CT-55 | Referência: "casa azul" | Guarda e mostra no resumo e no aviso | sim | não |
| CT-56 | Referência: [Pular], "pular", "não", "nao", "nenhuma", "sem referência" | Sem referência. "-" **não** pula (é tratado como mensagem sem conteúdo: "Não entendi") | sim (roteiro.test), "-" Expl. | não |
| CT-57 | Endereço muito longo (1.300 caracteres) | Aceito; o corpo do botão do resumo é cortado em 1024 e **perde pagamento e nome**. Ver BUG-11. Expl. | não | não |
| CT-58 | Localização vazia/malformada (sem latitude) | Aceita como endereço vazio, sem link de mapa (a Meta sempre manda coordenadas; só para registro). Expl. | não | não |

### 2.5 Nome

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-60 | [Pode usar] | Usa o nome do perfil | sim | sim (nome real) |
| CT-61 | Digitar "João", "Zé" | Usa o digitado (mínimo 2 caracteres) | sim ("João") | não |
| CT-62 | "ok", "sim", "pode usar" | Usa o nome do perfil, nunca vira "ok" (OBS-12 resolvida). Sem perfil: pergunta de novo | sim (roteiro.test) | difícil (contato sem nome de perfil) |
| CT-63 | "não" | "Tudo bem. Escreva o nome..." | sim (roteiro.test) | não |
| CT-64 | "oi", "ajuda", "horário", "cadê meu pedido" no passo do nome | Gravados como nome. Ver BUG-13. Expl. | não | não |
| CT-65 | Emoji só ("🙂", "--") | "Não entendi" + repete a pergunta | sim (emoji solto) | não |
| CT-66 | Nome com `*`, emoji, `<tags>` | Aceito; painel escapa o HTML; no WhatsApp `*` e `_` podem formatar | não | sim |

### 2.6 Atendente e silêncio

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-70 | Lista > "Falar com atendente" | Cliente: "Já chamei uma pessoa..."; equipe: "Cliente pediu atendente" com `wa.me`; bot em silêncio | sim (webhook.test) | sim |
| CT-71 | Em modo humano: "oi", "obrigado", áudio | Silêncio (e a sessão de 2 h é renovada) | sim | sim |
| CT-72 | Em modo humano: "menu" | Saudação e lista | sim | sim |
| CT-73 | "atendente", "humano", "pessoa", "falar com o atendente" em qualquer etapa | Vira modo humano; o carrinho fica guardado (só "menu" o zera) | sim (webhook.test 1ª msg e menu); etapas Expl. | não |
| CT-74 | "atendente" como 1ª mensagem | Chama o atendente (OBS-13a resolvida) | sim (webhook.test) | não |
| CT-75 | "atendente" de novo em menos de 10 min | "Já avisei a equipe há pouco"; equipe não é avisada de novo (OBS-13b resolvida); depois de 10 min avisa de novo | sim (roteiro.test) | não |
| CT-76 | Modo humano e 2 h sem mensagem do cliente | Sessão expira: o robô volta com o menu **no meio da conversa com a pessoa**. Ver OBS-13d. Expl. | não | não (esperar 2 h) |
| CT-77 | Equipe sem número configurado (`EQUIPE_WA` vazia) e cliente pede atendente ou confirma pedido | Cliente é informado normalmente; **ninguém na equipe é avisado, sem log e sem contador no painel**. Ver BUG-03. Expl. | não | não |

### 2.7 Sessão, repetição, remetente e tipos de mensagem

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-80 | Esperar mais de 2 h no meio do pedido e escrever/tocar botão antigo | Aviso "Seu pedido anterior expirou" (uma vez) e saudação nova (OBS-15 resolvida) | parcial (roteiro.test simula a expiração apagando a sessão) | **sim** (Redis real) |
| CT-81 | Depois do pedido: "obrigado", "cadê meu pedido?", "quanto tempo demora?" | Reabre o menu/saudação; não responde sobre o pedido. Ver OBS-17. Expl. | sim (reação ignorada, webhook.test) | não |
| CT-82 | Mesma mensagem entregue duas vezes (mesmo `id`) | A segunda é ignorada | sim | não |
| CT-83 | Cliente digita o mesmo texto 2 vezes (ids diferentes) | Processa as duas | não | sim |
| CT-84 | Mensagem do número da equipe (`EQUIPE_WA`/`DISTRIBUIDORA_WA`) | Ignorada, sem resposta | sim | **sim** (formato do número, OBS-18) |
| CT-85 | Dois números na equipe (vírgula, espaços, traços, `+`) | Os dois são ignorados como clientes e os dois recebem o aviso | parcial | **sim** |
| CT-86 | Áudio, imagem, vídeo, documento, figurinha, contato, reação em cada etapa | "Não entendi essa mensagem. Por favor, escreva ou toque nos botões." + repete a pergunta, sessão igual. Reação depois do pedido: silêncio. Em modo humano: silêncio. Como 1ª mensagem: aviso de privacidade (reação) ou "Não entendi" + menu (áudio). (OBS-01 resolvida) | sim (webhook.test, 9 etapas + 6 tipos) | sim (áudio, foto, figurinha, reação reais) |
| CT-87 | Lote com várias mensagens do cliente num único envio | Todas processadas, na ordem (OBS-19 resolvida) | sim (clientes.test) | não (depende da Meta) |
| CT-88 | Mensagem sem `from` (só BSUID/username) | Ignorada com log sem dado pessoal; com `wa_id` usa o `wa_id` | sim | não |
| CT-89 | Item de lista antigo tocado nas etapas "quantidade" ou "mais algum" | Ignorado: repete a pergunta (na quantidade diz "Me diga a quantidade em número" antes). Ver BUG-19. Expl. | não | sim |

### 2.8 Confirmação dupla e falhas de envio

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-90 | [Confirmar] e depois o botão antigo de novo | 1 pedido; o 2º toque mostra o menu | sim (webhook.test) | sim |
| CT-91 | [Confirmar] 2-3 vezes ao mesmo tempo | 1 pedido (trava + chave de idempotência); os outros ficam sem resposta, com log `confirmacao_simultanea`. Expl. (3 simultâneos) | sim (webhook.test) | **sim** (toque duplo rápido) |
| CT-92 | Falha no envio da confirmação ao cliente | Pedido gravado, sessão fechada, não dá para duplicar; equipe ainda é avisada | sim (webhook.test) | sim (token inválido só em teste) |
| CT-93 | Redis falha no meio do processamento (1 comando) | **A mensagem é perdida sem resposta e o reenvio da Meta com o mesmo id é ignorado** (id já marcado). Ver BUG-07. Expl. | não | não |

### 2.9 Horário, pedido agendado, fuso (novos)

Relógio de teste: Fortaleza = UTC-3. Todos verificados por script (Expl.), além do automático indicado.

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-100 | "oi" com a loja aberta (qua 10:00) | Saudação normal; pedido sem `agendado` | sim (horario.test) | sim |
| CT-101 | "oi" fechado (qua 22:00) | Menu com aviso "Estamos fechados agora. Abrimos amanhã às 07:00. Você pode pedir agora..."; confirmação diz "será entregue a partir das 07:00 (amanhã)"; aviso da equipe com "AGENDADO" | sim (horario.test) | sim |
| CT-102 | Sábado 20:30 | Abre domingo: "08:00 (amanhã)" | sim (situacao) + Expl. | não |
| CT-103 | Domingo 07:30 | "a partir das 08:00" (hoje, sem "(amanhã)") | Expl. | não |
| CT-104 | Domingo 12:00 (hora exata do fechamento) | Fechado; próxima abertura segunda 07:00 "(amanhã)" | sim (situacao, "20:00 já é fechado") + Expl. | não |
| CT-105 | Domingo 23:50 e segunda 00:10 | 23:50 = "07:00 (amanhã)"; 00:10 = "07:00" (hoje). O dia do pedido muda à meia-noite local (e não à meia-noite UTC) | Expl. | sim (testar de verdade perto da meia-noite) |
| CT-106 | Pedido agendado feito no sábado à noite | Fica no **painel de sábado**, não no de domingo. Quem abre o painel de "hoje" no domingo às 08:00 não vê o pedido. Ver BUG-04. Expl. | não | não |
| CT-107 | Loja aberta ao começar o pedido e fecha antes do [Confirmar] | `aceitarAgendado: true`: pedido registrado como agendado e a mensagem diz que estamos fechados. `false`: "Fechamos enquanto você montava o pedido, ele não foi registrado" | sim (horario.test, caso false) + Expl. | não |
| CT-108 | Pedido começou fechado e o [Confirmar] foi dado já aberto | Sem `agendado`, "Previsão de entrega: 30 a 50 minutos" | Expl. | não |
| CT-109 | `aceitarAgendado: false`, fechado: 1ª mensagem | Só avisa que está fechado e quando abre; o aviso de privacidade vem junto na 1ª vez; não abre sessão | sim (horario.test) | não |
| CT-110 | `aceitarAgendado: false`, cliente com pedido em andamento, loja fecha, cliente escreve "menu" | Recebe "estamos fechados" mas a **sessão antiga continua**; se seguir digitando, só descobre no [Confirmar]. Ver BUG-17. Expl. | não | não |
| CT-111 | `horario.semana: {}` (config sem nenhum dia) | Config é aceita; o bot fica sempre fechado e escreve "Abrimos  às ." Ver BUG-15. Expl. | não | não |
| CT-112 | Faixas duplas no dia (08-12 e 14-24) e faixa 00:00-02:00 no dia seguinte | `situacao()` correta nos limites (14:30 aberto; 02:00 fechado) | Expl. | não |
| CT-113 | Pedido agendado: "Saiu para entrega" no dia seguinte, mais de 24 h depois da última mensagem do cliente | O aviso ao cliente é texto livre e a Meta pode recusar fora da janela de 24 h; só vai para o log [A CONFIRMAR em developers.facebook.com]. Ver OBS-28. | não | **sim** |

### 2.10 Aviso de privacidade e "apagar meus dados" (novos, LGPD)

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-120 | 1ª mensagem de um contato novo ("oi") | Aviso 🔒 no corpo do menu (nome, telefone, endereço e pedido por até 90 dias; como apagar) | sim (lgpd.test) | **sim** (ver se cabe e se lê bem no celular) |
| CT-121 | 2ª mensagem do mesmo contato | Sem aviso | sim | sim |
| CT-122 | 1ª mensagem é áudio/reação | Reação: só o aviso de privacidade. Áudio: "Não entendi" + menu com o aviso. O aviso não se repete depois. Expl. | não | não |
| CT-123 | `privacidade.contato` e `link` preenchidos na config | "...ou fale com X. Política: link" | sim (lgpd.test) | não |
| CT-124 | "apagar meus dados" (qualquer etapa; também como 1ª mensagem) | Pergunta [Sim, apagar]/[Não] | sim (lgpd.test) | sim |
| CT-125 | [Sim, apagar] (ou "sim", "apagar") | Apaga sessão e marcas; anonimiza os pedidos do contato (nome, telefone, endereço, referência, mapa, troco); mensagem "Pronto: ... N pedido(s)". Mensagem seguinte começa do zero, com o aviso de privacidade de novo. Pedidos de outro contato não mudam. Painel mostra "Dados pessoais apagados a pedido do cliente". | sim (lgpd.test) | sim |
| CT-126 | [Não] ou "não" | "Certo, nada foi apagado" | sim (lgpd.test) | não |
| CT-127 | Frases: "quero apagar meus dados pessoais", "apague meus dados", "remover meus dados" | Reconhecidas. **Não** reconhecidas: "Apagar meus dados!", "apagar meus dados." (com ponto/exclamação), "excluir minha conta", "LGPD: apagar dados", "esqueça meus dados". Ver BUG-05. Expl. | parcial | sim |
| CT-128 | Pedido ainda "Novo" ou "Saiu" e o cliente apaga os dados | Pedido fica sem endereço e telefone; a equipe não é avisada. Ver BUG-06. Expl. | não | não |
| CT-129 | Apagar no meio de um pedido e responder [Não] | O carrinho em andamento é perdido (sessão vira "fim"). Ver BUG-18. Expl. | não | não |
| CT-130 | Retenção: pedido guarda `retencaoDias` desde a criação (mudar status não renova); sessão 2 h; ids de mensagem 7 dias | Conferido nos TTLs | sim (lgpd.test) | sim (conferir TTL no Upstash) |

### 2.11 Aviso à equipe por modelo fora da janela de 24 h (novos)

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-140 | Novo pedido com a equipe dentro da janela | Texto livre com os dados do pedido | sim (avisos.test) | **sim** |
| CT-141 | Novo pedido com a janela fechada (equipe não escreveu ao bot nas últimas 24 h) | Meta recusa o texto (na hora ou por status `failed`); o bot envia o modelo `aviso_novo_pedido` com 4 parâmetros (nº, nome, total, link do painel), uma vez só | sim (avisos.test, simulado) | **sim** (depende do modelo aprovado) |
| CT-142 | Modelo ausente (`modeloAviso: null`) ou recusado | Só log e contador "Avisos à equipe que falharam neste dia" no painel | sim (avisos.test) | sim |
| CT-143 | Pedido de atendente com a janela fechada | Não usa o modelo de pedido; só conta a falha | sim (avisos.test) | sim |
| CT-144 | Status `failed` de mensagem comum / `delivered` | `failed` só conta; `delivered` ignorado; nunca manda modelo a quem não é da equipe | sim (avisos.test) | sim (acontece sozinho) |
| CT-145 | Modelo no celular: texto exato aprovado, link do painel clicável, nome com acento e emoji | Parâmetros sem quebra de linha; link `.../painel/<slug>` | não | **sim** |

### 2.12 Painel por cliente, senha, limite (novos)

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-150 | `/painel/<slug>` sem senha / senha errada / senha de outro cliente | 401 (e a senha de um cliente não abre o painel do outro) | sim (painel.test, clientes.test) | não |
| CT-151 | `/painel/<slug>` com a senha certa (qualquer usuário) | Lista os pedidos do dia (fuso do cliente), mais novos primeiro, recarrega a cada 60 s; mostra total do dia (sem cancelados), contagem por status e "Avisos à equipe que falharam" | sim | sim |
| CT-152 | `/painel` sem slug | Redireciona para o cliente padrão (o primeiro de `clientes/index.js`); POST nele = 404 | sim (clientes.test) | não |
| CT-153 | Slug inexistente em minúscula | 404. Com maiúscula ou "_" (`/painel/Distribuidora-Teste`) **redireciona para o painel do cliente padrão** (pede a senha de outro cliente). Ver BUG-16. Expl. | parcial | não |
| CT-154 | Senha com ":" | Funciona (usa tudo depois do 1º ":") (OBS-21 resolvida) | sim | não |
| CT-155 | 10 senhas erradas do mesmo IP | 429 por 15 min; outro IP continua. **Mesmo a senha certa recebe 429 do IP bloqueado** (risco numa rede compartilhada). O 1º acesso sem senha não conta. Senha certa antes do limite zera o contador. | sim (painel.test) + Expl. | não (precisa deploy; ver o IP real que a Vercel passa em `x-forwarded-for` [A CONFIRMAR]) |
| CT-156 | [Saiu para entrega], [Entregue], [Cancelar] | Mudança só nos saltos permitidos (novo>saiu/cancelado, saiu>entregue/cancelado); "Saiu" e "Entregue" **avisam o cliente** no WhatsApp (falha só vai para o log); "Cancelar" não avisa; pedido anonimizado não envia nada | sim (painel.test) | **sim** |
| CT-157 | POST sem token CSRF, token errado, outra origem ou `sec-fetch-site: cross-site` | 403 e nada muda | sim (painel.test) | não |
| CT-158 | Navegação: "← dia anterior", "hoje", "próximo dia →" (não aparece em hoje/futuro); `?dia=` com texto inválido | Mostra o dia pedido; texto inválido mostra hoje. **`?dia=2026-13-45` (formato certo, data impossível) dá erro 500.** Ver BUG-10. Expl. | sim (painel.test) + Expl. | não |
| CT-159 | Pedido feito às 23:50 Fortaleza (02:50Z do dia seguinte) | Fica no painel do dia local | Expl. | sim |
| CT-160 | Preço do produto muda na config depois de pedidos já feitos | **O painel recalcula cada linha com o preço novo** (linha R$ 260,00 num pedido de total R$ 220,00); produto removido aparece com R$ 0,00. Ver BUG-08. Expl. | não | não |
| CT-161 | Nome/endereço com `<`, `>`, aspas | Escapados no painel | sim (painel.test, nome escapado) | não |
| CT-162 | `/painel/<slug>` na Vercel com `?dia=` (rewrite `/painel/:slug` para `/api/painel?c=:slug`) | Query string preservada e POST do formulário funciona | não | **sim** (só no deploy) |

### 2.13 Multi-cliente e isolamento (novos)

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-170 | Mesmo contato escreve para os números de dois clientes | Sessões, pedidos, numeração (#1 em cada), painel e privacidade separados (prefixo `t:<slug>:`) | sim (clientes.test); Expl. (sessão no B não aparece no A) | **sim** (2 números de teste) |
| CT-171 | Mensagem para `phone_number_id` desconhecido, vazio ou de cliente `ativo: false` | Sem resposta; log sem dado pessoal | sim (clientes.test) | não |
| CT-172 | Mesmo `phone_number_id` em dois clientes | Nenhum atende (log de erro) | sim (clientes.test) | não |
| CT-173 | Nome novo da variável vs. nome antigo (`WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `PIX_CHAVE`) | O novo tem prioridade; o antigo vale só para `distribuidora-teste` | sim (clientes.test) | não |
| CT-174 | Equipe do cliente A escreve ao número do cliente B | Tratada como cliente comum em B (a lista de equipe é por cliente). Expl. | não | não |
| CT-175 | Cliente B sem `WA_TOKEN__B` | Usa o `WHATSAPP_TOKEN` geral (token de outro cliente/da conta). Funciona na mesma conta Meta; ver OBS-26. Expl. | não | **sim** |
| CT-176 | Textos do cliente (`textos`) e nome (`{loja}`) | Saudação, fechado, privacidade e status usam os textos e o nome do cliente | parcial (lgpd.test sobrescrita) | sim |

### 2.14 Cliente novo com `npm run novo-cliente` (novos)

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-180 | `cd bots/distribuidora && npm run novo-cliente -- pizzaria-centro --bot gas-agua "Pizzaria Centro"` (`--bot` é obrigatório desde a plataforma) | Cria `clientes/pizzaria-centro/config.js` (com `bot: "gas-agua"`, `ativo: false`, `status: "teste"`, só os blocos que o bot usa) e registra no `index.js`; config passa em `validarCliente`; imprime as variáveis da Vercel a criar | sim (novo-cliente.test, rodada-final.test "BUG-28"); Expl. (cópia do repo no scratchpad) | não |
| CT-181 | Slug repetido, com maiúscula, "_", começando em "_" ou "-", 1 letra | Recusado com mensagem | parcial; Expl. | não |
| CT-182 | Slug "a--b", "ok" | Aceitos (não há regra contra "--" ou nomes sem sentido) | Expl. | não |
| CT-183 | Cliente criado e deploy feito **sem** criar as variáveis da Vercel | Fica inerte: nenhuma mensagem chega a ele; `/painel/<slug>` pede senha e dá 401 | Expl. | **sim** |
| CT-184 | Cliente criado, `WA_PHONE_ID__SLUG` definida, mas a config ainda tem "Produto exemplo 1/2" (R$ 10/20) e `ativo: true` | O bot atende com os produtos de exemplo. Ver OBS-27. | não | não |
| CT-185 | Conferir no `config.js` novo: produtos, preços, horário, taxa, pagamentos, previsão, `apelidos`, privacidade | Preenchidos com os dados reais; `npm test` verde; senha do painel 20+ caracteres (**não validada pelo código**) | parcial | sim |
| CT-186 | `ativo: false` | Bot em silêncio com o número (só log) | sim (clientes.test) | não |

### 2.15 Webhook e segurança

| Nº | Entrada | Resultado esperado | Auto | Cel. |
|---|---|---|---|---|
| CT-190 | `GET` de verificação: token certo / errado / `VERIFY_TOKEN` ausente | 200 com o desafio / 403 / 403 | sim (webhook.test) | sim (botão "Verificar" da Meta) |
| CT-191 | `POST` sem `APP_SECRET` configurado | **503** e nada é processado (OBS-23 resolvida) | sim (webhook.test) | não |
| CT-192 | `POST` com assinatura ausente / inválida / válida | 401 / 401 / 200 | sim (webhook.test) | sim (assinatura real da Meta) |
| CT-193 | Corpo que não é JSON (assinado) | 400 | não | não |
| CT-194 | Versão da Graph API: padrão v25.0; `WHATSAPP_API_VERSION` troca | URL de envio com a versão certa | sim (webhook.test) | sim |
| CT-195 | Logs da Vercel durante o teste inteiro | Nenhum telefone, nome, endereço, texto do cliente, token ou chave Pix; só `cliente` (slug), códigos e contagens | não (código revisado: `lib/log.js` e chamadas) | **sim** (ler os logs reais) |

## 3. Resultado das conversas exploratórias (2026-12-01)

Scripts descartáveis em `/tmp/claude-0/-home-user-bravo-bots-whatsapp/a07c7ba9-695f-5e1c-b0f9-7febb186de26/scratchpad/` (`a.mjs` a `k.mjs`, `nc/`), importando `test/ajuda.mjs`. Nada foi alterado no repositório. Foram cobertos: 9 etapas x 9 comandos globais (menu, atendente, voltar, cancelar, oi, ajuda, horário, preço, "cadê meu pedido"), troco (8 formas), quantidade (12 formas), produto digitado (7 formas), horário (6 horários limite e 5 situações de config), Corrigir por parte e Corrigir + voltar, pós-pedido, duplicação (3 [Confirmar] simultâneos: 1 pedido, **ok**), privacidade, apagar dados (8 frases), áudio/emoji, falha de Redis, equipe vazia, taxa, centavos, preço alterado, painel (dia inválido, limite de senha, slug), cliente novo e dois clientes. O que passou sem problema: um pedido por [Confirmar] mesmo com 3 simultâneos; pedido às 23:50 vai para o dia local; comandos "menu", "cancelar" e "voltar" funcionam em todas as 9 etapas; "atendente" funciona em todas; nenhum texto de comando é gravado como endereço/nome/referência (exceto frases livres); isolamento entre dois clientes; painel escapa HTML; slugs inválidos são recusados pelo `novo-cliente`.

## 4. BUGs encontrados

Gravidade: **bloqueia** = não liberar à distribuidora real antes de corrigir; **importante** = corrigir antes de depender do bot no dia a dia (ou aceitar por escrito); **menor** = pode ir depois. Não houve alteração de código.

| Id | Gravidade | Resumo |
|---|---|---|
| BUG-01 | **bloqueia** | Corrigir > Endereço > "voltar" > [Não, continuar] > [Confirmar] confirma o pedido sem endereço nem localização |
| BUG-02 | importante | Troco não é revalidado depois de Corrigir > Produtos (troco R$ 300 para total R$ 2.100) |
| BUG-03 | importante | Equipe sem número: cliente é informado, ninguém é avisado, sem log nem contador |
| BUG-04 | importante | Pedido agendado de sábado à noite fica no painel de sábado, não no de domingo |
| BUG-05 | importante | "apagar meus dados" com ponto/exclamação ou outras frases é ignorado (LGPD) |
| BUG-06 | importante | Apagar dados com pedido aberto deixa a equipe sem endereço nem telefone, sem aviso |
| BUG-07 | importante | Erro interno/Redis depois de marcar o id: mensagem perdida, sem resposta, e a Meta não consegue reenviar |
| BUG-08 | importante | Painel recalcula as linhas com o preço atual; mudou o preço, a linha não bate com o total gravado |
| BUG-09 | importante | Taxa de entrega não aparece no resumo, no aviso da equipe nem no painel (total não fecha com os itens) |
| BUG-10 | menor | `/painel/<slug>?dia=2026-13-45` dá erro 500 |
| BUG-11 | menor | Endereço longo corta o resumo em 1024 caracteres e esconde pagamento e nome |
| BUG-12 | menor | Número digitado no passo do produto escolhe produto por coincidência ("2" > Água 20 L, "3" > Gás P13) |
| BUG-13 | menor | Texto livre ("cadê meu pedido", "oi", "horário") vira endereço ou nome; sem resposta a "horário/ajuda/status" |
| BUG-14 | menor | Troco aceita texto cru ("troco p/ 300" > "troco para troco p/ 300"); "1.000" lido como 1,00; total com float sem arredondar |
| BUG-15 | menor | `horario.semana: {}` é aceito e gera "Abrimos  às ."; senha de painel "20+" não é validada |
| BUG-16 | menor | `/painel/<slug com maiúscula ou "_">` redireciona para o painel do cliente padrão em vez de 404 |
| BUG-17 | menor | Fechado e `aceitarAgendado:false`: "menu" não limpa a sessão antiga |
| BUG-18 | menor | "apagar meus dados" no meio do pedido e [Não] perde o carrinho |
| BUG-19 | menor | Item de lista antigo tocado na quantidade/"mais algum" é ignorado com mensagem confusa |
| BUG-20 | menor | "voltar" até o produto e escolher outro mantém o item antigo no pedido |

### Situação em 2026-12-02 (rodada de correções do dev-bots)

Todos os 20 corrigidos, cada um com teste automático que falha sem a correção (`test/correcoes.test.mjs`, nome do teste começa
pelo id; mutação conferida em BUG-01/02 e BUG-06). `npm test`: 140 verdes. Deploy `dpl_76N5BeLixdjYTLUuvJzxYXvCELHG`.

| Id | Situação | Como ficou |
|---|---|---|
| BUG-01 | **RESOLVIDO** | Validação central (`pendencia()` em `lib/fluxo.js`) antes do resumo e antes de criar o pedido: sem produtos, endereço/localização, pagamento, troco válido ou nome, o bot pergunta o que falta. Corrigir não apaga nada; "voltar" na 1ª pergunta da correção volta à lista do Corrigir com os valores antigos; botão Confirmar antigo na lista do Corrigir só mostra o resumo. 3 testes "BUG-01" |
| BUG-02 | **RESOLVIDO** | troco revalidado pela validação central ("O total agora é R$ 2100,00, então o troco para R$ 300,00 não serve mais") |
| BUG-03 | **RESOLVIDO** | equipe vazia: log `equipe_vazia` (erro, sem dado pessoal), contadores `aviso_falhou` e `equipe_vazia`, alerta no painel; atendente com texto neutro ("ficou registrado"). O texto padrão do atendente também deixou de prometer ("Avisei a nossa equipe... assim que possível") |
| BUG-04 | **RESOLVIDO** | pedido agendado: `dia` = dia da entrega; aparece no painel desse dia ("feito em dd/mm") e no do dia em que foi feito ("agendado para dd/mm", fora do total) |
| BUG-05 | **RESOLVIDO** | sem pontuação + palavras-chave (apagar/excluir/remover/esquecer... + dados/conta/cadastro, ou "LGPD") em frase de até 80 caracteres |
| BUG-06 | **RESOLVIDO** | pedido Novo/Saiu fica "apagar após concluir" e é anonimizado ao marcar Entregue/Cancelado; o cliente é avisado; o resto apaga na hora (documentado no `LEIA.md`) |
| BUG-07 | **RESOLVIDO** (pelo N-2) | teste "BUG-07" reproduz os passos: 500, marca liberada, reenvio respondido |
| BUG-08 | **RESOLVIDO** | pedido grava `nome` e `preco` por item, `subtotal` e `taxa`; painel e aviso usam o gravado |
| BUG-09 | **RESOLVIDO** | linha "• Entrega — R$ x" no resumo, no aviso à equipe e no painel |
| BUG-10 | **RESOLVIDO** | `?dia=` só aceita data real; senão abre hoje |
| BUG-11 | **RESOLVIDO** | endereço até 200 caracteres (N-8); se o resumo passar de 1024, os itens são resumidos e pagamento/nome sempre aparecem |
| BUG-12 | **RESOLVIDO** | número solto no produto: "Primeiro escolha o produto..." |
| BUG-13 | **RESOLVIDO** | cumprimento, só número ou uma palavra não viram endereço; "oi/ajuda/horário" não viram nome; comandos `horário`, `ajuda`, `cadê meu pedido`; produto não achado diz "Não encontrei"; apelidos de exemplo (botijão, P13, galão, garrafão) na config de teste e frase com apelido ("quero um botijão de gás") |
| BUG-14 | **RESOLVIDO** | troco gravado como número ("troco p/ 300" = 300; "1.000" = 1000), igual ao total recusado com explicação, totais em centavos |
| BUG-15 | **RESOLVIDO** | `horario.semana` sem nenhum dia/faixa recusado; senha < 20 recusada em produção (N-9) |
| BUG-16 | **RESOLVIDO** | qualquer segmento após `/painel/` é o slug; slug inválido = 401 igual a inexistente (N-10) |
| BUG-17 | **RESOLVIDO** | fechado sem agendamento: "menu" apaga a sessão antiga |
| BUG-18 | **RESOLVIDO** | [Não] no "apagar meus dados" volta à etapa em que estava, com o carrinho |
| BUG-19 | **RESOLVIDO** | item da lista tocado na quantidade troca o produto; em "mais algum" adiciona |
| BUG-20 | **RESOLVIDO** | "voltar" do "mais algum" tira o último item (a quantidade dele é perguntada de novo) |

Mudança de comportamento que o roteiro do celular (seção 7) deve considerar: `/painel` sozinho agora dá 404 (antes
redirecionava); o texto do atendente mudou; troco aparece como "R$ 300,00".

### Detalhes e passos para reproduzir

Relógio de teste: quarta 02/12/2026 10:00 Fortaleza, salvo indicação. "Expl." = reproduzido por script.

**BUG-01 (bloqueia).** Passos: pedido completo com dinheiro e troco 300 até o resumo > [Corrigir] > Endereço > digitar "voltar" > [Não, continuar] > [Confirmar].
Esperado: não deixar chegar ao resumo sem endereço (ou "voltar" dentro do Corrigir devolver ao resumo com o endereço antigo).
Obtido: ao escolher Corrigir > Endereço o código apaga `endereco`, `referencia` e `local`; o "voltar" leva a "Quer mais algum produto?"; [Não, continuar] com `corrigindo` ligado vai direto ao resumo, que mostra "📍 (localização enviada)" sem localização. [Confirmar] cria o pedido #1 com `endereco=""` e `local=null`; a equipe recebe "📍 (localização)" sem mapa e sem endereço. O mesmo mecanismo em Corrigir > Pagamento (dinheiro, troco 300) > "voltar" > responder a referência: o resumo volta "Dinheiro · sem troco" (troco apagado). Sugestão: no `irConfirmar`, recusar sem endereço/local, e/ou "voltar" dentro do Corrigir volta para a lista do Corrigir.

**BUG-02 (importante).** Passos: pedido 2x Gás P13 (R$ 220), dinheiro, troco "300" até o resumo > [Corrigir] > Produtos > Gás P45 > "5" > [Não, continuar].
Esperado: o troco continuar válido, ou pedir de novo (total R$ 2.100).
Obtido: resumo "Total: R$ 2100,00 ... Dinheiro · troco para 300"; a equipe leva troco para R$ 300 numa entrega de R$ 2.100. Sugestão: ao refazer itens/taxa, rodar de novo a regra "troco maior que o total".

**BUG-03 (importante).** Passos: `DISTRIBUIDORA_WA` (ou `EQUIPE_WA__<SLUG>`) vazia > pedido completo e [Confirmar]; em outra conversa "oi" > "Falar com atendente".
Esperado: erro visível (log de erro e contador "aviso que falhou" no painel), ou a config rejeitada.
Obtido: o cliente recebe "Pedido #3 recebido" e "Já chamei uma pessoa da nossa equipe"; nenhuma mensagem para ninguém, nenhum log, `aviso_falhou = 0` no painel. `validarCliente` só confere que existe o NOME da variável, não que ela tenha número. Sugestão: logar `equipe_vazia` (erro) e contar `aviso_falhou`; no atendente, não prometer "já chamei" se não há ninguém.

**BUG-04 (importante).** Passos: relógio em sábado 23:50 Fortaleza (`2026-12-06T02:50:00Z`) > pedido completo, [Confirmar] (fica "AGENDADO ... 08:00 (amanhã)"). Depois relógio em domingo 08:30 e abrir `/painel/<slug>` (hoje).
Esperado: o pedido de entrega agendada para domingo aparecer no painel de domingo (ou em destaque no painel de hoje).
Obtido: `dia = 2026-12-05` (dia da criação); o painel de domingo não o lista; só aparece em "← dia anterior". Quem trabalha só com o painel "hoje" perde o pedido, e o aviso por WhatsApp pode ter falhado (janela). Sugestão: painel de hoje inclui pedidos agendados de ontem ainda não entregues, ou o dia do pedido agendado = dia da entrega.

**BUG-05 (importante, LGPD).** Passos: "oi" > responder "Apagar meus dados!" (ou "apagar meus dados." copiando o texto do aviso, que termina com ponto) ou "excluir minha conta" / "LGPD: apagar dados" / "esqueça meus dados".
Esperado: pergunta de confirmação.
Obtido: não reconhecido; a mensagem segue como texto comum (menu ou gravada como endereço/nome conforme a etapa). Só passam: "apagar meus dados", "quero apagar meus dados pessoais", "apague meus dados", "remover meus dados". Sugestão: tirar pontuação antes de comparar e aceitar "apagar/excluir/remover ... dados/conta" por palavras-chave.

**BUG-06 (importante).** Passos: pedido completo e [Confirmar] (status "Novo") > "apagar meus dados" > [Sim, apagar].
Esperado: aviso ao cliente (e à equipe) de que há um pedido em aberto, ou adiar a anonimização até a entrega.
Obtido: "Pronto: ... 1 pedido(s) sem nome, telefone e endereço"; no painel o pedido segue "Novo" com endereço e telefone vazios; a equipe não é avisada e não consegue entregar. Decisão necessária (Thiago + seguranca-bots): bloquear/adiar quando há pedido não entregue, ou avisar a equipe.

**BUG-07 (importante).** Passos: 1ª tentativa com falha de Redis num `GET` da sessão (simulado com `diag.aoComando`), com o `wamid` fixo; depois o mesmo `wamid` de novo (como a Meta reenviaria).
Esperado: o cliente receber resposta ou a Meta poder reenviar.
Obtido: webhook responde 200 sem enviar nada; o id já foi marcado em `primeiraVez`, então o reenvio é descartado ("repetida"); a conversa continua na etapa anterior e o cliente não sabe que a mensagem se perdeu. Sugestão: liberar a marca do id quando houver erro antes de responder, e/ou responder 500 para a Meta reenviar.

**BUG-08 (importante).** Passos: pedido de 2x Gás P13 a R$ 110 (total gravado R$ 220) > mudar o preço na config para R$ 130 > abrir o painel.
Esperado: a linha mostrar o preço da época do pedido.
Obtido: linha "2x Gás P13 — R$ 260,00" com "R$ 220,00" de total. O pedido só guarda `{id, qtd}`. Produto removido da config vira "R$ 0,00". Preço de gás muda com frequência, então o histórico do painel fica enganoso. Sugestão: gravar preço e nome por item no pedido.

**BUG-09 (importante se a distribuidora cobrar taxa).** Passos: `entrega.taxa = 5` > pedido de 2x Gás P13 até o resumo e [Confirmar].
Esperado: linha "Entrega: R$ 5,00" no resumo, no aviso da equipe e no painel.
Obtido: a pergunta de pagamento diz "(com entrega de R$ 5,00)", mas o resumo mostra "• 2x Gás P13 — R$ 220,00 / Total: R$ 225,00" e o aviso da equipe também; ninguém vê de onde vêm os R$ 5.

**BUG-10 (menor).** `GET /painel/distribuidora-teste?dia=2026-13-45` (autenticado): exceção "Invalid time value" (500). `2026-02-30` e `9999-12-31` abrem sem erro. Só atinge quem tem a senha.

**BUG-11 (menor).** Endereço de 1.300 caracteres é aceito; o resumo chega a 1024 caracteres e o corte esconde "Pagamento" e "Nome" sem avisar; o cliente confirma sem ver. Sugestão: limitar o endereço (ex.: 200).

**BUG-12 (menor).** No passo do produto, "2" escolhe "Água 20 L" e "3" escolhe "Gás P13 (13 kg)" (por conter "13"), sem pedir confirmação; "1" mostra opções. O cliente costuma digitar a quantidade nessa hora.

**BUG-13 (menor).** Texto livre é gravado como valor: endereço "cadê meu pedido", "oi tudo bem", "12345678"; nome "oi"/"ajuda"/"horário". "horário", "ajuda", "preço" e "cadê meu pedido" não têm resposta (OBS-17). "quero 2 gás e 1 água" e "quero um botijão de gás" repetem o menu sem dizer que não entenderam; a config de teste não tem `apelidos` (botijão, galão, P13).

**BUG-14 (menor).** Troco: "troco p/ 300" é aceito e aparece "troco para troco p/ 300"; "1.000" é lido como 1,00 e recusado com mensagem confusa; "2 notas de 100" e "duzentos e cinquenta" não são reconhecidos (repete a pergunta); troco igual ao total é aceito. Totais não são arredondados em centavos (30.300000000000004 gravado), e um troco de "30,30" para total R$ 30,30 é recusado como "menor que o total". Sugestão: arredondar em centavos e gravar o número limpo.

**BUG-15 (menor).** `horario: { semana: {} }` (nenhum dia) passa na validação; o bot fica sempre fechado e escreve "Abrimos  às .". A doc diz senha do painel com 20+ caracteres, mas nada valida.

**BUG-16 (menor).** `/painel/Distribuidora-Teste` ou `/painel/loja_b`: o caminho não casa com a regra de slug e cai no redirecionamento ao cliente padrão; o usuário vê o pedido de senha de outro cliente. Slug minúsculo desconhecido dá 404 corretamente.

**BUG-17 (menor).** Com `aceitarAgendado:false`, loja fechou no meio do pedido e o cliente escreve "menu": recebe "Estamos fechados", mas a sessão antiga (ex.: na etapa do endereço) continua; ao seguir digitando o robô continua o roteiro até o [Confirmar] (que então diz "Fechamos enquanto você montava").

**BUG-18 (menor).** Cliente com carrinho no pagamento escreve "apagar meus dados" e responde [Não]: o carrinho é perdido (sessão vira "fim").

**BUG-19 (menor).** Cliente toca de novo num item da lista de produtos (que continua na conversa) quando o robô está na quantidade ou em "mais algum": na quantidade vem "Me diga a quantidade em número, de 1 a 20." (e o item tocado é ignorado); em "mais algum" repete o "Anotado".

**BUG-20 (menor).** Gás P13 [2] > "voltar" > "voltar" > Água 20 L [1]: o pedido fica com Gás P13 x2 **e** Água 20 L x1 (o "voltar" não tira o item anterior); quem queria trocar o produto não percebe até o resumo.

### Pontos observados que não são bug de código (ver OBS-26 a OBS-28)
Token geral compartilhado, cliente novo atende com produtos de exemplo e aviso ao cliente fora da janela de 24 h.

## 5. Observações (OBS-01 a OBS-25) e novas

Situação conferida no código atual e nos 80 testes. **RESOLVIDA** = comportamento corrigido e coberto; **PENDENTE** = falta decisão ou correção.

| Nº | Situação | Detalhe |
|---|---|---|
| OBS-01 | **RESOLVIDA** | Áudio, imagem, figurinha, reação e emoji não escolhem Pix nem pulam etapas: "Não entendi" + repete a pergunta (webhook.test, 9 etapas e 6 tipos). Ressalva visual: "-" digitado já não pula a referência (é "sem conteúdo"). |
| OBS-02 | **PENDENTE** | Endereço aceita qualquer coisa com 8+ caracteres ("aaaaaaaa", "Rua das Flores" sem número, "cadê meu pedido"). Decisão: exigir número ou "s/n" e 2 palavras, ou perguntar "tem número?"; o risco é recusar endereços válidos de bairro sem número. |
| OBS-03 | **RESOLVIDA** | "não/nao/nenhuma/sem referência/pular" = sem referência (roteiro.test). |
| OBS-04 | **RESOLVIDA** | "voltar" e Corrigir por parte (roteiro.test); BUG-01 e BUG-02 resolvidos em 2026-12-02 (correcoes.test). |
| OBS-05 | **RESOLVIDA** | "cancela", "quero cancelar", "cancelar pedido" cancelam em qualquer etapa (roteiro.test). |
| OBS-06 | **PENDENTE (parcial)** | Resolvido: produto ambíguo mostra só as opções e letra solta não escolhe. Falta: `apelidos` do cliente real (botijão, galão, P13, "garrafão"...) e decidir o que fazer com dígitos soltos (BUG-12) e com frases ("quero 2 gás e 1 água"). |
| OBS-07 | **PENDENTE (aceitável)** | "1,5" vira 1; "dois" não é reconhecido (repete a pergunta). Decisão: aceitar por extenso de 1 a 10? Não bloqueia. |
| OBS-08 | **RESOLVIDA** | "continuar", "só isso", "adicionar outro", "nada" reconhecidos (roteiro.test). |
| OBS-09 | **PENDENTE** | Mesmo produto duas vezes substitui a quantidade, sem aviso. Decisão: somar ou substituir com aviso. O "Anotado" mostra o resultado, então o risco é baixo. |
| OBS-10 | **RESOLVIDA** | Troco só aceita valor maior que o total (roteiro.test); BUG-02 e BUG-14 resolvidos em 2026-12-02 (correcoes.test). |
| OBS-11 | **RESOLVIDA** | No resumo "isso/pode ser" confirmam; "não" abre o Corrigir. |
| OBS-12 | **RESOLVIDA** | "ok/sim" no nome usam o nome do perfil (roteiro.test). |
| OBS-13 | **PENDENTE (parcial)** | (a) "atendente" como 1ª mensagem e (b) aviso repetido: **resolvidas**. (c) "cancelar" ainda tira o cliente do modo humano e (d) a sessão humana expira em 2 h e o robô volta a falar no meio da conversa com a pessoa (verificado). Decisão: modo humano só sai com "menu"; prazo maior (ex.: 12 h). |
| OBS-14 | **RESOLVIDA** | Pix sem chave diz "O Pix (R$ x) é feito na entrega" (roteiro.test). |
| OBS-15 | **RESOLVIDA** | Sessão expirada avisa "Seu pedido anterior expirou" uma vez (roteiro.test). Valida no Redis real: CT-80. |
| OBS-16 | **PENDENTE (parcial)** | "Saiu para entrega" e "Entregue" avisam o cliente (painel.test); "Cancelar" não avisa. Decisão: avisar o cancelamento? Fora das 24 h só com modelo (custo [A CONFIRMAR], regra 4). Ver OBS-28. |
| OBS-17 | **PENDENTE (parcial)** | Resolvido em 2026-12-02: "cadê meu pedido" responde a situação do último pedido (correcoes.test, BUG-13). Falta: resposta a "obrigado" depois do pedido (hoje reabre o menu). |
| OBS-18 | **PENDENTE (depende da Meta)** | Resolvido no código: o aviso cai no modelo quando o texto falha (avisos.test, simulado). Falta: **modelo `aviso_novo_pedido` aprovado na Meta**, teste de 24 h no celular e conferir o formato do número da equipe (`from` real, com ou sem o 9 [A CONFIRMAR]). |
| OBS-19 | **RESOLVIDA** | O lote inteiro é processado na ordem (clientes.test). |
| OBS-20 | **RESOLVIDA, com ressalva menor** | Trava por contato, chave de idempotência e sessão fechada antes do envio (webhook.test, 3 testes; 3 confirmações simultâneas = 1 pedido, verificado). BUG-07 resolvido (N-2). Ressalva que sobra: pedido gravado sem entrar na lista do dia se o Redis falhar entre dois comandos (a criação do pedido não é atômica). |
| OBS-21 | **RESOLVIDA** | Senha com ":" funciona; 10 erros bloqueiam o IP por 15 min (painel.test). Ressalva: o bloqueio vale também para a senha certa (CT-155). |
| OBS-22 | **RESOLVIDA** | Navegação de dias, nome legível do pagamento, total do dia e saltos de status limitados (painel.test); BUG-10 resolvido (correcoes.test). |
| OBS-23 | **RESOLVIDA** | Sem `APP_SECRET` o POST responde 503 (webhook.test). Falta só confirmar com a assinatura real da Meta (CT-192). |
| OBS-24 | **PENDENTE (decisão)** | Retenção configurável por cliente (padrão 90 dias, contada da criação), aviso de privacidade e "apagar meus dados" implementados. Decisão do Thiago com `seguranca-bots`: 90 dias serve? contato do responsável e link da política preenchidos? Ver BUG-05 e BUG-06. |
| OBS-25 | **PENDENTE** | O contador de pedidos é por cliente (`t:<slug>:pedido:seq`) e não zera. Antes da virada: apagar as chaves `t:<slug>:*` do teste no Redis, com OK do Thiago. |
| OBS-26 | **NOVA, PENDENTE** | Cliente sem `WA_TOKEN__<SLUG>` usa o `WHATSAPP_TOKEN` geral. Funciona na mesma conta Meta, mas é uma credencial compartilhada entre clientes; decisão de `seguranca-bots` (token por cliente exigido quando o cliente for de outro dono). |
| OBS-27 | **RESOLVIDA** (2026-12-02: nasce `ativo: false`, novo-cliente.test) | `npm run novo-cliente` cria o cliente `ativo: true` com "Produto exemplo 1/2". Se alguém criar as variáveis da Vercel antes de editar, o bot atende com produtos de exemplo. Sugestão: `ativo: false` por padrão, ou recusar produtos "exemplo" em `validarCliente`. |
| OBS-28 | **NOVA, PENDENTE** | Aviso ao cliente ("Saiu", "Entregue") é texto livre: fora da janela de 24 h a Meta pode recusar [A CONFIRMAR em developers.facebook.com] e só há log. Atinge principalmente pedidos agendados para o dia seguinte. Decisão: aceitar, ou modelo aprovado (custo [A CONFIRMAR]). |

## 6. O que só dá para testar no celular (número de teste da Meta) e o que o automático já cobre

**O automático (`npm test`, 80 verdes) já cobre**: verificação e assinatura do webhook (503 sem `APP_SECRET`); pedido completo (itens, endereço, referência, dinheiro/troco, Pix, localização simulada, nome); cancelar, sim/não, voltar e Corrigir por parte; produto ambíguo; mensagem sem texto em cada etapa; mensagem repetida e da equipe; confirmação dupla e falha de envio; atendente (inclusive como 1ª mensagem e repetido); sessão expirada (simulada); horário e pedido agendado; aviso de privacidade; apagar meus dados; aviso por modelo (simulado); painel (senha, CSRF, limite, navegação, aviso ao cliente); isolamento entre clientes; `novo-cliente`.

**Só valida no número de teste da Meta (celular)**:
- Verificação do webhook pelo painel da Meta; o `from` real das mensagens (formato do número, com ou sem o 9) e a lista de equipe batendo com ele.
- Botões e listas reais: rótulos cortados (20/24 caracteres), rolagem, aviso de privacidade dentro do corpo da lista (legível?), resumo com 1024 caracteres.
- Localização real ("Localização atual" e lugar com nome), áudio, imagem, figurinha, vídeo, contato, reação real.
- Envio real (token, janela de 24 h), assinatura `X-Hub-Signature-256` real, o **modelo `aviso_novo_pedido` aprovado** chegando na equipe fora da janela e o link do painel clicável.
- Redis real (Upstash): expiração de 2 h da sessão, aviso de pedido expirado, TTL de 90 dias, ids repetidos, contador por cliente.
- Toque duplo rápido no [Confirmar] (corrida real) e mensagens simultâneas.
- Pedido perto da meia-noite e no domingo (horário real), "saiu/entregue" no dia seguinte (janela de 24 h).
- Painel no celular da equipe; `/painel/<slug>` com `?dia=` pela Vercel (rewrite) e o IP real que a Vercel passa no limite de senha.
- Dois números de teste (dois clientes) para o isolamento real; cliente novo criado com `novo-cliente` e deploy.
- Logs reais da Vercel (sem telefone, nome, endereço, texto, token).

**Roda sem celular, mas repita uma vez no celular**: todos os casos de texto digitado (2.3), pois o teclado e o corretor mudam o texto.

## 7. Roteiro manual no número de teste da Meta

### 7.1 Pré-requisitos (o Thiago precisa ter feito)
1. App na Meta com o produto WhatsApp, número de teste e assinatura do campo `messages` do webhook.
2. Webhook `https://bot-distribuidora-teste.vercel.app/api/webhook` com o token igual a `VERIFY_TOKEN`; "Verificar e salvar" com sucesso (CT-190).
3. Variáveis na Vercel (nenhum valor aqui, regra 1): `WHATSAPP_TOKEN`, `VERIFY_TOKEN`, **`APP_SECRET` (obrigatória: sem ela o webhook responde 503)**, Redis do Upstash (`KV_REST_API_URL`/`KV_REST_API_TOKEN` ou `UPSTASH_REDIS_REST_*`; sem eles o bot perde a conversa a cada requisição), e por cliente: `WA_PHONE_ID__<SLUG>`, `EQUIPE_WA__<SLUG>` (conferir que **não está vazia**, BUG-03), `PAINEL_SENHA__<SLUG>` (20+ caracteres), opcionais `PIX_CHAVE__<SLUG>` e `WA_TOKEN__<SLUG>`. Para `distribuidora-teste` os nomes antigos continuam valendo. Depois de mudar variável, publicar de novo.
4. Modelo `aviso_novo_pedido` (Utilidade, `pt_BR`, 4 variáveis) enviado e **aprovado** na Meta (texto em `docs/clientes.md` §3). Sem ele, CT-141 só cai no contador do painel.
5. Celulares cadastrados como destinatários do número de teste (limite de números [A CONFIRMAR]). Pelo menos 2: "cliente" e "equipe". O "cliente" **não** pode estar em `EQUIPE_WA`; a "equipe" deve escrever "oi" antes (janela de 24 h). Um 3º celular para CT-85 e, se possível, um 2º número de teste/cliente para CT-170.
6. Anotar a hora do início (para a expiração de 2 h) e abrir o painel no celular da equipe.

### 7.2 Passos
1. **Ligação**: "equipe" manda "oi" ao número (sem resposta, CT-84). "Cliente" manda "oi": saudação + aviso de privacidade + "Ver produtos" (CT-01, CT-120).
2. **Caminho feliz** (CT-01/02): 2 produtos, endereço digitado, referência, dinheiro com troco 300, nome do perfil. Conferir resumo, "#N recebido", aviso na equipe e painel (CT-151).
3. **Pix com e sem chave** (CT-05/06) e **cartão**.
4. **Localização** (CT-52/53): "Localização atual" e lugar com nome; conferir resumo, aviso e mapa no celular da equipe.
5. **Texto no lugar do botão** (2.3): "água", "2", "sim"/"não", "pix", troco "R$ 250", nome. Anotar como o corretor muda o texto.
6. **Voltar, corrigir, cancelar** (CT-10 a CT-25): [Corrigir] por parte; "voltar" em cada etapa; **Corrigir > Endereço > "voltar" > continuar > Confirmar (CT-22): esperado hoje = falha (BUG-01); só liberar quando corrigido**; "menu"; [Cancelar]; "quero cancelar" no endereço.
7. **Atendente** (CT-70 a CT-77): pedir atendente, escrever 2 vezes, ver o silêncio, "cancelar" em modo humano (CT-16), "menu".
8. **Tipos de mensagem** (CT-86): áudio, foto, figurinha, reação em referência, pagamento e troco; esperado: "Não entendi" + repete, nada muda.
9. **Toque duplo** no [Confirmar] (CT-91): conferir 1 pedido no painel.
10. **Painel** (CT-150 a CT-162): sem senha (401), senha errada, senha certa; [Saiu para entrega] (cliente recebe aviso), [Entregue], [Cancelar] (cliente não recebe); ontem pela navegação; `?dia=` pela Vercel; conferir que o painel de outro cliente não abre com esta senha.
11. **Horário e agendado** (CT-100 a CT-113): com o horário de teste, pedir fora do horário; confirmar a frase de "entregue a partir das HH:MM"; fazer um pedido agendado de sábado à noite e conferir se aparece no painel de domingo (BUG-04); testar perto da meia-noite.
12. **Apagar meus dados** (CT-124 a CT-129): com pedido entregue; também com pedido "Novo" (BUG-06); testar "Apagar meus dados!" com ponto (BUG-05); conferir o painel.
13. **Aviso por modelo** (CT-141): no dia seguinte, sem a equipe ter escrito ao bot, fazer um pedido; conferir se o modelo chega e o link do painel abre; sem modelo aprovado, conferir o contador "Avisos que falharam".
14. **Expiração de 2 h** (CT-80): deixar o pedido parado no resumo e tocar [Confirmar] depois de mais de 2 h. Atalho (com o Thiago): apagar a chave `t:<slug>:s:<número>` no Upstash.
15. **Dois clientes** (CT-170/175) e **cliente novo** (CT-180 a CT-185), quando houver um 2º número.
16. **Logs** (CT-195): abrir os logs da Vercel; sem "erro_ao_processar" inesperado, sem tokens ou dados pessoais.

Registrar cada resultado: data, caso (CT-nn), passou/falhou, observação, quem testou.

## 8. Critério de pronto para liberar à 1ª distribuidora real

Todos os itens precisam estar marcados **e** o Thiago precisa dar o OK (regra 2). Nada vai para cliente real antes disso.

### 8.1 Automático e código (dev-bots, qa-bots)
- [x] `npm test` verde: 140/140 em 2026-12-02 (repetir no dia da liberação e registrar aqui).
- [x] **BUG-01 corrigido** (Corrigir + voltar não pode gerar pedido sem endereço), com teste automático novo (2026-12-02).
- [x] BUG-02, BUG-03, BUG-04, BUG-05, BUG-07, BUG-08 e BUG-09 corrigidos, cada um com teste automático (2026-12-02).
- [x] BUG-06: implementado "adiar" (anonimiza ao concluir, avisa o cliente; o painel mostra a marca). Falta só o Thiago/`seguranca-bots` confirmarem a escolha.
- [x] Bugs menores (BUG-10 a BUG-20) corrigidos (2026-12-02).
- [ ] Decisões pendentes respondidas e anotadas em `docs/decisoes.md`: OBS-02, 06, 09, 13 (c/d), 16, 17, 24, 26, 27, 28.
- [ ] `validarCliente` com checagem de equipe preenchida e produtos que não sejam de exemplo (BUG-03, OBS-27), ou o checklist de variáveis abaixo cumprido à mão.

### 8.2 Configuração da distribuidora real (Thiago + distribuidora)
- [ ] `clientes/<slug>/config.js` com **produtos e preços reais confirmados pela distribuidora**, `apelidos` (botijão, galão, P13...), formas de pagamento, taxa de entrega e previsão reais, `area` de atendimento, **horário real** e decisão de `aceitarAgendado`, `retencaoDias` e `privacidade` (contato e link) preenchidos.
- [ ] Variáveis na Vercel do cliente: `WA_PHONE_ID__`, `EQUIPE_WA__` (números reais, no formato do `from` observado), `PAINEL_SENHA__` (20+ caracteres), `PIX_CHAVE__` correta ou Pix removido; `APP_SECRET` configurada e assinatura validada no celular; token permanente (não o temporário de teste) [A CONFIRMAR no painel da Meta].
- [ ] Modelo `aviso_novo_pedido` **aprovado** na conta do número do cliente, ou a distribuidora treinada a abrir a conversa com o bot todo dia e a olhar o painel (OBS-18/28); aviso testado no dia seguinte.
- [ ] Redis do Upstash ligado, conferido (expiração de 2 h, TTL) e **limpo dos dados de teste** (`t:<slug>:*`) antes da virada, com OK do Thiago (OBS-25).
- [ ] Número próprio da distribuidora registrado, empresa verificada e plano da Vercel adequado a uso comercial (`docs/arquitetura.md`, ponto 6); qualquer custo aprovado pelo Thiago (regra 4).
- [ ] LGPD: prazo de guarda e aviso aprovados por `seguranca-bots`; termo de tratamento de dados com a distribuidora; só nome, telefone, endereço e pedido (regra 3).
- [ ] Nenhum segredo em arquivo, commit ou diário; token de teste revogado/rotacionado se foi exposto (regra 1).

### 8.3 Celular (número de teste da Meta; seção 7)
- [ ] Roteiro da seção 7 feito, com todos os CT de "Cel. = sim" aprovados, inclusive: toque duplo (CT-91), localização real (CT-52/53), expiração de 2 h (CT-80), modelo de aviso (CT-141), privacidade (CT-120), apagar dados (CT-124 a 127), painel no celular da equipe (CT-151/156/162), horário e meia-noite (CT-105), logs sem dados pessoais (CT-195).
- [ ] Um pedido de ponta a ponta no **celular da própria equipe da distribuidora** (equipe cadastrada como testadora), conferindo o formato do número (CT-84/85).

### 8.4 Operação
- [ ] Plano de atendimento humano definido: quem responde ao cliente, em qual número e em que horário (OBS-13); a equipe sabe que o robô fica em silêncio até o cliente mandar "menu" e que "cancelar" tira o cliente do modo humano.
- [ ] Equipe treinada em 15 minutos: abrir o painel (`/painel/<slug>`), mudar status ("Saiu" e "Entregue" avisam o cliente; "Cancelar" não), ver pedidos agendados do dia anterior (BUG-04), o que é "apagar meus dados" e o que fazer.
- [ ] Período de teste assistido (ex.: 1 dia com acompanhamento) e plano de volta (desligar o webhook ou `ativo: false`, e atender como hoje).

## 9. Plataforma (MD, admin, integração)

Rodada de QA de 2026-12-06 (`qa-bots`), código na versão 0.6.0 (commit `62c6516`): bots treinados por Markdown, etapas genéricas `pergunta`/`escolha`, IA opcional desligada, painel `/admin`, `/api/saude`, `npm run novo-bot` e `npm run novo-cliente -- <slug> --bot <id>`. **Nenhum código foi alterado.** `npm test` no repositório: 177 testes, 177 verdes.

Método: scripts descartáveis em `/tmp/claude-0/-home-user-bravo-bots-whatsapp/a07c7ba9-695f-5e1c-b0f9-7febb186de26/scratchpad/qa2/` (`a.mjs` regressão do gas-agua, `b*.mjs` bot novo, `c.mjs` MD com erro, `e.mjs`/`f.mjs`/`k.mjs` admin), todos sobre uma **cópia** da pasta `bots/distribuidora` (o repositório não foi tocado), com `test/ajuda.mjs` (Redis em memória, Meta simulada, relógio fixo quarta 10:00 Fortaleza, variáveis fictícias). Resultado: **OK** = comportamento esperado; **FALHOU** = diverge do esperado (ver BUG-nn). Colunas "Auto" = já coberto por `npm test`; "Cel." = só vale no celular.

Observação: o cabeçalho deste arquivo e o CT-180 foram atualizados na rodada final (D4 resolvida, 2026-12-06).

### 9.1 Regressão: o fluxo `gas-agua` vindo do MD continua igual (amostra de 24 verificações de 20 casos principais)

Os CT originais ficam como estão (seções 2.x); aqui o resultado de repetir a amostra depois da troca do roteiro fixo pelo MD (`ramos/gas-agua/instrucoes.md`).

| Nº | Caso original | Entrada resumida | Resultado esperado | Resultado 06/12 | Auto | Cel. |
|---|---|---|---|---|---|---|
| CT-201 | CT-01 | "oi" > Gás P13 > [2] > Não > endereço > "casa azul" > Cartão > Pode usar > Confirmar | Saudação com nome do cliente, aviso de privacidade e lista; total R$ 220,00; resumo; "Pedido #N recebido"; aviso à equipe; 1 pedido com 1 item | OK | sim | sim |
| CT-202 | CT-02, CT-06 | Gás P13 [2] + Água 20 L "3", Pix sem `PIX_CHAVE` | Total R$ 262,00; confirmação diz que o Pix é feito na entrega | OK | sim | não |
| CT-203 | CT-10, CT-22 (BUG-01) | Resumo > Corrigir > Endereço > "voltar" > (continua) | Volta à lista do Corrigir sem apagar o endereço antigo; não dá para confirmar sem endereço | OK | sim | sim |
| CT-204 | CT-18 (BUG-02) | Dinheiro, troco 300 > Corrigir > Produtos > 2x Gás P45 | O troco de R$ 300 deixa de servir (total sobe) e o bot pergunta de novo; resumo não aparece antes | OK | sim | não |
| CT-205 | CT-12 | "voltar" depois da quantidade | Repete a pergunta da etapa anterior; "voltar" nunca vira valor | OK | sim | sim |
| CT-206 | CT-14 | [Cancelar] no resumo | "Pedido cancelado..." | OK | sim | sim |
| CT-207 | CT-15 | "quero cancelar" na quantidade | Cancela | OK | sim | sim |
| CT-208 | CT-30 a 34 | Produto digitado: "gás" (ambíguo), "agua", "p13", "botijão", "2", "a" | "gás" mostra as opções; "agua", "p13" e "botijão" chegam à quantidade; "2" diz "Primeiro escolha o produto"; "a" não acha | OK | sim | sim |
| CT-209 | CT-35, CT-36 | Quantidade "3", "3x" / "0", "21", "dois" | As duas primeiras avançam; as três últimas repetem a pergunta | OK | sim | sim |
| CT-210 | CT-39 a 43 | Troco: "300", "R$ 250,00", "200", "duzentos", "220", "1.000", "n", "sim" (total 220) | 300, 250 e 1.000 aceitos; 200 recusado (menor); "duzentos" e "sim" recusados; 220 = valor exato, recusado; "n" = sem troco | OK | sim | sim |
| CT-211 | CT-50, CT-51 | Endereço "abc", "Centro", "12345678", "oi tudo bem", "aaaaaaaa" | Todos recusados com "Preciso do endereço completo" | OK | sim | sim |
| CT-212 | CT-52 | Localização no passo do endereço | Aceita e segue para a referência | OK | sim | **sim** |
| CT-213 | CT-56 | Referência "pular", "não", "sem referência" | Segue para o pagamento | OK | sim | sim |
| CT-214 | CT-70 a 72 | Lista > Falar com atendente; "oi"; "menu" | Equipe avisada; robô em silêncio; "menu" devolve a saudação | OK | sim | sim |
| CT-215 | CT-73, CT-74 | "atendente", "humano", "pessoa", "falar com o atendente", "quero falar com uma pessoa" no pagamento; "atendente" como 1ª mensagem | Equipe avisada em todos | OK | sim | sim |
| CT-216 | CT-80 | Sessão apagada e botão [Confirmar] antigo | Aviso de pedido expirado e recomeço | OK (sessão apagada por script; a expiração real de 2 h só no Redis) | parcial | **sim** |
| CT-217 | CT-82 | Mesma mensagem (mesmo `id`) duas vezes | A segunda não gera resposta | OK | sim | não |
| CT-218 | CT-84 | Mensagem vinda do número da equipe | Ignorada, sem resposta | OK | sim | **sim** |
| CT-219 | CT-86 | Áudio no passo da quantidade/produto | "Não entendi essa mensagem" e repete a pergunta | OK | sim | **sim** |
| CT-220 | CT-91 | [Confirmar] três vezes ao mesmo tempo | 1 pedido só | OK | sim | **sim** |
| CT-221 | CT-101, CT-106 | Quarta 22:00 (fechado): "oi" e pedido completo | Avisa que está fechado, aceita pedido agendado e a confirmação diz "a partir das HH:MM" | OK | sim | **sim** |
| CT-222 | CT-124, CT-125, CT-128 (BUG-05, BUG-06) | Pedido novo feito; "Apagar meus dados!" (com ponto) > [Sim, apagar] | Pede confirmação; pedido em aberto fica pendente ("ainda precisa do seu nome, telefone e endereço") e não é anonimizado na hora | OK | sim | sim |
| CT-223 | CT-129 | Pedido em andamento > "apagar meus dados" > [Não] | Nada é apagado e o pedido continua | OK | sim | não |

Resumo 9.1: 23 casos, 23 OK. Pendente só no celular: o que a coluna "Cel." marca em negrito (localização real, expiração real, mensagem da equipe com o `from` real, áudio real, toque triplo real, horário real).

### 9.2 Bot novo e cliente novo (criados numa cópia da pasta)

Bot `salao` criado com `npm run novo-bot -- salao --ramo "Salão de beleza" "Bot do Salão"`, cliente `salao-bela` com `npm run novo-cliente -- salao-bela --bot salao "Salão Bela"`. O MD foi editado só com etapas genéricas: `servico (escolha, 5 opções)`, `dia (pergunta, min 3)`, `periodo (escolha, 2 opções)`, `nome`, `confirmar`; `## Dados obrigatórios` com os três ids.

| Nº | Entrada | Resultado esperado | Resultado 06/12 | Auto | Cel. |
|---|---|---|---|---|---|
| CT-230 | `npm run novo-bot -- salao --ramo "..." "Bot do Salão"` | Cria `ramos/salao/instrucoes.md` (status teste, versão 0.1.0) que já passa no parser; mostra os próximos passos | OK | sim (instrucoes.test) | não |
| CT-231 | `novo-bot` sem `--ramo`; id "Salao2"; id que já existe | Recusa com `novo-bot: <motivo>` e não cria nada | OK | sim | não |
| CT-232 | `npm run novo-cliente -- salao-bela --bot salao "Salão Bela"` | Cria `clientes/salao-bela/config.js` (`bot: "salao"`, `ativo: false`, `status: "teste"`), registra no `index.js`, lista as variáveis `WA_PHONE_ID__SALAO_BELA`, `EQUIPE_WA__...`, `PAINEL_SENHA__...` | OK | sim (novo-cliente.test) | não |
| CT-233 | `novo-cliente` sem `--bot`; com `--bot naoexiste` | Recusa com mensagem que diz o que fazer ("crie com npm run novo-bot") | OK | sim | não |
| CT-234 | Cliente `ativo: true` com as 3 variáveis; "oi" > "manicure" (texto) > "sexta" > [Tarde] > [Pode usar] > [Confirmar] | Saudação com `{loja}`, pergunta de cada etapa na ordem do MD, resumo com `📝 Serviço / Dia / Período` e nome, "Solicitação #1 registrada", aviso à equipe "NOVA SOLICITAÇÃO #1" com `• Serviço: Manicure ...` e `wa.me/<telefone>` | OK | sim (ramo-generico.test, outro ramo) | sim |
| CT-235 | Na escolha: "3" (número da opção), "ok" (fora das opções), áudio; "voltar" | "3" escolhe a 3ª opção; "ok" e áudio repetem a pergunta com "Escolha uma das opções abaixo" / "Não entendi"; "voltar" volta uma etapa | OK (exceto "voltar" na 1ª pergunta, ver BUG-27) | parcial | sim |
| CT-236 | No resumo: [Corrigir] > Serviço > "corte" | Lista de correção com Nome, Serviço, Dia, Período; resumo volta com o resto igual | OK | sim | não |
| CT-237 | "cancelar", "atendente" (aviso com link da conversa), "menu", "apagar meus dados" > [Sim], "cadê meu pedido" sem pedido, mensagem do número da equipe | Comandos do núcleo funcionam igual ao gas-agua; equipe ignorada; `semPedido` do MD ("solicitação") | OK | sim | sim |
| CT-238 | Bot criado e **não editado** (modelo com `assunto`, `descricao`, `nome`) apontado por cliente `obra-ok` | Conversa completa até a solicitação; aparece no painel `/painel/obra-ok` | OK | não | não |
| CT-239 | Bot sem entrega: textos de LGPD, status e painel | Sem menção a entrega, endereço ou "pedido" | **FALHOU** (BUG-23, BUG-24) → **OK em 06/12 (rodada final)**: `atendimento: solicitacao`, aviso neutro, botões "Em andamento"/"Concluída", status ao cliente sem "entrega" | sim (rodada-final.test, ramo-generico.test) | sim |
| CT-240 | `npm test` depois de `novo-bot` e `novo-cliente` válidos (o passo manda "npm test tem de passar") | todos verdes | **FALHOU**: 176 de 177 (BUG-21) → **OK em 06/12**: o teste não depende mais da lista real de clientes | sim | não |

### 9.3 MD com erro (45 variações aplicadas ao MD do `salao`)

O parser (`lerInstrucoes`) e a carga (`lib/bots.js`) foram testados com cada erro isolado. Em todos os OK abaixo a mensagem diz o arquivo, a linha (quando existe) e o que fazer.

| Nº | Variação | Resultado 06/12 |
|---|---|---|
| CT-245 | Estrutura: linha `chave: texto` sem `- `; seção desconhecida ("## Extras"); seção repetida; falta Tom, Dados obrigatórios ou Proibido; Triagem sem `confirmar`; `confirmar` fora do fim; `confirmar` repetido; sem cabeçalho; arquivo vazio; id com maiúscula; versão "1"; status "prod"; campo extra no cabeçalho | OK: ex.: `ramos/salao/instrucoes.md (linha 90): seção desconhecida "## Extras" (aceitas: Tom, Mensagens, ...)` |
| CT-246 | Etapas genéricas: id repetido; id igual a etapa do motor (`nome`, `produto`); tipo "(data)"; escolha sem `opcoes`, com 1 e com 11 opções, com opção repetida, título > 24 (lista) ou > 20 (3 botões); atributo desconhecido; `min` > `max`; `max` > 1000; `formato: data`; `opcoes` em pergunta; `rotulo` > 24; pergunta sem texto | OK |
| CT-247 | Dependências: `quantidade`, `mais` ou `pagamento` sem `produto` | OK ("`pagamento` precisa da etapa `produto`") |
| CT-248 | Dados obrigatórios sem etapa ou desconhecido; Repasse sem `palavras`/`frases`; `escolhas` com opção que não existe; validação desconhecida ou não numérica | OK |
| CT-249 | Tolerâncias do formato: CRLF, BOM, título sem acento e em minúscula, atributo com 4 espaços de recuo, `endereco` sem `produto` | OK, aceitos (documentado, e o que o doc diz) |
| CT-250 | Chave de mensagem com acento (`- saudação: ...`) | **FALHOU** (BUG-25) → **OK em 06/12**: `chave inválida "saudação": use sem acento (ex.: saudacao)` |
| CT-251 | Marcador inexistente (`- saudacao: Olá {cliente}`, `{n}` na saudação, `{produto}` numa pergunta genérica) | **FALHOU** (BUG-22) → **OK em 06/12**: `marcador desconhecido {cliente} em "saudacao" (válidos aqui: {loja})` |
| CT-252 | Pergunta com 2.000 caracteres numa escolha; mensagem de 5.000 caracteres | **FALHOU** (BUG-29) → **OK em 06/12**: escolha acima de 1024 recusada; linha acima de 2000 recusada (N-17); texto acima de 4096 (com os marcadores no tamanho máximo) recusado no MD e em `textos` |
| CT-253 | MD inválido já no ar (cliente `salao-bela` aponta para ele) | OK: bot fora do registro, número em silêncio (resposta 200 sem mensagem), `/admin/bots` mostra o erro (arquivo e linha, escapado), `/admin` mostra "Bot com erro de carga", `npm test` acusa o erro em 2 testes. Ressalva BUG-26 **resolvida em 06/12**: log `bot_invalido` com `bot` e `cliente` a cada mensagem, checklist aponta `ramos/<bot>/instrucoes.md` |

### 9.4 Painel admin (`/admin`), variáveis simuladas

Variáveis fictícias com valores marcadores ("SEGREDO_TOKEN_ZZ1" etc.) para `WHATSAPP_TOKEN`, `VERIFY_TOKEN`, `APP_SECRET`, `ADMIN_SENHA`, `PIX_CHAVE`, `WA_PHONE_ID__SALAO_BELA` e senhas de painel; um pedido real feito antes com nome "Joana Dadospessoais", endereço "Rua Segredinho, 99" e referência.

| Nº | Entrada | Resultado esperado | Resultado 06/12 | Auto | Cel. |
|---|---|---|---|---|---|
| CT-260 | `/admin` sem senha; senha errada; 11 erradas seguidas do mesmo IP; senha certa de outro IP | 401; 401; 11ª = 429 (a certa também fica bloqueada no IP); outro IP abre (200) | OK | sim | não |
| CT-261 | `/admin` sem `ADMIN_SENHA` definida | 401 igual a senha errada, sem dica | OK | sim | não |
| CT-262 | Senha do admin em `/painel/distribuidora-teste`; POST do gerador sem token CSRF | 401 (a senha do admin não abre dados de cliente); 403 | OK | sim | não |
| CT-263 | `/admin` (visão geral) | Contadores de bots e clientes; "Configuração geral" lista só o que falta (sem Redis: Redis ❌); alerta por cliente: variável faltando (nome exato), senha do painel fraca, equipe vazia | OK | sim | não |
| CT-264 | `/admin/clientes/salao-bela` (incompleto: falta `EQUIPE_WA__SALAO_BELA`, senha do painel com 5 caracteres, sem webhook, privacidade vazia) | ❌ em equipe, senha 20+, webhook, privacidade, Redis; cada ❌ com onde fazer e o NOME da variável; "5 pendência(s)" | OK | sim | não |
| CT-265 | Checklist de cliente completo (todas as variáveis, senha 24 caracteres, Redis, webhook com hora, privacidade preenchida) | Nenhum ❌ (só ⚪ opcionais e o "Status") | OK (função `checklist`, HTML sem Redis real) | sim | **sim** |
| CT-266 | Cliente com bot inexistente; cliente em produção com bot em teste | ❌ "Bot válido e com status compatível" com a instrução | OK | sim | não |
| CT-267 | Procurar nas 6 telas do admin: valores marcadores das variáveis, senhas, `phone_number_id`, número da equipe, nome, telefone, endereço e referência do pedido | Nenhum aparece (só "sim/não", tamanho de senha e agregados) | OK (as palavras "curta" e "verif" que o filtro achou são texto fixo das instruções) | sim | não |
| CT-268 | `/admin/novo-cliente`: "Mercadinho Do Zé" + `gas-agua` (Pix, 1 dia); "Salão Nova Era" + `salao`; bot oculto `_exemplo-teste` | Arquivo baixado carrega (`import`) e passa em `validarCliente`; o do `salao` sai sem `produtos`/`pagamentos`; bot que não está na lista = 400; nada é gravado | OK | sim | não |
| CT-269 | `GET /api/saude` | 200 `{"ok":true,"versao":"0.6.0","commit":null}` (sem commit fora da Vercel); sem nome de cliente | OK | sim | **sim** (no ar o `commit` vem preenchido) |
| CT-270 | `/admin` com um bot inválido e cliente que aponta para ele | Faixa "Bot com erro de carga: salao" e "configuração inválida (1 erro)" no cliente | OK | sim | não |

### 9.5 Documentação seguida como primeira vez

| Nº | Documento | Resultado 06/12 |
|---|---|---|
| CT-275 | `docs/clientes.md` §0.1 a §4 | Passos executáveis; ressalvas D1 a D3 abaixo |
| CT-276 | `docs/instrucoes-bot.md` §3 e §4 | Tabelas de chaves e marcadores batem com `lib/instrucoes.js` e `lib/textos.js` (47 chaves, nenhuma a mais ou a menos); ressalvas D6 e D7 |
| CT-277 | Nomes de variável: docs × código × admin | Iguais para os clientes novos (`WA_PHONE_ID__<SLUG>` etc.); divergência só no cliente `distribuidora-teste` (D2) |
| CT-278 | Referências a arquivos e seções (`seguranca.md` §4, `integracoes.md` §1.2/1.3/1.5/1.8, `arquitetura.md` §4.5/4.6, `LEIA.md`) | Nenhum link quebrado; único arquivo citado que não existia, `docs/testes/plataforma.md`, foi criado nesta rodada |

### 9.6 BUGs novos (BUG-21 em diante)

Gravidade como na seção 4: **bloqueia** = não entregar antes de corrigir; **importante** = corrigir antes de depender; **menor** = pode ir depois.

| Id | Gravidade | Resumo |
|---|---|---|
| BUG-21 | **bloqueia** | `test/novo-cliente.test.mjs` compara a lista de clientes do repositório com `["distribuidora-teste","pizzaria-centro"]`: depois de registrar o 1º cliente real, `npm test` falha e `npm run deploy:teste` (que roda os testes antes) não publica. **RESOLVIDO 06/12**: o teste lê a lista real, registra antes um cliente extra na cópia e compara só que os existentes continuam e o novo aparece (`novo-cliente.test.mjs`; com a comparação antiga, falha) |
| BUG-22 | importante | Marcador desconhecido no MD (`{cliente}`, `{Loja}`, `{n}` na saudação) é aceito e chega ao cliente final escrito literalmente. **RESOLVIDO 06/12**: erro no parser (e em `textos` da config) listando os marcadores válidos daquela chave (`parser-limites.test.mjs` "BUG-22") |
| BUG-23 | importante | Aviso de privacidade e "apagar meus dados" padrão falam de "entregar", "endereço" e "pedido"; em bot sem entrega o texto de LGPD não é verdadeiro. **RESOLVIDO 06/12**: `atendimento: entrega \| retirada \| agendamento \| solicitacao` no cabeçalho do MD, padrões coerentes por tipo (aviso neutro "os dados do seu atendimento" fora de entrega), `_modelo` e `instrucoes-bot.md` §3.1/§3.4.1/§4 explicam (`parser-limites.test.mjs` "BUG-23/24", `rodada-final.test.mjs` "BUG-23/24", `ramo-generico.test.mjs`) |
| BUG-24 | importante | Painel mostra "Saiu para entrega"/"Entregue" também para solicitações e o cliente recebe "Seu pedido saiu para entrega!". **RESOLVIDO 06/12**: rótulos `painelSaiu`/`painelEntregue` e `statusSaiu`/`statusEntregue`/`statusPedido` vêm do MD, com padrão por tipo (solicitação: "Em andamento"/"Concluída"); "cadê meu pedido" usa os mesmos nomes (`rodada-final.test.mjs` "BUG-23/24") |
| BUG-25 | menor | Chave com acento dava "item sem chave: texto". **RESOLVIDO 06/12**: `chave inválida "saudação": use sem acento (ex.: saudacao)` em Mensagens, Triagem, Dados, Validações e cabeçalho (`parser-limites.test.mjs` "BUG-25") |
| BUG-26 | menor | Checklist culpava a config do cliente e o log era só `cliente_desconhecido`. **RESOLVIDO 06/12**: log `bot_invalido` com `bot` e `cliente`; item "Configuração válida" aponta `ramos/<bot>/instrucoes.md` (ou o campo `bot`, se o bot nem existe) (`rodada-final.test.mjs` "N-25/BUG-26") |
| BUG-27 | menor | "voltar" na 1ª pergunta virava resposta. **RESOLVIDO 06/12**: repete o menu (gas-agua) ou a pergunta (genérico), sem mensagem de erro (`rodada-final.test.mjs` "BUG-27") |
| BUG-28 | menor | `novo-cliente --bot <bot sem produto>` criava produtos/pagamentos/entrega. **RESOLVIDO 06/12**: blocos do `_modelo` marcados e tirados quando o bot não usa; instruções e variáveis opcionais adaptadas; gerador do admin também tira `entrega` (`rodada-final.test.mjs` "BUG-28") |
| BUG-29 | menor | Texto acima do limite do WhatsApp passava e era cortado no envio. **RESOLVIDO 06/12**: 1024 (botões/lista), 4096 (texto), 24 (rótulos), contando cada marcador no tamanho máximo e as mensagens montadas (saudação + aviso + 1ª pergunta etc.); `{itens}` com margem documentada (300) e resumo automático da pergunta "mais algum?" (`parser-limites.test.mjs` "BUG-29", 2 testes) |

#### Passos para reproduzir

- **BUG-21.** Numa cópia: `npm run novo-bot -- salao --ramo "Salão"`, `npm run novo-cliente -- salao-bela --bot salao "Salão Bela"`, `npm test`. Obtido: 176 verdes, 1 falha ("npm run novo-cliente cria clientes/<slug>/config.js válido e registra no índice": esperava 2 clientes, achou 3). O teste copia `clientes/` real e assume que só existe `distribuidora-teste`. Esperado: o teste comparar só o cliente que ele mesmo criou.
- **BUG-22.** `- saudacao: Olá {cliente}, aqui é a {loja} {n}` e `Qual serviço você quer, {produto}?`; "oi" entrega "Olá {cliente}, aqui é a Salão Bela {n}" e "Qual serviço você quer, {produto}?". Esperado: `lerInstrucoes` recusar marcador que a chave não aceita (a tabela de §3.4 do `instrucoes-bot.md` lista os aceitos).
- **BUG-23.** Qualquer "oi" a um cliente de bot genérico: "Para entregar, guardamos seu nome, telefone, endereço e pedido por até 90 dias". O bot `salao` não pede endereço. "apagar meus dados" fala em "endereço dos pedidos". Esperado: o `_modelo` trazer `avisoPrivacidade` e `apagarPergunta` para ajustar, e o `instrucoes-bot.md` §4 lembrar disso (e a revisão do `seguranca-bots`).
- **BUG-24.** Cliente `obra-ok` (bot sem produto): fazer uma solicitação, abrir `/painel/obra-ok`: botões "Saiu para entrega" e "Cancelar". POST de "Saiu para entrega" envia ao cliente "🛵 Seu pedido #1 saiu para entrega! Logo chega aí.". Esperado: rótulo e mensagens vindos do MD/da config quando o bot não tem entrega (ou esconder o botão).
- **BUG-25.** Linha `- saudação: Olá` na seção Mensagens: "(linha 36): item sem "chave: texto"". Esperado: "chave de mensagem desconhecida "saudação"".
- **BUG-26.** Quebrar o MD do `salao` e abrir `/admin/clientes/salao-bela`: item "Configuração válida" ❌ com "Corrija clientes/salao-bela/config.js (o npm test aponta o erro)". O item "Bot válido" logo abaixo está certo.
- **BUG-27.** Gas-agua: "oi" e depois "voltar" = 'Não encontrei "voltar" entre os produtos...'. Bot genérico: "voltar" na 1ª pergunta = "Escolha uma das opções abaixo." mais a pergunta.
- **BUG-28.** `npm run novo-cliente -- salao-bela --bot salao` e abrir o `config.js`: produtos de exemplo, pagamentos e `entrega`. As "próximas instruções" dizem "edite produtos, preços, pagamentos, horário, entrega".
- **BUG-29.** Pergunta de `escolha` com 2.000 caracteres passa no parser; `lib/wa.js` corta em 1024 sem log.

### 9.7 O que só dá para testar no celular e o que o automático já cobre (plataforma)

- **O automático (177 verdes) já cobre**: parser do MD e erros, gas-agua vindo do MD, ramo genérico ponta a ponta (`_exemplo-teste`), IA desligada e ligada com `fetch` simulado, listas do admin sem valores, login/limite/CSRF/escape do admin, gerador de config carregado pelo loader, `novo-bot` e `novo-cliente`, `/api/saude`.
- **Só no celular / no ar** (roteiro curto em `docs/testes/plataforma.md`): webhook verificado e assinado de verdade, carimbo "webhook já recebeu mensagem" no checklist com Redis real, botões e listas reais (rótulos cortados), localização e áudio reais, aviso fora da janela de 24 h, `/admin` pelo navegador do celular (rewrites da Vercel: `/admin/clientes/<slug>` com `?p=&c=`), limite de tentativas pelo IP real (`x-forwarded-for`), cabeçalhos de segurança, `GET /api/saude` com `commit`, cliente novo com 2º número e o checklist ficando todo verde.
- **Não testado por falta de condição**: IA ligada de verdade (custo a aprovar, nenhuma chamada real); Redis real com o admin (o auto usa Redis em memória e `redis-real.test.mjs` pula sem `redis-server`).

### 9.8 Divergências de documentação encontradas

Situação em 2026-12-06 (rodada final do dev-bots): **D2, D3, D4, D6 e D7 RESOLVIDAS** (detalhe ao fim de cada item);
D1 e D5 (`docs/passo-a-passo-thiago.md`) ficam com o `gerente-bots`.

- **D1.** `docs/passo-a-passo-thiago.md` Fase 1 passo 5 diz que o checklist do `distribuidora-teste` "deve estar todo ✅", mas o item "Aviso de privacidade (N-7)" fica ❌ enquanto `privacidade.contato`/`link` estiverem vazios em `clientes/distribuidora-teste/config.js` (não é variável: só a equipe edita). `docs/clientes.md` §4 passo 0 já diz "nenhum ❌ além dos pendentes".
- **D2.** Nomes de variável do `distribuidora-teste`: o passo a passo (Fase 1) manda criar `WHATSAPP_PHONE_ID`, `DISTRIBUIDORA_WA`, `PAINEL_SENHA`, `PIX_CHAVE` (legados, também em `seguranca.md` e `dados.md`); o checklist do admin manda criar `WA_PHONE_ID__DISTRIBUIDORA_TESTE` etc. Os dois valem (LEIA, "Compatibilidade"), mas quem segue as duas fontes vê nomes diferentes. **RESOLVIDA**: `clientes.md` §2 (tabela legado × novo), `LEIA.md`, `seguranca.md` §2 e `dados.md` dizem que esse cliente aceita os dois; o checklist mostra ✅ com o legado e diz "(nome antigo, aceito; o novo é …)" (`rodada-final.test.mjs` "D2").
- **D3.** `docs/clientes.md` §0.1 passo 2 diz "colocar o arquivo ... (ou rodar o comando)": o comando é rodado em `bots/distribuidora` (sem `package.json` na raiz) e recusa com "já existe" se o arquivo já foi colocado à mão; o texto não avisa. **RESOLVIDA**: §0.1 passo 2 separa os dois caminhos ("não os dois"), diz onde rodar e o que acontece se o arquivo já existir.
- **D4.** `docs/testes/distribuidora.md`: cabeçalho (v0.3.0, 80 testes) e CT-180 (comando sem `--bot`) desatualizados. **RESOLVIDA**: cabeçalho com 0.7.0/202 testes e CT-180 com `--bot`.
- **D5.** `docs/passo-a-passo-thiago.md`, seção "Integrar um cliente novo": a numeração 1 a 7 repete a das fases acima e as referências "passo 2" e "passo 9" ficam ambíguas.
- **D6.** `docs/instrucoes-bot.md` §4 passo 6 manda "copiar `test/ramo-generico.test.mjs`" sem dizer que o teste já registra os bots da pasta `ramos/`; e o passo 7 manda `npm test` sem avisar do BUG-21. **RESOLVIDA**: passo 6 explica que todo bot de `ramos/` é validado sozinho pelo `npm test` e o que trocar na cópia do teste de roteiro; passo 7 registra que o BUG-21 foi resolvido.
- **D7.** `docs/instrucoes-bot.md` §3.2 diz que marcadores são "trocados pelo motor" e não diz que um marcador errado fica literal (BUG-22); §4 não manda revisar `avisoPrivacidade`, `apagarPergunta`, `statusSaiu` e `statusEntregue` para bots sem entrega (BUG-23, BUG-24). **RESOLVIDA**: §3.2 diz que marcador errado é erro na carga (com os válidos), §3.4 traz os textos de LGPD protegidos e §3.4.1 os padrões por tipo; §4 passo 4 manda declarar `atendimento` e revisar esses textos.

## 10. Rodada da noite 12/12: conversas extras (BUG-30 em diante)

Responsável: `qa-bots`. Pedido do Thiago: endurecer a plataforma com mais testes de conversa, como um cliente real faria. Nenhum código de produção foi alterado nesta rodada: só testes novos e este registro.

**Arquivos novos** (`bots/distribuidora/test/`): `conversa-extra1.test.mjs` (41 testes: voltar e corrigir cada campo, botão antigo fora de ordem, lote, dois clientes ao mesmo tempo, texto digitado), `conversa-extra2.test.mjs` (42: troco, endereço/CEP, localização, mensagens enormes, comandos globais em cada etapa), `conversa-extra3.test.mjs` (45: mensagem repetida, status fora de ordem, sessão expirada, cliente que some, meia-noite e fechamento, limites por contato, atendente assumido, mensagens da equipe, concorrência) e o apoio `ajuda-extra.mjs`. Total: **128 testes novos**, dos quais 110 verdes e **18 marcados `todo`** (bugs abaixo: a suíte não quebra, e o `todo` passa a "ok" quando o bug for corrigido, o que avisa para tirar a marca). Muitos testes percorrem as 9 etapas do roteiro ou vários formatos de texto, então os casos individuais passam de 400.

Como rodar só esta rodada: `cd bots/distribuidora && node --test test/conversa-extra*.test.mjs`.

### 10.1 Casos cobertos (resumo por tema)

| Tema | Casos (todos automáticos) | Resultado |
|---|---|---|
| Vai-e-volta | "voltar" 8 vezes do resumo até o menu; refazer o pedido inteiro com outro produto; voltar entre dois produtos; Corrigir endereço, pagamento (dinheiro para Pix e Pix para dinheiro), nome e produtos (troco antigo deixa de servir); quatro correções seguidas; "voltar" dentro do Corrigir; Confirmar velho depois de corrigir | OK |
| Botão antigo fora de ordem | 9 botões velhos na etapa do pagamento; "Confirmar" velho em 8 etapas anteriores ao resumo; pagamento velho depois do resumo; item de lista velho depois do pedido; ids inventados (`prod:fantasma`, `pag:bitcoin`, `q:99`) | OK |
| Lote e simultâneos | 4 e 9 mensagens do mesmo cliente num envio; mesmo id dentro do lote; dois "Confirmar" no lote; dois clientes intercalados; 10 clientes em paralelo (números distintos, nenhum dado cruzado); aviso da equipe com o telefone certo | OK |
| Texto em vez de botão | pedido inteiro só digitando; "pix ", "PIX", "DINHEIRO", "Cartão"; "ÁGUA", "agua", "GÁS"; cumprimentos com emoji; "SIM", " ok ", "Confirmar"; nome "Zé", "A", "1234", "😀"; referência com emoji; produto fora da lista; quantidades "0", "21", "abc", "03" | OK, exceto BUG-30 a BUG-35 |
| Troco | "R$ 300", "300,00", "300.00", "300 reais", "troco para 300", "R$300,50", "1.000", "1,000"; recusa de 0, igual ao total, menor, texto e emoji; limite de 20 caracteres; troco some ao trocar para Pix | OK, exceto BUG-36, BUG-37 e OBS-07 |
| Endereço e localização | CEP e complemento; só CEP, só número, uma palavra, cumprimento, "Rua 5"; 200/201 caracteres; várias linhas; localização em cada etapa (só vale no endereço); duas localizações; localização no Corrigir; só coordenadas; texto depois de localização | OK, exceto OBS-02 e BUG-41 |
| Mensagens enormes | 5.000 e 100.000 caracteres em cada etapa (200, sessão pequena, resposta dentro de 4096); como 1ª mensagem; limites de nome (60/61) e referência (120/121); resumo do maior pedido possível cabe em 1024 | OK |
| Comandos globais | menu, atendente, horário, ajuda, "cadê meu pedido", "apagar meus dados" (não e sim) e cancelar em cada uma das 9 etapas e no Corrigir; "voltar" depois do pedido; "cadê meu pedido" no meio de um 2º pedido | OK, exceto BUG-38 a BUG-43 |
| Mensagem repetida | mesmo id em cada etapa (sem resposta, sessão igual); "oi" repetido; Confirmar repetido 10 min depois; duplo toque em cada botão; 3 Confirmar em paralelo; mesmo id em paralelo | OK |
| Status de entrega | lida antes de entregue; entregue atrasado; mensagem nunca enviada; sem campos; falha repetida conta uma vez; status junto com mensagem no mesmo envio; status do número da equipe | OK |
| Sessão expirada e cliente que some | expirada em cada etapa (botão da etapa seguinte, nunca cria pedido); "sim" no resumo expirado; endereço solto depois de expirar; aviso uma vez só; voltar 26 h depois (sem aviso de expirado nem privacidade repetida); atendente pedido e volta no dia seguinte | OK |
| Meia-noite e fechamento | 23:50 (dia seguinte em UTC) agendado para 07:00 com o dia de Fortaleza; 00:05 "hoje às 07:00"; começa 19:58 e confirma 20:01; `aceitarAgendado:false`; sábado 20:30; domingo 11:59 e 12:00; "horário" às 19:59 e 20:00; virada 23:59 para 00:01 | OK |
| Limites por contato | 30 por minuto (31ª avisa, 32ª ignora, próximo minuto volta); por contato; lote de 35; 300 por dia e dia seguinte; 5 pedidos por dia e dia seguinte; cancelados não contam | OK |
| Atendente assumido | cliente escreve (texto, áudio, localização, "Confirmar" velho) em silêncio e sem criar pedido; "menu" devolve ao robô; conversa completa (assumir, responder 2 vezes, devolver, pedido novo); devolver com janela de 24 h fechada; apagar dados durante o atendimento; não lidas; trava de 10 min do aviso | OK, exceto BUG-44 (concorrência) |
| Equipe | mensagens da equipe (7 tipos) ignoradas; lote misturado; cliente que cita o número da distribuidora | OK |

### 10.2 BUGs novos (BUG-30 em diante)

Gravidade como na seção 4: **importante** = corrigir antes de depender; **menor** = pode ir depois. Nenhum **bloqueia**. Todos têm teste `todo` (arquivo e nome entre parênteses). Como testar no número de teste da Meta: os passos abaixo funcionam do celular de teste (A) sem preparo; os de horário não dependem do celular.

| Id | Gravidade | Resumo | Teste | Situação (0.8.1) |
|---|---|---|---|---|
| BUG-30 | menor | Frase de pagamento ("no pix", "vou pagar em dinheiro") não escolhe a forma | extra1 | RESOLVIDO: forma citada como palavra em frase curta (só uma forma) · extra1 "formas de pagamento em frase" + correcoes-081 "BUG-30" |
| BUG-31 | menor | Erro de digitação ("gaz", "agoa") não acha produto | extra1 | RESOLVIDO: "z" final = "s" e erro de uma letra em palavra de 4+ letras · extra1 "'gaz'" + correcoes-081 "BUG-31/32" |
| BUG-32 | menor | Plural de apelido ("botijões", "galões") não acha produto | extra1 | RESOLVIDO: plural normalizado dos dois lados (botijões/galões/garrafões) · extra1 "'quero 2 botijões'" + correcoes-081 "BUG-31/32" |
| BUG-33 | menor | "Sim!", "ok.", "Sim, pode confirmar" não confirmam o resumo | extra1 | RESOLVIDO: confirmação sem pontuação, só palavras de concordância · extra1 "'Sim!' e 'ok.'" + correcoes-081 "BUG-33" |
| BUG-34 | menor | Quantidade "2,5" ou "1.5" vira 2 e 1 sem avisar | extra1 | RESOLVIDO: pede de novo com `qtdInteira` · extra1 "quantidade fracionada" + correcoes-081 "BUG-34/35" |
| BUG-35 | menor | Quantidade "-1" ou "-5" vira 1 e 5 | extra1 | RESOLVIDO: idem (`qtdInteira`) · extra1 "quantidade negativa" + correcoes-081 "BUG-34/35" |
| BUG-36 | menor | Troco "-50" vira R$ 50 | extra2 | RESOLVIDO: pede de novo com `trocoSoValor` · extra2 "troco '-50'" + correcoes-081 "BUG-36/37" |
| BUG-37 | menor | Troco "100 ou 200" vira R$ 100 | extra2 | RESOLVIDO: dois valores = `trocoUmValor` · extra2 "troco com dois valores" + correcoes-081 "BUG-36/37" |
| BUG-38 | menor | "Cadê meu pedido, já faz 2 horas" não consulta o status | extra2 | RESOLVIDO: frase curta (até 60) · extra2 "'cadê meu pedido' com texto a mais" + correcoes-081 "BUG-38" |
| BUG-39 | menor | Comando com emoji ("cancelar 😡") não é reconhecido | extra2 | RESOLVIDO: comandos comparados sem emoji · extra2 "'cancelar 😡'" + correcoes-081 "BUG-42/39" |
| BUG-40 | **importante** | "cancelar" depois do pedido confirmado responde "Pedido cancelado", mas o pedido segue ativo e a equipe não é avisada | extra2 | RESOLVIDO: novo = cancela de fato; saiu = não cancela, avisa a equipe · extra2 "'cancelar' depois do pedido confirmado" + correcoes-081 (5 testes "BUG-40") |
| BUG-41 | menor | Localização sem coordenadas avança sem endereço | extra2 | RESOLVIDO: pede o endereço escrito · extra2 "localização sem latitude/longitude" + correcoes-081 "BUG-41" |
| BUG-42 | **importante** | Comando com pontuação ("Cancelar!", "atendente!", "voltar.") vira resposta da etapa (no nome, "Cancelar!" é gravado como nome de quem recebe) | extra2 | RESOLVIDO: comandos comparados sem pontuação · extra2 "comando com pontuação" + correcoes-081 "BUG-42/39" |
| BUG-43 | **importante** | Frase natural pedindo atendente ("preciso de um atendente", "atendente por favor") não chama a equipe e vira texto da etapa | extra2 | RESOLVIDO: frase curta com pedido/cortesia; gatilhos dos ramos dentro de frase curta · extra2 "frase natural pedindo atendente" + correcoes-081 "BUG-43" + ramos-modelos "lanchonete (BUG-43)" |
| BUG-44 | menor | Duas mensagens do mesmo cliente ao mesmo tempo: a última gravação da sessão apaga a primeira (sem trava por contato fora do Confirmar) | extra3 | RESOLVIDO: trava por contato no webhook · extra3 "dois toques quase juntos" + correcoes-081 (3 testes "BUG-44") |

Também ficaram como `todo` três casos de **observação já conhecida** (sem número de BUG novo): quantidade por extenso e troco por extenso (**OBS-07**) e endereço sem número (**OBS-02**). Se a decisão for aceitar, basta remover a marca `todo` do teste.

#### Passos para reproduzir (esperado × obtido)

- **BUG-30.** No pagamento escrever "no pix" (ou "vou pagar em dinheiro"). Esperado: escolhe Pix (ou Dinheiro). Obtido: a pergunta de pagamento se repete, sem explicar. Só o nome puro ("pix", "DINHEIRO", "cartão") funciona; o botão resolve.
- **BUG-31.** No menu escrever "gaz". Esperado: opções de gás. Obtido: "Não encontrei "gaz" entre os produtos" e o menu completo. Só acento e caixa são tolerados.
- **BUG-32.** No menu escrever "quero 2 botijões". Esperado: Gás P13 e pergunta de quantidade. Obtido: "Não encontrei". O apelido cadastrado é "botijão" (singular) e "botijões" não o contém. O mesmo vale para "galões" e "garrafões". É a frase mais comum de quem digita.
- **BUG-33.** No resumo escrever "Sim!" (ou "ok." ou "Sim, pode confirmar"). Esperado: confirma. Obtido: o resumo aparece de novo e o cliente acha que travou (o botão Confirmar continua na tela). Só "sim", "ok", "confirmar", "isso" exatos valem.
- **BUG-34.** Na quantidade escrever "2,5". Esperado: pedir número inteiro. Obtido: grava 2 (e "1.5" grava 1) sem avisar. O "Anotado" mostra o resultado, por isso o risco é baixo.
- **BUG-35.** Na quantidade escrever "-1" ou "-5". Esperado: recusar. Obtido: grava 1 e 5 (o "-" é tratado como pontuação e removido).
- **BUG-36.** Com pagamento em dinheiro e total menor que R$ 50 (ex.: 1 Água 10 L, R$ 9), escrever "-50" no troco. Esperado: recusar. Obtido: troco de R$ 50,00 (mesma causa do BUG-35).
- **BUG-37.** No troco escrever "300 ou 500". Esperado: pedir um valor só. Obtido: troco de R$ 300,00 (pega o primeiro número). A equipe leva o troco errado se o cliente quis dizer 500.
- **BUG-38.** Depois de fazer um pedido, escrever "cadê meu pedido, já faz 2 horas" (ou "cadê meu pedido por favor"). Esperado: "Seu pedido #N: ...". Obtido: o menu de vendas. Só a frase exata ("cadê meu pedido", "kd meu pedido", "status") responde (OBS-17 já resolveu o caso exato).
- **BUG-39.** No nome escrever "cancelar 😡". Esperado: cancela. Obtido: vira o nome de quem recebe (o mesmo vale para "atendente 🙏").
- **BUG-40.** Fazer um pedido até o fim (Confirmar) e escrever "cancelar". Esperado: ou cancela de verdade (painel em "Cancelado" e equipe avisada), ou avisa que o pedido já foi feito e manda falar com a equipe ("atendente"), ou ao menos avisa a equipe. Obtido: "Pedido cancelado. Quando quiser, é só mandar oi."; no painel o pedido continua "Novo", a equipe não recebe nada e a entrega sai. **Gravidade importante**: o cliente acredita que cancelou e a distribuidora entrega e cobra. Sugestão: com `fim` e último pedido em `novo`, responder que o pedido já foi enviado e chamar a equipe (reaproveitando o aviso de atendente).
- **BUG-41.** (Só por teste automático; a Meta sempre envia coordenadas.) Localização sem latitude/longitude na etapa de endereço avança para a referência sem endereço; só no resumo o bot volta a pedir o endereço.
- **BUG-42.** Na etapa do nome (ou da referência) escrever "Cancelar!" ou "atendente!" ou "voltar.". Esperado: executar o comando. Obtido: o texto é gravado como nome (ou referência) e o pedido segue para o resumo com "👤 Cancelar!". Causa: cancelar, voltar, menu e atendente comparam o texto sem tirar a pontuação (apagar, horário, ajuda e status já tiram). **Gravidade importante**: "cancelar!" e "atendente!!" são escritas muito comuns de quem está irritado.
- **BUG-43.** Na etapa do nome escrever "preciso de um atendente" (ou "me passa pra um atendente", "atendente por favor"). Esperado: chama a equipe. Obtido: vira o nome e o resumo aparece. Só "atendente", "humano", "pessoa" (com "quero falar com") e o botão "Falar com atendente" da lista chamam. **Gravidade importante**: quem pede ajuda é ignorado.
- **BUG-44.** Dois toques do mesmo cliente processados ao mesmo tempo (ex.: quantidade e "Não, continuar" em menos de 100 ms, duas chamadas paralelas do webhook): a sessão é lida duas vezes e a última gravação vence; o cliente fica preso na pergunta de quantidade, com a quantidade perdida. Esperado: aplicar um depois do outro. O Confirmar já tem trava por contato; o resto do roteiro não. Chance baixa (exige duas mensagens quase juntas); resolve repetindo o toque.

### 10.3 O que só dá para testar no celular (número de teste da Meta) e o que o automático já cobre

- **Já coberto pelo automático** (Redis em memória, Meta simulada, relógio fixo): tudo da tabela 10.1, inclusive limites (30 por minuto, 300 por dia, 5 pedidos por dia), horário e virada de dia, mensagens enormes, reenvio da Meta, status de entrega e atendente pelo painel.
- **Não coberto pelo automático (celular ou ambiente real)**: expiração real de 2 h e de 24 h no Redis (aqui a sessão é apagada à mão, a marca de 24 h também; `redis-real.test.mjs` só roda com `redis-server`); trava de 10 min do aviso de atendente e janela de 24 h da Meta com relógio real; botões e listas reais (rótulo cortado em 20 e 24 caracteres, teclado do celular colocando ponto final ou emoji automático, que dá base para BUG-33/39/42); localização real pelo clipe e áudio real; mensagem enorme colada de verdade (o app corta em 4096); duas mensagens realmente simultâneas (BUG-44) e a ordem de entrega do lote pela Meta; status `delivered`/`read`/`failed` reais; aviso à equipe fora da janela de 24 h (modelo); fuso real do servidor da Vercel perto da meia-noite (`TZ` do ambiente; o código usa o fuso da config).
- **Roteiro rápido no celular para os BUGs importantes** (5 min, celular A): (1) fazer um pedido e, depois de Confirmar, escrever "cancelar" (BUG-40); (2) no nome escrever "Cancelar!" (BUG-42); (3) no nome escrever "preciso de um atendente" (BUG-43). Esperado: nenhum vira dado do pedido, e o aviso à equipe chega no celular B.

### 10.4 Correções da 0.8.1 (dev-bots, 12/12)

Os 15 BUGs (BUG-30 a BUG-44) estão **RESOLVIDOS** (coluna "Situação" da 10.2): os testes `todo` deles viraram testes normais e
passam, e `test/correcoes-081.test.mjs` tem os casos a mais (o que não pode disparar, aviso à equipe, painel, trava). Das três
observações antigas:

- **OBS-07, quantidade por extenso: RESOLVIDA** ("um/uma" a "vinte", também "quero duas"; "vinte e um" continua pedindo o número). Teste extra1 "quantidade por extenso".
- **OBS-07, troco por extenso: PENDENTE.** Centenas e valores compostos ("duzentos e cinquenta") pedem um leitor de números compostos; o ganho é pequeno (o cliente digita o número ou toca no botão). Teste continua `todo`.
- **OBS-02, endereço sem número: PENDENTE.** Exigir número recusaria endereços reais sem número (s/n, sítio, zona rural, condomínio pelo nome). Precisa de decisão de regra (ex.: aceitar "s/n" explícito). Teste continua `todo`.

**Comportamento novo do "cancelar" (BUG-40).** Vale quando não há pedido sendo montado (depois do Confirmar, com a sessão
vencida ou ainda no menu sem nada escolhido) e olha o último pedido do contato feito nas últimas 24 h:
- pedido **novo**: é cancelado de fato (status Cancelado, sai do total do dia, anonimizado se o cliente tinha pedido para apagar os dados), a equipe recebe "❌ Cliente cancelou o pedido #N" e o painel mostra "cancelado pelo cliente no WhatsApp"; o cliente recebe `pedidoCancelado`;
- pedido que já **saiu**: o robô **não** cancela; marca o pedido ("⚠️ cliente pediu para cancelar: fale com ele" no painel), avisa a equipe e responde `cancelarSaiu` (a equipe vai falar com ele);
- entregue, cancelado ou sem pedido: `nadaCancelar` (ou o menu, se for a 1ª mensagem sem pedido nenhum).
"cancelar" no meio de um pedido sendo montado continua cancelando só a montagem ("Pedido cancelado"), sem mexer no anterior.

**Mutação** (a correção desfeita, a suíte tem de falhar): (1) BUG-42, `cancelar` comparado com o texto cru: 5 falhas;
(2) BUG-44, sem a trava por contato: 2 falhas; (3) BUG-40, sem o cancelamento do pedido gravado: 4 falhas; (4) BUG-43, sem a
frase curta: 3 falhas; (5) BUG-43, sem o limite de 60 caracteres: 1 falha. Restaurado o código, tudo verde.

**Suíte:** 382 testes, 380 ok, 0 falhas, 2 `todo` (OBS-07 troco e OBS-02). Roteiro no celular da 10.3 vale para conferir os BUGs importantes no número de teste.

## 11. Rodada 19/12 (v0.9): conversas dos 3 ramos novos, cancelamento pós-pedido e ruído do Nordeste (BUG-45 em diante)

Responsável: `qa-bots`. Pedido do Thiago: mais testes de conversa para a próxima versão. **Nenhum código de produção foi alterado**: só testes novos e esta seção. Base: v0.8.1 (382 testes, 380 ok, 2 `todo`). Esta rodada soma **96 testes novos** (86 ok, 10 `todo` = BUG-45 a BUG-53). Suíte inteira na árvore de 19/12 (inclui o trabalho em paralelo de outros agentes): **484 testes, 472 ok, 0 falhas, 12 `todo`** (os 10 novos mais OBS-07 troco e OBS-02).

**Arquivos** (`bots/distribuidora/test/`): `ajuda-ramos.mjs` (apoio: 6 clientes FICTÍCIOS só em memória, nada em `clientes/`: `lanche` com equipe de 2 pessoas, `salao` e `loja` com 1, `lojaVazia` sem equipe, `lancheFechado` e `salaoFechado` com horário 18h-23h, este sem aceitar agendado), `conversa-0900a.test.mjs` (43 testes: ramos), `conversa-0900b.test.mjs` (32: gás e água), `conversa-0900c.test.mjs` (21: atendente, equipe, isolamento). Rodar só esta rodada: `cd bots/distribuidora && node --test test/conversa-0900*.test.mjs`.

### 11.1 Casos cobertos (todos automáticos, Meta simulada)

| Tema | Casos | Resultado |
|---|---|---|
| Lanchonete | voltar em cada etapa (observação, entrega/retirada, endereço, pagamento, troco, nome); entrega/retirada por número (1, 2) e por texto ("RETIRADA!", "Entrega 😋"); texto sem sentido repete a pergunta; observação 200 e 201, "não", só espaços; localização, áudio e figurinha na observação; Corrigir > observação e > entrega/retirada; cancelar nas 10 etapas; cancelar depois de confirmar (novo e pronto/saiu); apagar meus dados (observação, endereço, telefone); gatilhos em frase curta em 5 etapas; 2 itens (X-burguer 2x + refri 3x = R$ 68,00); 6º pedido do dia (limite 5); fechada com agendado | OK, exceto BUG-45 |
| Salão / barbearia | voltar em 4 etapas; serviço por nome, apelido ("CABELO"), frase ("quero barba"); serviço fora da tabela; preferência de dia (4 a 120) e profissional (2 a 60); Corrigir > dia e horário; gatilhos em 5 etapas ("estou grávida" nunca fica na sessão); preferência longa que cita "evento" não chama; cancelar nas 6 etapas; cancelar depois (novo cancela, confirmado pela equipe não cancela); apagar meus dados; fechado sem agendado; fecha no meio do pedido (22:00 aberto, 23:01 fechado); resumo e aviso sem endereço, pagamento nem troco | OK, exceto BUG-47 e BUG-53 |
| Loja | voltar (e na 1ª pergunta repete a lista); categoria por número 1-7, por texto, 8 e 0 recusados; descrição 3 a 300; quantidade até 60; entrega/retirada por número e texto; nunca mostra preço (nem se perguntam "quanto custa?"); gatilhos em 6 etapas ("NOTA FISCAL!", "garantia 😠"); descrição longa que cita "troca" não chama; cancelar nas 6 etapas e depois de confirmar (novo e em andamento); apagar meus dados; Corrigir > produto; equipe vazia | OK, exceto BUG-45 |
| Atendente e equipe | em cada ramo: pedido de atendimento avisa **todas** as pessoas da equipe uma só vez (nova solicitação em 10 min não reavisa), assumir pela tela, robô mudo (texto, áudio, localização, botão velho, "horário"), responder pela tela, devolver (menu do ramo), pedido novo normal, "menu" do cliente; 2ª pessoa da equipe escrevendo ao número é ignorada; equipe vazia (pedido grava, "vendedor" não promete aviso, assumir e devolver funcionam); mensagem repetida no salão e na loja; sessão vencida; confirmar por texto; "horário" em 10 etapas; localização só vale no endereço da lanchonete; mesmo telefone em dois ramos (sessão, pedido e "apagar meus dados" separados) | OK, exceto BUG-51 |
| Cancelamento pós-pedido (0.8.1) | novo (cancela, sai do total do dia, equipe avisada com o telefone); 6 formas de pedir ("CANCELA", "pode cancelar!!", "cancelar 😡"...); duas vezes seguidas (1 aviso); saiu (não cancela, marca no painel); entregue; já cancelado; contato sem pedido; pedido de 25 h (não cancela) e de 23 h (cancela); dois pedidos no dia (só o último); agendado; atendente chamado | OK, exceto BUG-46 e BUG-51 |
| Frases naturais e ruído (gás e água) | pedido inteiro com "OXE, BOA TARDE!!! 😀", "bota um botijão aí visse", "NAO!!", endereço com emoji, "no PIX oxe", nome com emoji, "SIM!!!"; "dois galão", "2 galão"; "mais algum item?" por texto (8 variações); risada, figurinha e reação; endereço regional ("s/n", sítio, "perto da bodega") | OK, exceto BUG-48 a BUG-50 e BUG-52 |
| Regressão BUG-30 a BUG-44, variações novas | pagamento em frase ("pago no pix", "vou de cartão", "pix ou dinheiro" não escolhe); "agoa", "galões", "GARRAFÃO!"; confirmar ("Sim, pode confirmar", "ok!!", "pode ser") e o que não confirma ("não sei", "sim mas troca o nome"); quantidade "3,5", "-2", "0,5", "meio", "dois e meio"; troco "-20", "50 ou 100", "50/100", "50 e 100"; "kd meu pedido??"; "menu 🙏", "VOLTAR 😭", "voltar...", "menu?", "cancelar!!!"; localização com coordenadas nulas, vazias e texto; "chama um atendente aí", "atendente pf"; 3 toques simultâneos; A cancela e B consulta em paralelo | OK (nenhuma regressão) |

### 11.2 BUGs novos (BUG-45 em diante)

Gravidade como na seção 4. Todos tinham teste `todo` (arquivo e nome entre parênteses). Nenhum **bloqueia**; dois são **importantes**. **Situação: todos corrigidos na 0.9.0 (ver 11.2.1).**

| Id | Gravidade | Resumo | Teste |
|---|---|---|---|
| BUG-45 | menor | Escolha genérica (entrega/retirada, categoria da loja) só aceita a opção inteira ou o número: "entrega por favor", "vou retirar", "pode ser entrega", "construção" (para "Construção (básico)"), "quero tintas" repetem a pergunta | 0900a "escolha genérica por frase" |
| BUG-46 | **importante** | Frases comuns de cancelar ("preciso cancelar", "cancela aí", "desisti", "não quero mais", "quero cancelar o horário") não são comandos: no meio do pedido viram nome, endereço ou referência; depois do pedido abrem o menu e o pedido segue ativo | 0900b "frases naturais de cancelar" (2 testes) |
| BUG-47 | menor | Serviço com pontuação ou emoji ("barba!", "Barba 💈") responde "Temos mais de uma opção" (só "barba" funciona; vale também no gás: "botijão!!!" funciona só quando o nome é único) | 0900a "serviço com pontuação ou emoji" |
| BUG-48 | menor | Quantidade dita na frase ("dois galão", "3 botijões") é perdida: acha o produto e pergunta "Quantos?" | 0900b "quantidade dita na frase" |
| BUG-49 | menor | "bujão" (como o Nordeste chama o botijão) não é reconhecido. Correção só de config (apelido na distribuidora real), sem código | 0900b "'bujão'" |
| BUG-50 | menor | "gas 13", "gás 45", "P 13" (número sem o P) respondem "mais de uma opção" | 0900b "'gás 13'" |
| BUG-51 | **importante** | "cancelar" com a conversa em atendimento humano (chamado ou assumido) tira o cliente do atendimento, responde "Pedido cancelado" e o pedido continua novo, sem aviso à equipe | 0900b "com o atendente chamado ou assumido, 'cancelar'..." |
| BUG-52 | menor | "Quer mais algum item?" por texto: "é só isso mesmo", "mais nada", "nada mais", "pode fechar", "por enquanto não" repetem a pergunta (valem "só isso", "nada", "finalizar", "não quero mais") | 0900b "'mais algum item?' com frase natural" |
| BUG-53 | menor | "cadê meu orçamento" (loja) e "cadê meu horário" (salão) abrem o menu; só "pedido"/"entrega" são reconhecidos | 0900c "'cadê meu orçamento'..." |

**Passos, esperado × obtido** (todos reproduzem no celular de teste, celular A, com o ramo/cliente de teste ligado; para os ramos novos é preciso um cliente de teste apontando para o bot, o que hoje só existe nos testes automáticos):

- **BUG-45.** Lanchonete: no "Vai ser entrega ou retirada?" escrever "vou retirar". Esperado: Retirada, segue para o endereço. Obtido: repete a pergunta. Loja: na categoria escrever "construção". Esperado: Construção (básico). Obtido: "Escolha uma das opções abaixo". Contraste: no pagamento "no pix" já funciona (BUG-30).
- **BUG-46.** (a) Fazer um pedido até o nome e escrever "preciso cancelar". Esperado: cancela. Obtido: vira o nome e o resumo mostra "👤 preciso cancelar". (b) Na etapa do endereço escrever "não quero mais": é aceito como endereço (3 palavras, 14 caracteres). (c) Depois de Confirmar escrever "cancela aí" ou "desisti do pedido": menu de boas-vindas, pedido continua novo e a equipe entrega e cobra. **Importante**: é a mesma família de BUG-40/42; o cliente que desiste de um jeito natural não consegue.
- **BUG-47.** Salão: escrever "barba!" (ou "Barba 💈") no serviço. Esperado: anota Barba. Obtido: "Temos mais de uma opção para barba!" (Barba e Corte + barba). "barba" sem sinal funciona.
- **BUG-48.** Gás: escrever "dois galão". Esperado: 2x Água 20 L, vai ao "mais". Obtido: "Água 20 L (galão). Quantos?" (a quantidade dita se perde). Sem prejuízo: o cliente responde a quantidade.
- **BUG-49.** Gás: escrever "um bujão". Esperado: Gás P13. Obtido: "Não encontrei 'um bujão' entre os produtos". Sugestão: acrescentar "bujão" e "bujao" aos `apelidos` do P13 na config da distribuidora real (hoje só há botijão, p13, gás de cozinha).
- **BUG-50.** Gás: escrever "gas 13". Esperado: Gás P13. Obtido: "Temos mais de uma opção para gas 13". "p13" e "botijão de 13" funcionam.
- **BUG-51.** Qualquer ramo: pedir "atendente" (ou deixar a equipe assumir pela tela) e, em seguida, escrever "cancelar". Esperado: o robô continua mudo (a equipe cancela) ou ao menos cancela de verdade e avisa. Obtido: "Pedido cancelado. Quando quiser, é só mandar oi." e a sessão sai do atendimento humano; se havia pedido novo, ele continua novo e a equipe não é avisada. **Importante**: o cliente acredita que cancelou e a entrega sai; a equipe que está falando com ele passa a ser ignorada pelo robô, que volta a responder. Causa provável: no fluxo o "cancelar" é testado antes do estado `humano`; "voltar", "horário", "ajuda" e "cadê meu pedido" já respeitam o `humano`.
- **BUG-52.** Gás: depois da quantidade, em "Quer mais algum item?" escrever "é só isso mesmo". Esperado: segue para o endereço. Obtido: repete a pergunta.
- **BUG-53.** Loja: depois do pedido escrever "cadê meu orçamento". Esperado: status do orçamento. Obtido: menu. Com "cadê meu pedido" funciona e usa a palavra do ramo ("Seu orçamento #n: recebida, aguardando a equipe").

**Observações (não são bug)**
- **OBS-30.** Lanchonete: o motor não tem pergunta condicional; quem escolhe "Retirada" e depois escreve um endereço de rua, ou "Entrega" e "retirar no balcão", é aceito; a equipe vê os dois campos no aviso. Já descrito em `docs/ramos-modelos.md` (§2.1). Teste documenta (0900c, último).
- **OBS-31.** Salão: um gatilho em frase curta dentro da preferência ("sábado antes do evento", "quero marcar mas preciso remarcar depois", até 60 caracteres) chama a equipe em vez de gravar a preferência. É o desenho do BUG-43 e o resultado é seguro (a equipe responde); só confirmar com o dono se "evento" e "orçamento" devem mesmo ser gatilho no salão.
- **OBS-32.** Salão: o mesmo serviço escolhido duas vezes ("corte" e "corte") fica 1x (não há quantidade no ramo): correto, mas o cliente não é avisado.

### 11.2.1 Situação na 0.9.0 (dev-bots, 19/12)

Todos os `todo` da rodada viraram testes normais (passam com a correção e falham sem ela, conferido com o código anterior). Testes extras de limites e da segurança em `test/rodada-090.test.mjs`. Suíte: **521 testes, 519 ok, 0 falhas, 2 `todo`** (OBS-07 troco por extenso e OBS-02, pendentes de decisão).

| Id | Situação | Como ficou | Teste |
|---|---|---|---|
| BUG-45 | **CORRIGIDO** | Escolha genérica aceita frase curta com uma palavra parecida (plural, uma letra, mesma raiz de 5+ letras) com **uma só** opção: "entrega por favor", "vou retirar", "pode ser entrega", "construção", "quero tintas", "retirar". Frase com "não" nunca escolhe | 0900a "escolha genérica por frase" |
| BUG-46 | **CORRIGIDO** | Frase curta (até 60) de cancelar é o comando: começa por "cancela/cancelar" ("cancela aí", "cancelar o horário"), verbo de pedido + até 3 palavras + cancelar ("preciso cancelar", "quero cancelar o gás"), "desisti/desisto (do pedido)", "não quero mais" (sem "nada"). No meio do pedido cancela; depois do pedido, cancelamento pós-pedido da 0.8.1. No "Quer mais algum item?", "não quero mais" continua sendo "só isso". "Rua da Cancela, 10" continua endereço | 0900b (2 testes) + rodada-090 "BUG-46 (limites)" |
| BUG-47 | **CORRIGIDO** | Nome exato também sem pontuação, emoji e cortesia no fim ("barba!", "Barba 💈", "quero a barba por favor") | 0900a "serviço com pontuação ou emoji" |
| BUG-48 | **CORRIGIDO** | Quantidade no começo da frase ("dois galão", "3 botijões", "quero 4 botijões") anota o item e vai ao "mais algum?". "um/uma" é artigo (continua perguntando); acima do máximo pergunta. Os testes antigos que esperavam a pergunta ("dois galão", "quero 2 botijões", "quero 3 garrafões") foram atualizados | 0900b "quantidade dita na frase" + rodada-090 "BUG-48 (limites)" |
| BUG-49 | **CORRIGIDO (config)** | "bujão"/"bujao" nos `apelidos` do P13 da `distribuidora-teste` e nas instruções de IA do `gas-agua`. Para a distribuidora real: acrescentar na config dela | 0900b "'bujão'" |
| BUG-50 | **CORRIGIDO** | "P 13" vira "p13"; um número na frase ("gas 13", "gás 45") desempata entre os produtos achados quando sobra um só com aquele número no nome/apelido | 0900b "'gás 13'" |
| BUG-51 | **CORRIGIDO (decisão documentada)** | Com atendente chamado ou assumido, "cancelar" (e as frases do BUG-46): se há pedido do próprio número das últimas 24 h em "novo", cancela de verdade e avisa a equipe ("Cliente cancelou o pedido #n"); em "saiu", marca `pediuCancelar` e avisa (N-34). Em todos os casos **a conversa continua com a equipe** (sessão `humano`; assumida continua 24 h). Sem pedido: resposta neutra ("Recebi sua mensagem. A pessoa que está atendendo você vai ver por aqui...", texto `cancelarComAtendente`), sem aviso extra: a mensagem fica na conversa que a equipe vê no painel. Nunca "Pedido cancelado." sem cancelar. O teste `todo` antigo (que esperava o pedido continuar novo) foi reescrito para a decisão | 0900b (3 testes) |
| BUG-52 | **CORRIGIDO** | "Mais algum item?": "é só isso mesmo", "mais nada", "nada mais", "pode fechar", "por enquanto não", "não obrigado", "só esse" seguem | 0900b "'mais algum item?' com frase natural" |
| BUG-53 | **CORRIGIDO** | "cadê meu orçamento/horário/agendamento/solicitação", "meu agendamento" mostram o status | 0900c "'cadê meu orçamento'" |
| OBS-07, OBS-02 | PENDENTE (decisão) | Sem mudança | `todo` |

Também na 0.9.0 (segurança, `docs/seguranca.md` §10.2.1): N-34, N-35, N-37, N-39, N-40, N-42; fila do atendente com pedidos de até 2 dias antes ainda "novo"/"saiu" (marcados com a data). Para o celular, o roteiro rápido de 11.3 vale como conferência das correções.

### 11.3 O que só dá para testar no celular (número de teste da Meta) e o que o automático já cobre

- **Já coberto pelo automático**: tudo da tabela 11.1, com o relógio fixo (quarta 10:00 em Fortaleza) e outros horários simulados.
- **Só no celular / ambiente real**: os 3 ramos novos **só existem em teste automático**: não há cliente nem número deles na Meta (CLAUDE.md: nada para cliente real sem OK do Thiago). Para testar no celular é preciso o Thiago aprovar um cliente de teste de ramo (ex.: `npm run novo-cliente -- <slug> --bot lanchonete`) e o número de teste da Meta apontar para ele; sem isso, o celular só confere o gás e água. Também só no celular: teclado do telefone (ponto final, emoji e maiúscula automáticos: base dos BUG-45, 46 e 47), lista e botões reais (rótulos cortados), "visse"/"oxe" digitados de verdade com corretor ligado (o corretor pode trocar "bujão" por "bujão" ou "bujao"), localização pelo clipe, áudio, duas mensagens realmente simultâneas, janela de 24 h e modelo de aviso à equipe fora dela, avisos reais a **duas** pessoas da equipe (uma delas pode estar fora da janela de 24 h), expiração real de 2 h da sessão.
- **Roteiro rápido no celular (5 min, celular A, só gás e água)**: (1) pedido até o nome e escrever "preciso cancelar" (BUG-46); (2) pedir "atendente", esperar o aviso no celular B e escrever "cancelar" (BUG-51); (3) em "Quer mais algum item?" escrever "é só isso mesmo" (BUG-52); (4) escrever "um bujão" e "dois galão" (BUG-49, BUG-48). Esperado: nenhum vira dado do pedido; BUG-51 não pode dizer "Pedido cancelado" com a equipe atendendo.
