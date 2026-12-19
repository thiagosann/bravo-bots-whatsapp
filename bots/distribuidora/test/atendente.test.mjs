// Tela do atendente (/painel/<slug>/atendente): fila em ordem de urgência, ações com senha e CSRF, escape, isolamento,
// custo no Redis. A demonstração (/demo/...) tem testes próprios em test/demo.test.mjs (aqui só o básico do pedido do Thiago).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pn, clientes, cfg, store, diag, enviados, tempo, ABERTO, novoCliente, post, irAte, T, BT } from "./ajuda.mjs";

const at = await import("../api/atendente.js");
const cv = await import("../api/conversas.js");
const demo = await import("../api/demo.js");
const { idConversa } = await import("../lib/store.js");
const { montarFila, ORDEM_GRUPOS } = await import("../lib/fila.js");
const { htmlAtendente, jsonNaPagina, rotulosStatus, ROTAS_DEMO } = await import("../lib/telas.js");

const HOST = "https://bot.teste", BASE = HOST + "/painel/distribuidora-teste/atendente";
const basic = (usuario, senha) => ({ authorization: "Basic " + Buffer.from(`${usuario}:${senha}`).toString("base64") });
const AUTH = basic("Ana", "s3nha");
const get = (caminho = "", headers = AUTH, base = BASE) => at.GET(new Request(base + caminho, { headers }));
const fila = async () => { const r = await get("/fila"); assert.equal(r.status, 200); return r.json(); };
const acao = (campos, headers = { ...AUTH, origin: HOST }, base = BASE) => at.POST(new Request(base + "/acao", {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(campos).toString(),
}));
const csrf = () => pn.tokenCsrf();
async function pedidoDe(de) { await irAte(de, "confirmar"); await post(de, BT("ok")); return (await store.pedidosDoDia(store.hoje())).find(p => p.telefone === de); }
const R = rotulosStatus(cfg);

// ---------- fila ----------
test("fila em ordem: pediu atendente → assumida → pedidos novos → saíram; quem espera mais vem antes", async () => {
  const pedNovo1 = await pedidoDe(novoCliente());
  tempo.relogio.agora = () => new Date(ABERTO.getTime() + 60e3);
  const pedNovo2 = await pedidoDe(novoCliente());
  const pedSaiu = await pedidoDe(novoCliente());
  tempo.relogio.agora = () => ABERTO;
  assert.equal((await acao({ csrf: csrf(), n: pedSaiu.n, status: "saiu" })).status, 200);
  const pede = novoCliente(); await post(pede, T("oi")); await post(pede, T("atendente"));
  assert.equal((await store.getSessao(pede)).etapa, "humano");
  const assumida = novoCliente(); await post(assumida, T("oi")); await post(assumida, T("atendente"));
  const r = await cv.POST(new Request(HOST + "/painel/distribuidora-teste/conversas/acao", { method: "POST",
    headers: { ...AUTH, origin: HOST, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: csrf(), id: idConversa(assumida), acao: "assumir" }).toString() }));
  assert.equal(r.status, 200);

  const f = (await fila()).fila;
  const grupos = f.map(x => x.grupo);
  assert.deepEqual(grupos, [...grupos].sort((a, b) => ORDEM_GRUPOS.indexOf(a) - ORDEM_GRUPOS.indexOf(b)), "grupos em ordem de urgência");
  const pos = (pred) => f.findIndex(pred);
  const iPede = pos(x => x.id === idConversa(pede)), iAss = pos(x => x.id === idConversa(assumida));
  const iN1 = pos(x => x.n === pedNovo1.n), iN2 = pos(x => x.n === pedNovo2.n), iS = pos(x => x.n === pedSaiu.n);
  assert.ok(iPede >= 0 && iAss >= 0 && iN1 >= 0 && iN2 >= 0 && iS >= 0, JSON.stringify(f.map(x => x.n || x.id)));
  assert.ok(iPede < iAss && iAss < iN1 && iN1 < iN2 && iN2 < iS, `ordem: ${[iPede, iAss, iN1, iN2, iS]}`);
  assert.equal(f[iPede].grupo, "atendente"); assert.equal(f[iAss].grupo, "assumida"); assert.equal(f[iAss].assumidoPor, "Ana");
  // cartão com o essencial e sem telefone completo
  const c = f[iN1];
  assert.equal(c.itens, "2x Gás P13 (13 kg)"); assert.equal(c.total, "R$ 220,00"); assert.equal(c.pagamento, "Dinheiro");
  assert.equal(c.endereco, "Rua das Flores, 123, Centro"); assert.equal(c.nome, "Maria Teste"); assert.equal(c.conversa, idConversa(pedNovo1.telefone));
  assert.ok(c.desde > 0);
  assert.equal(f[iS].rotulo, R.saiu);
  const txt = JSON.stringify(f);
  for (const tel of [pede, assumida, pedNovo1.telefone, pedSaiu.telefone]) assert.ok(!txt.includes(tel), "fila sem telefone completo");
  assert.match(f[iPede].tel, /•••••/);
  // entregue e cancelado não entram
  assert.equal((await acao({ csrf: csrf(), n: pedSaiu.n, status: "entregue" })).status, 200);
  assert.ok(!(await fila()).fila.some(x => x.n === pedSaiu.n));
});

test("montarFila (pura): grupos, desempate por tempo, agendado de outro dia fora (só contado), conversa sem humano fora", () => {
  const dia = "2026-12-02", t = (min) => new Date(Date.UTC(2026, 11, 2, 13, min)).toISOString();
  const p = (n, status, min, extra = {}) => ({ n, status, criadoEm: t(min), telefone: "55880000" + n, nomeCliente: "C" + n, itens: [{ id: "x", qtd: 1, nome: "Item", preco: 1 }], total: 1, pagamento: "pix", dia, ...extra });
  const conv = (id, sessao, em) => ({ id, nome: id, tel: "•••", em, ultima: { t: "oi" }, sessao });
  const { fila: f, outrosDias } = montarFila({ dia, cfg, R, idConversaDe: (x) => "id" + x,
    pedidos: [p(1, "saiu", 1, { atualizadoEm: t(30) }), p(2, "saiu", 2, { atualizadoEm: t(10) }), p(3, "novo", 20), p(4, "novo", 5), p(5, "entregue", 0), p(6, "cancelado", 0), p(7, "novo", 0, { dia: "2026-12-03" })],
    conversas: [conv("robo", { etapa: "produto" }, 1), conv("ass", { etapa: "humano", assumidoPor: "Bia", assumidoEm: t(3) }, 50), conv("pede2", { etapa: "humano" }, 9), conv("pede1", { etapa: "humano" }, 4)] });
  assert.deepEqual(f.map(x => x.id || x.n), ["pede1", "pede2", "ass", 4, 3, 2, 1]);
  assert.equal(outrosDias, 1);
  assert.equal(f.find(x => x.n === 4).conversa, "id558800004");
});

// ---------- ações ----------
test("ações: saiu, entregue e cancelar com senha e CSRF; avisa o cliente; transição proibida = 409", async () => {
  const de = novoCliente(), p = await pedidoDe(de);
  const antes = enviados.length;
  assert.equal((await acao({ csrf: csrf(), n: p.n, status: "saiu" })).status, 200);
  assert.equal((await store.getPedido(p.n)).status, "saiu");
  assert.ok(enviados.slice(antes).some(x => x.body.to === de), "cliente avisado de que saiu");
  assert.equal((await acao({ csrf: csrf(), n: p.n, status: "saiu" })).status, 409);
  assert.equal((await acao({ csrf: csrf(), n: p.n, status: "entregue" })).status, 200);
  assert.equal((await store.getPedido(p.n)).status, "entregue");
  assert.equal((await acao({ csrf: csrf(), n: p.n, status: "cancelado" })).status, 409, "entregue não volta");
  const p2 = await pedidoDe(novoCliente());
  assert.equal((await acao({ csrf: csrf(), n: p2.n, status: "cancelado" })).status, 200);
  assert.equal((await store.getPedido(p2.n)).status, "cancelado");
  for (const [n, status] of [["abc", "saiu"], [p2.n, "novo-status"], ["999999", "saiu"]]) {
    const r = await acao({ csrf: csrf(), n, status });
    assert.ok([400, 404].includes(r.status), `${n}/${status} = ${r.status}`);
    assert.ok((await r.json()).erro);
  }
});

test("CSRF: sem token, token errado, outra origem ou cross-site = 403 e nada muda; GET não altera", async () => {
  const p = await pedidoDe(novoCliente());
  for (const [campos, h] of [
    [{ n: p.n, status: "saiu" }, { origin: HOST }],
    [{ n: p.n, status: "saiu", csrf: "1.aaaaaaaaaaaaaaaa.bbbb" }, { origin: HOST }],
    [{ n: p.n, status: "saiu", csrf: csrf() }, { origin: "https://site-malicioso.example" }],
    [{ n: p.n, status: "saiu", csrf: csrf() }, { "sec-fetch-site": "cross-site" }],
  ]) assert.equal((await acao(campos, { ...AUTH, ...h })).status, 403);
  assert.equal((await get("/acao?n=" + p.n + "&status=saiu")).status, 405);
  assert.equal((await store.getPedido(p.n)).status, "novo");
});

test("sem senha ou senha errada = 401 em tudo (tela, estado, fila, ação); slug inexistente e inativo = 401 igual", async () => {
  const p = await pedidoDe(novoCliente());
  for (const h of [{}, basic("x", "errada"), { authorization: "Bearer s3nha" }]) {
    for (const c of ["", "/estado", "/fila"]) { const r = await get(c, h); assert.equal(r.status, 401, c); assert.equal(await r.text(), "Senha necessária"); }
    assert.equal((await acao({ csrf: csrf(), n: p.n, status: "saiu" }, { ...h, origin: HOST })).status, 401);
  }
  assert.equal((await store.getPedido(p.n)).status, "novo");
  const I = { ...structuredClone(cfg), slug: "loja-inativa-at", nome: "Loja Inativa", ativo: false,
    env: { phoneId: "WA_PHONE_ID__LOJA_INATIVA_AT", token: ["WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LOJA_INATIVA_AT", pix: "PIX_CHAVE__LOJA_INATIVA_AT", senhaPainel: "PAINEL_SENHA__LOJA_INATIVA_AT" } };
  clientes.CLIENTES.push(I); process.env.PAINEL_SENHA__LOJA_INATIVA_AT = "senha-inativa";
  try {
    const sem = await get("", {}, HOST + "/painel/nao-existe-xyz/atendente");
    const ina = await get("", basic("x", "senha-inativa"), HOST + "/painel/loja-inativa-at/atendente");
    assert.equal(sem.status, 401); assert.equal(ina.status, 401);
    assert.equal(await sem.text(), await ina.text());
  } finally { clientes.CLIENTES.pop(); delete process.env.PAINEL_SENHA__LOJA_INATIVA_AT; }
});

test("página: CSP com nonce, sem innerHTML, cabeçalhos de segurança, links entre Pedidos, Conversas e Atendente", async () => {
  const r = await get("");
  assert.equal(r.status, 200);
  const h = await r.text(), csp = r.headers.get("content-security-policy");
  const nonce = h.match(/<script nonce="([^"]+)">/)[1];
  assert.ok(csp.includes(`script-src 'nonce-${nonce}'`) && csp.includes("default-src 'none'") && csp.includes("frame-ancestors 'none'"));
  assert.equal(r.headers.get("x-frame-options"), "DENY"); assert.equal(r.headers.get("cache-control"), "no-store");
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(h), "sem innerHTML");
  assert.ok(h.includes(`<a href="/painel/distribuidora-teste">Pedidos</a>`) && h.includes(`<a href="/painel/distribuidora-teste/conversas">Conversas</a>`) && h.includes("<b>Atendente</b>"));
  assert.match(h, /POLL_MS = 30000/); assert.match(h, /document\.hidden && !forcar\) return/); assert.match(h, /Atualização pausada/);
  assert.ok(!h.includes(`id="dados-demo"`) && !h.includes("DEMONSTRAÇÃO"), "tela real não tem a faixa nem dados de demo");
  const hp = await (await pn.GET(new Request(HOST + "/painel/distribuidora-teste", { headers: AUTH }))).text();
  assert.ok(hp.includes(`<a href="/painel/distribuidora-teste/atendente">Atendente</a>`));
  const hc = await (await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas", { headers: AUTH }))).text();
  assert.ok(hc.includes(`<a href="/painel/distribuidora-teste/atendente">Atendente</a>`));
});

test("escape: nome e endereço maliciosos só viajam como texto (JSON) e nunca viram HTML", async () => {
  const MAL = `<img src=x onerror=alert(1)></script><script>x()`; // até 60 caracteres (nome.max)
  const de = novoCliente();
  await irAte(de, "confirmar");
  const s = await store.getSessao(de); await store.setSessao(de, { ...s, nomeCliente: MAL, endereco: MAL });
  await post(de, BT("ok"));
  const it = (await fila()).fila.find(x => x.tipo === "pedido" && x.nome.startsWith("<img"));
  assert.ok(it, "pedido com nome malicioso está na fila");
  assert.ok(it.endereco.startsWith("<img"), "texto cru no JSON (o navegador usa textContent)");
  const h = await (await get("")).text();
  assert.ok(!h.includes("onerror"), "a página não traz dado de cliente");
  // mesma tela com os dados embutidos (como na demo): nada fecha o <script> nem vira tag
  const pag = htmlAtendente({ nome: MAL, fuso: "America/Fortaleza", csrf: "", nonce: "n", rotas: ROTAS_DEMO, conversas: true, R, demo: { v: "x", fila: [it] } });
  assert.ok(!pag.includes("<img") && !pag.includes("</script><script>x()"), "sem tag do cliente na página");
  assert.equal(JSON.parse(jsonNaPagina({ a: MAL })).a, MAL);
  assert.ok(!jsonNaPagina({ a: MAL }).includes("<"));
});

test("isolamento: a fila e as ações do cliente A não enxergam nem mexem no cliente B", async () => {
  const B = { ...structuredClone(cfg), slug: "loja-at-b", nome: "Loja B (teste)",
    env: { phoneId: "WA_PHONE_ID__LOJA_AT_B", token: ["WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LOJA_AT_B", pix: "PIX_CHAVE__LOJA_AT_B", senhaPainel: "PAINEL_SENHA__LOJA_AT_B" } };
  clientes.CLIENTES.push(B);
  Object.assign(process.env, { WA_PHONE_ID__LOJA_AT_B: "4321", EQUIPE_WA__LOJA_AT_B: "5588955550000", PAINEL_SENHA__LOJA_AT_B: "senha-da-loja-b" });
  const stB = clientes.contexto(B).st;
  const pB = await stB.novoPedido({ telefone: "5588900007777", nomeCliente: "Segredo da Loja B", itens: [{ id: "gas13", qtd: 1, nome: "Gás P13 (13 kg)", preco: 110 }], total: 110, pagamento: "pix", endereco: "Rua B" });
  const de = novoCliente(); await post(de, T("oi"), { phoneId: "4321" }); await post(de, T("atendente"), { phoneId: "4321" });
  const BASE_B = HOST + "/painel/loja-at-b/atendente", AUTH_B = basic("x", "senha-da-loja-b");
  const fB = await (await get("/fila", AUTH_B, BASE_B)).json();
  assert.ok(fB.fila.some(x => x.n === pB.n) && fB.fila.some(x => x.id === idConversa(de)), "B vê o que é dele");
  const fA = JSON.stringify(await fila());
  assert.ok(!fA.includes("Segredo da Loja B") && !fA.includes(idConversa(de)), "A não vê nada do B");
  assert.equal((await get("/fila", AUTH, BASE_B)).status, 401, "senha do A não abre o B");
  assert.equal((await get("/fila", AUTH_B)).status, 401, "senha do B não abre o A");
  // A tenta mudar o pedido do B pelo número: age só no próprio banco (prefixo t:<slug>:); o do B não muda
  await acao({ csrf: csrf(), n: pB.n, status: "cancelado" });
  assert.equal((await stB.getPedido(pB.n)).status, "novo");
  // token CSRF do A não vale no B
  const rB = await acao({ csrf: csrf(), n: pB.n, status: "saiu" }, { ...AUTH_B, origin: HOST }, BASE_B);
  assert.equal(rB.status, 403); assert.equal((await stB.getPedido(pB.n)).status, "novo");
  assert.equal((await acao({ csrf: pn.tokenCsrf("loja-at-b"), n: pB.n, status: "saiu" }, { ...AUTH_B, origin: HOST }, BASE_B)).status, 200);
  assert.equal((await stB.getPedido(pB.n)).status, "saiu");
});

test("custo no Redis: atualização automática = 1 comando (MGET das versões); fila = 9 (hoje + 2 dias anteriores); versão muda com pedido e com status", async () => {
  const conta = async (fn) => { const c = []; diag.aoComando = (x) => c.push(x); try { await fn(); } finally { diag.aoComando = null; } return c; };
  await get("/estado");
  assert.deepEqual(await conta(() => get("/estado")), ["MGET"], "senha certa em cache + 1 MGET");
  assert.equal((await conta(() => get("/fila"))).length, 9);
  const v1 = (await (await get("/estado")).json()).v;
  const p = await pedidoDe(novoCliente());
  const v2 = (await (await get("/estado")).json()).v;
  assert.notEqual(v1, v2, "pedido novo muda a versão");
  await acao({ csrf: csrf(), n: p.n, status: "saiu" });
  assert.notEqual((await (await get("/estado")).json()).v, v2, "mudança de status muda a versão");
  assert.deepEqual(await conta(() => store.salvarPedido(p)), ["SET", "SET"], "salvar pedido marca a versão na mesma ida (pipeline)");
});

test("vercel.json: rotas do atendente e da demo", () => {
  const vj = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const r = Object.fromEntries(vj.rewrites.map(x => [x.source, x.destination]));
  assert.equal(r["/painel/:slug/atendente"], "/api/atendente?c=:slug");
  assert.equal(r["/painel/:slug/atendente/:acao"], "/api/atendente?c=:slug&a=:acao");
  assert.equal(r["/demo"], "/api/demo"); assert.equal(r["/demo/:pagina"], "/api/demo?p=:pagina");
  // caminho via rewrite (?c=&a=) chega à mesma checagem de senha
  return at.GET(new Request(HOST + "/api/atendente?c=distribuidora-teste&a=fila")).then(x => assert.equal(x.status, 401));
});

// ---------- demonstração (o básico; o resto em test/demo.test.mjs) ----------
test("demo: 200 sem senha, com a faixa, sem tocar no store; botões não alteram nada", async () => {
  const antes = diag.chaves().length;
  let chamadas = 0; diag.aoComando = () => { chamadas++; throw new Error("a demo não pode usar o store"); };
  try {
    for (const p of ["/demo", "/demo/atendente", "/demo/pedidos", "/demo/conversas"]) {
      const r = demo.GET(new Request(HOST + p));
      assert.equal(r.status, 200, p);
      const h = await r.text();
      assert.ok(h.includes("DEMONSTRAÇÃO — dados fictícios"), p);
      assert.ok(!h.includes("Maria Teste") && !h.includes("Rua das Flores") && !h.includes("distribuidora-teste"), "nenhum dado real");
    }
    assert.equal(demo.POST(new Request(HOST + "/demo/pedidos", { method: "POST", body: "n=101&status=saiu" })).status, 405);
  } finally { diag.aoComando = null; }
  assert.equal(chamadas, 0); assert.equal(diag.chaves().length, antes);
});
