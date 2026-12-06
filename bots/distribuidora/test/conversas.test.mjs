// Dashboard de conversas: registro, status, lista, não lidas, atendimento pela tela, isolamento, LGPD, escape, CSRF/senha.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wh, pn, clientes, cfg, store, diag, enviados, meta, tempo, ABERTO, DISTRIB, PHONE_ID, novoCliente, post, conversa, irAte, texto, opcoes,
  T, BT, L, LOC, AUDIO,
} from "./ajuda.mjs";

const cv = await import("../api/conversas.js");
const { idConversa, MAX_MSGS_CONVERSA } = await import("../lib/store.js");
const HOST = "https://bot.teste", BASE = HOST + "/painel/distribuidora-teste/conversas";
const basic = (usuario, senha) => ({ authorization: "Basic " + Buffer.from(`${usuario}:${senha}`).toString("base64") });
const AUTH = basic("Ana", "s3nha");
const get = (caminho = "", headers = AUTH) => cv.GET(new Request(BASE + caminho, { headers }));
const getJ = async (caminho, headers = AUTH) => { const r = await get(caminho, headers); assert.equal(r.status, 200, caminho); return r.json(); };
const acao = (campos, headers = { ...AUTH, origin: HOST }) => cv.POST(new Request(BASE + "/acao", {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams({ csrf: pn.tokenCsrf(), ...campos }).toString(),
}));
const ver = (de) => getJ("/ver?id=" + idConversa(de));
async function comRelogio(d, fn) { tempo.relogio.agora = () => d; try { return await fn(); } finally { tempo.relogio.agora = () => ABERTO; } }
const mais = (ms) => new Date(ABERTO.getTime() + ms);
const statusMeta = (id, status, recipient) => wh.processar({ metadata: { phone_number_id: PHONE_ID }, statuses: [{ id, status, recipient_id: recipient, timestamp: "1" }] });
const LISTA_TIT = (id, title) => ({ type: "interactive", interactive: { type: "list_reply", list_reply: { id, title } } });
const BOTAO_TIT = (id, title) => ({ type: "interactive", interactive: { type: "button_reply", button_reply: { id, title } } });

test("registra entrada (texto, escolha com título, localização, mídia) e saída do robô, com hora e direção", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), LISTA_TIT("prod:gas13", "Gás P13 (13 kg)"), BOTAO_TIT("q:2", "2"), BT("mais:nao"), AUDIO, LOC,
    { type: "image", image: { id: "i9", caption: "minha casa" } }]);
  const c = await ver(de);
  const ent = c.msgs.filter(m => m.d === "c").map(m => m.t);
  assert.deepEqual(ent, ["oi", "[escolheu] Gás P13 (13 kg)", "[escolheu] 2", "[escolheu] mais:nao", "[áudio]", "[localização] Casa", "[imagem] minha casa"]);
  const bot = c.msgs.filter(m => m.d === "b");
  assert.ok(bot.length >= 5);
  assert.match(bot[0].t, /Olá!.*\[lista: Ver produtos\]/s);
  assert.ok(bot.every(m => m.st === "enviada" && m.em === ABERTO.getTime()));
  assert.equal(c.msgs[0].d, "c", "ordem cronológica: a 1ª é a do cliente");
  assert.equal(c.nome, "Maria Teste"); assert.match(c.tel, /^\+55 \(88\) •••••-\d{4}$/); assert.equal(c.telCompleto, undefined);
  assert.equal((await getJ("/ver?tel=1&id=" + idConversa(de))).telCompleto, de, "ver telefone");
  assert.ok(!diag.chaves().some(k => k.includes(":cv") && k.includes(de)), "chaves de conversa não levam o telefone");
});

test("status de entrega: entregue → lida; não volta atrás; falhou; desconhecido e 'sent' ignorados", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const w = enviados.at(-2).id; // a última é o aviso de privacidade (mensagem própria); esta é o menu
  await statusMeta(w, "delivered", de);
  assert.equal((await ver(de)).msgs.find(m => m.d === "b").st, "entregue");
  await statusMeta(w, "read", de); await statusMeta(w, "delivered", de); await statusMeta(w, "sent", de);
  assert.equal((await ver(de)).msgs.find(m => m.d === "b").st, "lida");
  await post(de, L("prod:gas13"));
  const w2 = enviados.at(-1).id;
  await statusMeta(w2, "failed", de);
  assert.equal((await ver(de)).msgs.filter(m => m.d === "b").at(-1).st, "falhou");
  const antes = diag.chaves().length;
  await statusMeta("wamid.nao.registrado", "read", novoCliente());
  assert.equal(diag.chaves().length, antes, "status de mensagem não registrada não cria chave");
});

test("lista ordenada pela última atividade; não lidas contam e zeram ao abrir; versão muda", async () => {
  const [a, b, c] = [novoCliente(), novoCliente(), novoCliente()];
  await comRelogio(mais(60e3), () => post(a, T("oi")));
  await comRelogio(mais(120e3), () => post(b, T("oi")));
  await comRelogio(mais(180e3), () => post(c, T("oi")));
  const v1 = (await getJ("/estado")).v;
  await comRelogio(mais(240e3), () => conversa(a, [T("bom dia"), T("tem gás?")]));
  const v2 = (await getJ("/estado")).v;
  assert.notEqual(v1, v2, "mensagem nova muda a versão");
  const l = await getJ("/lista");
  const ids = l.itens.map(x => x.id);
  assert.deepEqual([idConversa(a), idConversa(c), idConversa(b)], ids.filter(id => [a, b, c].map(idConversa).includes(id)));
  const ia = l.itens.find(x => x.id === idConversa(a));
  assert.equal(ia.naoLidas, 3); assert.equal(ia.nome, "Maria Teste"); assert.match(ia.tel, /•••••/); assert.ok(!JSON.stringify(l).includes(a), "lista sem telefone completo");
  assert.ok(ia.ultima.t.length > 0); assert.equal(ia.etapa, "produto");
  await ver(a);
  assert.equal((await getJ("/lista")).itens.find(x => x.id === idConversa(a)).naoLidas, 0);
});

test("pediu atendente: lista avisa e filtra; aviso à equipe traz o link da conversa", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const r = await post(de, T("atendente"));
  assert.equal(r.distrib.length, 1);
  assert.ok(texto(r.distrib[0]).includes(`https://bot.teste/painel/distribuidora-teste/conversas?id=${idConversa(de)}`));
  const it = (await getJ("/lista")).itens.find(x => x.id === idConversa(de));
  assert.equal(it.precisa, true); assert.equal(it.humano, true);
  const filtrada = await getJ("/lista?f=atendente");
  assert.ok(filtrada.itens.length >= 1 && filtrada.itens.every(x => x.precisa));
  assert.ok(filtrada.itens.some(x => x.id === idConversa(de)));
});

test("assumir → robô em silêncio → responder pela tela → devolver ao robô (volta ao menu)", async () => {
  const de = novoCliente(), id = idConversa(de);
  await post(de, T("oi")); await post(de, T("atendente"));
  let r = await acao({ id, acao: "assumir" });
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true });
  let s = await store.getSessao(de);
  assert.equal(s.etapa, "humano"); assert.equal(s.assumidoPor, "Ana"); assert.ok(s.assumidoEm);
  let it = (await getJ("/lista")).itens.find(x => x.id === id);
  assert.equal(it.precisa, false); assert.equal(it.assumidoPor, "Ana");

  // robô em silêncio enquanto assumido (texto, áudio, "oi")
  for (const m of [T("oi, alguém aí?"), AUDIO, T("oi")]) assert.equal((await post(de, m)).cliente.length, 0);
  assert.equal((await store.getSessao(de)).etapa, "humano");

  const antes = enviados.length;
  r = await acao({ id, acao: "responder", texto: "Olá! Aqui é a Ana. <b>Já</b> vejo seu pedido." });
  assert.equal(r.status, 200);
  const env = enviados.slice(antes).map(x => x.body);
  assert.equal(env.length, 1); assert.equal(env[0].to, de); assert.equal(env[0].text.body, "Olá! Aqui é a Ana. <b>Já</b> vejo seu pedido.");
  let c = await ver(de);
  const resp = c.msgs.filter(m => m.d === "a");
  assert.equal(resp.length, 1); assert.equal(resp[0].por, "Ana"); assert.equal(resp[0].st, "enviada");
  assert.ok(c.msgs.some(m => m.d === "s" && /Ana assumiu a conversa/.test(m.t)));
  assert.equal(c.janela.aberta, true);

  r = await acao({ id, acao: "devolver" });
  assert.equal((await r.json()).avisado, true);
  s = await store.getSessao(de);
  assert.equal(s.etapa, "produto"); assert.equal(s.assumidoPor, undefined);
  const menu = enviados.at(-1).body;
  assert.equal(menu.to, de); assert.match(texto(menu), /encerrou o atendimento/); assert.ok(opcoes(menu).includes("Gás P13 (13 kg)"));
  c = await ver(de);
  assert.ok(c.msgs.some(m => m.d === "s" && /devolveu a conversa ao robô/.test(m.t)));
  // o robô volta a atender
  const r2 = await post(de, L("prod:gas13"));
  assert.match(texto(r2.cliente[0]), /Quantos\?/);
});

test("responder sem assumir antes assume sozinho; sessão assumida dura 24 h", async () => {
  const de = novoCliente(), cmds = [];
  await post(de, T("oi"));
  diag.aoComando = (c, ...a) => cmds.push([c, ...a]);
  try { assert.equal((await acao({ id: idConversa(de), acao: "responder", texto: "Oi!" })).status, 200); } finally { diag.aoComando = null; }
  const s = await store.getSessao(de);
  assert.equal(s.etapa, "humano"); assert.equal(s.assumidoPor, "Ana");
  assert.equal(cmds.find(c => c[0] === "SET" && c[1].endsWith(`:s:${de}`)).at(-1), String(86400));
  assert.equal((await post(de, T("obrigado"))).cliente.length, 0, "robô quieto");
});

test("fora da janela de 24 h a resposta é bloqueada (409) e nada é enviado; a tela explica", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const antes = enviados.length;
  await comRelogio(mais(25 * 3600e3), async () => {
    const r = await acao({ id: idConversa(de), acao: "responder", texto: "Oi" });
    assert.equal(r.status, 409); assert.match((await r.json()).erro, /janela de 24 h/);
    const c = await ver(de);
    assert.equal(c.janela.aberta, false);
    // devolver fora da janela muda a sessão mas não manda mensagem
    const d = await acao({ id: idConversa(de), acao: "devolver" });
    assert.equal((await d.json()).avisado, false);
  });
  assert.equal(enviados.length, antes);
  const h = await (await get("")).text();
  assert.match(h, /Fora da janela de 24 h/);
});

test("validação da ação: texto vazio, id inválido, conversa inexistente, ação desconhecida", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  assert.equal((await acao({ id: idConversa(de), acao: "responder", texto: "   " })).status, 400);
  assert.equal((await acao({ id: "../../x", acao: "assumir" })).status, 400);
  assert.equal((await acao({ id: "0".repeat(20), acao: "assumir" })).status, 404);
  assert.equal((await acao({ id: idConversa(de), acao: "apagar" })).status, 400);
  assert.equal((await get("/nada")).status, 404);
  assert.equal((await getJ("/ver?id=" + "0".repeat(20)).catch(() => "404")), "404");
});

test("senha e CSRF: endpoints JSON e página sem senha = 401; ação sem token ou de outra origem = 403", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  const id = idConversa(de);
  for (const c of ["", "/estado", "/lista", "/ver?id=" + id]) {
    assert.equal((await get(c, {})).status, 401, c);
    assert.equal((await get(c, basic("x", "errada"))).status, 401, c);
  }
  const antes = enviados.length;
  assert.equal((await acao({ id, acao: "responder", texto: "x" }, { origin: HOST })).status, 401, "sem senha");
  const semToken = await cv.POST(new Request(BASE + "/acao", { method: "POST", headers: { ...AUTH, origin: HOST, "content-type": "application/x-www-form-urlencoded" }, body: `id=${id}&acao=responder&texto=x` }));
  assert.equal(semToken.status, 403);
  assert.equal((await acao({ id, acao: "responder", texto: "x" }, { ...AUTH, origin: "https://site-malicioso.example" })).status, 403);
  assert.equal((await acao({ id, acao: "assumir" }, { ...AUTH, "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal(enviados.length, antes);
  assert.notEqual((await store.getSessao(de)).etapa, "humano");
  // limite de tentativas vale aqui também
  const ip = { "x-forwarded-for": "203.0.113.77" };
  for (let i = 0; i < 10; i++) await get("/lista", { ...ip, ...basic("x", "errada" + i) });
  assert.equal((await get("/lista", { ...ip, ...AUTH })).status, 429);
});

test("escape: nome e texto maliciosos não viram HTML; página sem innerHTML, com CSP e nonce", async () => {
  const de = novoCliente();
  const ruim = `<img src=x onerror=alert(1)>"'</script><script>alert(2)</script>`;
  await post(de, T(ruim), { nome: ruim });
  const r = await get("");
  const h = await r.text();
  assert.equal(r.status, 200);
  assert.ok(!h.includes("onerror=alert") && !h.includes("alert(2)"), "dado do cliente não vai no HTML");
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(h));
  assert.match(r.headers.get("content-security-policy"), /script-src 'nonce-[A-Za-z0-9+/=]+'/);
  const nonce = r.headers.get("content-security-policy").match(/nonce-([^']+)/)[1];
  assert.ok(h.includes(`<script nonce="${nonce}">`));
  const j = await get("/ver?id=" + idConversa(de));
  assert.match(j.headers.get("content-type"), /^application\/json/); assert.equal(j.headers.get("x-content-type-options"), "nosniff");
  const c = await j.json();
  assert.equal(c.nome, ruim); assert.equal(c.msgs[0].t, ruim, "chega como dado, desenhado com textContent");
  // nome do cliente (config) também é escapado
  const guardado = cfg.nome; cfg.nome = `Loja <script>x()</script>`;
  try { const h2 = await (await get("")).text(); assert.ok(h2.includes("Loja &lt;script&gt;x()&lt;/script&gt;")); assert.ok(!h2.includes("<script>x()")); }
  finally { cfg.nome = guardado; }
});

test("isolamento: cliente A não vê nem age na conversa do cliente B", async () => {
  const B = { ...structuredClone(cfg), slug: "loja-c", nome: "Loja C (teste)",
    env: { phoneId: "WA_PHONE_ID__LOJA_C", token: ["WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LOJA_C", pix: "PIX_CHAVE__LOJA_C", senhaPainel: "PAINEL_SENHA__LOJA_C" } };
  clientes.CLIENTES.push(B);
  Object.assign(process.env, { WA_PHONE_ID__LOJA_C: "789", EQUIPE_WA__LOJA_C: "5588966660000", PAINEL_SENHA__LOJA_C: "senhaC" });
  const de = novoCliente(), id = idConversa(de);
  await post(de, T("segredo da loja C"), { phoneId: "789" });
  const urlC = HOST + "/painel/loja-c/conversas";
  const cGet = (c, h) => cv.GET(new Request(urlC + c, { headers: h }));
  assert.equal((await cGet("/ver?id=" + id, basic("x", "senhaC"))).status, 200);
  assert.equal((await cGet("/ver?id=" + id, AUTH)).status, 401, "senha do A não abre o B");
  assert.equal((await get("/ver?id=" + id)).status, 404, "A não acha a conversa do B pelo id");
  assert.ok(!(await getJ("/lista")).itens.some(x => x.id === id));
  assert.ok(!JSON.stringify(await getJ("/lista")).includes("segredo da loja C"));
  assert.equal((await acao({ id, acao: "responder", texto: "oi" })).status, 404, "A não responde conversa do B");
  const lc = await (await cGet("/lista", basic("x", "senhaC"))).json();
  assert.ok(lc.itens.some(x => x.id === id));
  assert.ok(diag.chaves().filter(k => k.includes(id)).every(k => k.startsWith("t:loja-c:")));
});

test("'apagar meus dados' apaga histórico, índice, não lidas e status da conversa", async () => {
  const de = novoCliente(), id = idConversa(de);
  await conversa(de, [T("oi"), L("prod:gas13")]);
  await statusMeta(enviados.at(-1).id, "delivered", de);
  assert.ok(diag.chaves().some(k => k.includes(id)));
  await post(de, T("apagar meus dados"));
  const r = await post(de, BT("apagar:sim"));
  assert.match(texto(r.cliente[0]), /seus dados foram apagados/);
  assert.ok(!diag.chaves().some(k => k.includes(id)), "nenhuma chave da conversa sobra");
  assert.ok(!(await getJ("/lista")).itens.some(x => x.id === id));
  assert.equal((await get("/ver?id=" + id)).status, 404);
  assert.equal(await store.getSessao(de), null);
});

test("retenção: chaves com o prazo da config (30 dias); mensagens velhas somem; limite de 300 por contato", async () => {
  const de = novoCliente(), id = idConversa(de), cmds = [];
  diag.aoComando = (c, ...a) => cmds.push([c, ...a]);
  try { await post(de, T("oi")); } finally { diag.aoComando = null; }
  const ex = cmds.filter(c => c[0] === "EXPIRE" && c[1].includes(id)).map(c => c.at(-1));
  assert.ok(ex.length >= 2 && ex.every(x => x === String(30 * 86400)));
  assert.equal(cmds.find(c => c[0] === "SET" && c[1].endsWith(`:cvm:${id}`)).at(-1), String(30 * 86400));
  // 31 dias depois: a mensagem velha não aparece e sai do banco
  await comRelogio(mais(31 * 86400e3), async () => {
    await post(de, T("voltei"));
    const c = await ver(de);
    assert.deepEqual(c.msgs.filter(m => m.d === "c").map(m => m.t), ["voltei"]);
  });
  // limite de mensagens
  for (let i = 0; i < MAX_MSGS_CONVERSA + 5; i++) await store.registrarEntrada(de, { nome: "X", texto: "m" + i });
  assert.equal(diag.mem.get(`t:distribuidora-teste:cv:${id}`).length, MAX_MSGS_CONVERSA);
  // config: prazo próprio e validação
  assert.deepEqual(clientes.validarCliente({ ...cfg, retencaoConversasDias: 0 }).filter(e => e.includes("retencaoConversas")).length, 1);
  assert.deepEqual(clientes.validarCliente({ ...cfg, retencaoConversasDias: 7 }), []);
});

test("custo no Redis: versão = 1 comando; lista = 4; conversa = 4 (+2 se havia não lidas); entrada = 8", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  const conta = async (fn) => { let n = 0; diag.aoComando = () => n++; try { await fn(); } finally { diag.aoComando = null; } return n; };
  await get("/estado");
  assert.equal(await conta(() => get("/estado")), 1, "atualização automática: só a versão (senha certa recente fica em cache)");
  assert.equal(await conta(() => store.versaoConversas()), 1);
  assert.equal(await conta(() => store.listarConversas()), 4);
  assert.equal(await conta(() => store.lerConversa(idConversa(de))), 4 + 2);
  assert.equal(await conta(() => store.lerConversa(idConversa(de))), 4);
  assert.equal(await conta(() => store.registrarEntrada(de, { nome: "X", texto: "y" })), 8);
  assert.equal(await conta(() => store.registrarSaida(de, { texto: "y", wamid: "wamid.k" })), 7);
});

test("pedidos ↔ conversas: 'Ver conversa' em cada pedido e navegação entre as telas", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const h = await (await pn.GET(new Request(HOST + "/painel/distribuidora-teste", { headers: AUTH }))).text();
  assert.ok(h.includes(`href="/painel/distribuidora-teste/conversas?id=${idConversa(de)}">Ver conversa`));
  assert.ok(h.includes(`<a href="/painel/distribuidora-teste/conversas">Conversas</a>`));
  const hc = await (await get("")).text();
  assert.ok(hc.includes(`<a href="/painel/distribuidora-teste">Pedidos</a>`));
  // aviso do painel ao cliente ("Saiu para entrega") também entra no histórico
  const p = (await store.pedidosDoDia(store.hoje())).find(x => x.telefone === de);
  await pn.POST(new Request(HOST + "/painel/distribuidora-teste", { method: "POST", headers: { ...AUTH, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ n: p.n, status: "saiu", csrf: pn.tokenCsrf() }).toString() }));
  assert.ok((await ver(de)).msgs.some(m => m.d === "b" && /saiu para entrega/.test(m.t)));
});

test("cliente com conversas: false não registra nada e o dashboard fica desligado (404)", async () => {
  cfg.conversas = false;
  const ctxOff = clientes.contexto(cfg);
  try {
    assert.equal(ctxOff.conversas, false);
    const de = novoCliente(); await post(de, T("oi"));
    assert.ok(!diag.chaves().some(k => k.includes(idConversa(de))));
    assert.equal((await get("/lista")).status, 404);
  } finally { delete cfg.conversas; }
});

test("cache de senha certa não fura o bloqueio: depois de 10 erros do mesmo IP, 429 mesmo com a senha", async () => {
  const ip = { "x-forwarded-for": "198.51.100.200" };
  assert.equal((await get("/estado", { ...ip, ...AUTH })).status, 200);
  assert.equal((await get("/estado", { ...ip, ...AUTH })).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await get("/estado", { ...ip, ...basic("x", "errada" + i) })).status, 401);
  assert.equal((await get("/estado", { ...ip, ...AUTH })).status, 429);
});
