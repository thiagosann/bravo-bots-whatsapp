# Cliente novo: <nome do negócio>

> Ficha do cliente (explicação de cada campo e passo a passo até a produção: `docs/clientes.md` §0.2).
> **Não escreva aqui** telefones da equipe, chave Pix, senhas ou tokens: isso vai direto para o Thiago, que cola na Vercel.
> Preencha a parte comum e só o bloco do tipo de atendimento do bot escolhido; apague os outros blocos.

- Pedido feito por: <quem>, a pedido do Thiago, em AAAA-MM-DD
- OK do Thiago para cadastrar: sim | não  · Termo de dados (LGPD) com o cliente: assinado | pendente
- Bot (ramo): gas-agua | lanchonete | salao-barbearia | loja | <outro bot existente em ramos/>
- Tipo de atendimento do bot: entrega | retirada | agendamento | solicitacao
- Slug sugerido: <ex.: lanchonete-centro>

## Negócio (todos os ramos)
- Nome que aparece na saudação do bot (até 60 letras):
- Nome de exibição do número no WhatsApp (aprovado pela Meta):
- Cidade (fuso):
- Horário por dia da semana (ex.: seg–sex 08:00–12:00 e 14:00–18:00; sáb 08:00–12:00; dom fechado):
- Feriados/dias em que fecha:
- Aceita pedido/solicitação fora do horário, para quando abrir? sim | não
- Contato do responsável pelos dados (aparece no aviso de privacidade):
- Link da política de privacidade (se tiver):
- Prazo de guarda dos dados combinado (padrão: pedidos 90 dias, conversas 30 dias):

## Equipe
- Quantos celulares recebem os avisos de pedido: (os números o Thiago cola na Vercel)
- Quem atende pelo painel de conversas (nomes ou funções):
- Número do bot: número novo | número atual que pode sair do app do WhatsApp

## Bloco ENTREGA (gás e água, lanchonete)
- Produtos/cardápio (nome · preço · apelidos que os clientes usam; até 9 aparecem na lista):
  - 
- Bairros atendidos (área):
- Taxa de entrega (R$) ou "grátis":
- Previsão de entrega (ex.: 30 a 50 min; lanchonete: "40 a 60 min (entrega) ou 20 min (retirada)"):
- Pagamentos (até 3): - [ ] Pix (tem chave? a chave vai para o Thiago)  - [ ] Dinheiro (com troco)  - [ ] Cartão na entrega / maquininha

## Bloco RETIRADA (pedido retirado no balcão)
- Produtos (nome · preço · apelidos):
  - 
- Tempo para ficar pronto (ex.: 20 minutos):
- Pagamentos (até 3): - [ ] Pix  - [ ] Dinheiro (com troco)  - [ ] Cartão

## Bloco AGENDAMENTO (salão, barbearia)
- Serviços (nome · preço de tabela · apelidos; até 9 aparecem na lista):
  - 
- Como e em quanto tempo a equipe confirma o horário com o cliente:
- O bot pode citar os profissionais pelo nome? sim (quais) | não

## Bloco SOLICITAÇÃO (loja / orçamento)
- Categorias de produto (até 7; se forem diferentes das do bot `loja`, faz-se uma cópia do bot):
- Quem responde os orçamentos e em quanto tempo:

## Observações
- 
