// Versão 0.8.1: correções da rodada da noite 12/12 (BUG-30 a BUG-44). Os casos `todo` de test/conversa-extra*.test.mjs
// viraram testes normais; aqui ficam os casos a mais de cada correção (o que NÃO pode disparar, a equipe, o painel,
// a trava por contato). Tudo pelo webhook, Meta simulada (sem chamar a Meta de verdade).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pn, wh, fluxo, cfg, store, diag, novoCliente, post, conversa, irAte, pedidosDe, texto, linhasLista, enviados, DISTRIB, T, BT, L } from "./ajuda.mjs";
import { etapa, sessao } from "./ajuda-extra.mjs";

const tudo = (r) => r.cliente.map(texto).join("\n");
const AUTH = { authorization: "Basic " + Buffer.from("x:s3nha").toString("base64") };
const painel = async () => (await pn.GET(new Request("https://bot.teste/painel/distribuidora-teste", { headers: AUTH }))).text();
const fazerPedido = async (de) => { await irAte(de, "confirmar"); await post(de, BT("ok")); return (await pedidosDe(de))[0]; };

// ---------- BUG-40: cancelar depois de confirmado ----------
test("BUG-40: pedido ainda 'novo' + 'cancelar': cancela de fato, avisa a equipe com o número, painel mostra 'cancelado pelo cliente'", async () => {
  const de = novoCliente();
  const p = await fazerPedido(de);
  assert.equal(p.status, "novo");
  const r = await post(de, T("cancelar"));
  const [c] = await pedidosDe(de);
  assert.equal(c.status, "cancelado"); assert.equal(c.canceladoPor, "cliente");
  assert.equal(r.cliente.length, 1);
  assert.equal(texto(r.cliente[0]), `❌ Pedido *#${p.n}* cancelado. Quando quiser, é só mandar *oi*. 👍`);
  assert.equal(r.distrib.length, 1);
  assert.match(texto(r.distrib[0]), new RegExp(`Cliente cancelou o pedido #${p.n}\\*[\\s\\S]*wa\\.me/${de}`));
  const h = await painel();
  assert.ok(h.includes("cancelado pelo cliente no WhatsApp"));
  // de novo: não há mais o que cancelar; nada vai para a equipe
  const r2 = await post(de, T("Cancelar!"));
  assert.match(tudo(r2), /Não encontrei um pedido em andamento para cancelar/);
  assert.equal(r2.distrib.length, 0);
  // "cadê meu pedido" diz cancelado
  assert.match(tudo(await post(de, T("cadê meu pedido"))), new RegExp(`#${p.n}\\*: cancelado`));
});

test("BUG-40: pedido que já 'saiu': o robô NÃO cancela; marca no painel, avisa a equipe e diz que ela vai falar com o cliente", async () => {
  const de = novoCliente();
  const p = await fazerPedido(de);
  await store.salvarPedido({ ...p, status: "saiu" });
  const r = await post(de, T("quero cancelar o pedido"));
  const [c] = await pedidosDe(de);
  assert.equal(c.status, "saiu"); assert.equal(c.pediuCancelar, true);
  assert.match(tudo(r), new RegExp(`Seu pedido \\*#${p.n}\\* já saiu para entrega, então não consigo cancelar por aqui`));
  assert.doesNotMatch(tudo(r), /Pedido cancelado|cancelado\./);
  assert.equal(r.distrib.length, 1);
  assert.match(texto(r.distrib[0]), new RegExp(`Cliente pediu para cancelar o pedido #${p.n}\\*, que já está como "Saiu para entrega"`));
  assert.ok((await painel()).includes("cliente pediu para cancelar"));
});

test("BUG-40: pedido entregue, sem pedido, ou sessão vencida", async () => {
  // entregue: não cancela e não diz que cancelou
  let de = novoCliente();
  let p = await fazerPedido(de);
  await store.salvarPedido({ ...p, status: "entregue" });
  let r = await post(de, T("cancelar"));
  assert.equal((await pedidosDe(de))[0].status, "entregue");
  assert.match(tudo(r), /Não encontrei um pedido em andamento/); assert.equal(r.distrib.length, 0);
  // sessão vencida (2 h) com pedido novo: "cancelar" como 1ª mensagem cancela o pedido
  de = novoCliente();
  p = await fazerPedido(de);
  await store.delSessao(de);
  r = await post(de, T("cancelar 😡"));
  assert.equal((await pedidosDe(de))[0].status, "cancelado");
  assert.match(tudo(r), new RegExp(`Pedido \\*#${p.n}\\* cancelado`));
  // contato sem pedido nenhum, 1ª mensagem "cancelar": começa a conversa como antes
  de = novoCliente();
  r = await post(de, T("cancelar"));
  assert.match(tudo(r), /O que você precisa hoje/); assert.equal(r.distrib.length, 0);
});

test("BUG-40: 'cancelar' no meio de um 2º pedido (já com produto) cancela só o 2º; o 1º continua 'novo'", async () => {
  const de = novoCliente();
  const p = await fazerPedido(de);
  await conversa(de, [T("oi"), L("prod:agua10"), BT("q:1")]);
  const r = await post(de, T("cancelar"));
  assert.match(tudo(r), /^Pedido cancelado/);
  assert.equal((await store.getPedido(p.n)).status, "novo");
  assert.equal(r.distrib.length, 0);
});

test("BUG-40: pedido de quem pediu para apagar os dados é anonimizado quando o cliente cancela", async () => {
  const de = novoCliente();
  const p = await fazerPedido(de);
  await store.salvarPedido({ ...(await store.getPedido(p.n)), apagarAposConcluir: true });
  await post(de, T("cancelar"));
  const c = await store.getPedido(p.n);
  assert.equal(c.status, "cancelado"); assert.ok(c.anonimizadoEm); assert.notEqual(c.telefone, de);
});

// ---------- BUG-42/39: comandos com pontuação e emoji ----------
test("BUG-42/39: 'MENU!!', 'Voltar.', 'cancelar 😡' e 'atendente 🙏' em etapas de texto livre nunca viram dado", async () => {
  let de = novoCliente(); await irAte(de, "endereco");
  await post(de, T("MENU!!")); assert.equal(await etapa(de), "produto");
  de = novoCliente(); await irAte(de, "referencia");
  await post(de, T("Voltar.")); assert.equal(await etapa(de), "endereco");
  de = novoCliente(); await irAte(de, "endereco");
  await post(de, T("cancelar 😡")); assert.equal(await etapa(de), "fim"); assert.equal((await pedidosDe(de)).length, 0);
  de = novoCliente(); await irAte(de, "nome");
  const r = await post(de, T("atendente 🙏"));
  assert.equal(await etapa(de), "humano"); assert.equal(r.distrib.length, 1);
});

// ---------- BUG-43: frase curta com intenção de atendente; o que não pode disparar ----------
test("BUG-43: texto longo que só cita a palavra, ou nome/endereço com 'Pessoa', não chama a equipe", async () => {
  let de = novoCliente(); await irAte(de, "nome");
  await post(de, T("Maria Pessoa"));
  assert.equal((await sessao(de)).nomeCliente, "Maria Pessoa");
  de = novoCliente(); await irAte(de, "endereco");
  await post(de, T("Rua Pessoa Anta, 120, Praia de Iracema"));
  assert.equal((await sessao(de)).endereco, "Rua Pessoa Anta, 120, Praia de Iracema");
  de = novoCliente(); await irAte(de, "referencia");
  const longo = "casa amarela do lado da farmácia, quem atende a porta é a pessoa de cadeira de rodas";
  assert.ok(longo.length > fluxo.MAX_FRASE_CURTA);
  const r = await post(de, T(longo));
  assert.equal(r.distrib.length, 0); assert.equal((await sessao(de)).referencia, longo);
  for (const frase of ["atendente urgente", "Pode chamar um atendente?", "quero falar com o atendente!!"]) {
    de = novoCliente(); await irAte(de, "endereco");
    assert.equal((await post(de, T(frase))).distrib.length, 1, frase);
    assert.equal(await etapa(de), "humano", frase);
  }
});

// ---------- BUG-38 ----------
test("BUG-38: 'cadê meu pedido' em frase curta consulta; em texto longo não", async () => {
  const de = novoCliente();
  const p = await fazerPedido(de);
  assert.match(tudo(await post(de, T("Oi, cadê o meu pedido???"))), new RegExp(`Seu pedido \\*#${p.n}\\*`));
  const longo = "boa tarde, ontem eu fiz um pedido e queria saber onde está meu pedido porque ninguém respondeu ainda aqui";
  assert.ok(longo.length > fluxo.MAX_FRASE_CURTA);
  assert.doesNotMatch(tudo(await post(de, T(longo))), /Seu pedido \*#/);
});

// ---------- BUG-30 / 31 / 32 / 33 ----------
test("BUG-30: duas formas na mesma frase ('pix ou dinheiro') pergunta de novo; 'pagar com pix' escolhe Pix", async () => {
  let de = novoCliente(); await irAte(de, "pagamento");
  await post(de, T("pix ou dinheiro?")); assert.equal(await etapa(de), "pagamento"); assert.equal((await sessao(de)).pagamento, undefined);
  de = novoCliente(); await irAte(de, "pagamento");
  await post(de, T("Vou pagar com PIX!")); assert.equal((await sessao(de)).pagamento, "pix");
});

test("BUG-31/32: 'agoa', 'galões', 'quero 3 garrafões', 'botijao grande' acham o produto; 'pizza', 'gelo' e 'carvão' continuam 'não encontrei'", async () => {
  const ops = (r) => linhasLista(r.cliente[0]).filter(x => x.id.startsWith("prod:")).map(x => x.id);
  let de = novoCliente(); await post(de, T("oi"));
  let r = await post(de, T("agoa"));
  assert.deepEqual(ops(r).sort(), ["prod:agua10", "prod:agua20"]);
  for (const dig of ["galões", "quero 3 garrafões", "botijao grande"]) {
    de = novoCliente(); await post(de, T("oi"));
    r = await post(de, T(dig));
    assert.equal(await etapa(de), dig === "quero 3 garrafões" ? "mais" : "qtd", dig); // 0.9.0 (BUG-48): "3" já é a quantidade
  }
  for (const ruim of ["pizza", "gelo", "carvão", "cerveja gelada"]) {
    de = novoCliente(); await post(de, T("oi"));
    r = await post(de, T(ruim));
    assert.match(tudo(r), /Não encontrei/, ruim);
  }
  assert.equal(fluxo.raiz("botijoes"), "botijao"); assert.equal(fluxo.raiz("gaz"), "gas"); assert.equal(fluxo.raiz("gas"), "gas");
});

test("BUG-33: 'sim, mas troca o endereço' e 'não!' no resumo não confirmam; 'Pode confirmar.' e 'Isso mesmo!' confirmam", async () => {
  let de = novoCliente(); await irAte(de, "confirmar");
  await post(de, T("sim, mas troca o endereço")); assert.equal((await pedidosDe(de)).length, 0); assert.equal(await etapa(de), "confirmar");
  await post(de, T("Não!")); assert.equal(await etapa(de), "corrigir");
  for (const dig of ["Pode confirmar.", "Isso mesmo!"]) {
    de = novoCliente(); await irAte(de, "confirmar");
    await post(de, T(dig)); assert.equal((await pedidosDe(de)).length, 1, dig);
  }
});

// ---------- BUG-34/35/36/37, OBS-07 ----------
test("BUG-34/35: quantidade '2,5' ou '-1' recebe a explicação e a pergunta de novo; 'vinte' e 'quero duas' valem; 'vinte e um' não", async () => {
  for (const ruim of ["2,5", "-1"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13")]);
    const r = await post(de, T(ruim));
    assert.match(texto(r.cliente[0]), /número inteiro, de 1 a 20 \(sem vírgula, ponto ou sinal de menos\)/, ruim);
    assert.match(texto(r.cliente[1]), /Quantos\?/, ruim);
  }
  for (const [dig, n] of [["vinte", 20], ["quero duas", 2], ["Três!", 3]]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13"), T(dig)]);
    assert.equal((await sessao(de)).itens?.[0]?.qtd, n, dig);
  }
  const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13"), T("vinte e um")]);
  assert.equal(await etapa(de), "qtd");
});

test("BUG-36/37: troco '-50' e '300 ou 500' recebem explicação; 'troco para 300' continua valendo", async () => {
  let de = novoCliente(); await irAte(de, "troco");
  let r = await post(de, T("-500"));
  assert.match(texto(r.cliente[0]), /Escreva só o valor do troco/); assert.equal(await etapa(de), "troco");
  r = await post(de, T("300 ou 500"));
  assert.match(texto(r.cliente[0]), /Escreva um valor só para o troco/); assert.equal(await etapa(de), "troco");
  r = await post(de, T("troco para 300"));
  assert.equal((await sessao(de)).troco, 300);
});

// ---------- BUG-41 ----------
test("BUG-41: localização sem coordenadas pede o endereço escrito e não grava nada", async () => {
  const de = novoCliente(); await irAte(de, "endereco");
  const r = await post(de, { type: "location", location: { name: "Sem coordenadas", address: "Rua X" } });
  assert.match(tudo(r), /Preciso do endereço completo/);
  const s = await sessao(de);
  assert.equal(s.etapa, "endereco"); assert.equal(s.endereco, undefined); assert.equal(s.local, undefined);
});

// ---------- BUG-44: trava por contato ----------
test("BUG-44: cinco toques do mesmo cliente em paralelo são aplicados em sequência (nenhum se perde, um pedido só)", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  // lista, quantidade, mais:nao, endereço e referência quase juntos: com a trava, cada um vê a sessão gravada pelo anterior
  const msgs = [L("prod:gas13"), BT("q:2"), BT("mais:nao"), T("Rua da Trava 10 Centro"), BT("ref:pular")];
  const rs = [];
  for (const m of msgs) rs.push(post(de, m)); // chegam em ordem, processam ao mesmo tempo
  await Promise.all(rs);
  const s = await sessao(de);
  assert.deepEqual(s.itens.map(i => [i.id, i.qtd]), [["gas13", 2]]);
  assert.equal(s.endereco, "Rua da Trava 10 Centro"); assert.equal(s.etapa, "pagamento");
  assert.ok(!diag.chaves().some(k => k.includes(":lk:ct:" + de)), "trava solta no fim");
});

test("BUG-44: dois 'Confirmar' de resumos diferentes em paralelo criam um pedido só", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await Promise.all([post(de, BT("ok")), post(de, T("sim"))]);
  assert.equal((await pedidosDe(de)).length, 1);
});

test("BUG-44: trava presa além da espera = a mensagem não é perdida: 500 para a Meta reenviar e o reenvio é processado", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const antes = { ...wh.TRAVA_CONTATO };
  wh.TRAVA_CONTATO.esperaMs = 120;
  try {
    const dono = await store.travar("ct:" + de, 20); assert.ok(dono); // outra chamada "presa" com o contato
    const r = await post(de, L("prod:gas13"), { id: "wamid.trava.1" });
    assert.equal(r.status, 500); assert.equal(r.cliente.length, 0);
    assert.equal(await etapa(de), "produto", "nada aplicado");
    await store.destravar("ct:" + de, dono);
    const r2 = await post(de, L("prod:gas13"), { id: "wamid.trava.1" }); // reenvio da Meta (mesmo id)
    assert.equal(r2.status, 200); assert.equal(await etapa(de), "qtd");
  } finally { Object.assign(wh.TRAVA_CONTATO, antes); }
});

test("textos novos (0.8.1) existem no padrão, com os marcadores declarados", async () => {
  const { TEXTOS_PADRAO, MARCADORES, PADROES_ATENDIMENTO } = await import("../lib/textos.js");
  for (const k of ["pedidoCancelado", "cancelarSaiu", "nadaCancelar", "qtdInteira", "trocoUmValor"]) assert.ok(TEXTOS_PADRAO[k], k);
  assert.deepEqual(MARCADORES.pedidoCancelado, ["n"]); assert.deepEqual(MARCADORES.cancelarSaiu, ["n"]); assert.deepEqual(MARCADORES.qtdInteira, ["max"]);
  for (const tipo of ["agendamento", "solicitacao"]) for (const k of ["pedidoCancelado", "cancelarSaiu", "nadaCancelar"]) assert.ok(PADROES_ATENDIMENTO[tipo][k], `${tipo}.${k}`);
  assert.equal(cfg.bot, "gas-agua");
});
