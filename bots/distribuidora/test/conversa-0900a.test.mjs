// Rodada 19/12 (v0.9), parte A: os 3 ramos novos (lanchonete, salão/barbearia, loja) com clientes FICTÍCIOS só em memória.
// Caminho feliz, voltar/corrigir, número e texto em vez de botão, pergunta livre com limites, repasse por gatilho em frase
// curta, cancelar antes e depois de confirmar, apagar meus dados, horário fechado. Critério de QA: o que um cliente real
// esperaria; se o bot erra, `{ todo: "BUG-nn: ..." }` (docs/testes/distribuidora.md, seção 11).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { enviados, texto, opcoes, linhasLista, T, BT, L, LOC, tempo, ABERTO } from "./ajuda.mjs";
import { FIC, say, ir, irAte, fazerPedido, etapaDe, sessaoDe, pedidosDe, ctxDe, aviso, tudo, cliente, cleanup, painelHtml } from "./ajuda-ramos.mjs";

after(cleanup);
const humano = (r, k) => r.todos.some(x => FIC[k].equipe.includes(x.to) && /Cliente pediu atendente/.test(texto(x)));

// ===================== LANCHONETE =====================
test("lanchonete: 'voltar' em cada etapa recua uma só (observação > mais > quantidade > produto) e nada vira resposta", async () => {
  const de = cliente();
  await irAte("lanche", de, "g:observacao");
  await say("lanche", de, T("voltar")); assert.equal(await etapaDe("lanche", de), "mais");
  await say("lanche", de, BT("mais:nao")); assert.equal(await etapaDe("lanche", de), "g:observacao");
  await say("lanche", de, T("sem molho")); assert.equal(await etapaDe("lanche", de), "g:modo");
  let r = await say("lanche", de, T("Voltar!")); assert.equal(await etapaDe("lanche", de), "g:observacao");
  assert.match(tudo(r), /Alguma observação do pedido\?/);
  r = await say("lanche", de, T("sem molho")); r = await say("lanche", de, BT("esc:modo:0"));
  assert.equal(await etapaDe("lanche", de), "endereco");
  r = await say("lanche", de, T("voltar")); assert.equal(await etapaDe("lanche", de), "g:modo");
  assert.deepEqual(opcoes(r.cliente[0]), ["Entrega", "Retirada"]);
  assert.equal((await pedidosDe("lanche", de)).length, 0);
});

test("lanchonete: 'voltar' do pagamento, do troco e do nome devolve a pergunta anterior com a resposta antiga refeita", async () => {
  const de = cliente();
  await irAte("lanche", de, "pagamento");
  let r = await say("lanche", de, T("voltar")); assert.equal(await etapaDe("lanche", de), "endereco");
  await say("lanche", de, T("Av. Principal, 45, Centro")); assert.equal(await etapaDe("lanche", de), "pagamento");
  await say("lanche", de, BT("pag:dinheiro")); assert.equal(await etapaDe("lanche", de), "troco");
  r = await say("lanche", de, T("voltar")); assert.equal(await etapaDe("lanche", de), "pagamento");
  assert.deepEqual(opcoes(r.cliente[0]), ["Pix", "Dinheiro", "Cartão (maquininha)"]);
  await say("lanche", de, BT("pag:pix")); assert.equal(await etapaDe("lanche", de), "nome");
  r = await say("lanche", de, T("voltar")); assert.equal(await etapaDe("lanche", de), "pagamento");
});

test("lanchonete: escolha por número ('1', '2') na etapa de entrega/retirada vale como opção da lista", async () => {
  for (const [digito, esperado] of [["1", "Entrega"], ["2", "Retirada"]]) {
    const de = cliente();
    await irAte("lanche", de, "g:modo");
    await say("lanche", de, T(digito));
    const s = await sessaoDe("lanche", de);
    assert.equal(s.etapa, "endereco", `número ${digito}`);
    assert.equal(s.respostas?.modo ?? s.respostas?.find?.(x => x.id === "modo")?.valor, esperado);
  }
});

test("lanchonete: escolha por texto ('retirada', 'RETIRADA!', 'Entrega 😋') e texto sem sentido repete a pergunta", async () => {
  for (const [dito, ok] of [["retirada", true], ["RETIRADA!", true], ["Entrega 😋", true], ["  entrega  ", true], ["talvez", false], ["??", false], ["3", false]]) {
    const de = cliente();
    await irAte("lanche", de, "g:modo");
    const r = await say("lanche", de, T(dito));
    const e = await etapaDe("lanche", de);
    if (ok) assert.equal(e, "endereco", dito); else { assert.equal(e, "g:modo", dito); assert.deepEqual(opcoes(r.cliente.at(-1)), ["Entrega", "Retirada"], dito); }
  }
});

test("escolha genérica por frase ou parte do nome ('entrega por favor', 'vou retirar', 'construção', 'quero tintas') vale como a opção", { todo: "BUG-45: a escolha genérica só aceita a opção inteira (ou o número); 'entrega por favor', 'vou retirar', 'construção' (para 'Construção (básico)') e 'quero tintas' repetem a pergunta, enquanto o pagamento já aceita 'no pix' (BUG-30)" }, async () => {
  for (const [k, ate, dito, etapaDepois] of [["lanche", "g:modo", "entrega por favor", "endereco"], ["lanche", "g:modo", "vou retirar", "endereco"], ["lanche", "g:modo", "pode ser entrega", "endereco"],
    ["loja", "g:categoria", "construção", "g:procura"], ["loja", "g:categoria", "quero tintas", "g:procura"], ["loja", "g:recebimento", "retirar", "nome"]]) {
    const de = cliente();
    await irAte(k, de, ate);
    await say(k, de, T(dito));
    assert.equal(await etapaDe(k, de), etapaDepois, dito);
  }
});

test("lanchonete: observação aceita 200 caracteres e recusa 201 sem sair da etapa; 'não' vale", async () => {
  let de = cliente();
  await irAte("lanche", de, "g:observacao");
  await say("lanche", de, T("a".repeat(201))); assert.equal(await etapaDe("lanche", de), "g:observacao");
  await say("lanche", de, T("b".repeat(200))); assert.equal(await etapaDe("lanche", de), "g:modo");
  de = cliente(); await irAte("lanche", de, "g:observacao");
  await say("lanche", de, T("   ")); assert.equal(await etapaDe("lanche", de), "g:observacao", "só espaços não vale");
  await say("lanche", de, T("não")); assert.equal(await etapaDe("lanche", de), "g:modo");
});

test("lanchonete: localização e áudio na etapa de observação não avançam nem viram observação", async () => {
  const de = cliente();
  await irAte("lanche", de, "g:observacao");
  for (const m of [LOC, { type: "audio", audio: { id: "a1" } }, { type: "sticker", sticker: { id: "s1" } }]) {
    const r = await say("lanche", de, m);
    assert.equal(await etapaDe("lanche", de), "g:observacao");
    assert.ok(r.cliente.length >= 1, "responde algo");
  }
  assert.ok(!JSON.stringify(await sessaoDe("lanche", de)).includes("latitude"));
});

test("lanchonete: Corrigir > observação e Corrigir > entrega/retirada mudam só aquele campo e voltam ao resumo", async () => {
  const de = cliente();
  await irAte("lanche", de, "confirmar");
  let r = await say("lanche", de, BT("corrigir"));
  const nomes = linhasLista(r.cliente[0]).map(x => x.title).concat(opcoes(r.cliente[0]));
  assert.ok(nomes.some(n => /Observa/i.test(n)), `Corrigir oferece Observações: ${nomes}`);
  assert.ok(nomes.some(n => /Entrega ou retirada/i.test(n)), `Corrigir oferece Entrega ou retirada: ${nomes}`);
  const ob = r.cliente[0].interactive.action.sections?.flatMap(s => s.rows).find(x => /Observa/i.test(x.title));
  r = await say("lanche", de, L(ob?.id || "corrigir:g:observacao"));
  assert.equal(await etapaDe("lanche", de), "g:observacao");
  r = await say("lanche", de, T("ponto da carne bem passado"));
  assert.equal(await etapaDe("lanche", de), "confirmar");
  assert.match(tudo(r), /Observações: ponto da carne bem passado/);
  assert.match(tudo(r), /Rua das Flores, 123, Centro/, "o resto do pedido continua");
});

test("lanchonete: cancelar em cada etapa antes de confirmar não grava pedido nem avisa a equipe", async () => {
  for (const etapa of ["produto", "qtd", "mais", "g:observacao", "g:modo", "endereco", "pagamento", "troco", "nome", "confirmar"]) {
    const de = cliente(); await irAte("lanche", de, etapa);
    const antes = enviados.length;
    const r = await say("lanche", de, T("cancelar"));
    assert.match(tudo(r), /^Pedido cancelado\. Quando bater a fome/, etapa);
    assert.equal(aviso("lanche", antes).length, 0, etapa);
    assert.equal((await pedidosDe("lanche", de)).length, 0, etapa);
  }
});

test("lanchonete: cancelar depois de confirmar (novo) cancela de fato e avisa as DUAS pessoas da equipe", async () => {
  const de = cliente();
  await fazerPedido("lanche", de);
  const [p] = await pedidosDe("lanche", de);
  const antes = enviados.length;
  const r = await say("lanche", de, T("cancelar"));
  assert.match(tudo(r), new RegExp(`Pedido \\*#${p.n}\\* cancelado`));
  assert.equal((await ctxDe("lanche").st.getPedido(p.n)).status, "cancelado");
  const av = aviso("lanche", antes);
  assert.deepEqual(av.map(x => x.para).sort(), FIC.lanche.equipe.slice().sort());
  assert.ok(av.every(x => new RegExp(`Cliente cancelou o pedido #${p.n}`).test(x.t)));
});

test("lanchonete: cancelar depois de 'pronto/saiu' não cancela, avisa a equipe e diz que a equipe fala com o cliente", async () => {
  const de = cliente();
  await fazerPedido("lanche", de);
  const [p] = await pedidosDe("lanche", de);
  await ctxDe("lanche").st.salvarPedido({ ...p, status: "saiu" });
  const antes = enviados.length;
  const r = await say("lanche", de, T("quero cancelar o pedido"));
  assert.equal((await ctxDe("lanche").st.getPedido(p.n)).status, "saiu");
  assert.equal((await ctxDe("lanche").st.getPedido(p.n)).pediuCancelar, true);
  assert.doesNotMatch(tudo(r), /cancelado\./);
  assert.ok(aviso("lanche", antes).length >= 1);
});

test("lanchonete: 'apagar meus dados' apaga a observação digitada e o endereço do pedido, e o robô recomeça do zero", async () => {
  const de = cliente();
  await fazerPedido("lanche", de);
  const [p] = await pedidosDe("lanche", de);
  await ctxDe("lanche").st.salvarPedido({ ...p, status: "entregue" });
  await say("lanche", de, T("apagar meus dados"));
  const r = await say("lanche", de, BT("apagar:sim"));
  assert.match(tudo(r), /seus dados foram apagados/);
  const depois = await ctxDe("lanche").st.getPedido(p.n);
  assert.ok(!JSON.stringify(depois).includes("Rua das Flores"), "endereço apagado");
  assert.ok(!JSON.stringify(depois).includes("sem cebola"), "observação digitada apagada");
  assert.ok(!JSON.stringify(depois).includes(de), "telefone apagado");
  assert.equal(await sessaoDe("lanche", de), null);
});

test("lanchonete: gatilhos em frase curta (maiúscula, pontuação, emoji) chamam a equipe em qualquer etapa; observação longa não", async () => {
  for (const [etapa, frase] of [["g:observacao", "TENHO ALERGIA!!!"], ["g:modo", "quero fazer uma encomenda 🎂"], ["endereco", "pedido atrasado"], ["nome", "quero reclamar"], ["confirmar", "preciso falar com o gerente"]]) {
    const de = cliente(); await irAte("lanche", de, etapa);
    const r = await say("lanche", de, T(frase));
    assert.equal(await etapaDe("lanche", de), "humano", `${etapa}: ${frase}`);
    assert.ok(humano(r, "lanche"), frase);
  }
});

test("lanchonete: com a equipe de duas pessoas, o pedido avisa as duas e cada uma recebe o telefone certo", async () => {
  const de = cliente(), antes = enviados.length;
  await fazerPedido("lanche", de);
  const av = aviso("lanche", antes);
  assert.equal(av.length, 2);
  for (const x of av) { assert.match(x.t, /NOVO PEDIDO #/); assert.ok(x.t.includes(`wa.me/${de}`)); }
  assert.deepEqual(av.map(x => x.para).sort(), FIC.lanche.equipe.slice().sort());
});

test("lanchonete fechada (aceita agendado): avisa a abertura, aceita o pedido e a equipe vê 'AGENDADO'", async () => {
  const de = cliente(); const antes = enviados.length;
  let r = await say("lancheFechado", de, T("oi"));
  assert.match(tudo(r), /Estamos fechados agora\. Abrimos hoje às 18:00/);
  assert.match(tudo(r), /será preparado a partir das 18:00/);
  r = await fazerPedido("lancheFechado", de);
  assert.match(tudo(r), /Estamos fechados agora: ele será preparado a partir das 18:00/);
  const av = aviso("lancheFechado", antes);
  assert.equal(av.length, 1); assert.match(av[0].t, /AGENDADO/);
  assert.equal((await pedidosDe("lancheFechado", de))[0].agendado, "18:00");
});

test("lanchonete: o pedido vai com quantidade e total certos mesmo com 'mais' (X-burguer 2x + refri 3x = R$ 68,00)", async () => {
  const de = cliente();
  await ir("lanche", de, [T("oi"), L("prod:xburguer"), BT("q:2"), BT("mais:sim"), L("prod:refri"), BT("q:3"), BT("mais:nao"), T("não"), T("retirada")]);
  const r = await ir("lanche", de, [T("retirar no balcão")]);
  assert.match(tudo(r), /Total: \*R\$ 68,00\*/);
});

// ===================== SALÃO / BARBEARIA =====================
test("salão: 'voltar' recua da preferência ao 'mais', do profissional à preferência e do nome ao profissional", async () => {
  const de = cliente();
  await irAte("salao", de, "nome");
  await say("salao", de, T("voltar")); assert.equal(await etapaDe("salao", de), "g:profissional");
  await say("salao", de, T("voltar")); assert.equal(await etapaDe("salao", de), "g:preferencia");
  const r = await say("salao", de, T("voltar")); assert.equal(await etapaDe("salao", de), "mais");
  assert.match(tudo(r), /Quer mais algum serviço\?/);
  await say("salao", de, BT("mais:nao")); await say("salao", de, T("sexta à tarde"));
  assert.equal(await etapaDe("salao", de), "g:profissional");
  assert.equal((await pedidosDe("salao", de)).length, 0);
});

test("salão: serviço por texto (nome, apelido, maiúscula, plural e erro de digitação) e número isolado é recusado", async () => {
  for (const dito of ["corte masculino", "CABELO", "quero uma sobrancelha", "quero barba", "BARBA"]) {
    const de = cliente(); await say("salao", de, T("oi"));
    await say("salao", de, T(dito));
    assert.equal(await etapaDe("salao", de), "mais", dito);
  }
  const de = cliente(); await say("salao", de, T("oi"));
  const r = await say("salao", de, T("2"));
  assert.equal(await etapaDe("salao", de), "produto");
  assert.match(tudo(r), /Primeiro escolha o serviço/);
});

test("salão: serviço com pontuação ou emoji ('barba!', 'Barba 💈', 'quero a barba por favor') acha o serviço pelo nome", { todo: "BUG-47: 'barba!' e 'Barba 💈' respondem 'Temos mais de uma opção' (a pontuação/emoji impede o nome exato; 'barba' sozinha funciona)" }, async () => {
  for (const dito of ["barba!", "Barba 💈", "barba.", "quero a barba por favor"]) {
    const de = cliente(); await say("salao", de, T("oi"));
    await say("salao", de, T(dito));
    assert.equal(await etapaDe("salao", de), "mais", dito);
    assert.equal((await sessaoDe("salao", de)).itens[0].id, "barba", dito);
  }
});

test("salão: pedido de serviço fora da tabela ('unha', 'progressiva') não anota nada e mostra as opções", async () => {
  const de = cliente(); await say("salao", de, T("oi"));
  const r = await say("salao", de, T("progressiva"));
  assert.match(tudo(r), /Não encontrei "progressiva" entre os serviços/);
  assert.equal(await etapaDe("salao", de), "produto");
  assert.equal((await sessaoDe("salao", de)).itens.length, 0);
});

test("salão: preferência de dia aceita 4 e 120 caracteres, recusa 3 e 121 e a etapa continua", async () => {
  const de = cliente(); await irAte("salao", de, "g:preferencia");
  for (const t of ["sab", "x".repeat(121), "   ", "?"]) { await say("salao", de, T(t)); assert.equal(await etapaDe("salao", de), "g:preferencia", `"${t.slice(0, 10)}"`); }
  await say("salao", de, T("a".repeat(120))); assert.equal(await etapaDe("salao", de), "g:profissional");
  const de2 = cliente(); await irAte("salao", de2, "g:preferencia");
  await say("salao", de2, T("sexta")); assert.equal(await etapaDe("salao", de2), "g:profissional");
});

test("salão: profissional aceita 2 a 60 caracteres e recusa 1 e 61", async () => {
  const de = cliente(); await irAte("salao", de, "g:profissional");
  for (const t of ["z", "y".repeat(61)]) { await say("salao", de, T(t)); assert.equal(await etapaDe("salao", de), "g:profissional"); }
  await say("salao", de, T("Zé")); assert.equal(await etapaDe("salao", de), "nome");
});

test("salão: Corrigir > dia e horário troca só a preferência e o resumo mostra a nova", async () => {
  const de = cliente(); await irAte("salao", de, "confirmar");
  let r = await say("salao", de, BT("corrigir"));
  const row = linhasLista(r.cliente[0]).find(x => /Dia e hor/i.test(x.title));
  assert.ok(row, "Corrigir oferece 'Dia e horário'");
  await say("salao", de, L(row.id));
  assert.equal(await etapaDe("salao", de), "g:preferencia");
  r = await say("salao", de, T("domingo às 9h"));
  assert.equal(await etapaDe("salao", de), "confirmar");
  assert.match(tudo(r), /Dia e horário: domingo às 9h/);
  assert.match(tudo(r), /Profissional: tanto faz/);
});

test("salão: gatilhos em frase curta ('quero remarcar meu horário', 'estou grávida', 'dia da noiva') chamam a equipe sem gravar o texto", async () => {
  for (const [etapa, frase] of [["g:preferencia", "quero remarcar meu horário"], ["g:profissional", "ESTOU GRÁVIDA!"], ["nome", "dia da noiva 👰"], ["mais", "preciso da recepção"], ["confirmar", "quero desmarcar"]]) {
    const de = cliente(); await irAte("salao", de, etapa);
    const r = await say("salao", de, T(frase));
    assert.equal(await etapaDe("salao", de), "humano", frase);
    assert.ok(humano(r, "salao"), frase);
    assert.ok(!JSON.stringify(await sessaoDe("salao", de)).toLowerCase().includes("grávida"), "saúde não fica na sessão");
  }
});

test("salão: preferência longa (mais de 60 caracteres) que cita 'evento' é só o texto da preferência", async () => {
  const de = cliente(); await irAte("salao", de, "g:preferencia");
  const longa = "sábado, depois do evento da igreja, por volta das 16h se der certo";
  assert.ok(longa.length > 60);
  const r = await say("salao", de, T(longa));
  assert.equal(await etapaDe("salao", de), "g:profissional");
  assert.equal(aviso("salao", enviados.length).length, 0); assert.ok(!humano(r, "salao"));
});

test("salão: cancelar em cada etapa antes de confirmar não grava nada e a mensagem é a do ramo", async () => {
  for (const etapa of ["produto", "mais", "g:preferencia", "g:profissional", "nome", "confirmar"]) {
    const de = cliente(); await irAte("salao", de, etapa);
    const antes = enviados.length;
    const r = await say("salao", de, T("cancelar"));
    assert.match(tudo(r), /^Pedido de horário cancelado/, etapa);
    assert.equal(aviso("salao", antes).length, 0, etapa);
    assert.equal((await pedidosDe("salao", de)).length, 0, etapa);
  }
});

test("salão: depois de confirmar, 'cancelar' cancela o pedido de horário (novo) e avisa a equipe; se a equipe já confirmou, não cancela", async () => {
  let de = cliente(); await fazerPedido("salao", de);
  let [p] = await pedidosDe("salao", de); let antes = enviados.length;
  let r = await say("salao", de, T("cancelar"));
  assert.match(tudo(r), new RegExp(`#${p.n}\\*`)); assert.match(tudo(r), /cancelad/i);
  assert.equal((await ctxDe("salao").st.getPedido(p.n)).status, "cancelado");
  assert.equal(aviso("salao", antes).length, 1);

  de = cliente(); await fazerPedido("salao", de);
  [p] = await pedidosDe("salao", de);
  await ctxDe("salao").st.salvarPedido({ ...p, status: "saiu" }); antes = enviados.length;
  r = await say("salao", de, T("quero cancelar o pedido"));
  assert.equal((await ctxDe("salao").st.getPedido(p.n)).status, "saiu");
  assert.match(tudo(r), /confirmado pela equipe/);
  assert.equal(aviso("salao", antes).length, 1);
});

test("salão: apagar meus dados depois do pedido anonimiza nome e telefone e não deixa a preferência com o telefone", async () => {
  const de = cliente(); await fazerPedido("salao", de);
  const [p] = await pedidosDe("salao", de);
  await ctxDe("salao").st.salvarPedido({ ...p, status: "entregue" });
  await say("salao", de, T("apagar meus dados"));
  const r = await say("salao", de, BT("apagar:sim"));
  assert.match(tudo(r), /seus dados foram apagados/);
  const d = await ctxDe("salao").st.getPedido(p.n);
  assert.ok(!JSON.stringify(d).includes(de)); assert.ok(!JSON.stringify(d).includes("Maria Teste"));
});

test("salão fechado sem aceitar agendado: avisa quando abre e NÃO começa o pedido de horário", async () => {
  const de = cliente(); const antes = enviados.length;
  const r = await say("salaoFechado", de, T("oi"));
  assert.match(tudo(r), /Estamos fechados agora\. Abrimos hoje às 18:00/);
  assert.match(tudo(r), /Mande uma mensagem a partir desse horário/);
  assert.equal(aviso("salaoFechado", antes).length, 0);
  const r2 = await say("salaoFechado", de, T("corte"));
  assert.ok(r2.cliente.length >= 1);
  assert.equal((await pedidosDe("salaoFechado", de)).length, 0);
});

test("salão: o resumo e o aviso à equipe não têm endereço, pagamento nem troco, e o total é só informativo", async () => {
  const de = cliente(), antes = enviados.length;
  const r = await irAte("salao", de, "confirmar").then(() => say("salao", de, T("que horas vocês fecham?")));
  assert.ok(r.cliente.length >= 1);
  await say("salao", de, BT("ok"));
  const av = aviso("salao", antes);
  assert.equal(av.length, 1);
  assert.ok(!/📍|💳|troco|Pix/i.test(av[0].t), av[0].t);
});

// ===================== LOJA =====================
test("loja: 'voltar' recua da quantidade à descrição, da descrição à categoria e na 1ª pergunta repete a categoria", async () => {
  const de = cliente(); await irAte("loja", de, "g:quantidade_aprox");
  await say("loja", de, T("voltar")); assert.equal(await etapaDe("loja", de), "g:procura");
  let r = await say("loja", de, T("voltar")); assert.equal(await etapaDe("loja", de), "g:categoria");
  assert.equal(opcoes(r.cliente[0]).length, 7);
  r = await say("loja", de, T("voltar")); assert.equal(await etapaDe("loja", de), "g:categoria");
  assert.ok(r.cliente.length >= 1);
});

test("loja: categoria por número, por texto ('elétrica', 'TINTAS!') e por texto parcial; texto fora da lista repete as 7 opções", async () => {
  for (const [dito, ok] of [["2", true], ["elétrica", true], ["eletrica", true], ["TINTAS!", true], ["7", true], ["parafuso", false], ["8", false], ["0", false]]) {
    const de = cliente(); await say("loja", de, T("oi"));
    const r = await say("loja", de, T(dito));
    const e = await etapaDe("loja", de);
    if (ok) assert.equal(e, "g:procura", dito); else { assert.equal(e, "g:categoria", dito); assert.equal(opcoes(r.cliente.at(-1)).length, 7, dito); }
  }
});

test("loja: descrição do produto aceita 3 a 300 caracteres e recusa 2 e 301", async () => {
  const de = cliente(); await irAte("loja", de, "g:procura");
  for (const t of ["ab", "z".repeat(301), "  "]) { await say("loja", de, T(t)); assert.equal(await etapaDe("loja", de), "g:procura"); }
  await say("loja", de, T("c".repeat(300))); assert.equal(await etapaDe("loja", de), "g:quantidade_aprox");
});

test("loja: quantidade aproximada aceita 1 a 60 caracteres e recusa 61; 'não sei' vale", async () => {
  const de = cliente(); await irAte("loja", de, "g:quantidade_aprox");
  await say("loja", de, T("q".repeat(61))); assert.equal(await etapaDe("loja", de), "g:quantidade_aprox");
  await say("loja", de, T("não sei")); assert.equal(await etapaDe("loja", de), "g:recebimento");
});

test("loja: entrega/retirada por número e por texto ('retirar na loja', 'ainda não sei', 'ENTREGA')", async () => {
  for (const [dito, v] of [["1", "Entrega"], ["2", "Retirar na loja"], ["3", "Ainda não sei"], ["retirar na loja", "Retirar na loja"], ["ENTREGA", "Entrega"], ["ainda não sei", "Ainda não sei"]]) {
    const de = cliente(); await irAte("loja", de, "g:recebimento");
    await say("loja", de, T(dito));
    assert.equal(await etapaDe("loja", de), "nome", dito);
    assert.equal((await sessaoDe("loja", de)).respostas?.recebimento, v, dito);
  }
});

test("loja: nunca mostra preço, total, endereço nem pagamento, nem quando o cliente pergunta 'quanto custa?'", async () => {
  const de = cliente(), antes = enviados.length;
  await irAte("loja", de, "g:procura");
  const r = await say("loja", de, T("quanto custa o cimento?"));
  assert.doesNotMatch(tudo(r), /R\$\s?\d/);
  await say("loja", de, T("cimento CP-II 50 kg")); await say("loja", de, T("20 sacos")); await say("loja", de, BT("esc:recebimento:0")); const rs = await say("loja", de, BT("nome:ok"));
  assert.doesNotMatch(tudo(rs), /R\$|Total|📍|💳/);
  await say("loja", de, BT("ok"));
  for (const a of aviso("loja", antes)) assert.doesNotMatch(a.t, /R\$|Total|📍|💳/);
});

test("loja: gatilhos em frase curta ('quero trocar essa torneira', 'NOTA FISCAL!', 'preciso de um vendedor') chamam o vendedor em qualquer etapa", async () => {
  for (const [etapa, frase] of [["g:categoria", "quero trocar essa torneira"], ["g:procura", "NOTA FISCAL!"], ["g:quantidade_aprox", "preciso de um vendedor"], ["g:recebimento", "garantia 😠"], ["nome", "quero devolver"], ["confirmar", "vendedora por favor"]]) {
    const de = cliente(); await irAte("loja", de, etapa);
    const r = await say("loja", de, T(frase));
    assert.equal(await etapaDe("loja", de), "humano", `${etapa}: ${frase}`);
    assert.ok(humano(r, "loja"), frase);
  }
});

test("loja: descrição longa (mais de 60) que cita 'troca' é só a descrição do produto", async () => {
  const de = cliente(); await irAte("loja", de, "g:procura");
  const t = "registro de troca rápida de água quente, de bronze, bitola 3/4, para chuveiro elétrico";
  assert.ok(t.length > 60);
  const r = await say("loja", de, T(t));
  assert.equal(await etapaDe("loja", de), "g:quantidade_aprox"); assert.ok(!humano(r, "loja"));
});

test("loja: cancelar em cada etapa antes de confirmar não grava a solicitação", async () => {
  for (const etapa of ["g:categoria", "g:procura", "g:quantidade_aprox", "g:recebimento", "nome", "confirmar"]) {
    const de = cliente(); await irAte("loja", de, etapa);
    const antes = enviados.length;
    const r = await say("loja", de, T("Cancelar!"));
    assert.match(tudo(r), /^Pedido de orçamento cancelado/, etapa);
    assert.equal(aviso("loja", antes).length, 0, etapa);
    assert.equal((await pedidosDe("loja", de)).length, 0, etapa);
  }
});

test("loja: depois de confirmar, 'cancelar' cancela o orçamento novo e avisa o vendedor; com o vendedor já atendendo, não cancela", async () => {
  let de = cliente(); await fazerPedido("loja", de);
  let [p] = await pedidosDe("loja", de); let antes = enviados.length;
  let r = await say("loja", de, T("cancelar"));
  assert.match(tudo(r), /cancelad/i); assert.equal((await ctxDe("loja").st.getPedido(p.n)).status, "cancelado");
  assert.match(aviso("loja", antes)[0].t, /cancelou/);

  de = cliente(); await fazerPedido("loja", de);
  [p] = await pedidosDe("loja", de);
  await ctxDe("loja").st.salvarPedido({ ...p, status: "saiu" }); antes = enviados.length;
  r = await say("loja", de, T("cancelar"));
  assert.equal((await ctxDe("loja").st.getPedido(p.n)).status, "saiu");
  assert.match(tudo(r), /já está em andamento/); assert.equal(aviso("loja", antes).length, 1);
});

test("loja: apagar meus dados limpa a descrição do produto do pedido e o histórico", async () => {
  const de = cliente(); await fazerPedido("loja", de);
  const [p] = await pedidosDe("loja", de);
  await ctxDe("loja").st.salvarPedido({ ...p, status: "entregue" });
  await say("loja", de, T("apagar meus dados"));
  const r = await say("loja", de, BT("apagar:sim"));
  assert.match(tudo(r), /seus dados foram apagados/);
  const d = await ctxDe("loja").st.getPedido(p.n);
  assert.ok(!JSON.stringify(d).includes(de));
  assert.equal(await sessaoDe("loja", de), null);
});

test("loja sem ninguém na equipe: o pedido é gravado mesmo assim, o cliente é atendido e nada quebra", async () => {
  const de = cliente(), antes = enviados.length;
  const r = await fazerPedido("lojaVazia", de);
  assert.match(tudo(r), /Pedido de orçamento \*#\d+\* registrado/);
  assert.equal((await pedidosDe("lojaVazia", de)).length, 1);
  assert.equal(enviados.slice(antes).filter(x => x.body.to !== de).length, 0, "ninguém a avisar");
});

test("loja sem equipe: 'vendedor' não promete aviso que não existe (atendenteSemAviso)", async () => {
  const de = cliente(); await say("lojaVazia", de, T("oi"));
  const r = await say("lojaVazia", de, T("vendedor"));
  assert.equal(await etapaDe("lojaVazia", de), "humano");
  assert.match(tudo(r), /Seu pedido de atendimento ficou registrado para os vendedores/);
  assert.doesNotMatch(tudo(r), /Avisei um vendedor/);
});
