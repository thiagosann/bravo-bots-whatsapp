# Testes do bot da distribuidora (gás e água)

Responsável: `qa-bots`. Código testado: `bots/distribuidora/` (versão 0.1.0, estado de 2026-12-01).
Este documento descreve o comportamento do código **atual**. Onde o comportamento é duvidoso, há uma **OBSERVAÇÃO** (OBS-nn) com sugestão. Nenhum código foi alterado.

## 1. Resultado do teste automático (2026-12-01)

Comando: `cd bots/distribuidora && node teste-conversa.mjs` (usa a memória do processo no lugar do Redis e uma Meta simulada; não envia nada de verdade).

| Verificação | Resultado |
|---|---|
| `GET` de verificação do webhook (token certo / errado) | 200 / 403 |
| Pedido completo: 2 itens, endereço curto "abc" recusado, endereço certo, referência, dinheiro com troco 300, nome do perfil, confirmar | Pedido #1 criado, cliente e distribuidora avisados, total R$ 262,00 |
| Mensagem repetida (mesmo id) | Nenhuma resposta (ignorada) |
| Localização + Pix + referência pular + nome digitado ("João") | Pedido #2 criado, com link do mapa |
| Atendente: aviso à distribuidora, bot em silêncio ("alô?"), "menu" volta | OK |
| Mensagem vinda do número da distribuidora | 0 respostas (ignorada) |
| Painel com senha: lista os pedidos (2) e mostra o endereço | 200, OK |
| Painel: mudar status do pedido 1 para "saiu" | 303, pedido aparece como "saiu" |
| Painel sem senha | 401 |

O script terminou sem erro. Não há `assert`: ele imprime a conversa e quem lê confere (o "ok" acima é conferência por leitura da saída). **O teste automático não cobre**: Redis real, expiração de 2 h, assinatura da Meta, envio real, painel em celular, tipos de mensagem não suportados, confirmação dupla, vários números de distribuidora, texto livre fora do roteiro. Parte disso foi verificada por mim com scripts descartáveis (marcado como "verificado por script" nos casos); isso **não** entrou no repositório.

Legenda das colunas: **Auto** = coberto por `teste-conversa.mjs` (sim / não). **Celular** = só dá para validar de verdade no número de teste da Meta (sim / não; "não" = dá para validar rodando o código, mas repita 1 vez no celular no roteiro da seção 5).

Notação: `[Botão]` = toque no botão; `(lista) X` = escolha na lista "Ver produtos"; `"texto"` = digitado. Produtos de exemplo: Gás P13 R$ 110, Gás P45 R$ 420, Água 20 L R$ 14, Água 10 L R$ 9; taxa de entrega 0; pagamentos Pix, Dinheiro, Cartão na entrega.

## 2. Casos de teste

### 2.1 Caminho feliz e itens

| Nº | Entrada (passo a passo) | Resultado esperado (código atual) | Auto | Celular |
|---|---|---|---|---|
| CT-01 | 1. "oi" 2. (lista) Gás P13 3. [2] 4. [Não, continuar] 5. "Rua das Flores, 123, Centro" 6. "casa azul" 7. [Cartão na entrega] 8. [Pode usar] 9. [Confirmar] | Saudação com lista; pergunta qtd (botões 1/2/3); "Anotado" com 2x R$ 220,00; pede endereço; pede referência; "Total: R$ 220,00. Como vai pagar?"; pergunta nome com o do perfil; resumo com "Cartão na entrega" (sem linha de troco); após Confirmar: "Pedido #N recebido, previsão 30 a 50 minutos". Distribuidora recebe "NOVO PEDIDO #N" com link `wa.me`. Pedido aparece no painel como "Novo". | parcial (a rota com dinheiro/troco está coberta; cartão não) | sim |
| CT-02 | Dois produtos: Gás P13 [2] > [Adicionar outro] > Água 20 L, digitar "3" > [Não, continuar] > resto como CT-01 | Resumo com 2 linhas (R$ 220 + R$ 42) e total R$ 262,00. | sim | não |
| CT-03 | Os 4 produtos, em sequência, 1 de cada | Total R$ 553,00. Lista não oferece "produto já escolhido" (continua mostrando os 4). | não | não |
| CT-04 | Gás P13 [2] > [Adicionar outro] > Gás P13 [1] | **Substitui**, não soma: fica 1x Gás P13 (não 3x). O produto repetido vai para o **fim** da lista de itens. Mensagem é só o "Anotado" (não avisa que trocou). Ver OBS-09. Verificado por script. | não | não |
| CT-05 | Pedido pelo botão de Pix com chave configurada (`PIX_CHAVE`) | Após confirmar, cliente recebe também "Chave Pix: ... (R$ total). Se preferir, pague na entrega." Verificado por script. | não | sim |
| CT-06 | Pix **sem** `PIX_CHAVE` | Confirmação sem linha da chave Pix (cliente não sabe para onde pagar). Ver OBS-14. | sim (caso Pix do teste) | sim |
| CT-07 | Total acima de R$ 1.000 (ex.: Gás P45 x20 = R$ 8.400) | Aceito; sem limite de valor. Só confira que o resumo cabe (limite de 1024 caracteres do corpo do botão, cortado). | não | não |

### 2.2 Voltar, corrigir e cancelar

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-10 | Chegar no resumo e tocar [Corrigir] | Mensagem "Sem problema, vamos refazer." + lista de produtos. **Apaga tudo** (itens, endereço, pagamento): recomeça do zero. Ver OBS-04. | não | sim |
| CT-11 | Digitar "corrigir" no resumo | Igual ao CT-10. | não | não |
| CT-12 | Digitar "voltar" em cada etapa (endereço, referência, troco, nome) | **Não existe "voltar".** Endereço: "Preciso do endereço completo" (6 letras). Referência: vira a referência "voltar". Troco: vira "troco para voltar". Nome: vira o nome "voltar". Pagamento/quantidade: repete a pergunta. Ver OBS-04. Verificado por script. | não | não |
| CT-13 | Digitar "menu" (ou "inicio", "recomecar", "novo pedido") em qualquer etapa | Zera a conversa e mostra a saudação com a lista. Itens já escolhidos são perdidos. | não | sim |
| CT-14 | [Cancelar] no resumo | "Pedido cancelado. Quando quiser, é só mandar oi." Nada vai para a distribuidora. Próxima mensagem qualquer mostra a saudação. | não | sim |
| CT-15 | Digitar "cancelar" (com ou sem maiúscula) em cada etapa: produto, quantidade, mais, endereço, referência, pagamento, troco, nome | Em todas: mensagem de cancelado e conversa zerada. (Só aceita a palavra exata "cancelar".) | não | não |
| CT-16 | Digitar "cancela", "quero cancelar", "cancelar pedido" em etapas de texto livre | **Não cancela.** No endereço, "quero cancelar" é gravado como endereço; na referência/nome/troco, é gravado como valor. Ver OBS-05. Verificado por script. | não | não |
| CT-17 | Cancelar pelo painel (ver CT-90) | Só muda o status; o cliente **não** é avisado. Ver OBS-16. | não | não |

### 2.3 Texto em vez de botão

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-20 | No produto, digitar "gás" / "gas" / "agua" / "água" / "galão" / "20" / "13" / "45" / "p45" / "Água 10 L" | Escolhe o **primeiro** produto cujo nome contém o texto (sem acento, sem maiúscula): "gás" = Gás P13 (mesmo existindo P45); "agua" = Água 20 L; "20" = Água 20 L; "10" = Água 10 L; "45" = Gás P45. Ver OBS-06. Verificado por script. | não | não |
| CT-21 | No produto, digitar "botijão", "oi", "quero gás", "2 gás" | Não reconhece: reapresenta a lista (sem saudação). Ver OBS-06. | parcial ("oi" só na abertura) | não |
| CT-22 | No produto, digitar uma letra solta ("a" ou "l") | Escolhe um produto por coincidência ("a" = Gás P13; "l" = Água 20 L). Ver OBS-06. | não | não |
| CT-23 | Quantidade digitada: "3", "  4 ", "20", "3x", "2 galões" | Aceitos (lê o número no começo do texto): 3, 4, 20, 3, 2. | parcial ("3") | não |
| CT-24 | Quantidade inválida: "0", "21", "-1", "abc", "dois", "1,5" | "0", "21", "-1", "abc", "dois": mensagem "Me diga a quantidade em número, de 1 a 20." + botões 1/2/3 de novo, sem perder o produto. "1,5": aceita **1** (descarta ",5"). Ver OBS-07. Verificado por script. | não | não |
| CT-25 | Em "Quer mais algum produto?", digitar "sim" / "Sim" | Volta para a lista de produtos (sem saudação). | não | não |
| CT-26 | Mesma pergunta, digitar "nao" / "não" / "NÃO" | Segue para o endereço. (Acento é ignorado; funciona.) | não | não |
| CT-27 | Mesma pergunta, digitar "não, continuar", "continuar", "só isso", "adicionar outro" | Não reconhece: repete a pergunta com os botões. Ver OBS-08. | não | não |
| CT-28 | Pagamento digitado: "pix", "PIX", "dinheiro", "cartão", "cartao", "p", "d", "c" | Reconhece (começo do nome ou id). "p" = Pix, "d" = Dinheiro, "c" = Cartão. | não | não |
| CT-29 | Pagamento digitado: "credito", "débito", "cartão de crédito", "transferência" | Nenhum é reconhecido ("cartão de crédito" não é começo de "Cartão na entrega"): repete a pergunta com os 3 botões. Ver OBS-08. | não | não |
| CT-30 | Troco: digitar "300" | Resumo "Dinheiro · troco para 300". | sim | não |
| CT-31 | Troco: digitar "n", "não", "nao" | Sem troco ("Dinheiro · sem troco"). | não | não |
| CT-32 | Troco: digitar "sem troco", "nao precisa", "sim", "ok", "50" quando o total é maior | Tudo é gravado como texto e impresso como "troco para <texto>" (ex.: "troco para sem troco"). Sem validar se o valor cobre o total. Ver OBS-10. Verificado por script. | não | não |
| CT-33 | No resumo, digitar "sim", "ok", "confirmar" (qualquer caixa) | Confirma o pedido. | parcial ("ok") | não |
| CT-34 | No resumo, digitar "não", "nao", "isso", "pode ser" | Repete o resumo com os 3 botões (não cancela, não corrige). Ver OBS-11. | não | não |
| CT-35 | Nome: digitar "ok" ou "sim" no pedido de nome | Aceita como nome do cliente ("ok"). Ver OBS-12. | não | não |

### 2.4 Endereço, localização e referência

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-40 | Endereço "abc", "Centro", "Rua A 1" (menos de 8 caracteres) | "Preciso do endereço completo: rua, número e bairro. Ou mande a localização." Fica na mesma etapa. | sim ("abc") | não |
| CT-41 | Endereço "Rua das Flores" (sem número), "aaaaaaaa", "corrigir" (8+ caracteres) | **Aceitos.** A regra é só "8 ou mais caracteres". Ver OBS-02. Verificado por script. | não | não |
| CT-42 | Enviar localização pelo clipe, escolhendo "Localização atual" (sem nome) | Aceita; vai para a referência; resumo mostra "(localização enviada)"; a distribuidora recebe "(localização)" + link do Google Maps com latitude/longitude. | sim (simulada com nome "Casa") | **sim** (o formato real que a Meta manda precisa ser visto) |
| CT-43 | Localização escolhendo um lugar com nome/endereço (ponto de interesse) | Endereço = "nome · endereço" do local. Mapa também enviado. | não | **sim** |
| CT-44 | Enviar localização na etapa de referência, pagamento, troco, nome ou confirmação | Ignorada. Na referência ela **conta como "pular"** (texto vazio) e a localização é perdida. Nas outras, repete a pergunta. Ver OBS-01. | não | sim |
| CT-45 | Referência: digitar "casa azul" | Guarda e mostra "Referência: casa azul" no resumo e no aviso. | sim | não |
| CT-46 | Referência: tocar [Pular] ou digitar "pular" | Sem referência (linha não aparece). | sim | não |
| CT-47 | Referência: digitar "não", "nao", "sim", "sem referência" | Gravado como referência literal ("Referência: não"). Ver OBS-03. Verificado por script. | não | não |
| CT-48 | Endereço digitado e depois mandar localização (na etapa seguinte) | Ver CT-44: a localização é perdida; vale só o endereço digitado. | não | não |

### 2.5 Nome

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-50 | [Pode usar] com o nome do perfil do WhatsApp | Usa o nome do perfil. | sim | sim (nome real do perfil) |
| CT-51 | Digitar outro nome ("João") | Usa o digitado. | sim | não |
| CT-52 | Digitar 1 letra ("a") | Pede de novo (mínimo 2 caracteres). | não | não |
| CT-53 | Perfil sem nome (a Meta não manda `profile.name`) e [Pode usar] / ou chegar à etapa | Pergunta sem botão: "Escreva o nome de quem vai receber." Se mesmo assim chegar `nome:ok` sem nome, repete a pergunta (sem travar). Verificado por script. | não | difícil (precisa de contato sem nome de perfil) |
| CT-54 | Nome de perfil com emoji, asteriscos ou `<tags>` | Aceito. No painel os caracteres são escapados (sem risco de HTML; verificado por script). No WhatsApp, `*` e `_` podem formatar o texto. | não | sim |

### 2.6 Atendente e silêncio

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-60 | Na lista, escolher "Falar com atendente" | Cliente: "Já chamei uma pessoa...". Distribuidora: "Cliente pediu atendente" com `wa.me`. Bot passa para "humano". | sim | sim |
| CT-61 | Em modo humano, cliente escreve qualquer coisa ("alô?", "oi", "obrigado") | Bot **não responde nada** (e a sessão de 2 h é renovada). | sim ("alô?") | sim |
| CT-62 | Em modo humano, cliente escreve "menu" | Saudação e lista; volta ao robô. | sim | sim |
| CT-63 | Digitar "atendente", "humano" ou "pessoa" em qualquer etapa de um pedido em andamento | Mesmo efeito do CT-60 (o pedido em andamento fica guardado, mas "menu" o zera). | não | não |
| CT-64 | Digitar "atendente" como **primeira** mensagem (sem sessão) | **Mostra o menu**, não chama atendente (a regra "sem sessão" vem antes). Cliente precisa pedir de novo. Ver OBS-13. Verificado por script. | não | não |
| CT-65 | Em modo humano, escrever "atendente" de novo | Nova mensagem "Já chamei..." e **novo aviso** à distribuidora a cada vez. Ver OBS-13. | não | não |
| CT-66 | Em modo humano, escrever "cancelar" | Responde "Pedido cancelado" e **sai do modo humano** (o robô volta a falar). Ver OBS-13. | não | não |
| CT-67 | Cliente em modo humano some por mais de 2 h e volta a escrever | A sessão expirou: o robô volta e mostra o menu com saudação no meio da conversa com a pessoa. Ver OBS-13. | não | não (precisa esperar 2 h) |

### 2.7 Sessão, repetição, remetente e tipos de mensagem

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-70 | Meio do pedido, esperar mais de 2 h, tocar num botão antigo (ou escrever qualquer coisa) | Sessão expirada no Redis: o robô mostra a saudação + lista, como se fosse nova conversa. **Sem aviso** de que o pedido anterior foi perdido. Ver OBS-15. Como testar: ver seção 5, passo de expiração. Verificado por script (`sessão = nula`). | não (a memória local não expira) | **sim** (Redis real) |
| CT-71 | Depois de confirmar um pedido, o cliente escreve "obrigado" ou "cadê meu pedido?" | Mostra a saudação e a lista (como "novo pedido"). Não responde sobre o pedido. Ver OBS-17. Verificado por script. | não | não |
| CT-72 | Mesma mensagem entregue duas vezes pela Meta (mesmo `id`) | Segunda é ignorada (chave `m:<id>` por 24 h). | sim | não (não dá para forçar a Meta a reenviar) |
| CT-73 | Cliente digita duas vezes o mesmo texto (ids diferentes) | Processa as duas (são mensagens diferentes). Ex.: "2" duas vezes na quantidade: a 2ª já cai na etapa seguinte. | não | sim |
| CT-74 | Mensagem do número configurado em `DISTRIBUIDORA_WA` | Ignorada (nenhuma resposta). O id é registrado. | sim | **sim** (ver OBS-18 sobre o formato do número) |
| CT-75 | Mensagem de um segundo número também listado em `DISTRIBUIDORA_WA` (separados por vírgula, aceita espaços, traços e parênteses) | Ignorada igualmente; o aviso de novo pedido vai para **os dois** números. Verificado por script. | não | **sim** |
| CT-76 | Falha ao avisar um dos números da distribuidora (ex.: número fora da lista de destinatários) | Erro registrado no log da Vercel; o outro número recebe; o cliente não percebe nada. | não | sim |
| CT-77 | Atualização de status de entrega da Meta (`statuses`: enviada, entregue, lida) | Ignorada ("sem mensagem"); responde 200. | não (o código existe, o script não envia) | sim (acontece sozinho) |
| CT-78 | Cliente manda **áudio**, **imagem**, **vídeo**, **documento**, **figurinha**, **contato**, **reação (emoji)** em cada etapa | Todos viram "texto vazio" e **não há resposta de "tipo não suportado"**. Efeito por etapa: ver a tabela 2.8 e OBS-01. Verificado por script. | não | sim (áudio, imagem, figurinha, reação) |
| CT-79 | Mensagem do cliente com mais de uma mensagem no mesmo envio da Meta (lote) | Só a **primeira** é processada. Verificado por script. Ver OBS-19. | não | não (depende da Meta) |

### 2.8 Efeito de mensagem sem texto (áudio, imagem, figurinha, reação) por etapa

Resultado do código atual (verificado por script), para o cliente enviar nesse ponto:

| Etapa em que o cliente está | O que acontece |
|---|---|
| Produto | Repete a lista (sem saudação). |
| Quantidade | "Me diga a quantidade em número, de 1 a 20." + botões. |
| Mais algum produto | Repete a pergunta. |
| Endereço | "Preciso do endereço completo". (Áudio com o endereço é perdido.) |
| **Referência** | **Pula a referência** e já pergunta o pagamento. |
| **Pagamento** | **Escolhe Pix sozinho** (texto vazio "começa com" qualquer nome) e passa ao nome. |
| **Troco** | **Grava "sem troco"** e passa ao nome. |
| Nome | Repete a pergunta do nome. |
| Confirmar | Repete o resumo. |
| Humano | Silêncio. |
| Fim / sem sessão | Saudação e lista. |

Isso inclui a **reação com emoji** a uma mensagem do bot (a Meta envia como mensagem do tipo `reaction`): um 👍 na pergunta de pagamento escolhe Pix. Ver OBS-01.

### 2.9 Confirmação dupla

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-80 | No resumo, tocar [Confirmar], esperar a resposta, tocar [Confirmar] de novo (botão antigo) | 1 pedido. O 2º toque cai na sessão "fim" e mostra a saudação/lista. Verificado por script. | não | sim |
| CT-81 | Tocar [Confirmar] duas vezes muito rápido (as duas chegam quase juntas) | Rodando as duas ao mesmo tempo, o script **criou 2 pedidos** (dois "recebido" ao cliente e dois avisos por número). Não há trava: o pedido é criado antes de a sessão ser gravada. Na Vercel real a corrida depende do tempo; é preciso tentar no celular. Ver OBS-20. | não | **sim** (tentar tocar 2 vezes seguidas) |
| CT-82 | Falha no envio da confirmação ao cliente (token vencido, rede) logo após criar o pedido | O pedido já existe no Redis e no painel, mas o cliente não recebe a confirmação, a distribuidora **não** é avisada pelo WhatsApp e a sessão **não** é fechada (o cliente pode confirmar de novo e duplicar). Pelo código (`processar`): `novoPedido` > `enviar` ao cliente > aviso. Ver OBS-20. | não | sim (invalidando o token de propósito, só em ambiente de teste) |

### 2.10 Painel e webhook

| Nº | Entrada | Resultado esperado | Auto | Celular |
|---|---|---|---|---|
| CT-90 | Abrir `/painel` sem senha | 401, pede senha. | sim | não |
| CT-91 | Abrir `/painel` com a senha certa (usuário pode ser qualquer um) | Lista os pedidos de hoje (fuso Fortaleza), mais novos primeiro, atualiza sozinho a cada 20 s. | sim | sim (ver no celular) |
| CT-92 | Senha errada | 401. | não | não |
| CT-93 | Senha que contém ":" (ex.: `ab:cd`) | **Nunca entra** (o código corta a senha no primeiro ":"). Evite ":" na senha de `PAINEL_SENHA`. Ver OBS-21. Verificado por script. | não | não |
| CT-94 | `PAINEL_SENHA` não configurada na Vercel | Painel sempre 401 (fecha por padrão). | não | não |
| CT-95 | Painel: [Saiu para entrega] num pedido Novo | Status vira "Saiu para entrega" (borda azul); aparece [Entregue]. | sim (por POST) | sim |
| CT-96 | Painel: [Entregue] num pedido que saiu | Vira "Entregue" (esmaecido), sem botões. | não | sim |
| CT-97 | Painel: [Cancelar] num pedido Novo ou Saiu | Vira "Cancelado". O **cliente não é avisado** (nenhum dos status avisa o cliente). Ver OBS-16. | não | não |
| CT-98 | Painel: dia anterior, abrindo `/painel?dia=2026-11-30` | Lista os pedidos daquele dia (ou "Nenhum pedido ainda hoje."). `?dia=abc` (inválido) mostra o dia de hoje. **Não há botão/link para trocar de dia na tela**, só pela barra de endereço. Ver OBS-22. Verificado por script. | não | não |
| CT-99 | Mudar status estando em outro dia (`?dia=...`) | Depois do POST volta para o mesmo dia (`/painel?dia=...`). | não | não |
| CT-100 | Pedido feito às 23:50 (Fortaleza) | Aparece no painel do dia certo (o dia é calculado em UTC-3). Teste perto da meia-noite, ou por relógio. | não | sim |
| CT-101 | Nome/endereço do cliente com `<`, `>`, aspas | Aparecem como texto no painel (escapados). | não | não |
| CT-102 | Webhook: `GET` de verificação com token certo / errado / `VERIFY_TOKEN` não configurada | 200 com o desafio / 403 / 403. | sim (2 primeiros) | sim (botão "Verificar" da Meta) |
| CT-103 | Webhook: `POST` com `APP_SECRET` configurado e assinatura correta / errada / ausente | 200 / 401 / 401. Verificado por script. | não | sim (assinatura real da Meta) |
| CT-104 | Webhook: `POST` sem `APP_SECRET` configurado | **Aceita qualquer envio**, assinado ou não. Ver OBS-23. | sim (o script não define `APP_SECRET`) | não |
| CT-105 | Corpo inválido (não é JSON) | 400. | não | não |

## 3. Observações do código atual (comportamento duvidoso)

Ordem de gravidade aproximada. Nenhuma foi corrigida; são sugestões para o `dev-bots`.

| Nº | Observação | Sugestão |
|---|---|---|
| OBS-01 | **Mensagem sem texto vira ação silenciosa.** Áudio, imagem, figurinha e reação (emoji) chegam com texto vazio. Na referência pulam a etapa; no pagamento **escolhem Pix** (`startsWith("")` é verdadeiro); no troco gravam "sem troco". Em nenhuma etapa o cliente recebe "só entendo texto e botões". Um 👍 na pergunta de pagamento muda o pedido. | Em `passo`, se não há texto, escolha nem localização, responder "Não consegui entender esse tipo de mensagem. Pode escrever ou tocar nos botões?" e repetir a pergunta atual. Ignorar `reaction`. Exigir `t` não vazio na busca por pagamento. |
| OBS-02 | **Endereço aceita qualquer coisa com 8+ caracteres** ("aaaaaaaa", "corrigir", "Rua das Flores" sem número). | Exigir ao menos um dígito ou "s/n" e duas palavras; ou perguntar "tem número?" quando faltar. |
| OBS-03 | **Referência**: "não", "nao", "sim", "sem referência" são gravados como referência. | Tratar "não/nao/nenhuma/sem/pular/-" como pular. |
| OBS-04 | **Não há "voltar"**. "Corrigir" só existe no resumo e **apaga o pedido inteiro**. "voltar" digitado vira nome, referência ou troco. | Comando "voltar" que retorna uma etapa; "Corrigir" com opções (itens / endereço / pagamento / nome). |
| OBS-05 | **Cancelar só com a palavra exata** "cancelar". "cancela", "quero cancelar" são gravados como endereço/nome/referência. | Aceitar `cancel*` e frases curtas com "cancelar"; ou aceitar na etapa de texto livre só se o texto for curto. |
| OBS-06 | **Produto por nome é por "contém"**: "gás" escolhe P13 mesmo havendo P45; "a" escolhe Gás P13; "botijão", "quero gás", "2 gás" não reconhecem. | Se mais de um produto combina, mostrar só esses para escolher; criar apelidos (botijão, P13, galão); exigir 3+ letras. |
| OBS-07 | **Quantidade**: "1,5" vira 1; "2 galões" vira 2 (bom); "dois", "duas" não reconhecem. | Rejeitar decimal; aceitar números por extenso de 1 a 10 (opcional). |
| OBS-08 | **"Mais algum produto?"** não reconhece "não, continuar", "continuar", "só isso", "adicionar outro". | Aceitar palavras-chave (continuar, só isso, nada, mais, outro). |
| OBS-09 | **Mesmo produto duas vezes substitui a quantidade** e muda a ordem, sem avisar. O cliente que quis "mais 1" fica com 1. | Avisar "Atualizei Gás P13 para 1 (antes 2)" ou somar com pergunta. |
| OBS-10 | **Troco** aceita qualquer texto e imprime "troco para <texto>" ("troco para sem troco"). Não confere se o valor cobre o total. | Aceitar só número; se menor que o total, pedir de novo; tratar "sem troco/nao precisa" como sem troco. |
| OBS-11 | **No resumo**, "não", "isso", "pode ser" repetem o resumo sem sair do loop. | "não" = Corrigir; "isso", "pode ser", "pode" = confirmar. |
| OBS-12 | **Nome** aceita "ok", "sim" (quem digita "ok" ao ver o botão [Pode usar] vira cliente "ok"). | Rejeitar "ok/sim/não" como nome e repetir a pergunta. |
| OBS-13 | **Atendente**: (a) como 1ª mensagem (sem sessão) mostra o menu em vez de chamar; (b) "atendente" repetido avisa a distribuidora de novo todas as vezes; (c) "cancelar" tira o cliente do modo humano; (d) o modo humano expira em 2 h sem mensagem do cliente, e o robô volta a falar no meio da conversa com a pessoa. | Tratar "atendente" antes da regra de sem-sessão; avisar a distribuidora uma vez por conversa; o modo humano só sai com "menu"; ou prazo maior. |
| OBS-14 | **Pix sem chave** (`PIX_CHAVE` vazia): o cliente escolhe Pix e não recebe a chave; ninguém avisa. | Se não há chave, mostrar "Pix na entrega" ou não oferecer Pix. Conferir a variável antes do teste. |
| OBS-15 | **Sessão expirada**: o cliente que volta depois de 2 h vê a saudação sem saber que perdeu o pedido. | Mensagem "Faz um tempo que não falamos, vamos começar um novo pedido" quando o botão tocado não pertence à etapa. |
| OBS-16 | **Painel não avisa o cliente** ao mudar o status (saiu para entrega, entregue, cancelado). O cliente que pede cancelamento só vê status no painel. | Roadmap: mensagem ao cliente no "Saiu para entrega". Fora do prazo de 24 h da Meta exige modelo aprovado [A CONFIRMAR custo]. |
| OBS-17 | **Pós-pedido**: qualquer mensagem ("obrigado", "cadê meu pedido?") reabre o menu. | Reconhecer "obrigado" e perguntas de status; no mínimo responder "Seu pedido #N está <status>". |
| OBS-18 | **Aviso à distribuidora por texto livre só funciona se a conversa estiver aberta**: a Meta só permite mensagem livre dentro de 24 h da última mensagem recebida do número [A CONFIRMAR em developers.facebook.com]. Se a distribuidora não escrever para o bot no dia, o aviso de pedido falha e fica só no log; o cliente é avisado normalmente. Também, `DISTRIBUIDORA_WA` precisa estar no mesmo formato do número que a Meta envia em `from` (só dígitos com 55; números do Brasil podem vir com ou sem o 9 [A CONFIRMAR]); se diferir, o bot responde à distribuidora como se fosse cliente. | Instruir a distribuidora a mandar "oi" ao bot todo dia (ou usar o painel); modelo de mensagem aprovado (ponto 3 de `docs/arquitetura.md`). No teste, anotar o `from` que aparece nos logs e usar exatamente esse valor. |
| OBS-19 | **Só a primeira mensagem** do envio da Meta é processada (`messages[0]`). | Percorrer todas as mensagens do lote. [A CONFIRMAR] se a Meta agrupa mensagens. |
| OBS-20 | **Pedido duplicado**: sem trava. (a) Dois toques simultâneos em [Confirmar] criaram 2 pedidos no script. (b) Se o envio da confirmação ao cliente falha, o pedido já foi gravado mas a sessão não é fechada. Em ambos o `primeiraVez` não ajuda (ids diferentes ou id já consumido). Também: se qualquer erro acontece depois de `primeiraVez`, a Meta não reenvia (o código responde 200) e a mensagem é perdida. | Trava por cliente no Redis (`SET NX`) durante o processamento; gravar a sessão "fim" antes de enviar; guardar o `id` do pedido na sessão. |
| OBS-21 | **Senha do painel com ":"** nunca funciona. Sem limite de tentativas, comparação comum. | Usar `indexOf(":")`; senha longa e sem ":" por enquanto. |
| OBS-22 | **Painel não tem navegação de dia** (o CSS de `nav` existe, o HTML não). Também mostra "pix/dinheiro/cartao" cru, e permite pelo POST qualquer salto de status (novo > entregue). Sem busca por número de pedido. | Links "dia anterior / próximo"; rótulos amigáveis. |
| OBS-23 | **`APP_SECRET` opcional**: sem ela, qualquer um que descubra a URL envia mensagens falsas e cria pedidos. | Tornar obrigatória em produção; checar no critério de pronto. |
| OBS-24 | **Dados pessoais**: pedido (telefone, nome, endereço) fica 90 dias no Redis; sessão 2 h; ids de mensagem 24 h. | Confirmar com a frente de segurança se 90 dias atende a regra de coletar o mínimo; a distribuidora precisa saber (LGPD). |
| OBS-25 | **Contador de pedidos é global** (`pedido:seq`, nunca zera por dia). O primeiro pedido real da distribuidora não será "#1" se houver pedidos de teste antes. | Zerar/limpar o Redis antes da virada para produção (com OK do Thiago). |

## 4. O que é só no celular e o que o teste automático já cobre

**O automático (`teste-conversa.mjs`) já cobre**: verificação do webhook, pedido completo com 2 itens/dinheiro/troco, endereço curto, referência texto e pular, localização com Pix e nome digitado, mensagem repetida, atendente e silêncio, mensagem da distribuidora, painel com senha, mudar status, 401 sem senha.

**Só dá para validar no número de teste da Meta (celular)**:
- Verificação do webhook pelo painel da Meta e o `from` real das mensagens (formato do número, com ou sem 9).
- Botões e listas de verdade (rótulos cortados em 20/24 caracteres, rolagem da lista, 3 botões).
- Formato real da localização (atual vs. com nome), áudio, imagem, figurinha, reação.
- Envio de verdade (token, janela de 24 h), assinatura `X-Hub-Signature-256`.
- Redis real (Upstash): expiração de 2 h, ids repetidos, persistência.
- Toque duplo rápido no [Confirmar]. Painel no celular da distribuidora.
- Notificações no WhatsApp da distribuidora e o aspecto de `wa.me` e do mapa.

**Dá para rodar sem celular, mas repetir uma vez no celular**: todos os casos de texto digitado (seção 2.3), pois o teclado e o autocorretor mudam o texto real.

## 5. Roteiro manual no número de teste da Meta

### 5.1 Pré-requisitos (o Thiago precisa ter feito)
1. App na Meta com o produto WhatsApp, número de teste e **assinatura do campo `messages`** do webhook.
2. Webhook configurado: URL `https://bot-distribuidora-teste.vercel.app/api/webhook` e o token de verificação igual à variável `VERIFY_TOKEN` da Vercel. Botão "Verificar e salvar" da Meta com sucesso (CT-102).
3. Variáveis na Vercel (nenhum valor neste documento, regra 1): `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `VERIFY_TOKEN`, `APP_SECRET` (recomendado, OBS-23), `DISTRIBUIDORA_WA`, `PAINEL_SENHA` (sem ":"), `PIX_CHAVE` (para o CT-05; sem ela, CT-06), e as do Upstash (`KV_REST_API_URL` e `KV_REST_API_TOKEN`, ou as `UPSTASH_REDIS_REST_*`). Sem as do Upstash o bot **perde a conversa a cada requisição** na Vercel (memória não é compartilhada).
4. Token: o do número de teste costuma ser temporário [A CONFIRMAR em developers.facebook.com]; ter um token válido no dia do teste.
5. **Celulares cadastrados como destinatários** do número de teste (a lista de destinatários permitidos do painel da Meta; limite de números [A CONFIRMAR]).
6. **Pelo menos 2 celulares**: o "cliente" e o "distribuidora". O celular "cliente" **não** pode estar em `DISTRIBUIDORA_WA` (o bot o ignora, CT-74), e o "distribuidora" precisa **mandar uma mensagem ao número de teste antes** (para abrir a janela de 24 h e receber os avisos, OBS-18). Opcional: um 3º celular para o CT-75.
7. Anotar: o horário do início do teste (para a expiração) e o link do painel aberto no celular da distribuidora.

### 5.2 Passos
1. **Ligação**: do celular "distribuidora", enviar "oi" ao número de teste. Esperado: nenhuma resposta (CT-74). Do celular "cliente", enviar "oi": chega a saudação com o botão "Ver produtos" (CT-01).
2. **Caminho feliz** (CT-01/CT-02): pedido com 2 produtos, endereço digitado, referência, dinheiro com troco 300, nome do perfil. Conferir: o resumo, o "#N recebido", o aviso no celular da distribuidora, o pedido no painel (CT-91).
3. **Pix** (CT-05/CT-06): um pedido com Pix; conferir se aparece a chave (só se `PIX_CHAVE` existir).
4. **Localização** (CT-42/CT-43): 2 pedidos, um com "Localização atual" e outro com um lugar com nome; conferir o texto do resumo, o link do mapa abrindo no celular da distribuidora. Anotar como a Meta mandou.
5. **Texto no lugar do botão** (seção 2.3): digitar produto ("água"), quantidade ("2"), "sim"/"nao", pagamento ("pix"), nome.
6. **Quantidades inválidas** (CT-24): "0", "21", "dois".
7. **Voltar e cancelar** (CT-10 a CT-16): [Corrigir]; "menu" no meio; [Cancelar]; "cancelar" digitado; "quero cancelar" no endereço (esperar o comportamento da OBS-05).
8. **Atendente** (CT-60 a CT-66): pedir atendente, escrever 2 vezes, confirmar que o bot fica quieto; a distribuidora responde pelo WhatsApp dela (se a janela permitir); "menu" volta.
9. **Tipos não suportados** (CT-78, 2.8): enviar áudio, foto, figurinha e uma reação com emoji nas etapas de referência, pagamento e troco; **anotar o que mudou** (esperado hoje: referência pulada, Pix escolhido, sem troco).
10. **Mensagem repetida / toque duplo** (CT-73/CT-80/CT-81): tocar [Confirmar] duas vezes rápido; conferir se criou 1 ou 2 pedidos no painel. (Se criar 2, está confirmada a OBS-20.)
11. **Painel** (CT-90 a CT-99): abrir sem senha (pede senha), entrar, [Saiu para entrega], [Entregue], [Cancelar]; abrir `?dia=` de ontem; conferir se o cliente não recebe aviso (OBS-16). Testar também com uma senha errada.
12. **Expiração de 2 h** (CT-70): deixar um pedido parado no resumo e voltar após mais de 2 h e tocar [Confirmar]; esperado: saudação nova. Atalho (com o Thiago): no console do Upstash, apagar a chave `s:<número do cliente>` (o TTL dela deve estar perto de 7200 s logo após uma mensagem) e tocar no botão antigo.
13. **Segurança** (CT-103): com `APP_SECRET` definida, as mensagens reais continuam entrando (assinatura certa); conferir nos logs da Vercel que não há "bad signature" para a Meta.
14. **Dia seguinte (janela de 24 h)**: no dia seguinte, sem a distribuidora ter escrito ao bot, fazer um pedido; conferir se o aviso chega. Se não chegar, está confirmada a OBS-18.
15. **Logs**: abrir os logs da Vercel e conferir que não há erro inesperado ("erro ao processar", "aviso distribuidora falhou") e que não aparecem tokens nem dados além do necessário.

Registrar cada resultado na tabela do diário de teste: data, caso (CT-nn), passou/falhou, observação, quem testou.

## 6. Critério de pronto para liberar à distribuidora real

Todos os itens precisam estar marcados **e** o Thiago precisa dar o OK (regra 2).

- [ ] Teste automático rodado e sem erro no dia da liberação (resultado registrado aqui).
- [ ] Roteiro manual da seção 5 feito no celular, com todos os CT marcados "Celular = sim" aprovados.
- [ ] OBS-01 resolvida (áudio/figurinha/reação não podem escolher Pix nem pular etapas).
- [ ] OBS-20 resolvida ou aceita por escrito (risco de pedido duplicado), e testada com toque duplo.
- [ ] OBS-23: `APP_SECRET` configurada na Vercel, com a assinatura validada no celular.
- [ ] OBS-18: aviso de novo pedido testado no dia seguinte (janela de 24 h) **ou** modelo de mensagem aprovado pela Meta; a distribuidora sabe como é avisada.
- [ ] `DISTRIBUIDORA_WA` com o formato exato do `from` observado (com os números reais da distribuidora) e o bot ignorando a equipe (CT-74/CT-75).
- [ ] Catálogo com os produtos e **preços reais** confirmados pela distribuidora; taxa de entrega e previsão ajustadas; `PIX_CHAVE` correta ou Pix removido (OBS-14).
- [ ] Painel: senha forte sem ":" (OBS-21), entregue só para quem precisa, aberto e usado por quem recebe os pedidos; a distribuidora sabe mudar status e que o cliente **não** é avisado (OBS-16).
- [ ] Redis do Upstash ligado e conferido (expiração e contador). Redis de teste esvaziado e contador de pedidos zerado antes da virada, com OK do Thiago (OBS-25).
- [ ] Número próprio, empresa verificada e token permanente definidos [A CONFIRMAR no painel da Meta]; plano da Vercel adequado a uso comercial (ver `docs/arquitetura.md`, ponto 6). Qualquer custo aprovado pelo Thiago (regra 4).
- [ ] LGPD: prazo de guarda dos dados (OBS-24) e aviso ao cliente, validados com a frente de segurança; só nome, telefone, endereço e pedido.
- [ ] Nenhum segredo em arquivo, commit ou diário; token de teste revogado/rotacionado se foi exposto (regra 1).
- [ ] Plano de atendimento humano definido (quem responde ao cliente, em qual número, e o horário; OBS-13) e a distribuidora treinada em 15 minutos.
- [ ] Período de teste assistido com a distribuidora (ex.: 1 dia com acompanhamento) e plano de volta (desligar o webhook e atender como hoje).
