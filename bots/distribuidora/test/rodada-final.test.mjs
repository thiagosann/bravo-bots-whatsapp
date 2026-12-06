// Rodada final (2026-12-06): textos por tipo de atendimento no painel e ao cliente (BUG-23/24), "voltar" na 1ª pergunta
// (BUG-27), novo-cliente adaptado ao bot (BUG-28), bot inválido com log e checklist certos (N-25/BUG-26), lista de bloqueio
// do deploy (N-24), CSRF com carimbo de tempo e contador atômico (N-27), nomes legados no checklist (D2).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pn, wh, cfg, clientes, diag, enviados, store, novoCliente, post, texto, opcoes, corpoMeta, assinar, postRaw, T, L } from "./ajuda.mjs";
import { registrarBot, lerBotDeArquivo, botPorId, ERROS_BOTS } from "../lib/bots.js";
import { lerInstrucoes } from "../lib/instrucoes.js";
import { checklist, gerarConfig } from "../lib/admin.js";
import { gerarCsrf, csrfValido, VALIDADE_CSRF_MS } from "../lib/csrf.js";
import { storeAdmin } from "../lib/store.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "https://bot.teste";
const basic = (s) => ({ authorization: "Basic " + Buffer.from(`x:${s}`).toString("base64") });
async function capturarLogs(fn) {
  const logs = []; const orig = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  try { return { r: await fn(), logs }; } finally { [console.log, console.warn, console.error] = orig; }
}

// cliente fictício de um bot de SOLICITAÇÃO (sem entrega): _exemplo-teste
const bot = registrarBot(lerBotDeArquivo(path.join(RAIZ, "ramos", "_exemplo-teste", "instrucoes.md")));
const SENHA_S = "senha-do-painel-solicitacao-123";
const S = { slug: "solic-teste", nome: "Conserta Já (teste)", ativo: true, status: "teste", bot: bot.id, fuso: "America/Fortaleza",
  env: { phoneId: "WA_PHONE_ID__SOLIC_TESTE", equipe: "EQUIPE_WA__SOLIC_TESTE", senhaPainel: "PAINEL_SENHA__SOLIC_TESTE" }, textos: {} };
clientes.CLIENTES.push(S);
Object.assign(process.env, { WA_PHONE_ID__SOLIC_TESTE: "791", EQUIPE_WA__SOLIC_TESTE: "5588955550000", PAINEL_SENHA__SOLIC_TESTE: SENHA_S });
const ctxS = clientes.contexto(S);

// ---------- BUG-23 / BUG-24 ----------
test("BUG-23/24: bot de solicitação: aviso neutro, botões do painel e mensagens de status sem 'entrega'", async () => {
  assert.equal(bot.atendimento, "solicitacao");
  const de = novoCliente();
  let r = await post(de, T("oi"), { phoneId: "791" });
  const aviso = texto(r.cliente.at(-1));
  assert.match(aviso, /^🔒 Guardamos seu nome, telefone e os dados do seu atendimento por até 90 dias/);
  assert.doesNotMatch(aviso, /entreg|endereço/);
  r = await post(de, T("apagar meus dados"), { phoneId: "791" });
  assert.doesNotMatch(texto(r.cliente[0]), /endereço/, "apagarPergunta neutro");
  await post(de, T("não"), { phoneId: "791" });

  const p = await ctxS.st.novoPedido({ telefone: de, nomeCliente: "Ana", itens: [], total: 0, respostas: [{ id: "aparelho", rotulo: "Aparelho", valor: "Fogão" }], tipo: "solicitacao" });
  const AUTH = basic(SENHA_S);
  let h = await (await pn.GET(new Request(`${HOST}/painel/solic-teste`, { headers: AUTH }))).text();
  assert.match(h, /<button name="status" value="saiu">Em andamento<\/button>/);
  assert.doesNotMatch(h, /Saiu para entrega/);
  const form = (status) => pn.POST(new Request(`${HOST}/painel/solic-teste`, { method: "POST", headers: { ...AUTH, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ n: p.n, status, csrf: pn.tokenCsrf("solic-teste") }).toString() }));
  const antes = enviados.length;
  assert.equal((await form("saiu")).status, 303);
  assert.equal(texto(enviados.at(-1).body), `📋 Sua solicitação *#${p.n}* está em andamento.`);
  h = await (await pn.GET(new Request(`${HOST}/painel/solic-teste`, { headers: AUTH }))).text();
  assert.match(h, /<span class="st">Em andamento<\/span>/);
  assert.match(h, /<button name="status" value="entregue">Concluída<\/button>/);
  r = await post(de, T("cadê meu pedido"), { phoneId: "791" });
  assert.match(texto(r.cliente[0]), /📋 Sua solicitação \*#\d+\*: em andamento\./, "status em 'cadê meu pedido' também");
  assert.equal((await form("entregue")).status, 303);
  assert.match(texto(enviados.at(-1).body), /^✅ Solicitação \*#\d+\* concluída/);
  assert.ok(enviados.slice(antes).every(x => !/entreg/i.test(texto(x.body))));
  // o bot de entrega continua igual
  assert.equal(botPorId("gas-agua").atendimento, "entrega");
});

// ---------- BUG-27 ----------
test("BUG-27: 'voltar' na 1ª pergunta repete o menu (gas-agua) e a pergunta (genérico), sem virar resposta", async () => {
  let de = novoCliente();
  await post(de, T("oi"));
  let r = await post(de, T("voltar"));
  assert.equal(r.cliente.length, 1);
  assert.doesNotMatch(texto(r.cliente[0]), /Não encontrei/);
  assert.match(texto(r.cliente[0]), /O que você precisa hoje\?/);
  assert.ok(opcoes(r.cliente[0]).includes("Gás P13 (13 kg)"));
  assert.equal((await store.getSessao(de)).etapa, "produto");
  de = novoCliente();
  await post(de, T("oi"), { phoneId: "791" });
  r = await post(de, T("voltar"), { phoneId: "791" });
  assert.equal(r.cliente.length, 1);
  assert.equal(texto(r.cliente[0]), "Qual aparelho precisa de conserto?");
  assert.doesNotMatch(texto(r.cliente[0]), /Escolha uma das opções/);
  assert.equal((await ctxS.st.getSessao(de)).etapa, "g:aparelho");
});

// ---------- BUG-28 ----------
test("BUG-28: novo-cliente --bot adapta a config ao bot (sem produtos/pagamentos/entrega se o bot não usa)", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bug28-"));
  try {
    for (const d of ["clientes", "ramos"]) fs.cpSync(path.join(RAIZ, d), path.join(tmp, d), { recursive: true });
    const rodar = (s, ...a) => spawnSync(process.execPath, [path.join(RAIZ, "scripts", s), ...a, "--raiz", tmp], { encoding: "utf8" });
    assert.equal(rodar("novo-bot.mjs", "salao", "--ramo", "Salão").status, 0);
    const r = rodar("novo-cliente.mjs", "salao-bela", "--bot", "salao", "Salão Bela");
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stdout, /produtos|pagamentos|PIX_CHAVE/);
    const txt = fs.readFileSync(path.join(tmp, "clientes", "salao-bela", "config.js"), "utf8");
    assert.doesNotMatch(txt, /produtos:|pagamentos:|entrega:|\[bloco|\[fim\]/);
    const c = (await import(pathToFileURL(path.join(tmp, "clientes", "salao-bela", "config.js")).href)).default;
    registrarBot(lerBotDeArquivo(path.join(tmp, "ramos", "salao", "instrucoes.md")));
    assert.deepEqual(clientes.validarCliente(c), []);
    // bot com pedido continua com os três blocos
    assert.equal(rodar("novo-cliente.mjs", "gas-dois", "--bot", "gas-agua").status, 0);
    const g = fs.readFileSync(path.join(tmp, "clientes", "gas-dois", "config.js"), "utf8");
    assert.match(g, /produtos: \[/); assert.match(g, /pagamentos: \[/); assert.match(g, /entrega: \{/); assert.doesNotMatch(g, /\[bloco|\[fim\]/);
    // o gerador do admin faz igual
    const gc = gerarConfig({ nome: "Salão Nova Era", bot: "solic-x", dias: ["seg"], abre: "08:00", fecha: "18:00" }, { slugsExistentes: [] });
    assert.ok(gc.erros.length, "bot inexistente");
    const g2 = gerarConfig({ nome: "Salão Nova Era", bot: bot.id, dias: ["seg"], abre: "08:00", fecha: "18:00", taxa: "0" }, { slugsExistentes: [] });
    assert.deepEqual(g2.erros, []);
    assert.doesNotMatch(g2.texto, /produtos:|pagamentos:|entrega:/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ---------- N-25 / BUG-26 ----------
test("N-25/BUG-26: cliente com bot de MD inválido: log bot_invalido com bot e cliente (sem dado pessoal); checklist aponta o MD", async () => {
  const C = { ...structuredClone(S), slug: "bot-quebrado", bot: "md-quebrado", env: { phoneId: "WA_PHONE_ID__BOT_QUEBRADO", equipe: "EQUIPE_WA__BOT_QUEBRADO", senhaPainel: "PAINEL_SENHA__BOT_QUEBRADO" } };
  clientes.CLIENTES.push(C); process.env.WA_PHONE_ID__BOT_QUEBRADO = "792";
  const erroCarga = { id: "md-quebrado", erro: "ramos/md-quebrado/instrucoes.md (linha 3): status \"x\" inválido" };
  ERROS_BOTS.push(erroCarga); // como a carga registra um MD inválido
  try {
    const de = novoCliente();
    const { r, logs } = await capturarLogs(() => post(de, T("oi"), { phoneId: "792", nome: "Fulana Secreta" }));
    assert.equal(r.status, 200); assert.equal(r.cliente.length, 0);
    const l = logs.find(x => x.includes('"evento":"bot_invalido"'));
    assert.ok(l, logs.join("\n"));
    assert.deepEqual(JSON.parse(l), { evento: "bot_invalido", bot: "md-quebrado", cliente: "bot-quebrado" });
    assert.ok(!logs.some(x => x.includes(de) || x.includes("Fulana")), "log sem telefone nem nome");
    assert.ok(!logs.some(x => x.includes("cliente_desconhecido")));
    const it = checklist(C, { env: process.env }).find(i => i.id === "config");
    assert.equal(it.estado, "falta");
    assert.match(it.faca, /o erro está no MD do bot: corrija ramos\/md-quebrado\/instrucoes\.md/);
    assert.doesNotMatch(it.faca + it.detalhe, /clientes\/bot-quebrado\/config\.js/);
    // erro da própria config continua apontando a config
    const it2 = checklist({ ...C, fuso: "Lua/Base" }, { env: process.env }).find(i => i.id === "config");
    assert.match(it2.faca, /Corrija clientes\/bot-quebrado\/config\.js/);
    // bot que nem existe: aponta o campo bot da config
    assert.match(checklist({ ...C, bot: "nao-existe" }, { env: process.env }).find(i => i.id === "config").faca, /O bot "nao-existe" não existe: confira o campo bot em clientes\/bot-quebrado\/config\.js/);
    // número de ninguém continua "cliente_desconhecido"
    const { logs: l2 } = await capturarLogs(() => post(novoCliente(), T("oi"), { phoneId: "000" }));
    assert.ok(l2.some(x => x.includes('"evento":"cliente_desconhecido"')));
  } finally { clientes.CLIENTES.splice(clientes.CLIENTES.indexOf(C), 1); delete process.env.WA_PHONE_ID__BOT_QUEBRADO; ERROS_BOTS.splice(ERROS_BOTS.indexOf(erroCarga), 1); }
});

// ---------- N-24 ----------
test("N-24: deploy-teste recusa e para se achar arquivo da lista de bloqueio (além do .vercelignore)", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-"));
  const rodar = () => spawnSync(process.execPath, [path.join(RAIZ, "scripts", "deploy-teste.mjs"), "--raiz", tmp], { encoding: "utf8" });
  try {
    fs.writeFileSync(path.join(tmp, ".vercelignore"), "test/\n");
    fs.mkdirSync(path.join(tmp, "api")); fs.writeFileSync(path.join(tmp, "api", "ok.js"), "export {}");
    let r = rodar();
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /api\/ok\.js/);
    for (const [arq, motivo] of [[".env.local", /\.env\*/], ["chave.pem", /\.pem/], ["api/privada.key", /\.key/], ["notas-token.txt", /secret\/token/], ["MEU_SECRET.json", /secret\/token/],
      [".git/config", /\.git\//], ["node_modules/x/index.js", /node_modules/], ["erro.log", /\.log/]]) {
      fs.mkdirSync(path.dirname(path.join(tmp, arq)), { recursive: true });
      fs.writeFileSync(path.join(tmp, arq), "x");
      r = rodar();
      assert.equal(r.status, 1, arq);
      assert.match(r.stderr, /deploy-teste: RECUSADO/, arq);
      assert.match(r.stderr, motivo, arq);
      fs.rmSync(path.join(tmp, arq.split("/")[0]), { recursive: true });
    }
    // no .vercelignore = não iria para a Vercel = não bloqueia
    fs.writeFileSync(path.join(tmp, ".vercelignore"), "test/\n.env.local\n");
    fs.writeFileSync(path.join(tmp, ".env.local"), "x");
    assert.equal(rodar().status, 0);
    // --raiz com --ir é recusado (só publica a pasta do repositório)
    assert.equal(spawnSync(process.execPath, [path.join(RAIZ, "scripts", "deploy-teste.mjs"), "--raiz", tmp, "--ir"], { encoding: "utf8" }).status, 2);
    // a pasta real do repositório passa (nada bloqueado)
    assert.equal(spawnSync(process.execPath, [path.join(RAIZ, "scripts", "deploy-teste.mjs")], { encoding: "utf8" }).status, 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ---------- N-27 ----------
test("N-27: token CSRF com parte aleatória e carimbo de tempo (muda a cada página, vence, não serve para outro cliente)", async () => {
  const a = pn.tokenCsrf("distribuidora-teste"), b = pn.tokenCsrf("distribuidora-teste");
  assert.notEqual(a, b, "cada página tem um token novo");
  assert.ok(csrfValido(a, "s3nha", "painel:distribuidora-teste") && csrfValido(b, "s3nha", "painel:distribuidora-teste"));
  assert.ok(!csrfValido(a, "s3nha", "painel:outro-cliente"), "outro cliente");
  assert.ok(!csrfValido(a, "outra-senha", "painel:distribuidora-teste"), "senha trocada");
  const agora = Date.now();
  const velho = gerarCsrf("s3nha", "painel:distribuidora-teste", agora - VALIDADE_CSRF_MS - 1000);
  assert.ok(!csrfValido(velho, "s3nha", "painel:distribuidora-teste", agora), "vencido");
  assert.ok(!csrfValido(gerarCsrf("s3nha", "x", agora + 3600e3), "s3nha", "x", agora), "do futuro");
  const [t, n, h] = a.split(".");
  assert.ok(!csrfValido(`${(parseInt(t, 36) + 1).toString(36)}.${n}.${h}`, "s3nha", "painel:distribuidora-teste"), "carimbo adulterado");
  assert.ok(!csrfValido(`${t}.${"A".repeat(16)}.${h}`, "s3nha", "painel:distribuidora-teste"), "nonce adulterado");
  // o painel recusa token vencido (403) e aceita o novo
  const p = await store.novoPedido({ telefone: "5588900007777", nomeCliente: "Z", itens: [{ id: "gas13", qtd: 1 }], total: 110, pagamento: "pix" });
  const enviar = (csrf) => pn.POST(new Request(`${HOST}/painel/distribuidora-teste`, { method: "POST", headers: { ...basic("s3nha"), "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "198.51.100.77" },
    body: new URLSearchParams({ n: p.n, status: "cancelado", csrf }).toString() }));
  assert.equal((await enviar(velho)).status, 403);
  assert.equal((await enviar(pn.tokenCsrf("distribuidora-teste"))).status, 303);
});

test("N-27: limite de senha cria o contador JÁ com prazo (SET NX EX + INCR numa ida só, sem EXPIRE separado)", async () => {
  for (const [nome, st] of [["painel", store], ["admin", storeAdmin()]]) {
    const cmds = [];
    diag.aoComando = (c, ...a) => cmds.push([c, ...a]);
    try { assert.equal(await st.registrarFalhaSenha("ip-teste-" + nome, 900), 1); assert.equal(await st.registrarFalhaSenha("ip-teste-" + nome, 900), 2); }
    finally { diag.aoComando = null; }
    assert.ok(!cmds.some(c => c[0] === "EXPIRE"), `${nome}: sem EXPIRE separado`);
    const i = cmds.findIndex(c => c[0] === "SET");
    assert.ok(i >= 0 && cmds[i].includes("NX") && cmds[i].includes("EX") && cmds[i].includes("900"), `${nome}: ${JSON.stringify(cmds)}`);
    assert.equal(cmds[i + 1][0], "INCR"); assert.equal(cmds[i + 1][1], cmds[i][1]);
  }
});

// ---------- D2 ----------
test("D2: checklist do distribuidora-teste aceita os nomes legados como ✅ (e diz qual está em uso)", () => {
  const env = { WHATSAPP_TOKEN: "x", WHATSAPP_PHONE_ID: "1", DISTRIBUIDORA_WA: "5588999990000", PAINEL_SENHA: "p".repeat(24), PIX_CHAVE: "pix" };
  const it = Object.fromEntries(checklist(cfg, { env, ultimoWebhook: null }).map(i => [i.id, i]));
  for (const id of ["phoneId", "equipe", "senhaPainel", "senhaForte", "pix", "senhaUnica"]) assert.equal(it[id].estado, "ok", id);
  assert.match(it.phoneId.detalhe, /WHATSAPP_PHONE_ID \(nome antigo, aceito; o novo é WA_PHONE_ID__DISTRIBUIDORA_TESTE\)/);
  assert.match(it.equipe.detalhe, /DISTRIBUIDORA_WA \(nome antigo, aceito/);
  // com os nomes novos, sem a observação
  const it2 = Object.fromEntries(checklist(cfg, { env: { WA_PHONE_ID__DISTRIBUIDORA_TESTE: "1" }, ultimoWebhook: null }).map(i => [i.id, i]));
  assert.equal(it2.phoneId.detalhe, "variável: WA_PHONE_ID__DISTRIBUIDORA_TESTE");
});

test("o gas-agua do repositório continua passando (lerInstrucoes direto do arquivo) e o webhook atende", async () => {
  assert.doesNotThrow(() => lerInstrucoes(fs.readFileSync(path.join(RAIZ, "ramos", "gas-agua", "instrucoes.md"), "utf8")));
  const de = novoCliente();
  const raw = JSON.stringify(corpoMeta(de, T("oi")));
  assert.equal((await postRaw(raw, { "x-hub-signature-256": assinar(raw) })).status, 200);
  assert.ok(wh && L);
});
