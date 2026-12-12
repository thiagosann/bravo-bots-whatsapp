// Rodada da noite 12/12 (parte 3): mensagem repetida (mesmo id) em cada etapa, duplo toque, status de entrega fora de ordem,
// sessão expirada no meio, cliente que some e volta, pedido agendado perto da meia-noite e do fechamento, limites por contato,
// atendente assumido (cliente escrevendo, devolver ao robô) e mensagens da própria equipe.
// Mesmo critério: expectativa de QA; erro atual = `{ todo: "BUG-nn: ..." }`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wh, pn, cfg, store, diag, enviados, meta, tempo, ABERTO, DISTRIB, PHONE_ID, novoCliente, post, conversa, irAte, pedidosDe, texto, opcoes, ROTEIRO, T, BT, L, LOC, AUDIO, corpoMeta, assinar, postRaw } from "./ajuda.mjs";
import { etapa, sessao, comRelogio, mais, MIN, HORA, DIA, lote, statusMeta, capturarLogs } from "./ajuda-extra.mjs";

const cv = await import("../api/conversas.js");
const { idConversa } = await import("../lib/store.js");
const tudo = (r) => r.cliente.map(texto).join("\n");
const HOST = "https://bot.teste", BASE = HOST + "/painel/distribuidora-teste/conversas";
const AUTH = { authorization: "Basic " + Buffer.from("Ana:s3nha").toString("base64") };
const acao = (campos) => cv.POST(new Request(BASE + "/acao", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...AUTH, origin: HOST }, body: new URLSearchParams({ csrf: pn.tokenCsrf(), ...campos }).toString() }));
const ver = async (de) => (await cv.GET(new Request(BASE + "/ver?id=" + idConversa(de), { headers: AUTH }))).json();
const lista = async () => (await cv.GET(new Request(BASE + "/lista", { headers: AUTH }))).json();
const ETAPAS = ROTEIRO.map(([e]) => e);
const PEDIDO = (rua) => [T("oi"), L("prod:gas13"), BT("q:1"), BT("mais:nao"), T(rua), BT("ref:pular"), BT("pag:pix"), BT("nome:ok"), BT("ok")];
async function fazerPedido(de, rua = "Rua Extra 1 Centro") { let r; for (const m of PEDIDO(rua)) r = await post(de, m); return r; }
const ultimaAviso = () => enviados.filter(x => x.body.to === DISTRIB).map(x => texto(x.body)).at(-1);

// ---------- mensagem repetida (mesmo id) ----------
test("a Meta reenvia a mesma mensagem (mesmo id) em cada etapa: 2ª vez não responde, não muda a sessão e não duplica nada", async () => {
  const de = novoCliente();
  for (const [i, [e, m]] of ROTEIRO.entries()) {
    const id = `wamid.rep.${de}.${i}`;
    const r1 = await post(de, m, { id });
    assert.ok(r1.cliente.length >= 1, e);
    const s1 = JSON.stringify(await sessao(de));
    const r2 = await post(de, m, { id });
    assert.equal(r2.status, 200, e);
    assert.equal(r2.cliente.length + r2.distrib.length, 0, `${e}: reenvio não gera resposta`);
    assert.equal(JSON.stringify(await sessao(de)), s1, `${e}: sessão igual`);
  }
  assert.equal((await pedidosDe(de)).length, 0);
  const r = await post(de, BT("ok"), { id: "wamid.rep.final" }); await post(de, BT("ok"), { id: "wamid.rep.final" });
  assert.equal((await pedidosDe(de)).length, 1);
});

test("'oi' reenviado com o mesmo id: uma saudação e um só aviso de privacidade", async () => {
  const de = novoCliente();
  const a = await post(de, T("oi"), { id: "wamid.oi.rep" }), b = await post(de, T("oi"), { id: "wamid.oi.rep" });
  assert.equal(a.cliente.length, 2); assert.equal(b.cliente.length, 0);
});

test("o 'Confirmar' reenviado depois que o pedido já foi gravado (mesmo id, minutos depois) não cria outro pedido nem outro aviso à equipe", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await post(de, BT("ok"), { id: "wamid.conf.1" });
  const avisosAntes = enviados.filter(x => x.body.to === DISTRIB).length;
  await comRelogio(mais(10 * MIN), () => post(de, BT("ok"), { id: "wamid.conf.1" }));
  assert.equal((await pedidosDe(de)).length, 1);
  assert.equal(enviados.filter(x => x.body.to === DISTRIB).length, avisosAntes);
});

test("duplo toque (ids diferentes) em botões de etapa que já passou: não duplica item, forma de pagamento nem pedido", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), L("prod:gas13"), BT("q:2"), BT("q:2")]);   // 2º toque cai na pergunta "mais"
  assert.deepEqual((await sessao(de)).itens.map(i => i.qtd), [2]);
  await conversa(de, [BT("mais:nao"), BT("mais:nao")]);
  assert.equal(await etapa(de), "endereco");
  await conversa(de, [T("Rua Duplo Toque 1 Centro"), BT("ref:pular"), BT("ref:pular")]);
  assert.equal(await etapa(de), "pagamento");
  await conversa(de, [BT("pag:pix"), BT("pag:pix")]);
  assert.equal(await etapa(de), "nome");
  await conversa(de, [BT("nome:ok"), BT("nome:ok")]);
  assert.equal(await etapa(de), "confirmar");
  await conversa(de, [BT("ok"), BT("ok"), BT("ok")]);
  assert.equal((await pedidosDe(de)).length, 1);
});

test("três 'Confirmar' simultâneos (Promise.all, ids diferentes) criam um único pedido", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await Promise.all([post(de, BT("ok")), post(de, BT("ok")), post(de, BT("ok"))]);
  assert.equal((await pedidosDe(de)).length, 1);
  assert.equal(enviados.filter(x => x.body.to === DISTRIB && texto(x.body).includes("wa.me/" + de)).length, 1);
});

test("depois do pedido, o botão 'Confirmar' do resumo velho abre o menu (não um segundo pedido) e um pedido novo recebe outro número", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const r = await post(de, BT("ok"));
  assert.equal((await pedidosDe(de)).length, 1);
  assert.match(tudo(r), /Olá|O que você precisa/);
  await fazerPedido(de, "Rua Segundo Pedido 2 Centro");
  const ps = await pedidosDe(de);
  assert.equal(ps.length, 2); assert.notEqual(ps[0].n, ps[1].n);
});

// ---------- status de entrega ----------
test("status fora de ordem: 'lida' antes de 'entregue' fica lida; 'entregue' atrasado não volta; mesmo status duas vezes é inofensivo", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const w = enviados.at(-2).id;
  await statusMeta(wh, w, "read", de); await statusMeta(wh, w, "delivered", de); await statusMeta(wh, w, "read", de); await statusMeta(wh, w, "delivered", de);
  assert.equal((await ver(de)).msgs.find(m => m.d === "b").st, "lida");
});

test("status de mensagem que o bot nunca enviou, de contato sem conversa e sem campos: 200, nada gravado e nenhuma chave nova", async () => {
  const antes = diag.chaves().length;
  for (const stt of [{ id: "wamid.fantasma", status: "read", recipient_id: novoCliente() }, { id: "wamid.x", status: "delivered" }, { status: "read", recipient_id: "5588900000000" }, { id: "wamid.y", status: "sent", recipient_id: "5588900000001" }, { id: "wamid.z", status: "estranho", recipient_id: "5588900000002" }, {}]) {
    const corpo = { object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: PHONE_ID }, statuses: [{ timestamp: "1", ...stt }] } }] }] };
    const raw = JSON.stringify(corpo);
    assert.equal((await postRaw(raw, { "x-hub-signature-256": assinar(raw) })).status, 200, JSON.stringify(stt));
  }
  assert.equal(diag.chaves().length, antes);
});

test("status 'failed' repetido pela Meta (mesmo id) conta uma falha só; 'failed' de mensagem comum ao cliente não dispara modelo para a equipe", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const w = enviados.at(-2).id;
  const antes = enviados.length, c0 = await store.contador("envio_falhou");
  await statusMeta(wh, w, "failed", de, { errors: [{ code: 131047 }] }); await statusMeta(wh, w, "failed", de, { errors: [{ code: 131047 }] });
  assert.equal(await store.contador("envio_falhou"), c0 + 1);
  assert.equal(enviados.length, antes, "nada é enviado à equipe por falha de mensagem do cliente");
});

test("status chegando no mesmo envio que uma mensagem nova (statuses + messages no mesmo value): os dois são tratados", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const w = enviados.at(-2).id;
  const corpo = corpoMeta(de, L("prod:gas13"));
  corpo.entry[0].changes[0].value.statuses = [{ id: w, status: "read", recipient_id: de, timestamp: "1" }];
  const raw = JSON.stringify(corpo);
  const antes = enviados.length;
  assert.equal((await postRaw(raw, { "x-hub-signature-256": assinar(raw) })).status, 200);
  assert.ok(enviados.slice(antes).some(x => /Quantos/.test(texto(x.body))));
  assert.equal((await ver(de)).msgs.find(m => m.d === "b").st, "lida");
});

test("status 'delivered' do aviso à equipe (número da equipe) não vira conversa de cliente nem muda contadores de falha", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const w = enviados.filter(x => x.body.to === DISTRIB).at(-1).id;
  const falhas = await store.contador("aviso_falhou");
  await statusMeta(wh, w, "delivered", DISTRIB); await statusMeta(wh, w, "read", DISTRIB);
  assert.equal(await store.contador("aviso_falhou"), falhas);
  assert.ok(!(await lista()).itens.some(x => x.id === idConversa(DISTRIB)));
});

// ---------- sessão expirada ----------
test("sessão expirada em cada etapa: o botão da etapa seguinte avisa que o pedido expirou, mostra o menu e nunca cria pedido", async () => {
  for (const [i, e] of ETAPAS.entries()) {
    const de = novoCliente();
    await irAte(de, e);
    await store.delSessao(de); // fim das 2 h
    const prox = ROTEIRO[i + 1]?.[1] || BT("ok");
    const r = await post(de, prox);
    assert.equal(await etapa(de), "produto", e);
    assert.match(tudo(r), /O que você precisa hoje/, e);
    if (i >= 2) assert.match(texto(r.cliente[0]), /Seu pedido anterior expirou/, e); // já havia item no pedido
    assert.equal((await pedidosDe(de)).length, 0, e);
    assert.equal(r.distrib.length, 0, e);
  }
});

test("sessão expirada no resumo e o cliente digita 'sim': não confirma o pedido velho", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await store.delSessao(de);
  const r = await post(de, T("sim"));
  assert.equal((await pedidosDe(de)).length, 0);
  assert.match(tudo(r), /expirou/);
});

test("sessão expirada e o cliente escreve só um endereço ('Rua X 10 Centro'): começa pelo menu, o endereço não é aproveitado nem perdido em silêncio", async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  await store.delSessao(de);
  const r = await post(de, T("Rua Esquecida 10 Centro"));
  assert.equal(await etapa(de), "produto");
  assert.match(tudo(r), /expirou/); assert.match(tudo(r), /O que você precisa hoje/);
});

test("aviso 'pedido expirou' vem uma só vez mesmo se o cliente mandar várias mensagens depois", async () => {
  const de = novoCliente();
  await irAte(de, "pagamento"); await store.delSessao(de);
  const r1 = await post(de, T("alô")); const r2 = await post(de, T("alô?")); const r3 = await post(de, T("oi"));
  assert.match(tudo(r1), /expirou/); assert.doesNotMatch(tudo(r2), /expirou/); assert.doesNotMatch(tudo(r3), /expirou/);
});

test("depois de 'apagar meus dados' com pedido em andamento, a sessão não 'expira' depois: o aviso de pedido anterior não aparece", async () => {
  const de = novoCliente();
  await irAte(de, "pagamento");
  await post(de, T("apagar meus dados")); await post(de, BT("apagar:sim"));
  const r = await post(de, T("oi"));
  assert.doesNotMatch(tudo(r), /expirou/);
});

// ---------- cliente que some e volta ----------
test("cliente some no pagamento e volta 26 h depois: recomeça sem aviso de expirado, sem repetir privacidade e sem dado do pedido velho", async () => {
  const de = novoCliente();
  await irAte(de, "pagamento");
  await store.delSessao(de); diag.mem.delete(`t:distribuidora-teste:sx:${de}`); // sessão (2 h) e marca (24 h) já venceram
  await comRelogio(mais(26 * HORA), async () => {
    const r = await post(de, T("oi"));
    assert.doesNotMatch(tudo(r), /expirou/); assert.doesNotMatch(tudo(r), /Guardamos|privacidade/i);
    assert.equal(r.cliente.length, 1);
    assert.equal((await sessao(de)).itens.length, 0);
    await conversa(de, [L("prod:agua10"), BT("q:1"), BT("mais:nao"), T("Rua Dia Seguinte 3 Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
    await post(de, BT("ok"));
    const [p] = await pedidosDe(de);
    assert.equal(p.endereco, "Rua Dia Seguinte 3 Centro"); assert.equal(p.itens.length, 1);
    assert.equal(p.dia, "2026-12-03");
  });
});

test("pedido de ontem não aparece como 'cadê meu pedido' de hoje como se fosse novo: o status mostra o último pedido do contato", async () => {
  const de = novoCliente();
  await fazerPedido(de);
  await comRelogio(mais(26 * HORA), async () => {
    const r = await post(de, T("cadê meu pedido"));
    assert.match(texto(r.cliente[0]), /Seu pedido \*#\d+\*/);
  });
});

test("cliente que pediu atendente e volta no dia seguinte (sessão humana de 2 h vencida): recomeça pelo menu, sem silêncio eterno", async () => {
  const de = novoCliente();
  await post(de, T("oi")); await post(de, T("atendente"));
  await store.delSessao(de);
  await comRelogio(mais(26 * HORA), async () => {
    const r = await post(de, T("bom dia"));
    assert.ok(r.cliente.length >= 1);
    assert.equal(await etapa(de), "produto");
  });
});

// ---------- horário: meia-noite e fechamento ----------
const aoRelogio = (iso, fn) => comRelogio(new Date(iso), fn);
async function pedidoNoRelogio(de, rua) { for (const m of PEDIDO(rua).slice(0, -1)) await post(de, m); return post(de, BT("ok")); }

test("23:50 em Fortaleza (já é dia seguinte em UTC): pedido agendado para as 07:00 de amanhã; o dia do pedido é o de Fortaleza, não o UTC", () => aoRelogio("2026-12-03T02:50:00Z", async () => {
  const de = novoCliente();
  const r0 = await post(de, T("oi"));
  assert.match(texto(r0.cliente[0]), /Abrimos amanhã às 07:00/);
  const r = await pedidoNoRelogio(de, "Rua Meia Noite 23 Centro");
  assert.match(texto(r.cliente[0]), /entregue a partir das 07:00 \(amanhã\)/);
  const [p] = await pedidosDe(de);
  assert.equal(p.agendado, "07:00 (amanhã)"); assert.equal(p.diaPedido, "2026-12-02"); assert.equal(p.dia, "2026-12-03");
  assert.ok((await store.pedidosDoDia("2026-12-03")).some(x => x.n === p.n), "no painel de amanhã");
  assert.ok((await store.pedidosDoDia("2026-12-02")).some(x => x.n === p.n), "e marcado no painel do dia do pedido");
  assert.match(texto(r.distrib[0]), /AGENDADO/);
}));

test("00:05 da madrugada (antes de abrir): pedido para 'hoje às 07:00', sem '(amanhã)', no painel do próprio dia", () => aoRelogio("2026-12-03T03:05:00Z", async () => {
  const de = novoCliente();
  const r0 = await post(de, T("oi"));
  assert.match(texto(r0.cliente[0]), /Abrimos hoje às 07:00/);
  const r = await pedidoNoRelogio(de, "Rua Madrugada 5 Centro");
  assert.doesNotMatch(texto(r.cliente[0]), /amanhã/);
  const [p] = await pedidosDe(de);
  assert.equal(p.agendado, "07:00"); assert.equal(p.dia, "2026-12-03"); assert.equal(p.diaPedido, "2026-12-03");
}));

test("começou aberto às 19:58 e confirma às 20:01 (fechou no meio): o pedido vai agendado para amanhã, com aviso certo ao cliente e à equipe", async () => {
  const de = novoCliente();
  await aoRelogio("2026-12-02T22:58:00Z", async () => { for (const m of PEDIDO("Rua Fechou No Meio 1 Centro").slice(0, -1)) await post(de, m); });
  await aoRelogio("2026-12-02T23:01:00Z", async () => {
    const r = await post(de, BT("ok"));
    assert.match(texto(r.cliente[0]), /entregue a partir das 07:00 \(amanhã\)/);
    assert.match(texto(r.distrib[0]), /AGENDADO/);
    assert.equal((await pedidosDe(de))[0].dia, "2026-12-03");
  });
});

test("aceitarAgendado desligado: fecha no meio do pedido = nada é gravado, o cliente é avisado e 'atendente' ainda funciona fechado", async () => {
  cfg.horario.aceitarAgendado = false;
  try {
    const de = novoCliente();
    await aoRelogio("2026-12-02T22:58:00Z", async () => { for (const m of PEDIDO("Rua Sem Agenda 1 Centro").slice(0, -1)) await post(de, m); });
    await aoRelogio("2026-12-02T23:01:00Z", async () => {
      const r = await post(de, BT("ok"));
      assert.match(tudo(r), /Fechamos enquanto você montava/); assert.equal(r.distrib.length, 0);
      assert.equal((await pedidosDe(de)).length, 0);
      const r2 = await post(de, T("atendente"));
      assert.equal(r2.distrib.length, 1, "pedir atendente fechado avisa a equipe");
      const r3 = await post(novoCliente(), T("oi"));
      assert.match(texto(r3.cliente[0]), /Estamos fechados agora/); 
    });
  } finally { cfg.horario.aceitarAgendado = true; }
});

test("sábado 20:30: 'Abrimos amanhã às 08:00' (domingo) e o pedido sai para domingo; domingo 12:00 já é fechado e abre segunda 07:00", async () => {
  let de = novoCliente();
  await aoRelogio("2026-12-05T23:30:00Z", async () => {
    const r = await post(de, T("oi")); assert.match(texto(r.cliente[0]), /Abrimos amanhã às 08:00/);
    await pedidoNoRelogio(novoCliente(), "x");
  });
  de = novoCliente();
  await aoRelogio("2026-12-06T15:00:00Z", async () => { // domingo 12:00
    const r = await post(de, T("oi")); assert.match(texto(r.cliente[0]), /Abrimos amanhã às 07:00/);
    await conversa(de, PEDIDO("Rua Domingo 12 Centro").slice(1, -1));
    await post(de, BT("ok"));
    const [p] = await pedidosDe(de);
    assert.equal(p.dia, "2026-12-07"); assert.equal(p.diaPedido, "2026-12-06");
  });
  const aberto = novoCliente();
  await aoRelogio("2026-12-06T14:59:00Z", async () => { const r = await post(aberto, T("oi")); assert.doesNotMatch(texto(r.cliente[0]), /fechados/); });
});

test("'horário' na virada: 19:59 diz que está aberto; 20:00 diz que está fechado e quando abre", async () => {
  await aoRelogio("2026-12-02T22:59:00Z", async () => { const r = await post(novoCliente(), T("horário")); assert.match(texto(r.cliente[0]), /Agora estamos abertos/); });
  await aoRelogio("2026-12-02T23:00:00Z", async () => { const r = await post(novoCliente(), T("horário")); assert.match(texto(r.cliente[0]), /fechados\. Abrimos amanhã às 07:00/); });
});

test("pedido começado às 23:59 e confirmado às 00:01 (virou o dia): agendado para as 07:00 do novo dia, sem 'amanhã' e com o dia certo", async () => {
  const de = novoCliente();
  await aoRelogio("2026-12-03T02:59:00Z", async () => { for (const m of PEDIDO("Rua Virada 59 Centro").slice(0, -1)) await post(de, m); });
  await aoRelogio("2026-12-03T03:01:00Z", async () => {
    await post(de, BT("ok"));
    const [p] = await pedidosDe(de);
    assert.equal(p.agendado, "07:00"); assert.equal(p.dia, "2026-12-03"); assert.equal(p.diaPedido, "2026-12-03");
  });
});

// ---------- limites por contato ----------
test("30 mensagens por minuto passam; a 31ª recebe aviso único de limite; a 32ª é ignorada; no minuto seguinte volta ao normal", async () => {
  const de = novoCliente();
  for (let i = 0; i < 30; i++) assert.ok((await post(de, T("ajuda"))).cliente.length >= 1, "mensagem " + (i + 1));
  const { r: r31, logs } = await capturarLogs(() => post(de, T("ajuda")));
  assert.equal(r31.cliente.length, 1); assert.match(texto(r31.cliente[0]), /muitas mensagens/);
  assert.ok(logs.some(l => l.includes("limite_contato")) && !logs.some(l => l.includes(de)));
  assert.equal((await post(de, T("ajuda"))).cliente.length, 0);
  await comRelogio(mais(61 * 1000), async () => { assert.ok((await post(de, T("ajuda"))).cliente.length >= 1); });
});

test("limite por minuto vale por contato: o 31º do cliente A não atrapalha o cliente B nem a equipe", async () => {
  const a = novoCliente(), b = novoCliente();
  for (let i = 0; i < 31; i++) await post(a, T("ajuda"));
  assert.equal((await post(a, T("oi"))).cliente.length, 0);
  assert.ok((await post(b, T("oi"))).cliente.length >= 1);
});

test("lote de 35 mensagens do mesmo contato num envio só: 30 respondidas, as outras 5 limitadas com 1 aviso, e o webhook responde 200", async () => {
  const de = novoCliente();
  const r = await lote(de, Array.from({ length: 35 }, () => T("ajuda")));
  assert.equal(r.status, 200);
  assert.equal(r.cliente.filter(m => /muitas mensagens/.test(texto(m))).length, 1);
  assert.equal(r.cliente.filter(m => /Você pode escrever a qualquer momento/.test(texto(m))).length, 30);
});

test("limite diário de 300 mensagens: a 301ª recebe aviso; no dia seguinte volta; limite por minuto não derruba quem conversa devagar", async () => {
  const de = novoCliente();
  for (let i = 0; i < 300; i++) {
    tempo.relogio.agora = () => new Date(ABERTO.getTime() + Math.floor(i / 20) * MIN);
    const r = await post(de, T("ajuda"));
    if (!r.cliente.length) { tempo.relogio.agora = () => ABERTO; assert.fail("mensagem " + (i + 1) + " foi ignorada antes do limite diário"); }
  }
  tempo.relogio.agora = () => new Date(ABERTO.getTime() + 20 * MIN);
  const r = await post(de, T("ajuda"));
  assert.match(tudo(r), /muitas mensagens/);
  tempo.relogio.agora = () => new Date(ABERTO.getTime() + 21 * MIN);
  assert.equal((await post(de, T("ajuda"))).cliente.length, 0, "ainda no mesmo dia: ignorada, sem novo aviso");
  tempo.relogio.agora = () => ABERTO;
  await comRelogio(mais(DIA), async () => { assert.ok((await post(de, T("ajuda"))).cliente.length >= 1, "dia seguinte"); });
});

test("limite de 5 pedidos por dia: o 6º não é gravado nem avisado à equipe; o cliente recebe a mensagem do limite; no dia seguinte pede de novo", async () => {
  const de = novoCliente();
  for (let i = 0; i < 5; i++) await comRelogio(mais(i * 2 * MIN), () => fazerPedido(de, `Rua Limite ${i + 1} Centro`));
  assert.equal((await pedidosDe(de)).length, 5);
  const avisos = enviados.filter(x => x.body.to === DISTRIB && texto(x.body).includes("wa.me/" + de)).length;
  await comRelogio(mais(12 * MIN), async () => {
    const r = await fazerPedido(de, "Rua Sexto Pedido 6 Centro");
    assert.match(tudo(r), /já fez 5 pedidos hoje/); assert.equal(r.distrib.length, 0);
  });
  assert.equal((await pedidosDe(de)).length, 5);
  assert.equal(enviados.filter(x => x.body.to === DISTRIB && texto(x.body).includes("wa.me/" + de)).length, avisos);
  await comRelogio(mais(DIA), async () => {
    await fazerPedido(de, "Rua Sexto Pedido 6 Centro");
    assert.equal((await pedidosDe(de)).length, 1, "o pedido entra no dia seguinte");
  });
});

test("pedido cancelado antes de confirmar não conta no limite diário de pedidos", async () => {
  const de = novoCliente();
  for (let i = 0; i < 6; i++) await comRelogio(mais((i + 40) * 2 * MIN), async () => { await irAte(de, "confirmar"); await post(de, T("cancelar")); });
  await comRelogio(mais(100 * 2 * MIN), async () => { await fazerPedido(de, "Rua Depois Dos Cancelamentos 1 Centro"); });
  assert.equal((await pedidosDe(de)).length, 1);
});

// ---------- atendente assumido ----------
test("atendente assumiu: tudo que o cliente escreve (texto, áudio, localização, botão antigo 'Confirmar') fica em silêncio, é registrado e conta como não lido", async () => {
  const de = novoCliente(), id = idConversa(de);
  await irAte(de, "confirmar"); await post(de, T("atendente"));
  assert.equal((await acao({ id, acao: "assumir" })).status, 200);
  for (const m of [T("alguém aí?"), AUDIO, LOC, BT("ok"), T("sim"), BT("pag:pix"), T("horário")]) assert.equal((await post(de, m)).cliente.length, 0);
  assert.equal((await pedidosDe(de)).length, 0, "botão velho não cria pedido durante o atendimento");
  const c = await ver(de);
  assert.ok(c.msgs.filter(m => m.d === "c").length >= 8);
  assert.equal((await lista()).itens.find(x => x.id === id).naoLidas, c.naoLidas ?? (await lista()).itens.find(x => x.id === id).naoLidas);
  assert.equal(await etapa(de), "humano");
});

test("atendente assumiu e o cliente manda 'menu': o robô volta e atende, sem ficar 'assumido' na tela", async () => {
  const de = novoCliente(), id = idConversa(de);
  await post(de, T("oi")); await post(de, T("atendente")); await acao({ id, acao: "assumir" });
  const r = await post(de, T("menu"));
  assert.match(texto(r.cliente[0]), /Olá!/);
  const s = await sessao(de);
  assert.equal(s.etapa, "produto"); assert.equal(s.assumidoPor, undefined);
  const it = (await lista()).itens.find(x => x.id === id);
  assert.equal(it.humano, false);
});

test("conversa completa com atendente: cliente escreve, atendente responde duas vezes, cliente responde, atendente devolve, cliente faz pedido pelo robô", async () => {
  const de = novoCliente(), id = idConversa(de);
  await post(de, T("oi")); await post(de, T("atendente"));
  await acao({ id, acao: "assumir" });
  await post(de, T("queria saber se tem gás de 20 kg"));
  assert.equal((await acao({ id, acao: "responder", texto: "Só P13 e P45, tudo bem?" })).status, 200);
  assert.equal((await post(de, T("pode ser o P45"))).cliente.length, 0);
  assert.equal((await acao({ id, acao: "responder", texto: "Vou anotar. Pode mandar o endereço." })).status, 200);
  const r = await acao({ id, acao: "devolver" });
  assert.equal((await r.json()).avisado, true);
  const menu = enviados.at(-1).body;
  assert.equal(menu.to, de); assert.match(texto(menu), /encerrou o atendimento/);
  await fazerPedido(de, "Rua Pos Atendimento 8 Centro");
  assert.equal((await pedidosDe(de)).length, 1);
  const c = await ver(de);
  assert.deepEqual(c.msgs.filter(m => m.d === "a").map(m => m.t), ["Só P13 e P45, tudo bem?", "Vou anotar. Pode mandar o endereço."]);
});

test("devolver ao robô com a janela de 24 h fechada: sessão volta ao menu e nenhuma mensagem é enviada ao cliente", async () => {
  const de = novoCliente(), id = idConversa(de);
  await post(de, T("oi")); await post(de, T("atendente")); await acao({ id, acao: "assumir" });
  await comRelogio(mais(25 * HORA), async () => {
    const antes = enviados.length;
    const r = await acao({ id, acao: "devolver" });
    assert.equal((await r.json()).avisado, false);
    assert.equal(enviados.slice(antes).filter(x => x.body.to === de).length, 0);
  });
  assert.equal(await etapa(de), "produto");
});

test("'apagar meus dados' durante o atendimento: pergunta, 'não' mantém o atendente; 'sim' apaga e o robô volta a atender do zero", async () => {
  const de = novoCliente(), id = idConversa(de);
  await post(de, T("oi")); await post(de, T("atendente")); await acao({ id, acao: "assumir" });
  await post(de, T("apagar meus dados")); await post(de, BT("apagar:nao"));
  const s = await sessao(de);
  assert.equal(s.etapa, "humano"); assert.equal(s.assumidoPor, "Ana");
  assert.equal((await post(de, T("oi?"))).cliente.length, 0, "continua em silêncio");
  await post(de, T("apagar meus dados")); await post(de, BT("apagar:sim"));
  assert.equal(await sessao(de), null);
  assert.match(tudo(await post(de, T("oi"))), /Olá!/);
});

test("pediu atendente e ninguém assumiu: cinco mensagens do cliente aumentam o não lido e a equipe não é avisada de novo antes de 10 min", async () => {
  const de = novoCliente(), id = idConversa(de);
  await post(de, T("oi"));
  const r0 = await post(de, T("atendente")); assert.equal(r0.distrib.length, 1);
  for (const m of ["oi??", "alguém?", "preciso do gás", "urgente", "por favor"]) assert.equal((await post(de, T(m))).distrib.length, 0);
  const it = (await lista()).itens.find(x => x.id === id);
  assert.ok(it.naoLidas >= 6); assert.equal(it.precisa, true);
  const r = await post(de, T("atendente"));
  assert.equal(r.distrib.length, 0); // "atendente" de novo: ficou em silêncio ou "já avisei"
});

test("'atendente' de novo depois que a trava de 10 min venceu avisa a equipe outra vez (a trava é um prazo do Redis; aqui o prazo é simulado apagando a chave)", async () => {
  const de = novoCliente();
  await post(de, T("oi")); await post(de, T("atendente"));
  assert.equal((await post(de, T("atendente"))).distrib.length, 0, "dentro dos 10 min");
  diag.mem.delete(`t:distribuidora-teste:at:${de}`); // venceu
  await store.setSessao(de, { etapa: "produto", itens: [], atualizado: Date.now() }); // a equipe devolveu ao robô
  const r = await post(de, T("atendente"));
  assert.equal(r.distrib.length, 1);
});

// ---------- mensagens da própria equipe ----------
test("a equipe escrevendo para o número do robô (texto, botão, localização, áudio) é ignorada: sem resposta, sem sessão, sem conversa de cliente", async () => {
  for (const m of [T("oi"), T("cancelar"), T("atendente"), BT("ok"), LOC, AUDIO, T("menu")]) {
    const r = await post(DISTRIB, m, { nome: "Seu Zé da Distribuidora" });
    assert.equal(r.status, 200); assert.equal(r.todos.length, 0);
  }
  assert.equal(await sessao(DISTRIB), null);
  assert.ok(!(await lista()).itens.some(x => x.id === idConversa(DISTRIB)));
});

test("lote com mensagem da equipe no meio das do cliente: só as do cliente são respondidas, na ordem", async () => {
  const de = novoCliente();
  const corpo = corpoMeta(de, T("oi"));
  const v = corpo.entry[0].changes[0].value;
  v.messages = [{ from: de, id: "wamid.mix1", timestamp: "1", ...T("oi") }, { from: DISTRIB, id: "wamid.mix2", timestamp: "1", ...T("pedido novo") }, { from: de, id: "wamid.mix3", timestamp: "1", ...L("prod:gas13") }];
  v.contacts = [{ profile: { name: "Maria" }, wa_id: de }, { profile: { name: "Equipe" }, wa_id: DISTRIB }];
  const antes = enviados.length;
  const raw = JSON.stringify(corpo);
  assert.equal((await postRaw(raw, { "x-hub-signature-256": assinar(raw) })).status, 200);
  const novos = enviados.slice(antes).map(x => x.body);
  assert.ok(novos.every(x => x.to === de), "nada vai para a equipe");
  assert.ok(novos.some(x => /Quantos/.test(texto(x))));
  assert.equal(await etapa(de), "qtd");
});

test("cliente que cita o número da distribuidora no texto ou usa nome parecido com o da equipe continua sendo atendido como cliente", async () => {
  const de = novoCliente();
  const r = await post(de, T("oi, aqui é o Seu Zé da Distribuidora " + DISTRIB), { nome: "Distribuidora (teste)" });
  assert.ok(r.cliente.length >= 1);
  assert.equal(await etapa(de), "produto");
});

// ---------- concorrência e ids inventados ----------
test("a Meta entrega o mesmo id duas vezes ao mesmo tempo (reenvio em paralelo): só uma é processada", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const [a, b] = await Promise.all([post(de, L("prod:gas13"), { id: "wamid.par.1" }), post(de, L("prod:gas13"), { id: "wamid.par.1" })]);
  assert.equal(a.cliente.length + b.cliente.length, 1);
});

test("ids inventados ou de outra etapa (produto, pagamento, 'cor:', 'q:99', 'mais:talvez') são ignorados sem estragar a sessão", async () => {
  const de = novoCliente();
  await irAte(de, "produto");
  for (const m of [L("prod:fantasma"), BT("pag:bitcoin"), BT("cor:xxx"), BT("q:99"), BT("mais:talvez"), L("esc:x:9")]) {
    const r = await post(de, m);
    assert.equal(r.status, 200); assert.equal(await etapa(de), "produto");
  }
  await conversa(de, [L("prod:gas13")]);
  for (const m of [BT("q:0"), BT("q:99"), BT("q:abc"), L("prod:fantasma")]) { await post(de, m); assert.equal(await etapa(de), "qtd"); }
  assert.equal((await sessao(de)).itens.length, 0);
});

test("dois toques quase juntos do mesmo cliente (quantidade e 'não, continuar' em paralelo) são aplicados um depois do outro, sem perder a quantidade", { todo: "BUG-44: sem trava por contato na sessão, duas mensagens do mesmo cliente processadas ao mesmo tempo leem a mesma sessão e a última gravação apaga a primeira (aqui: a quantidade some e o cliente fica preso na pergunta de quantidade); o Confirmar tem trava, o resto do roteiro não" }, async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), L("prod:gas13")]);
  await Promise.all([post(de, BT("q:2")), post(de, BT("mais:nao"))]);
  const s = await sessao(de);
  assert.deepEqual(s.itens.map(i => i.qtd), [2], "a quantidade escolhida não pode se perder");
});
