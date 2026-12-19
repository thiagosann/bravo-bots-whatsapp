// Integração do store contra um Redis de verdade (só local, sem rede externa).
// Sobe um `redis-server` temporário e uma ponte HTTP mínima no formato da REST do Upstash ("POST /" com o comando em JSON
// e "POST /pipeline"), e roda o store e o webhook por ela. Sem `redis-server` instalado, o teste é pulado.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import http from "node:http";
import crypto from "node:crypto";

const temRedis = spawnSync("redis-server", ["--version"]).status === 0;
const pular = temRedis ? false : "redis-server não está instalado (teste de integração pulado)";

// ---------- cliente RESP mínimo ----------
function clienteResp(porta) {
  const sock = net.connect(porta, "127.0.0.1");
  let buf = Buffer.alloc(0); const fila = [];
  function ler(i) {
    const fimLinha = buf.indexOf("\r\n", i); if (fimLinha < 0) return null;
    const tipo = String.fromCharCode(buf[i]), linha = buf.toString("utf8", i + 1, fimLinha), prox = fimLinha + 2;
    if (tipo === "+") return [linha, prox];
    if (tipo === "-") return [{ erro: linha }, prox];
    if (tipo === ":") return [Number(linha), prox];
    if (tipo === "$") { const n = Number(linha); if (n < 0) return [null, prox]; if (buf.length < prox + n + 2) return null; return [buf.toString("utf8", prox, prox + n), prox + n + 2]; }
    if (tipo === "*") { const n = Number(linha); if (n < 0) return [null, prox]; const arr = []; let p = prox; for (let k = 0; k < n; k++) { const r = ler(p); if (!r) return null; arr.push(r[0]); p = r[1]; } return [arr, p]; }
    throw new Error("RESP desconhecido: " + tipo);
  }
  sock.on("data", (d) => { buf = Buffer.concat([buf, d]); for (;;) { const r = ler(0); if (!r) break; buf = buf.subarray(r[1]); fila.shift()(r[0]); } });
  return {
    cmd: (args) => new Promise((ok) => { fila.push(ok); sock.write(`*${args.length}\r\n` + args.map(a => { const s = Buffer.from(String(a)); return `$${s.length}\r\n${s}\r\n`; }).join("")); }),
    fechar: () => sock.end(),
  };
}

let redis, ponte, cli;
const TOKEN = "token-local-" + crypto.randomBytes(4).toString("hex");
async function subir() {
  const porta = 20000 + Math.floor(Math.random() * 20000);
  redis = spawn("redis-server", ["--port", String(porta), "--save", "", "--appendonly", "no", "--bind", "127.0.0.1"], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await new Promise((ok, no) => { const s = net.connect(porta, "127.0.0.1", () => { s.end(); ok(); }); s.on("error", no); }); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  cli = clienteResp(porta);
  ponte = http.createServer(async (req, res) => {
    let corpo = ""; for await (const c of req) corpo += c;
    if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.writeHead(401); return res.end(JSON.stringify({ error: "Unauthorized" })); }
    const j = JSON.parse(corpo);
    const um = async (args) => { const r = await cli.cmd(args); return r && typeof r === "object" && "erro" in r ? { error: r.erro } : { result: r }; };
    const out = req.url === "/pipeline" ? await Promise.all(j.map(um)) : await um(j);
    res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(out));
  });
  await new Promise(ok => ponte.listen(0, "127.0.0.1", ok));
  Object.assign(process.env, { KV_REST_API_URL: `http://127.0.0.1:${ponte.address().port}`, KV_REST_API_TOKEN: TOKEN });
}
after(() => { cli?.fechar(); ponte?.close(); redis?.kill(); });

test("store e webhook contra Redis real (ponte REST local)", { skip: pular }, async () => {
  await subir();
  // Meta simulada; o resto do fetch vai para a ponte local
  const fetchReal = globalThis.fetch, enviados = [];
  globalThis.fetch = async (url, opt) => {
    if (String(url).startsWith("https://graph.facebook.com/")) { const id = "wamid.r" + enviados.length; enviados.push({ body: JSON.parse(opt.body), id }); return new Response(JSON.stringify({ messages: [{ id }] }), { status: 200 }); }
    if (String(url).startsWith("http://127.0.0.1:")) return fetchReal(url, opt);
    throw new Error("rede bloqueada no teste: " + url);
  };
  Object.assign(process.env, { WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_ID: "123", DISTRIBUIDORA_WA: "5588999990000", PAINEL_SENHA: "s3nha", APP_SECRET: "seg" });
  const { criarStore, idConversa } = await import("../lib/store.js");
  const { relogio } = await import("../lib/tempo.js");
  relogio.agora = () => new Date("2026-12-02T13:00:00Z");
  const st = criarStore("integ-" + crypto.randomBytes(3).toString("hex"));
  const P = st.prefixo, wa = "5588900007777";
  const ttl = (k) => cli.cmd(["TTL", P + k]);

  // sessão e marca de mensagem (N-2)
  await st.setSessao(wa, { etapa: "produto", itens: [{ id: "gas13", qtd: 1 }] });
  assert.equal((await st.getSessao(wa)).etapa, "produto");
  assert.ok(await ttl(`s:${wa}`) > 7000);
  assert.equal(await st.iniciarMensagem("m1"), true);
  assert.equal(await st.iniciarMensagem("m1"), false, "SET NX de verdade");
  assert.ok(await ttl("m:m1") <= 60);
  await st.concluirMensagem("m1");
  assert.ok(await ttl("m:m1") > 600000);
  await st.liberarMensagem("m1"); assert.equal(await st.iniciarMensagem("m1"), true);

  // pedidos
  const p = await st.novoPedido({ telefone: wa, nomeCliente: "Ana", itens: [{ id: "gas13", qtd: 1 }], total: 110, pagamento: "pix" });
  assert.equal((await st.pedidosDoDia(p.dia)).map(x => x.n).join(), String(p.n));

  // conversas
  await st.registrarEntrada(wa, { nome: "Ana", texto: "oi", wamid: "in1" });
  await st.registrarSaida(wa, { texto: "Olá", wamid: "out1" });
  assert.equal(await st.statusMensagem(wa, "out1", "lida"), true);
  assert.equal(await st.statusMensagem(wa, "out1", "entregue"), false, "não volta atrás");
  assert.equal(await st.statusMensagem(wa, "nao-existe", "lida"), false);
  const outro = "5588900008888";
  relogio.agora = () => new Date("2026-12-02T13:05:00Z");
  await st.registrarEntrada(outro, { nome: "Bia", texto: "bom dia" });
  const l = await st.listarConversas();
  assert.deepEqual(l.map(x => x.id), [idConversa(outro), idConversa(wa)], "ZSET ordena pela última atividade");
  assert.equal(l[1].naoLidas, 1); assert.equal(l[1].sessao.etapa, "produto"); assert.equal(l[1].saida.t, "Olá");
  const c = await st.lerConversa(idConversa(wa));
  assert.deepEqual(c.msgs.map(m => [m.d, m.t, m.st]), [["c", "oi", null], ["b", "Olá", "lida"]]);
  assert.equal((await st.listarConversas())[1].naoLidas, 0);
  assert.ok(await ttl(`cv:${idConversa(wa)}`) > 29 * 86400);
  for (let i = 0; i < 305; i++) await st.registrarSaida(wa, { texto: "x" + i });
  assert.equal(await cli.cmd(["LLEN", P + `cv:${idConversa(wa)}`]), 300, "LTRIM real");

  // N-39: trava com dono pelo script Lua (EVAL) num Redis de verdade
  const dono = await st.travar("ct:" + wa, 20);
  assert.ok(dono); assert.equal(await st.travar("ct:" + wa, 20), null);
  assert.equal(await cli.cmd(["GET", P + "lk:ct:" + wa]), dono);
  assert.equal(await st.destravar("ct:" + wa, "dono-errado"), false, "EVAL compara o dono");
  assert.equal(await cli.cmd(["GET", P + "lk:ct:" + wa]), dono);
  assert.equal(await st.destravar("ct:" + wa, dono), true);
  assert.equal(await cli.cmd(["EXISTS", P + "lk:ct:" + wa]), 0);

  // falhas
  await st.guardarFalha({ value: { messages: [{ id: "f1" }] }, motivo: "t", wa, msgId: "f1" });
  await st.guardarFalha({ value: { messages: [{ id: "f2" }] }, motivo: "t", wa: outro, msgId: "f2" });
  assert.equal(await st.contarFalhas(), 2);
  const f2 = (await st.falhas()).find(x => x.msgId === "f2");
  assert.equal(await st.removerFalha(f2.id), true); assert.equal(await st.contarFalhas(), 1);

  // apagar meus dados: nada com o telefone ou o id da conversa sobra
  await st.salvarPedido({ ...(await st.getPedido(p.n)), status: "entregue" }); // em aberto: BUG-06 (só depois de concluir)
  assert.deepEqual(await st.apagarTitular(wa), { n: 1, pendentes: [] });
  const chaves = await cli.cmd(["KEYS", P + "*"]);
  assert.ok(!chaves.some(k => k.includes(wa) || k.includes(idConversa(wa))), chaves.join(","));
  assert.equal(await st.contarFalhas(), 0, "falha do contato apagada");
  assert.ok(!(await cli.cmd(["ZRANGE", P + "cvi", "0", "-1"])).includes(idConversa(wa)));
  assert.equal((await st.getPedido(p.n)).telefone, "");

  // webhook inteiro pelo Redis real (cliente distribuidora-teste)
  const wh = await import("../api/webhook.js");
  const de = "5588900009999";
  const corpo = { entry: [{ changes: [{ value: { metadata: { phone_number_id: "123" }, contacts: [{ wa_id: de, profile: { name: "Caio" } }], messages: [{ from: de, id: "wamid.int1", type: "text", text: { body: "oi" } }] } }] }] };
  const raw = JSON.stringify(corpo);
  const sig = "sha256=" + crypto.createHmac("sha256", "seg").update(raw).digest("hex");
  const r = await wh.POST(new Request("https://bot.teste/api/webhook", { method: "POST", headers: { "x-hub-signature-256": sig }, body: raw }));
  assert.equal(r.status, 200);
  assert.equal(enviados.filter(x => x.body.to === de).length, 2, "menu + aviso de privacidade (mensagem própria)");
  assert.equal(await cli.cmd(["GET", "t:distribuidora-teste:m:wamid.int1"]), "1");
  await wh.POST(new Request("https://bot.teste/api/webhook", { method: "POST", headers: { "x-hub-signature-256": sig }, body: raw }));
  assert.equal(enviados.filter(x => x.body.to === de).length, 2, "repetida não responde");
  globalThis.fetch = fetchReal;
});
