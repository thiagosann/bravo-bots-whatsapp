// Versão 0.9.0: segurança (N-34, N-35, N-37, N-39, N-40, N-42), fila do atendente com dias anteriores e casos extras dos
// BUG-45/46/48/52. Os BUG-45 a BUG-53 em si estão nos testes da rodada 19/12 (test/conversa-0900*.test.mjs), que deixaram
// de ser `todo`. Meta simulada e Redis em memória (test/ajuda.mjs): nada sai daqui.
import { test } from "node:test";
import assert from "node:assert/strict";
import { store, diag, cfg, ctx, clientes, wa, wh, tempo, ABERTO, novoCliente, post, irAte, pedidosDe, texto, T, BT, L, DISTRIB } from "./ajuda.mjs";
import { etapa, sessao, comRelogio, DIA } from "./ajuda-extra.mjs";

const at = await import("../api/atendente.js");
const { montarFila } = await import("../lib/fila.js");
const { rotulosStatus } = await import("../lib/telas.js");
const { alertasCliente } = await import("../lib/admin.js");
const { somaDias } = await import("../lib/tempo.js");
const tudo = (r) => r.cliente.map(texto).join("\n");
const fazerPedido = async (de) => { await irAte(de, "confirmar"); await post(de, BT("ok")); return (await pedidosDe(de))[0]; };

// ---------- N-34 ----------
test("N-34: 5 'cancelar' seguidos com o pedido já na rua = 1 aviso à equipe; o cliente sempre recebe resposta", async () => {
  const de = novoCliente(), p = await fazerPedido(de);
  await store.salvarPedido({ ...p, status: "saiu" });
  let avisos = 0;
  for (let i = 0; i < 5; i++) {
    const r = await post(de, T(i % 2 ? "cancelar" : "preciso cancelar"));
    avisos += r.distrib.length;
    assert.ok(r.cliente.length >= 1, `resposta ${i + 1}`);
    if (i) assert.match(tudo(r), /Já passei o seu pedido de cancelamento/);
  }
  assert.equal(avisos, 1);
  assert.equal((await store.getPedido(p.n)).status, "saiu");
});

// ---------- N-35 ----------
test("N-35: acima do teto diário de avisos à equipe nada é enviado, conta 'avisos_suprimidos' e o /admin mostra alerta", async () => {
  assert.equal(clientes.LIMITES_PADRAO.avisosEquipeDia, 200);
  assert.deepEqual(clientes.validarCliente({ ...cfg, limites: { avisosEquipeDia: 50 } }), []);
  assert.ok(clientes.validarCliente({ ...cfg, limites: { avisosEquipeDia: 0 } }).some(x => /avisosEquipeDia/.test(x)));
  const antes = cfg.limites;
  cfg.limites = { avisosEquipeDia: (await store.contador("avisos_equipe")) + 1 };
  try {
    const a = novoCliente(), b = novoCliente();
    await post(a, T("oi")); await post(b, T("oi"));
    const r1 = await post(a, T("atendente"));
    assert.equal(r1.distrib.length, 1, "até o teto: avisa");
    const r2 = await post(b, T("atendente"));
    assert.equal(r2.distrib.length, 0, "acima do teto: não avisa");
    assert.match(tudo(r2), /ficou registrado/, "não promete 'avisei'");
    assert.ok((await store.contador("avisos_suprimidos")) >= 1);
    const res = await store.resumoAdmin({ conversas: false });
    assert.ok(res.contadores.avisos_suprimidos >= 1);
    assert.ok(alertasCliente(cfg, res).some(x => /teto de avisos à equipe/.test(x)));
    // pedido acima do teto: gravado, sem aviso, marcado "aviso não entregue" para o painel
    const c = novoCliente(); const r3 = await (async () => { await irAte(c, "confirmar"); return post(c, BT("ok")); })();
    assert.equal(r3.distrib.length, 0);
    const [p] = await pedidosDe(c);
    assert.ok(p && p.avisoFalhou.includes("equipe"));
  } finally { cfg.limites = antes; }
});

// ---------- N-37 ----------
test("N-37: 'ativo' é obrigatório e booleano; slugs demo, admin e api são reservados", () => {
  const { ativo, ...semAtivo } = cfg;
  assert.ok(clientes.validarCliente(semAtivo).some(x => /falta ativo/.test(x)));
  assert.ok(clientes.validarCliente({ ...cfg, ativo: "sim" }).some(x => /falta ativo/.test(x)));
  assert.deepEqual(clientes.validarCliente({ ...cfg, ativo: false }), []);
  for (const slug of ["demo", "admin", "api"]) assert.ok(clientes.validarCliente({ ...cfg, slug }).some(x => /reservado/.test(x)), slug);
});

test("N-37: cliente sem 'ativo' não atende nem abre painel; inativo que repete variável ou phoneId do ativo sai sozinho", () => {
  const { ativo, ...semAtivo } = cfg;
  const semLinha = { ...semAtivo, slug: "sem-ativo-ficticio", env: { ...cfg.env, phoneId: ["PHONE_FICTICIO_SEM_ATIVO"], senhaPainel: ["SENHA_FICTICIA_SEM_ATIVO"], equipe: ["EQUIPE_FICTICIA_SEM_ATIVO"], pix: [] } };
  // inativo que reaproveita TODAS as variáveis do ativo (inclusive o número)
  const copia = { ...cfg, slug: "modelo-copia-ficticio", ativo: false };
  clientes.CLIENTES.push(semLinha, copia);
  process.env.PHONE_FICTICIO_SEM_ATIVO = "999";
  try {
    assert.equal(clientes.clientePorSlug("sem-ativo-ficticio"), null);
    assert.equal(clientes.clientePorPhoneId("999"), null);
    assert.equal(clientes.clientePorSlug(cfg.slug)?.slug, cfg.slug, "o ativo continua no ar");
    assert.equal(clientes.clientePorPhoneId("123")?.slug, cfg.slug, "o número continua do ativo");
    const validos = clientes.clientesValidos().map(c => c.slug);
    assert.ok(validos.includes(cfg.slug)); assert.ok(!validos.includes("modelo-copia-ficticio"));
    assert.equal(clientes.clientePadrao()?.slug, cfg.slug);
    // dois ATIVOS com a mesma variável continuam saindo os dois (N-12)
    const conf = clientes.conflitosEnv([cfg, { ...cfg, slug: "outro-ativo-ficticio" }]);
    assert.ok(conf.has(cfg.slug) && conf.has("outro-ativo-ficticio"));
    const conf2 = clientes.conflitosEnv([cfg, copia]);
    assert.ok(!conf2.has(cfg.slug) && conf2.has("modelo-copia-ficticio"));
  } finally {
    clientes.CLIENTES.splice(clientes.CLIENTES.indexOf(semLinha), 1); clientes.CLIENTES.splice(clientes.CLIENTES.indexOf(copia), 1);
    delete process.env.PHONE_FICTICIO_SEM_ATIVO;
  }
});

// ---------- N-39 ----------
test("N-39: a trava tem dono; quem a perdeu (prazo vencido e pega por outro) não solta a trava do outro", async () => {
  const d1 = await store.travar("teste-dono", 20);
  assert.match(d1, /^[0-9a-f]{24}$/);
  assert.equal(await store.travar("teste-dono", 20), null, "ocupada");
  diag.mem.set(store.prefixo + "lk:teste-dono", "outra-execucao"); // prazo venceu e outra execução pegou
  assert.equal(await store.destravar("teste-dono", d1), false);
  assert.equal(diag.mem.get(store.prefixo + "lk:teste-dono"), "outra-execucao", "a trava da outra continua");
  assert.equal(await store.destravar("teste-dono"), false, "sem dono não solta");
  assert.equal(await store.destravar("teste-dono", "outra-execucao"), true);
  assert.equal(await store.travar("teste-dono", 20) !== null, true);
});

test("N-39: sem EVAL no Redis, soltar a trava cai para GET + comparação + DEL (mesma regra de dono)", async () => {
  const usados = [];
  diag.aoComando = (c) => { usados.push(c); if (c === "EVAL") throw Object.assign(new Error("sem eval"), { code: "redis_cmd" }); };
  try {
    const d = await store.travar("teste-sem-eval", 20);
    assert.equal(await store.destravar("teste-sem-eval", "outro"), false);
    assert.equal(await store.destravar("teste-sem-eval", d), true);
  } finally { diag.aoComando = null; }
  assert.deepEqual(usados, ["SET", "EVAL", "GET", "EVAL", "GET", "DEL"]);
});

test("N-39: envio à Meta tem prazo (8 s por padrão): resposta lenta vira erro 'meta_timeout' em vez de segurar a execução", async () => {
  assert.equal(wa.ENVIO_META.timeoutMs, 8000);
  const fetchAntes = globalThis.fetch, prazo = wa.ENVIO_META.timeoutMs;
  let sinal = null;
  globalThis.fetch = (url, opt) => { sinal = opt.signal; return new Promise((_, rej) => opt.signal.addEventListener("abort", () => rej(opt.signal.reason))); };
  wa.ENVIO_META.timeoutMs = 30;
  const vivo = setTimeout(() => {}, 5000); // o timer do AbortSignal.timeout não segura o processo de teste sozinho (no ar, o socket segura)
  try {
    const t0 = Date.now();
    await assert.rejects(wa.enviar(ctx, "5588900000001", { tipo: "texto", texto: "oi" }), (e) => e.code === "meta_timeout" && !/token|5588/.test(e.message));
    assert.ok(sinal, "o fetch recebeu um sinal de prazo"); assert.ok(Date.now() - t0 < 2000);
  } finally { clearTimeout(vivo); globalThis.fetch = fetchAntes; wa.ENVIO_META.timeoutMs = prazo; }
});

test("N-39: o webhook solta a trava do contato no fim (com o dono) e a mensagem seguinte entra na hora", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  assert.equal(diag.mem.has(store.prefixo + "lk:ct:" + de), false);
  const r = await post(de, L("prod:gas13"));
  assert.equal(r.status, 200); assert.equal(await etapa(de), "qtd");
});

// ---------- N-40 ----------
test("N-40: 'contato_ocupado' não conta tentativa nem vai para a fila de falhas (a Meta reenvia); depois da trava, processa", async () => {
  const de = novoCliente(); await post(de, T("oi"));
  const antes = { ...wh.TRAVA_CONTATO };
  wh.TRAVA_CONTATO.esperaMs = 40;
  const dono = await store.travar("ct:" + de, 20);
  try {
    for (let i = 0; i < wh.TENTATIVAS + 2; i++) {
      const r = await post(de, L("prod:gas13"), { id: "wamid.ocupado.1" });
      assert.equal(r.status, 500, `tentativa ${i + 1}: pede reenvio`);
    }
    assert.ok(!(await store.falhas()).some(f => f.wa === de), "nada do contato na fila");
    assert.equal(diag.mem.get(store.prefixo + "tf:wamid.ocupado.1"), undefined, "nenhuma tentativa contada");
  } finally { await store.destravar("ct:" + de, dono); Object.assign(wh.TRAVA_CONTATO, antes); }
  const r = await post(de, L("prod:gas13"), { id: "wamid.ocupado.1" });
  assert.equal(r.status, 200); assert.equal(await etapa(de), "qtd");
});

test("N-40: no máximo 5 itens do mesmo contato na fila de falhas; outro contato continua entrando", async () => {
  const de = novoCliente(), outro = novoCliente();
  const res = [];
  for (let i = 0; i < 7; i++) res.push(await store.guardarFalha({ value: { messages: [{ id: "x" + i }] }, motivo: "t", wa: de, msgId: "wamid.cap" + i }));
  assert.deepEqual(res, [true, true, true, true, true, false, false]);
  assert.equal(await store.guardarFalha({ value: { messages: [] }, motivo: "t", wa: outro, msgId: "wamid.cap.o" }), true);
  const fs = await store.falhas();
  assert.equal(fs.filter(f => f.wa === de).length, 5); assert.equal(fs.filter(f => f.wa === outro).length, 1);
});

// ---------- N-42 ----------
test("N-42: na referência, 'pessoa' solta numa frase ('falar com o porteiro, pessoa gente boa') é referência, não chama a equipe", async () => {
  const de = novoCliente(); await irAte(de, "referencia");
  const r = await post(de, T("falar com o porteiro, pessoa gente boa"));
  assert.equal(r.distrib.length, 0);
  assert.equal(await etapa(de), "pagamento");
  assert.equal((await sessao(de)).referencia, "falar com o porteiro, pessoa gente boa");
});

test("N-42: em etapa de texto livre a frase de intenção continua chamando ('quero falar com uma pessoa de verdade', 'preciso de um atendente')", async () => {
  for (const [et, frase] of [["referencia", "quero falar com uma pessoa de verdade"], ["endereco", "preciso de um atendente"], ["nome", "atendente por favor"], ["endereco", "me passa pra um atendente"]]) {
    const de = novoCliente(); await irAte(de, et);
    const r = await post(de, T(frase));
    assert.equal(await etapa(de), "humano", `${et}: ${frase}`); assert.equal(r.distrib.length, 1, frase);
  }
  // fora do texto livre a regra do BUG-43 fica como era ("me passa o contato de uma pessoa" no produto chama)
  const de = novoCliente(); await post(de, T("oi"));
  await post(de, T("me passa o contato de uma pessoa"));
  assert.equal(await etapa(de), "humano");
});

// ---------- fila do atendente ----------
test("fila do atendente: pedido de ontem ainda 'novo' e de anteontem 'saiu' aparecem (com a data); de 3 dias atrás e entregue não", async () => {
  const pedEm = async (dias, status) => {
    const de = novoCliente(); let p;
    await comRelogio(new Date(ABERTO.getTime() - dias * DIA), async () => { await irAte(de, "confirmar"); await post(de, BT("ok")); p = (await store.pedidosDoDia(store.hoje())).find(x => x.telefone === de); });
    if (status !== "novo") await store.salvarPedido({ ...p, status });
    return p;
  };
  const ontem = await pedEm(1, "novo"), anteontem = await pedEm(2, "saiu"), velho = await pedEm(3, "novo"), entregue = await pedEm(1, "entregue");
  const { fila } = await at.filaDe(ctx);
  const n = (p) => fila.find(x => x.n === p.n);
  assert.ok(n(ontem), "ontem"); assert.equal(n(ontem).deDia, somaDias(store.hoje(), -1));
  assert.ok(n(anteontem), "anteontem"); assert.equal(n(anteontem).status, "saiu");
  assert.ok(!n(velho), "3 dias: fora"); assert.ok(!n(entregue), "entregue: fora");
});

test("montarFila (pura): dias anteriores até 2 entram marcados, agendado para depois só conta, sem repetir", () => {
  const dia = "2026-12-10", R = rotulosStatus(cfg);
  const p = (n, d, status = "novo") => ({ n, status, dia: d, criadoEm: "2026-12-01T10:00:00Z", nomeCliente: "C", itens: [], total: 0 });
  const { fila, outrosDias } = montarFila({ dia, cfg, R, pedidos: [p(1, dia), p(2, "2026-12-09"), p(3, "2026-12-08", "saiu"), p(4, "2026-12-07"), p(5, "2026-12-11")] });
  assert.deepEqual(fila.map(x => x.n).sort(), [1, 2, 3]);
  assert.equal(fila.find(x => x.n === 1).deDia, ""); assert.equal(fila.find(x => x.n === 2).deDia, "2026-12-09");
  assert.equal(outrosDias, 1);
});

// ---------- extras dos BUGs ----------
test("BUG-46 (limites): 'Rua da Cancela, 10, Centro' é endereço; 'não quero mais nada' no 'mais algum item?' segue o pedido", async () => {
  let de = novoCliente(); await irAte(de, "endereco");
  await post(de, T("Rua da Cancela, 10, Centro")); assert.equal(await etapa(de), "referencia");
  de = novoCliente(); await irAte(de, "mais");
  await post(de, T("não quero mais nada")); assert.equal(await etapa(de), "endereco");
  de = novoCliente(); await irAte(de, "mais");
  await post(de, T("não quero mais")); assert.equal(await etapa(de), "endereco", "no 'mais', 'não quero mais' = só isso");
});

test("BUG-48 (limites): 'um galão' pergunta a quantidade; '200 galões' (acima do máximo) também; '2 coisas' não acha produto", async () => {
  for (const [frase, et] of [["um galão", "qtd"], ["200 galões", "qtd"]]) {
    const de = novoCliente(); await post(de, T("oi")); await post(de, T(frase));
    assert.equal(await etapa(de), et, frase);
  }
  const de = novoCliente(); await post(de, T("oi")); const r = await post(de, T("2 coisas"));
  assert.equal(await etapa(de), "produto"); assert.match(tudo(r), /Não encontrei/);
});

test("BUG-52 (limites): frase que não é de encerrar ('quero mais um gás') não vira 'só isso'", async () => {
  const de = novoCliente(); await irAte(de, "mais");
  await post(de, T("e esse preço?"));
  assert.equal(await etapa(de), "mais");
});

test("versão 0.9.0", async () => {
  const { VERSAO } = await import("../lib/versao.js");
  assert.equal(VERSAO, "0.9.0");
  tempo.relogio.agora = () => ABERTO;
});
