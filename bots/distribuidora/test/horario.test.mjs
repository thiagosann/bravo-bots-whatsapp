import { test } from "node:test";
import assert from "node:assert/strict";
import { cfg, store, tempo, ABERTO, novoCliente, post, conversa, irAte, pedidosDe, texto, T, BT, L } from "./ajuda.mjs";

const { situacao } = await import("../lib/horario.js");
const em = (iso) => new Date(iso);
async function comRelogio(iso, fn) { tempo.relogio.agora = () => em(iso); try { return await fn(); } finally { tempo.relogio.agora = () => ABERTO; } }

test("situacao(): aberto/fechado e próxima abertura no fuso do cliente", () => {
  // 2026-12-02 é quarta. Fortaleza = UTC-3. Config: seg-sáb 07-20, dom 08-12.
  assert.deepEqual(situacao(cfg, em("2026-12-02T13:00:00Z")), { aberto: true });                          // qua 10:00
  assert.deepEqual(situacao(cfg, em("2026-12-02T08:00:00Z")), { aberto: false, quando: "hoje", hora: "07:00" }); // qua 05:00
  assert.deepEqual(situacao(cfg, em("2026-12-03T01:00:00Z")), { aberto: false, quando: "amanhã", hora: "07:00" }); // qua 22:00
  assert.deepEqual(situacao(cfg, em("2026-12-05T23:30:00Z")), { aberto: false, quando: "amanhã", hora: "08:00" }); // sáb 20:30 -> dom 08:00
  assert.deepEqual(situacao(cfg, em("2026-12-06T16:00:00Z")), { aberto: false, quando: "amanhã", hora: "07:00" }); // dom 13:00 -> seg
  assert.deepEqual(situacao(cfg, em("2026-12-02T23:00:00Z")), { aberto: false, quando: "amanhã", hora: "07:00" }, "20:00 já é fechado");
  const semDomingo = { ...cfg, horario: { semana: { seg: [["07:00", "20:00"]] } } };
  assert.equal(situacao(semDomingo, em("2026-12-05T23:30:00Z")).quando, "segunda");
  // fuso do cliente: 23:30Z é 20:30 em Fortaleza (fechado) e 19:30 em Manaus (aberto)
  assert.equal(situacao(cfg, em("2026-12-02T23:30:00Z")).aberto, false);
  assert.equal(situacao({ ...cfg, fuso: "America/Manaus" }, em("2026-12-02T23:30:00Z")).aberto, true);
  assert.deepEqual(situacao({ ...cfg, horario: undefined }, em("2026-12-03T05:00:00Z")), { aberto: true }, "sem horário = sempre aberto");
});

test("fora do horário (padrão): avisa que está fechado e aceita pedido agendado para a abertura", () => comRelogio("2026-12-03T01:00:00Z", async () => {
  const de = novoCliente();
  let r = await post(de, T("oi"));
  assert.match(texto(r.cliente[0]), /Estamos fechados agora\. Abrimos amanhã às 07:00/);
  assert.match(texto(r.cliente[0]), /será entregue a partir das 07:00 \(amanhã\)/);
  await conversa(de, [L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua das Flores, 123, Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
  r = await post(de, BT("ok"));
  assert.match(texto(r.cliente[0]), /recebido! Estamos fechados agora: ele será entregue a partir das 07:00 \(amanhã\)/);
  assert.doesNotMatch(texto(r.cliente[0]), /Previsão de entrega/);
  assert.match(texto(r.distrib[0]), /AGENDADO\*: entregar a partir das 07:00 \(amanhã\)/);
  const [p] = await pedidosDe(de);
  assert.equal(p.agendado, "07:00 (amanhã)");
}));

test("dentro do horário o pedido não é agendado", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  const r = await post(de, BT("ok"));
  assert.match(texto(r.cliente[0]), /Previsão de entrega: 30 a 50 minutos/);
  assert.equal((await pedidosDe(de))[0].agendado, undefined);
});

test("aceitarAgendado: false — fechado não abre pedido; se fechar no meio, não registra", async () => {
  cfg.horario.aceitarAgendado = false;
  try {
    let de = novoCliente();
    await comRelogio("2026-12-02T08:00:00Z", async () => {
      const r = await post(de, T("oi"));
      assert.equal(r.cliente.length, 2, "aviso de fechado + aviso de privacidade (contato novo)");
      assert.match(texto(r.cliente[0]), /fechados agora\. Abrimos hoje às 07:00\. Mande uma mensagem/);
      assert.equal(await store.getSessao(de), null);
    });
    de = novoCliente();
    await irAte(de, "confirmar");                                // aberto
    await comRelogio("2026-12-03T01:00:00Z", async () => {     // fechou antes de confirmar
      const r = await post(de, BT("ok"));
      assert.match(texto(r.cliente[0]), /Fechamos enquanto você montava o pedido/);
      assert.equal(r.distrib.length, 0);
      assert.equal((await pedidosDe(de)).length, 0);
    });
  } finally { cfg.horario.aceitarAgendado = true; }
});
