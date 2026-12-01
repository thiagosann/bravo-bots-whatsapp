# Segurança, privacidade e políticas (seguranca-bots)

Revisão de 2026-12-01 sobre o código de `bots/distribuidora/` (webhook, painel, store, wa, fluxo, vercel.json). Nenhum código foi alterado: as correções abaixo são propostas.
Regra: sem fonte oficial, o item fica [A CONFIRMAR]. Nada aqui é parecer jurídico.

## 1. Resumo por prioridade

| Prio | Achado | Onde | Correção proposta |
|---|---|---|---|
| P0 | Política da Meta proíbe "hazardous goods and materials"; gás GLP pode cair nisso. Risco de banimento do número/conta [A CONFIRMAR] | política da Meta | Perguntar ao suporte da Meta/BSP e ao Thiago antes de qualquer cliente real. Ver seção 5 |
| P0 | Sem `APP_SECRET`, o webhook aceita qualquer POST (assinatura não é verificada). Qualquer um cria pedido falso e dispara mensagens do número da empresa | `api/webhook.js` `assinaturaOk` | Falhar fechado: sem `APP_SECRET`, responder 401 (exceto em teste local com flag explícita) |
| P0 | Aviso de privacidade inexistente no início da conversa; sem rotina de apagamento | `lib/fluxo.js` | Texto da seção 4.3 e procedimento da 4.5 |
| P1 | Painel: senha única, comparação não constante (`pass === senha`), sem limite de tentativas, usuário ignorado | `api/painel.js` `autorizado` | `timingSafeEqual` por hash; limite de tentativas por IP no Redis; senha longa (mín. 20 caracteres) |
| P1 | Painel expõe telefone completo, endereço e mapa de todos os pedidos do dia (e de qualquer dia via `?dia=`) | `api/painel.js` | Aceitável só para a equipe da distribuidora; limitar a 7 dias; mascarar telefone na lista (botão "WhatsApp" já leva ao número) |
| P1 | POST do painel sem CSRF. Basic auth mitiga só em parte: o navegador reenvia a credencial automaticamente a qualquer origem, então um site malicioso pode forjar o POST que muda status de pedido. Impacto baixo (só muda status, não lê dados), mas existe | `api/painel.js` POST | Checar `Origin`/`Sec-Fetch-Site` igual ao host, ou token CSRF no formulário. Validar `n` como inteiro |
| P1 | Pedido (telefone, nome, endereço) fica 90 dias sem necessidade comprovada; sessão grava dados por 2 h | `lib/store.js` | Reduzir para 30 dias ou prazo definido com a distribuidora; ver 4.4 |
| P1 | Token temporário da Meta (24 h) no teste; produção exige token permanente de Usuário do Sistema | variável `WHATSAPP_TOKEN` | Ver seção 2 |
| P2 | `console.error("erro ao processar", err)` e `err.message` da Meta: o objeto de erro pode carregar trecho de resposta e, em `aviso distribuidora falhou`, o telefone de destino (dado pessoal) vai para o log da Vercel | `api/webhook.js` | Registrar só código/tipo de erro e id da mensagem; nunca telefone, nome, endereço, texto. Definir retenção dos logs da Vercel [A CONFIRMAR no plano] |
| P2 | Webhook sempre devolve 200, mesmo em falha ao processar. Evita loop da Meta, mas uma falha (ex.: Redis fora) perde o pedido sem retentativa e sem alerta | `api/webhook.js` POST | Manter 200, mas gravar falha numa fila/contador e alertar o Thiago; o cliente deve receber "tive um problema, tente de novo" |
| P2 | Deduplicação: `SET m:<id> NX EX 86400` é correta e atômica. Falha: se o processamento cair depois de marcar a mensagem, a repetição da Meta é descartada e o pedido se perde | `lib/store.js` `primeiraVez` | Aceitável no teste; em produção, marcar como concluída só ao fim ou permitir reprocesso |
| P2 | `VERIFY_TOKEN` comparado com `===` (não constante), sem risco prático alto | `api/webhook.js` GET | Usar comparação constante, valor aleatório longo |
| P2 | Sem limite de taxa por número: um contato pode gerar volume e custo (mensagens de serviço, ver preços [A CONFIRMAR]) | webhook | Limite por telefone/minuto no Redis |
| P2 | Redis (Upstash) com dados em texto claro, namespace único (`s:`, `p:`, `d:`) | `lib/store.js` | Um banco por cliente (ver 4.6); prefixo por cliente não basta |
| P3 | Sem cabeçalhos de segurança no painel (CSP, X-Frame-Options, nosniff) além de `noindex`. HTML escapa corretamente com `esc()` (bom) | `vercel.json` | Adicionar `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, CSP restritiva, `Referrer-Policy: no-referrer` |
| P3 | `meta refresh` a cada 20 s mantém dados pessoais em tela aberta | painel | Aceitável; orientar bloqueio de tela |
| P3 | Código ou diário podem receber token colado por engano | repositório | Ativar secret scanning no GitHub; `.gitignore` para `.env*` |

Pontos já corretos: assinatura HMAC-SHA256 com `timingSafeEqual` quando o segredo existe; `Cache-Control: no-store` e `noindex` no painel; escape de HTML; `rel="noopener"` nos links; credenciais lidas de variáveis de ambiente; bot ignora mensagens da própria distribuidora; sem `PAINEL_SENHA` o painel nega acesso (falha fechada).

Observação sobre o `dia` do painel: o parâmetro é validado por regex (bom). O `n` do POST não é validado como inteiro, mas só serve de chave `p:<n>` no Redis; baixo risco.

## 2. Inventário de segredos

Regra geral: todos ficam só nas variáveis de ambiente da Vercel (projeto do cliente). Quem cola é o Thiago. Nunca em arquivo, commit, diário, chat ou print. Se alguém colar um segredo em qualquer lugar: avisar, não usar, pedir revogação imediata.

| Variável | Para que serve | Sensibilidade | Quem tem acesso | Rotação | Se vazar |
|---|---|---|---|---|---|
| `WHATSAPP_TOKEN` | Enviar mensagens como o número da empresa | Crítica | Thiago (Vercel, Meta) | Temporário (teste) dura ~24 h [A CONFIRMAR]; produção: token de Usuário do Sistema, rotacionar a cada 90 dias ou na saída de alguém | Gerar novo token no Gerenciador de Negócios, revogar o antigo, atualizar na Vercel, reimplantar, conferir uso indevido nos logs e na cobrança |
| `WHATSAPP_PHONE_ID` | Identifica o número remetente | Baixa (identificador, não dá acesso sozinho) | Thiago | Não rotaciona | Sem ação além de verificar que o token está protegido |
| `VERIFY_TOKEN` | Handshake de verificação do webhook | Média | Thiago | Trocar quando mudar de equipe ou se vazar; valor aleatório longo | Gerar outro, atualizar na Vercel e no painel da Meta |
| `APP_SECRET` | Chave que assina os webhooks (HMAC) | Crítica | Thiago (Painel do app Meta) | Redefinir no app da Meta se vazar; exige atualizar na Vercel ao mesmo tempo | Redefinir no app Meta, atualizar na Vercel, reimplantar; enquanto isso, tratar pedidos recentes como suspeitos |
| `PAINEL_SENHA` | Acesso ao painel de pedidos | Alta (dá acesso a telefone e endereço) | Thiago e quem a distribuidora designar | Trocar a cada 90 dias e quando alguém sair da equipe da distribuidora | Trocar na Vercel, reimplantar, avisar a distribuidora; revisar se status de pedidos foram alterados |
| `DISTRIBUIDORA_WA` | Número(s) que recebem os avisos de pedido | Média (dado pessoal do dono, e define quem é ignorado pelo bot) | Thiago | Quando o número mudar | Alterar; se alguém usar esse número para se passar pela distribuidora, o bot o ignora, então trocar |
| `PIX_CHAVE` | Chave Pix mostrada ao cliente ao pagar [confirmar uso no catálogo; aparece em `lib/catalogo.js` ou como variável] | Média (pública por natureza, mas é dado do cliente da Bravo) | Thiago | Quando a distribuidora trocar a chave | Trocar a chave junto ao banco; atualizar a variável |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL` / `_TOKEN`) | Acesso total de leitura e escrita ao Redis com todos os dados pessoais | Crítica | Thiago (Vercel, Upstash) | Rotacionar token no Upstash a cada 90 dias ou se vazar | Rotacionar no Upstash, atualizar na Vercel, reimplantar; avaliar notificação de incidente (4.7) |
| `WHATSAPP_API_VERSION` | Versão da Graph API | Nenhuma | Thiago | Atualizar ao fim do suporte da versão [A CONFIRMAR em developers.facebook.com] | n/a |

Boas práticas:
- Marcar as variáveis sensíveis como "Sensitive" na Vercel (valor não reaparece depois de salvo) [A CONFIRMAR disponibilidade no plano].
- Uma conta/app/token por cliente; não reaproveitar `WHATSAPP_TOKEN` entre clientes.
- Permissões mínimas do token: `whatsapp_business_messaging` (enviar). `whatsapp_business_management` só se for gerenciar modelos pela API. Não pedir `business_management` amplo sem necessidade [A CONFIRMAR lista na documentação oficial: developers.facebook.com/docs/whatsapp/cloud-api].
- Token permanente: criar Usuário do Sistema no Gerenciador de Negócios, atribuir só o ativo (conta WhatsApp) necessário. Verificação da empresa é requisito de produção [A CONFIRMAR].
- Acesso à Vercel, Meta e Upstash com autenticação em dois fatores, na conta da Bravo.
- Quem entra ou sai da equipe: revisar acessos e trocar `PAINEL_SENHA`.

## 3. Achados detalhados (código atual)

1. **`APP_SECRET` opcional** (`assinaturaOk`: `if (!secret) return true`). Em produção equivale a webhook aberto. Correção: retornar `false` quando ausente, exceto com variável explícita `PERMITIR_SEM_ASSINATURA=1` só em ambiente de teste. Verificar que o corpo bruto (`request.text()`) é o usado no HMAC: está correto.
2. **Painel, autenticação.** Usuário é ignorado; só a senha conta. `pass === senha` não é comparação em tempo constante e a divisão por `:` quebra senhas que contenham `:` (usa só o 2º pedaço; senha com `:` nunca bate). Sem limite de tentativas: força bruta possível. Correção: comparar hashes SHA-256 com `timingSafeEqual`; contador de falhas por IP no Redis (ex.: 5 em 15 min, bloqueio de 15 min); exigir senha aleatória de 20+ caracteres; usar `split(":").slice(1).join(":")`.
3. **Painel, CSRF.** O POST muda o status do pedido. Com Basic auth o navegador já tem a credencial em cache e a envia em requisições de outro site (CSRF clássico funciona com Basic auth). Não mitiga. Impacto: marcar pedido como cancelado/entregue por engano ou de má-fé. Correção: validar `Origin`/`Sec-Fetch-Site`, ou token por sessão no formulário. Adicionar `SameSite` não se aplica (não há cookie).
4. **Exposição de dados no painel.** Lista nome, telefone completo, endereço, referência, link de mapa com coordenadas. É necessário para entregar, mas deve ser só para a equipe da distribuidora. Sugestões: sem `?dia=` arbitrário (limitar a 7 a 30 dias), sem indexação (já há `noindex`), nunca compartilhar a senha por WhatsApp em grupo.
5. **Logs.** `console.error("aviso distribuidora falhou", to, err.message)` registra o telefone da distribuidora. `console.error("erro ao processar", err)` pode registrar pilha com trechos de dados. Mensagem de erro da Meta (`j.error.message`) normalmente não traz o conteúdo da mensagem, mas [A CONFIRMAR]. Política: logs sem dado pessoal; revisar o painel de logs da Vercel e a retenção do plano [A CONFIRMAR].
6. **Deduplicação.** Atômica e com TTL de 24 h: boa contra reenvios da Meta. Risco residual descrito na tabela (marca antes de concluir).
7. **Webhook sempre 200.** Decisão correta contra loops, mas exige monitoramento próprio. Também: o processamento é síncrono dentro da requisição; se a Meta cobrar resposta rápida, falhas de latência podem gerar reenvios (a deduplicação cobre) [prazo exato de timeout: A CONFIRMAR em developers.facebook.com].
8. **Mensagem sem verificação de tipo.** `lerEntrada` lê só `messages[0]`; lotes com várias mensagens perdem as demais. Não é segurança, mas é perda de dado; passar ao dev-bots.
9. **Dados pessoais no aviso à distribuidora.** O texto de pedido vai para o WhatsApp da distribuidora (nome, endereço). Esperado, mas depende de os números em `DISTRIBUIDORA_WA` serem só de pessoas autorizadas.
10. **Fallback em memória** (`store.js` sem variáveis): em produção, falta de variável faz o bot "funcionar" sem persistir nada e sem erro. Correção: em produção (`VERCEL_ENV=production`) lançar erro se o Redis não estiver configurado.

## 4. LGPD (Lei 13.709/2018)

Fonte oficial: planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm. Orientações da ANPD: gov.br/anpd. Interpretação sujeita a advogado [A CONFIRMAR].

### 4.1 Dados coletados hoje
| Dado | Origem | Onde fica | Por quê |
|---|---|---|---|
| Telefone (WhatsApp) | Meta, automático | sessão (2 h), pedido (90 dias) | identificar o cliente e responder |
| Nome do perfil WhatsApp | Meta, automático | sessão e pedido | tratar o cliente pelo nome |
| Endereço escrito, referência | digitado pelo cliente | pedido (90 dias) | entregar |
| Localização (latitude/longitude, nome/endereço) | enviada pelo cliente | pedido (90 dias), link de mapa | entregar |
| Itens, total, forma de pagamento, troco | conversa | pedido (90 dias) | pedido e cobrança |

Não coletar dado sensível (saúde, religião, etc.) nem CPF sem necessidade. Hoje o bot não pede nada disso. Texto livre pode receber qualquer coisa: o campo "referência" e mensagens podem conter dado indevido; orientar o cliente a não enviar dados desnecessários.
Geolocalização precisa é dado pessoal (não sensível pela LGPD), mas merece cuidado; só guardar se o cliente enviar.

### 4.2 Base legal provável [A CONFIRMAR com advogado]
- Execução de contrato / procedimentos preliminares a pedido do titular (art. 7º, V): dados necessários para atender o pedido.
- Legítimo interesse (art. 7º, IX) para guardar histórico e contato de pós-venda, com teste de necessidade.
- Consentimento (art. 7º, I) só para marketing/recontato. O bot não envia propaganda hoje; não enviar sem opt-in separado.
- Obrigação legal/fiscal (art. 7º, II) para guardar comprovante de venda por prazo fiscal da distribuidora [A CONFIRMAR com contador].

### 4.3 Aviso de privacidade ao cliente (início da conversa)
Mostrar na primeira mensagem de cada cliente novo (e ao pedir endereço), sem bloquear o atendimento. Texto sugerido:

> Olá! Sou o assistente de pedidos da *[Nome da distribuidora]*. Para entregar, vou guardar seu nome, telefone, endereço e pedido por até *[30/90] dias*, só para atender você. Não vendemos seus dados. Para ver, corrigir ou apagar, é só escrever *apagar meus dados* ou falar com *[contato do responsável]*. Política completa: *[link]*.

Pendências para implementar (dev-bots, após OK do Thiago): comando "apagar meus dados"; página de política de privacidade por cliente (link exigido pela Meta para o app, [A CONFIRMAR]).

### 4.4 Retenção
| Dado | Hoje | Proposta |
|---|---|---|
| Sessão da conversa | 2 h (TTL no Redis) | manter 2 h |
| Pedido (`p:<n>`) e índice do dia (`d:<dia>`) | 90 dias | definir com a distribuidora; sugestão 30 dias para o dado pessoal; manter só total/itens agregados por mais tempo, sem telefone/endereço |
| Marca de mensagem processada (`m:<id>`) | 24 h | manter |
| Logs da Vercel | [A CONFIRMAR plano] | sem dado pessoal nos logs |
| Backups do Upstash | [A CONFIRMAR] | verificar se existem e por quanto tempo |
| Contador `pedido:seq` | sem prazo | não é dado pessoal |

### 4.5 Direitos do titular e apagamento (procedimento)
Direitos (art. 18): confirmação, acesso, correção, anonimização/eliminação, portabilidade, informação, revogação. Prazo de resposta: [A CONFIRMAR regulamento da ANPD; a lei fala em formato simplificado imediato ou declaração completa em até 15 dias].
Procedimento proposto (manual, até existir comando automático):
1. Pedido chega ao responsável da distribuidora (controlador), que avisa a Bravo.
2. Confirmar identidade: o pedido vem do próprio número do WhatsApp.
3. Bravo localiza as chaves no Redis do cliente: `s:<telefone>` e os pedidos `p:<n>` com esse telefone (varrer `d:<dia>` dos últimos 90 dias).
4. Apagar (`DEL`) ou anonimizar o pedido (manter itens/total, remover nome, telefone, endereço, mapa).
5. Registrar a solicitação (data, tipo, quem executou) em local sem dado pessoal; responder ao titular.
6. Lembrar: mensagens já enviadas ficam também no WhatsApp do cliente e do número da distribuidora; a Bravo não controla isso.
Melhoria: comando `apagar meus dados` no fluxo e script de busca por telefone.

### 4.6 Separação por cliente
- Um projeto Vercel, um app/número Meta e um banco (projeto Upstash/Postgres) por cliente. Prefixo de chave no mesmo banco não é suficiente como separação de dados de clientes diferentes (regra 3 do CLAUDE.md).
- Variáveis, `PAINEL_SENHA` e `DISTRIBUIDORA_WA` distintos por cliente.
- Nada de dado de cliente real em ambiente de teste ou no repositório. O repositório do Caio e o banco `caiomedeiros-plataforma-dev` ficam totalmente fora.
- Upstash/Vercel são operadores/subprocessadores; região dos dados: [A CONFIRMAR]. Transferência internacional (art. 33) pode se aplicar se servidores estiverem fora do Brasil [A CONFIRMAR com advogado]. A Meta também trata dados fora do Brasil.

### 4.7 Papéis e contrato
- **Controlador:** a distribuidora (cliente da Bravo) decide finalidades e meios do tratamento dos dados de seus clientes finais.
- **Operador:** a Bravo, que trata os dados em nome do controlador (art. 5º, VII, e art. 39). A Meta e provedores (Vercel, Upstash) são suboperadores/terceiros [A CONFIRMAR enquadramento].
- Se a Bravo definir finalidades próprias (ex.: usar dados para outro fim), vira controladora; evitar.
- Necessário antes de cliente real: **contrato ou termo de tratamento de dados** com a distribuidora cobrindo: finalidade, dados, prazo de retenção, medidas de segurança, subprocessadores, apoio a pedidos de titulares, aviso de incidente (art. 48; prazo regulado pela ANPD [A CONFIRMAR]), devolução/eliminação ao fim. Redação pelo advogado.
- Encarregado (DPO): o controlador indica; pequenos agentes podem ter regime simplificado [A CONFIRMAR resolução ANPD sobre agentes de pequeno porte].
- Plano de incidente: quem avisa quem (Thiago, sócio, controlador), registro, avaliação de risco.

## 5. Políticas da Meta

Consultado em 2026-12-01 (página oficial, redirecionada de business.whatsapp.com/policy):
- WhatsApp Business Messaging Policy: https://whatsappbusiness.com/policy/ (antiga business.whatsapp.com/policy)
- Commerce Policy: https://whatsappbusiness.com/policy/commerce-policy retornou 404 em 2026-12-01; conferir o endereço atual [A CONFIRMAR]. Também verificar developers.facebook.com/docs/whatsapp e facebook.com/policies.

O que a política diz (lido na página):
- **Opt-in:** só enviar a quem forneceu o número e deu permissão ("received opt-in permission from the recipient"). Cada empresa escolhe o método e responde pelo cumprimento legal. Boas práticas: opt-in separado por categoria de mensagem, explicar como sair e respeitar o pedido de saída.
- **Modelos (templates):** conversas iniciadas pela empresa só com Message Template aprovado. Resposta a mensagem do cliente é livre dentro da janela de atendimento de 24 h; fora dela, só modelo aprovado. A Meta pode revisar, pausar ou rejeitar modelos.
- **Impacto no projeto:** o bot só responde a quem escreve (janela de 24 h), então não precisa de opt-in prévio para atendimento. O aviso ao dono da distribuidora fora da janela de 24 h exige modelo aprovado (ponto 3 da arquitetura). Não enviar promoção ou recontato sem opt-in e modelo.
- **Bens proibidos:** a política lista, entre outros, armas de fogo, álcool e tabaco (com exceções por país), drogas, produtos médicos e de saúde, animais vivos, "hazardous goods and materials" (bens e materiais perigosos), moeda, apostas, produtos adultos e serviços financeiros como empréstimo consignado/cobrança. A Meta aplica a seu critério, independentemente de licença local.
- **Gás GLP e água:** a página não cita gás, GLP ou inflamáveis nominalmente. "Hazardous goods and materials" é a categoria mais próxima. Se GLP é considerado perigoso para fins da política, o negócio pode ser vetado e o número banido. Água mineral não é citada. **[A CONFIRMAR]**: consultar o suporte da Meta ou um BSP/parceiro oficial por escrito antes de investir em produção. Plano B: se houver risco, vender só água no canal ou usar outro canal para gás.
- Há também termos de uso da WhatsApp Business Platform e da Meta para Desenvolvedores [A CONFIRMAR leitura completa], limites de mensagens por qualidade/nível, e requisitos de verificação da empresa e de política de privacidade do app [A CONFIRMAR em developers.facebook.com].
- Preços por conversa/mensagem mudaram nos últimos anos; qualquer valor é [A CONFIRMAR] em developers.facebook.com/docs/whatsapp/pricing; nada pago sem aprovação do Thiago.
- Conteúdo: não pedir dados sensíveis, números de cartão, senhas ou documentos pelo WhatsApp [A CONFIRMAR regra exata]; já é regra deste projeto (coleta mínima). Pix: mostrar chave, nunca pedir comprovante com dados bancários além do necessário.

## 6. Escritório Caio Medeiros (futuro, não iniciar)

Nada entra sem decisão do Caio e sem passar pela frente Plataforma. Repositório, banco e contas separados.
- **Publicidade na advocacia:** Provimento 205/2021 do Conselho Federal da OAB (marketing jurídico), https://www.oab.org.br [A CONFIRMAR texto atual e eventuais alterações; consultar o Código de Ética e Disciplina]. Pontos a checar: captação de clientela, mensagens não solicitadas e comunicação em massa/impulsionamento, conteúdo informativo vs mercantilização, linguagem do bot (sem promessa de resultado, sem sugestão de "melhor", sem preço de apelo).
- **Sigilo profissional (Estatuto da Advocacia, Lei 8.906/94, art. 7º, 34 e Código de Ética):** conversas com cliente são protegidas por sigilo; o bot e seus operadores (Bravo, Meta, Vercel) tocam esse conteúdo. Avaliar se é compatível e como contratar [A CONFIRMAR com o Caio/OAB].
- **Dado sensível (LGPD art. 5º, II e art. 11):** casos podem envolver saúde, vida sexual, convicção, origem racial, dados de criança. Exige base legal específica (art. 11), minimização e segurança reforçada; muito mais exigente do que o bot de gás.
- **SabioADV hoje:** o escritório usa o SabioADV; o bot não pode puxar nem gravar dados de lá sem decisão do Caio e acordo com o fornecedor.
- **Decisões necessárias do Caio:** escopo do bot (só triagem/horário/agendamento, sem conteúdo de caso), local de armazenamento, retenção, quem é controlador, mensagens permitidas, contrato com operador.
- Meta: a política de "serviços profissionais" tem requisitos próprios [A CONFIRMAR].

## 7. Checklist antes de cliente real

Marcar cada item com data e responsável no diário.

**Meta e conta**
- [ ] Resposta (por escrito) sobre venda de gás GLP e água na plataforma [A CONFIRMAR]; plano B decidido
- [ ] Empresa verificada no Gerenciador de Negócios; número próprio (não o de teste)
- [ ] Usuário do Sistema com token permanente e permissões mínimas
- [ ] Modelo de mensagem aprovado para aviso à distribuidora fora da janela de 24 h
- [ ] Política de privacidade publicada e informada no app da Meta, [A CONFIRMAR]
- [ ] Duplo fator na Meta, Vercel, Upstash e GitHub

**Segredos**
- [ ] Todas as variáveis da seção 2 preenchidas na Vercel (só pelo Thiago); nenhuma em arquivo, commit ou diário
- [ ] Secret scanning ativo no repositório; histórico do git conferido
- [ ] `VERIFY_TOKEN` e `PAINEL_SENHA` aleatórios e longos; datas de rotação anotadas

**Código (correções P0 e P1 aplicadas e testadas)**
- [ ] Webhook falha fechado sem `APP_SECRET`
- [ ] Painel: comparação constante, limite de tentativas, proteção CSRF, cabeçalhos de segurança, janela de dias limitada
- [ ] Redis obrigatório em produção (sem fallback em memória)
- [ ] Logs sem dado pessoal
- [ ] Limite de taxa por telefone
- [ ] Teste de assinatura inválida, repetição de mensagem e falha do Redis (qa-bots)

**LGPD**
- [ ] Contrato/termo de tratamento de dados assinado com a distribuidora (advogado)
- [ ] Controlador, contato do responsável e encarregado definidos
- [ ] Aviso de privacidade no início da conversa implementado
- [ ] Retenção definida e aplicada (pedidos, backups, logs)
- [ ] Procedimento de apagamento testado com dado fictício
- [ ] Plano de incidente escrito
- [ ] Banco, projeto Vercel e app Meta exclusivos do cliente
- [ ] Região/transferência internacional avaliada [A CONFIRMAR]

**Operação**
- [ ] OK do Thiago registrado em `docs/decisoes.md` (regra 2 do CLAUDE.md)
- [ ] Custos aprovados pelo Thiago (Vercel pago para uso comercial, Upstash, Meta) [valores A CONFIRMAR]
- [ ] Equipe da distribuidora treinada: senha do painel, atendimento humano, "apagar dados"
- [ ] Alerta para falha de processamento (webhook 200 sempre)
- [ ] Revisão trimestral desta lista

## 8. Depende do Thiago
1. Consulta à Meta/parceiro sobre GLP e água (P0) e decisão sobre plano B.
2. Colar todos os segredos na Vercel; ativar 2FA; criar Usuário do Sistema.
3. Aprovar as correções de código P0/P1 para o dev-bots aplicar.
4. Contratar advogado para contrato de tratamento, base legal e aviso de privacidade.
5. Definir retenção com a distribuidora e quem é o responsável por apagamentos.
6. Aprovar custos (Vercel comercial, Upstash, Meta).
7. Caio: qualquer decisão sobre o escritório.
