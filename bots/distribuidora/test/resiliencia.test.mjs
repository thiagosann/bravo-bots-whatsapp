// Resiliência: N-1 (sem banco em produção), N-2 (marca só após sucesso, trava, reenvio da Meta),
// fila de falhas (Reprocessar / Descartar), "aviso não entregue" no pedido.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wh, pn, store, diag, enviados, meta, DISTRIB, PHONE_ID, cfg, novoCliente, post, postRaw, assinar, corpoMeta, irAte, pedidosDe, texto,
  T, BT, L,
} from "./ajuda.mjs";

const cv = await import("../api/conversas.js");
const HOST = "https://bot.teste";
const AUTH = { authorization: "Basic " + Buffer.from("x:s3nha").toString("base64") };
const painel = (c = "") => pn.GET(new Request(HOST + "/painel/distribuidora-teste" + c, { headers: AUTH }));
const postFalha = (campos) => pn.POST(new Request(HOST + "/painel/distribuidora-teste/falhas", {
  method: "POST", headers: { ...AUTH, origin: HOST, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: pn.tokenCsrf(), ...campos }).toString(),
}));
async function capturarLogs(fn) {
  const logs = []; const orig = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  try { return { r: await fn(), logs }; } finally { [console.log, console.warn, console.error] = orig; }
}
// Faz o Redis "falhar" `vezes` vezes num comando que casa com `pred`
async function comRedisFalhando(pred, vezes, fn) {
  let n = 0;
  diag.aoComando = (c, ...a) => { if (n < vezes && pred(c, ...a)) { n++; const e = new Error("redis: simulado"); e.code = "redis_simulado"; throw e; } };
  try { return await fn(); } finally { diag.aoComando = null; }
}
const setSessaoDe = (de) => (c, k) => c === "SET" && k.endsWith(`:s:${de}`);
const marca = (id) => diag.mem.get(`t:distribuidora-teste:m:${id}`) ?? null;

// ---------- N-1 ----------
test("N-1: na Vercel sem Redis, webhook = 503 sem processar; painel e conversas = 'banco não configurado'; log sem dado pessoal", async () => {
  const de = novoCliente(), antes = enviados.length;
  for (const [k, v] of [["VERCEL", "1"], ["VERCEL_ENV", "production"]]) {
    process.env[k] = v;
    try {
      const raw = JSON.stringify(corpoMeta(de, T("oi")));
      const { r, logs } = await capturarLogs(() => postRaw(raw, { "x-hub-signature-256": assinar(raw) }));
      assert.equal(r.status, 503, k);
      assert.ok(logs.some(l => l.includes("redis_ausente")));
      assert.ok(!logs.some(l => l.includes(de) || l.includes("Maria")), "log sem telefone/nome");
      assert.equal((await pn.GET(new Request(HOST + "/painel/distribuidora-teste"))).status, 401, "sem senha continua 401");
      const errada = { authorization: "Basic " + Buffer.from("x:errada").toString("base64") };
      assert.equal((await pn.GET(new Request(HOST + "/painel/distribuidora-teste", { headers: errada }))).status, 401, "senha errada = 401 (igual a cliente inexistente)");
      assert.equal((await pn.GET(new Request(HOST + "/painel/nao-existe", { headers: AUTH }))).status, 401);
      assert.equal((await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/lista"))).status, 401);
      const p = await painel();
      assert.equal(p.status, 503); assert.match(await p.text(), /Banco não configurado/);
      assert.equal((await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/lista", { headers: AUTH }))).status, 503);
      await assert.rejects(store.getSessao(de), (e) => e.code === "redis_ausente", "store não cai na memória");
    } finally { delete process.env[k]; }
  }
  assert.equal(enviados.length, antes);
  assert.equal(await store.getSessao(de), null, "nada foi processado");
  assert.equal((await post(de, T("oi"))).cliente.length, 1, "fora da Vercel (teste local) a memória continua valendo");
});

// ---------- N-2 ----------
test("N-2: falha ao processar = 500, marca liberada; o reenvio da Meta processa e responde", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const { r } = await capturarLogs(() => comRedisFalhando(setSessaoDe(de), 1, () => post(de, L("prod:gas13"), { id: "wamid.n2a" })));
  assert.equal(r.status, 500, "a Meta reenvia");
  assert.equal(marca("wamid.n2a"), null, "marca liberada");
  const r2 = await post(de, L("prod:gas13"), { id: "wamid.n2a" });
  assert.equal(r2.status, 200);
  assert.match(texto(r2.cliente.at(-1)), /Quantos\?/);
  assert.equal(marca("wamid.n2a"), "1", "marca só depois do sucesso");
  assert.equal((await post(de, L("prod:gas13"), { id: "wamid.n2a" })).cliente.length, 0, "depois do sucesso, repetida");
});

test("N-2: trava de processamento (60 s) impede processar a mesma mensagem em paralelo", async () => {
  const de = novoCliente(), cmds = [];
  assert.equal(await store.iniciarMensagem("wamid.par"), true);
  const r = await post(de, T("oi"), { id: "wamid.par" });
  assert.equal(r.status, 200); assert.equal(r.cliente.length, 0);
  assert.equal(await store.getSessao(de), null);
  diag.aoComando = (c, ...a) => cmds.push([c, ...a]);
  try { await post(de, T("oi"), { id: "wamid.par2" }); } finally { diag.aoComando = null; }
  const t = cmds.find(c => c[0] === "SET" && c[1].endsWith(":m:wamid.par2"));
  assert.deepEqual(t.slice(2), ["p", "NX", "EX", "60"]);
  assert.equal(cmds.filter(c => c[0] === "SET" && c[1].endsWith(":m:wamid.par2")).at(-1).at(-1), String(7 * 86400));
});

test("N-2: falha depois de gravar o pedido: o reenvio não duplica (chave de idempotência)", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  const { r } = await capturarLogs(() => comRedisFalhando(setSessaoDe(de), 1, () => post(de, BT("ok"), { id: "wamid.conf1" })));
  assert.equal(r.status, 500);
  assert.equal((await pedidosDe(de)).length, 1, "pedido gravado antes da falha");
  const r2 = await post(de, BT("ok"), { id: "wamid.conf1" });
  assert.equal(r2.status, 200);
  assert.equal((await pedidosDe(de)).length, 1, "reenvio não cria outro pedido");
});

// ---------- fila de falhas ----------
test("3 falhas da mesma mensagem: vai para a fila de falhas (value bruto, sem log de conteúdo), 200 e para de repetir", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const { r: rs, logs } = await capturarLogs(() => comRedisFalhando(setSessaoDe(de), 3, async () => {
    const st = [];
    for (let i = 0; i < 3; i++) st.push((await post(de, T("quero gás <b>urgente</b>"), { id: "wamid.f3" })).status);
    return st;
  }));
  assert.deepEqual(rs, [500, 500, 200]);
  assert.equal(marca("wamid.f3"), "f");
  const fs = await store.falhas();
  const f = fs.find(x => x.msgId === "wamid.f3");
  assert.ok(f); assert.equal(f.wa, de); assert.equal(f.motivo, "redis_simulado");
  assert.equal(f.value.messages.length, 1); assert.equal(f.value.messages[0].text.body, "quero gás <b>urgente</b>");
  assert.equal(f.value.metadata.phone_number_id, PHONE_ID);
  assert.ok(!logs.some(l => l.includes("urgente") || l.includes(de) || l.includes("Maria")), "nada do conteúdo no log");
  assert.equal((await post(de, T("quero gás <b>urgente</b>"), { id: "wamid.f3" })).cliente.length, 0, "a Meta reenviando não reprocessa sozinho");
  // painel: alerta e tela (escapada)
  const h = await (await painel()).text();
  assert.match(h, /\d+ mensage(m|ns) com erro/); assert.ok(h.includes(`href="/painel/distribuidora-teste/falhas"`));
  const hf = await (await painel("/falhas")).text();
  assert.ok(hf.includes("quero gás &lt;b&gt;urgente&lt;/b&gt;")); assert.ok(!hf.includes("<b>urgente</b>"));
  assert.ok(!hf.includes(de), "telefone mascarado na tela");
  // Reprocessar: passa pelo robô e sai da lista
  const antes = enviados.length;
  const r = await postFalha({ id: f.id, acao: "reprocessar" });
  assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/painel/distribuidora-teste/falhas?r=ok");
  assert.ok(!(await store.falhas()).some(x => x.id === f.id));
  assert.equal(marca("wamid.f3"), "1");
  assert.ok(enviados.slice(antes).some(x => x.body.to === de), "o cliente recebe a resposta do robô no reprocessamento");
});

test("Reprocessar uma confirmação que já gravou o pedido não duplica; Descartar remove; CSRF e senha valem", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await capturarLogs(() => comRedisFalhando(setSessaoDe(de), 4, async () => { for (let i = 0; i < 3; i++) await post(de, BT("ok"), { id: "wamid.fconf" }); }));
  assert.equal((await pedidosDe(de)).length, 1);
  const f = (await store.falhas()).find(x => x.msgId === "wamid.fconf");
  assert.ok(f);
  assert.equal((await postFalha({ id: f.id, acao: "reprocessar" })).headers.get("location"), "/painel/distribuidora-teste/falhas?r=ok");
  assert.equal((await pedidosDe(de)).length, 1, "não duplica");
  // reprocessar de novo (já saiu da lista)
  assert.equal((await postFalha({ id: f.id, acao: "reprocessar" })).headers.get("location"), "/painel/distribuidora-teste/falhas?r=sumiu");
  // descartar
  await store.guardarFalha({ value: { metadata: { phone_number_id: PHONE_ID }, messages: [{ from: de, id: "wamid.x", type: "text", text: { body: "x" } }] }, motivo: "teste", wa: de, msgId: "wamid.x" });
  const g = (await store.falhas()).find(x => x.msgId === "wamid.x");
  const semCsrf = await pn.POST(new Request(HOST + "/painel/distribuidora-teste/falhas", { method: "POST", headers: { ...AUTH, "content-type": "application/x-www-form-urlencoded" }, body: `id=${g.id}&acao=descartar` }));
  assert.equal(semCsrf.status, 403);
  const semSenha = await pn.POST(new Request(HOST + "/painel/distribuidora-teste/falhas", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ id: g.id, acao: "descartar", csrf: pn.tokenCsrf() }).toString() }));
  assert.equal(semSenha.status, 401);
  assert.equal((await pn.GET(new Request(HOST + "/painel/distribuidora-teste/falhas"))).status, 401);
  assert.equal((await postFalha({ id: g.id, acao: "descartar" })).headers.get("location"), "/painel/distribuidora-teste/falhas?r=desc");
  assert.ok(!(await store.falhas()).some(x => x.id === g.id));
  assert.equal((await postFalha({ id: "x", acao: "descartar" })).status, 400);
});

test("Reprocessar que falha de novo continua na lista", async () => {
  const de = novoCliente();
  await store.guardarFalha({ value: { metadata: { phone_number_id: PHONE_ID }, contacts: [{ wa_id: de, profile: { name: "Z" } }], messages: [{ from: de, id: "wamid.rf", type: "text", text: { body: "oi" } }] }, motivo: "t", wa: de, msgId: "wamid.rf" });
  const f = (await store.falhas()).find(x => x.msgId === "wamid.rf");
  const r = await capturarLogs(() => comRedisFalhando(setSessaoDe(de), 1, () => postFalha({ id: f.id, acao: "reprocessar" })));
  assert.equal(r.r.headers.get("location"), "/painel/distribuidora-teste/falhas?r=erro");
  assert.ok((await store.falhas()).some(x => x.id === f.id));
});

test("fila de falhas: máximo 200 itens e 7 dias", async () => {
  const cmds = [];
  diag.aoComando = (c, ...a) => cmds.push([c, ...a]);
  try { await store.guardarFalha({ value: {}, motivo: "t" }); } finally { diag.aoComando = null; }
  assert.deepEqual(cmds.find(c => c[0] === "LTRIM").slice(2), ["0", "199"]);
  assert.equal(cmds.find(c => c[0] === "EXPIRE" && c[1].endsWith(":falhas")).at(-1), String(7 * 86400));
});

test("'apagar meus dados' limpa as falhas daquele contato (só dele)", async () => {
  const de = novoCliente(), outro = novoCliente();
  for (const [w, id] of [[de, "wamid.ad1"], [outro, "wamid.ad2"]])
    await store.guardarFalha({ value: { metadata: { phone_number_id: PHONE_ID }, messages: [{ from: w, id, type: "text", text: { body: "x" } }] }, motivo: "t", wa: w, msgId: id });
  await post(de, T("apagar meus dados")); await post(de, BT("apagar:sim"));
  const fs = await store.falhas();
  assert.ok(!fs.some(x => x.wa === de)); assert.ok(fs.some(x => x.wa === outro));
  assert.ok(!JSON.stringify([...diag.mem.values()].map(v => v instanceof Map ? [...v] : v)).includes(de), "telefone não sobra em nenhum valor");
});

// ---------- aviso não entregue ----------
test("pedido gravado com confirmação ao cliente ou aviso à equipe que falhou: marca 'aviso não entregue'", async () => {
  let de = novoCliente();
  await irAte(de, "confirmar");
  meta.falhar = (b) => b.to === de;
  try { await capturarLogs(() => post(de, BT("ok"))); } finally { meta.falhar = null; }
  let [p] = await pedidosDe(de);
  assert.deepEqual(p.avisoFalhou, ["cliente"]);
  let h = await (await painel()).text();
  assert.match(h, new RegExp(`<b>#${p.n}</b><span class="st">Novo</span><span class="st nao">⚠️ aviso não entregue \\(cliente\\)`));

  // equipe: texto e modelo recusados
  de = novoCliente();
  await irAte(de, "confirmar");
  meta.falhar = (b) => b.to === DISTRIB;
  try { await capturarLogs(() => post(de, BT("ok"))); } finally { meta.falhar = null; }
  [p] = await pedidosDe(de);
  assert.deepEqual(p.avisoFalhou, ["equipe"]);

  // tudo certo na hora, mas a Meta avisa depois (status failed) que a confirmação não chegou
  de = novoCliente();
  await irAte(de, "confirmar");
  const r = await post(de, BT("ok"));
  [p] = await pedidosDe(de);
  assert.equal(p.avisoFalhou, undefined);
  const conf = enviados.find(x => x.body === r.cliente[0]);
  await capturarLogs(() => wh.processar({ metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: conf.id, status: "failed", recipient_id: de, errors: [{ code: 131047 }] }] }));
  assert.deepEqual((await store.getPedido(p.n)).avisoFalhou, ["cliente"]);
  h = await (await painel()).text();
  assert.ok(h.includes("aviso não entregue (cliente)"));
});
