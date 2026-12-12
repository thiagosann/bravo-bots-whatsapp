// Admin 0.8.0 (CRM): página do bot com as instruções do MD (escapadas), bots disponíveis sem cliente, histórico de 14 dias
// e linha do tempo sem dado pessoal, contadores diários (30 dias, prefixo do cliente), busca/filtro/ordenação no servidor,
// cache de 60 s do resumo e botão "Atualizar agora" (POST com CSRF).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cfg, clientes, store, diag, post, novoCliente, pn, T, ABERTO } from "./ajuda.mjs";
import { registrarBot, botPorId, ERROS_BOTS } from "../lib/bots.js";
import { lerInstrucoes } from "../lib/instrucoes.js";
import { lerFiltros, filtrarClientes, secoesBot } from "../lib/admin.js";
import { HIST_TTL } from "../lib/store.js";
import { VERSAO } from "../lib/versao.js";

const adm = await import("../api/admin.js");
const HOST = "https://bot.teste";
const SENHA = "senha-do-admin-de-teste-com-30c";
process.env.ADMIN_SENHA = SENHA;
const AUTH = { authorization: "Basic " + Buffer.from(`adm:${SENHA}`).toString("base64") };
const get = async (caminho) => { const r = await adm.GET(new Request(HOST + caminho, { headers: AUTH })); return { status: r.status, h: await r.text(), r }; };
const postForm = (caminho, campos, headers = {}) => adm.POST(new Request(HOST + caminho, {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...AUTH, ...headers }, body: new URLSearchParams(campos).toString() }));
const MD_GAS = fs.readFileSync(new URL("../ramos/gas-agua/instrucoes.md", import.meta.url), "utf8");
const novoCfg = (slug, nome, extra = {}) => ({ ...structuredClone(cfg), slug, nome, ...extra,
  env: { phoneId: `WA_PHONE_ID__${slug.toUpperCase().replace(/-/g, "_")}`, equipe: "EQUIPE_X_" + slug, senhaPainel: "PAINEL_X_" + slug } });
// comandos enviados ao "Redis" durante fn (menos o limite de senha do admin, adm:rl:<hash>, lido a cada pedido)
async function contarComandos(fn) {
  const cmds = [];
  diag.aoComando = (c, ...a) => { if (!String(a[0]).startsWith("adm:")) cmds.push([c, ...a]); };
  try { await fn(); } finally { diag.aoComando = null; }
  return cmds;
}
// nomes dos cartões de cliente na ordem em que aparecem
const ordemCartoes = (h) => [...h.matchAll(/<div class="card"><b>([^<]*)<\/b> <span class="chip">/g)].map(m => m[1]);

// ---------- 1. página do bot ----------
test("página do bot: cabeçalho, clientes (links) e as instruções do MD em seções legíveis", async () => {
  const { status, h } = await get("/admin/bots/gas-agua");
  assert.equal(status, 200);
  assert.ok(h.includes("<title>Bot · Bot de Gás e Água · Admin Bravo</title>"));
  for (const x of ["<dt>ramo</dt><dd>Distribuidora de gás e água (pedidos com entrega)</dd>", "<dt>versão</dt><dd>1.0.0</dd>", `<dt>status</dt><dd><span class="chip">teste</span>`,
    "<dt>atendimento</dt><dd>entrega</dd>", `<a href="/admin/clientes/distribuidora-teste">distribuidora-teste</a>`]) assert.ok(h.includes(x), x);
  const secoes = ["<h2>Tom</h2>", "<h2>Triagem (ordem das etapas)</h2>", "<h2>Dados obrigatórios</h2>", "<h2>Validações</h2>", "<h2>Repasse para humano</h2>", "<h2>Proibido</h2>", "<h2>Mensagens</h2>", "<h2>Instruções para IA</h2>"];
  const pos = secoes.map(s => h.indexOf(s));
  assert.ok(pos.every(p => p > 0), "todas as seções");
  assert.deepEqual([...pos].sort((a, b) => a - b), pos, "na ordem");
  // triagem na ordem do MD, com o texto de cada etapa
  const tri = h.slice(pos[1], pos[2]);
  const ids = [...tri.matchAll(/<li><b><code>([a-z_]+)<\/code><\/b>/g)].map(m => m[1]);
  assert.deepEqual(ids, ["produto", "quantidade", "mais", "endereco", "referencia", "pagamento", "troco", "nome", "confirmar"]);
  assert.ok(tri.includes("O que você precisa hoje? Toque em *Ver produtos* e escolha."));
  assert.ok(tri.includes("<dt>com_perfil</dt>"), "atributo da etapa nome");
  // dados, validações, repasse, proibido
  assert.match(h, /<td><code>endereco<\/code><\/td><td class="txt">Falta o endereço de entrega\.<\/td>/);
  assert.match(h, /<td><code>quantidade\.max<\/code><\/td><td>20<\/td><td>20<\/td>/);
  assert.match(h, /<dt>palavras<\/dt><dd>atendente, humano, pessoa<\/dd>/);
  assert.ok(h.includes(`<li class="txt">Aceitar pedido de produto que não está na lista do cliente.</li>`));
  // mensagens em tabela chave → texto (quebra de linha real, mostrada com pre-wrap)
  assert.ok(h.includes(`<tr><td><code>saudacao</code></td><td class="txt">Olá! 👋 Aqui é a {loja}.</td></tr>`));
  assert.ok(h.includes(`<td><code>atendente</code></td><td class="txt">Certo! Avisei a nossa equipe.`) && /<td><code>atendente<\/code><\/td><td class="txt">[^<]*\n/.test(h));
  assert.ok(!h.includes("<td><code>perguntaProduto</code>"), "texto de etapa fica na Triagem, não em Mensagens");
  assert.ok(!/innerHTML/.test(h));
  // atalho: a lista de bots e o checklist do cliente apontam para a página
  assert.ok((await get("/admin/bots")).h.includes(`href="/admin/bots/gas-agua"`));
  assert.ok((await get("/admin/clientes/distribuidora-teste")).h.includes(`<a href="/admin/bots/gas-agua">gas-agua</a>`));
  // pelo rewrite da Vercel e inexistentes
  assert.equal((await get("/api/admin?p=bots&c=gas-agua")).status, 200);
  assert.equal((await get("/admin/bots/nao-existe")).status, 404);
  assert.equal((await get("/admin/bots/_modelo")).status, 404, "pasta com _ não vira página");
  assert.equal((await get("/admin/bots/..%2F..%2Fpackage.json")).status, 404);
});

test("página do bot: HTML escrito no MD (tom, mensagem, pergunta, proibido, cabeçalho) aparece como texto, nunca como HTML", async () => {
  const md = MD_GAS.replace("id: gas-agua", "id: bot-injetado").replace("nome: Bot de Gás e Água", "nome: <svg onload=alert(9)>Injetado")
    .replace("Cordial, direto", "<script>alert(1)</script> Cordial, direto")
    .replace("- saudacao: Olá! 👋 Aqui é a {loja}.", "- saudacao: <img src=x onerror=alert(2)> Olá {loja} & cia")
    .replace("- Dar desconto", "- <iframe src=//mal.example></iframe> Dar desconto")
    .replace("8. nome: Para quem", "8. obs (pergunta): <a href=javascript:alert(3)>clique</a> Alguma observação?\n9. nome: Para quem").replace("9. confirmar", "10. confirmar")
    .replace("- palavras: atendente, humano, pessoa", "- palavras: atendente, humano, pessoa\n- frases: <b>quero falar</b>");
  const bot = registrarBot(lerInstrucoes(md, { arquivo: "ramos/bot-injetado/instrucoes.md" }));
  assert.equal(bot.mensagens.saudacao.includes("<img"), true, "o parser aceita o texto como está");
  const { status, h } = await get("/admin/bots/bot-injetado");
  assert.equal(status, 200);
  for (const cru of ["<script>alert(1)", "<img src=x", "<iframe", "<svg", "<a href=javascript", "<b>quero falar</b>"]) assert.ok(!h.includes(cru), "virou HTML: " + cru);
  for (const esc of ["&lt;script&gt;alert(1)&lt;/script&gt; Cordial", "&lt;img src=x onerror=alert(2)&gt; Olá {loja} &amp; cia", "&lt;iframe src=//mal.example&gt;&lt;/iframe&gt; Dar desconto",
    "&lt;svg onload=alert(9)&gt;Injetado", "&lt;a href=javascript:alert(3)&gt;clique&lt;/a&gt;"]) assert.ok(h.includes(esc), "escapado: " + esc);
  assert.match(h, /<code>obs<\/code><\/b> <span class="chip">pergunta<\/span>/, "etapa genérica com o tipo");
  // a lista de bots também escapa (bot sem cliente)
  const l = (await get("/admin/bots")).h;
  assert.ok(!l.includes("<svg") && l.includes("&lt;svg onload=alert(9)&gt;Injetado"));
});

test("página do bot com MD inválido: mostra o erro do parser (escapado), os clientes afetados e nada de seções", async () => {
  let erro;
  try { lerInstrucoes(MD_GAS.replace("id: gas-agua", "id: bot-quebrado").replace("## Proibido", "## Proibidão <b>x</b>"), { arquivo: "ramos/bot-quebrado/instrucoes.md" }); } catch (e) { erro = e.message; }
  assert.match(erro, /seção desconhecida/);
  ERROS_BOTS.push({ id: "bot-quebrado", erro });
  clientes.CLIENTES.push(novoCfg("loja-do-quebrado", "Loja do Quebrado", { bot: "bot-quebrado" }));
  try {
    const { status, h } = await get("/admin/bots/bot-quebrado");
    assert.equal(status, 200);
    assert.ok(h.includes("<h2>Erro do parser</h2>") && h.includes("seção desconhecida &quot;## Proibidão &lt;b&gt;x&lt;/b&gt;&quot;"));
    assert.ok(!h.includes("<b>x</b>"));
    assert.ok(h.includes(`<a href="/admin/clientes/loja-do-quebrado">loja-do-quebrado</a>`));
    assert.ok(!h.includes("<h2>Triagem"), "sem seções de bot válido");
    assert.ok((await get("/admin/bots")).h.includes(`<h2>Com erro de carga (`));
  } finally { ERROS_BOTS.pop(); clientes.CLIENTES.pop(); }
});

test("secoesBot: etapa do motor sem texto no MD mostra o texto efetivo marcado como padrão; validação mudada aparece", () => {
  const md = MD_GAS.replace("id: gas-agua", "id: bot-padrao").replace("5. referencia: Tem um ponto de referência? (ex.: casa azul, perto da escola). Escreva ou toque em Pular.", "5. referencia")
    .replace("- quantidade.max: 20", "- quantidade.max: 7");
  const x = secoesBot(lerInstrucoes(md));
  const ref = x.triagem.find(e => e.id === "referencia");
  assert.equal(ref.proprio, false); assert.ok(ref.texto.length > 5, "texto padrão do motor");
  assert.equal(x.triagem.find(e => e.id === "produto").proprio, true);
  assert.deepEqual(x.validacoes.find(v => v.chave === "quantidade.max"), { chave: "quantidade.max", valor: 7, padrao: 20 });
});

// ---------- 2. bots disponíveis sem cliente ----------
test("/admin/bots: bot sem cliente aparece em 'Disponíveis, sem cliente' com o status do MD; em uso separado; pastas '_' fora", async () => {
  const md = MD_GAS.replace("id: gas-agua", "id: modelo-livre").replace("nome: Bot de Gás e Água", "nome: Modelo Livre de Teste").replace("status: teste", "status: producao");
  registrarBot(lerInstrucoes(md));
  const { h } = await get("/admin/bots");
  const usados = h.slice(h.indexOf("<h2>Em uso"), h.indexOf("<h2>Disponíveis, sem cliente"));
  const livres = h.slice(h.indexOf("<h2>Disponíveis, sem cliente"));
  assert.ok(usados.includes("<b>Bot de Gás e Água</b>") && !usados.includes("Modelo Livre de Teste"));
  const card = livres.slice(livres.indexOf("<b>Modelo Livre de Teste</b>"));
  assert.match(card, /^<b>Modelo Livre de Teste<\/b> <span class="chip">produção<\/span> <span class="chip">disponível, sem cliente<\/span>/);
  assert.match(card, /clientes<\/dt><dd>nenhum<\/dd>/);
  assert.ok(card.includes(`href="/admin/bots/modelo-livre"`));
  assert.ok(!h.includes("<code>_modelo</code>") && !h.includes("<code>exemplo-teste</code>") && !h.includes("<code>_exemplo-teste</code>"));
  const p = (await get("/admin/bots/modelo-livre")).h;
  assert.ok(p.includes("nenhum (disponível, sem cliente)") && p.includes(`<span class="chip">produção</span>`));
});

// ---------- 3. contadores diários e histórico ----------
test("contadores diários: criados JÁ com prazo de 30 dias (SET 0 EX NX + soma), prefixo do cliente, total em centavos", async () => {
  assert.equal(HIST_TTL, 30 * 86400);
  const C = novoCfg("loja-contadores", "Loja Contadores");
  clientes.CLIENTES.push(C);
  const st = clientes.contexto(C).st, hoje = st.hoje();
  let p;
  const cmds = await contarComandos(async () => { p = await st.novoPedido({ telefone: "5588900001111", nomeCliente: "X", itens: [], total: 12.345, pagamento: "pix" }); });
  const h = cmds.filter(c => String(c[1]).includes(":h:"));
  assert.deepEqual(h, [["SET", `t:loja-contadores:h:${hoje}:pedidos`, "0", "EX", "2592000", "NX"], ["INCR", `t:loja-contadores:h:${hoje}:pedidos`],
    ["SET", `t:loja-contadores:h:${hoje}:centavos`, "0", "EX", "2592000", "NX"], ["INCRBY", `t:loja-contadores:h:${hoje}:centavos`, "1235"]]);
  assert.deepEqual(JSON.parse(diag.mem.get("t:loja-contadores:ult_pedido")), { n: p.n, em: ABERTO.getTime() });
  assert.ok(!diag.mem.get("t:loja-contadores:ult_pedido").includes("5588900001111"));
  const c2 = await contarComandos(() => st.somarHistorico("conversas"));
  assert.deepEqual(c2, [["SET", `t:loja-contadores:h:${hoje}:conversas`, "0", "EX", "2592000", "NX"], ["INCR", `t:loja-contadores:h:${hoje}:conversas`]]);
  // cancelado: desconta; dia sem contador (mais velho que 30 dias): não cria chave sem prazo
  assert.equal(await st.descontarCancelado(p), true);
  assert.equal(diag.mem.get(`t:loja-contadores:h:${hoje}:pedidos`), "0"); assert.equal(diag.mem.get(`t:loja-contadores:h:${hoje}:centavos`), "0");
  assert.equal(await st.descontarCancelado({ ...p, dia: "2026-09-01" }), false);
  assert.ok(!diag.chaves().some(k => k.includes(":h:2026-09-01:")));
  // falha ao somar o histórico não desfaz nem duplica o pedido
  const antes = await st.pedidosDoDia(hoje);
  diag.aoComando = (c, k) => { if (c === "INCRBY") throw Object.assign(new Error("simulado"), { code: "redis_simulado" }); };
  let ped;
  try { ped = await st.novoPedido({ telefone: "5588900001112", itens: [], total: 1, pagamento: "pix" }); } finally { diag.aoComando = null; }
  assert.ok(ped?.n > p.n);
  assert.equal((await st.pedidosDoDia(hoje)).length, antes.length + 1);
});

test("webhook conta 'conversa nova' 1 vez por atendimento (mensagem sem sessão aberta); painel desconta pedido cancelado", async () => {
  const k = `t:distribuidora-teste:h:${store.hoje()}:conversas`;
  const antes = Number(diag.mem.get(k) || 0);
  const de = novoCliente();
  await post(de, T("oi")); await post(de, T("menu")); await post(de, T("ajuda"));
  assert.equal(Number(diag.mem.get(k)), antes + 1);
  await post(novoCliente(), T("oi"));
  assert.equal(Number(diag.mem.get(k)), antes + 2);
  // cancelar pelo painel tira o pedido do histórico do dia
  const p = await store.novoPedido({ telefone: novoCliente(), nomeCliente: "Y", itens: [], total: 50, pagamento: "pix" });
  const kp = `t:distribuidora-teste:h:${p.dia}:pedidos`, kc = `t:distribuidora-teste:h:${p.dia}:centavos`;
  const [n0, c0] = [Number(diag.mem.get(kp)), Number(diag.mem.get(kc))];
  const AUTHP = { authorization: "Basic " + Buffer.from("x:s3nha").toString("base64") };
  const r = await pn.POST(new Request(HOST + "/painel/distribuidora-teste", { method: "POST", headers: { ...AUTHP, origin: HOST, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ n: p.n, status: "cancelado", csrf: pn.tokenCsrf() }).toString() }));
  assert.equal(r.status, 303);
  assert.equal(Number(diag.mem.get(kp)), n0 - 1); assert.equal(Number(diag.mem.get(kc)), c0 - 5000);
});

test("histórico de 14 dias e linha do tempo: números certos, 1 comando no banco, NENHUM dado pessoal no HTML", async () => {
  const C = novoCfg("loja-historico", "Loja Histórico");
  clientes.CLIENTES.push(C);
  const st = clientes.contexto(C).st, hoje = st.hoje();
  const d = (n) => st.hoje(new Date(ABERTO.getTime() - n * 86400e3));
  const marca = Math.random().toString(36).slice(2, 8);
  const pessoais = [`Joana Histórica ${marca}`, "5588977712345", `Rua Sigilosa do Histórico ${marca}, 42`, `Perto do Mercado ${marca}`, `Troco ${marca}`, `Texto de conversa ${marca}`, `Cliente Dois ${marca}`, "5588977754321"];
  const ped = (total, dia) => st.novoPedido({ telefone: pessoais[1], nomeCliente: pessoais[0], itens: [{ id: "gas13", qtd: 1 }], total, endereco: pessoais[2], referencia: pessoais[3], troco: pessoais[4], pagamento: "dinheiro" }, dia);
  await ped(110, hoje); await ped(25.5, hoje);
  await ped(40, d(1));
  await ped(70, d(13));
  await ped(999, d(14)); // fora dos 14 dias
  await st.registrarEntrada(pessoais[1], { nome: pessoais[0], texto: pessoais[5] });
  await st.registrarEntrada(pessoais[7], { nome: pessoais[6], texto: pessoais[5] });
  await st.somarHistorico("conversas"); await st.somarHistorico("conversas"); await st.somarHistorico("conversas", d(2));
  await st.somar("aviso_falhou", d(3)); await st.somar("aviso_falhou", d(3));
  await st.carimbarWebhook();
  // função do store: só números, do mais antigo para hoje, 1 comando
  let hist;
  const cmds = await contarComandos(async () => { hist = await st.historicoAdmin(14); });
  assert.equal(cmds.length, 1); assert.equal(cmds[0][0], "MGET"); assert.equal(cmds[0].length, 1 + 14 * 4 + 2);
  assert.ok(cmds[0].slice(1).every(k => k.startsWith("t:loja-historico:")), "só chaves deste cliente");
  assert.equal(hist.dias.length, 14); assert.equal(hist.dias[13].dia, hoje); assert.equal(hist.dias[0].dia, d(13));
  assert.deepEqual(hist.dias[13], { dia: hoje, pedidos: 2, total: 135.5, conversas: 2, avisosFalhos: 0 });
  assert.deepEqual(hist.dias[12], { dia: d(1), pedidos: 1, total: 40, conversas: 0, avisosFalhos: 0 });
  assert.equal(hist.dias[11].conversas, 1); assert.equal(hist.dias[10].avisosFalhos, 2); assert.equal(hist.dias[0].total, 70);
  assert.equal(hist.dias.reduce((t, x) => t + x.pedidos, 0), 4, "o de 14 dias atrás fica fora");
  assert.equal(hist.ultimoPedido.em, ABERTO.getTime()); assert.equal(hist.ultimoWebhook, ABERTO.getTime());
  const texto = JSON.stringify(hist);
  for (const p of pessoais) assert.ok(!texto.includes(p), "histórico só com números: " + p);
  // tela
  const { status, h } = await get("/admin/clientes/loja-historico");
  assert.equal(status, 200);
  for (const c of ["pedidos", "total", "conversas", "avisosFalhos"]) assert.ok(h.includes(`data-grafico="${c}"`), c);
  assert.match(h, /<b>Pedidos por dia<\/b> <span class="fraco">14 dias: 4<\/span>/);
  assert.match(h, /<b>Total por dia \(R\$\)<\/b> <span class="fraco">14 dias: 246<\/span>/);
  assert.match(h, /<tr><td>02\/12<\/td><td>2<\/td><td>R\$ 135,50<\/td><td>2<\/td><td>0<\/td><\/tr>/);
  assert.match(h, /<tr><td>29\/11<\/td><td>0<\/td><td>R\$ 0,00<\/td><td>0<\/td><td>2<\/td><\/tr>/);
  assert.match(h, /class="bar b20"/); assert.match(h, /class="bar b20 ruim"/);
  assert.ok(!/style="/.test(h.slice(h.indexOf("<body>"))), "sem style inline (a CSP bloquearia)");
  assert.ok(h.includes("<h2>Linha do tempo de operação</h2>"));
  assert.ok(h.includes(`<b>Versão do motor em uso</b>: ${VERSAO}`));
  assert.ok(h.includes(`<b>Último pedido</b>: #${hist.ultimoPedido.n} às 02/12, 10:00`));
  assert.ok(h.includes("<b>Último webhook com mensagem</b>: 02/12, 10:00"));
  assert.ok(h.includes("<b>Último dia com aviso que falhou</b> (14 dias): 29/11 (2)"));
  assert.ok(h.includes("<h2>Checklist de integração</h2>") && h.includes(`<li class="ok" data-item="webhook">`), "checklist usa o mesmo carimbo");
  for (const p of pessoais) assert.ok(!h.includes(p), "dado pessoal no admin: " + p);
  // e nas outras telas do admin
  const tudo = (await Promise.all(["/admin", "/admin/clientes", "/admin/clientes?ordem=webhook", "/admin/bots"].map(async p => (await get(p)).h))).join("\n");
  for (const p of pessoais) assert.ok(!tudo.includes(p), "dado pessoal no admin: " + p);
});

test("histórico sem banco (Vercel sem Redis) e com o banco falhando: avisa e mostra só a versão", async () => {
  const antes = { VERCEL: process.env.VERCEL };
  process.env.VERCEL = "1";
  try {
    const { status, h } = await get("/admin/clientes/distribuidora-teste");
    assert.equal(status, 200);
    assert.ok(h.includes("Banco não configurado: histórico indisponível.") && h.includes(`<b>Versão do motor em uso</b>: ${VERSAO}`));
  } finally { if (antes.VERCEL === undefined) delete process.env.VERCEL; else process.env.VERCEL = antes.VERCEL; }
  diag.aoComando = (c) => { if (c === "MGET") throw Object.assign(new Error("simulado"), { code: "redis_simulado" }); };
  try {
    const { status, h } = await get("/admin/clientes/distribuidora-teste");
    assert.equal(status, 200);
    assert.ok(h.includes("Erro ao ler o banco agora"));
    assert.match(h, /<li class="info" data-item="webhook">/);
  } finally { diag.aoComando = null; }
});

// ---------- 4. busca, filtro e ordenação ----------
test("filtro e ordenação no servidor: busca por nome/slug (sem acento), bot, situação; ordem por nome, pedidos hoje e último webhook", async () => {
  adm._teste.limparCache();
  const A = novoCfg("zeta-agua", "Água Zeta Filtro"), B = novoCfg("alfa-gas", "Alfa Gás Filtro", { ativo: false }), Cc = novoCfg("meio-gas", "Meio Filtro", { bot: "modelo-filtro" });
  registrarBot(lerInstrucoes(MD_GAS.replace("id: gas-agua", "id: modelo-filtro")));
  clientes.CLIENTES.push(A, B, Cc);
  const sa = clientes.contexto(A).st, sc = clientes.contexto(Cc).st;
  for (let i = 0; i < 3; i++) await sa.novoPedido({ telefone: "5588911100000", itens: [], total: 1, pagamento: "pix" });
  await sc.novoPedido({ telefone: "5588911100001", itens: [], total: 1, pagamento: "pix" });
  {
    await sc.carimbarWebhook(); // C recebeu o webhook mais recente; A antes; B nunca
    diag.mem.set("t:zeta-agua:ult_webhook", String(ABERTO.getTime() - 3600e3));
  }
  const nomes = async (q) => { adm._teste.limparCache(); return ordemCartoes((await get("/admin/clientes" + q)).h).filter(n => n.includes("Filtro")); };
  assert.deepEqual(await nomes("?busca=filtro"), ["Água Zeta Filtro", "Alfa Gás Filtro", "Meio Filtro"].sort((a, b) => a.normalize("NFD").replace(/[̀-ͯ]/g, "").localeCompare(b.normalize("NFD").replace(/[̀-ͯ]/g, ""))));
  assert.deepEqual(await nomes("?busca=AGUA+zeta"), ["Água Zeta Filtro"], "sem acento e sem caixa");
  assert.deepEqual(await nomes("?busca=alfa-gas"), ["Alfa Gás Filtro"], "pelo slug");
  assert.deepEqual(await nomes("?busca=filtro&bot=modelo-filtro"), ["Meio Filtro"]);
  assert.deepEqual(await nomes("?busca=filtro&situacao=inativo"), ["Alfa Gás Filtro"]);
  assert.deepEqual(await nomes("?busca=filtro&ordem=pedidos"), ["Água Zeta Filtro", "Meio Filtro", "Alfa Gás Filtro"]);
  assert.deepEqual(await nomes("?busca=filtro&ordem=webhook"), ["Meio Filtro", "Água Zeta Filtro", "Alfa Gás Filtro"]);
  // contagem, campos preenchidos, valores inválidos ignorados, eco escapado
  const r = (await get("/admin/clientes?busca=filtro&situacao=teste&ordem=pedidos")).h;
  assert.match(r, /data-contagem="2">2 de \d+ cliente\(s\)/);
  assert.ok(r.includes(`<option value="teste" selected>`) && r.includes(`<option value="pedidos" selected>`) && r.includes(`name="busca" maxlength="60" value="filtro"`));
  const mau = (await get("/admin/clientes?busca=%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E&bot=%3Cx%3E&situacao=hack&ordem=drop")).h;
  assert.ok(!mau.includes("<script>alert(1)") && mau.includes("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.match(mau, /Nenhum cliente com esse filtro\./);
  assert.deepEqual(lerFiltros(new URLSearchParams("bot=<x>&situacao=hack&ordem=drop&busca=" + "a".repeat(200))), { busca: "a".repeat(60), bot: "", situacao: "", ordem: "nome" });
  assert.deepEqual(filtrarClientes([B, A], { ordem: "nome" }).map(c => c.slug), ["zeta-agua", "alfa-gas"], "Água antes de Alfa (sem acento)");
  // sem banco: ordenar por pedidos não quebra (todos sem número, empate pelo nome)
  assert.deepEqual(filtrarClientes([B, A], { ordem: "pedidos" }, new Map()).map(c => c.slug), ["zeta-agua", "alfa-gas"]);
});

// ---------- 5. cache e atualização ----------
test("cache de 60 s do resumo: 2ª abertura não lê o banco; 'atualizado há X s'; vence e relê; resultado com erro não fica guardado", async () => {
  let t = 1_000_000;
  adm._teste.cache({ ms: 60e3, agora: () => t });
  try {
    const c1 = await contarComandos(() => get("/admin/clientes"));
    assert.ok(c1.length > 0, "1ª abertura lê o banco");
    t += 30e3;
    let h;
    const c2 = await contarComandos(async () => { h = (await get("/admin/clientes")).h; });
    assert.equal(c2.length, 0, "2ª abertura em 30 s: nenhum comando");
    assert.match(h, /Números atualizados há 30 s \(guardados por até 60 s\)/);
    const c3 = await contarComandos(() => get("/admin"));
    assert.equal(c3.length, 0, "visão geral usa o mesmo cache");
    t += 31e3;
    const c4 = await contarComandos(async () => { h = (await get("/admin/clientes")).h; });
    assert.ok(c4.length > 0, "venceu: relê"); assert.match(h, /atualizados há 0 s/);
    // cliente novo na lista = chave nova (relê na hora)
    clientes.CLIENTES.push(novoCfg("loja-cache-nova", "Loja Cache Nova"));
    const c5 = await contarComandos(() => get("/admin/clientes"));
    assert.ok(c5.length > 0);
    // banco falhando: mostra o erro e não guarda (a próxima abertura tenta de novo)
    adm._teste.limparCache();
    diag.aoComando = () => { throw Object.assign(new Error("simulado"), { code: "redis_simulado" }); };
    try { assert.match((await get("/admin/clientes")).h, /erro ao ler o banco/); } finally { diag.aoComando = null; }
    const c6 = await contarComandos(() => get("/admin/clientes"));
    assert.ok(c6.length > 0, "erro não ficou em cache");
  } finally { adm._teste.cache({ ms: 60e3, agora: () => Date.now() }); }
});

test("'Atualizar agora': POST com CSRF limpa o cache e volta para a tela (com o filtro); sem CSRF/origem = 403 e cache intacto; volta só para o admin", async () => {
  let t = 5_000_000;
  adm._teste.cache({ ms: 60e3, agora: () => t });
  try {
    const { h } = await get("/admin/clientes?busca=loja&ordem=webhook");
    const tok = h.match(/<form method="post" action="\/admin\/atualizar" class="upd">[\s\S]*?name="csrf" value="([^"]+)"><input type="hidden" name="volta" value="([^"]+)">/);
    assert.ok(tok, "formulário com token e volta");
    assert.equal(tok[2], "/admin/clientes?busca=loja&amp;ordem=webhook");
    // sem token, token errado, outra origem: 403 e o cache continua (nenhum comando na próxima abertura)
    for (const [campos, hd] of [[{}, {}], [{ csrf: "x.y.z" }, {}], [{ csrf: adm.tokenCsrf() }, { origin: "https://malicioso.example" }]]) {
      const r = await postForm("/admin/atualizar", { volta: "/admin/clientes", ...campos }, hd);
      assert.equal(r.status, 403);
    }
    assert.equal((await contarComandos(() => get("/admin/clientes"))).length, 0, "cache intacto");
    assert.equal((await adm.POST(new Request(HOST + "/admin/atualizar", { method: "POST", body: "csrf=" + adm.tokenCsrf() }))).status, 401, "sem senha");
    // certo: 303 para a mesma tela e o cache limpo
    const r = await postForm("/admin/atualizar", { csrf: tok[1], volta: "/admin/clientes?busca=loja&ordem=webhook" }, { origin: HOST });
    assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/admin/clientes?busca=loja&ordem=webhook");
    assert.ok((await contarComandos(() => get("/admin/clientes"))).length > 0, "relê depois de atualizar");
    // volta fora do admin vira /admin
    for (const v of ["https://malicioso.example/", "//malicioso.example", "/painel/distribuidora-teste", "/admin/clientes\r\nX: y", "/admin/../painel", ""]) {
      const x = await postForm("/admin/atualizar", { csrf: adm.tokenCsrf(), volta: v }, { origin: HOST });
      assert.equal(x.status, 303); assert.equal(x.headers.get("location"), "/admin", v);
    }
  } finally { adm._teste.cache({ ms: 60e3, agora: () => Date.now() }); }
});

test("versão 0.8.1 no package.json e em lib/versao.js", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.version, "0.8.1"); assert.equal(VERSAO, "0.8.1");
});
