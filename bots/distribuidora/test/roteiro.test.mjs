import { test } from "node:test";
import assert from "node:assert/strict";
import { store, diag, enviados, novoCliente, post, conversa, irAte, pedidosDe, texto, opcoes, linhasLista, T, BT, L, LOC } from "./ajuda.mjs";

const etapa = async (de) => (await store.getSessao(de))?.etapa;

test("cancelar: 'quero cancelar', 'cancela', 'cancelar pedido' cancelam em qualquer etapa (mesmo de texto livre)", async () => {
  for (const [onde, frase] of [["endereco", "quero cancelar"], ["nome", "Cancela"], ["referencia", "cancelar pedido"], ["troco", "pode cancelar"]]) {
    const de = novoCliente();
    await irAte(de, onde);
    const r = await post(de, T(frase));
    assert.match(texto(r.cliente[0]), /Pedido cancelado/, `${onde}: ${frase}`);
    assert.equal(await etapa(de), "fim");
  }
});

test("sim/não por texto em todas as perguntas sim/não", async () => {
  let de = novoCliente();
  await irAte(de, "mais");
  await post(de, T("s")); assert.equal(await etapa(de), "produto");
  de = novoCliente(); await irAte(de, "mais");
  await post(de, T("n")); assert.equal(await etapa(de), "endereco");
  de = novoCliente(); await irAte(de, "mais");
  await post(de, T("só isso")); assert.equal(await etapa(de), "endereco");
  de = novoCliente(); await irAte(de, "confirmar");
  let r = await post(de, T("s"));
  assert.match(texto(r.cliente[0]), /recebido/);
  de = novoCliente(); await irAte(de, "confirmar");
  r = await post(de, T("não"));
  assert.equal(await etapa(de), "corrigir"); assert.match(texto(r.cliente[0]), /O que você quer corrigir/);
  assert.equal((await pedidosDe(de)).length, 0);
});

test("referência 'não'/'nao'/'nenhuma'/'sem referência' = sem referência", async () => {
  for (const f of ["não", "nao", "N", "nenhuma", "sem referência"]) {
    const de = novoCliente();
    await irAte(de, "referencia");
    await post(de, T(f));
    const s = await store.getSessao(de);
    assert.equal(s.etapa, "pagamento", f); assert.equal(s.referencia, "", f);
  }
});

test("troco: 'sem troco' = sem troco; 'sim' pergunta o valor; texto sem número ou valor menor que o total não vira troco", async () => {
  for (const f of ["sem troco", "não preciso", "n"]) {
    const de = novoCliente(); await irAte(de, "troco");
    await post(de, T(f));
    const s = await store.getSessao(de); assert.equal(s.etapa, "nome", f); assert.equal(s.troco, "", f);
  }
  const de = novoCliente(); await irAte(de, "troco"); // total R$ 220,00
  let r = await post(de, T("sim"));
  assert.match(texto(r.cliente[0]), /Para quanto é o troco/); assert.equal(await etapa(de), "troco");
  r = await post(de, T("voltar depois")); assert.equal(await etapa(de), "troco");
  r = await post(de, T("50"));
  assert.match(texto(r.cliente[0]), /O total é \*R\$ 220,00\*/); assert.equal(await etapa(de), "troco");
  await post(de, T("R$ 300"));
  const s = await store.getSessao(de); assert.equal(s.etapa, "nome"); assert.equal(s.troco, 300, "troco gravado como número (BUG-14)");
});

test("'ok'/'sim' no nome usam o nome do perfil (nunca viram nome); sem perfil, pergunta de novo", async () => {
  let de = novoCliente(); await irAte(de, "nome");
  await post(de, T("ok"));
  let s = await store.getSessao(de); assert.equal(s.etapa, "confirmar"); assert.equal(s.nomeCliente, "Maria Teste");
  de = novoCliente();
  for (const [e, m] of [["produto", T("oi")], ["qtd", L("prod:gas13")], ["mais", BT("q:1")], ["endereco", BT("mais:nao")], ["referencia", T("Rua das Flores, 123")], ["pagamento", BT("ref:pular")], ["nome", BT("pag:pix")]])
    await post(de, m, { nome: "" });
  for (const f of ["ok", "sim", "s"]) { const r = await post(de, T(f), { nome: "" }); assert.equal(await etapa(de), "nome", f); assert.match(texto(r.cliente[0]), /Escreva o nome/); }
  const r = await post(de, T("não"), { nome: "" });
  assert.match(texto(r.cliente[0]), /Escreva o nome de quem vai receber/);
  await post(de, T("Ana Paula"), { nome: "" });
  s = await store.getSessao(de); assert.equal(s.nomeCliente, "Ana Paula");
});

test("'voltar' volta uma etapa e nunca é gravado como valor", async () => {
  const casos = [["qtd", "produto"], ["mais", "qtd"], ["endereco", "mais"], ["referencia", "endereco"], ["pagamento", "referencia"], ["troco", "pagamento"], ["nome", "troco"], ["confirmar", "nome"]];
  for (const [de_, para] of casos) {
    const de = novoCliente(); const antes = await irAte(de, de_);
    const r = await post(de, T("voltar"));
    const s = await store.getSessao(de);
    assert.equal(s.etapa, para, `${de_} -> ${para}`);
    assert.ok(r.cliente.length === 1 && texto(r.cliente[0]).length > 0);
    for (const k of ["endereco", "referencia", "troco", "nomeCliente"]) assert.notEqual(s[k], "voltar");
    // BUG-20: voltar do "mais algum" tira o último item (a quantidade dele é perguntada de novo)
    assert.deepEqual(s.itens, de_ === "mais" ? antes.itens.slice(0, -1) : antes.itens);
  }
  // depois de voltar, segue normalmente
  const de = novoCliente(); await irAte(de, "referencia");
  await conversa(de, [T("voltar"), T("Av. Nova, 500, Centro"), T("portão verde")]);
  const s = await store.getSessao(de); assert.equal(s.endereco, "Av. Nova, 500, Centro"); assert.equal(s.referencia, "portão verde");
});

test("Corrigir no resumo pergunta o que corrigir e mantém o resto do pedido", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  let r = await post(de, BT("corrigir"));
  assert.deepEqual(opcoes(r.cliente[0]), ["Produtos", "Endereço", "Pagamento", "Nome"]);
  // endereço
  r = await conversa(de, [L("cor:endereco"), T("Av. Brasil, 99, Aldeota"), T("não")]);
  let s = await store.getSessao(de);
  assert.equal(s.etapa, "confirmar"); assert.equal(s.endereco, "Av. Brasil, 99, Aldeota"); assert.equal(s.referencia, "");
  assert.deepEqual(s.itens, [{ id: "gas13", qtd: 2 }]); assert.equal(s.pagamento, "dinheiro"); assert.equal(s.troco, 300); assert.equal(s.nomeCliente, "Maria Teste");
  assert.match(texto(r.cliente[0]), /Confira o pedido[\s\S]*Av\. Brasil, 99/);
  // pagamento
  await conversa(de, [BT("corrigir"), L("cor:pagamento"), BT("pag:pix")]);
  s = await store.getSessao(de); assert.equal(s.etapa, "confirmar"); assert.equal(s.pagamento, "pix"); assert.equal(s.troco, "");
  // nome (por texto)
  await conversa(de, [T("corrigir"), T("nome"), T("Carlos")]);
  s = await store.getSessao(de); assert.equal(s.etapa, "confirmar"); assert.equal(s.nomeCliente, "Carlos");
  // produtos
  await conversa(de, [BT("corrigir"), L("cor:itens"), L("prod:agua10"), BT("q:1"), BT("mais:nao")]);
  s = await store.getSessao(de); assert.equal(s.etapa, "confirmar"); assert.deepEqual(s.itens, [{ id: "agua10", qtd: 1 }]);
  assert.equal(s.endereco, "Av. Brasil, 99, Aldeota");
  // 'voltar' no menu de correção volta ao resumo
  await conversa(de, [BT("corrigir"), T("voltar")]); assert.equal(await etapa(de), "confirmar");
  r = await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.deepEqual(p.itens, [{ id: "agua10", qtd: 1, nome: "Água 10 L", preco: 9 }]); assert.equal(p.total, 9); assert.equal(p.endereco, "Av. Brasil, 99, Aldeota");
  assert.equal(p.pagamento, "pix"); assert.equal(p.nomeCliente, "Carlos");
});

test("'gás' ambíguo mostra só as opções de gás; letra solta não escolhe produto", async () => {
  let de = novoCliente(); await post(de, T("oi"));
  let r = await post(de, T("gás"));
  assert.deepEqual(linhasLista(r.cliente[0]).filter(x => x.id.startsWith("prod:")).map(x => x.id), ["prod:gas13", "prod:gas45"]);
  assert.equal(await etapa(de), "produto");
  r = await post(de, L("prod:gas45")); assert.match(texto(r.cliente[0]), /Gás P45/);
  de = novoCliente(); await post(de, T("oi"));
  r = await post(de, T("quero água"));
  assert.deepEqual(linhasLista(r.cliente[0]).filter(x => x.id.startsWith("prod:")).map(x => x.id), ["prod:agua20", "prod:agua10"]);
  r = await post(de, T("a"));
  assert.match(texto(r.cliente[0]), /O que você precisa hoje/); assert.equal(await etapa(de), "produto");
  r = await post(de, T("p45"));
  assert.equal(await etapa(de), "qtd"); assert.match(texto(r.cliente[0]), /Gás P45/);
});

test("sessão expirada com pedido em andamento avisa que o pedido anterior expirou (uma vez)", async () => {
  const de = novoCliente();
  await irAte(de, "pagamento");
  await store.delSessao(de); // simula o fim do prazo de 2 h no Redis
  let r = await post(de, BT("pag:pix"));
  assert.match(texto(r.cliente[0]), /Seu pedido anterior expirou/);
  assert.match(texto(r.cliente[1]), /O que você precisa hoje/);
  await store.delSessao(de); // sem itens: não há o que avisar
  r = await post(de, T("oi"));
  assert.doesNotMatch(texto(r.cliente[0]), /expirou/);
  // depois de um pedido concluído também não avisa
  const de2 = novoCliente(); await irAte(de2, "confirmar"); await post(de2, BT("ok"));
  await store.delSessao(de2);
  r = await post(de2, T("oi"));
  assert.doesNotMatch(texto(r.cliente[0]), /expirou/);
});

test("atendente repetido em menos de 10 min não avisa a equipe de novo", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const cmds = []; diag.aoComando = (c, ...a) => cmds.push([c, ...a]);
  let r;
  try { r = await post(de, T("atendente")); } finally { diag.aoComando = null; }
  assert.equal(r.distrib.length, 1);
  assert.ok(cmds.some(c => c[0] === "SET" && c[1].endsWith(`:at:${de}`) && c.includes("NX") && c.at(-1) === "600"));
  r = await post(de, T("atendente"));
  assert.equal(r.distrib.length, 0);
  assert.match(texto(r.cliente[0]), /Já avisei a equipe há pouco/);
  await post(de, T("menu")); r = await post(de, L("atend"));
  assert.equal(r.distrib.length, 0, "voltar ao menu e pedir de novo também não repete");
});

test("Pix sem chave configurada avisa que o Pix é na entrega; com chave, mostra a chave", async () => {
  let de = novoCliente(); await conversa(de, [T("oi"), L("prod:agua10"), BT("q:1"), BT("mais:nao"), LOC, BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
  let r = await post(de, BT("ok"));
  assert.match(texto(r.cliente[0]), /O Pix \(R\$ 9,00\) é feito na entrega/);
  process.env.PIX_CHAVE = "chave-ficticia";
  try {
    de = novoCliente(); await conversa(de, [T("oi"), L("prod:agua10"), BT("q:1"), BT("mais:nao"), LOC, BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
    r = await post(de, BT("ok"));
    assert.match(texto(r.cliente[0]), /Chave Pix: \*chave-ficticia\*/);
  } finally { delete process.env.PIX_CHAVE; }
});
