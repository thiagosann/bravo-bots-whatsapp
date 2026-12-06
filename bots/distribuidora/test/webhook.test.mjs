import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wh, store, fluxo, wa, cfg, enviados, meta, DISTRIB, novoCliente, assinar, corpoMeta, postRaw, post, conversa, irAte, pedidosDe,
  texto, opcoes, linhasLista, T, BT, L, LOC, AUDIO, IMAGEM, FIGURINHA, REACAO, NAO_SUPORTADO, ROTEIRO,
} from "./ajuda.mjs";

const { NAO_ENTENDI } = fluxo;

// ---------- verificação (GET) ----------
test("GET de verificação: token certo devolve o challenge; errado ou ausente = 403", async () => {
  let r = await wh.GET(new Request("https://bot.teste/api/webhook?hub.mode=subscribe&hub.verify_token=verif&hub.challenge=42"));
  assert.equal(r.status, 200); assert.equal(await r.text(), "42");
  r = await wh.GET(new Request("https://bot.teste/api/webhook?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=42"));
  assert.equal(r.status, 403);
  r = await wh.GET(new Request("https://bot.teste/api/webhook"));
  assert.equal(r.status, 403);
});

// ---------- 1. APP_SECRET obrigatório ----------
test("sem APP_SECRET o POST é recusado (503) e nada é processado", async () => {
  const de = novoCliente(), guardado = process.env.APP_SECRET;
  delete process.env.APP_SECRET;
  try {
    const antes = enviados.length;
    const raw = JSON.stringify(corpoMeta(de, T("oi")));
    const r = await postRaw(raw, { "x-hub-signature-256": assinar(raw, "qualquer") });
    assert.equal(r.status, 503);
    assert.equal(enviados.length, antes, "não pode responder ao cliente");
    assert.equal(await store.getSessao(de), null, "não pode criar sessão");
  } finally { process.env.APP_SECRET = guardado; }
});

test("com APP_SECRET: assinatura ausente ou inválida = 401; válida = 200", async () => {
  const de = novoCliente(), antes = enviados.length;
  const raw = JSON.stringify(corpoMeta(de, T("oi")));
  assert.equal((await postRaw(raw)).status, 401, "sem cabeçalho");
  assert.equal((await postRaw(raw, { "x-hub-signature-256": assinar(raw, "outro-segredo") })).status, 401, "segredo errado");
  assert.equal((await postRaw(raw, { "x-hub-signature-256": "sha256=abc" })).status, 401, "formato errado");
  assert.equal((await postRaw(raw + " ", { "x-hub-signature-256": assinar(raw) })).status, 401, "corpo alterado");
  assert.equal(enviados.length, antes, "nada processado com assinatura ruim");
  assert.equal(await store.getSessao(de), null);
  const r = await postRaw(raw, { "x-hub-signature-256": assinar(raw) });
  assert.equal(r.status, 200);
  assert.equal((await store.getSessao(de)).etapa, "produto");
});

// ---------- casos de conversa já existentes ----------
test("pedido completo: 2 produtos, endereço curto recusado, dinheiro com troco, nome do perfil", async () => {
  const de = novoCliente();
  let r = await post(de, T("oi"));
  assert.match(texto(r.cliente[0]), /Olá!/);
  assert.ok(opcoes(r.cliente[0]).includes("Gás P13 (13 kg)"));
  await conversa(de, [L("prod:gas13"), BT("q:2"), BT("mais:sim"), L("prod:agua20"), T("3"), BT("mais:nao")]);
  r = await post(de, T("abc"));
  assert.match(texto(r.cliente[0]), /endereço completo/);
  await conversa(de, [T("Rua das Flores, 123, Centro"), T("casa azul"), BT("pag:dinheiro"), T("300")]);
  r = await post(de, BT("nome:ok"));
  assert.match(texto(r.cliente[0]), /Confira o pedido/);
  assert.match(texto(r.cliente[0]), /R\$ 262,00/);
  r = await post(de, BT("ok"));
  assert.equal(r.cliente.length, 1); assert.match(texto(r.cliente[0]), /Pedido \*#\d+\* recebido/);
  assert.equal(r.distrib.length, 1); assert.match(texto(r.distrib[0]), /NOVO PEDIDO/);
  const [p, ...resto] = await pedidosDe(de);
  assert.equal(resto.length, 0);
  assert.deepEqual(p.itens, [{ id: "gas13", qtd: 2, nome: "Gás P13 (13 kg)", preco: 110 }, { id: "agua20", qtd: 3, nome: "Água 20 L (galão)", preco: 14 }]);
  assert.equal(p.total, 262); assert.equal(p.pagamento, "dinheiro"); assert.equal(p.troco, 300);
  assert.equal(p.endereco, "Rua das Flores, 123, Centro"); assert.equal(p.referencia, "casa azul"); assert.equal(p.nomeCliente, "Maria Teste");
  assert.equal((await store.getSessao(de)).etapa, "fim");
});

test("mensagem repetida (mesmo id) não gera resposta", async () => {
  const de = novoCliente();
  assert.equal((await post(de, T("oi"), { id: "wamid.repetida" })).cliente.length, 2, "menu + aviso de privacidade");
  assert.equal((await post(de, T("oi"), { id: "wamid.repetida" })).cliente.length, 0);
});

test("localização no endereço + Pix + nome digitado", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), L("prod:agua10"), BT("q:1"), BT("mais:nao")]);
  let r = await post(de, LOC);
  assert.match(texto(r.cliente[0]), /ponto de referência/);
  await conversa(de, [BT("ref:pular"), BT("pag:pix"), T("João")]);
  r = await post(de, BT("ok"));
  assert.match(texto(r.cliente[0]), /recebido/);
  const [p] = await pedidosDe(de);
  assert.equal(p.pagamento, "pix"); assert.equal(p.nomeCliente, "João"); assert.equal(p.referencia, "");
  assert.equal(p.mapa, "https://maps.google.com/?q=-3.68,-40.34");
});

test("atendente: avisa a distribuidora, fica em silêncio (inclusive com áudio) e volta com menu", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  let r = await post(de, L("atend"));
  assert.match(texto(r.cliente[0]), /Avisei a nossa equipe/);
  assert.equal(r.distrib.length, 1); assert.match(texto(r.distrib[0]), /pediu atendente/);
  assert.equal((await post(de, T("alô?"))).todos.length, 0);
  assert.equal((await post(de, AUDIO)).todos.length, 0);
  assert.equal((await post(de, T("👍"))).todos.length, 0);
  assert.equal((await store.getSessao(de)).etapa, "humano");
  r = await post(de, T("menu"));
  assert.ok(opcoes(r.cliente[0]).includes("Falar com atendente"));
  assert.equal((await store.getSessao(de)).etapa, "produto");
});

test("mensagem da própria distribuidora é ignorada", async () => {
  const r = await post(DISTRIB, T("oi"));
  assert.equal(r.status, 200); assert.equal(r.todos.length, 0);
  assert.equal(await store.getSessao(DISTRIB), null);
});

// ---------- 2. mídia / emoji / tipo não suportado ----------
const ETAPAS = ROTEIRO.map(([e]) => e);
for (const etapa of ETAPAS) {
  test(`áudio na etapa "${etapa}": "não entendi" + repete a pergunta, sessão igual`, async () => {
    const de = novoCliente();
    const antes = await irAte(de, etapa);
    const r = await post(de, AUDIO);
    assert.equal(r.cliente.length, 2);
    assert.equal(texto(r.cliente[0]), NAO_ENTENDI);
    assert.ok(texto(r.cliente[1]).length > 0, "repete a pergunta");
    assert.deepEqual(await store.getSessao(de), antes, "sessão não muda");
    assert.equal(r.distrib.length, 0);
  });
}

for (const [nome, m] of [["imagem", IMAGEM], ["figurinha", FIGURINHA], ["reação", REACAO], ["tipo não suportado", NAO_SUPORTADO], ["emoji solto", T("👍")], ["localização fora do endereço", LOC]]) {
  test(`${nome} no pagamento não escolhe forma de pagamento`, async () => {
    const de = novoCliente();
    const antes = await irAte(de, "pagamento");
    const r = await post(de, m);
    assert.equal(texto(r.cliente[0]), NAO_ENTENDI);
    assert.match(texto(r.cliente[1]), /Como vai pagar/);
    const s = await store.getSessao(de);
    assert.deepEqual(s, antes); assert.equal(s.pagamento, undefined);
  });
}

test("👍 (reação) na referência e no troco não pula a etapa nem grava 'sem troco'", async () => {
  let de = novoCliente();
  await irAte(de, "referencia");
  await post(de, REACAO);
  assert.equal((await store.getSessao(de)).etapa, "referencia");
  de = novoCliente();
  await irAte(de, "troco");
  await post(de, T("👍"));
  const s = await store.getSessao(de);
  assert.equal(s.etapa, "troco"); assert.equal(s.troco, undefined);
});

test("função passo: texto vazio no pagamento, referência e troco não avança", () => {
  const base = { etapa: "pagamento", itens: [{ id: "gas13", qtd: 1 }], atualizado: 1 };
  const vazio = { de: "1", nome: "", tipo: "text", texto: "", escolha: "" };
  for (const etapa of ["pagamento", "referencia", "troco"]) {
    const r = fluxo.passo({ ...base, etapa }, vazio, cfg);
    assert.equal(r.sessao.etapa, etapa); assert.equal(r.sessao.pagamento, undefined);
  }
});

test("reação depois do pedido fechado é ignorada; áudio sem sessão mostra o menu", async () => {
  let de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  assert.equal((await post(de, REACAO)).todos.length, 0);
  assert.equal((await store.getSessao(de)).etapa, "fim");
  de = novoCliente();
  const r = await post(de, AUDIO);
  assert.equal(texto(r.cliente[0]), NAO_ENTENDI);
  assert.match(texto(r.cliente[1]), /Olá!/);
});

// ---------- 3. trava contra pedido duplo ----------
test("dois Confirmar ao mesmo tempo criam um pedido só", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  const antes = enviados.length;
  const raws = [JSON.stringify(corpoMeta(de, BT("ok"))), JSON.stringify(corpoMeta(de, BT("ok")))];
  const rs = await Promise.all(raws.map(raw => postRaw(raw, { "x-hub-signature-256": assinar(raw) })));
  assert.deepEqual(rs.map(r => r.status), [200, 200]);
  assert.equal((await pedidosDe(de)).length, 1);
  const novos = enviados.slice(antes).map(x => x.body);
  assert.equal(novos.filter(b => b.to === de && /recebido/.test(texto(b))).length, 1);
  assert.equal(novos.filter(b => b.to === DISTRIB).length, 1);
});

test("Confirmar de novo depois do pedido não duplica (mostra o menu)", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await post(de, BT("ok"));
  const r = await post(de, BT("ok"));
  assert.equal((await pedidosDe(de)).length, 1);
  assert.ok(!r.cliente.some(b => /recebido/.test(texto(b))));
});

test("mesma chave de confirmação (sessão antiga reaproveitada) não cria segundo pedido", async () => {
  const de = novoCliente();
  const s = await irAte(de, "confirmar");
  await post(de, BT("ok"));
  await store.setSessao(de, s); // simula a sessão "confirmar" voltando (ex.: gravação que falhou)
  await post(de, BT("ok"));
  assert.equal((await pedidosDe(de)).length, 1);
});

test("se a confirmação ao cliente falha, o pedido fica gravado, a sessão fecha e não dá para duplicar", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  meta.falhar = (b) => b.to === de && /recebido/.test(texto(b));
  let r;
  try { r = await post(de, BT("ok")); } finally { meta.falhar = null; }
  assert.equal(r.status, 200);
  assert.equal((await pedidosDe(de)).length, 1);
  assert.equal(r.distrib.length, 1, "a distribuidora é avisada mesmo assim");
  assert.equal((await store.getSessao(de)).etapa, "fim");
  await post(de, BT("ok"));
  assert.equal((await pedidosDe(de)).length, 1);
});

// ---------- 5. versão da Graph API ----------
test("versão da Graph API: padrão v25.0 e WHATSAPP_API_VERSION troca", async () => {
  const de = novoCliente();
  assert.equal(wa.VERSAO_PADRAO, "v25.0");
  let antes = enviados.length; await post(de, T("oi"));
  assert.match(enviados[antes].url, /^https:\/\/graph\.facebook\.com\/v25\.0\/123\/messages$/);
  process.env.WHATSAPP_API_VERSION = "v26.0";
  try { antes = enviados.length; await post(de, T("menu")); assert.match(enviados[antes].url, /\/v26\.0\//); }
  finally { delete process.env.WHATSAPP_API_VERSION; }
  process.env.WHATSAPP_API_VERSION = "lixo/../";
  try { antes = enviados.length; await post(de, T("menu")); assert.match(enviados[antes].url, /\/v25\.0\//); }
  finally { delete process.env.WHATSAPP_API_VERSION; }
});

// ---------- 6. atendente sempre visível ----------
test("lista com 10+ produtos: no máximo 10 linhas e 'Falar com atendente' sempre presente", async () => {
  const extras = Array.from({ length: 10 }, (_, i) => ({ id: "extra" + i, nome: "Produto extra " + i, preco: 1 + i }));
  cfg.produtos.push(...extras);
  try {
    const de = novoCliente();
    const r = await post(de, T("oi"));
    const linhas = linhasLista(r.cliente[0]);
    assert.equal(linhas.length, 10);
    assert.equal(linhas.at(-1).id, "atend");
    assert.equal(linhas.filter(x => x.id.startsWith("prod:")).length, 9);
    // um produto fora da lista ainda pode ser escolhido pelo nome
    const r2 = await post(de, T("produto extra 9"));
    assert.match(texto(r2.cliente[0]), /Produto extra 9/);
  } finally { cfg.produtos.splice(cfg.produtos.length - extras.length); }
  // paraApi nunca passa de 10 linhas, mesmo com uma lista grande no formato antigo
  const api = wa.paraApi({ tipo: "lista", texto: "x", itens: Array.from({ length: 15 }, (_, i) => ({ id: "i" + i, titulo: "t" + i })) });
  assert.equal(api.interactive.action.sections.flatMap(s => s.rows).length, 10);
});

test("texto 'atendente' funciona no menu e como primeira mensagem", async () => {
  let de = novoCliente();
  await post(de, T("oi"));
  let r = await post(de, T("atendente"));
  assert.equal(r.distrib.length, 1); assert.equal((await store.getSessao(de)).etapa, "humano");
  de = novoCliente();
  r = await post(de, T("Falar com atendente"));
  assert.equal(r.distrib.length, 1); assert.equal((await store.getSessao(de)).etapa, "humano");
});

// ---------- 7. remetente vazio (BSUID) ----------
test("mensagem sem from/wa_id (só BSUID) é ignorada sem usar undefined como chave", async () => {
  const antes = enviados.length;
  const corpo = { entry: [{ changes: [{ value: { metadata: { phone_number_id: "123" }, contacts: [{ profile: { name: "Fulano" }, user_id: "BR.123ABC" }], messages: [{ id: "wamid.bsuid", from_user_id: "BR.123ABC", type: "text", text: { body: "oi" } }] } }] }] };
  const raw = JSON.stringify(corpo);
  const r = await postRaw(raw, { "x-hub-signature-256": assinar(raw) });
  assert.equal(r.status, 200);
  assert.equal(enviados.length, antes);
  assert.equal(await store.getSessao("undefined"), null);
  assert.equal(await store.getSessao(""), null);
  assert.equal(await wh.processar(corpo.entry[0].changes[0].value), "sem remetente");
});

test("wa_id do contato é usado quando from não vem", async () => {
  const e = wa.lerEntrada({ contacts: [{ wa_id: "5588900000001" }], messages: [{ id: "x", type: "text", text: { body: "oi" } }] });
  assert.equal(e.de, "5588900000001");
});
