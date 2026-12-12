// Rodada da noite 12/12 (parte 2): troco em vários formatos, endereço (CEP, incompleto, limites), localização em cada
// etapa, mensagens enormes e comandos globais (menu, cancelar, atendente, apagar meus dados, horário, ajuda, cadê meu pedido)
// em cada etapa do roteiro. Mesmo critério da parte 1: expectativa de QA; erro atual = `{ todo: "BUG-nn: ..." }`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { store, novoCliente, post, conversa, irAte, pedidosDe, texto, opcoes, linhasLista, enviados, ROTEIRO, T, BT, L, LOC, AUDIO, DISTRIB } from "./ajuda.mjs";
import { etapa, sessao, capturarLogs } from "./ajuda-extra.mjs";

const tudo = (r) => r.cliente.map(texto).join("\n");
const ETAPAS = ROTEIRO.map(([e]) => e); // produto ... confirmar
const noTroco = async (de = novoCliente()) => { await irAte(de, "troco"); return de; }; // total R$ 220

// ---------- troco ----------
test("troco aceito em vários formatos (total R$ 220): 'R$ 300', '300,00', '300.00', '300 reais', 'troco para 300', 'R$300,50', '1.000', '1,000'", async () => {
  const casos = [["R$ 300", 300], ["300,00", 300], ["300.00", 300], ["300 reais", 300], ["troco para 300", 300], ["R$300,50", 300.5], ["1.000", 1000], ["1,000", 1000], ["  250  ", 250], ["221", 221]];
  for (const [dig, valor] of casos) {
    const de = await noTroco();
    await post(de, T(dig));
    assert.equal(await etapa(de), "nome", dig);
    assert.equal((await sessao(de)).troco, valor, dig);
  }
});

test("troco recusado: zero, negativo, igual ao total, menor que o total e texto sem valor; a etapa continua em 'troco'", async () => {
  for (const ruim of ["0", "R$ 0,00", "220", "219,99", "100", "abc", "muito", "💵"]) {
    const de = await noTroco();
    const r = await post(de, T(ruim));
    assert.equal(await etapa(de), "troco", JSON.stringify(ruim));
    assert.ok(r.cliente.length >= 1, "o cliente recebe resposta");
  }
});

test("troco '-50' (negativo) não vira troco de R$ 50", { todo: "BUG-36: o sinal de menos é descartado e '-50' vira troco de R$ 50 (mesma causa do BUG-35); com total acima de 50 é recusado, com total menor passa" }, async () => {
  const de = novoCliente();
  await conversa(de, [T("oi"), L("prod:agua10"), BT("q:1"), BT("mais:nao"), T("Rua do Troco 1 Centro"), BT("ref:pular"), BT("pag:dinheiro")]); // total 9
  await post(de, T("-50"));
  assert.equal(await etapa(de), "troco");
});

test("troco com dois valores ('100 ou 200') ou valor e depois texto não é aceito como um único valor", { todo: "BUG-37: '100 ou 200' vira troco de R$ 100 (pega só o primeiro número); a equipe leva o troco errado se o cliente quis dizer 200" }, async () => {
  const de = await noTroco();
  await post(de, T("300 ou 500"));
  assert.equal(await etapa(de), "troco");
});

test("troco por extenso ('duzentos e cinquenta', 'trezentos')", { todo: "OBS-07 (já conhecida, mesma ideia da quantidade): valor por extenso no troco é recusado" }, async () => {
  const de = await noTroco();
  await post(de, T("trezentos"));
  assert.equal(await etapa(de), "nome");
});

test("troco: 'sim' pergunta o valor; 'não', 'sem troco', 'valor certo' e o botão seguem sem troco", async () => {
  let de = await noTroco();
  const r = await post(de, T("sim"));
  assert.equal(await etapa(de), "troco"); assert.match(tudo(r), /Para quanto/);
  for (const nao of ["não", "SEM TROCO", "valor certo"]) { de = await noTroco(); await post(de, T(nao)); assert.equal(await etapa(de), "nome", nao); assert.equal((await sessao(de)).troco, ""); }
  de = await noTroco(); await post(de, BT("troco:nao")); assert.equal(await etapa(de), "nome");
});

test("troco com texto de 21+ caracteres é recusado sem gravar; com 20 caracteres vale", async () => {
  let de = await noTroco();
  await post(de, T("300 ".repeat(6))); // 24 caracteres
  assert.equal(await etapa(de), "troco");
  de = await noTroco();
  await post(de, T("R$ 300,00".padEnd(20, " ") + "x"));
  assert.equal(await etapa(de), "troco");
});

test("troco informado com um pedido já mudado para Pix pelo Corrigir não fica no pedido", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await post(de, T("corrigir")); await post(de, L("cor:pagamento")); await post(de, BT("pag:pix"));
  await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.equal(p.troco, "");
  const aviso = enviados.filter(x => x.body.to === DISTRIB).map(x => texto(x.body)).at(-1);
  assert.doesNotMatch(aviso, /troco/);
});

// ---------- endereço ----------
test("endereço com CEP e complemento é aceito inteiro e vai ao pedido e ao aviso da equipe", async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  const end = "Rua das Flores, 123, apto 4, Centro, Sobral - CE, CEP 62000-000";
  await post(de, T(end));
  assert.equal(await etapa(de), "referencia");
  await conversa(de, [BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
  const r = await post(de, BT("ok"));
  assert.equal((await pedidosDe(de))[0].endereco, end);
  assert.ok(texto(r.distrib[0]).includes("CEP 62000-000"));
});

test("endereço incompleto é recusado e a pergunta continua: só CEP, só número, uma palavra, cumprimento e 'rua 5'", async () => {
  for (const ruim of ["62000-000", "123", "centro", "oi", "Rua 5", "Boa tarde, tudo bem?", "..........", "😀😀😀😀😀😀😀😀"]) {
    const de = novoCliente();
    await irAte(de, "endereco");
    const r = await post(de, T(ruim));
    assert.equal(await etapa(de), "endereco", JSON.stringify(ruim));
    assert.match(tudo(r), /endereço/i, ruim);
    assert.equal((await sessao(de)).endereco, undefined);
  }
});

test("endereço só com a rua, sem número nem bairro ('Rua das Flores'), pede o que falta", { todo: "OBS-02 (já conhecida): endereço sem número é aceito (8+ caracteres, 2+ palavras); a equipe fica sem o número da casa" }, async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  await post(de, T("Rua das Flores"));
  assert.equal(await etapa(de), "endereco");
});

test("endereço de 200 caracteres vale, de 201 é recusado com o limite; 8 caracteres exatos valem", async () => {
  const base = "Rua ";
  let de = novoCliente(); await irAte(de, "endereco");
  await post(de, T(base + "A".repeat(196))); assert.equal(await etapa(de), "referencia");
  de = novoCliente(); await irAte(de, "endereco");
  const r = await post(de, T(base + "A".repeat(197)));
  assert.equal(await etapa(de), "endereco"); assert.match(tudo(r), /200/);
  de = novoCliente(); await irAte(de, "endereco");
  await post(de, T("Rua A 12")); assert.equal(await etapa(de), "referencia");
});

test("endereço digitado em várias linhas (com quebra de linha) é aceito e a equipe recebe o texto sem perder o número", async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  await post(de, T("Rua das Flores\nnúmero 123\nCentro"));
  assert.equal(await etapa(de), "referencia");
  await conversa(de, [BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
  const r = await post(de, BT("ok"));
  assert.match(texto(r.distrib[0]), /número 123/);
});

test("endereço novo digitado substitui a localização enviada antes (o pedido não leva o mapa antigo)", async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  await post(de, LOC);
  assert.ok((await sessao(de)).local);
  await post(de, T("voltar")); // volta a "mais"? não: volta para a etapa anterior ao endereço
  await conversa(de, [BT("mais:nao"), T("Rua Texto Depois 9 Centro"), BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
  await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.equal(p.endereco, "Rua Texto Depois 9 Centro"); assert.equal(p.local, null); assert.equal(p.mapa, "");
});

// ---------- localização ----------
test("localização na etapa de endereço: segue para a referência e o pedido leva o link do mapa", async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  const r = await post(de, LOC);
  assert.equal(await etapa(de), "referencia"); assert.match(tudo(r), /referência/i);
  await conversa(de, [T("portão azul"), BT("pag:pix"), BT("nome:ok")]);
  const r2 = await post(de, BT("ok"));
  const [p] = await pedidosDe(de);
  assert.match(p.mapa, /maps\.google\.com\/\?q=-3\.68,-40\.34/);
  assert.match(texto(r2.distrib[0]), /🗺️ https:\/\/maps\.google\.com/);
});

test("localização em todas as outras etapas não avança nem apaga nada: 'não entendi' e a pergunta de novo", async () => {
  for (const alvo of ETAPAS.filter(e => e !== "endereco")) {
    const de = novoCliente();
    await irAte(de, alvo);
    const antes = (await sessao(de)).etapa;
    const r = await post(de, LOC);
    assert.equal(await etapa(de), antes, alvo);
    assert.match(tudo(r), /Não entendi/, alvo);
    assert.equal((await sessao(de)).local ?? null, null, alvo + ": nada de localização gravada");
  }
});

test("localização enviada duas vezes em seguida na etapa de endereço: a 2ª não pula a referência nem repete pergunta errada", async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  await post(de, LOC);
  const r = await post(de, { type: "location", location: { latitude: -3.7, longitude: -40.4, name: "Outro lugar" } });
  assert.equal(await etapa(de), "referencia");
  assert.match(tudo(r), /Não entendi|referência/i);
  assert.equal((await sessao(de)).local.lat, -3.68, "a localização já aceita não é trocada pela mensagem fora de etapa");
});

test("Corrigir > Endereço com localização: o resumo mostra '(localização enviada)' ou o nome do local e mantém o resto", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar");
  await post(de, T("corrigir")); await post(de, L("cor:endereco"));
  await post(de, LOC);
  const r = await post(de, BT("ref:pular"));
  assert.equal(await etapa(de), "confirmar");
  assert.match(texto(r.cliente.at(-1)), /📍 Casa/);
  assert.match(texto(r.cliente.at(-1)), /2x Gás P13/);
});

test("localização sem nome nem endereço (só coordenadas) é aceita e mostra '(localização enviada)' no resumo", async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  await post(de, { type: "location", location: { latitude: -3.5, longitude: -40.1 } });
  const r = await conversa(de, [BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
  assert.match(texto(r.cliente.at(-1)), /\(localização enviada\)/);
});

test("localização sem latitude/longitude não vale como endereço", { todo: "BUG-41: localização sem coordenadas avança para a referência sem endereço algum; só no resumo o bot volta ao endereço (a Meta sempre manda coordenadas, por isso menor)" }, async () => {
  const de = novoCliente();
  await irAte(de, "endereco");
  const r = await post(de, { type: "location", location: { name: "Sem coordenadas" } });
  assert.equal(await etapa(de), "endereco", "sem coordenadas não avança");
  assert.equal((await pedidosDe(de)).length, 0);
});

test("localização com modo humano ativo: o robô fica em silêncio", async () => {
  const de = novoCliente();
  await post(de, T("oi")); await post(de, T("atendente"));
  const r = await post(de, LOC);
  assert.equal(r.cliente.length, 0);
});

// ---------- mensagens enormes ----------
test("mensagem de 5.000 e de 100.000 caracteres em cada etapa: webhook responde 200, nada estoura e a sessão continua válida", async () => {
  const grande = ("palavra ".repeat(700)).slice(0, 5000), gigante = "x ".repeat(50000);
  for (const alvo of ETAPAS) {
    for (const msg of [grande, gigante]) {
      const de = novoCliente();
      await irAte(de, alvo);
      const r = await post(de, T(msg));
      assert.equal(r.status, 200, `${alvo} ${msg.length}`);
      const s = await sessao(de);
      assert.ok(s, `${alvo}: sessão existe`);
      assert.ok(JSON.stringify(s).length < 3000, `${alvo}: sessão não guarda o textão (${JSON.stringify(s).length})`);
      assert.ok(r.cliente.every(m => texto(m).length <= 4096), "resposta dentro do limite do WhatsApp");
    }
  }
});

test("mensagem enorme como PRIMEIRA mensagem do contato: responde com o menu e o aviso de privacidade, sem guardar o texto no pedido", async () => {
  const de = novoCliente();
  const r = await post(de, T("oi ".repeat(3000)));
  assert.equal(r.status, 200); assert.ok(r.cliente.length >= 1);
  assert.ok(JSON.stringify(await sessao(de)).length < 2000);
});

test("nome de 60 caracteres vale, de 61 é recusado com o limite; referência de 120 vale, de 121 é recusada", async () => {
  let de = novoCliente(); await irAte(de, "nome");
  await post(de, T("N".repeat(61))); assert.equal(await etapa(de), "nome");
  await post(de, T("N".repeat(60))); assert.equal(await etapa(de), "confirmar");
  de = novoCliente(); await irAte(de, "referencia");
  await post(de, T("r".repeat(121))); assert.equal(await etapa(de), "referencia");
  await post(de, T("r".repeat(120))); assert.equal(await etapa(de), "pagamento");
});

test("resumo com o maior pedido possível (9 produtos distintos não existem; 4 produtos x20, endereço e nome no limite) cabe em 1024 caracteres", async () => {
  const de = novoCliente();
  await conversa(de, [T("oi")]);
  for (const id of ["gas13", "gas45", "agua20", "agua10"]) await conversa(de, [L("prod:" + id), BT("q:20"), BT(id === "agua10" ? "mais:nao" : "mais:sim")]);
  await conversa(de, [T("Rua " + "A".repeat(196)), T("r".repeat(120)), BT("pag:dinheiro"), T("99999")]);
  const r = await post(de, T("N".repeat(60)));
  assert.equal(await etapa(de), "confirmar");
  const t = texto(r.cliente.at(-1));
  assert.ok(t.length <= 1024, "tamanho " + t.length);
  assert.match(t, /Total/); assert.match(t, /👤/); assert.match(t, /💳/);
});

// ---------- comandos globais em cada etapa ----------
async function emCadaEtapa(fn, etapas = [...ETAPAS, "corrigir"]) {
  for (const alvo of etapas) {
    const de = novoCliente();
    if (alvo === "corrigir") { await irAte(de, "confirmar"); await post(de, T("corrigir")); } else await irAte(de, alvo);
    assert.equal(await etapa(de), alvo);
    await fn(de, alvo);
  }
}

test("'menu' (e 'MENU', 'Recomeçar', 'novo pedido') em cada etapa: zera o pedido e mostra a saudação com a lista", async () => {
  await emCadaEtapa(async (de, alvo) => {
    const r = await post(de, T(["menu", "MENU", "Recomeçar", "novo pedido"][ETAPAS.indexOf(alvo) % 4 < 0 ? 0 : Math.max(0, ETAPAS.indexOf(alvo)) % 4]));
    assert.equal(await etapa(de), "produto", alvo);
    assert.equal((await sessao(de)).itens.length, 0, alvo);
    assert.match(texto(r.cliente[0]), /Olá!/, alvo);
    assert.ok(opcoes(r.cliente[0]).includes("Gás P13 (13 kg)"), alvo);
  });
});

test("'atendente' em cada etapa: robô avisa o cliente, a equipe recebe o link e a conversa vira 'humano' (sem apagar o pedido em andamento)", async () => {
  await emCadaEtapa(async (de, alvo) => {
    const r = await post(de, T("atendente"));
    assert.equal(await etapa(de), "humano", alvo);
    assert.match(tudo(r), /Avisei a nossa equipe/, alvo);
    assert.equal(r.distrib.length, 1, alvo);
    assert.match(texto(r.distrib[0]), new RegExp("wa.me/" + de), alvo);
  });
});

test("'horário' em cada etapa: responde o horário e repete a pergunta da etapa, sem mudar a sessão", async () => {
  await emCadaEtapa(async (de, alvo) => {
    const antes = await sessao(de);
    const r = await post(de, T("Horário?"));
    assert.match(texto(r.cliente[0]), /Horário de atendimento/, alvo);
    assert.ok(r.cliente.length >= 2, alvo + ": repete a pergunta");
    const depois = await sessao(de);
    assert.equal(depois.etapa, antes.etapa, alvo);
    assert.deepEqual({ ...depois, atualizado: 0 }, { ...antes, atualizado: 0 }, alvo);
  });
});

test("'ajuda' em cada etapa: lista os comandos e repete a pergunta, sem mudar a sessão", async () => {
  await emCadaEtapa(async (de, alvo) => {
    const antes = await sessao(de);
    const r = await post(de, T("AJUDA"));
    assert.match(texto(r.cliente[0]), /menu.*voltar.*cancelar.*atendente/s, alvo);
    assert.ok(r.cliente.length >= 2, alvo);
    assert.equal((await sessao(de)).etapa, antes.etapa, alvo);
  });
});

test("'cadê meu pedido' em cada etapa (sem pedido anterior): diz que não achou e repete a pergunta", async () => {
  await emCadaEtapa(async (de, alvo) => {
    const r = await post(de, T("Cadê meu pedido?"));
    assert.match(texto(r.cliente[0]), /Não encontrei um pedido recente/, alvo);
    assert.equal((await sessao(de)).etapa, alvo);
  });
});

test("'cadê meu pedido' no meio de um segundo pedido mostra o status do primeiro e mantém o segundo em andamento", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  await irAte(de, "endereco").catch(() => {}); // novo pedido começa
  await conversa(de, [T("oi"), L("prod:agua10"), BT("q:1"), BT("mais:nao")]);
  const r = await post(de, T("kd meu pedido"));
  assert.match(texto(r.cliente[0]), /Seu pedido \*#\d+\*: recebido/);
  assert.equal(await etapa(de), "endereco");
});

test("'cadê meu pedido' com texto a mais ('faz 2 horas', 'por favor') ainda mostra o status", { todo: "BUG-38: 'cadê meu pedido, já faz 2 horas' e 'cadê meu pedido por favor' não são entendidos como consulta de status; depois do pedido o cliente recebe o menu de vendas" }, async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  for (const dig of ["cadê meu pedido, já faz 2 horas", "cadê meu pedido por favor", "gostaria de saber onde está meu pedido"]) {
    const r = await post(de, T(dig));
    assert.match(texto(r.cliente[0]), /Seu pedido \*#\d+\*/, dig);
  }
});

test("'apagar meus dados' em cada etapa: pergunta antes; 'não' volta exatamente para onde estava", async () => {
  await emCadaEtapa(async (de, alvo) => {
    let r = await post(de, T("apagar meus dados!"));
    assert.equal(await etapa(de), "apagar", alvo);
    assert.match(texto(r.cliente[0]), /apagar|dados/i, alvo);
    r = await post(de, BT("apagar:nao"));
    assert.equal(await etapa(de), alvo, alvo);
    assert.ok(r.cliente.length >= 1, alvo);
  });
});

test("'apagar meus dados' + 'sim' em cada etapa: sessão, pedidos e histórico do contato somem", async () => {
  await emCadaEtapa(async (de, alvo) => {
    await post(de, T("apagar meus dados"));
    const r = await post(de, BT("apagar:sim"));
    assert.match(tudo(r), /apaguei|apagados|Pronto/i, alvo);
    assert.equal(await sessao(de), null, alvo);
  });
});

test("'cancelar' (em maiúsculas, com 'pedido') cancela em cada etapa e a sessão não guarda o pedido", async () => {
  await emCadaEtapa(async (de, alvo) => {
    const r = await post(de, T("CANCELAR pedido"));
    assert.match(tudo(r), /Pedido cancelado/, alvo);
    assert.notEqual(await etapa(de), alvo);
    assert.equal((await pedidosDe(de)).length, 0);
  });
});

test("'cancelar' com emoji ('cancelar 😡') cancela como 'cancelar'", { todo: "BUG-39: palavra de comando seguida de emoji ('cancelar 😡', 'atendente 🙏') não é reconhecida; vira texto da etapa (endereço, nome, referência...)" }, async () => {
  const de = novoCliente();
  await irAte(de, "nome");
  await post(de, T("cancelar 😡"));
  assert.notEqual((await sessao(de))?.nomeCliente, "cancelar 😡");
  assert.notEqual(await etapa(de), "nome");
});

test("'cancelar' depois do pedido confirmado não diz 'Pedido cancelado' enquanto o pedido segue 'novo' no painel", { todo: "BUG-40: depois de confirmar, 'cancelar' responde 'Pedido cancelado' mas o pedido continua ativo e a equipe não é avisada; o cliente acredita que cancelou e a entrega sai" }, async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const antes = enviados.length;
  const r = await post(de, T("cancelar"));
  const [p] = await pedidosDe(de);
  const disse = /cancelado/i.test(tudo(r));
  const equipeAvisada = enviados.slice(antes).some(x => x.body.to === DISTRIB);
  assert.ok(!disse || p.status === "cancelado" || equipeAvisada, "ou cancela de verdade, ou avisa a equipe, ou não diz que cancelou");
});

test("'voltar' depois do pedido confirmado não reabre nem recria o pedido", async () => {
  const de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  const r = await post(de, T("voltar"));
  assert.equal((await pedidosDe(de)).length, 1);
  assert.ok(r.cliente.length >= 1);
});

test("comandos misturados na mesma conversa: ajuda, horário, cadê meu pedido, voltar e menu sem perder o pedido até o 'menu'", async () => {
  const de = novoCliente();
  await irAte(de, "pagamento");
  for (const c of ["ajuda", "horário", "cadê meu pedido", "voltar", "ajuda"]) await post(de, T(c));
  assert.equal(await etapa(de), "referencia", "só o 'voltar' mexeu na etapa");
  assert.equal((await sessao(de)).itens.length, 1);
  await post(de, T("menu"));
  assert.equal((await sessao(de)).itens.length, 0);
});

test("comandos globais viram texto de endereço, nome ou referência? 'ajuda', 'horário' e 'menu' nunca são gravados", async () => {
  const de = novoCliente();
  await irAte(de, "endereco"); await post(de, T("ajuda")); await post(de, T("horário"));
  assert.equal((await sessao(de)).endereco, undefined);
  await post(de, T("Rua Dos Comandos 1 Centro"));
  await post(de, T("menu"));
  assert.equal((await sessao(de)).endereco, undefined, "menu zera");
});

test("comando com pontuação ('Cancelar!', 'atendente!', 'voltar.', 'menu!', 'humano!!') funciona como sem pontuação em qualquer etapa", { todo: "BUG-42: o roteiro compara cancelar/voltar/menu/atendente com o texto cru; um '!' ou '.' no fim faz o comando virar resposta da etapa (na etapa do nome, 'Cancelar!' e 'atendente!' são gravados como nome de quem recebe a entrega)" }, async () => {
  for (const alvo of ["referencia", "nome"]) {
    for (const [cmd, esperado] of [["Cancelar!", "fim"], ["atendente!", "humano"], ["voltar.", null], ["humano!!", "humano"]]) {
      const de = novoCliente(); await irAte(de, alvo);
      await post(de, T(cmd));
      const s = await sessao(de);
      assert.ok(s?.referencia !== cmd && s?.nomeCliente !== cmd, `${alvo}: '${cmd}' foi gravado como dado do pedido`);
      if (esperado) assert.equal(s?.etapa, esperado, `${alvo}: ${cmd}`);
    }
  }
});

test("frase natural pedindo atendente ('preciso de um atendente', 'me passa pra um atendente', 'atendente por favor') chama a equipe", { todo: "BUG-43: só 'atendente', 'quero falar com atendente' e variações exatas chamam a equipe; 'preciso de um atendente' e 'atendente por favor' viram texto da etapa (nome, endereço ou referência); só o botão 'Falar com atendente' da lista resolve" }, async () => {
  for (const frase of ["preciso de um atendente", "me passa pra um atendente", "atendente por favor", "quero falar com uma pessoa de verdade"]) {
    const de = novoCliente(); await irAte(de, "nome");
    const r = await post(de, T(frase));
    assert.equal(await etapa(de), "humano", frase);
    assert.equal(r.distrib.length, 1, frase);
  }
});
