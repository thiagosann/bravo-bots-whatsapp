// Painel admin (/admin) e /api/saude: login, limite de tentativas, CSRF, nenhum valor de variável na tela, checklist,
// isolamento (só agregados, nenhum dado pessoal), escape, gerador de config aceito pelo loader e carimbo do webhook.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { cfg, clientes, store, diag, post, novoCliente, T, ABERTO, PHONE_ID } from "./ajuda.mjs";
import { registrarBot, botPorId } from "../lib/bots.js";
import { checklist, gerarConfig, sugerirSlug } from "../lib/admin.js";

const adm = await import("../api/admin.js");
const saude = await import("../api/saude.js");
const HOST = "https://bot.teste";
const SENHA = "senha-do-admin-de-teste-com-30c";
process.env.ADMIN_SENHA = SENHA;
const basic = (s, u = "adm") => ({ authorization: "Basic " + Buffer.from(`${u}:${s}`).toString("base64") });
const AUTH = basic(SENHA);
let ipSeq = 0;
const ipNovo = () => `192.0.2.${++ipSeq}`;
const get = (caminho, headers = {}) => adm.GET(new Request(HOST + caminho, { headers }));
const postForm = (caminho, campos, headers = {}) => adm.POST(new Request(HOST + caminho, {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(campos).toString(),
}));
// trecho do HTML de um cartão (do nome até o próximo cartão)
const cartao = (h, nome) => { const i = h.indexOf(`<b>${nome}</b>`); assert.ok(i >= 0, nome); const f = h.indexOf(`<div class="card">`, i); return h.slice(i, f < 0 ? undefined : f); };
const PAGINAS = ["/admin", "/admin/bots", "/admin/clientes", "/admin/clientes/distribuidora-teste", "/admin/novo-cliente"];
const comEnv = async (vars, fn) => {
  const antes = Object.fromEntries(Object.keys(vars).map(k => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { return await fn(); } finally { for (const [k, v] of Object.entries(antes)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
};

// Cliente completo (fictício): variáveis próprias, privacidade preenchida, recebe webhook pelo phone_id 777
const COMPLETO = { ...structuredClone(cfg), slug: "loja-completa", nome: "Loja Completa", privacidade: { contato: "a gerência pelo 0800", link: "" },
  env: { phoneId: "WA_PHONE_ID__LOJA_COMPLETA", token: ["WA_TOKEN__LOJA_COMPLETA", "WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LOJA_COMPLETA", pix: "PIX_CHAVE__LOJA_COMPLETA", senhaPainel: "PAINEL_SENHA__LOJA_COMPLETA" } };
// Cliente incompleto: sem variáveis, inativo, sem modelo de aviso, sem horário
const INCOMPLETO = { ...structuredClone(cfg), slug: "loja-incompleta", nome: "Loja Incompleta", ativo: false, modeloAviso: null, horario: undefined,
  env: { phoneId: "WA_PHONE_ID__LOJA_INCOMPLETA", token: ["WA_TOKEN__LOJA_INCOMPLETA", "WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LOJA_INCOMPLETA", senhaPainel: "PAINEL_SENHA__LOJA_INCOMPLETA" } };
delete INCOMPLETO.horario;
clientes.CLIENTES.push(COMPLETO, INCOMPLETO);
Object.assign(process.env, { WA_PHONE_ID__LOJA_COMPLETA: "777", EQUIPE_WA__LOJA_COMPLETA: "5588977770000", PAINEL_SENHA__LOJA_COMPLETA: "senha-do-painel-completa-1234", PIX_CHAVE__LOJA_COMPLETA: "pix-completa" });

// ---------- login ----------
test("sem ADMIN_SENHA: tudo 401 igual (sem dica), com ou sem senha", async () => {
  await comEnv({ ADMIN_SENHA: undefined }, async () => {
    const respostas = [await get("/admin"), await get("/admin", basic("")), await get("/admin", basic("qualquer")), await get("/admin/clientes", AUTH), await postForm("/admin/novo-cliente", { csrf: "x" }, AUTH)];
    for (const r of respostas) {
      assert.equal(r.status, 401);
      assert.equal(await r.text(), "Senha necessária");
      assert.match(r.headers.get("www-authenticate"), /^Basic realm="Admin Bravo"/);
    }
  });
});

test("senha errada 401; certa 200 em todas as telas; Bearer e Basic sem ':' = 401", async () => {
  const ip = { "x-forwarded-for": ipNovo() };
  for (const p of PAGINAS) {
    assert.equal((await get(p)).status, 401, p);
    assert.equal((await get(p, { ...ip, ...basic("errada") })).status, 401, p);
    const r = await get(p, AUTH);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get("content-type"), /text\/html/);
  }
  assert.equal((await get("/admin", { authorization: "Bearer " + SENHA })).status, 401);
  assert.equal((await get("/admin", { ...ip, authorization: "Basic " + Buffer.from(SENHA).toString("base64") })).status, 401);
  assert.equal((await get("/admin/nao-existe", AUTH)).status, 404);
  assert.equal((await get("/admin/clientes/%E0%A4%A", AUTH)).status, 404, "URL malformada = 404, não 500");
  assert.equal((await get("/admin/nao-existe")).status, 401, "sem senha não revela o que existe");
  // pelo rewrite da Vercel (/api/admin?p=...&c=...)
  assert.equal((await get("/api/admin?p=clientes&c=distribuidora-teste", AUTH)).status, 200);
  assert.equal((await get("/api/admin?p=bots", AUTH)).status, 200);
});

test("senha fraca na Vercel: errada 401, certa 503 'senha fraca'; fora da Vercel abre", async () => {
  await comEnv({ ADMIN_SENHA: "curta", VERCEL: "1" }, async () => {
    adm._teste.limparLimiteMemoria();
    assert.equal((await get("/admin", { "x-forwarded-for": ipNovo(), ...basic("errada") })).status, 401);
    const r = await get("/admin", basic("curta"));
    assert.equal(r.status, 503);
    assert.match(await r.text(), /Senha do admin fraca/);
    assert.equal((await get("/admin", basic("curta")).then(x => x.status)), 503);
  });
  await comEnv({ ADMIN_SENHA: "curta" }, async () => assert.equal((await get("/admin", basic("curta"))).status, 200));
});

test("limite: 10 senhas erradas bloqueiam o IP (429, mesmo com a certa); outro IP segue; chave adm:rl:<hash> sem o IP", async () => {
  const ip = "203.0.113.77";
  for (let i = 0; i < 15; i++) assert.equal((await get("/admin", { "x-forwarded-for": ip })).status, 401, "sem Authorization não conta");
  for (let i = 0; i < 10; i++) assert.equal((await get("/admin", { "x-forwarded-for": ip, ...basic("errada" + i) })).status, 401);
  const r = await get("/admin", { "x-forwarded-for": ip, ...AUTH });
  assert.equal(r.status, 429); assert.equal(r.headers.get("retry-after"), "900");
  assert.equal((await postForm("/admin/novo-cliente", { csrf: adm.tokenCsrf() }, { "x-forwarded-for": ip, ...AUTH })).status, 429);
  assert.equal((await get("/admin", { "x-forwarded-for": "203.0.113.78", ...AUTH })).status, 200);
  const chaves = diag.chaves();
  assert.ok(chaves.some(k => /^adm:rl:[0-9a-f]{24}$/.test(k)), "chave global do admin");
  assert.ok(!chaves.some(k => k.includes("203.0.113")), "IP não guardado em claro");
  assert.ok(!chaves.some(k => k.startsWith("t:") && k.includes(":rl:") && k.includes("adm")), "não usa prefixo de cliente");
});

test("limite sem banco na Vercel: em memória por instância", async () => {
  await comEnv({ VERCEL: "1" }, async () => {
    adm._teste.limparLimiteMemoria();
    const ip = "203.0.113.90", rlAntes = diag.chaves().filter(k => k.startsWith("adm:rl:")).length;
    for (let i = 0; i < 10; i++) await get("/admin", { "x-forwarded-for": ip, ...basic("x" + i) });
    assert.equal((await get("/admin", { "x-forwarded-for": ip, ...AUTH })).status, 429);
    assert.equal((await get("/admin", { "x-forwarded-for": "203.0.113.91", ...AUTH })).status, 200, "outro IP segue");
    assert.equal(diag.chaves().filter(k => k.startsWith("adm:rl:")).length, rlAntes, "sem banco: nada no Redis");
  });
  adm._teste.limparLimiteMemoria();
});

// ---------- CSRF ----------
test("CSRF: POST sem token, token errado, outra origem ou cross-site = 403; certo = 200; sem senha = 401", async () => {
  const ok = { nome: "Pizzaria Teste", bot: "gas-agua", dias: "seg", abre: "08:00", fecha: "18:00", taxa: "0", pagamentos: "pix" };
  const casos = [[{}, {}], [{ csrf: "0".repeat(64) }, {}], [{ csrf: adm.tokenCsrf() }, { origin: "https://malicioso.example" }],
    [{ csrf: adm.tokenCsrf() }, { referer: "https://malicioso.example/x" }], [{ csrf: adm.tokenCsrf() }, { "sec-fetch-site": "cross-site" }]];
  for (const [extra, h] of casos) assert.equal((await postForm("/admin/novo-cliente", { ...ok, ...extra }, { ...AUTH, ...h })).status, 403, JSON.stringify(h));
  const alheio = await comEnv({ ADMIN_SENHA: "outra-senha-qualquer-com-mais-de-20" }, () => adm.tokenCsrf());
  assert.equal((await postForm("/admin/novo-cliente", { ...ok, csrf: alheio }, AUTH)).status, 403, "token de outra senha");
  assert.equal((await postForm("/admin/novo-cliente", { ...ok, csrf: adm.tokenCsrf() })).status, 401);
  const r = await postForm("/admin/novo-cliente", { ...ok, csrf: adm.tokenCsrf() }, { ...AUTH, origin: HOST });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /clientes\/pizzaria-teste\/config\.js/);
  // a página de formulário traz o token
  assert.match(await (await get("/admin/novo-cliente", AUTH)).text(), /name="csrf" value="[0-9a-z]+\.[\w-]{16}\.[\w-]{43}"/);
});

// ---------- nenhum valor de variável ----------
test("nenhuma resposta do admin contém valor de variável (valores falsos únicos em todas)", async () => {
  const marca = (n) => `VALOR-SECRETO-${n}-${Math.random().toString(36).slice(2, 10)}`;
  const vars = {
    WHATSAPP_TOKEN: marca("tok"), APP_SECRET: marca("app"), VERIFY_TOKEN: marca("ver"), WHATSAPP_PHONE_ID: marca("pid"), DISTRIBUIDORA_WA: "5588" + Date.now().toString().slice(-9),
    PAINEL_SENHA: marca("painel"), PIX_CHAVE: marca("pix"), WA_TOKEN__LOJA_COMPLETA: marca("tok2"), PIX_CHAVE__LOJA_COMPLETA: marca("pix2"),
    PAINEL_SENHA__LOJA_COMPLETA: marca("painel2"), WA_PHONE_ID__LOJA_COMPLETA: marca("pid2"), EQUIPE_WA__LOJA_COMPLETA: "5585" + Date.now().toString().slice(-9),
    ANTHROPIC_API_KEY: marca("ia"),
  };
  const coletar = async () => {
    const htmls = [];
    for (const p of [...PAGINAS, "/admin/clientes/loja-completa", "/admin/clientes/loja-incompleta"]) {
      const r = await get(p, AUTH); htmls.push(await r.text() + JSON.stringify([...r.headers]));
    }
    const g = await postForm("/admin/novo-cliente", { nome: "Loja Nova", bot: "gas-agua", dias: "seg", abre: "08:00", fecha: "18:00", taxa: "0", pagamentos: "pix", csrf: adm.tokenCsrf() }, AUTH);
    htmls.push(await g.text());
    htmls.push(await (await saude.GET(new Request(HOST + "/api/saude"))).text());
    return htmls.join("\n");
  };
  await comEnv(vars, async () => {
    const tudo = await coletar();
    for (const [k, v] of Object.entries(vars)) assert.ok(!tudo.includes(v), `vazou ${k}`);
    assert.ok(!tudo.includes(SENHA), "vazou ADMIN_SENHA");
    assert.ok(tudo.includes("PAINEL_SENHA__LOJA_INCOMPLETA"), "o NOME da variável aparece (é o que o Thiago precisa)");
  });
  // com Redis "configurado" (rede bloqueada no teste: o banco falha) os valores do Redis também não aparecem
  const kv = { KV_REST_API_URL: "https://" + marca("kvurl").toLowerCase() + ".example", KV_REST_API_TOKEN: marca("kvtok") };
  await comEnv(kv, async () => {
    const tudo = await coletar();
    for (const [k, v] of Object.entries(kv)) assert.ok(!tudo.includes(v), `vazou ${k}`);
    assert.match(tudo, /erro ao ler o banco/);
  });
});

// ---------- checklist ----------
test("checklist: cliente completo = tudo ✅ (função pura com todas as variáveis)", () => {
  const env = { ...process.env, WHATSAPP_TOKEN: "x", APP_SECRET: "x", VERIFY_TOKEN: "x", KV_REST_API_URL: "x", KV_REST_API_TOKEN: "x", ADMIN_SENHA: "a".repeat(20), WA_TOKEN__LOJA_COMPLETA: "t" };
  const itens = checklist(COMPLETO, { env, origem: HOST, ultimoWebhook: ABERTO.getTime() });
  const ruins = itens.filter(i => i.estado === "falta" || i.estado === "opcional");
  assert.deepEqual(ruins, []);
  assert.deepEqual(itens.filter(i => i.estado === "info").map(i => i.id), ["status"]);
  assert.match(itens.find(i => i.id === "webhook").detalhe, /última mensagem/);
  assert.match(itens.find(i => i.id === "modeloAviso").detalhe, /aviso_novo_pedido/);
  for (const i of itens) assert.equal(i.faca, "");
});

test("checklist na tela: incompleto mostra ❌ com o NOME exato da variável e onde fazer; completo recebe webhook", async () => {
  const h = await (await get("/admin/clientes/loja-incompleta", AUTH)).text();
  const estado = (id) => h.match(new RegExp(`<li class="(\\w+)" data-item="${id}">`))?.[1];
  for (const id of ["phoneId", "equipe", "senhaPainel", "senhaForte", "modeloAviso", "horario", "privacidade", "ativo", "webhook", "g_redis"]) assert.equal(estado(id), "falta", id);
  assert.equal(estado("config"), "ok"); assert.equal(estado("bot"), "ok"); assert.equal(estado("pix"), "opcional"); assert.equal(estado("tokenProprio"), "opcional");
  assert.ok(h.includes("Vercel › projeto › Settings › Environment Variables: criar WA_PHONE_ID__LOJA_INCOMPLETA"));
  assert.ok(h.includes("criar EQUIPE_WA__LOJA_INCOMPLETA") && h.includes("criar PAINEL_SENHA__LOJA_INCOMPLETA"));
  assert.ok(h.includes("Meta › app › WhatsApp › Configuration: Callback URL = https://bot.teste/api/webhook"));
  assert.ok(h.includes(`value="https://bot.teste/api/webhook"`), "link do webhook para copiar");
  // completo: antes do 1º webhook ❌, depois ✅ com a hora
  let c = await (await get("/admin/clientes/loja-completa", AUTH)).text();
  assert.match(c, /<li class="falta" data-item="webhook">/);
  for (const id of ["phoneId", "equipe", "senhaPainel", "senhaForte", "pix", "modeloAviso", "horario", "privacidade", "ativo", "config", "bot"]) assert.match(c, new RegExp(`<li class="ok" data-item="${id}">`), id);
  const r = await post(novoCliente(), T("oi"), { phoneId: "777" });
  assert.equal(r.status, 200);
  c = await (await get("/admin/clientes/loja-completa", AUTH)).text();
  assert.match(c, /<li class="ok" data-item="webhook">✅ <b>Webhook já recebeu mensagem deste número<\/b> <span class="fraco">última mensagem: 02\/12, 10:00<\/span>/);
  assert.equal((await get("/admin/clientes/nao-existe", AUTH)).status, 404);
  // bot em teste com cliente em produção = ❌
  const prod = checklist({ ...COMPLETO, status: "producao" }, { ultimoWebhook: null });
  assert.equal(prod.find(i => i.id === "bot").estado, "falta");
  assert.equal(prod.find(i => i.id === "webhook").estado, "falta");
  assert.equal(checklist(COMPLETO, {}).find(i => i.id === "webhook").estado, "info", "sem banco: não dá para saber");
});

// ---------- carimbo do webhook ----------
test("carimbo t:<slug>:ult_webhook: gravado na mensagem recebida (hora), não no status; no máximo 1 por minuto por instância", async () => {
  const chave = "t:distribuidora-teste:ult_webhook";
  diag.mem.delete(chave);
  const sets = [];
  diag.aoComando = (c, k) => { if (c === "SET" && k === chave) sets.push(k); };
  try {
    await post(novoCliente(), T("oi"));
    await post(novoCliente(), T("oi"));
  } finally { diag.aoComando = null; }
  assert.equal(diag.mem.get(chave), String(ABERTO.getTime()));
  assert.equal(sets.length, 1, "1 gravação por minuto");
  assert.equal(await store.ultimoWebhook(), ABERTO.getTime());
  // só status (sem mensagem) não carimba
  diag.mem.delete("t:loja-incompleta:ult_webhook");
  const { processarValor } = await import("../api/webhook.js");
  await processarValor({ metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: "wamid.zz", status: "delivered", recipient_id: "5588900000000" }] });
  diag.mem.delete(chave);
  await processarValor({ metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: "wamid.zz2", status: "delivered", recipient_id: "5588900000000" }] });
  assert.equal(diag.mem.get(chave), undefined);
});

// ---------- isolamento ----------
test("isolamento: agregados por cliente corretos e nenhum nome/telefone/endereço/texto de conversa no admin", async () => {
  const C = { ...structuredClone(cfg), slug: "loja-isolada", nome: "Loja Isolada",
    env: { phoneId: "WA_PHONE_ID__LOJA_ISOLADA", equipe: "EQUIPE_WA__LOJA_ISOLADA", senhaPainel: "PAINEL_SENHA__LOJA_ISOLADA" } };
  clientes.CLIENTES.push(C);
  const st = clientes.contexto(C).st, hoje = st.hoje();
  const ontem = new Date(ABERTO.getTime() - 86400e3), dOntem = st.hoje(ontem), dVelho = st.hoje(new Date(ABERTO.getTime() - 10 * 86400e3));
  const pessoais = ["Joana Pessoal Única", "5588912340001", "Rua Secreta do Isolamento, 77", "Beco Sigiloso 9", "Texto da conversa sigiloso"];
  const ped = (total, dia, extra = {}) => st.novoPedido({ telefone: pessoais[1], nomeCliente: pessoais[0], itens: [{ id: "gas13", qtd: 1 }], total, endereco: pessoais[2], referencia: pessoais[3], pagamento: "pix", troco: "", ...extra }, dia);
  await ped(11.5); await ped(20);
  const c = await ped(999); await st.salvarPedido({ ...c, status: "cancelado" });   // cancelado não conta
  await ped(7, dOntem);                                                              // semana sim, hoje não
  await ped(500, dVelho);                                                            // fora dos 7 dias
  // outro cliente: não entra nos números deste
  await clientes.contexto(COMPLETO).st.novoPedido({ telefone: "5588912340002", nomeCliente: "Outro", itens: [], total: 4321, pagamento: "pix" });
  // conversas: 2 ativas, 1 pediu atendente sem ninguém assumir, 1 assumida
  await st.registrarEntrada(pessoais[1], { nome: pessoais[0], texto: pessoais[4] });
  await st.setSessao(pessoais[1], { etapa: "humano" });
  await st.registrarEntrada("5588912340003", { nome: "Fulano Sigiloso", texto: "oi" });
  await st.setSessao("5588912340003", { etapa: "humano", assumidoPor: "Ana" });
  pessoais.push("Fulano Sigiloso", "5588912340003", "5588912340002");

  const r = await st.resumoAdmin();
  assert.deepEqual(r.pedidosHoje, { n: 2, total: 31.5 });
  assert.deepEqual(r.pedidosSemana, { n: 3, total: 38.5 });
  assert.equal(r.conversasAtivas, 2); assert.equal(r.precisaAtendente, 1);
  assert.equal(r.ultimaEntrada, ABERTO.getTime());
  assert.equal(r.falhasNaFila, 0);
  const texto = JSON.stringify(r);
  for (const p of pessoais) assert.ok(!texto.includes(p), "resumo só com números: " + p);
  assert.equal(hoje, "2026-12-02");

  const h = await (await get("/admin/clientes", AUTH)).text();
  const card = cartao(h, "Loja Isolada");
  assert.match(card, /pedidos hoje<\/dt><dd>2 · R\$ 31,50/);
  assert.match(card, /7 dias<\/dt><dd>3 · R\$ 38,50/);
  assert.match(card, /conversas ativas<\/dt><dd>2 \(24 h\)/);
  assert.match(card, /precisa de atendente<\/dt><dd><b class="err">1<\/b>/);
  assert.match(card, /última mensagem<\/dt><dd>02\/12, 10:00/);
  assert.match(card, /número<\/dt><dd><span class="err">configurado: não/);
  assert.ok(card.includes(`href="/painel/loja-isolada"`) && card.includes(`href="/painel/loja-isolada/conversas"`));
  const tudo = [h, ...await Promise.all(PAGINAS.concat("/admin/clientes/loja-isolada").map(async p => (await get(p, AUTH)).text()))].join("\n");
  for (const p of pessoais) assert.ok(!tudo.includes(p), "dado pessoal no admin: " + p);
  assert.ok(!card.includes("4321"), "total do outro cliente não aparece neste");
  assert.match(cartao(h, "Loja Completa"), /R\$ 4321,00/, "aparece no cartão do dono");
});

test("sem banco (Vercel sem Redis): mostra bots, clientes e variáveis e avisa 'banco não configurado' nos números", async () => {
  await comEnv({ VERCEL: "1" }, async () => {
    const h = await (await get("/admin/clientes", AUTH)).text();
    assert.match(h, /Banco não configurado/);
    assert.match(h, /pedidos hoje<\/dt><dd>banco não configurado/);
    assert.ok(h.includes("Distribuidora (teste)") && h.includes("configurado: sim"));
    const v = await (await get("/admin", AUTH)).text();
    assert.match(v, /Banco não configurado/);
    // não depende da lista exata de clientes do repositório (o cliente-modelo é inativo)
    const inativos = clientes.CLIENTES.filter(c => c?.ativo === false).length;
    assert.ok(inativos >= 1);
    assert.match(v, new RegExp(`teste \\d+ · produção 0 · inativo ${inativos}<`));
    const ck = await (await get("/admin/clientes/distribuidora-teste", AUTH)).text();
    assert.match(ck, /<li class="info" data-item="webhook">/);
  });
});

test("visão geral: contadores e alertas (variável faltando, senha fraca, avisos falhos, fila de erros, equipe vazia)", async () => {
  const C = { ...structuredClone(cfg), slug: "loja-alertas", nome: "Loja Alertas",
    env: { phoneId: "WA_PHONE_ID__LOJA_ALERTAS", equipe: "EQUIPE_WA__LOJA_ALERTAS", senhaPainel: "PAINEL_SENHA__LOJA_ALERTAS" } };
  clientes.CLIENTES.push(C);
  process.env.PAINEL_SENHA__LOJA_ALERTAS = "curta";
  const st = clientes.contexto(C).st;
  await st.somar("aviso_falhou"); await st.somar("aviso_falhou"); await st.somar("equipe_vazia");
  await st.guardarFalha({ value: { messages: [] }, motivo: "x", wa: "5588912349999" });
  const h = await (await get("/admin", AUTH)).text();
  const card = cartao(h, "Loja Alertas");
  assert.ok(card.includes("variável faltando: WA_PHONE_ID__LOJA_ALERTAS, EQUIPE_WA__LOJA_ALERTAS"));
  assert.ok(card.includes("senha do painel fraca"));
  assert.ok(card.includes("equipe vazia"));
  assert.ok(card.includes("avisos que falharam hoje: 2"));
  assert.ok(card.includes("mensagens com erro na fila: 1"));
  assert.ok(!h.includes("5588912349999"));
  assert.match(h, /<div class="fraco">Bots<\/div><div class="num">\d+<\/div>/);
  assert.match(h, /data-item="g_redis"/, "falta global aparece na visão geral");
});

test("bots: nome, id, ramo, versão, status e clientes; bot inválido mostra o erro (escapado, cortado)", async () => {
  const { ERROS_BOTS } = await import("../lib/bots.js");
  ERROS_BOTS.push({ id: "quebrado", erro: "ramos/quebrado/instrucoes.md (linha 3): <b>campo</b> " + "x".repeat(500) });
  try {
    const h = await (await get("/admin/bots", AUTH)).text();
    assert.ok(h.includes("Bot de Gás e Água") && h.includes("<code>gas-agua</code>") && h.includes("1.0.0"));
    assert.match(h, /clientes<\/dt><dd>.*href="\/admin\/clientes\/distribuidora-teste"/);
    assert.ok(h.includes("erro de carga") && h.includes("&lt;b&gt;campo&lt;/b&gt;") && !h.includes("<b>campo</b>"));
    assert.ok(!h.includes("x".repeat(400)), "erro cortado");
  } finally { ERROS_BOTS.pop(); }
});

// ---------- escape ----------
test("escape: nome de cliente e de bot maliciosos não viram HTML; slug malicioso na URL = 404 sem eco", async () => {
  const base = botPorId("gas-agua");
  registrarBot({ ...base, id: "bot-mau", nome: `<img src=x onerror=alert(1)>`, ramo: `"><script>alert(2)</script>` });
  clientes.CLIENTES.push({ ...structuredClone(cfg), slug: "loja-mau", nome: `<script>alert("x")</script>&`, bot: "bot-mau",
    env: { phoneId: "WA_PHONE_ID__LOJA_MAU", equipe: "EQUIPE_WA__LOJA_MAU", senhaPainel: "PAINEL_SENHA__LOJA_MAU" } });
  const tudo = (await Promise.all([...PAGINAS, "/admin/clientes/loja-mau"].map(async p => (await get(p, AUTH)).text()))).join("\n");
  assert.ok(!tudo.includes("<script>alert"), "script não injetado");
  assert.ok(!tudo.includes("<img src=x"), "img não injetada");
  assert.ok(tudo.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;"));
  assert.ok(tudo.includes("&lt;img src=x onerror=alert(1)&gt;"));
  const r = await get("/admin/clientes/%3Cscript%3Ealert(1)%3C%2Fscript%3E", AUTH);
  assert.equal(r.status, 404);
  assert.ok(!(await r.text()).includes("<script>alert"));
});

test("cabeçalhos: CSP com nonce (script e style do próprio HTML), DENY, nosniff, no-store, noindex", async () => {
  const r = await get("/admin/novo-cliente", AUTH);
  const csp = r.headers.get("content-security-policy");
  const nonce = csp.match(/script-src 'nonce-([^']+)'/)[1];
  assert.match(csp, /default-src 'none'/); assert.match(csp, /frame-ancestors 'none'/);
  const h = await r.text();
  assert.ok(h.includes(`<script nonce="${nonce}">`) && h.includes(`<style nonce="${nonce}">`));
  assert.ok(!/innerHTML/.test(h), "script sem innerHTML");
  for (const [k, v] of [["x-frame-options", "DENY"], ["x-content-type-options", "nosniff"], ["cache-control", "no-store"], ["x-robots-tag", "noindex, nofollow"]]) assert.equal(r.headers.get(k), v);
  const r2 = await get("/admin");
  assert.equal(r2.headers.get("x-frame-options"), "DENY", "também no 401");
  assert.notEqual(nonce, (await get("/admin/novo-cliente", AUTH)).headers.get("content-security-policy").match(/nonce-([^']+)/)[1], "nonce novo a cada resposta");
});

// ---------- gerador ----------
async function carregar(texto) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-admin-"));
  const arq = path.join(dir, "config.mjs");
  fs.writeFileSync(arq, texto);
  try { return (await import(pathToFileURL(arq).href)).default; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
test("gerador: o config gerado é aceito pelo loader (import + validarCliente), inclusive com nome malicioso e 24 h", async () => {
  const g = gerarConfig({ nome: 'Pizzaria "Zé" `${process.exit(1)}` \\ </textarea>\n// x', bot: "gas-agua", dias: ["seg", "sab"], abre: "08:00", fecha: "18:30", taxa: "5,50", pagamentos: ["pix", "dinheiro"], area: "Centro" });
  assert.deepEqual(g.erros, []);
  assert.equal(g.slug, "pizzaria-ze-process-exit-1-textarea-x");
  const c = await carregar(g.texto);
  assert.deepEqual(clientes.validarCliente(c), []);
  assert.equal(c.nome, 'Pizzaria "Zé" `${process.exit(1)}` \\ </textarea> // x');
  assert.equal(c.ativo, false); assert.equal(c.status, "teste"); assert.equal(c.bot, "gas-agua");
  assert.equal(c.entrega.taxa, 5.5); assert.equal(c.entrega.area, "Centro");
  assert.deepEqual(c.horario.semana.seg, [["08:00", "18:30"]]); assert.deepEqual(c.horario.semana.dom, []);
  assert.deepEqual(c.pagamentos.map(p => p.id), ["pix", "dinheiro"]);
  assert.equal(c.env.phoneId, "WA_PHONE_ID__PIZZARIA_ZE_PROCESS_EXIT_1_TEXTAREA_X");
  assert.deepEqual(g.variaveis.obrigatorias, ["WA_PHONE_ID__PIZZARIA_ZE_PROCESS_EXIT_1_TEXTAREA_X", "EQUIPE_WA__PIZZARIA_ZE_PROCESS_EXIT_1_TEXTAREA_X", "PAINEL_SENHA__PIZZARIA_ZE_PROCESS_EXIT_1_TEXTAREA_X"]);
  assert.match(g.comando, /^npm run novo-cliente -- pizzaria-ze-process-exit-1-textarea-x --bot gas-agua "Pizzaria Zé \{process\.exit\(1\)\}  <\/textarea> \/\/ x"$/);
  assert.ok(!/[$`\\]/.test(g.comando.split("--bot")[1]), "sem $, crase ou barra no comando");
  const h24 = gerarConfig({ nome: "Loja 24h", slug: "loja-24h", bot: "gas-agua", h24: true, taxa: "0", pagamentos: ["cartao"] });
  const c2 = await carregar(h24.texto);
  assert.deepEqual(clientes.validarCliente(c2), []); assert.equal(c2.horario, undefined);
  assert.deepEqual(h24.variaveis.opcionais, ["WA_TOKEN__LOJA_24H"], "sem Pix: não pede a chave");
  // erros
  const e = gerarConfig({ nome: "x", slug: "distribuidora-teste", bot: "nao-existe", dias: [], abre: "18:00", fecha: "08:00", taxa: "-1", pagamentos: [] });
  assert.equal(e.erros.length, 7, e.erros.join("|")); // nome, slug, bot, dias, horas, taxa, pagamentos
  assert.equal(gerarConfig({ nome: "Ok Ok", slug: "_modelo", bot: "gas-agua", h24: true, taxa: "0", pagamentos: ["pix"] }).erros.length, 1);
  assert.equal(sugerirSlug("Água & Gás São João!"), "agua-gas-sao-joao");
});

test("novo-cliente pela tela: gera (texto escapado na página), baixa como arquivo e não grava nada", async () => {
  const antes = clientes.CLIENTES.length, chavesAntes = diag.chaves().length;
  const campos = { nome: "Depósito <b>Bom</b>", slug: "", bot: "gas-agua", dias: "qua", abre: "07:00", fecha: "17:00", taxa: "2", pagamentos: "dinheiro", area: "", csrf: adm.tokenCsrf() };
  const r = await postForm("/admin/novo-cliente", { ...campos, acao: "gerar" }, AUTH);
  const h = await r.text();
  assert.equal(r.status, 200);
  assert.ok(h.includes("clientes/deposito-b-bom-b/config.js") && h.includes("nome: &quot;Depósito &lt;b&gt;Bom&lt;/b&gt;&quot;"));
  assert.ok(h.includes("<code>WA_PHONE_ID__DEPOSITO_B_BOM_B</code>") && h.includes("npm run novo-cliente -- deposito-b-bom-b --bot gas-agua"));
  assert.ok(h.includes("nada é gravado no servidor"));
  const b = await postForm("/admin/novo-cliente", { ...campos, acao: "baixar" }, AUTH);
  assert.equal(b.status, 200);
  assert.match(b.headers.get("content-disposition"), /attachment; filename="config.js"/);
  const c = await carregar(await b.text());
  assert.deepEqual(clientes.validarCliente(c), []);
  const ruim = await postForm("/admin/novo-cliente", { ...campos, slug: "Maiúscula!" }, AUTH);
  assert.equal(ruim.status, 400); assert.match(await ruim.text(), /Slug: de 2 a 41/);
  assert.equal(clientes.CLIENTES.length, antes); assert.equal(diag.chaves().length, chavesAntes, "nada gravado no banco");
});

// ---------- saúde ----------
test("/api/saude: 200, ok, versão do package.json, commit curto se houver; sem nomes de clientes", async () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const r = await saude.GET(new Request(HOST + "/api/saude"));
  assert.equal(r.status, 200);
  const t = await r.text(), j = JSON.parse(t);
  assert.deepEqual(j, { ok: true, versao: pkg.version, commit: null });
  for (const c of clientes.CLIENTES) { assert.ok(!t.includes(c.slug)); assert.ok(!t.includes(c.nome)); }
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  await comEnv({ VERCEL_GIT_COMMIT_SHA: "abcdef1234567890" }, async () => assert.equal((await (await saude.GET()).json()).commit, "abcdef1"));
  await comEnv({ VERCEL_GIT_COMMIT_SHA: "<script>" }, async () => assert.equal((await (await saude.GET()).json()).commit, null));
});
