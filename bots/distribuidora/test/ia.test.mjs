// IA opcional (lib/ia.js): desligada não muda nada; ligada só com fetch SIMULADO (nenhuma chamada real à Anthropic).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fluxo, cfg, store, novoCliente, post, texto, opcoes, T, L } from "./ajuda.mjs";
import { iaLigada, interpretar, montarChamada, MODELO_IA, URL_IA } from "../lib/ia.js";

// fetch da Anthropic simulado por cima do fetch da Meta simulada (ajuda.mjs bloqueia qualquer outro host)
const fetchMeta = globalThis.fetch;
const chamadas = [];
let resposta = null; // (url, opt) => Response | Promise
globalThis.fetch = async (url, opt = {}) => {
  if (String(url) === URL_IA) { chamadas.push({ url: String(url), opt, body: JSON.parse(opt.body) }); if (!resposta) throw new Error("IA sem resposta simulada"); return resposta(url, opt); }
  return fetchMeta(url, opt);
};
const ok = (obj) => () => new Response(JSON.stringify({ id: "msg_x", type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(obj) }] }), { status: 200 });
const ENV_ON = { IA_ATIVA: "1", ANTHROPIC_API_KEY: "chave-ficticia-de-teste" };
function ligar() { Object.assign(process.env, ENV_ON); cfg.ia = { ativa: true }; }
function desligar() { delete process.env.IA_ATIVA; delete process.env.ANTHROPIC_API_KEY; delete process.env.IA_TIMEOUT_MS; cfg.ia = { ativa: false }; resposta = null; }
const FRASE = "quero 2 botijões e uma água grande";

test("IA desligada (padrão): nenhuma chamada e o roteiro responde como sempre", async () => {
  desligar();
  assert.equal(iaLigada(cfg), false);
  // sem chave, sem IA_ATIVA ou sem permissão na config: continua desligada
  assert.equal(iaLigada({ ...cfg, ia: { ativa: true } }, { IA_ATIVA: "1" }), false);
  assert.equal(iaLigada({ ...cfg, ia: { ativa: true } }, { ANTHROPIC_API_KEY: "x" }), false);
  assert.equal(iaLigada({ ...cfg, ia: { ativa: false } }, ENV_ON), false);
  assert.equal(iaLigada(cfg, ENV_ON), false, "config da distribuidora: ia.ativa false");
  assert.equal(await interpretar(FRASE, cfg, { env: {} }), null);
  const de = novoCliente();
  await post(de, T("oi"));
  const r = await post(de, T(FRASE));
  assert.equal(chamadas.length, 0);
  assert.match(texto(r.cliente[0]), /Temos mais de uma opção para \*quero 2 botijões e uma água grande\*/, "mesmo texto de antes (BUG-32: o roteiro oferece os produtos achados palavra a palavra)");
});

test("IA ligada (fetch simulado): extrai itens do catálogo, o roteiro segue perguntando e confirmando", async () => {
  ligar();
  try {
    resposta = ok({ intencao: "pedido", itens: [{ id: "gas13", qtd: 2 }, { id: "agua20", qtd: 1 }, { id: "inventado", qtd: 1 }, { id: "gas45", qtd: 0 }] });
    const de = novoCliente();
    let r = await post(de, T(FRASE)); // já na 1ª mensagem
    assert.equal(chamadas.length, 1);
    const c = chamadas[0];
    assert.equal(c.opt.headers["x-api-key"], ENV_ON.ANTHROPIC_API_KEY);
    assert.equal(c.opt.headers["anthropic-version"], "2026-10-21");
    assert.equal(c.body.model, MODELO_IA);
    assert.equal(c.body.model, "claude-haiku-5-5");
    assert.deepEqual(c.body.messages, [{ role: "user", content: FRASE }], "só o texto da mensagem vai para a IA");
    assert.ok(!JSON.stringify(c.body).includes(de) && !JSON.stringify(c.body).includes("Maria Teste"), "sem telefone nem nome do perfil");
    assert.match(c.body.system, /Instruções do bot:\n[\s\S]*Botijão/, "usa a seção Instruções para IA do MD");
    assert.match(c.body.system, /id "gas13": Gás P13/, "usa o catálogo do cliente");
    assert.equal(c.body.output_config.format.type, "json_schema");
    const s = await store.getSessao(de);
    assert.equal(s.etapa, "mais", "o roteiro continua: mais algum produto?");
    assert.deepEqual(s.itens, [{ id: "gas13", qtd: 2 }, { id: "agua20", qtd: 1 }], "só ids do catálogo e quantidades válidas");
    assert.match(texto(r.cliente[0]), /^Olá! 👋 Aqui é a Distribuidora \(teste\)\./);
    assert.match(texto(r.cliente[0]), /• 2x Gás P13 \(13 kg\) — R\$ 220,00\n• 1x Água 20 L \(galão\) — R\$ 14,00\n\nQuer mais algum produto\?/);
    assert.deepEqual(opcoes(r.cliente[0]), ["Adicionar outro", "Não, continuar"]);

    // texto que o roteiro já entende sozinho NÃO chama a IA (custo)
    const de2 = novoCliente();
    await post(de2, T("oi"));
    await post(de2, T("botijão"));
    assert.equal(chamadas.length, 1, "'oi' e 'botijão' não chamam a IA");
    assert.equal(fluxo.precisaIA({ etapa: "endereco", itens: [] }, { texto: FRASE }, cfg), false, "só na escolha do produto");

    // intenção "atendente" vira repasse para humano
    resposta = ok({ intencao: "atendente", itens: [] });
    const de3 = novoCliente();
    await post(de3, T("oi"));
    r = await post(de3, T("preciso resolver um problema com a nota fiscal"));
    assert.equal((await store.getSessao(de3)).etapa, "humano");
    assert.match(texto(r.cliente[0]), /Avisei a nossa equipe|registrado/);
  } finally { desligar(); }
});

test("IA ligada: timeout, erro HTTP, recusa e JSON ruim caem em silêncio para o roteiro", { timeout: 8000 }, async () => {
  ligar();
  try {
    process.env.IA_TIMEOUT_MS = "500";
    // nunca responde: o AbortController corta no tempo limite
    resposta = (url, opt) => new Promise((_, rej) => opt.signal.addEventListener("abort", () => rej(Object.assign(new Error("abortado"), { name: "AbortError" }))));
    const t0 = Date.now();
    assert.equal(await interpretar(FRASE, cfg), null);
    assert.ok(Date.now() - t0 < 2000, "timeout curto");
    const de = novoCliente();
    await post(de, T("oi"));
    const r = await post(de, T(FRASE));
    assert.match(texto(r.cliente[0]), /Temos mais de uma opção para \*quero 2 botijões e uma água grande\*/, "timeout = roteiro normal");
    assert.equal((await store.getSessao(de)).etapa, "produto");

    for (const ruim of [
      () => new Response("erro", { status: 529 }),
      () => new Response(JSON.stringify({ stop_reason: "refusal", content: [] }), { status: 200 }),
      () => new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: "não é json" }] }), { status: 200 }),
      () => { throw new TypeError("rede caiu"); },
    ]) { resposta = ruim; assert.equal(await interpretar(FRASE, cfg), null); }
    // JSON válido sem nada útil: roteiro normal
    resposta = ok({ intencao: "outro", itens: [] });
    const r2 = fluxo.passo({ etapa: "produto", itens: [] }, { de: "1", texto: FRASE, ia: await interpretar(FRASE, cfg) }, cfg);
    assert.match(r2.respostas[0].texto, /Temos mais de uma opção/); // BUG-32: roteiro normal oferece gás e água
  } finally { desligar(); }
});

test("montarChamada: instruções do MD, tom, proibido e catálogo; sem dados do contato", () => {
  const b = montarChamada("2 gás", cfg);
  assert.match(b.system, /O bot não pode:\n- Prometer horário exato/);
  assert.match(b.system, /Tom do atendimento/);
  assert.equal(b.messages[0].content, "2 gás");
  assert.equal(montarChamada("x".repeat(900), cfg).messages[0].content.length, 500, "texto cortado");
});
