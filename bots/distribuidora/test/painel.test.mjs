import { test } from "node:test";
import assert from "node:assert/strict";
import { pn, store, diag, enviados, meta } from "./ajuda.mjs";

const HOST = "https://bot.teste";
const basic = (usuario, senha) => ({ authorization: "Basic " + Buffer.from(`${usuario}:${senha}`).toString("base64") });
const AUTH = basic("x", "s3nha");
const PAINEL = HOST + "/painel/distribuidora-teste";
const get = (headers = {}, q = "") => pn.GET(new Request(PAINEL + q, { headers }));
const postForm = (campos, headers = {}) => pn.POST(new Request(PAINEL, {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(campos).toString(),
}));
const pedidoTeste = () => store.novoPedido({ telefone: "5588900001111", nomeCliente: "Ana", itens: [{ id: "gas13", qtd: 1 }], total: 110, endereco: "Rua das Flores, 123, Centro", referencia: "", local: null, mapa: "", pagamento: "pix", troco: "" });

test("painel lista os pedidos do dia com senha; recarrega a cada 60 s", async () => {
  const p = await pedidoTeste();
  const r = await get(AUTH);
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.ok(h.includes(`<b>#${p.n}</b>`)); assert.ok(h.includes("Rua das Flores"));
  assert.match(h, /http-equiv="refresh" content="60"/);
  assert.match(h, /name="csrf" value="[0-9a-z]+\.[\w-]{16}\.[\w-]{43}"/);
});

test("painel sem senha ou com senha errada = 401", async () => {
  assert.equal((await get()).status, 401);
  assert.equal((await get(basic("x", "errada"))).status, 401);
  assert.equal((await get({ authorization: "Bearer s3nha" })).status, 401);
  assert.equal((await get({ authorization: "Basic " + Buffer.from("s3nha").toString("base64") })).status, 401);
});

test("senha com ':' funciona (usa tudo após o primeiro ':')", async () => {
  const guardada = process.env.PAINEL_SENHA;
  process.env.PAINEL_SENHA = "ab:cd:ef";
  try {
    assert.equal((await get(basic("qualquer", "ab:cd:ef"))).status, 200);
    assert.equal((await get(basic("", "ab:cd:ef"))).status, 200);
    assert.equal((await get(basic("x", "ab"))).status, 401);
    assert.equal((await get(basic("x", "ab:cd"))).status, 401);
  } finally { process.env.PAINEL_SENHA = guardada; }
});

test("pedidosDoDia usa 1 LRANGE + 1 MGET", async () => {
  await pedidoTeste(); const { dia } = await pedidoTeste();
  const cmds = [];
  diag.aoComando = (c) => cmds.push(c);
  let lista;
  try { lista = await store.pedidosDoDia(dia); } finally { diag.aoComando = null; }
  assert.deepEqual(cmds, ["LRANGE", "MGET"]);
  assert.ok(lista.length >= 2 && lista.every(p => p.n && p.status));
});

test("POST do painel com token CSRF e mesma origem muda o status", async () => {
  const p = await pedidoTeste();
  const r = await postForm({ n: p.n, status: "saiu", dia: p.dia, csrf: pn.tokenCsrf() }, { ...AUTH, origin: HOST });
  assert.equal(r.status, 303); assert.equal(r.headers.get("location"), `/painel/distribuidora-teste?dia=${p.dia}`);
  assert.equal((await store.getPedido(p.n)).status, "saiu");
  const h = await (await get(AUTH)).text();
  assert.ok(h.includes(`class="p saiu"`));
});

test("CSRF: sem token, token errado, outra origem ou cross-site = 403 e nada muda", async () => {
  const p = await pedidoTeste();
  const ok = pn.tokenCsrf();
  const casos = [
    [{ n: p.n, status: "cancelado" }, { origin: HOST }],
    [{ n: p.n, status: "cancelado", csrf: "0".repeat(64) }, { origin: HOST }],
    [{ n: p.n, status: "cancelado", csrf: ok }, { origin: "https://site-malicioso.example" }],
    [{ n: p.n, status: "cancelado", csrf: ok }, { referer: "https://site-malicioso.example/x" }],
    [{ n: p.n, status: "cancelado", csrf: ok }, { "sec-fetch-site": "cross-site" }],
  ];
  for (const [campos, h] of casos) assert.equal((await postForm(campos, { ...AUTH, ...h })).status, 403, JSON.stringify(h) + JSON.stringify(campos));
  assert.equal((await store.getPedido(p.n)).status, "novo");
  // token de outra senha não serve
  const guardada = process.env.PAINEL_SENHA; process.env.PAINEL_SENHA = "outra"; const alheio = pn.tokenCsrf(); process.env.PAINEL_SENHA = guardada;
  assert.equal((await postForm({ n: p.n, status: "cancelado", csrf: alheio }, AUTH)).status, 403);
});

test("POST do painel valida status e mudança permitida; sem senha = 401", async () => {
  const p = await pedidoTeste();
  const csrf = pn.tokenCsrf();
  assert.equal((await postForm({ n: p.n, status: "saiu", csrf })).status, 401);
  assert.equal((await postForm({ n: p.n, status: "hackeado", csrf }, AUTH)).status, 400);
  assert.equal((await postForm({ n: "1 OR 1", status: "saiu", csrf }, AUTH)).status, 400);
  assert.equal((await postForm({ n: "999999", status: "saiu", csrf }, AUTH)).status, 404);
  assert.equal((await postForm({ n: p.n, status: "entregue", csrf }, AUTH)).status, 409, "novo -> entregue pula etapa");
  assert.equal((await store.getPedido(p.n)).status, "novo");
  assert.equal((await postForm({ n: p.n, status: "cancelado", csrf }, AUTH)).status, 303);
  assert.equal((await postForm({ n: p.n, status: "saiu", csrf }, AUTH)).status, 409, "cancelado não volta");
});

// ---------- E. melhorias do painel ----------
const comIp = (ip, h = {}) => ({ ...h, "x-forwarded-for": `${ip}, 10.0.0.1` });

test("limite de tentativas: 10 senhas erradas bloqueiam o IP (429) por 15 min; outro IP segue; acesso sem senha não conta", async () => {
  for (let i = 0; i < 20; i++) assert.equal((await get(comIp("203.0.113.9"))).status, 401, "sem Authorization não conta");
  assert.equal((await get(comIp("203.0.113.9", AUTH))).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await get(comIp("203.0.113.10", basic("x", "errada" + i)))).status, 401);
  const r = await get(comIp("203.0.113.10", AUTH));
  assert.equal(r.status, 429, "bloqueado mesmo com a senha certa"); assert.equal(r.headers.get("retry-after"), "900");
  assert.equal((await postForm({ n: "1", status: "saiu", csrf: pn.tokenCsrf() }, comIp("203.0.113.10", AUTH))).status, 429);
  assert.equal((await get(comIp("203.0.113.11", AUTH))).status, 200, "outro IP não é afetado");
  assert.ok(!diag.chaves().some(k => k.includes("203.0.113")), "IP não é guardado em claro");
});

test("senha certa zera o contador de erros do IP", async () => {
  for (let i = 0; i < 9; i++) await get(comIp("198.51.100.7", basic("x", "errada")));
  assert.equal((await get(comIp("198.51.100.7", AUTH))).status, 200);
  for (let i = 0; i < 9; i++) await get(comIp("198.51.100.7", basic("x", "errada")));
  assert.equal((await get(comIp("198.51.100.7", AUTH))).status, 200);
});

test("navegação de dias, nome legível do pagamento e total do dia (sem cancelados)", async () => {
  const dia = "2026-11-20";
  const mk = (pagamento, total) => store.novoPedido({ telefone: "5588900003333", nomeCliente: "Bia", itens: [{ id: "agua20", qtd: 1 }], total, endereco: "Rua X, 1, Centro", pagamento, troco: "" }, dia);
  await mk("cartao", 14); await mk("dinheiro", 28); const c = await mk("pix", 100);
  c.status = "cancelado"; await store.salvarPedido(c);
  const h = await (await get(AUTH, `?dia=${dia}`)).text();
  assert.ok(h.includes(`href="/painel/distribuidora-teste?dia=2026-11-19">← dia anterior`));
  assert.ok(h.includes(`href="/painel/distribuidora-teste?dia=2026-11-21">próximo dia →`));
  assert.ok(h.includes("Cartão na entrega") && h.includes("Dinheiro"));
  assert.ok(!/· cartao</.test(h), "id cru não aparece");
  assert.match(h, /Total do dia: R\$ 42,00/);
  const hoje = await (await get(AUTH)).text();
  assert.ok(!hoje.includes("próximo dia →"), "não navega para o futuro");
  // virada de mês
  const h2 = await (await get(AUTH, "?dia=2026-03-01")).text();
  assert.ok(h2.includes("?dia=2026-02-28\">← dia anterior"));
});

test("Saiu para entrega e Entregue avisam o cliente no WhatsApp; Cancelar não; falha no envio só loga", async () => {
  const p = await pedidoTeste(), csrf = pn.tokenCsrf();
  let antes = enviados.length;
  assert.equal((await postForm({ n: p.n, status: "saiu", csrf }, AUTH)).status, 303);
  let novos = enviados.slice(antes).map(x => x.body);
  assert.equal(novos.length, 1); assert.equal(novos[0].to, "5588900001111");
  assert.match(novos[0].text.body, new RegExp(`pedido \\*#${p.n}\\* saiu para entrega`));
  antes = enviados.length;
  meta.falhar = () => true;
  try { assert.equal((await postForm({ n: p.n, status: "entregue", csrf }, AUTH)).status, 303); } finally { meta.falhar = null; }
  assert.equal((await store.getPedido(p.n)).status, "entregue", "status muda mesmo se o aviso falhar");
  const q = await pedidoTeste();
  await postForm({ n: q.n, status: "saiu", csrf }, AUTH);
  antes = enviados.length;
  await postForm({ n: q.n, status: "entregue", csrf }, AUTH);
  novos = enviados.slice(antes).map(x => x.body);
  assert.equal(novos.length, 1); assert.match(novos[0].text.body, /entregue\. Obrigado/);
  const c = await pedidoTeste(); antes = enviados.length;
  await postForm({ n: c.n, status: "cancelado", csrf }, AUTH);
  assert.equal(enviados.length, antes);
});
