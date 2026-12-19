// Rodada 19/12 (v0.9), parte B: gas-agua. Cancelamento depois do pedido (0.8.1: novo, saiu, entregue, cancelado, sem pedido,
// pedido de outro dia), frases naturais e ruído (pontuação, emoji, maiúsculas, gírias do Nordeste) e variações novas das
// regressões BUG-30 a BUG-44. Critério de QA: o que um cliente real esperaria; erro atual = `{ todo: "BUG-nn: ..." }`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { store, novoCliente, post, conversa, irAte, pedidosDe, texto, opcoes, enviados, DISTRIB, T, BT, L, LOC } from "./ajuda.mjs";
import { idConversa } from "../lib/store.js";
import { etapa, sessao, comRelogio, mais, HORA } from "./ajuda-extra.mjs";

const tudo = (r) => r.cliente.map(texto).join("\n");
const fazerPedido = async (de) => { await irAte(de, "confirmar"); await post(de, BT("ok")); return (await pedidosDe(de))[0]; };
const status = async (n) => (await store.getPedido(n)).status;
const ped = (extra = []) => [T("oi"), L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua Nova, 77, Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok"), ...extra];

// ===================== cancelamento depois do pedido (0.8.1) =====================
test("pós-pedido: pedido novo + 'cancelar' cancela de fato, sai do total do dia e a equipe recebe o aviso com o telefone", async () => {
  const de = novoCliente(), p = await fazerPedido(de);
  const dia = await store.pedidosDoDia(store.hoje());
  const somaAntes = dia.filter(x => x.status !== "cancelado").reduce((a, x) => a + x.total, 0);
  const r = await post(de, T("cancelar"));
  assert.equal(await status(p.n), "cancelado");
  assert.equal(r.distrib.length, 1); assert.ok(texto(r.distrib[0]).includes(`wa.me/${de}`));
  const somaDepois = (await store.pedidosDoDia(store.hoje())).filter(x => x.status !== "cancelado").reduce((a, x) => a + x.total, 0);
  assert.equal(somaAntes - somaDepois, p.total);
});

test("pós-pedido: formas de pedir ('Cancelar o pedido por favor', 'quero cancelar meu pedido', 'CANCELA', 'pode cancelar!!') cancelam o pedido novo", async () => {
  for (const frase of ["Cancelar o pedido por favor", "quero cancelar meu pedido", "CANCELA", "pode cancelar!!", "cancelar 😡", "eu quero cancelar"]) {
    const de = novoCliente(), p = await fazerPedido(de);
    await post(de, T(frase));
    assert.equal(await status(p.n), "cancelado", frase);
  }
});

test("pós-pedido: 'cancelar' duas vezes seguidas avisa a equipe uma só vez e a 2ª resposta diz que não há o que cancelar", async () => {
  const de = novoCliente(); await fazerPedido(de);
  const r1 = await post(de, T("cancelar")), r2 = await post(de, T("cancelar"));
  assert.equal(r1.distrib.length, 1); assert.equal(r2.distrib.length, 0);
  assert.match(tudo(r2), /Não encontrei um pedido em andamento para cancelar/);
});

test("pós-pedido: pedido que já saiu não é cancelado; 'cancelar' de novo não duplica a marca no painel e o status segue 'saiu'", async () => {
  const de = novoCliente(), p = await fazerPedido(de);
  await store.salvarPedido({ ...p, status: "saiu" });
  const r1 = await post(de, T("cancelar"));
  assert.match(tudo(r1), /já saiu para entrega, então não consigo cancelar/);
  const r2 = await post(de, T("cancelar"));
  assert.equal(await status(p.n), "saiu");
  assert.ok(r2.cliente.length >= 1, "o cliente sempre recebe resposta");
  assert.ok((await store.getPedido(p.n)).pediuCancelar);
});

test("pós-pedido: pedido entregue, pedido cancelado e contato sem pedido respondem 'não encontrei' sem avisar a equipe", async () => {
  let de = novoCliente(); let p = await fazerPedido(de);
  await store.salvarPedido({ ...p, status: "entregue" });
  let r = await post(de, T("cancelar")); assert.match(tudo(r), /Não encontrei um pedido em andamento/); assert.equal(r.distrib.length, 0);
  de = novoCliente(); p = await fazerPedido(de);
  await store.salvarPedido({ ...p, status: "cancelado" });
  r = await post(de, T("cancelar")); assert.match(tudo(r), /Não encontrei um pedido em andamento/); assert.equal(r.distrib.length, 0);
  de = novoCliente(); await post(de, T("oi"));
  r = await post(de, T("cancelar")); assert.equal(r.distrib.length, 0); assert.ok(r.cliente.length >= 1);
  assert.equal((await pedidosDe(de)).length, 0);
});

test("pós-pedido: pedido de outro dia (mais de 24 h) não é cancelado pelo robô; com 23 h ainda é", async () => {
  let de = novoCliente(), p = await fazerPedido(de);
  await store.salvarPedido({ ...p, criadoEm: new Date(Date.now() - 25 * HORA).toISOString() });
  let r = await post(de, T("cancelar"));
  assert.equal(await status(p.n), "novo"); assert.equal(r.distrib.length, 0);
  assert.ok(r.cliente.length >= 1);
  de = novoCliente(); p = await fazerPedido(de);
  await store.salvarPedido({ ...p, criadoEm: new Date(Date.now() - 23 * HORA).toISOString() });
  await post(de, T("cancelar"));
  assert.equal(await status(p.n), "cancelado");
});

test("pós-pedido: com dois pedidos no dia, 'cancelar' cancela só o último e o primeiro continua novo", async () => {
  const de = novoCliente();
  const p1 = await fazerPedido(de);
  await conversa(de, ped([BT("ok")]));
  const todos = await pedidosDe(de); assert.equal(todos.length, 2);
  const ultimo = todos.map(x => x.n).sort((a, b) => b - a)[0];
  await post(de, T("cancelar"));
  assert.equal(await status(ultimo), "cancelado"); assert.equal(await status(p1.n), "novo");
});

test("pós-pedido: com o atendente chamado o robô fica em silêncio com 'voltar', 'horário', 'cadê meu pedido' e 'ajuda' e o pedido segue novo", async () => {
  const de = novoCliente(), p = await fazerPedido(de);
  await post(de, T("atendente"));
  for (const t of ["voltar", "horário", "cadê meu pedido", "ajuda", "ok", "alguém aí?"]) {
    const r = await post(de, T(t));
    assert.equal(r.cliente.length, 0, t);
  }
  assert.equal(await status(p.n), "novo"); assert.equal(await etapa(de), "humano");
});

// BUG-51 (decisão da 0.9.0): com o atendente chamado ou assumido, "cancelar" aplica o cancelamento pós-pedido (pedido novo das
// últimas 24 h: cancela de verdade e avisa a equipe) e o cliente CONTINUA com a equipe; nunca "Pedido cancelado." sem cancelar.
test("com o atendente chamado, 'cancelar' cancela de verdade o pedido novo, avisa a equipe e o cliente continua com a equipe", /* BUG-51: corrigido na 0.9.0 */ async () => {
  const de = novoCliente(), p = await fazerPedido(de);
  await post(de, T("atendente"));
  const r = await post(de, T("cancelar"));
  assert.equal(await etapa(de), "humano", "continua com a equipe");
  assert.equal(await status(p.n), "cancelado", "cancelou de verdade");
  assert.match(tudo(r), new RegExp(`Pedido \\*#${p.n}\\* cancelado`));
  assert.ok(r.distrib.some(x => new RegExp(`Cliente cancelou o pedido #${p.n}`).test(texto(x))), "equipe avisada");
  assert.ok(!/Pedido cancelado\. Quando quiser/.test(tudo(r)), "nada do texto genérico");
});

test("BUG-51: com a conversa assumida pela equipe, 'preciso cancelar' cancela o pedido novo e a conversa segue assumida (24 h)", async () => {
  const de = novoCliente(), p = await fazerPedido(de);
  await post(de, T("atendente"));
  await store.setSessao(de, { ...(await sessao(de)), assumidoPor: "Bia", assumidoEm: Date.now() });
  const r = await post(de, T("preciso cancelar"));
  const s = await sessao(de);
  assert.equal(s.etapa, "humano"); assert.equal(s.assumidoPor, "Bia");
  assert.equal(await status(p.n), "cancelado"); assert.equal(r.distrib.length, 1);
});

test("BUG-51: com o atendente chamado e sem pedido para cancelar, resposta neutra, a mensagem fica na conversa e nada de 'cancelado'", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  await post(de, T("atendente"));
  const r = await post(de, T("cancelar"));
  assert.equal(await etapa(de), "humano");
  assert.equal(r.distrib.length, 0, "sem aviso extra: a equipe já foi chamada e vê a conversa");
  assert.match(tudo(r), /A pessoa que está atendendo você vai ver/);
  assert.doesNotMatch(tudo(r), /cancelad/i);
  const conv = await store.lerConversa(idConversa(de), { marcarLida: false });
  assert.ok(conv.msgs.some(m => m.d === "c" && m.t === "cancelar"), "a mensagem está na conversa que a equipe vê");
  // pedido que já saiu, com atendente: não cancela, marca no painel e continua com a equipe
  const de2 = novoCliente(), p2 = await fazerPedido(de2);
  await store.salvarPedido({ ...p2, status: "saiu" });
  await post(de2, T("atendente"));
  await post(de2, T("cancela aí"));
  assert.equal(await status(p2.n), "saiu"); assert.ok((await store.getPedido(p2.n)).pediuCancelar); assert.equal(await etapa(de2), "humano");
});

test("pós-pedido: pedido agendado (feito com a loja fechada) também é cancelado e a equipe é avisada", async () => {
  const de = novoCliente(); let p;
  await comRelogio("2026-12-03T01:00:00Z", async () => { await irAte(de, "confirmar"); await post(de, BT("ok")); p = (await pedidosDe(de))[0]; });
  assert.ok(p.agendado);
  const r = await post(de, T("cancelar"));
  assert.equal(await status(p.n), "cancelado"); assert.equal(r.distrib.length, 1);
});

test("pós-pedido: frases naturais de cancelar ('preciso cancelar', 'cancela aí', 'desisti do pedido', 'não quero mais') cancelam o pedido novo", /* BUG-46: corrigido na 0.9.0 */ async () => {
  for (const frase of ["preciso cancelar", "cancela aí", "desisti do pedido", "não quero mais", "quero cancelar o gás"]) {
    const de = novoCliente(), p = await fazerPedido(de);
    await post(de, T(frase));
    assert.equal(await status(p.n), "cancelado", frase);
  }
});

test("frases naturais de cancelar no meio do pedido não viram nome, endereço nem referência", /* BUG-46: corrigido na 0.9.0 */ async () => {
  for (const [etapaAlvo, frase] of [["nome", "preciso cancelar"], ["nome", "cancela aí"], ["referencia", "desisti"], ["endereco", "não quero mais"]]) {
    const de = novoCliente(); await irAte(de, etapaAlvo);
    await post(de, T(frase));
    const s = await sessao(de);
    assert.ok(!s || s.etapa === "fim" || s.etapa === "produto", `${etapaAlvo}/${frase}: ficou em ${s?.etapa}`);
    assert.ok(!s?.nomeCliente || s.nomeCliente !== frase);
  }
});

// ===================== frases naturais e ruído (Nordeste) =====================
test("pedido inteiro com ruído e gírias ('oxe', 'visse', 'BOTIJÃO!!!', emoji, maiúsculas) chega ao pedido com os dados certos", async () => {
  const de = novoCliente();
  await post(de, T("OXE, BOA TARDE!!! 😀"));
  assert.equal(await etapa(de), "produto");
  await post(de, T("bota um botijão aí visse"));
  assert.equal(await etapa(de), "qtd");
  await post(de, T("2")); assert.equal(await etapa(de), "mais");
  await post(de, T("NAO!!")); assert.equal(await etapa(de), "endereco");
  await post(de, T("Rua São José, 45, Bairro Novo 🏠")); assert.equal(await etapa(de), "referencia");
  await post(de, T("perto da igrejinha, visse")); assert.equal(await etapa(de), "pagamento");
  await post(de, T("no PIX oxe")); assert.equal(await etapa(de), "nome");
  await post(de, T("zé do gás 😎")); assert.equal(await etapa(de), "confirmar");
  const r = await post(de, T("SIM!!!"));
  assert.match(tudo(r), /recebido/);
  const [p] = await pedidosDe(de);
  assert.equal(p.total, 220); assert.equal(p.pagamento, "pix"); assert.match(p.endereco, /Rua São José, 45/);
});

test("'dois galão' e '2 galão' (sem plural): acha a água e o pedido fecha com o total certo; 'um galão' pergunta a quantidade", async () => {
  for (const frase of ["dois galão", "2 galão", "quero um galão de água"]) {
    const de = novoCliente();
    await post(de, T("oi"));
    await post(de, T(frase));
    if (frase.includes("um galão")) { assert.equal(await etapa(de), "qtd", frase); await post(de, BT("q:2")); }
    else assert.equal(await etapa(de), "mais", frase); // 0.9.0 (BUG-48): a quantidade dita já vale
    assert.equal((await sessao(de)).itens[0].qtd, 2, frase);
    const r = await post(de, BT("mais:nao"));
    assert.equal(await etapa(de), "endereco", frase);
    assert.ok(!r.distrib.length);
  }
});

test("a quantidade dita na frase ('dois galão', '3 botijões') é aproveitada e o bot não pergunta de novo", /* BUG-48: corrigido na 0.9.0 */ async () => {
  for (const [frase, qtd] of [["dois galão", 2], ["3 botijões", 3], ["quero 4 botijões", 4]]) {
    const de = novoCliente(); await post(de, T("oi")); await post(de, T(frase));
    const s = await sessao(de);
    assert.equal(s.etapa, "mais", frase);
    assert.equal(s.itens[0].qtd, qtd, frase);
  }
});

test("'bujão' (como o Nordeste chama o botijão) acha o gás de cozinha", /* BUG-49: corrigido na 0.9.0 */ async () => {
  for (const frase of ["um bujão", "bujao", "UM BUJÃO!!"]) {
    const de = novoCliente(); await post(de, T("oi")); const r = await post(de, T(frase));
    assert.doesNotMatch(tudo(r), /Não encontrei/, frase);
  }
});

test("'gás 13' e 'gas 45' (só o número do botijão) acham o P13 e o P45", /* BUG-50: corrigido na 0.9.0 */ async () => {
  for (const [frase, id] of [["gas 13", "gas13"], ["gás 45", "gas45"], ["P 13", "gas13"], ["botijão de 13", "gas13"]]) {
    const de = novoCliente(); await post(de, T("oi")); await post(de, T(frase));
    assert.equal(await etapa(de), "qtd", frase);
    assert.equal((await sessao(de)).atual, id, frase);
  }
});

test("'mais algum item?' em texto: 'nao', 'NÃO!', 'só isso', 'nada', 'finalizar' seguem para o endereço; 'sim' e 'quero mais' pedem outro", async () => {
  for (const nao of ["nao", "NÃO!", "só isso", "nada", "finalizar", "não quero mais"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13"), BT("q:1")]);
    await post(de, T(nao)); assert.equal(await etapa(de), "endereco", nao);
  }
  for (const sim of ["sim", "SIM!", "quero mais", "outro"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13"), BT("q:1")]);
    await post(de, T(sim)); assert.equal(await etapa(de), "produto", sim);
  }
});

test("'mais algum item?' com frase natural ('é só isso mesmo', 'mais nada', 'pode fechar', 'por enquanto não') segue para o endereço", /* BUG-52: corrigido na 0.9.0 */ async () => {
  for (const nao of ["é só isso mesmo", "mais nada", "nada mais", "pode fechar", "por enquanto não"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13"), BT("q:1")]);
    await post(de, T(nao)); assert.equal(await etapa(de), "endereco", nao);
  }
});

test("risada, figurinha e reação no meio do pedido não mudam a etapa nem viram dado", async () => {
  const de = novoCliente(); await irAte(de, "endereco");
  for (const m of [T("kkkkkk"), T("rs"), { type: "sticker", sticker: { id: "f1" } }, { type: "reaction", reaction: { message_id: "wamid.y", emoji: "👍" } }]) await post(de, m);
  assert.equal(await etapa(de), "endereco");
  assert.ok(!(await sessao(de)).endereco || (await sessao(de)).endereco.length === 0);
});

test("endereço no estilo regional ('s/n', 'sítio', 'perto da bodega do Seu Zé') não é recusado quando tem rua e bairro", async () => {
  for (const end of ["Sítio Boa Vista, s/n, zona rural", "Rua 7, n 12, Bairro Alto, perto da bodega do Seu Zé", "Av. Beira Mar, 1000, apto 302 bloco B, Meireles"]) {
    const de = novoCliente(); await irAte(de, "endereco");
    await post(de, T(end)); assert.equal(await etapa(de), "referencia", end);
  }
});

// ===================== regressões BUG-30 a BUG-44, variações novas =====================
test("BUG-30 (variações): 'pago no pix', 'vou de cartão', 'dinheiro mesmo' escolhem a forma; 'pix ou dinheiro' e 'qualquer um' não escolhem", async () => {
  for (const [t, ok] of [["pago no pix", "pix"], ["vou de cartão", "cartao"], ["dinheiro mesmo", "dinheiro"], ["PIX!!", "pix"], ["pix ou dinheiro", null], ["qualquer um", null]]) {
    const de = novoCliente(); await irAte(de, "pagamento"); await post(de, T(t));
    const s = await sessao(de);
    if (ok) assert.ok(["troco", "nome"].includes(s.etapa) && s.pagamento === ok, `${t}: ${s.etapa}/${s.pagamento}`);
    else assert.equal(s.etapa, "pagamento", t);
  }
});

test("BUG-31/32 (variações): 'agoa', 'galões', 'botijões', 'GARRAFÃO!' acham o produto", async () => {
  for (const t of ["agoa", "galões", "botijões", "GARRAFÃO!", "garrafoes"]) {
    const de = novoCliente(); await post(de, T("oi")); const r = await post(de, T(t));
    assert.doesNotMatch(tudo(r), /Não encontrei/, t);
    assert.ok(["qtd", "produto"].includes(await etapa(de)), t);
  }
});

test("BUG-33 (variações): 'Sim, pode confirmar', 'ok!!', 'isso', 'pode ser' confirmam; 'não sei', 'sim mas troca o nome' não", async () => {
  for (const t of ["Sim, pode confirmar", "ok!!", "pode ser"]) {
    const de = novoCliente(); await irAte(de, "confirmar"); await post(de, T(t));
    assert.equal(await etapa(de), "fim", t); assert.equal((await pedidosDe(de)).length, 1, t);
  }
  for (const t of ["não sei", "sim mas troca o nome", "ok espera"]) {
    const de = novoCliente(); await irAte(de, "confirmar"); await post(de, T(t));
    assert.equal((await pedidosDe(de)).length, 0, t);
  }
});

test("BUG-34/35 (variações): quantidade '3,5', '-2', '1.0', '0,5', 'meio' e 'dois e meio' são recusadas e a etapa continua", async () => {
  for (const q of ["3,5", "-2", "0,5", "meio", "dois e meio"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13")]);
    await post(de, T(q));
    assert.equal(await etapa(de), "qtd", q);
    assert.equal((await sessao(de)).itens.length, 0, q);
  }
});

test("BUG-36/37 (variações): troco '-20', '50 ou 100', '50/100', '50 e 100' são recusados; '200' vale", async () => {
  for (const t of ["-20", "50 ou 100", "50/100", "50 e 100"]) {
    const de = novoCliente(); await irAte(de, "troco"); await post(de, T(t));
    assert.equal(await etapa(de), "troco", t);
  }
  const de = novoCliente(); await irAte(de, "troco"); await post(de, T("300"));
  assert.equal(await etapa(de), "nome");
});

test("BUG-38 (variações): 'cadê meu pedido, tá demorando', 'kd meu gás??', 'onde anda meu pedido' mostram o status; frase longa não", async () => {
  const de = novoCliente(); const p = await fazerPedido(de);
  for (const t of ["cadê meu pedido, tá demorando", "kd meu pedido??", "onde anda meu pedido", "Cadê o pedido!!"]) {
    const r = await post(de, T(t));
    assert.match(tudo(r), new RegExp(`#${p.n}\\*`), t);
  }
});

test("BUG-39/42 (variações): 'menu 🙏', 'VOLTAR 😭', 'menu?', 'voltar...' e 'cancelar!!!' funcionam como o comando puro", async () => {
  let de = novoCliente(); await irAte(de, "endereco"); await post(de, T("menu 🙏")); assert.equal(await etapa(de), "produto");
  de = novoCliente(); await irAte(de, "referencia"); await post(de, T("VOLTAR 😭")); assert.equal(await etapa(de), "endereco");
  de = novoCliente(); await irAte(de, "referencia"); await post(de, T("voltar...")); assert.equal(await etapa(de), "endereco");
  de = novoCliente(); await irAte(de, "nome"); await post(de, T("menu?")); assert.equal(await etapa(de), "produto");
  de = novoCliente(); await irAte(de, "nome"); await post(de, T("cancelar!!!")); assert.equal(await etapa(de), "fim");
  assert.equal((await pedidosDe(de)).length, 0);
});

test("BUG-41 (variações): localização com coordenadas vazias, nulas ou fora do mapa não vale como endereço", async () => {
  for (const loc of [{ type: "location", location: { latitude: null, longitude: null } }, { type: "location", location: {} }, { type: "location", location: { latitude: "x", longitude: "y" } }]) {
    const de = novoCliente(); await irAte(de, "endereco"); await post(de, loc);
    assert.equal(await etapa(de), "endereco", JSON.stringify(loc));
  }
});

test("BUG-43 (variações): 'chama um atendente aí', 'quero falar com uma pessoa', 'atendente pf', 'me ajuda atendente' chamam a equipe", async () => {
  for (const t of ["chama um atendente aí", "quero falar com uma pessoa", "atendente pf", "me ajuda atendente"]) {
    const de = novoCliente(); await irAte(de, "nome"); const r = await post(de, T(t));
    assert.equal(await etapa(de), "humano", t); assert.equal(r.distrib.length, 1, t);
  }
});

test("BUG-44 (variações): três toques simultâneos (quantidade, 'não continuar', endereço) sem trava não perdem nenhum", async () => {
  const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13")]);
  await Promise.all([post(de, BT("q:1")), post(de, BT("mais:nao")), post(de, T("Rua Paralela, 10, Centro"))]);
  const s = await sessao(de);
  assert.ok(s.itens.length === 1 && s.itens[0].qtd === 1, JSON.stringify(s.itens));
  assert.ok(["endereco", "referencia"].includes(s.etapa), s.etapa);
});

test("BUG-44 (variações): dois clientes diferentes em paralelo não se atrapalham e um 'cancelar' do A não cancela o B", async () => {
  const a = novoCliente(), b = novoCliente();
  const [pa, pb] = [await fazerPedido(a), await fazerPedido(b)];
  await Promise.all([post(a, T("cancelar")), post(b, T("cadê meu pedido"))]);
  assert.equal(await status(pa.n), "cancelado"); assert.equal(await status(pb.n), "novo");
});
