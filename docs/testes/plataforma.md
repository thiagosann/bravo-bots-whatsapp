# Roteiro manual do Thiago: primeiro teste no celular e no admin

Responsável pelo roteiro: `qa-bots`. Para quem executa: Thiago (ou o sócio). Tempo: cerca de 40 minutos.
Referências: `docs/passo-a-passo-thiago.md` (como configurar), `docs/clientes.md` (cliente novo), `docs/testes/distribuidora.md` seção 9 (resultado dos testes automáticos e BUGs conhecidos).

Regras (CLAUDE.md): só o número de teste da Meta e os celulares cadastrados; nenhum cliente real; credencial nunca no chat (se colar um token por engano, avise e revogue).

## Antes de começar (precisa estar feito)

1. Fase 1 do `passo-a-passo-thiago.md` concluída: Upstash ligado, app na Meta, variáveis coladas na Vercel (`WHATSAPP_TOKEN`, `VERIFY_TOKEN`, `APP_SECRET`, número, equipe, `PAINEL_SENHA` com 20+ caracteres, `ADMIN_SENHA` com 20+ caracteres) e **publicado de novo** depois de colar.
2. Webhook verificado na Meta com o campo `messages` assinado.
3. Dois celulares cadastrados como destinatários do número de teste: **A = cliente** (não pode estar na variável da equipe) e **B = equipe** (o que recebe os pedidos; mande um "oi" dele para o número de teste antes, para abrir a janela de 24 h).
4. Um navegador normal e uma aba anônima. Anote a hora de início.

Endereço-base: `https://bot-distribuidora-teste.vercel.app` (abaixo, só o final: `/admin` etc.).

## Parte 1: no computador ou celular, sem WhatsApp

| Passo | O que fazer | Resultado esperado | Se não for assim |
|---|---|---|---|
| 1 | Abrir `/api/saude` | Texto `{"ok":true,"versao":"0.6.0","commit":"..."}` (commit com 7 letras/números). Nenhum nome de cliente | Deploy não subiu: avisar a equipe com a mensagem da tela |
| 2 | Aba anônima: abrir `/admin` | Janela pedindo usuário e senha. Cancelar = "Senha necessária" (401) | Se abrir sem pedir senha: **pare e avise** |
| 3 | Entrar com qualquer usuário e uma senha errada, 2 vezes | Pede de novo, sem dizer o que errou | |
| 4 | Entrar com qualquer usuário e a senha de `ADMIN_SENHA` | Visão geral abre. Em "Configuração geral" **só aparece o que falta**; com tudo certo a seção some | Se aparecer "Senha do admin fraca" (503): trocar `ADMIN_SENHA` por 20+ caracteres e publicar |
| 5 | `/admin/bots` | Um cartão "Bot de Gás e Água", status teste, versão 1.0.0, 9 etapas, cliente `distribuidora-teste` | Cartão com "erro de carga" = MD quebrado: avisar a equipe |
| 6 | `/admin/clientes/distribuidora-teste` (checklist), **antes** do "oi" | ✅ em config, bot, número, equipe, senha do painel (20+), modelo, horário, ativo e nas variáveis gerais. ❌ **esperados agora**: "Webhook já recebeu mensagem deste número" (diz "nenhuma mensagem recebida ainda") e "Aviso de privacidade" (a equipe preenche `privacidade` no config antes de cliente real). ⚪ Pix e token próprio são opcionais | Qualquer outro ❌ traz a instrução com o NOME da variável: criar na Vercel e publicar de novo |
| 7 | Copiar o "Link do webhook" do checklist e comparar com o que está na Meta (Configuration › Callback URL) | Iguais | Corrigir na Meta |

## Parte 2: no celular A (cliente) e no celular B (equipe)

| Passo | O que fazer | Resultado esperado |
|---|---|---|
| 8 | **A** manda "oi" ao número de teste | Saudação com o nome do negócio e botão "Ver produtos"; logo depois, o aviso de privacidade numa **mensagem separada** (desde a v0.7.0). Nada chega ao **B** |
| 9 | Recarregar o checklist (passo 6) | "Webhook já recebeu mensagem" vira ✅ com a hora de agora |
| 10 | **A** faz um pedido: 2 produtos (usar "Adicionar outro"), endereço "Rua das Flores, 123, Centro", referência "casa azul", **Dinheiro**, troco "300", nome (Pode usar) | Resumo com os 2 produtos, endereço, pagamento, troco e total; botões Confirmar / Corrigir / Cancelar |
| 11 | **A** toca Confirmar | "Pedido #N recebido! Previsão de entrega ..." **B** recebe o aviso do pedido (texto ou modelo) e o pedido aparece em `/painel/distribuidora-teste` (senha = `PAINEL_SENHA`) |
| 12 | `/admin/clientes` | Cartão do cliente com "pedidos hoje: 1 · R$ ..." e "última mensagem" com a hora. **Não aparece** nome, telefone nem endereço de ninguém (só números) |
| 13 | **A** faz outro pedido até o resumo e toca **Corrigir** > Endereço > escreve "voltar" > continua | Volta à lista de correção ou ao endereço; **não** chega ao resumo sem endereço (teste do BUG-01 corrigido) |
| 14 | **A**: no passo do produto escreve "botijão"; na quantidade "3x"; no troco, com Dinheiro, um valor **menor que o total** (ex.: "100" para um total de R$ 220) | "botijão" vai para a quantidade; "3x" aceita 3; o troco menor que o total é recusado ("O total é R$ ..., escreva um valor maior que o total") |
| 15 | **A** escreve "atendente" no meio do pedido | Resposta "Avisei a nossa equipe"; **B** recebe "Cliente pediu atendente" com um link. O robô fica em silêncio se **A** escrever "oi" |
| 16 | **B** abre o link (`/painel/distribuidora-teste/conversas`, senha do painel), toca **Assumir**, responde "Já vamos atender", depois **Devolver ao robô** | **A** recebe a resposta e depois o menu. Em `/admin/clientes` o "precisa de atendente" aparece como 1 e volta a 0 |
| 17 | **B** manda "oi" ao número de teste | O robô **não** responde (mensagem da equipe é ignorada) |
| 18 | **A** manda um áudio no meio de um pedido | "Não entendi essa mensagem" e a pergunta é repetida; nada mais muda |
| 19 | **A** escreve "Apagar meus dados!" (com o ponto) e toca "Sim, apagar" com um pedido ainda "Novo" | Pergunta de confirmação; depois a mensagem de que o pedido em andamento ainda precisa dos dados e será apagado ao ser entregue ou cancelado. No painel o pedido aparece marcado "cliente pediu para apagar os dados" |
| 20 | No painel: **Saiu para entrega**, depois **Entregue** nesse pedido | **A** recebe o aviso de saída e o de entrega; ao marcar Entregue, os dados do pedido ficam anonimizados no painel |

## Parte 3: admin, geração de cliente e segurança

| Passo | O que fazer | Resultado esperado |
|---|---|---|
| 21 | `/admin/novo-cliente`: nome "Cliente Teste QA", bot "Bot de Gás e Água", Pix e Dinheiro, taxa "5", área "Centro" > **Gerar config** | Aparecem o arquivo `clientes/cliente-teste-qa/config.js`, as 2 linhas do `clientes/index.js`, 3 variáveis obrigatórias (`WA_PHONE_ID__CLIENTE_TESTE_QA`, `EQUIPE_WA__...`, `PAINEL_SENHA__...`), as opcionais e o comando `npm run novo-cliente -- cliente-teste-qa --bot gas-agua "Cliente Teste QA"`. Nome da variável **sem valor nenhum** |
| 22 | **Baixar config.js** | Baixa um arquivo `config.js` com `ativo: false` e `status: "teste"`. Entregar à equipe (não precisa fazer mais nada) |
| 23 | Abrir `/admin/clientes/cliente-teste-qa` | "Página não encontrada" (o admin **não grava nada**: o cliente só existe depois do commit da equipe) |
| 24 | Aba anônima: `/painel/distribuidora-teste` com a **senha do admin** | Recusa (401). A senha do admin não abre o painel do cliente |
| 25 | Aba anônima: abrir `/ramos/gas-agua/instrucoes.md`, `/lib/fluxo.js` e `/clientes/index.js` | Os três: 404 (código e treinamento do bot não são públicos) |
| 26 | Vercel › projeto › Logs, olhar os últimos minutos | Linhas de log só com nomes de evento e do cliente; **nenhum** token, telefone, nome, endereço nem texto de mensagem; nenhum `erro_ao_processar` inesperado |

## Parte 4: quando houver um 2º número ou um bot novo (opcional, com a equipe)

| Passo | O que fazer | Resultado esperado |
|---|---|---|
| 27 | Equipe cria o bot (`npm run novo-bot`) e o cliente (`npm run novo-cliente -- <slug> --bot <id>`), commit, `npm test` verde e publica; você cola as 3 variáveis do cliente e publica de novo | `/admin/bots` mostra o bot novo sem erro; `/admin/clientes/<slug>` mostra só ❌ de webhook e privacidade |
| 28 | Cliente com `ativo: true`; do celular cadastrado, "oi" no número novo | Conversa do bot novo, com o nome do cliente novo; o aviso vai só para a equipe desse cliente; nada aparece no painel do `distribuidora-teste` |
| 29 | Conferir os textos de LGPD e do painel do bot novo | Se o bot **não tem entrega** (salão, orçamento: `atendimento: solicitacao` no MD), o aviso de privacidade fala em "dados do seu atendimento" e o painel não mostra "Saiu para entrega" (BUG-23/24 resolvidos na v0.7.0) |

## Como registrar

| Data | Passo | Passou / Falhou | O que apareceu | Quem testou |
|---|---|---|---|---|
| | | | | |

Se alguma coisa falhar: anote o número do passo, tire print da tela (sem mostrar senha) e avise na sessão de bots. Não cole token, senha ou chave no chat.

## O que este roteiro não cobre

- Casos de conversa em detalhe (horário, agendado, modelo de aviso fora da janela de 24 h, expiração de 2 h, toque triplo no Confirmar): `docs/testes/distribuidora.md` seção 7.
- O que o teste automático já cobre e o que depende do celular: `docs/testes/distribuidora.md` seções 6 e 9.7.
- IA: está desligada; nada a testar.
