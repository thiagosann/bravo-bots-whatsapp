// Demonstração pública (/demo/...): critérios F1 a F12 de docs/seguranca.md (seção 7-F).
// Roda com variáveis FALSAS do Redis e da Meta e com `fetch` que falha: a demo tem de responder 200 sem usar nada disso.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

Object.assign(process.env, {
  KV_REST_API_URL: "https://redis-falso.example", KV_REST_API_TOKEN: "token-redis-falso", WHATSAPP_TOKEN: "token-meta-falso",
  WHATSAPP_PHONE_ID: "123", PAINEL_SENHA: "senha-falsa-do-painel", VERIFY: "x",
});
let redes = 0;
globalThis.fetch = async () => { redes++; throw new Error("rede proibida na demo"); };

const demo = await import("../api/demo.js");
const { diag } = await import("../lib/store.js"); // só para espiar: a demo não pode chamar o store
const { CLIENTES } = await import("../lib/clientes.js"); // só para a lista de nomes/slugs reais que não podem aparecer

const HOST = "https://bot.teste";
const PAGINAS = ["/demo", "/demo/", "/demo/atendente", "/demo/pedidos", "/demo/conversas"];

// Espia store, rede, variáveis de ambiente e logs durante fn (variáveis internas do Node, NODE_*/UNDICI_*, não contam)
async function espiar(fn) {
  const real = process.env, lidas = [], logs = [];
  let cmds = 0; diag.aoComando = () => { cmds++; throw new Error("a demo não pode usar o store"); };
  process.env = new Proxy(real, { get(t, k) { if (typeof k === "string" && !/^(NODE_|UNDICI_|JEST_WORKER_ID$)/.test(k)) lidas.push(k); return t[k]; } });
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  const redesAntes = redes;
  try { await fn(); } finally { process.env = real; diag.aoComando = null; Object.assign(console, orig); }
  return { cmds, lidas, logs, redes: redes - redesAntes };
}
const pedir = (caminho, metodo = "GET") => demo[metodo](new Request(HOST + caminho, { method: metodo }));

test("F1/F10: 200 sem senha, sem store, sem rede, sem ler variáveis de ambiente e sem log", async () => {
  const r = await espiar(async () => {
    for (const p of PAGINAS) { const x = pedir(p); assert.equal(x.status, 200, p); await x.text(); }
    pedir("/demo/pedidos", "POST"); pedir("/demo/nao-existe");
  });
  assert.equal(r.cmds, 0, "nenhum comando no Redis"); assert.equal(r.redes, 0, "nenhuma chamada de rede");
  assert.deepEqual(r.lidas, [], "nenhuma variável de ambiente lida"); assert.deepEqual(r.logs, [], "nenhum log");
});

test("F1: a árvore de imports da demo não chega em store, clientes, wa, ia nem nas rotas do painel", () => {
  const vistos = new Set(), proibidos = /\/(store|clientes|wa|ia|registro|admin)\.js$|\/api\/(painel|conversas|atendente|webhook|admin)\.js$|\/clientes\/index\.js$/;
  (function andar(url) {
    if (vistos.has(url.href)) return; vistos.add(url.href);
    assert.ok(!proibidos.test(url.pathname), "a demo importa " + url.pathname);
    const src = fs.readFileSync(url, "utf8");
    for (const m of src.matchAll(/^import [^;]*? from "(\.[^"]+)";/gm)) andar(new URL(m[1], url));
  })(new URL("../api/demo.js", import.meta.url));
  for (const f of vistos) assert.ok(!/process\.env/.test(fs.readFileSync(new URL(f), "utf8").replace(/\/\/.*$/gm, "")), "process.env em " + f);
  assert.ok(vistos.size >= 4);
});

test("F2: só o caminho decide; qualquer outra coisa sob /demo = 404 igual; parâmetros ignorados", async () => {
  const corpos = new Set();
  for (const p of ["/demo/distribuidora-teste", "/demo/nao-existe", "/demo/Pedidos", "/demo/pedidos/x", "/demo/webhook", "/demo/admin", "/demox"]) {
    const r = pedir(p); assert.equal(r.status, 404, p); corpos.add(await r.text());
  }
  assert.equal(corpos.size, 1, "404 idêntico (não confirma slug)");
  const a = await pedir("/demo/pedidos?c=distribuidora-teste&slug=distribuidora-teste&demo=0&dia=2026-12-01").text();
  assert.ok(a.includes("DEMONSTRAÇÃO") && !a.includes("distribuidora-teste"));
  assert.equal(demo.GET(new Request(HOST + "/api/demo?p=conversas")).status, 200, "rewrite do vercel.json");
  assert.equal(demo.GET(new Request(HOST + "/api/demo?p=distribuidora-teste")).status, 404);
});

test("F3: só GET e HEAD; escrita = 405; sem <form>, sem cookie, sem token CSRF; botões só visuais", async () => {
  for (const m of ["POST", "PUT", "PATCH", "DELETE"]) for (const p of ["/demo", "/demo/pedidos", "/demo/atendente", "/demo/conversas"]) {
    const r = pedir(p, m); assert.equal(r.status, 405, `${m} ${p}`); assert.equal(r.headers.get("allow"), "GET, HEAD");
  }
  const h = demo.HEAD(new Request(HOST + "/demo")); assert.equal(h.status, 200); assert.equal(await h.text(), "");
  for (const p of PAGINAS) {
    const r = pedir(p), t = await r.text();
    assert.equal(r.headers.get("set-cookie"), null);
    assert.ok(!/<form/i.test(t), p + " sem form");
    assert.ok(!/name="csrf" content="[^"]+"|name="csrf" value=/.test(t), p + " sem token CSRF");
    if (p !== "/demo/pedidos") assert.match(t, /if \(opt && opt\.method === "POST"\) throw/, "ação no script só avisa, sem rede");
  }
  const ped = await pedir("/demo/pedidos").text();
  assert.ok(/<button type="button">Saiu para entrega<\/button>/.test(ped) && ped.includes("Na demonstração nada é salvo."));
});

test("F4/F5/F9: noindex/noarchive, faixa do servidor, título, CSP mínima e cabeçalhos do painel", async () => {
  for (const p of PAGINAS) {
    const r = pedir(p), t = await r.text(), csp = r.headers.get("content-security-policy");
    assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
    assert.ok(t.includes(`<meta name="robots" content="noindex,nofollow,noarchive">`));
    assert.ok(t.includes(`<div class="faixa-demo" role="note"`) && t.includes("DEMONSTRAÇÃO — dados fictícios"), p);
    assert.ok(t.indexOf("faixa-demo") < t.indexOf("<main") || !t.includes("<main"), "faixa no topo");
    assert.match(t, /<title>Demonstração · /);
    for (const d of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "frame-ancestors 'none'", "img-src 'none'", "base-uri 'none'"]) assert.ok(csp.includes(d), `${p}: ${d}`);
    const nonce = t.match(/<script nonce="([^"]+)">/)?.[1];
    assert.ok(nonce && csp.includes(`'nonce-${nonce}'`), "script só com nonce");
    assert.equal(r.headers.get("x-frame-options"), "DENY"); assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("referrer-policy"), "same-origin"); assert.ok(r.headers.get("permissions-policy"));
    assert.ok(!/<(script|link|img)[^>]+(src|href)="https?:/i.test(t), "nada de terceiros");
    assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(t));
  }
});

test("F6/F7/F12: nada real nas páginas (varredura)", async () => {
  const reais = CLIENTES.flatMap(c => [c.slug, c.nome]).filter(Boolean);
  for (const p of PAGINAS) {
    const t = await pedir(p).text();
    const proibido = [["KV_", /KV_/], ["chave t:<slug>:", /\bt:[a-z0-9-]+:/], ["phone", /phone/i], ["wa.me", /wa\.me/], ["tel:", /tel:/], ["mailto:", /mailto:/],
      ["@ (fora de @media)", /@(?!media\b)/], ["Bearer", /Bearer/], ["10+ dígitos", /\d{10,}/], ["número de teste da Meta", /555\D?629\D?4285/],
      ["/painel/", /\/painel\//], ["/api/", /\/api\//], ["webhook", /webhook/i]];
    for (const [nome, re] of proibido) assert.ok(!re.test(t), `${p}: ${nome} (${t.match(re)?.[0]})`);
    for (const r of reais) assert.ok(!t.includes(r), `${p}: cliente real "${r}"`);
    assert.ok(t.includes("Cliente Exemplo"), p);
    for (const tel of t.match(/\+55[^<"]{0,20}/g) || []) assert.match(tel, /^\+55 (00 00000-\d{4}|\(00\) •••••-\d{4})/, "telefone só no formato fictício: " + tel);
    for (const href of [...t.matchAll(/href="([^"]*)"/g)].map(m => m[1])) assert.match(href, /^\/demo\//, `${p}: link ${href}`);
  }
});
