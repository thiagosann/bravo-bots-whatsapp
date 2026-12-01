import { test } from "node:test";
import assert from "node:assert/strict";
import { wh, pn, cfg, store, enviados, meta, DISTRIB, PHONE_ID, novoCliente, post, irAte, texto, T, BT, assinar, postRaw } from "./ajuda.mjs";

const AUTH = { authorization: "Basic " + Buffer.from("x:s3nha").toString("base64") };
const falhas = () => store.contador("aviso_falhou");
const ehTextoEquipe = (b) => b.to === DISTRIB && b.type === "text";
async function comFalha(pred, fn) { meta.falhar = pred; try { return await fn(); } finally { meta.falhar = null; } }
async function statusFalhou(id, recipient = DISTRIB, code = 131047) {
  const corpo = { entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: PHONE_ID },
    statuses: [{ id, status: "failed", timestamp: "1", recipient_id: recipient, errors: [{ code, title: "erro simulado" }] }] } }] }] };
  const raw = JSON.stringify(corpo);
  return postRaw(raw, { "x-hub-signature-256": assinar(raw) });
}

test("texto à equipe recusado na hora: envia o modelo aviso_novo_pedido (pt_BR, 4 parâmetros)", async () => {
  const de = novoCliente(), antes = await falhas();
  await irAte(de, "confirmar");
  const r = await comFalha(ehTextoEquipe, () => post(de, BT("ok")));
  const [modelo, ...resto] = r.distrib;
  assert.equal(resto.length, 0);
  assert.equal(modelo.type, "template");
  assert.equal(modelo.template.name, "aviso_novo_pedido");
  assert.deepEqual(modelo.template.language, { code: "pt_BR" });
  const n = texto(r.cliente[0]).match(/#(\d+)/)[1];
  assert.deepEqual(modelo.template.components, [{ type: "body", parameters: [
    { type: "text", text: n }, { type: "text", text: "Maria Teste" }, { type: "text", text: "R$ 220,00" },
    { type: "text", text: "https://bot.teste/painel/distribuidora-teste" }] }]);
  assert.equal(await falhas(), antes, "aviso entregue pelo modelo não conta como falha");
});

test("texto e modelo recusados: conta 'aviso que falhou' e o painel mostra", async () => {
  const de = novoCliente(), antes = await falhas();
  await irAte(de, "confirmar");
  await comFalha(b => b.to === DISTRIB, () => post(de, BT("ok")));
  assert.equal(await falhas(), antes + 1);
  const h = await (await pn.GET(new Request("https://bot.teste/painel/distribuidora-teste", { headers: AUTH }))).text();
  assert.match(h, new RegExp(`Avisos à equipe que falharam neste dia: <b>${antes + 1}</b>`));
});

test("sem modelo configurado: só loga (sem chamar a Meta com modelo) e conta a falha", async () => {
  const guardado = cfg.modeloAviso; cfg.modeloAviso = null;
  try {
    const de = novoCliente(), antes = await falhas();
    await irAte(de, "confirmar");
    const r = await comFalha(ehTextoEquipe, () => post(de, BT("ok")));
    assert.equal(r.distrib.length, 0);
    assert.equal(await falhas(), antes + 1);
  } finally { cfg.modeloAviso = guardado; }
});

test("aviso de atendente recusado não usa o modelo de pedido; conta a falha", async () => {
  const de = novoCliente(), antes = await falhas();
  await post(de, T("oi"));
  const r = await comFalha(ehTextoEquipe, () => post(de, T("atendente")));
  assert.equal(r.distrib.length, 0);
  assert.equal(await falhas(), antes + 1);
});

test("status 'failed' do texto à equipe (janela fechada) dispara o modelo uma vez só; log sem telefone", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  const r = await post(de, BT("ok"));
  const aviso = enviados.find(x => x.body === r.distrib[0]);
  assert.ok(aviso?.id);
  const antes = enviados.length, falhasAntes = await falhas(), envioAntes = await store.contador("envio_falhou");
  const logs = []; const orig = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  try {
    assert.equal((await statusFalhou(aviso.id)).status, 200);
    await statusFalhou(aviso.id); // reenvio do mesmo status
  } finally { [console.log, console.warn, console.error] = orig; }
  const novos = enviados.slice(antes).map(x => x.body);
  assert.equal(novos.length, 1);
  assert.equal(novos[0].type, "template"); assert.equal(novos[0].to, DISTRIB);
  assert.equal(await falhas(), falhasAntes);
  assert.equal(await store.contador("envio_falhou"), envioAntes + 1);
  assert.ok(logs.some(l => l.includes('"codigo":131047')));
  assert.ok(!logs.some(l => l.includes(DISTRIB) || l.includes(de)), "log sem telefone");

  // o modelo também falha depois (status): conta como aviso que falhou
  const modelo = enviados.at(-1);
  await statusFalhou(modelo.id, DISTRIB, 132001);
  assert.equal(await falhas(), falhasAntes + 1);
});

test("status de mensagem comum: 'failed' só conta; 'delivered' é ignorado; nunca manda modelo a quem não é da equipe", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const msg = enviados.at(-1);
  const antes = enviados.length, envio = await store.contador("envio_falhou"), f = await falhas();
  await statusFalhou(msg.id, de);
  assert.equal(enviados.length, antes);
  assert.equal(await store.contador("envio_falhou"), envio + 1);
  assert.equal(await falhas(), f);
  assert.equal(await wh.processar({ metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: "wamid.zz", status: "delivered", recipient_id: de }] }), "status");
  assert.equal(await store.contador("envio_falhou"), envio + 1);
});
