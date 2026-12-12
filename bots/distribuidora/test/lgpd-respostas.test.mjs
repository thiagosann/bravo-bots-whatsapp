// LGPD (docs/ramos-modelos.md §5.1): "apagar meus dados" também apaga as respostas das etapas genéricas (observação,
// preferência de horário, descrição do produto, defeito...). Para cada ramo novo e o _exemplo-teste: uma conversa grava
// um valor pessoal ÚNICO numa resposta genérica; depois "apagar meus dados" e a varredura de TODAS as chaves do Redis
// simulado do cliente (nome e valor) não acha mais o valor, nem o nome de perfil, nem o telefone. Clientes FICTÍCIOS,
// Meta simulada, Redis em memória.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pn, clientes, diag, novoCliente, post, texto, T, BT, L } from "./ajuda.mjs";
import { registrarBot, lerBotDeArquivo } from "../lib/bots.js";
import { APAGADO } from "../lib/store.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exemplo = registrarBot(lerBotDeArquivo(path.join(RAIZ, "ramos", "_exemplo-teste", "instrucoes.md")));
const adm = await import("../api/admin.js");
const HOST = "https://bot.teste";
const ADMIN_SENHA = "senha-do-admin-lgpd-respostas-30c";
process.env.ADMIN_SENHA = ADMIN_SENHA;

const HORARIO = { semana: Object.fromEntries(["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map(d => [d, [["00:00", "23:59"]]])), aceitarAgendado: true };
const base = (slug, nome, bot, n) => {
  const E = slug.toUpperCase().replace(/-/g, "_");
  return { slug, nome, ativo: true, status: "teste", bot, fuso: "America/Fortaleza", horario: HORARIO, retencaoDias: 90,
    env: { phoneId: `WA_PHONE_ID__${E}`, equipe: `EQUIPE_WA__${E}`, senhaPainel: `PAINEL_SENHA__${E}` },
    privacidade: { contato: "", link: "" }, textos: {}, _n: n };
};
const PRODUTOS_LANCHE = [{ id: "xburguer", nome: "X-burguer", preco: 25 }, { id: "batata", nome: "Batata frita (porção)", preco: 18 }];
const C = {
  lanchonete: { ...base("lgpd-lanche", "Lanche LGPD (fictício)", "lanchonete", 1), produtos: PRODUTOS_LANCHE,
    pagamentos: [{ id: "pix", nome: "Pix" }, { id: "dinheiro", nome: "Dinheiro", troco: true }],
    entrega: { taxa: 0, previsao: "40 min", area: "Centro" } },
  "salao-barbearia": { ...base("lgpd-salao", "Salão LGPD (fictício)", "salao-barbearia", 2),
    produtos: [{ id: "corte", nome: "Corte masculino", preco: 35, apelidos: ["cabelo"] }], entrega: { taxa: 0, previsao: "" } },
  loja: base("lgpd-loja", "Loja LGPD (fictícia)", "loja", 3),
  [exemplo.id]: base("lgpd-exemplo", "Conserta LGPD (teste)", exemplo.id, 4),
};
const P = {}, SENHA = {};
for (const [bot, c] of Object.entries(C)) {
  const n = c._n; delete c._n;
  P[bot] = `95${n}`; SENHA[bot] = `senha-ficticia-lgpd-${n}-0000000000`;
  Object.assign(process.env, { [c.env.phoneId]: P[bot], [c.env.equipe]: `558897777000${n}`, [c.env.senhaPainel]: SENHA[bot] });
  clientes.CLIENTES.push(c);
}
after(() => {
  for (const c of Object.values(C)) {
    const i = clientes.CLIENTES.indexOf(c); if (i >= 0) clientes.CLIENTES.splice(i, 1);
    for (const v of Object.values(c.env)) delete process.env[v];
  }
  delete process.env.ADMIN_SENHA;
});

const ctx = (bot) => clientes.contexto(C[bot]);
const ir = async (bot, de, nome, msgs) => { let r; for (const m of msgs) r = await post(de, m, { phoneId: P[bot], nome }); return r; };
const authPainel = (bot) => ({ authorization: "Basic " + Buffer.from("x:" + SENHA[bot]).toString("base64") });
const painelGet = async (bot) => pn.GET(new Request(`${HOST}/painel/${C[bot].slug}`, { headers: authPainel(bot) }));
const painelStatus = (bot, n, status) => pn.POST(new Request(`${HOST}/painel/${C[bot].slug}`, {
  method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST, ...authPainel(bot) },
  body: new URLSearchParams({ n: String(n), status, csrf: pn.tokenCsrf(C[bot].slug) }).toString() }));

// Varre TODAS as chaves do cliente no Redis simulado (nome da chave e valor, qualquer tipo) e devolve as que contêm algum termo.
const serial = (v) => (v instanceof Map ? JSON.stringify([...v]) : typeof v === "string" ? v : JSON.stringify(v));
function chavesCom(bot, termos) {
  const P = `t:${C[bot].slug}:`;
  return [...diag.mem.entries()].filter(([k]) => k.startsWith(P))
    .filter(([k, v]) => termos.some(t => k.includes(t) || serial(v).includes(t))).map(([k]) => k);
}

// Conversa até o resumo, com o valor único numa resposta GENÉRICA (texto livre) de cada ramo.
const ROTEIRO = {
  lanchonete: (U) => [T("oi"), L("prod:xburguer"), BT("q:1"), BT("mais:nao"), T(U), BT("esc:modo:1"), T("retirar no balcão"), BT("pag:pix"), BT("nome:ok")],
  "salao-barbearia": (U) => [T("oi"), T("cabelo"), BT("mais:nao"), T(U), T("tanto faz"), BT("nome:ok")],
  loja: (U) => [T("oi"), L("esc:categoria:3"), T(U), T("2 latas"), BT("esc:recebimento:1"), BT("nome:ok")],
  [exemplo.id]: (U) => [T("oi"), L("esc:aparelho:1"), T("não"), T(U), T("62000000"), BT("nome:ok")],
};
const ID_RESPOSTA = { lanchonete: "observacao", "salao-barbearia": "preferencia", loja: "procura", [exemplo.id]: "defeito" };

for (const [i, bot] of Object.keys(ROTEIRO).entries()) {
  test(`${bot}: "apagar meus dados" apaga a resposta genérica (após concluir o pedido em aberto) e nada do contato sobra no Redis`, async () => {
    const de = novoCliente(), NOME = `Zuleica Quirino${i}`, U = `Marta Sigilosa ${i} QZ7${i}X anotada`;
    const st = ctx(bot).st;
    let r = await ir(bot, de, NOME, ROTEIRO[bot](U));
    assert.ok(texto(r.cliente[0]).includes(U), "resumo mostra a resposta genérica");
    r = await ir(bot, de, NOME, [BT("ok")]);
    assert.match(texto(r.cliente[0]), /^✅/, "pedido/solicitação registrado");
    const [n] = await st.pedidosDoDia(st.hoje()).then(l => l.filter(p => p.telefone === de).map(p => p.n));
    assert.ok(n, "pedido gravado");
    assert.equal((await st.getPedido(n)).respostas.find(x => x.id === ID_RESPOSTA[bot]).valor, U, "valor único gravado na resposta genérica");
    await st.guardarFalha({ value: { messages: [{ from: de, text: { body: U } }] }, motivo: "teste", wa: de, msgId: "wamid.lgpd" + i }); // fila de falhas do contato
    assert.ok(chavesCom(bot, [U]).length >= 3, "antes: pedido, histórico de conversa e fila de falhas têm o valor");

    // pedido em aberto: a regra BUG-06 vale (fica até concluir), o resto do contato já sai
    await ir(bot, de, NOME, [T("apagar meus dados")]);
    r = await ir(bot, de, NOME, [BT("apagar:sim")]);
    assert.match(r.cliente.map(texto).join("\n"), new RegExp(`#${n}`), "avisa o pedido pendente");
    assert.equal((await st.getPedido(n)).apagarAposConcluir, true);
    assert.deepEqual(chavesCom(bot, [U, NOME, de]), [st.prefixo + `p:${n}`], "em aberto: só o próprio pedido ainda guarda o contato");
    assert.equal(await st.contarFalhas(), 0, "fila de falhas do contato limpa");

    // concluído pelo painel: anonimiza (campos fixos e respostas genéricas)
    assert.equal((await painelStatus(bot, n, "saiu")).status, 303);
    assert.equal((await st.getPedido(n)).respostas.find(x => x.id === ID_RESPOSTA[bot]).valor, U, "ainda em aberto: mantém");
    assert.equal((await painelStatus(bot, n, "entregue")).status, 303);
    const p = await st.getPedido(n);
    assert.ok(p.anonimizadoEm && p.respostas.length, "anonimizado, com os rótulos");
    assert.ok(p.respostas.every(x => x.valor === APAGADO && x.rotulo), "todas as respostas viram o marcador, rótulo fica");
    assert.deepEqual(chavesCom(bot, [U, NOME, de]), [], "nenhuma chave do cliente tem o valor, o nome ou o telefone");

    // painel e admin seguem funcionando com o pedido anonimizado
    const h = await painelGet(bot);
    assert.equal(h.status, 200);
    const html = await h.text();
    assert.ok(html.includes(`: ${APAGADO}`) && html.includes("Dados pessoais apagados a pedido do cliente"), "painel mostra \"apagado\"");
    assert.ok(!html.includes(U));
    const a = await adm.GET(new Request(`${HOST}/admin/clientes/${C[bot].slug}`, { headers: { authorization: "Basic " + Buffer.from("adm:" + ADMIN_SENHA).toString("base64") } }));
    assert.equal(a.status, 200);
  });
}

test("lanchonete: pedido já concluído é anonimizado na hora (respostas genéricas inclusive)", async () => {
  const bot = "lanchonete", st = ctx(bot).st, de = novoCliente(), NOME = "Zuleica Concluida", U = "Marta Sigilosa concluida QZ9Y";
  await ir(bot, de, NOME, [...ROTEIRO[bot](U), BT("ok")]);
  const [p0] = (await st.pedidosDoDia(st.hoje())).filter(p => p.telefone === de);
  assert.equal((await painelStatus(bot, p0.n, "saiu")).status, 303);
  assert.equal((await painelStatus(bot, p0.n, "entregue")).status, 303);
  assert.ok(chavesCom(bot, [U]).length >= 1);
  await ir(bot, de, NOME, [T("apagar meus dados"), BT("apagar:sim")]);
  const p = await st.getPedido(p0.n);
  assert.ok(p.anonimizadoEm);
  assert.deepEqual(p.respostas.map(x => [x.id, x.valor]), [["observacao", APAGADO], ["modo", APAGADO]]);
  assert.deepEqual(chavesCom(bot, [U, NOME, de]), []);
});
