# Visão · Bot único de atendimento (uma interface, treinável por ecossistema)

> **Origem:** documento escrito pela Muse em 2026-12-06 e enviado pelo Thiago ao master-caio, que o repassou a esta frente em 2026-12-06. Texto transcrito como recebido; a análise da equipe está em `docs/analise-bot-unico.md` e o formato do pacote em `docs/ecossistemas.md`.
> **Estado:** proposta, ainda não aprovada pelo Thiago (passo 1 do próprio documento).

Bot único de atendimento: uma interface no WhatsApp, treinável por ecossistema (gás e água, escritório de advocacia, pizzaria...), sem construir um bot novo do zero para cada cliente.

## Núcleo comum
- saudação e identificação;
- triagem;
- coleta de dados (só o necessário);
- confirmação com resumo;
- repasse para humano com o contexto;
- mensagem fora de horário;
- registro de tudo.

## Pacote por ecossistema
- nome e segmento;
- produtos e serviços, com variações;
- preços e formas de pagamento;
- perguntas de triagem em ordem;
- dados obrigatórios;
- regras de repasse;
- tom de voz e mensagens padrão;
- área de entrega ou agendamento.

## Exemplos
- **Gás e água:** P13, P45, água 20L, com ou sem vasilhame; endereço, pagamento (Pix, dinheiro, cartão) e horário; o pedido vai para o vendedor.
- **Advocacia:** áreas a confirmar; assunto, se já tem processo e a urgência; nome, telefone, cidade, resumo e documentos; vai para o advogado ou a secretária agendar; sem parecer.
- **Pizzaria:** cardápio, sabores, tamanhos, bordas e bebidas; entrega ou retirada; endereço, pagamento e observações; vai para a cozinha.

## Arquitetura proposta
- WhatsApp Business + Coexistência com a Cloud API;
- n8n (alternativas: Make, Typebot, Evolution API);
- IA com o núcleo + o pacote do ecossistema;
- dados por cliente;
- MVP com WhatsApp + planilha ou painel simples, depois painel por cliente.

## Papéis
- **Muse:** canal com o Thiago no WhatsApp; especifica e envia ao Claude pela Claude-Inbox, com mensagens deixadas não lidas para a ronda.
- **Claude:** código, n8n e documentação.
- **Thiago:** valida e aprova cada ecossistema.

## MVP
- núcleo no WhatsApp;
- pacote de gás e água;
- triagem, coleta, confirmação e repasse;
- registro dos pedidos;
- um 2º ecossistema de teste para provar o treinamento sem refazer o bot.

## Depois do MVP
- biblioteca de pacotes;
- cliente novo em minutos;
- catálogo com botões, Pix e rastreio;
- recompra e lembrete;
- relatórios por cliente;
- painel multi-cliente.

## Métricas
- tempo do "oi" ao pedido;
- % de conversas que viram pedido;
- % de pedidos que chegam completos;
- tempo do vendedor por pedido;
- tempo para treinar um ecossistema (meta: horas).

## Próximos passos
1. aprovar;
2. arquitetura técnica e formato do pacote;
3. núcleo + piloto de gás e água;
4. teste real com o vendedor;
5. 2º ecossistema;
6. empacotar como produto.
