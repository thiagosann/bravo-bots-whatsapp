// Rodada 19/12 (v0.9), parte C: atendente assumido em cada ramo, equipe de duas pessoas e equipe vazia, mensagem da própria
// equipe, mensagem repetida, sessão vencida, texto em vez de botão, localização e isolamento entre ramos (mesmo telefone).
// Clientes FICTÍCIOS só em memória (test/ajuda-ramos.mjs). Critério de QA; erro atual = `{ todo: "BUG-nn: ..." }`.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { enviados, texto, opcoes, linhasLista, T, BT, L, LOC, AUDIO, corpoMeta, assinar, postRaw } from "./ajuda.mjs";
import { FIC, say, ir, irAte, fazerPedido, etapaDe, sessaoDe, pedidosDe, todosPedidos, ctxDe, aviso, tudo, cliente, cleanup, acaoConversa, verConversa, idConversa, painelHtml } from "./ajuda-ramos.mjs";
import { comRelogio, mais, HORA, MIN } from "./ajuda-extra.mjs";

after(cleanup);
const RAMOS = ["lanche", "salao", "loja"];
const recebeuAviso = (k, de, antes) => aviso(k, antes).filter(x => x.t.includes(`wa.me/${de}`));

test("atendente em cada ramo: o pedido de atendimento avisa TODA a equipe uma só vez, com o link da conversa e do cliente", async () => {
  for (const k of RAMOS) {
    const de = cliente(), antes = enviados.length;
    await say(k, de, T("oi"));
    await say(k, de, T("preciso de um atendente"));
    const av = recebeuAviso(k, de, antes);
    assert.equal(av.length, FIC[k].equipe.length, k);
    assert.ok(av.every(x => x.t.includes(`/painel/${FIC[k].cfg.slug}/conversas?id=${idConversa(de)}`)), k);
    assert.equal(await etapaDe(k, de), "humano", k);
    const antes2 = enviados.length;
    await say(k, de, T("atendente")); // de novo, dentro dos 10 minutos
    assert.equal(recebeuAviso(k, de, antes2).length, 0, `${k}: não reavisa`);
  }
});

test("atendente assumido em cada ramo: o robô fica mudo (texto, áudio, localização, botão velho) e a equipe responde pela tela", async () => {
  for (const k of RAMOS) {
    const de = cliente(), id = idConversa(de);
    await irAte(k, de, "confirmar"); await say(k, de, T("atendente"));
    assert.equal((await acaoConversa(k, { id, acao: "assumir" })).status, 200, k);
    for (const m of [T("alguém aí?"), AUDIO, LOC, BT("ok"), T("sim"), T("horário"), T("cancelar")]) {
      const r = await say(k, de, m);
      if (m.text?.body === "cancelar") continue; // BUG-51 (testado na parte B)
      assert.equal(r.cliente.length, 0, `${k}: ${JSON.stringify(m).slice(0, 40)}`);
    }
    assert.equal((await pedidosDe(k, de)).length, 0, `${k}: botão velho não cria pedido`);
  }
});

test("atendente assumido em cada ramo: responder pela tela chega ao cliente, devolver ao robô manda o menu do ramo e um novo pedido sai normal", async () => {
  for (const k of RAMOS) {
    const de = cliente(), id = idConversa(de);
    await say(k, de, T("oi")); await say(k, de, T("atendente")); await acaoConversa(k, { id, acao: "assumir" });
    assert.equal((await acaoConversa(k, { id, acao: "responder", texto: "Já te respondo, um minuto." })).status, 200);
    const resp = enviados.at(-1).body; assert.equal(resp.to, de); assert.equal(texto(resp), "Já te respondo, um minuto.");
    const r = await acaoConversa(k, { id, acao: "devolver" });
    assert.equal((await r.json()).avisado, true, k);
    const menu = enviados.at(-1).body; assert.equal(menu.to, de); assert.match(texto(menu), /encerrou o atendimento/);
    assert.equal(await etapaDe(k, de), k === "loja" ? "g:categoria" : "produto", `${k}: volta ao começo do ramo`);
    await fazerPedido(k, de);
    assert.equal((await pedidosDe(k, de)).length, 1, k);
    const c = await verConversa(k, de);
    assert.deepEqual(c.msgs.filter(m => m.d === "a").map(m => m.t).slice(0, 1), ["Já te respondo, um minuto."], k);
  }
});

test("atendente: 'menu' do cliente devolve ao robô do ramo e limpa a marca de assumido", async () => {
  for (const k of RAMOS) {
    const de = cliente(), id = idConversa(de);
    await say(k, de, T("oi")); await say(k, de, T("atendente")); await acaoConversa(k, { id, acao: "assumir" });
    const r = await say(k, de, T("menu"));
    assert.match(tudo(r), /Aqui é (a|o) /, k);
    assert.equal((await sessaoDe(k, de)).assumidoPor, undefined, k);
  }
});

test("equipe vazia: o pedido grava, o cliente recebe a confirmação e 'atendente' não promete aviso nem quebra; o painel mostra o pedido", async () => {
  const de = cliente(), antes = enviados.length;
  const r = await fazerPedido("lojaVazia", de);
  assert.match(tudo(r), /registrado/);
  assert.equal((await pedidosDe("lojaVazia", de)).length, 1);
  const r2 = await say("lojaVazia", de, T("cancelar"));
  assert.match(tudo(r2), /cancelad/i);
  assert.equal(enviados.slice(antes).filter(x => x.body.to !== de).length, 0, "ninguém recebe aviso");
  const html = await painelHtml("lojaVazia");
  assert.ok(html.includes("cancelado") || html.includes("Cancelado"));
});

test("equipe vazia: pedir atendente, a equipe assumir pela tela e devolver continuam funcionando", async () => {
  const de = cliente(), id = idConversa(de);
  await say("lojaVazia", de, T("oi")); await say("lojaVazia", de, T("vendedor"));
  assert.equal((await acaoConversa("lojaVazia", { id, acao: "assumir" })).status, 200);
  assert.equal((await say("lojaVazia", de, T("oi?"))).cliente.length, 0);
  assert.equal((await acaoConversa("lojaVazia", { id, acao: "devolver" })).status, 200);
  assert.equal(await etapaDe("lojaVazia", de), "g:categoria");
});

test("a segunda pessoa da equipe escrevendo para o número do ramo é ignorada como a primeira (sem sessão, sem resposta)", async () => {
  for (const k of ["lanche"]) for (const numero of FIC[k].equipe) {
    const antes = enviados.length;
    for (const m of [T("oi"), T("cancelar"), BT("ok"), LOC]) {
      const r = await say2(k, numero, m);
      assert.equal(r.status, 200);
    }
    assert.equal(enviados.length, antes, `${k}/${numero}: nada enviado`);
    assert.equal(await sessaoDe(k, numero), null);
  }
});
async function say2(k, de, m) { const { post } = await import("./ajuda.mjs"); return post(de, m, { phoneId: FIC[k].phoneId, nome: "Funcionária" }); }

test("mensagem repetida (mesmo id) no salão e na loja: o 'Confirmar' reenviado não duplica pedido nem aviso à equipe", async () => {
  for (const k of ["salao", "loja"]) {
    const de = cliente(); await irAte(k, de, "confirmar");
    const corpo = corpoMeta(de, BT("ok"), { id: "wamid.repetida." + k, phoneId: FIC[k].phoneId });
    const raw = JSON.stringify(corpo), antes = enviados.length;
    await postRaw(raw, { "x-hub-signature-256": assinar(raw) });
    await postRaw(raw, { "x-hub-signature-256": assinar(raw) });
    assert.equal((await pedidosDe(k, de)).length, 1, k);
    assert.equal(recebeuAviso(k, de, antes).length, FIC[k].equipe.length, k);
  }
});

test("sessão vencida no meio do pedido (ramo): o 'Confirmar' velho não cria pedido e o cliente recebe o menu do ramo", async () => {
  for (const k of RAMOS) {
    const de = cliente(); await irAte(k, de, "confirmar");
    await ctxDe(k).st.delSessao(de);
    const antes = enviados.length;
    const r = await say(k, de, BT("ok"));
    assert.equal((await pedidosDe(k, de)).length, 0, k);
    assert.equal(aviso(k, antes).length, 0, k);
    assert.ok(r.cliente.length >= 1, `${k}: o cliente recebe resposta`);
  }
});

test("confirmar por texto ('sim!', 'Confirmar', 'pode ser') no resumo de cada ramo grava o pedido", async () => {
  for (const [k, t] of [["lanche", "sim!"], ["salao", "Confirmar"], ["loja", "pode ser"]]) {
    const de = cliente(); await irAte(k, de, "confirmar");
    await say(k, de, T(t));
    assert.equal((await pedidosDe(k, de)).length, 1, `${k}: ${t}`);
  }
});

test("'horário' em cada etapa dos ramos responde e repete a pergunta da etapa, sem mudar a sessão", async () => {
  for (const [k, etapas] of [["lanche", ["g:observacao", "g:modo", "endereco", "nome"]], ["salao", ["g:preferencia", "g:profissional", "nome"]], ["loja", ["g:categoria", "g:procura", "g:recebimento"]]]) {
    for (const e of etapas) {
      const de = cliente(); await irAte(k, de, e);
      const antes = JSON.stringify(await sessaoDe(k, de));
      const r = await say(k, de, T("horário"));
      assert.ok(r.cliente.length >= 2, `${k}/${e}: horário + pergunta repetida`);
      assert.equal(await etapaDe(k, de), e, `${k}/${e}`);
      assert.equal(JSON.stringify(await sessaoDe(k, de)), antes, `${k}/${e}: sessão igual`);
    }
  }
});

test("localização: vale só no endereço da lanchonete; no salão e na loja não avança nem vira resposta", async () => {
  let de = cliente(); await irAte("lanche", de, "endereco");
  await say("lanche", de, LOC); assert.equal(await etapaDe("lanche", de), "pagamento");
  for (const [k, e] of [["salao", "g:preferencia"], ["loja", "g:procura"], ["salao", "nome"], ["loja", "g:quantidade_aprox"]]) {
    de = cliente(); await irAte(k, de, e);
    const r = await say(k, de, LOC);
    assert.equal(await etapaDe(k, de), e, `${k}/${e}`);
    assert.ok(r.cliente.length >= 1, `${k}/${e}: responde`);
    assert.ok(!JSON.stringify(await sessaoDe(k, de)).includes("latitude"), `${k}/${e}`);
  }
});

test("mesmo telefone em dois ramos: sessões, pedidos e 'apagar meus dados' ficam separados", async () => {
  const de = cliente();
  await fazerPedido("lanche", de); await fazerPedido("salao", de);
  assert.equal((await pedidosDe("lanche", de)).length, 1); assert.equal((await pedidosDe("salao", de)).length, 1);
  assert.ok(!(await todosPedidos("salao")).some(p => p.itens?.some?.(i => i.id === "xburguer")), "pedido do lanche não aparece no salão");
  await say("salao", de, T("apagar meus dados")); await say("salao", de, BT("apagar:sim"));
  assert.equal(await sessaoDe("salao", de), null);
  const [p] = await pedidosDe("lanche", de);
  assert.equal(p.telefone, de, "o pedido do lanche continua com o telefone");
});

test("'cadê meu pedido' no salão e na loja usa a palavra do ramo ('pedido de horário', 'orçamento') e mostra o estado certo", async () => {
  let de = cliente(); await fazerPedido("salao", de);
  let r = await say("salao", de, T("cadê meu pedido"));
  assert.match(tudo(r), /Seu pedido de horário \*#\d+\*: recebido, aguardando/);
  de = cliente(); await fazerPedido("loja", de);
  r = await say("loja", de, T("cadê meu pedido"));
  assert.match(tudo(r), /Seu orçamento \*#\d+\*: recebida, aguardando a equipe/);
});

test("'cadê meu orçamento' e 'cadê meu horário' (a palavra do ramo) mostram o status em vez de começar outra conversa", { todo: "BUG-53: o comando 'cadê meu pedido' só reconhece a palavra 'pedido'/'entrega'; 'cadê meu orçamento' (loja) e 'cadê meu horário' (salão) abrem o menu" }, async () => {
  for (const [k, frase] of [["loja", "cadê meu orçamento"], ["salao", "cadê meu horário"], ["salao", "meu agendamento"]]) {
    const de = cliente(); await fazerPedido(k, de);
    const r = await say(k, de, T(frase));
    assert.match(tudo(r), /#\d+\*/, `${k}: ${frase}`);
  }
});

test("Corrigir na loja: trocar só o produto (descrição) mantém a categoria e a quantidade", async () => {
  const de = cliente(); await irAte("loja", de, "confirmar");
  const r = await say("loja", de, BT("corrigir"));
  const row = linhasLista(r.cliente[0]).find(x => /Produto/i.test(x.title));
  assert.ok(row, "Corrigir oferece Produto");
  await say("loja", de, L(row.id));
  const r2 = await say("loja", de, T("Tinta acrílica azul 3,6 L"));
  assert.equal(await etapaDe("loja", de), "confirmar");
  assert.match(tudo(r2), /Produto: Tinta acrílica azul 3,6 L/);
  assert.match(tudo(r2), /Quantidade: 2 latas/); assert.match(tudo(r2), /Categoria: Tintas/);
});

test("lanchonete: o 6º pedido do mesmo cliente no dia não é gravado nem avisado à equipe, e o ramo responde o limite", async () => {
  const de = cliente(); let r;
  for (let i = 0; i < 6; i++) await comRelogio(mais((i + 1) * 2 * MIN), async () => { await irAte("lanche", de, "confirmar"); const antes = enviados.length; r = await say("lanche", de, BT("ok")); if (i === 5) assert.equal(aviso("lanche", antes).length, 0); });
  assert.equal((await pedidosDe("lanche", de)).length, 5);
  assert.match(tudo(r), /Você já fez 5 pedidos hoje/);
});

test("lanchonete fechada: pedido agendado aparece no painel do ramo com a marca de horário e cancelar antes de confirmar não grava", async () => {
  const de = cliente(); await fazerPedido("lancheFechado", de);
  const html = await painelHtml("lancheFechado");
  assert.ok(html.includes("a partir das 18:00"), "painel mostra o agendamento");
  const d2 = cliente(); await irAte("lancheFechado", d2, "nome"); await say("lancheFechado", d2, T("cancelar"));
  assert.equal((await pedidosDe("lancheFechado", d2)).length, 0);
});

test("salão fechado (sem agendado): 'atendente' ainda chama a equipe e 'oi' depois da abertura começa o pedido de horário", async () => {
  const de = cliente(); const antes = enviados.length;
  await say("salaoFechado", de, T("oi"));
  await say("salaoFechado", de, T("atendente"));
  assert.equal(recebeuAviso("salaoFechado", de, antes).length, 1);
  await comRelogio(mais(10 * HORA), async () => {  // 20:00 em Fortaleza, aberto
    const d2 = cliente();
    const r = await say("salaoFechado", d2, T("oi"));
    assert.doesNotMatch(tudo(r), /fechados/); assert.equal(await etapaDe("salaoFechado", d2), "produto");
  });
});

test("salão que fecha no meio do pedido de horário (22:00 aberto, 23:01 fechado): 'Confirmar' não registra, avisa quando abre e a equipe não é incomodada", async () => {
  await comRelogio("2026-12-03T01:00:00Z", async () => {
    const de = cliente(); const antes = enviados.length;
    await irAte("salaoFechado", de, "confirmar");
    await comRelogio("2026-12-03T02:01:00Z", async () => {
      const r = await say("salaoFechado", de, BT("ok"));
      assert.match(tudo(r), /Fechamos enquanto você fazia o pedido de horário, então ele não foi registrado\. Abrimos amanhã às 18:00/);
      assert.equal((await pedidosDe("salaoFechado", de)).length, 0);
      assert.equal(aviso("salaoFechado", antes).length, 0);
    });
  });
});

test("lanchonete: mandar 'retirada' (opção) e depois um endereço de rua é aceito sem aviso; é uma limitação conhecida do motor, a equipe vê os dois campos no pedido", async () => {
  const de = cliente(); await irAte("lanche", de, "g:modo");
  await say("lanche", de, BT("esc:modo:1")); await say("lanche", de, T("Rua das Flores, 123, Centro"));
  await ir("lanche", de, [BT("pag:pix"), T("Ana")]);
  const antes = enviados.length;
  await say("lanche", de, BT("ok"));
  const [av] = aviso("lanche", antes);
  assert.match(av.t, /Entrega ou retirada: Retirada/); assert.match(av.t, /Rua das Flores, 123, Centro/);
});
