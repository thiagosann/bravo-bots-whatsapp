import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wh, pn, clientes, cfg, store, diag, enviados, DISTRIB, novoCliente, post, postRaw, assinar, corpoMeta, conversa, texto, opcoes, irAte,
  T, BT, L, SLUG,
} from "./ajuda.mjs";

// Segundo cliente fictício, mesmo deploy: número 456, equipe e senha próprias.
const B = { ...structuredClone(cfg), slug: "loja-b", nome: "Loja B (teste)",
  env: { phoneId: "WA_PHONE_ID__LOJA_B", token: ["WA_TOKEN__LOJA_B", "WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LOJA_B", pix: "PIX_CHAVE__LOJA_B", senhaPainel: "PAINEL_SENHA__LOJA_B" },
  produtos: [{ id: "pizza", nome: "Pizza grande", preco: 50 }] };
clientes.CLIENTES.push(B);
Object.assign(process.env, { WA_PHONE_ID__LOJA_B: "456", EQUIPE_WA__LOJA_B: "5588977770000", PAINEL_SENHA__LOJA_B: "senhaB", WA_TOKEN__LOJA_B: "token-b" });
const EQUIPE_B = "5588977770000";
const ctxB = clientes.contexto(B);
const HOST = "https://bot.teste";
const basic = (senha) => ({ authorization: "Basic " + Buffer.from("x:" + senha).toString("base64") });
const painel = (caminho, headers = {}) => pn.GET(new Request(HOST + caminho, { headers }));

test("config dos clientes do repositório é válida; config errada é recusada", () => {
  for (const c of clientes.CLIENTES) assert.deepEqual(clientes.validarCliente(c), [], c.slug);
  const ruim = { ...structuredClone(cfg), slug: "X Y", env: { phoneId: "minúsculo" }, produtos: [], pagamentos: [] };
  const erros = clientes.validarCliente(ruim);
  for (const trecho of ["slug", "env.phoneId", "equipe", "senhaPainel", "sem produtos", "pagamentos"]) assert.ok(erros.some(e => e.includes(trecho)), trecho);
});

test("isolamento: o mesmo contato em dois clientes tem sessões, pedidos, numeração e painéis separados", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");                                   // pedido em andamento no cliente A
  let r = await post(de, T("oi"), { phoneId: "456" });            // mesmo telefone fala com o cliente B
  assert.match(texto(r.cliente[0]), /Loja B \(teste\)/);
  assert.ok(opcoes(r.cliente[0]).includes("Pizza grande"));
  assert.ok(!opcoes(r.cliente[0]).includes("Gás P13 (13 kg)"));
  assert.match(enviados.at(-1).url, /\/456\/messages$/, "envia pelo número do cliente B");
  assert.equal((await store.getSessao(de)).etapa, "confirmar", "sessão do A intacta");
  assert.equal((await ctxB.st.getSessao(de)).etapa, "produto");

  // pedido no B
  for (const m of [L("prod:pizza"), BT("q:1"), BT("mais:nao"), T("Rua B, 456, Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]) await post(de, m, { phoneId: "456" });
  const antes = enviados.length;
  r = await post(de, BT("ok"), { phoneId: "456" });
  assert.match(texto(r.cliente[0]), /Pedido \*#1\* recebido/, "numeração própria do cliente B");
  const novos = enviados.slice(antes);
  assert.ok(novos.some(x => x.body.to === EQUIPE_B && /NOVO PEDIDO #1/.test(texto(x.body))), "aviso vai para a equipe do B");
  assert.ok(!novos.some(x => x.body.to === DISTRIB), "equipe do A não recebe pedido do B");

  const pedA = (await store.pedidosDoDia(store.hoje())).filter(p => p.telefone === de);
  const pedB = (await ctxB.st.pedidosDoDia(ctxB.st.hoje())).filter(p => p.telefone === de);
  assert.equal(pedA.length, 0); assert.equal(pedB.length, 1);
  assert.equal(await store.getPedido(pedB[0].n).then(p => p?.endereco === "Rua B, 456, Centro"), false, "o A não lê o pedido do B pelo número");

  // painéis: senha de um não abre o outro; um não mostra pedido do outro
  assert.equal((await painel("/painel/loja-b", basic("s3nha"))).status, 401);
  assert.equal((await painel("/painel/distribuidora-teste", basic("senhaB"))).status, 401);
  const hB = await (await painel("/painel/loja-b", basic("senhaB"))).text();
  assert.ok(hB.includes("Rua B, 456, Centro"));
  const hA = await (await painel("/painel/distribuidora-teste", basic("s3nha"))).text();
  assert.ok(!hA.includes("Rua B, 456, Centro"));

  // todas as chaves gravadas têm prefixo de cliente
  const chaves = diag.chaves();
  assert.ok(chaves.length > 0 && chaves.every(k => k.startsWith("t:distribuidora-teste:") || k.startsWith("t:loja-b:")), chaves.find(k => !k.startsWith("t:")));
});

test("phone_number_id desconhecido ou ausente: ignora sem responder e loga sem dado pessoal", async () => {
  const de = novoCliente(), antes = enviados.length;
  const logs = []; const orig = [console.log, console.warn, console.error];
  console.log = console.warn = console.error = (...a) => logs.push(a.join(" "));
  try {
    assert.equal((await post(de, T("oi"), { phoneId: "999" })).status, 200);
    const corpo = corpoMeta(de, T("oi")); delete corpo.entry[0].changes[0].value.metadata;
    const raw = JSON.stringify(corpo);
    assert.equal((await postRaw(raw, { "x-hub-signature-256": assinar(raw) })).status, 200);
    assert.equal(await wh.processar({ metadata: { phone_number_id: "999" }, messages: [{ from: de, id: "x", type: "text", text: { body: "oi" } }] }), "cliente desconhecido");
  } finally { [console.log, console.warn, console.error] = orig; }
  assert.equal(enviados.length, antes);
  assert.equal(await store.getSessao(de), null);
  assert.ok(logs.some(l => l.includes("cliente_desconhecido")));
  assert.ok(!logs.some(l => l.includes(de) || l.includes("Maria")), "log sem telefone/nome");
});

test("variável nova do cliente tem prioridade; sem ela vale a antiga (compatibilidade)", async () => {
  assert.equal(clientes.clientePorPhoneId("123")?.slug, SLUG, "só WHATSAPP_PHONE_ID definido");
  process.env.WA_PHONE_ID__DISTRIBUIDORA_TESTE = "777";
  try {
    assert.equal(clientes.clientePorPhoneId("123"), null);
    assert.equal(clientes.clientePorPhoneId("777")?.slug, SLUG);
  } finally { delete process.env.WA_PHONE_ID__DISTRIBUIDORA_TESTE; }
  // token: do cliente se existir, senão WHATSAPP_TOKEN
  assert.equal(ctxB.token(), "token-b");
  assert.equal(clientes.contexto(cfg).token(), "token-ficticio");
});

test("mesmo phone_number_id em dois clientes = nenhum atende (evita vazamento)", () => {
  process.env.WA_PHONE_ID__LOJA_B = "123";
  try { assert.equal(clientes.clientePorPhoneId("123"), null); } finally { process.env.WA_PHONE_ID__LOJA_B = "456"; }
});

test("lote com várias mensagens: todas processadas, na ordem (OBS-19)", async () => {
  const de = novoCliente();
  const corpo = corpoMeta(de, T("oi"));
  const v = corpo.entry[0].changes[0].value;
  v.messages.push({ from: de, id: "wamid.lote2", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "prod:gas13" } } },
                  { from: de, id: "wamid.lote3", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "q:2" } } });
  const antes = enviados.length;
  const raw = JSON.stringify(corpo);
  assert.equal((await postRaw(raw, { "x-hub-signature-256": assinar(raw) })).status, 200);
  const s = await store.getSessao(de);
  assert.equal(s.etapa, "mais"); assert.deepEqual(s.itens, [{ id: "gas13", qtd: 2 }]);
  const resp = enviados.slice(antes).map(x => texto(x.body));
  assert.equal(resp.length, 4, "3 respostas + o aviso de privacidade (mensagem própria) do contato novo");
  assert.match(resp[0], /Olá!/); assert.match(resp[1], /^🔒/); assert.match(resp[2], /Quantos\?/); assert.match(resp[3], /Anotado/);
});

test("N-10: /painel sem cliente = 404 sem revelar nenhum cliente; cliente desconhecido = 401 (igual ao existente)", async () => {
  let r = await painel("/painel");
  assert.equal(r.status, 404); assert.equal(r.headers.get("location"), null);
  assert.doesNotMatch(await r.text(), /distribuidora-teste/);
  r = await painel("/painel?dia=2026-11-30");
  assert.equal(r.status, 404); assert.equal(r.headers.get("location"), null);
  assert.equal((await painel("/painel/nao-existe", basic("s3nha"))).status, 401);
  assert.equal((await painel("/api/painel?c=loja-b")).status, 401, "slug pelo parâmetro do rewrite");
  assert.equal((await painel("/painel/loja-b")).status, 401);
});
