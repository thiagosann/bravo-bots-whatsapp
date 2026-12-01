import { test } from "node:test";
import assert from "node:assert/strict";
import { pn, store, diag } from "./ajuda.mjs";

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
  assert.match(h, /name="csrf" value="[0-9a-f]{64}"/);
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
