// Rodada da noite 12/12 (parte 1): conversas longas com vai-e-volta, correção de cada campo, botões antigos fora de ordem,
// lote do mesmo cliente, dois clientes ao mesmo tempo e texto digitado em vez de botão (acento, caixa, erro de digitação).
// Cada teste usa um contato novo. Onde o comportamento atual está errado pelo critério de QA, o teste mantém a
// expectativa correta e leva `{ todo: "BUG-nn: ..." }` (docs/testes/distribuidora.md, "Rodada da noite 12/12").
import { test } from "node:test";
import assert from "node:assert/strict";
import { store, novoCliente, post, conversa, irAte, pedidosDe, texto, opcoes, linhasLista, enviados, DISTRIB, T, BT, L } from "./ajuda.mjs";
import { etapa, sessao, lote, pedidosDoDia } from "./ajuda-extra.mjs";

const tudo = (r) => r.cliente.map(texto).join("\n");

// ---------- vai-e-volta ----------
test("voltar em sequência do resumo até o menu: cada 'voltar' recua uma etapa, nada vira valor e nenhum pedido é criado", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  const vistas = [];
  for (let i = 0; i < 12 && (await etapa(de)) !== "produto"; i++) { await post(de, T("voltar")); vistas.push(await etapa(de)); }
  assert.deepEqual(vistas, ["nome", "troco", "pagamento", "referencia", "endereco", "mais", "qtd", "produto"]);
  const s = await sessao(de);
  assert.equal(s.endereco, "Rua das Flores, 123, Centro", "valores já dados continuam");
  assert.ok(!JSON.stringify(s).includes("voltar"), "a palavra voltar nunca é gravada");
  assert.equal((await pedidosDe(de)).length, 0);
  // "voltar" na 1ª pergunta só repete o menu
  const r = await post(de, T("voltar"));
  assert.equal(r.cliente.length, 1); assert.match(texto(r.cliente[0]), /O que você precisa hoje/);
  assert.equal(await etapa(de), "produto");
});

test("voltar até o começo e refazer o pedido inteiro com outro produto: o pedido final só tem o que foi escolhido por último", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  for (let i = 0; i < 8; i++) await post(de, T("voltar"));
  await conversa(de, [L("prod:agua20"), BT("q:3"), BT("mais:nao"), T("Avenida Brasil 500 Bairro Novo"), BT("ref:pular"), BT("pag:cartao"), BT("nome:ok")]);
  const r = await post(de, BT("ok"));
  assert.match(tudo(r), /Pedido \*#\d+\* recebido/);
  const [p] = await pedidosDe(de);
  assert.deepEqual(p.itens.map(i => [i.id, i.qtd]), [["agua20", 3]]);
  assert.equal(p.total, 42); assert.equal(p.pagamento, "cartao"); assert.equal(p.troco, ""); assert.equal(p.endereco, "Avenida Brasil 500 Bairro Novo");
});

test("voltar no meio de duas escolhas de produto não perde o primeiro item", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), L("prod:gas13"), BT("q:2"), BT("mais:sim"), L("prod:agua20")]);
  assert.equal(await etapa(de), "qtd");
  await post(de, T("voltar")); // volta ao menu de produtos
  assert.equal(await etapa(de), "produto");
  assert.deepEqual((await sessao(de)).itens.map(i => [i.id, i.qtd]), [["gas13", 2]]);
  await conversa(de, [L("prod:agua10"), BT("q:1"), BT("mais:nao")]);
  assert.deepEqual((await sessao(de)).itens.map(i => i.id).sort(), ["agua10", "gas13"]);
});

// ---------- corrigir cada campo ----------
async function corrigir(de, opcao) { await post(de, BT("corrigir")); return post(de, L("cor:" + opcao)); }

test("Corrigir > Endereço: o novo endereço aparece no resumo, o resto do pedido continua e o pedido sai com o endereço novo", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  let r = await corrigir(de, "endereco");
  assert.match(texto(r.cliente[0]), /endereço de entrega/i);
  r = await post(de, T("Travessa Sete 77 Bairro Alto"));
  assert.match(texto(r.cliente[0]), /ponto de referência/i, "a referência é pedida de novo");
  r = await post(de, T("portão verde"));
  const resumo = texto(r.cliente.at(-1));
  assert.match(resumo, /Travessa Sete 77 Bairro Alto/); assert.match(resumo, /Referência: portão verde/); assert.match(resumo, /2x Gás P13/); assert.match(resumo, /troco para R\$ 300,00/);
  await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.equal(p.endereco, "Travessa Sete 77 Bairro Alto"); assert.equal(p.referencia, "portão verde"); assert.equal(p.troco, 300);
});

test("Corrigir > Pagamento de dinheiro para Pix: o troco antigo some do resumo e do pedido", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await corrigir(de, "pagamento");
  const r = await post(de, BT("pag:pix"));
  const resumo = texto(r.cliente.at(-1));
  assert.match(resumo, /💳 Pix/); assert.doesNotMatch(resumo, /troco/);
  await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.equal(p.pagamento, "pix"); assert.equal(p.troco, "");
});

test("Corrigir > Pagamento de Pix para dinheiro: pergunta o troco antes de voltar ao resumo", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), L("prod:agua20"), BT("q:2"), BT("mais:nao"), T("Rua Nova 10 Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
  await corrigir(de, "pagamento");
  let r = await post(de, BT("pag:dinheiro"));
  assert.equal(await etapa(de), "troco"); assert.match(texto(r.cliente[0]), /troco/i);
  r = await post(de, T("R$ 50"));
  assert.equal(await etapa(de), "confirmar"); assert.match(texto(r.cliente.at(-1)), /troco para R\$ 50,00/);
});

test("Corrigir > Nome: o nome digitado vale no resumo e no pedido; 'oi' não vira nome", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await corrigir(de, "nome");
  let r = await post(de, T("oi"));
  assert.equal(await etapa(de), "nome", "cumprimento não é nome");
  r = await post(de, T("  João da Silva  "));
  assert.match(texto(r.cliente.at(-1)), /👤 João da Silva/);
  await post(de, BT("ok"));
  assert.equal((await pedidosDe(de))[0].nomeCliente, "João da Silva");
});

test("Corrigir > Produtos para um item mais caro que o troco: o bot recusa o troco antigo e pergunta de novo", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); // 2x Gás P13 = 220, troco 300
  await corrigir(de, "itens");
  await conversa(de, [L("prod:gas45"), BT("q:1"), BT("mais:nao")]); // total 420: o troco de 300 não serve
  assert.equal(await etapa(de), "troco");
  const r = await post(de, T("500"));
  assert.equal(await etapa(de), "confirmar"); assert.match(texto(r.cliente.at(-1)), /troco para R\$ 500,00/);
  await post(de, BT("ok"));
  assert.equal((await pedidosDe(de))[0].total, 420);
});

test("quatro correções seguidas (endereço, pagamento, nome, produtos) e um só pedido com tudo novo", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await corrigir(de, "endereco"); await conversa(de, [T("Rua Um 1 Centro"), BT("ref:pular")]);
  await corrigir(de, "pagamento"); await post(de, BT("pag:cartao"));
  await corrigir(de, "nome"); await post(de, T("Carlos"));
  await corrigir(de, "itens"); await conversa(de, [L("prod:agua10"), BT("q:4"), BT("mais:nao")]);
  assert.equal(await etapa(de), "confirmar");
  const r = await post(de, BT("ok"));
  assert.match(tudo(r), /recebido/);
  const ps = await pedidosDe(de);
  assert.equal(ps.length, 1);
  const p = ps[0];
  assert.deepEqual([p.endereco, p.pagamento, p.nomeCliente, p.total, p.itens.length], ["Rua Um 1 Centro", "cartao", "Carlos", 36, 1]);
});

test("Corrigir > escolher a parte por texto: 'endereço', 'NOME', 'Pagamento', 'produtos'", async () => {
  for (const [dig, esperado] of [["endereço", "endereco"], ["NOME", "nome"], ["Pagamento", "pagamento"], ["produtos", "produto"]]) {
    const de = novoCliente();
    await irAte(de, "confirmar");
    await post(de, T("corrigir"));
    assert.equal(await etapa(de), "corrigir");
    await post(de, T(dig));
    assert.equal(await etapa(de), esperado, dig);
  }
});

test("Corrigir e 'voltar' na primeira pergunta devolvem à lista do Corrigir com os valores antigos; 'voltar' na lista volta ao resumo", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await corrigir(de, "itens");
  await post(de, T("voltar"));
  assert.equal(await etapa(de), "corrigir");
  assert.deepEqual((await sessao(de)).itens.map(i => [i.id, i.qtd]), [["gas13", 2]], "itens antigos de volta");
  const r = await post(de, T("voltar"));
  assert.equal(await etapa(de), "confirmar"); assert.match(texto(r.cliente.at(-1)), /Confira o pedido/);
});

test("depois de corrigir, o resumo antigo (botão Confirmar da mensagem velha) não duplica o pedido", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await corrigir(de, "nome"); await post(de, T("Paula"));
  await post(de, BT("ok"));
  await post(de, BT("ok")); // toque no mesmo botão de novo
  assert.equal((await pedidosDe(de)).length, 1);
});

// ---------- botões antigos fora de ordem ----------
test("botão antigo de outra etapa não muda nada: quantidade, produto, 'mais', pagamento e troco tocados na etapa errada", async () => {
  const de = novoCliente();
  await irAte(de, "pagamento");
  const antes = JSON.stringify(await sessao(de));
  for (const antigo of [BT("q:3"), BT("mais:sim"), L("prod:agua10"), BT("troco:nao"), BT("ref:pular"), BT("nome:ok"), BT("ok"), BT("corrigir"), BT("apagar:sim")]) {
    const r = await post(de, antigo);
    assert.equal(await etapa(de), "pagamento", JSON.stringify(antigo));
    assert.ok(r.cliente.length >= 1, "responde repetindo a pergunta");
  }
  const dep = await sessao(de);
  const { atualizado, ...a } = JSON.parse(antes), { atualizado: _, ...d } = dep;
  assert.deepEqual(d, a, "sessão idêntica");
  assert.equal((await pedidosDe(de)).length, 0);
});

test("botão 'Confirmar' antigo tocado em etapa anterior ao resumo nunca cria pedido (todas as etapas)", async () => {
  for (const alvo of ["produto", "qtd", "mais", "endereco", "referencia", "pagamento", "troco", "nome"]) {
    const de = novoCliente();
    await irAte(de, alvo);
    await post(de, BT("ok"));
    assert.equal((await pedidosDe(de)).length, 0, alvo);
    assert.equal(await etapa(de), alvo === "produto" ? "produto" : alvo, alvo);
  }
});

test("botão de pagamento antigo tocado depois do resumo não troca a forma de pagamento nem o total", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await post(de, BT("pag:pix"));
  assert.equal(await etapa(de), "confirmar");
  assert.equal((await sessao(de)).pagamento, "dinheiro");
});

test("item de lista antigo (produto) tocado depois do pedido pronto não reabre o pedido", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const r = await post(de, L("prod:gas13")); // sessão em "fim"
  assert.equal((await pedidosDe(de)).length, 1);
  assert.match(tudo(r), /Olá|O que você precisa/, "recomeça pelo menu");
});

// ---------- lote ----------
test("lote: oi, produto, quantidade e 'não, continuar' numa única entrega da Meta chegam na ordem e param no endereço", async () => {
  const de = novoCliente();
  const r = await lote(de, [T("oi"), L("prod:gas13"), BT("q:2"), BT("mais:nao")]);
  assert.equal(r.status, 200);
  assert.equal(await etapa(de), "endereco");
  const ordem = r.cliente.map(texto);
  assert.match(ordem[0], /Olá!/); assert.ok(ordem.findIndex(x => /Quantos/.test(x)) > 0); assert.match(ordem.at(-1), /endereço/i);
});

test("lote com o mesmo id duas vezes processa uma só (reenvio da Meta dentro do lote)", async () => {
  const de = novoCliente();
  const r = await lote(de, [T("oi"), L("prod:gas13"), L("prod:gas13")], { ids: ["wamid.lA", "wamid.lB", "wamid.lB"] });
  assert.equal(r.status, 200);
  assert.equal(r.cliente.filter(m => /Quantos/.test(texto(m))).length, 1);
});

test("lote com dois toques em 'Confirmar' cria um só pedido e uma só confirmação", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  const r = await lote(de, [BT("ok"), BT("ok")]);
  assert.equal(r.status, 200);
  assert.equal((await pedidosDe(de)).length, 1);
  assert.equal(r.cliente.filter(m => /recebido/.test(texto(m))).length, 1);
  assert.equal(r.distrib.length, 1, "a equipe é avisada uma vez");
});

test("lote inteiro de um pedido (9 mensagens numa entrega só) termina em pedido gravado", async () => {
  const de = novoCliente();
  const r = await lote(de, [T("oi"), L("prod:agua20"), BT("q:2"), BT("mais:nao"), T("Rua Lote 9 Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok"), BT("ok")]);
  assert.equal(r.status, 200);
  const [p] = await pedidosDe(de);
  assert.equal(p.total, 28); assert.equal(r.distrib.length, 1);
});

// ---------- dois clientes ao mesmo tempo ----------
test("dois clientes intercalados com a mesma distribuidora: sessões, endereços e totais não se misturam", async () => {
  const a = novoCliente(), b = novoCliente();
  const sa = [T("oi"), L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua da Ana 111 Centro"), T("sem"), BT("pag:pix"), BT("nome:ok"), BT("ok")];
  const sb = [T("oi"), L("prod:agua20"), BT("q:3"), BT("mais:nao"), T("Rua do Beto 222 Bairro B"), T("casa roxa"), BT("pag:cartao"), T("Beto"), BT("ok")];
  for (let i = 0; i < sa.length; i++) { await post(a, sa[i], { nome: "Ana" }); await post(b, sb[i], { nome: "Beto Perfil" }); }
  const [pa] = await pedidosDe(a), [pb] = await pedidosDe(b);
  assert.deepEqual([pa.endereco, pa.total, pa.nomeCliente, pa.pagamento], ["Rua da Ana 111 Centro", 110, "Ana", "pix"]);
  assert.deepEqual([pb.endereco, pb.total, pb.nomeCliente, pb.pagamento, pb.referencia], ["Rua do Beto 222 Bairro B", 42, "Beto", "cartao", "casa roxa"]);
  assert.notEqual(pa.n, pb.n);
  const confA = enviados.filter(x => x.body.to === a).map(x => texto(x.body)).join("\n");
  assert.ok(!confA.includes("Beto") && !confA.includes("222"), "nada do Beto chegou na Ana");
});

test("dez clientes em paralelo: números de pedido distintos, cada pedido com os dados do próprio cliente e nenhuma resposta cruzada", async () => {
  const ids = Array.from({ length: 10 }, () => novoCliente());
  const fluxo = (de, i) => async () => {
    for (const m of [T("oi"), L("prod:gas13"), BT("q:" + (1 + (i % 3))), BT("mais:nao"), T(`Rua Paralela ${100 + i} Bairro ${i}`), BT("ref:pular"), BT("pag:pix"), T(`Cliente${i}`), BT("ok")]) await post(de, m, { nome: `Perfil${i}` });
  };
  await Promise.all(ids.map((de, i) => fluxo(de, i)()));
  const todos = await Promise.all(ids.map(pedidosDe));
  assert.ok(todos.every(l => l.length === 1), "um pedido por cliente");
  assert.equal(new Set(todos.map(l => l[0].n)).size, 10);
  todos.forEach(([p], i) => {
    assert.equal(p.endereco, `Rua Paralela ${100 + i} Bairro ${i}`); assert.equal(p.nomeCliente, `Cliente${i}`); assert.equal(p.total, 110 * (1 + (i % 3)));
  });
  for (const [i, de] of ids.entries()) {
    const recebido = enviados.filter(x => x.body.to === de).map(x => texto(x.body)).join("\n");
    for (let j = 0; j < 10; j++) if (j !== i) assert.ok(!recebido.includes(`Rua Paralela ${100 + j} `) && !recebido.includes(`Cliente${j}`), `cliente ${i} não vê dados do ${j}`);
  }
});

test("equipe recebe um aviso por pedido, cada um com o telefone do cliente certo", async () => {
  const a = novoCliente(), b = novoCliente();
  await irAte(a, "confirmar"); await irAte(b, "confirmar");
  const antes = enviados.length;
  await Promise.all([post(a, BT("ok")), post(b, BT("ok"))]);
  const avisos = enviados.slice(antes).filter(x => x.body.to === DISTRIB).map(x => texto(x.body));
  assert.equal(avisos.length, 2);
  assert.equal(avisos.filter(t => t.includes("wa.me/" + a)).length, 1);
  assert.equal(avisos.filter(t => t.includes("wa.me/" + b)).length, 1);
});

// ---------- texto em vez de botão ----------
test("pedido inteiro só digitando (sem tocar em nenhum botão)", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), T("botijão"), T("2"), T("só isso"), T("Rua dos Digitados 55 Centro"), T("não"), T("dinheiro"), T("troco para 300"), T("Maria"), T("confirmar")]);
  const [p] = await pedidosDe(de);
  assert.ok(p, "pedido criado");
  assert.deepEqual(p.itens.map(i => [i.id, i.qtd]), [["gas13", 2]]);
  assert.deepEqual([p.endereco, p.referencia, p.pagamento, p.troco, p.nomeCliente], ["Rua dos Digitados 55 Centro", "", "dinheiro", 300, "Maria"]);
});

test("formas de pagamento digitadas: 'pix ', 'PIX', 'DINHEIRO', 'Cartão', 'cartao'", async () => {
  for (const [dig, id] of [["pix ", "pix"], ["PIX", "pix"], ["DINHEIRO", "dinheiro"], ["Cartão", "cartao"], ["cartao", "cartao"], ["  Dinheiro  ", "dinheiro"]]) {
    const de = novoCliente();
    await irAte(de, "pagamento");
    await post(de, T(dig));
    assert.equal((await sessao(de)).pagamento, id, JSON.stringify(dig));
  }
});

test("formas de pagamento em frase: 'no pix', 'vou pagar no cartão', 'em dinheiro'", { todo: "BUG-30: frases como 'no pix' ou 'vou pagar em dinheiro' não escolhem a forma de pagamento (só o nome puro); o cliente leva a mesma pergunta" }, async () => {
  for (const [dig, id] of [["no pix", "pix"], ["vou pagar no cartão", "cartao"], ["em dinheiro", "dinheiro"]]) {
    const de = novoCliente();
    await irAte(de, "pagamento");
    await post(de, T(dig));
    assert.equal((await sessao(de)).pagamento, id, dig);
  }
});

test("produto digitado com caixa, acento e sem acento: 'ÁGUA', 'agua', 'GÁS', 'gas'", async () => {
  for (const dig of ["ÁGUA", "agua", "Água", "GÁS", "gas", "Gás"]) {
    const de = novoCliente();
    await post(de, T("oi"));
    const r = await post(de, T(dig));
    const ops = linhasLista(r.cliente[0]).filter(x => x.id.startsWith("prod:")).map(x => x.id);
    assert.ok(ops.length >= 2 && ops.every(id => /^prod:(agua|gas)/.test(id)), `${dig}: ${ops}`);
    assert.equal(await etapa(de), "produto");
  }
});

test("'gaz' (erro de digitação de gás) mostra as opções de gás em vez de dizer que não achou", { todo: "BUG-31: erro de digitação comum ('gaz', 'agoa', 'botijao grande') não acha produto; só acento e caixa são tolerados" }, async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const r = await post(de, T("gaz"));
  const ops = linhasLista(r.cliente[0]).filter(x => x.id.startsWith("prod:")).map(x => x.id);
  assert.doesNotMatch(tudo(r), /Não encontrei/);
  assert.ok(ops.length && ops.every(id => id.startsWith("prod:gas")), "oferece só o gás: " + ops);
});

test("'quero 2 botijões' (plural) acha o botijão de gás", { todo: "BUG-32: plural de apelido ('botijões', 'galões', 'garrafões') não é reconhecido; o cliente cai em 'não encontrei' no pedido mais comum" }, async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  const r = await post(de, T("quero 2 botijões"));
  assert.equal(await etapa(de), "qtd");
  assert.match(tudo(r), /Gás P13/);
});

test("cumprimentos em qualquer caixa e com emoji não viram produto, endereço nem nome", async () => {
  const de = novoCliente();
  await post(de, T("OI 👋"));
  assert.equal(await etapa(de), "produto");
  await post(de, T("Bom dia!!!")); assert.equal(await etapa(de), "produto");
  await conversa(de, [L("prod:gas13"), BT("q:1"), BT("mais:nao")]);
  await post(de, T("boa tarde")); assert.equal(await etapa(de), "endereco");
  assert.equal((await sessao(de)).endereco, undefined);
  await conversa(de, [T("Rua Emoji 12 Centro 🏠"), BT("ref:pular"), BT("pag:pix")]);
  await post(de, T("obrigado")); assert.equal(await etapa(de), "nome");
  assert.equal((await sessao(de)).nomeCliente, undefined);
});

test("'Sim!' e 'ok.' com pontuação no resumo confirmam o pedido", { todo: "BUG-33: 'sim!', 'ok.', 'Sim, pode confirmar' no resumo não confirmam (só 'sim'/'ok' exatos); o cliente recebe o resumo de novo e acha que travou" }, async () => {
  for (const dig of ["Sim!", "ok.", "Sim, pode confirmar"]) {
    const de = novoCliente();
    await irAte(de, "confirmar");
    await post(de, T(dig));
    assert.equal((await pedidosDe(de)).length, 1, dig);
  }
});

test("'SIM', 'Confirmar', ' ok ' e '👍' no resumo: os três primeiros confirmam; o emoji sozinho não", async () => {
  for (const dig of ["SIM", "Confirmar", " ok "]) {
    const de = novoCliente();
    await irAte(de, "confirmar");
    await post(de, T(dig));
    assert.equal((await pedidosDe(de)).length, 1, dig);
  }
  const de = novoCliente();
  await irAte(de, "confirmar");
  const r = await post(de, T("👍"));
  assert.equal((await pedidosDe(de)).length, 0, "emoji sozinho não confirma pedido");
  assert.match(tudo(r), /Não entendi/);
});

test("nome digitado: 'Zé' (2 letras) vale; 'A', '1234' e '😀' não; nome com espaços nas pontas é aparado", async () => {
  const de = novoCliente();
  await irAte(de, "nome");
  for (const ruim of ["A", "1234", "😀", "oi", "ajuda"]) { await post(de, T(ruim)); assert.equal(await etapa(de), "nome", ruim); }
  await post(de, T("  Zé  "));
  assert.equal((await sessao(de)).nomeCliente, "Zé");
});

test("referência com emoji e acento é guardada como veio; 'Nenhuma', 'SEM' e '-' pulam", async () => {
  let de = novoCliente();
  await irAte(de, "referencia");
  await post(de, T("Ao lado da padaria 🥖 São José"));
  assert.equal((await sessao(de)).referencia, "Ao lado da padaria 🥖 São José");
  for (const pula of ["Nenhuma", "SEM", "Não"]) {
    de = novoCliente(); await irAte(de, "referencia"); await post(de, T(pula));
    assert.equal((await sessao(de)).referencia, "", pula); assert.equal(await etapa(de), "pagamento");
  }
});

test("pedido de produto fora da lista ('pizza', 'cerveja') não anota nada e repete as opções", async () => {
  const de = novoCliente();
  await post(de, T("oi"));
  for (const p of ["pizza", "cerveja gelada", "carvão"]) {
    const r = await post(de, T(p));
    assert.match(tudo(r), /Não encontrei/); assert.equal(await etapa(de), "produto");
    assert.ok(opcoes(r.cliente[0]).includes("Gás P13 (13 kg)"));
  }
  assert.equal((await sessao(de)).itens.length, 0);
});

test("quantidade digitada: '0', '21', 'abc' e número gigante são recusadas; '20', '03' e ' 4 ' valem", async () => {
  for (const ruim of ["0", "21", "abc", "999999999999999999999", "x"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13")]);
    const r = await post(de, T(ruim));
    assert.equal(await etapa(de), "qtd", ruim); assert.match(tudo(r), /de 1 a 20/, ruim);
  }
  for (const [bom, n] of [["20", 20], ["03", 3], [" 4 ", 4]]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13"), T(bom)]);
    assert.equal((await sessao(de)).itens[0].qtd, n, bom);
  }
});

test("quantidade fracionada ('2,5', '1.5') não é aceita como se fosse inteira", { todo: "BUG-34: '2,5' e '1.5' viram 2 e 1 sem avisar (parseInt); o cliente pode querer 'dois e meio' e recebe menos do que pediu" }, async () => {
  for (const frac of ["2,5", "1.5"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13")]);
    await post(de, T(frac));
    assert.equal(await etapa(de), "qtd", frac);
  }
});

test("quantidade negativa ('-1', '-5') é recusada", { todo: "BUG-35: o sinal de menos é tirado como pontuação: '-1' vira 1 e '-5' vira 5 unidades" }, async () => {
  for (const neg of ["-1", "-5"]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13")]);
    await post(de, T(neg));
    assert.equal(await etapa(de), "qtd", neg);
  }
});

test("quantidade por extenso ('dois', 'três', 'uma')", { todo: "OBS-07 (já conhecida): quantidade por extenso não é reconhecida; repete a pergunta" }, async () => {
  for (const [ext, n] of [["dois", 2], ["três", 3], ["uma", 1], ["cinco", 5]]) {
    const de = novoCliente(); await conversa(de, [T("oi"), L("prod:gas13"), T(ext)]);
    assert.equal((await sessao(de)).itens?.[0]?.qtd, n, ext);
  }
});

test("'Corrigir' digitado em letras maiúsculas e com espaço no resumo abre a lista", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await post(de, T(" CORRIGIR "));
  assert.equal(await etapa(de), "corrigir");
});

test("contato sem nome de perfil: o nome é perguntado por texto livre; com perfil gigante (200 letras) o nome gravado respeita 60", async () => {
  let de = novoCliente();
  await conversa(de, [T("oi"), L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua Sem Perfil 1 Centro"), BT("ref:pular"), BT("pag:pix")]);
  let r = await post(de, T("oi"), { nome: "" }); // mensagem qualquer, sem nome no perfil
  assert.equal(await etapa(de), "nome");
  r = await post(de, T("Dona Cleide"), { nome: "" });
  assert.equal((await sessao(de)).nomeCliente, "Dona Cleide");
  de = novoCliente();
  const comprido = "N".repeat(200);
  await conversa(de, [T("oi"), L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua Perfil Longo 1 Centro"), BT("ref:pular"), BT("pag:pix")]);
  r = await post(de, BT("nome:ok"), { nome: comprido });
  assert.equal(await etapa(de), "confirmar");
  assert.ok((await sessao(de)).nomeCliente.length <= 60);
  assert.ok(texto(r.cliente.at(-1)).length <= 1024);
});
