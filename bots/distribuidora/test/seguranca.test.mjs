// Achados de docs/seguranca.md: N-3, N-6, N-8 (no correcoes.test), N-9, N-10, N-11, N-12, N-14, N-15, P3 (VERIFY_TOKEN),
// OBS-27 (no novo-cliente.test) e custo do dashboard (polling).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { wh, pn, clientes, cfg, store, diag, enviados, novoCliente, post, conversa, irAte, pedidosDe, texto, T, BT, L } from "./ajuda.mjs";

const cv = await import("../api/conversas.js");
const st = await import("../lib/store.js");
const HOST = "https://bot.teste";
const basic = (senha, u = "x") => ({ authorization: "Basic " + Buffer.from(`${u}:${senha}`).toString("base64") });
const AUTH = basic("s3nha");
const painel = (c, headers = {}) => pn.GET(new Request(HOST + c, { headers }));
const raiz = (f) => fileURLToPath(new URL("../" + f, import.meta.url));
async function capturarLogs(fn) {
  const logs = []; const orig = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  try { return { r: await fn(), logs }; } finally { [console.log, console.warn, console.error] = orig; }
}
async function comEnv(vars, fn) {
  const antes = Object.fromEntries(Object.keys(vars).map(k => [k, process.env[k]]));
  Object.assign(process.env, vars);
  try { return await fn(); } finally { for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

// ---------- N-3 ----------
test("N-3: acima de N mensagens por minuto o bot ignora, avisa 1 vez e loga sem dado pessoal", async () => {
  cfg.limites = { msgsPorMinuto: 3 };
  try {
    const de = novoCliente();
    for (let i = 0; i < 3; i++) assert.equal((await post(de, T("oi"))).cliente.length, i ? 1 : 2, "1ª: + aviso de privacidade");
    const { r, logs } = await capturarLogs(() => post(de, T("oi")));
    assert.equal(r.cliente.length, 1); assert.match(texto(r.cliente[0]), /muitas mensagens seguidas/);
    assert.ok(logs.some(l => l.includes('"evento":"limite_contato"') && l.includes('"tipo":"minuto"')));
    assert.ok(!logs.some(l => l.includes(de)), "log sem telefone");
    assert.equal((await post(de, T("oi"))).cliente.length, 0, "aviso só 1 vez");
    assert.ok(!diag.chaves().some(k => k.includes(":l") && k.includes(de)), "chaves de limite sem o telefone");
    assert.equal((await post(novoCliente(), T("oi"))).cliente.length, 2, "outro contato segue normal (menu + aviso de privacidade)");
  } finally { delete cfg.limites; }
});

test("N-3: limite diário de mensagens e de pedidos por contato (configurável)", async () => {
  cfg.limites = { msgsPorDia: 4 };
  try {
    const de = novoCliente();
    for (let i = 0; i < 4; i++) await post(de, T("oi"));
    const r = await post(de, T("oi"));
    assert.match(texto(r.cliente[0]), /muitas mensagens/);
  } finally { delete cfg.limites; }
  cfg.limites = { pedidosPorDia: 1 };
  try {
    const de = novoCliente();
    await irAte(de, "confirmar"); await post(de, BT("ok"));
    await irAte(de, "confirmar");
    const { r, logs } = await capturarLogs(() => post(de, BT("ok")));
    assert.match(texto(r.cliente[0]), /já fez 1 pedidos hoje/); assert.equal(r.distrib.length, 0);
    assert.equal((await pedidosDe(de)).length, 1);
    assert.ok(logs.some(l => l.includes("limite_pedidos")));
    assert.equal((await store.getSessao(de)).etapa, "fim");
  } finally { delete cfg.limites; }
  assert.ok(clientes.validarCliente({ ...structuredClone(cfg), limites: { msgsPorMinuto: 0 } }).some(e => e.includes("limites")));
  assert.ok(clientes.validarCliente({ ...structuredClone(cfg), limites: { outro: 3 } }).some(e => e.includes("limites")));
});

// ---------- N-6 ----------
const SEG = { "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" };
function confereSeg(r, onde) {
  for (const [k, v] of Object.entries(SEG)) assert.equal(r.headers.get(k), v, `${onde}: ${k}`);
  assert.match(r.headers.get("permissions-policy") || "", /camera=\(\)/, onde);
  assert.match(r.headers.get("content-security-policy") || "", /frame-ancestors 'none'/, onde);
}
test("N-6: cabeçalhos de segurança em todas as respostas do painel e das conversas (e no vercel.json)", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  const casos = [
    ["painel 200", painel("/painel/distribuidora-teste", AUTH)], ["painel 401", painel("/painel/distribuidora-teste")],
    ["painel 404", painel("/painel")], ["inexistente", painel("/painel/nao-existe")], ["falhas", painel("/painel/distribuidora-teste/falhas", AUTH)],
    ["conversas", cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas", { headers: AUTH }))],
    ["conversas json", cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/lista", { headers: AUTH }))],
    ["conversas 401", cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/estado"))],
    ["POST 403", pn.POST(new Request(HOST + "/painel/distribuidora-teste", { method: "POST", headers: { ...AUTH, "content-type": "application/x-www-form-urlencoded" }, body: "n=1" }))],
  ];
  for (const [onde, p] of casos) confereSeg(await p, onde);
  const h = (await painel("/painel/distribuidora-teste", AUTH)).headers.get("content-security-policy");
  assert.match(h, /default-src 'none'/); assert.match(h, /form-action 'self'/);
  const vj = JSON.parse(fs.readFileSync(raiz("vercel.json"), "utf8"));
  const hs = Object.fromEntries(vj.headers.find(x => x.source === "/(.*)").headers.map(x => [x.key.toLowerCase(), x.value]));
  for (const [k, v] of Object.entries(SEG)) assert.equal(hs[k], v, "vercel.json " + k);
  assert.ok(hs["permissions-policy"]); assert.match(hs["content-security-policy"], /frame-ancestors 'none'/);
});

// ---------- N-9 ----------
test("N-9: em produção, senha do painel com menos de 20 caracteres = painel recusa com 'senha fraca'", async () => {
  await comEnv({ VERCEL: "1", KV_REST_API_URL: "https://redis.invalido", KV_REST_API_TOKEN: "x" }, async () => {
    assert.equal((await painel("/painel/distribuidora-teste")).status, 401, "sem senha: 401 normal");
    assert.equal((await painel("/painel/distribuidora-teste", basic("errada"))).status, 401, "senha errada: 401 igual a cliente inexistente");
    const { r, logs } = await capturarLogs(() => painel("/painel/distribuidora-teste", AUTH));
    assert.equal(r.status, 503); assert.match(await r.text(), /Senha do painel fraca/);
    assert.ok(logs.some(l => l.includes("senha_fraca")));
    assert.equal((await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/lista", { headers: AUTH }))).status, 503);
    // senha de 20+ passa da checagem (aqui o Redis é inválido: cai no erro tratado do N-14)
    await comEnv({ PAINEL_SENHA: "s".repeat(20) }, async () => {
      const r2 = (await capturarLogs(() => painel("/painel/distribuidora-teste", basic("s".repeat(20))))).r;
      assert.doesNotMatch(await r2.text(), /Senha do painel fraca/);
    });
  });
  assert.equal((await painel("/painel/distribuidora-teste", AUTH)).status, 200, "fora da Vercel (teste local) não exige");
});

// ---------- N-10 / N-11 ----------
test("N-10/N-11: slug inexistente, inativo e existente respondem igual sem senha (401); com senha, inexistente/inativo continuam 401", async () => {
  const resp = async (c, h = {}) => { const r = await painel(c, h); return { s: r.status, b: await r.text(), a: (r.headers.get("www-authenticate") || "").replace(/ [a-z0-9-]+"$/, '"') }; };
  const existe = await resp("/painel/distribuidora-teste"), nao = await resp("/painel/nao-existe");
  assert.deepEqual(nao, existe);
  assert.equal((await painel("/painel/nao-existe", AUTH)).status, 401);
  cfg.ativo = false;
  try {
    assert.deepEqual(await resp("/painel/distribuidora-teste"), existe);
    assert.equal((await painel("/painel/distribuidora-teste", AUTH)).status, 401, "inativo não abre nem com a senha certa");
    assert.equal((await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/lista", { headers: AUTH }))).status, 401);
  } finally { cfg.ativo = true; }
});

// ---------- N-12 ----------
test("N-12: dois clientes com a mesma variável de senha (ou equipe/Pix) = os dois recusados na carga da config", async () => {
  const base = { ...structuredClone(cfg), env: { phoneId: "WA_PHONE_ID__X1", equipe: "EQUIPE_WA__X1", pix: "PIX_CHAVE__X1", senhaPainel: "PAINEL_SENHA__COMUM" } };
  const x1 = { ...base, slug: "x-um" }, x2 = { ...structuredClone(base), slug: "x-dois", env: { ...base.env, phoneId: "WA_PHONE_ID__X2", equipe: "EQUIPE_WA__X2", pix: "PIX_CHAVE__X2" } };
  assert.equal(clientes.conflitosEnv([x1, x2]).get("x-um"), "PAINEL_SENHA__COMUM");
  clientes.CLIENTES.push(x1, x2);
  try {
    const { logs } = await capturarLogs(async () => {
      assert.equal(clientes.clientePorSlug("x-um"), null); assert.equal(clientes.clientePorSlug("x-dois"), null);
    });
    assert.ok(logs.some(l => l.includes("variavel_em_mais_de_um_cliente")));
    assert.ok(clientes.clientePorSlug("distribuidora-teste"), "os outros clientes seguem");
    x2.env.senhaPainel = "PAINEL_SENHA__X2";
    assert.ok(clientes.clientePorSlug("x-um") && clientes.clientePorSlug("x-dois"));
    x2.env.equipe = "DISTRIBUIDORA_WA";                                   // equipe do distribuidora-teste
    assert.equal(clientes.clientePorSlug("x-dois"), null); assert.equal(clientes.clientePorSlug("distribuidora-teste"), null);
  } finally { clientes.CLIENTES.splice(clientes.CLIENTES.indexOf(x1), 2); }
  assert.ok(clientes.clientePorSlug("distribuidora-teste"));
});

// ---------- N-14 ----------
test("N-14: Redis com timeout de 5 s e erro sem chave; painel com erro do banco = 500 tratado, log só com o código", async () => {
  const fetchOrig = globalThis.fetch; let sinal = null;
  globalThis.fetch = async (url, opt) => { if (String(url).startsWith("https://redis.teste")) { sinal = opt.signal; throw new DOMException("tempo", "TimeoutError"); } return fetchOrig(url, opt); };
  try {
    await comEnv({ KV_REST_API_URL: "https://redis.teste", KV_REST_API_TOKEN: "x" }, async () => {
      const de = "5588900007777";
      await assert.rejects(store.getSessao(de), (e) => e.code === "redis_timeout" && !e.message.includes(de) && !e.message.includes("t:"));
      assert.ok(sinal instanceof AbortSignal);
    });
  } finally { globalThis.fetch = fetchOrig; }
  assert.match(fs.readFileSync(raiz("lib/store.js"), "utf8"), /AbortSignal\.timeout\(5000\)/);
  diag.aoComando = (c) => { if (c === "LRANGE") { const e = new Error("redis: t:distribuidora-teste:d:2026 5588"); e.code = "redis_cmd"; throw e; } };
  try {
    for (const caminho of ["/painel/distribuidora-teste", "/painel/distribuidora-teste/falhas"]) {
      const { r, logs } = await capturarLogs(() => painel(caminho, AUTH));
      assert.equal(r.status, 500, caminho); assert.match(await r.text(), /erro temporário/);
      assert.ok(logs.some(l => l.includes('"evento":"erro_painel"') && l.includes("redis_cmd")));
      assert.ok(!logs.some(l => l.includes("t:distribuidora") || l.includes("5588")), "log sem chave nem telefone");
    }
  } finally { diag.aoComando = null; }
});

// ---------- N-15 ----------
test("N-15: package.json exige Node 22 ou mais novo", () => {
  assert.equal(JSON.parse(fs.readFileSync(raiz("package.json"), "utf8")).engines.node, ">=22");
});

// ---------- P3: VERIFY_TOKEN ----------
test("P3: VERIFY_TOKEN comparado em tempo constante", async () => {
  const orig = crypto.timingSafeEqual; let n = 0;
  crypto.timingSafeEqual = (...a) => { n++; return orig(...a); };
  try {
    const g = (tok) => wh.GET(new Request(`${HOST}/api/webhook?hub.mode=subscribe&hub.verify_token=${tok}&hub.challenge=7`));
    assert.equal((await g("verif")).status, 200);
    assert.equal((await g("verifx")).status, 403); assert.equal((await g("")).status, 403);
    assert.ok(n >= 3, "usa timingSafeEqual");
  } finally { crypto.timingSafeEqual = orig; }
  await comEnv({ VERIFY_TOKEN: "" }, async () => {
    assert.equal((await wh.GET(new Request(`${HOST}/api/webhook?hub.mode=subscribe&hub.verify_token=&hub.challenge=7`))).status, 403, "sem VERIFY_TOKEN = 403");
  });
});

// ---------- custo do dashboard ----------
test("dashboard de conversas: polling de 30 s, 1 comando por ciclo, pausa com aba escondida e após 10 min sem uso", async () => {
  const h = await (await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas", { headers: AUTH }))).text();
  assert.match(h, /POLL_MS = 30000/); assert.match(h, /INATIVO_MS = 600000/);
  assert.match(h, /document\.hidden && !forcar\) return/); assert.match(h, /Atualização pausada/);
  assert.match(h, /it\.em !== emAberta/, "conversa aberta só recarrega quando muda");
  // um ciclo = 1 comando no Redis (senha em cache na instância)
  await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/estado", { headers: AUTH }));
  const cmds = []; diag.aoComando = (c) => cmds.push(c);
  try { await cv.GET(new Request(HOST + "/painel/distribuidora-teste/conversas/estado", { headers: AUTH })); } finally { diag.aoComando = null; }
  assert.deepEqual(cmds, ["GET"]);
});
