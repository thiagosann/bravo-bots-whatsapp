// 2º ramo sem reescrever o motor: ramos/_exemplo-teste (fictício) usa só etapas genéricas (escolha e pergunta) + nome,
// e a conversa termina numa solicitação registrada no painel e repassada à equipe. Tudo pelo webhook, Meta simulada.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pn, clientes, enviados, novoCliente, post, conversa, texto, opcoes, T, BT, L, LOC } from "./ajuda.mjs";
import { registrarBot, lerBotDeArquivo } from "../lib/bots.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bot = registrarBot(lerBotDeArquivo(path.join(RAIZ, "ramos", "_exemplo-teste", "instrucoes.md")));
// cliente fictício: sem produtos, pagamentos nem entrega (o bot não tem essas etapas)
const C = { slug: "assist-teste", nome: "Conserta Já (teste)", ativo: true, status: "teste", bot: bot.id, fuso: "America/Fortaleza",
  env: { phoneId: "WA_PHONE_ID__ASSIST_TESTE", equipe: "EQUIPE_WA__ASSIST_TESTE", senhaPainel: "PAINEL_SENHA__ASSIST_TESTE" }, textos: {} };
clientes.CLIENTES.push(C);
Object.assign(process.env, { WA_PHONE_ID__ASSIST_TESTE: "789", EQUIPE_WA__ASSIST_TESTE: "5588966660000", PAINEL_SENHA__ASSIST_TESTE: "senha-assist" });
const EQUIPE = "5588966660000", P = { phoneId: "789" };
const ctx = clientes.contexto(C);
const ir = async (de, msgs) => { let r; for (const m of msgs) r = await post(de, m, P); return r; };
const etapa = async (de) => (await ctx.st.getSessao(de))?.etapa;

test("config de um ramo sem pedidos é válida sem produtos/pagamentos", () => {
  assert.deepEqual(clientes.validarCliente(C), []);
  assert.equal(clientes.clientePorPhoneId("789")?.slug, "assist-teste");
  assert.deepEqual(bot.sequencia, ["g:aparelho", "g:urgencia", "g:defeito", "g:cep", "nome", "confirmar"]);
});

test("ramo genérico ponta a ponta: escolha, pergunta com validação, nome, resumo, corrigir e solicitação repassada", async () => {
  const de = novoCliente();
  let r = await post(de, T("oi"), P);
  const m0 = r.cliente[0];
  assert.match(texto(m0), /^Olá! Aqui é a assistência Conserta Já \(teste\)\./, "saudação do MD com {loja}");
  assert.match(texto(m0), /Qual aparelho precisa de conserto\?/);
  assert.doesNotMatch(texto(m0), /🔒/, "N-18: aviso fora do corpo da lista");
  assert.match(texto(r.cliente[1]), /^🔒 Guardamos seu nome, telefone e os dados do seu atendimento por até 90 dias/, "aviso neutro (BUG-23) em mensagem própria");
  assert.doesNotMatch(texto(r.cliente[1]), /entreg|endereço/);
  assert.deepEqual(opcoes(m0), ["Geladeira", "Fogão", "Máquina de lavar", "Outro"], "4 opções = lista");
  assert.equal(m0.interactive.type, "list");

  r = await post(de, T("tablet"), P);                                   // opção que não existe
  assert.equal(texto(r.cliente[0]), "Escolha uma das opções abaixo.");
  assert.equal(await etapa(de), "g:aparelho");
  r = await post(de, L("esc:aparelho:1"), P);                           // Fogão (pela lista)
  assert.equal(texto(r.cliente[0]), "É urgente?");
  assert.deepEqual(opcoes(r.cliente[0]), ["Não", "Sim, é urgente"]);
  assert.equal(r.cliente[0].interactive.type, "button", "até 3 opções = botões");
  r = await post(de, L("esc:aparelho:2"), P);                           // botão velho de outra escolha: não vale aqui
  assert.equal(texto(r.cliente[0]), "Escolha uma das opções abaixo.");
  r = await post(de, T("não"), P);                                      // pelo texto da opção (sem acento)
  assert.equal(texto(r.cliente[0]), "Descreva o defeito em poucas palavras.");

  r = await post(de, T("ruim"), P);                                     // min: 5
  assert.match(texto(r.cliente[0]), /curta demais \(mínimo 5/);
  r = await post(de, T("x".repeat(201)), P);                            // max: 200
  assert.match(texto(r.cliente[0]), /longa demais|longo demais/);
  r = await post(de, T("Forno não acende"), P);
  assert.equal(texto(r.cliente[0]), "Qual o CEP (só números)?");
  r = await post(de, T("CEP 62000"), P);                                // formato: numero
  assert.equal(texto(r.cliente[0]), "Responda só com um número, por favor.");
  r = await post(de, LOC, P);                                           // localização fora do endereço: não entendi + repete
  assert.match(texto(r.cliente[1] || r.cliente[0]), /CEP/);
  r = await post(de, T("62000000"), P);
  assert.match(texto(r.cliente[0]), /Posso usar o nome \*Maria Teste\*\?/, "com_perfil do MD");

  r = await post(de, T("voltar"), P);                                   // voltar: à pergunta anterior da Triagem
  assert.equal(texto(r.cliente[0]), "Qual o CEP (só números)?");
  r = await ir(de, [T("62000001"), BT("nome:ok")]);
  const resumo = texto(r.cliente[0]);
  assert.match(resumo, /^\*Confira a solicitação:\*\n\n/);
  for (const l of ["📝 Aparelho: Fogão", "📝 Urgência: Não", "📝 Defeito: Forno não acende", "📝 CEP: 62000001", "👤 Maria Teste"]) assert.ok(resumo.includes(l), l);
  assert.ok(!/Total|📍|💳/.test(resumo), "sem linhas do ramo de pedidos");

  r = await post(de, BT("corrigir"), P);                                // corrigir só a pergunta genérica
  assert.deepEqual(opcoes(r.cliente[0]), ["Nome", "Aparelho", "Urgência", "Defeito", "CEP"]);
  r = await post(de, L("cor:g:defeito"), P);
  assert.equal(texto(r.cliente[0]), "Descreva o defeito em poucas palavras.");
  r = await post(de, T("Forno não acende e boca 2 falha"), P);
  assert.match(texto(r.cliente[0]), /📝 Defeito: Forno não acende e boca 2 falha/, "volta ao resumo com o resto igual");
  assert.match(texto(r.cliente[0]), /📝 Aparelho: Fogão/);

  const antes = enviados.length;
  r = await post(de, BT("ok"), P);
  assert.match(texto(r.cliente[0]), /^✅ Solicitação \*#1\* registrada! Um técnico chama você por aqui\.\nPara outra solicitação, mande \*oi\*\.$/);
  const equipe = enviados.slice(antes).filter(x => x.body.to === EQUIPE).map(x => texto(x.body));
  assert.equal(equipe.length, 1, "repassada à equipe do cliente");
  assert.match(equipe[0], /^🔧 \*NOVA SOLICITAÇÃO #1\*/);
  for (const l of ["• Aparelho: Fogão", "• Defeito: Forno não acende e boca 2 falha", "• CEP: 62000001", `👤 Maria Teste · wa.me/${de}`]) assert.ok(equipe[0].includes(l), l);
  assert.ok(!/Total|📍|💳|NOVO PEDIDO/.test(equipe[0]));

  const [ped] = (await ctx.st.pedidosDoDia(ctx.st.hoje())).filter(p => p.telefone === de);
  assert.equal(ped.tipo, "solicitacao");
  assert.deepEqual(ped.respostas.map(x => [x.id, x.valor]), [["aparelho", "Fogão"], ["urgencia", "Não"], ["defeito", "Forno não acende e boca 2 falha"], ["cep", "62000001"]]);
  assert.ok(!("endereco" in ped) && !("pagamento" in ped));
  assert.equal(await etapa(de), "fim");

  // painel do cliente mostra a solicitação (sem endereço/total)
  const h = await (await pn.GET(new Request("https://bot.teste/painel/assist-teste", { headers: { authorization: "Basic " + Buffer.from("x:senha-assist").toString("base64") } }))).text();
  assert.ok(h.includes("• Defeito: Forno não acende e boca 2 falha"));
  assert.ok(!h.includes("📍"));
});

test("ramo genérico: dado obrigatório que faltar é perguntado antes do resumo (validação central)", async () => {
  const fluxo = await import("../lib/fluxo.js");
  const s = { etapa: "nome", itens: [], respostas: { aparelho: "Fogão", urgencia: "Não", cep: "1" } };
  const r = fluxo.passo(s, { de: "1", nome: "Ana", escolha: "nome:ok" }, C);
  assert.equal(r.sessao.etapa, "g:defeito");
  assert.equal(r.respostas[0].texto, "Falta descrever o defeito.");
  assert.equal(r.respostas[1].texto, "Descreva o defeito em poucas palavras.");
  assert.equal(fluxo.pendencia({ ...s, respostas: { ...s.respostas, defeito: "quebrou tudo" }, nomeCliente: "Ana" }, C), null);
});

test("ramo genérico: gatilhos de repasse do MD (opção escolhida, palavra e frase) chamam a equipe", async () => {
  let de = novoCliente();
  await ir(de, [T("oi"), L("esc:aparelho:0")]);
  let r = await post(de, BT("esc:urgencia:1"), P);                      // "Sim, é urgente" = repasse
  assert.equal(texto(r.cliente[0]), "Certo! Avisei a equipe técnica. Uma pessoa fala com você por aqui.");
  assert.equal(await etapa(de), "humano");
  assert.equal((await ctx.st.getSessao(de)).respostas.urgencia, "Sim, é urgente", "a resposta fica guardada para a equipe");
  assert.ok(r.todos.some(x => x.to === EQUIPE && /Cliente pediu atendente/.test(texto(x))));

  de = novoCliente();
  await post(de, T("oi"), P);
  r = await post(de, T("Falar com o dono!"), P);                        // frase do MD (sem pontuação)
  assert.equal(await etapa(de), "humano");
  de = novoCliente();
  await post(de, T("oi"), P);
  r = await post(de, T("técnico"), P);                                  // palavra do MD
  assert.equal(await etapa(de), "humano");
  de = novoCliente();
  await post(de, T("oi"), P);
  await post(de, T("pessoa"), P);                                       // "pessoa" não está no MD deste bot
  assert.equal(await etapa(de), "g:aparelho");
});
