---
id: exemplo-teste
nome: Exemplo de teste (assistência técnica)
ramo: Assistência técnica (fictício, só para os testes)
versao: 0.1.0
status: teste
atendimento: solicitacao
---

# Exemplo de teste

Ramo FICTÍCIO usado só por test/instrucoes.test.mjs para provar que um 2º ramo funciona só com etapas genéricas.
Pasta com "_": não entra no registro de produção nem no deploy.

## Tom

Educado e objetivo.

## Mensagens

- saudacao: Olá! Aqui é a assistência {loja}.
- confirmacao: ✅ Solicitação *#{n}* registrada! Um técnico chama você por aqui.
- confirmacaoNovo: Para outra solicitação, mande *oi*.
- equipeTitulo: 🔧 *NOVA SOLICITAÇÃO #{n}*
- atendente: Certo! Avisei a equipe técnica. Uma pessoa fala com você por aqui.

## Triagem

1. aparelho (escolha): Qual aparelho precisa de conserto?
  opcoes: Geladeira | Fogão | Máquina de lavar | Outro
  rotulo: Aparelho
2. urgencia (escolha): É urgente?
  opcoes: Não | Sim, é urgente
  rotulo: Urgência
3. defeito (pergunta): Descreva o defeito em poucas palavras.
  min: 5
  max: 200
  rotulo: Defeito
4. cep (pergunta): Qual o CEP (só números)?
  formato: numero
  rotulo: CEP
5. nome: Qual o seu nome?
  com_perfil: Posso usar o nome *{nome}*? Ou escreva outro nome.
6. confirmar: *Confira a solicitação:*

## Dados obrigatórios

- aparelho
- defeito: Falta descrever o defeito.
- cep
- nome: Falta o seu nome.

## Repasse para humano

- palavras: atendente, tecnico
- frases: falar com o dono
- escolhas: urgencia = Sim, é urgente

## Proibido

- Dar diagnóstico ou orçamento pelo robô.
