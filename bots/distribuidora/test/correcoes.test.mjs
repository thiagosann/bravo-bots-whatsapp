// Rodada de correções do QA (docs/testes/distribuidora.md §4): BUG-01 a BUG-20. Cada teste falha sem a correção.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pn, fluxo, clientes, cfg, store, diag, enviados, tempo, ABERTO, DISTRIB, novoCliente, post, conversa, irAte, pedidosDe, texto, opcoes,
  T, BT, L, LOC,
} from "./ajuda.mjs";

const HOST = "https://bot.teste", PAINEL = HOST + "/painel/distribuidora-teste";
const AUTH = { authorization: "Basic " + Buffer.from("x:s3nha").toString("base64") };
const painel = async (q = "") => { const r = await pn.GET(new Request(PAINEL + q, { headers: AUTH })); return { status: r.status, h: await r.text() }; };
const mudar = (p, status) => pn.POST(new Request(PAINEL, { method: "POST", headers: { ...AUTH, origin: HOST, "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ n: p.n, status, dia: p.dia, csrf: pn.tokenCsrf() }).toString() }));
const etapa = async (de) => (await store.getSessao(de))?.etapa;
async function comRelogio(iso, fn) { tempo.relogio.agora = () => new Date(iso); try { return await fn(); } finally { tempo.relogio.agora = () => ABERTO; } }
async function capturarLogs(fn) {
  const logs = []; const orig = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  try { return { r: await fn(), logs }; } finally { [console.log, console.warn, console.error] = orig; }
}

// ---------- BUG-01 ----------
test("BUG-01: Corrigir > Endereço > 'voltar' > [Não, continuar] > [Confirmar] nunca confirma sem endereço", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await conversa(de, [BT("corrigir"), L("cor:endereco")]);
  let r = await post(de, T("voltar"));
  assert.equal(await etapa(de), "corrigir", "'voltar' na correção volta à lista do Corrigir");
  assert.equal((await store.getSessao(de)).endereco, "Rua das Flores, 123, Centro", "endereço antigo mantido");
  await post(de, BT("mais:nao"));                       // botão antigo na conversa
  r = await post(de, BT("ok"));                         // botão Confirmar antigo
  assert.equal((await pedidosDe(de)).length, 0, "Confirmar na lista do Corrigir não cria pedido");
  assert.match(texto(r.cliente[0]), /Confira o pedido[\s\S]*Rua das Flores, 123/);
  r = await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.equal(p.endereco, "Rua das Flores, 123, Centro");
});

test("BUG-01: Corrigir > Pagamento > 'voltar' não perde o troco", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await conversa(de, [BT("corrigir"), L("cor:pagamento"), T("voltar")]);
  let s = await store.getSessao(de);
  assert.equal(s.etapa, "corrigir"); assert.equal(s.troco, 300); assert.equal(s.pagamento, "dinheiro");
  const r = await post(de, T("voltar"));
  assert.match(texto(r.cliente[0]), /troco para R\$ 300,00/);
  await post(de, BT("ok"));
  assert.equal((await pedidosDe(de))[0].troco, 300);
});

test("BUG-01: validação central: sessão sem endereço/localização não mostra resumo nem cria pedido", async () => {
  const de = novoCliente();
  const s = await irAte(de, "confirmar");
  await store.setSessao(de, { ...s, endereco: "", local: null });          // sessão estragada (qualquer caminho)
  let r = await post(de, BT("ok"));
  assert.equal((await pedidosDe(de)).length, 0);
  assert.equal(await etapa(de), "endereco");
  assert.match(texto(r.cliente[0]), /Falta o endereço/);
  // e o caminho "mais algum? não" com correção ligada também não pula para o resumo
  const de2 = novoCliente(); const s2 = await irAte(de2, "confirmar");
  await store.setSessao(de2, { ...s2, etapa: "mais", corrigindo: "itens", endereco: "", local: null });
  r = await post(de2, BT("mais:nao"));
  assert.doesNotMatch(texto(r.cliente.at(-1)), /Confira o pedido/);
  assert.equal(await etapa(de2), "endereco");
  // localização (sem texto) vale como endereço
  await conversa(de2, [LOC, BT("ref:pular")]);
  r = await post(de2, BT("ok"));
  assert.equal((await pedidosDe(de2))[0].mapa.startsWith("https://maps.google.com/"), true);
});

// ---------- BUG-02 ----------
test("BUG-02: troco revalidado depois de Corrigir > Produtos (total maior que o troco)", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");                                       // 2x P13 = R$ 220, troco 300
  let r = await conversa(de, [BT("corrigir"), L("cor:itens"), L("prod:gas45"), T("5"), BT("mais:nao")]);
  assert.equal(await etapa(de), "troco");
  assert.match(texto(r.cliente[0]), /total agora é \*R\$ 2100,00\*/);
  r = await post(de, BT("ok"));
  assert.equal((await pedidosDe(de)).length, 0);
  r = await post(de, T("3000"));
  assert.match(texto(r.cliente[0]), /troco para R\$ 3000,00/);
  await post(de, BT("ok"));
  assert.equal((await pedidosDe(de))[0].troco, 3000);
});

// ---------- BUG-03 ----------
test("BUG-03: equipe sem número: log sem dado pessoal, contador no painel e texto neutro ao cliente", async () => {
  const guardado = process.env.DISTRIBUIDORA_WA;
  process.env.DISTRIBUIDORA_WA = "";
  try {
    const de = novoCliente();
    await irAte(de, "confirmar");
    const { r, logs } = await capturarLogs(() => post(de, BT("ok")));
    assert.match(texto(r.cliente[0]), /recebido/);
    assert.ok(logs.some(l => l.includes('"evento":"equipe_vazia"')));
    assert.ok(!logs.some(l => l.includes(de) || l.includes("Maria")), "log sem telefone/nome");
    const [p] = await pedidosDe(de);
    assert.deepEqual(p.avisoFalhou, ["equipe"]);
    const de2 = novoCliente(); await post(de2, T("oi"));
    const r2 = await post(de2, T("atendente"));
    assert.doesNotMatch(texto(r2.cliente[0]), /chamei|Avisei a nossa equipe/);
    assert.match(texto(r2.cliente[0]), /ficou registrado/);
    assert.ok((await store.contador("equipe_vazia")) >= 2);
    const { h } = await painel();
    assert.match(h, /Nenhum número da equipe configurado/);
  } finally { process.env.DISTRIBUIDORA_WA = guardado; }
});

// ---------- BUG-04 ----------
test("BUG-04: pedido agendado no sábado à noite aparece no painel de domingo (e no de sábado, marcado)", async () => {
  const de = novoCliente();
  let p;
  await comRelogio("2026-12-06T02:50:00Z", async () => {               // sábado 23:50 em Fortaleza
    await conversa(de, [T("oi"), L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua das Flores, 123, Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
    const r = await post(de, BT("ok"));
    assert.match(texto(r.cliente[0]), /a partir das 08:00 \(amanhã\)/);
    [p] = (await store.pedidosDoDia("2026-12-06")).filter(x => x.telefone === de);
  });
  assert.ok(p, "está na lista de domingo");
  assert.equal(p.dia, "2026-12-06"); assert.equal(p.diaPedido, "2026-12-05");
  await comRelogio("2026-12-06T11:30:00Z", async () => {               // domingo 08:30: painel "hoje"
    const { h } = await painel();
    assert.ok(h.includes(`<b>#${p.n}</b>`)); assert.match(h, /feito em 05\/12/);
  });
  const { h } = await painel("?dia=2026-12-05");
  assert.ok(h.includes(`<b>#${p.n}</b>`)); assert.match(h, /agendado para 06\/12/);
  assert.match(h, /agendado\(s\) para outro dia/);
});

// ---------- BUG-05 ----------
test("BUG-05: 'apagar meus dados' com pontuação e outras frases é reconhecido", async () => {
  for (const f of ["Apagar meus dados!", "apagar meus dados.", "excluir minha conta", "LGPD: apagar dados", "esqueça meus dados", "Por favor, remova meus dados pessoais"]) {
    const de = novoCliente(); await post(de, T("oi"));
    const r = await post(de, T(f));
    assert.match(texto(r.cliente[0]), /Quer mesmo apagar seus dados\?/, f);
  }
  const de = novoCliente(); await irAte(de, "referencia");
  await post(de, T("perto da loja de dados"));                       // referência comum não dispara
  assert.equal((await store.getSessao(de)).referencia, "perto da loja de dados");
});

// ---------- BUG-06 ----------
test("BUG-06: apagar com pedido em aberto: avisa, guarda até concluir e anonimiza ao entregar; o resto apaga na hora", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const [antigo] = await pedidosDe(de);
  await store.salvarPedido({ ...antigo, status: "entregue" });
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const aberto = (await pedidosDe(de)).find(p => p.status === "novo");
  await post(de, T("apagar meus dados"));
  const r = await post(de, BT("apagar:sim"));
  assert.match(texto(r.cliente[0]), /1 pedido\(s\) sem nome/);
  assert.match(texto(r.cliente[0]), new RegExp(`pedido em andamento #${aberto.n}[\\s\\S]*apagados logo depois que ele for entregue`));
  assert.equal((await store.getPedido(antigo.n)).telefone, "", "concluído: apagado na hora");
  let p = await store.getPedido(aberto.n);
  assert.equal(p.telefone, de); assert.equal(p.endereco, "Rua das Flores, 123, Centro"); assert.equal(p.apagarAposConcluir, true);
  assert.equal(await store.getSessao(de), null);
  assert.match((await painel()).h, /cliente pediu para apagar os dados/);
  assert.equal((await mudar(p, "saiu")).status, 303);
  assert.equal((await store.getPedido(aberto.n)).telefone, de, "saiu: ainda precisa do endereço");
  const antes = enviados.length;
  assert.equal((await mudar({ ...p, status: "saiu" }, "entregue")).status, 303);
  assert.ok(enviados.slice(antes).some(x => x.body.to === de && /entregue/.test(texto(x.body))), "o cliente recebe o aviso de entregue");
  p = await store.getPedido(aberto.n);
  assert.equal(p.telefone, ""); assert.equal(p.endereco, ""); assert.equal(p.nomeCliente, ""); assert.ok(p.anonimizadoEm); assert.equal(p.apagarAposConcluir, false);
  assert.ok(!diag.chaves().some(k => k.includes(de)), "nenhuma chave com o telefone (o aviso não recria a conversa)");
});

// ---------- BUG-07 ----------
test("BUG-07: erro de Redis no GET da sessão: 500, a marca sai e o reenvio da Meta é respondido", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  let n = 0;
  diag.aoComando = (c, k) => { if (c === "GET" && k.endsWith(`:s:${de}`) && n++ === 0) { const e = new Error("x"); e.code = "redis_simulado"; throw e; } };
  let r;
  try { r = (await capturarLogs(() => post(de, L("prod:gas13"), { id: "wamid.bug07" }))).r; } finally { diag.aoComando = null; }
  assert.equal(r.status, 500); assert.equal(r.cliente.length, 0);
  r = await post(de, L("prod:gas13"), { id: "wamid.bug07" });
  assert.equal(r.status, 200); assert.match(texto(r.cliente[0]), /Quantos\?/);
});

// ---------- BUG-08 / BUG-09 ----------
test("BUG-08: pedido grava nome e preço do item; o painel usa o gravado mesmo depois de mudar o preço", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.deepEqual(p.itens, [{ id: "gas13", qtd: 2, nome: "Gás P13 (13 kg)", preco: 110 }]);
  const prod = cfg.produtos.find(x => x.id === "gas13"), preco = prod.preco;
  prod.preco = 130;
  try {
    const { h } = await painel();
    const card = h.slice(h.indexOf(`<b>#${p.n}</b>`)).split("</article>")[0];
    assert.match(card, /2x Gás P13 \(13 kg\) — R\$ 220,00/); assert.doesNotMatch(card, /260,00/);
  } finally { prod.preco = preco; }
});

test("BUG-09: taxa de entrega no resumo, no aviso à equipe e no painel", async () => {
  cfg.entrega.taxa = 5;
  try {
    const de = novoCliente();
    await conversa(de, [T("oi"), L("prod:gas13"), BT("q:2"), BT("mais:nao"), T("Rua das Flores, 123, Centro"), BT("ref:pular"), BT("pag:pix")]);
    let r = await post(de, BT("nome:ok"));
    assert.match(texto(r.cliente[0]), /2x Gás P13 \(13 kg\) — R\$ 220,00\n• Entrega — R\$ 5,00\n\*Total: R\$ 225,00\*/);
    r = await post(de, BT("ok"));
    assert.match(texto(r.distrib[0]), /• Entrega — R\$ 5,00\n\*Total: R\$ 225,00\*/);
    const [p] = await pedidosDe(de);
    assert.equal(p.taxa, 5); assert.equal(p.subtotal, 220); assert.equal(p.total, 225);
    cfg.entrega.taxa = 7; // muda depois: o painel mostra a taxa gravada
    const { h } = await painel();
    const card = h.slice(h.indexOf(`<b>#${p.n}</b>`)).split("</article>")[0];
    assert.match(card, /Entrega — R\$ 5,00/);
  } finally { cfg.entrega.taxa = 0; }
});

// ---------- BUG-10 ----------
test("BUG-10: ?dia= com data impossível não dá erro (abre o dia de hoje)", async () => {
  for (const d of ["2026-13-45", "2026-02-30", "0000-00-00"]) {
    const { status, h } = await painel("?dia=" + d);
    assert.equal(status, 200, d); assert.match(h, /pedidos de 02\/12\/2026/, d);
  }
});

// ---------- BUG-11 / N-8 ----------
test("BUG-11/N-8: limites de texto livre (endereço 200, referência 120, nome 60, troco 20) e resumo sempre com pagamento e nome", async () => {
  const de = novoCliente(); await irAte(de, "endereco");
  let r = await post(de, T("Rua " + "muito comprida ".repeat(90) + ", 1"));
  assert.match(texto(r.cliente[0]), /longo demais \(máximo 200/); assert.equal(await etapa(de), "endereco");
  await post(de, T("Rua das Flores, 123, Centro"));
  r = await post(de, T("x".repeat(121)));
  assert.match(texto(r.cliente[0]), /máximo 120/); assert.equal(await etapa(de), "referencia");
  await conversa(de, [BT("ref:pular"), BT("pag:dinheiro")]);
  r = await post(de, T("troco para trezentos reais por favor"));
  assert.match(texto(r.cliente[0]), /só o valor/); assert.equal(await etapa(de), "troco");
  await post(de, T("300"));
  r = await post(de, T("Maria " + "da Silva ".repeat(8)));
  assert.match(texto(r.cliente[0]), /máximo 60/); assert.equal(await etapa(de), "nome");
  // resumo grande demais (muitos itens) resume os itens e mantém pagamento e nome
  const s = { etapa: "nome", itens: cfg.produtos.map(p => ({ id: p.id, qtd: 20 })), endereco: "R".repeat(200), referencia: "x".repeat(120), pagamento: "dinheiro", troco: 99999, nomeCliente: "N".repeat(60) };
  const big = { ...cfg, produtos: Array.from({ length: 14 }, (_, i) => ({ id: "p" + i, nome: "Produto de nome comprido " + i, preco: 1234.5 })) };
  const res = fluxo.resumo({ ...s, itens: big.produtos.map(p => ({ id: p.id, qtd: 20 })) }, big);
  assert.ok(res.length <= 1024, String(res.length)); assert.match(res, /💳 Dinheiro/); assert.match(res, /👤 N{60}/);
  // aviso à equipe sem prévia de link
  const de2 = novoCliente(); await irAte(de2, "confirmar");
  r = await post(de2, BT("ok"));
  assert.equal(r.distrib[0].text.preview_url, false);
});

// ---------- BUG-12 / BUG-13 ----------
test("BUG-12: número solto no passo do produto não escolhe produto", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  for (const n of ["2", "3", "13"]) {
    const r = await post(de, T(n));
    assert.equal(await etapa(de), "produto", n); assert.match(texto(r.cliente[0]), /Primeiro escolha o produto/, n);
  }
});

test("BUG-13: texto livre não vira endereço/nome; horário, ajuda e 'cadê meu pedido' respondem; apelidos e 'não encontrei'", async () => {
  let de = novoCliente(); await irAte(de, "endereco");
  for (const f of ["oi tudo bem", "12345678", "aaaaaaaaaa"]) { await post(de, T(f)); assert.equal(await etapa(de), "endereco", f); }
  let r = await post(de, T("cadê meu pedido?"));
  assert.match(texto(r.cliente[0]), /Não encontrei um pedido recente/); assert.equal(await etapa(de), "endereco");
  assert.equal((await store.getSessao(de)).endereco, undefined);
  r = await post(de, T("Horário?"));
  assert.match(texto(r.cliente[0]), /Horário de atendimento:\nseg a sáb: 07:00–20:00\ndom: 08:00–12:00\nAgora estamos abertos/);
  assert.match(texto(r.cliente[1]), /endereço de entrega/); assert.equal(await etapa(de), "endereco");
  r = await post(de, T("ajuda"));
  assert.match(texto(r.cliente[0]), /\*menu\*.*\*voltar\*/s);
  await conversa(de, [T("Rua das Flores, 123, Centro"), BT("ref:pular"), BT("pag:pix")]);
  for (const f of ["oi", "ajuda", "123"]) { await post(de, T(f)); assert.equal(await etapa(de), "nome", f); }
  await post(de, BT("nome:ok")); await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  r = await post(de, T("Cadê meu pedido"));
  assert.match(texto(r.cliente[0]), new RegExp(`pedido \\*#${p.n}\\*: recebido`));
  // apelidos e frase
  de = novoCliente(); await post(de, T("oi"));
  r = await post(de, T("quero um botijão de gás"));
  assert.equal((await store.getSessao(de)).atual, "gas13");
  de = novoCliente(); await post(de, T("oi"));
  r = await post(de, T("pizza"));
  assert.match(texto(r.cliente[0]), /Não encontrei "pizza"/);
});

// ---------- BUG-14 ----------
test("BUG-14: troco: valor limpo em número; '1.000' = mil; igual ao total recusado; total arredondado em centavos", async () => {
  const { valorTroco, total } = fluxo;
  assert.equal(valorTroco("troco p/ 300"), 300); assert.equal(valorTroco("1.000"), 1000); assert.equal(valorTroco("1.000,50"), 1000.5);
  assert.equal(valorTroco("r$ 250,00"), 250); assert.equal(valorTroco("30,30"), 30.3); assert.ok(Number.isNaN(valorTroco("sem valor")));
  const c = { ...cfg, produtos: [{ id: "x", nome: "X", preco: 10.1 }], entrega: { taxa: 0 } };
  assert.equal(total({ itens: [{ id: "x", qtd: 3 }] }, c), 30.3);
  const de = novoCliente(); await irAte(de, "troco");                 // total R$ 220
  let r = await post(de, T("220"));
  assert.match(texto(r.cliente[0]), /valor exato do total/); assert.equal(await etapa(de), "troco");
  await post(de, T("troco p/ 1.000"));
  assert.equal((await store.getSessao(de)).troco, 1000);
  r = await post(de, BT("nome:ok"));
  assert.match(texto(r.cliente[0]), /troco para R\$ 1000,00/);
});

// ---------- BUG-15 ----------
test("BUG-15: horário sem nenhum dia é recusado na validação", () => {
  for (const semana of [{}, { seg: [] }, undefined]) {
    const erros = clientes.validarCliente({ ...structuredClone(cfg), horario: { semana } });
    assert.ok(erros.some(e => e.includes("horario.semana")), JSON.stringify(semana));
  }
  assert.deepEqual(clientes.validarCliente(cfg), []);
});

// ---------- BUG-16 ----------
test("BUG-16: /painel/<slug com maiúscula ou '_'> não cai no cliente padrão (401 igual a inexistente)", async () => {
  for (const c of ["/painel/Distribuidora-Teste", "/painel/loja_b"]) {
    const r = await pn.GET(new Request(HOST + c, { headers: AUTH }));
    assert.equal(r.status, 401, c); assert.equal(r.headers.get("location"), null);
  }
});

// ---------- BUG-17 ----------
test("BUG-17: fechado e sem agendamento: 'menu' apaga a sessão antiga", async () => {
  cfg.horario.aceitarAgendado = false;
  try {
    const de = novoCliente(); await irAte(de, "endereco");
    await comRelogio("2026-12-03T01:00:00Z", async () => {
      const r = await post(de, T("menu"));
      assert.match(texto(r.cliente[0]), /Estamos fechados/);
      assert.equal(await store.getSessao(de), null);
    });
  } finally { cfg.horario.aceitarAgendado = true; }
});

// ---------- BUG-18 ----------
test("BUG-18: 'apagar meus dados' + [Não] no meio do pedido volta ao carrinho", async () => {
  const de = novoCliente(); const s = await irAte(de, "pagamento");
  await post(de, T("apagar meus dados"));
  const r = await post(de, BT("apagar:nao"));
  assert.match(texto(r.cliente[0]), /nada foi apagado/); assert.match(texto(r.cliente[1]), /Como vai pagar/);
  const n = await store.getSessao(de);
  assert.equal(n.etapa, "pagamento"); assert.deepEqual(n.itens, s.itens); assert.equal(n.endereco, s.endereco);
});

// ---------- BUG-19 / BUG-20 ----------
test("BUG-19: item da lista tocado na quantidade ou em 'mais algum' troca/adiciona o produto", async () => {
  const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13")]);
  let r = await post(de, L("prod:agua20"));
  assert.match(texto(r.cliente[0]), /Água 20 L/); assert.equal((await store.getSessao(de)).atual, "agua20");
  await post(de, BT("q:2"));
  r = await post(de, L("prod:agua10"));
  assert.equal(await etapa(de), "qtd"); assert.match(texto(r.cliente[0]), /Água 10 L/);
});

test("BUG-20: 'voltar' até o produto e escolher outro não mantém o item antigo", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), L("prod:gas13"), BT("q:2"), T("voltar"), T("voltar"), L("prod:agua20"), BT("q:1")]);
  assert.deepEqual((await store.getSessao(de)).itens, [{ id: "agua20", qtd: 1 }]);
});
