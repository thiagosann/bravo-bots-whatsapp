// Rodada final (2026-12-06): senhas repetidas (N-19), tetos e disjuntor da IA (N-20) e IA sem nova chamada em reenvio ou
// "Reprocessar" (N-22). IA só com fetch SIMULADO: nenhuma chamada real à Anthropic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pn, wh, cfg, clientes, diag, store, ctx, novoCliente, post, corpoMeta, assinar, postRaw, texto, T } from "./ajuda.mjs";
import { URL_IA } from "../lib/ia.js";
import { itensGlobais, alertasCliente, checklist } from "../lib/admin.js";

const adm = await import("../api/admin.js");
const HOST = "https://bot.teste";
const SENHA_ADM = "senha-do-admin-de-teste-com-30c";
const SENHA_B = "senha-do-painel-loja-b-com-24";
process.env.ADMIN_SENHA = SENHA_ADM;
const basic = (s) => ({ authorization: "Basic " + Buffer.from(`x:${s}`).toString("base64") });
let ip = 0; const novoIp = () => ({ "x-forwarded-for": `203.0.113.${++ip}` });
const B = { ...structuredClone(cfg), slug: "loja-b", nome: "Loja B",
  env: { phoneId: "WA_PHONE_ID__LOJA_B", equipe: "EQUIPE_WA__LOJA_B", senhaPainel: "PAINEL_SENHA__LOJA_B" } };
clientes.CLIENTES.push(B);
Object.assign(process.env, { WA_PHONE_ID__LOJA_B: "780", EQUIPE_WA__LOJA_B: "5588944440000", PAINEL_SENHA__LOJA_B: SENHA_B });
const painel = (slug, senha) => pn.GET(new Request(`${HOST}/painel/${slug}`, { headers: { ...basic(senha), ...novoIp() } }));
// o resumo do admin fica 60 s em cache (N-27 c): estes testes leem números que acabaram de mudar, então limpam antes
const admin = (senha, caminho = "/admin") => (adm._teste.limparCache(), adm.GET(new Request(HOST + caminho, { headers: { ...basic(senha), ...novoIp() } })));
const comEnv = async (vars, fn) => {
  const antes = Object.fromEntries(Object.keys(vars).map(k => [k, process.env[k]]));
  Object.assign(process.env, vars);
  try { return await fn(); } finally { for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
};

// ---------- N-19 ----------
test("N-19: senhas diferentes: tudo abre normalmente", async () => {
  assert.equal((await painel("loja-b", SENHA_B)).status, 200);
  assert.equal((await admin(SENHA_ADM)).status, 200);
  assert.deepEqual(clientes.senhasRepetidas(), { admin: [], clientes: new Map() });
  assert.equal(itensGlobais().find(i => i.id === "g_senhas").estado, "ok");
});

test("N-19: dois painéis com a mesma senha: os dois respondem 503 'senhas repetidas' só para quem acerta; admin alerta", async () => {
  await comEnv({ PAINEL_SENHA__LOJA_B: "s3nha" }, async () => { // igual à do distribuidora-teste (PAINEL_SENHA, nome legado)
    for (const slug of ["loja-b", "distribuidora-teste"]) {
      const r = await painel(slug, "s3nha");
      assert.equal(r.status, 503, slug);
      assert.match(await r.text(), /Senhas repetidas/);
      assert.equal((await painel(slug, "errada-qualquer")).status, 401, "senha errada = 401 de sempre, sem pista");
    }
    assert.equal((await pn.GET(new Request(`${HOST}/painel/distribuidora-teste/falhas`, { headers: { ...basic("s3nha"), ...novoIp() } }))).status, 503, "falhas também");
    const rep = clientes.senhasRepetidas();
    assert.deepEqual(rep.admin, []);
    assert.deepEqual(rep.clientes.get("loja-b"), ["distribuidora-teste"]);
    // admin abre (a senha dele é outra) e mostra o alerta, sem valor de senha
    const r = await admin(SENHA_ADM);
    assert.equal(r.status, 200);
    const h = await r.text();
    assert.match(h, /Senhas diferentes \(admin e cada painel\)/);
    assert.match(h, /mesma senha: distribuidora-teste = loja-b/);
    assert.ok(!h.includes("s3nha"));
    assert.ok(alertasCliente(B, null).some(a => /senha do painel repetida/.test(a)));
    const ck = checklist(B, { ultimoWebhook: null }).find(i => i.id === "senhaUnica");
    assert.equal(ck.estado, "falta"); assert.match(ck.detalhe, /igual a: distribuidora-teste/);
  });
  assert.equal((await painel("loja-b", SENHA_B)).status, 200, "trocou: volta a abrir");
});

test("N-19: ADMIN_SENHA igual à senha de um painel: admin e esse painel = 503 para a senha certa; errada = 401", async () => {
  await comEnv({ ADMIN_SENHA: SENHA_B }, async () => {
    const r = await admin(SENHA_B);
    assert.equal(r.status, 503);
    const h = await r.text();
    assert.match(h, /Senhas repetidas.*ADMIN_SENHA.*é igual à senha do painel de <code>loja-b<\/code>/s);
    assert.ok(!h.includes(SENHA_B), "não mostra o valor");
    assert.equal((await admin("errada-mas-com-mais-de-20-caracteres")).status, 401);
    assert.equal((await painel("loja-b", SENHA_B)).status, 503, "a senha do admin não abre o painel do cliente");
    assert.equal((await painel("distribuidora-teste", "s3nha")).status, 200, "os outros painéis seguem");
    assert.deepEqual(clientes.senhasRepetidas().admin, ["loja-b"]);
    assert.equal(itensGlobais().find(i => i.id === "g_senhas").estado, "falta");
  });
});

// ---------- IA (fetch simulado) ----------
const fetchMeta = globalThis.fetch;
let chamadas = 0, resposta = null;
globalThis.fetch = async (url, opt = {}) => {
  if (String(url) === URL_IA) { chamadas++; return resposta(); }
  return fetchMeta(url, opt);
};
const ok = (obj) => () => new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(obj) }] }), { status: 200 });
const FRASE = "quero 2 botijões e uma água grande";
async function comIA(ia, fn) {
  Object.assign(process.env, { IA_ATIVA: "1", ANTHROPIC_API_KEY: "chave-ficticia-de-teste" });
  cfg.ia = { ativa: true, ...ia };
  try { return await fn(); } finally { delete process.env.IA_ATIVA; delete process.env.ANTHROPIC_API_KEY; cfg.ia = { ativa: false }; resposta = null; }
}
const limparIA = () => { for (const k of diag.chaves()) if (k.includes(":ia:") || k.includes(":ia_")) diag.mem.delete(k); };

test("N-22: reenvio da Meta (mesmo id) e 'Reprocessar' do painel não chamam a IA de novo", async () => {
  limparIA();
  await comIA({}, async () => {
    resposta = ok({ intencao: "pedido", itens: [{ id: "gas13", qtd: 2 }] });
    const de = novoCliente();
    await post(de, T("oi"));
    // 1ª tentativa: a IA responde e depois o banco falha ao gravar a sessão (erro de processamento)
    let falhar = true;
    diag.aoComando = (c, k) => { if (falhar && c === "SET" && String(k).endsWith(`:s:${de}`)) { falhar = false; throw Object.assign(new Error("simulado"), { code: "redis_simulado" }); } };
    const raw = JSON.stringify(corpoMeta(de, T(FRASE), { id: "wamid.ia-repetida" }));
    let r;
    try { r = await postRaw(raw, { "x-hub-signature-256": assinar(raw) }); } finally { diag.aoComando = null; }
    assert.equal(r.status, 500, "a Meta vai reenviar");
    assert.equal(chamadas, 1);
    // reenvio da Meta (mesmo corpo, mesmo id): usa o resultado guardado
    r = await postRaw(raw, { "x-hub-signature-256": assinar(raw) });
    assert.equal(r.status, 200);
    assert.equal(chamadas, 1, "não chamou a IA de novo");
    assert.deepEqual((await store.getSessao(de)).itens, [{ id: "gas13", qtd: 2 }], "e o resultado guardado foi usado");
    // "Reprocessar" do painel (fila de falhas) com o mesmo id
    await wh.processarValor(corpoMeta(de, T(FRASE), { id: "wamid.ia-repetida" }).entry[0].changes[0].value, HOST, { reprocessar: true, ctx });
    assert.equal(chamadas, 1, "reprocessar também não chama");
    // mensagem nova (outro id) chama normalmente
    await post(de, T("menu"));
    await post(de, T(FRASE));
    assert.equal(chamadas, 2);
    assert.ok(!diag.chaves().some(k => k.includes(":ia:") && k.includes(de)), "chaves da IA sem o telefone");
  });
  chamadas = 0;
});

test("N-20: teto por cliente/dia e por contato/dia: acima dele a API não é chamada e o roteiro segue", async () => {
  limparIA();
  await comIA({ maxPorDia: 3, maxPorContatoDia: 2 }, async () => {
    resposta = ok({ intencao: "outro", itens: [] });
    const de = novoCliente();
    await post(de, T("oi"));
    for (let i = 0; i < 3; i++) await post(de, T(FRASE + " " + i));
    assert.equal(chamadas, 2, "contato: no máximo 2 por dia");
    const r = await post(de, T(FRASE));
    assert.match(texto(r.cliente[0]), /Temos mais de uma opção/, "roteiro normal (BUG-32: oferece gás e água)");
    const outro = novoCliente();
    await post(outro, T("oi"));
    await post(outro, T(FRASE)); await post(outro, T(FRASE + "!"));
    assert.equal(chamadas, 3, "cliente: no máximo 3 por dia");
    const c = await store.contadores(["ia_chamada", "ia_bloqueada", "ia_falhou"]);
    assert.equal(c.ia_chamada, 3); assert.ok(c.ia_bloqueada >= 3); assert.equal(c.ia_falhou, 0);
    // visível no admin (só números)
    const h = await (await admin(SENHA_ADM, "/admin/clientes")).text();
    assert.match(h, /IA hoje<\/dt><dd>3 chamada\(s\) de 3 · 0 falha\(s\) · \d+ bloqueada\(s\)/);
  });
  chamadas = 0;
});

test("N-20: disjuntor: N falhas seguidas pausam a IA (log ia_pausada); sucesso zera a sequência", async () => {
  limparIA();
  await comIA({ disjuntorFalhas: 3, pausaMin: 10, maxPorContatoDia: 100 }, async () => {
    resposta = () => new Response("erro", { status: 529 });
    const logs = []; const orig = console.error; console.error = (...a) => logs.push(a.join(" "));
    try {
      const de = novoCliente();
      await post(de, T("oi"));
      for (let i = 0; i < 5; i++) await post(de, T(FRASE + " " + i));
    } finally { console.error = orig; }
    assert.equal(chamadas, 3, "3 falhas e para");
    assert.ok(logs.some(l => l.includes('"evento":"ia_pausada"') && l.includes('"falhas":3')));
    assert.equal((await store.usoIA("1")).pausada, true);
    assert.match(await (await admin(SENHA_ADM, "/admin/clientes")).text(), /pausada \(disjuntor\)/);
    // pausa acabou: um sucesso zera a sequência
    for (const k of diag.chaves()) if (k.endsWith(":ia:pausa")) diag.mem.delete(k);
    resposta = ok({ intencao: "outro", itens: [] });
    const de2 = novoCliente();
    await post(de2, T("oi")); await post(de2, T(FRASE));
    assert.equal(chamadas, 4);
    assert.ok(!diag.chaves().some(k => k.endsWith(":ia:seq")));
  });
  chamadas = 0;
});

test("N-20: config da IA validada (faixas), padrões quando ausente", () => {
  const erros = (ia) => clientes.validarCliente({ ...cfg, ia });
  assert.deepEqual(erros({ ativa: false, maxPorDia: 50, maxPorContatoDia: 3, disjuntorFalhas: 5, pausaMin: 10 }), []);
  assert.ok(erros({ ativa: false, maxPorDia: 0 }).some(e => /ia\.maxPorDia: inteiro de 1 a 10000/.test(e)));
  assert.ok(erros({ ativa: false, teto: 5 }).some(e => /ia\.teto: desconhecido/.test(e)));
  assert.ok(erros({ ativa: false, maxPorContatoDia: 1.5 }).some(e => /ia\.maxPorContatoDia/.test(e)));
});
