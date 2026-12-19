// Modelos de 2º ramo (lanchonete, salão/barbearia, loja): carregam no parser, aparecem no registro SEM cliente e
// rodam uma conversa ponta a ponta cada, com clientes FICTÍCIOS criados só aqui (nada em clientes/). Meta simulada.
// Documento: docs/ramos-modelos.md.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pn, clientes, enviados, novoCliente, post, texto, opcoes, T, BT, L } from "./ajuda.mjs";
import { BOTS, ERROS_BOTS, lerBotDeArquivo } from "../lib/bots.js";
import { listarBots } from "../lib/registro.js";
import { lerInstrucoes, textoEfetivo, problemasComposicao, CHAVES_MENSAGEM } from "../lib/instrucoes.js";
import { problemasTexto, tamanhoMaximo, tipoDe, LIMITES_WA, LGPD_OBRIGATORIO } from "../lib/textos.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODELOS = ["lanchonete", "salao-barbearia", "loja"];
const md = (id) => path.join(RAIZ, "ramos", id, "instrucoes.md");

// ---------- clientes fictícios (só em memória; removidos no fim) ----------
const HORARIO = { semana: { seg: [["00:00", "23:59"]], ter: [["00:00", "23:59"]], qua: [["00:00", "23:59"]], qui: [["00:00", "23:59"]], sex: [["00:00", "23:59"]], sab: [["00:00", "23:59"]], dom: [["00:00", "23:59"]] }, aceitarAgendado: true };
const base = (slug, nome, bot, n) => {
  const E = slug.toUpperCase().replace(/-/g, "_");
  return { slug, nome, ativo: true, status: "teste", bot, fuso: "America/Fortaleza", horario: HORARIO, retencaoDias: 90,
    env: { phoneId: `WA_PHONE_ID__${E}`, equipe: `EQUIPE_WA__${E}`, senhaPainel: `PAINEL_SENHA__${E}` },
    privacidade: { contato: "", link: "" }, textos: {}, _n: n };
};
const FICTICIOS = {
  lanchonete: { ...base("lanche-ficticio", "Lanche Bom (fictício)", "lanchonete", 1),
    produtos: [
      { id: "xburguer", nome: "X-burguer", preco: 25, apelidos: ["xis", "hamburguer"] },
      { id: "xsalada", nome: "X-salada", preco: 28 },
      { id: "batata", nome: "Batata frita (porção)", preco: 18 },
      { id: "refri", nome: "Refrigerante lata", preco: 6 },
    ],
    pagamentos: [{ id: "pix", nome: "Pix" }, { id: "dinheiro", nome: "Dinheiro", troco: true }, { id: "cartao", nome: "Cartão (maquininha)" }],
    entrega: { taxa: 0, previsao: "40 a 60 min (entrega) ou 20 min (retirada)", area: "Centro e bairros vizinhos" } },
  "salao-barbearia": { ...base("salao-ficticio", "Barbearia do Zé (fictícia)", "salao-barbearia", 2),
    produtos: [
      { id: "corte", nome: "Corte masculino", preco: 35, apelidos: ["cabelo"] },
      { id: "barba", nome: "Barba", preco: 25 },
      { id: "corte_barba", nome: "Corte + barba", preco: 55 },
      { id: "sobrancelha", nome: "Sobrancelha", preco: 15 },
    ],
    entrega: { taxa: 0, previsao: "" } },
  loja: base("loja-ficticia", "Casa do Construtor (fictícia)", "loja", 3),
};
const P = {}, EQUIPE = {}, SENHA = {};
for (const [bot, c] of Object.entries(FICTICIOS)) {
  const n = c._n; delete c._n;
  P[bot] = { phoneId: `90${n}` }; EQUIPE[bot] = `558896666000${n}`; SENHA[bot] = `senha-ficticia-${bot}-0000000000`;
  Object.assign(process.env, { [c.env.phoneId]: P[bot].phoneId, [c.env.equipe]: EQUIPE[bot], [c.env.senhaPainel]: SENHA[bot] });
  clientes.CLIENTES.push(c);
}
after(() => {
  for (const c of Object.values(FICTICIOS)) {
    const i = clientes.CLIENTES.indexOf(c); if (i >= 0) clientes.CLIENTES.splice(i, 1);
    for (const v of Object.values(c.env)) delete process.env[v];
  }
});
const ctx = (bot) => clientes.contexto(FICTICIOS[bot]);
const etapa = async (bot, de) => (await ctx(bot).st.getSessao(de))?.etapa;
const ir = async (bot, de, msgs) => { let r; for (const m of msgs) r = await post(de, m, P[bot]); return r; };
const equipeDesde = (bot, antes) => enviados.slice(antes).filter(x => x.body.to === EQUIPE[bot]).map(x => texto(x.body));
const pedidos = async (bot, de) => (await ctx(bot).st.pedidosDoDia(ctx(bot).st.hoje())).filter(p => p.telefone === de);
const painel = async (bot) => (await pn.GET(new Request(`https://bot.teste/painel/${FICTICIOS[bot].slug}`, { headers: { authorization: "Basic " + Buffer.from("x:" + SENHA[bot]).toString("base64") } }))).text();

// ---------- carga e registro ----------
test("os 3 modelos carregam sem erro no parser, nascem em teste e aparecem em listarBots() sem cliente", () => {
  assert.deepEqual(ERROS_BOTS, [], JSON.stringify(ERROS_BOTS));
  // só clientes ATIVOS do repositório contam: o cliente-modelo INATIVO (clientes/modelo-lanchonete) não liga o bot
  const lista = listarBots({ clientes: clientes.CLIENTES.filter(c => !Object.values(FICTICIOS).includes(c) && c.ativo !== false) });
  for (const id of MODELOS) {
    const b = lerBotDeArquivo(md(id), `ramos/${id}/instrucoes.md`);
    assert.equal(b.id, id); assert.equal(b.status, "teste"); assert.equal(b.versao, "0.1.0");
    assert.ok(BOTS.has(id), `${id} no registro`);
    const l = lista.find(x => x.id === id);
    assert.ok(l && l.valido, `${id} válido em listarBots`);
    assert.deepEqual(l.clientes, [], `${id} sem cliente ativo`);
    assert.equal(l.status, "teste");
    assert.ok(!fs.existsSync(path.join(RAIZ, "clientes", id)), `nenhuma pasta clientes/${id}`);
  }
  // nenhum cliente real do repositório aponta para os modelos
  // nenhum cliente ATIVO do repositório aponta para os modelos (o cliente-modelo existe, mas inativo)
  for (const c of clientes.CLIENTES) if (!Object.values(FICTICIOS).includes(c) && MODELOS.includes(c.bot)) assert.equal(c.ativo, false, `${c.slug} usa modelo e tem de estar inativo`);
  assert.equal(BOTS.get("lanchonete").atendimento, "entrega");
  assert.equal(BOTS.get("salao-barbearia").atendimento, "agendamento");
  assert.equal(BOTS.get("loja").atendimento, "solicitacao");
  assert.deepEqual(BOTS.get("lanchonete").sequencia, ["produto", "qtd", "mais", "g:observacao", "g:modo", "endereco", "pagamento", "troco", "nome", "confirmar"]);
  assert.deepEqual(BOTS.get("salao-barbearia").sequencia, ["produto", "mais", "g:preferencia", "g:profissional", "nome", "confirmar"]);
  assert.deepEqual(BOTS.get("loja").sequencia, ["g:categoria", "g:procura", "g:quantidade_aprox", "g:recebimento", "nome", "confirmar"]);
});

test("configs fictícias dos testes são válidas (o mesmo formato do exemplo em docs/ramos-modelos.md)", () => {
  for (const c of Object.values(FICTICIOS)) assert.deepEqual(clientes.validarCliente(c), [], c.slug);
});

test("LGPD e limites do WhatsApp: textos protegidos mantêm os marcadores e nenhum texto passa do limite", () => {
  for (const id of MODELOS) {
    const b = BOTS.get(id);
    for (const k of Object.keys(LGPD_OBRIGATORIO)) assert.deepEqual(problemasTexto(k, textoEfetivo(b, {}, k)), [], `${id}: ${k}`);
    assert.match(textoEfetivo(b, {}, "avisoPrivacidade"), /apagar meus dados/);
    assert.ok(b.mensagens.avisoPrivacidade, `${id} escreve o próprio aviso de privacidade`);
    // nada de CPF/documento/saúde sendo PEDIDO nas perguntas
    for (const e of b.etapas) if (e.pergunta) assert.doesNotMatch(e.pergunta, /\bCPF\b|documento|\bRG\b|cart[aã]o de cr|conta banc/i, `${id}: ${e.id}`);
    // todas as chaves (MD > padrão do tipo > motor) cabem no tipo de mensagem, com os marcadores no tamanho máximo
    for (const k of CHAVES_MENSAGEM) {
      const t = textoEfetivo(b, {}, k);
      assert.ok(tamanhoMaximo(t) <= LIMITES_WA[tipoDe(k)], `${id}: ${k} (${tamanhoMaximo(t)})`);
    }
    for (const e of b.etapas.filter(x => x.tipo)) {
      assert.ok(tamanhoMaximo(e.pergunta) <= (e.tipo === "escolha" ? LIMITES_WA.interativo : LIMITES_WA.texto), `${id}: ${e.id}`);
      for (const o of e.opcoes || []) assert.ok(o.length <= (e.opcoes.length <= 3 ? 20 : 24), `${id}: opção ${o}`);
      assert.ok(e.rotulo.length <= 24);
    }
    assert.deepEqual(problemasComposicao(b, {}), [], id);
  }
});

// ---------- lanchonete ----------
test("lanchonete ponta a ponta (entrega): cardápio da config, observação, entrega, pagamento com troco, nome, pedido e aviso à equipe", async () => {
  const bot = "lanchonete", de = novoCliente();
  let r = await post(de, T("oi"), P[bot]);
  assert.match(texto(r.cliente[0]), /^Olá! 🍔 Aqui é a Lanche Bom \(fictício\)\./);
  assert.deepEqual(opcoes(r.cliente[0]), ["X-burguer", "X-salada", "Batata frita (porção)", "Refrigerante lata", "Falar com atendente"], "itens vêm da config");
  assert.match(texto(r.cliente[1]), /^🔒 Guardamos seu nome, telefone, pedido e, se for entrega, o endereço por até 90 dias/);
  assert.match(texto(r.cliente[1]), /apagar meus dados/);

  r = await post(de, L("prod:xburguer"), P[bot]);
  assert.match(texto(r.cliente[0]), /\*X-burguer\* \(R\$ 25,00 cada\)/);
  r = await post(de, BT("q:2"), P[bot]);
  assert.match(texto(r.cliente[0]), /Quer mais algum item\?/);
  r = await post(de, BT("mais:nao"), P[bot]);
  assert.match(texto(r.cliente[0]), /^Alguma observação do pedido\? \(ex\.: sem cebola, ponto da carne\)/);
  assert.match(texto(r.cliente[0]), /Alergia ou restrição de saúde: não escreva aqui, escreva \*atendente\*/, "N-32: alergia não vai para a observação");
  r = await post(de, T("sem cebola"), P[bot]);
  assert.equal(texto(r.cliente[0]), "Vai ser entrega ou retirada no balcão?");
  assert.deepEqual(opcoes(r.cliente[0]), ["Entrega", "Retirada"]);
  r = await post(de, T("entrega"), P[bot]);                              // pelo texto da opção
  assert.match(texto(r.cliente[0]), /Se for \*entrega\*, escreva \*rua, número e bairro\*/);
  assert.match(texto(r.cliente[0]), /Atendemos: Centro e bairros vizinhos\./, "área da config");
  r = await post(de, T("Rua das Flores, 123, Centro, casa azul"), P[bot]);
  assert.match(texto(r.cliente[0]), /^Total: \*R\$ 50,00\*\.\nComo vai pagar\?/);
  assert.deepEqual(opcoes(r.cliente[0]), ["Pix", "Dinheiro", "Cartão (maquininha)"]);
  r = await post(de, BT("pag:dinheiro"), P[bot]);
  r = await post(de, T("40"), P[bot]);                                   // troco menor que o total
  assert.match(texto(r.cliente[0]), /O total é \*R\$ 50,00\*/);
  r = await post(de, T("100"), P[bot]);
  assert.match(texto(r.cliente[0]), /Posso usar \*Maria Teste\*\?/);
  r = await post(de, BT("nome:ok"), P[bot]);
  const resumo = texto(r.cliente[0]);
  assert.match(resumo, /^\*Confira o pedido:\*/);
  for (const l of ["2x X-burguer — R$ 50,00", "*Total: R$ 50,00*", "📍 Rua das Flores, 123, Centro, casa azul", "💳 Dinheiro · troco para R$ 100,00", "📝 Observações: sem cebola", "📝 Entrega ou retirada: Entrega", "👤 Maria Teste"]) assert.ok(resumo.includes(l), l);

  const antes = enviados.length;
  r = await post(de, BT("ok"), P[bot]);
  assert.match(texto(r.cliente[0]), /^✅ Pedido \*#1\* recebido! Tempo estimado: 40 a 60 min \(entrega\) ou 20 min \(retirada\)\./);
  const eq = equipeDesde(bot, antes);
  assert.equal(eq.length, 1, "aviso à equipe do cliente");
  for (const l of ["🍔 *NOVO PEDIDO #1*", "2x X-burguer", "• Observações: sem cebola", "• Entrega ou retirada: Entrega", `👤 Maria Teste · wa.me/${de}`, "📍 Rua das Flores, 123, Centro, casa azul", "levar troco para R$ 100,00"]) assert.ok(eq[0].includes(l), l);
  const [p] = await pedidos(bot, de);
  assert.equal(p.total, 50); assert.equal(p.endereco, "Rua das Flores, 123, Centro, casa azul"); assert.equal(p.pagamento, "dinheiro");
  assert.deepEqual(p.respostas.map(x => [x.id, x.valor]), [["observacao", "sem cebola"], ["modo", "Entrega"]]);
  const h = await painel(bot);
  assert.ok(h.includes(">Pronto / saiu</button>") && h.includes("entregue / retirado 0"), "rótulos do painel do MD");
});

test("lanchonete (retirada): 'retirar no balcão' no lugar do endereço; endereço curto é recusado; apagar meus dados", async () => {
  const bot = "lanchonete", de = novoCliente();
  await ir(bot, de, [T("oi"), L("prod:batata"), BT("q:1"), BT("mais:nao"), T("não")]);
  let r = await post(de, BT("esc:modo:1"), P[bot]);                      // Retirada
  r = await post(de, T("retirada"), P[bot]);                             // uma palavra: não vira endereço
  assert.match(texto(r.cliente[0]), /Se for retirar, escreva \*retirar no balcão\*/);
  assert.equal(await etapa(bot, de), "endereco");
  r = await post(de, T("retirar no balcão"), P[bot]);
  assert.match(texto(r.cliente[0]), /Total: \*R\$ 18,00\*/);
  r = await ir(bot, de, [BT("pag:pix"), T("João")]);
  assert.match(texto(r.cliente[0]), /📍 retirar no balcão/);
  assert.match(texto(r.cliente[0]), /📝 Entrega ou retirada: Retirada/);
  assert.match(texto(r.cliente[0]), /📝 Observações: não/);
  const antes = enviados.length;
  r = await post(de, BT("ok"), P[bot]);
  assert.match(texto(r.cliente[0]), /^✅ Pedido \*#2\* recebido!/);
  assert.equal(equipeDesde(bot, antes).length, 1);

  r = await post(de, T("apagar meus dados"), P[bot]);                   // LGPD: pergunta e, com pedido aberto, avisa o pendente
  assert.match(texto(r.cliente[0]), /tira seu nome, telefone e endereço/);
  r = await post(de, BT("apagar:sim"), P[bot]);
  const tudo = r.cliente.map(texto).join("\n");
  assert.match(tudo, /seus dados foram apagados/);
  assert.match(tudo, /#2 ainda precisa do seu nome, telefone e endereço \(se for entrega\)/);
});

test("lanchonete: reclamação e pedido especial chamam a equipe", async () => {
  const bot = "lanchonete";
  for (const frase of ["Reclamação!", "pedido especial", "quero fazer uma encomenda", "Tenho alergia", "sou alérgica"]) {
    const de = novoCliente();
    await post(de, T("oi"), P[bot]);
    const r = await post(de, T(frase), P[bot]);
    assert.equal(await etapa(bot, de), "humano", frase);
    assert.ok(r.todos.some(x => x.to === EQUIPE[bot] && /Cliente pediu atendente/.test(texto(x))), frase);
  }
});

test("lanchonete (BUG-43): gatilho do MD dentro de frase curta chama a equipe; texto longo que só cita não chama", async () => {
  const bot = "lanchonete";
  for (const frase of ["tenho alergia a camarão", "Quero fazer uma reclamação do lanche de ontem", "o pedido veio errado!!", "preciso falar com o gerente"]) {
    const de = novoCliente();
    await post(de, T("oi"), P[bot]);
    const r = await post(de, T(frase), P[bot]);
    assert.equal(await etapa(bot, de), "humano", frase);
    assert.ok(r.todos.some(x => x.to === EQUIPE[bot] && /Cliente pediu atendente/.test(texto(x))), frase);
  }
  // observação longa (mais de 60 caracteres) que cita "encomenda": segue o roteiro
  const de = novoCliente();
  for (const m of [T("oi"), L("prod:xburguer"), BT("q:1"), BT("mais:nao")]) await post(de, m, P[bot]);
  const obs = "sem cebola e capricha no molho, é para levar junto com a encomenda da vizinha de cima";
  const r = await post(de, T(obs), P[bot]);
  assert.notEqual(await etapa(bot, de), "humano");
  assert.ok(!r.todos.some(x => x.to === EQUIPE[bot]));
});

// ---------- salão / barbearia ----------
test("salão/barbearia ponta a ponta: serviços da config, preferência de dia (texto livre), nome e pedido de horário a confirmar", async () => {
  const bot = "salao-barbearia", de = novoCliente();
  let r = await post(de, T("oi"), P[bot]);
  assert.match(texto(r.cliente[0]), /^Olá! ✂️ Aqui é o Barbearia do Zé \(fictícia\)\./);
  assert.deepEqual(opcoes(r.cliente[0]), ["Corte masculino", "Barba", "Corte + barba", "Sobrancelha", "Falar com atendente"]);
  assert.match(texto(r.cliente[1]), /^🔒 Guardamos seu nome, telefone e os dados do seu pedido de horário/);
  assert.doesNotMatch(texto(r.cliente[1]), /endereço|entreg/);

  r = await post(de, T("cabelo"), P[bot]);                              // apelido da config; sem quantidade = 1
  assert.match(texto(r.cliente[0]), /• 1x Corte masculino — R\$ 35,00\n\nQuer mais algum serviço\?/);
  r = await post(de, BT("mais:sim"), P[bot]);
  r = await post(de, L("prod:sobrancelha"), P[bot]);
  r = await post(de, BT("mais:nao"), P[bot]);
  assert.match(texto(r.cliente[0]), /^📅 Qual dia e horário você prefere\?/);
  assert.match(texto(r.cliente[0]), /vamos confirmar o horário com você/);
  r = await post(de, T("sab"), P[bot]);                                  // min 4: erro próprio do MD
  assert.match(texto(r.cliente[0]), /^Escreva o dia e o horário que você prefere/);
  assert.equal(await etapa(bot, de), "g:preferencia");
  r = await post(de, T("sábado de manhã"), P[bot]);
  assert.match(texto(r.cliente[0]), /preferência de profissional/);
  r = await post(de, T("tanto faz"), P[bot]);
  assert.match(texto(r.cliente[0]), /^Qual o seu nome \(de quem está agendando\)\? Posso usar \*Maria Teste\*\?/, "N-32: nome do responsável");
  r = await post(de, BT("nome:ok"), P[bot]);
  const resumo = texto(r.cliente[0]);
  assert.match(resumo, /^\*Confira o pedido de horário \(a equipe ainda vai confirmar\):\*/);
  for (const l of ["1x Corte masculino — R$ 35,00", "1x Sobrancelha — R$ 15,00", "*Total: R$ 50,00*", "📝 Dia e horário: sábado de manhã", "📝 Profissional: tanto faz", "👤 Maria Teste"]) assert.ok(resumo.includes(l), l);
  assert.ok(!/📍|💳/.test(resumo), "sem endereço nem pagamento");

  const antes = enviados.length;
  r = await post(de, BT("ok"), P[bot]);
  const conf = texto(r.cliente[0]);
  assert.match(conf, /^✅ Pedido de horário \*#1\* registrado! Ainda NÃO está marcado: vamos confirmar o horário com você/);
  const eq = equipeDesde(bot, antes);
  assert.equal(eq.length, 1);
  for (const l of ["📅 *PEDIDO DE HORÁRIO #1* (confirmar com o cliente)", "• Dia e horário: sábado de manhã", "• Profissional: tanto faz", `👤 Maria Teste · wa.me/${de}`]) assert.ok(eq[0].includes(l), l);
  assert.ok(!/📍|💳/.test(eq[0]));
  const [p] = await pedidos(bot, de);
  assert.deepEqual(p.respostas.map(x => [x.id, x.valor]), [["preferencia", "sábado de manhã"], ["profissional", "tanto faz"]]);
  assert.ok(!("endereco" in p) && !("pagamento" in p));
  const h = await painel(bot);
  assert.ok(h.includes(">Horário confirmado</button>") && h.includes("atendido 0"));
});

test("salão/barbearia: remarcar e reclamação chamam a equipe", async () => {
  const bot = "salao-barbearia";
  for (const frase of ["quero remarcar", "Reclamação", "recepção", "estou grávida", "alergia"]) {
    const de = novoCliente();
    await post(de, T("oi"), P[bot]);
    await post(de, T(frase), P[bot]);
    assert.equal(await etapa(bot, de), "humano", frase);
  }
});

// ---------- loja ----------
test("loja ponta a ponta: categoria, o que procura, quantidade, entrega/retirada, nome e orçamento repassado ao vendedor", async () => {
  const bot = "loja", de = novoCliente();
  let r = await post(de, T("oi"), P[bot]);
  assert.match(texto(r.cliente[0]), /^Olá! 👋 Aqui é a Casa do Construtor \(fictícia\)\. Vou anotar/);
  assert.equal(r.cliente[0].interactive.type, "list");
  assert.deepEqual(opcoes(r.cliente[0]), ["Construção (básico)", "Elétrica", "Hidráulica", "Tintas", "Ferramentas", "Utilidades", "Outro"]);
  assert.match(texto(r.cliente[1]), /^🔒 Guardamos seu nome, telefone e os dados do seu pedido de orçamento/);

  r = await post(de, L("esc:categoria:3"), P[bot]);                      // Tintas
  assert.match(texto(r.cliente[0]), /^🧱 Descreva o produto/);
  r = await post(de, T("ab"), P[bot]);
  assert.match(texto(r.cliente[0]), /^Escreva um pouco mais sobre o produto/);
  r = await post(de, T("Tinta acrílica branca fosca 18 L"), P[bot]);
  assert.match(texto(r.cliente[0]), /quantidade aproximada/);
  r = await post(de, T("2 latas"), P[bot]);
  assert.deepEqual(opcoes(r.cliente[0]), ["Entrega", "Retirar na loja", "Ainda não sei"]);
  assert.match(texto(r.cliente[0]), /O vendedor informa o frete/);
  r = await post(de, BT("esc:recebimento:1"), P[bot]);
  r = await post(de, BT("nome:ok"), P[bot]);
  const resumo = texto(r.cliente[0]);
  for (const l of ["📝 Categoria: Tintas", "📝 Produto: Tinta acrílica branca fosca 18 L", "📝 Quantidade: 2 latas", "📝 Entrega/retirada: Retirar na loja", "👤 Maria Teste"]) assert.ok(resumo.includes(l), l);
  assert.ok(!/R\$|Total/.test(resumo), "sem preço automático");

  const antes = enviados.length;
  r = await post(de, BT("ok"), P[bot]);
  assert.match(texto(r.cliente[0]), /^✅ Pedido de orçamento \*#1\* registrado! Um vendedor responde por aqui com preço, disponibilidade e frete/);
  const eq = equipeDesde(bot, antes);
  assert.equal(eq.length, 1, "repassado ao vendedor (equipe do cliente)");
  assert.match(eq[0], /^📋 \*PEDIDO DE ORÇAMENTO #1\*/);
  for (const l of ["• Produto: Tinta acrílica branca fosca 18 L", "• Quantidade: 2 latas", `👤 Maria Teste · wa.me/${de}`]) assert.ok(eq[0].includes(l), l);
  assert.ok(!/R\$|Total|📍|💳/.test(eq[0]));
  const [p] = await pedidos(bot, de);
  assert.equal(p.tipo, "solicitacao");
  assert.equal(await etapa(bot, de), "fim");
  const h = await painel(bot);
  assert.ok(h.includes(">Em atendimento</button>") && h.includes("• Produto: Tinta acrílica branca fosca 18 L"));
});

test("loja: garantia, troca e 'vendedor' chamam a equipe; 'pessoa' também", async () => {
  const bot = "loja";
  for (const frase of ["garantia", "Quero trocar", "vendedor", "quero falar com um vendedor", "pessoa"]) {
    const de = novoCliente();
    await post(de, T("oi"), P[bot]);
    await post(de, T(frase), P[bot]);
    assert.equal(await etapa(bot, de), "humano", frase);
  }
});

// ---------- N-32 (seguranca-bots, docs/seguranca.md §9.3) ----------
test("N-32: saúde vai para humano sem ser anotada, nome de quem agenda, nada de CPF/documento/cartão/banco no chat", () => {
  const proib = (id) => BOTS.get(id).proibido.join("\n");
  for (const id of MODELOS) assert.match(proib(id), /CPF.*documento.*dados de cartão.*dados bancários/s, `${id}: Proibido veta CPF, documento, cartão e banco`);
  assert.match(proib("loja"), /nem o bot nem o roteiro pedem.*ele trata fora do bot/s);
  assert.match(proib("lanchonete"), /alergia.*repassar para uma pessoa da equipe, sem gravar no pedido/s);
  assert.doesNotMatch(BOTS.get("lanchonete").etapas.find(e => e.id === "observacao").pergunta, /\(ex\.:[^)]*alerg/i, "alergia não é exemplo de observação");
  assert.match(proib("salao-barbearia"), /não pedimos informação de saúde; se precisar, fale com a equipe/);
  assert.match(proib("salao-barbearia"), /Não prometer "não registrar"/);
  assert.match(proib("salao-barbearia"), /nome de quem agenda \(o responsável\)/);
  assert.doesNotMatch(BOTS.get("salao-barbearia").mensagens.avisoPrivacidade, /não registr/i);
  assert.match(BOTS.get("salao-barbearia").mensagens.avisoPrivacidade, /não pedimos documento nem informação de saúde; se precisar, fale com a equipe/i);
  assert.match(BOTS.get("salao-barbearia").mensagens.perguntaNome, /de quem está agendando/);
  assert.doesNotMatch(Object.values(BOTS.get("salao-barbearia").mensagens).join("\n"), /quem vai ser atendido/);
});

// ---------- tudo o que saiu neste arquivo cabe no WhatsApp ----------
test("nenhuma mensagem enviada nas conversas acima passa dos limites do WhatsApp", () => {
  assert.ok(enviados.length > 40);
  for (const { body: b } of enviados) {
    if (b.type === "text") assert.ok(b.text.body.length <= LIMITES_WA.texto);
    if (b.type !== "interactive") continue;
    const i = b.interactive;
    assert.ok(i.body.text.length <= LIMITES_WA.interativo, i.body.text.slice(0, 60));
    for (const x of i.action?.buttons || []) assert.ok(x.reply.title.length <= 20, x.reply.title);
    if (i.action?.button) assert.ok(i.action.button.length <= 20);
    for (const s of i.action?.sections || []) {
      assert.ok(!s.title || s.title.length <= 24, s.title);
      for (const row of s.rows) { assert.ok(row.title.length <= 24, row.title); assert.ok(!row.description || row.description.length <= 72); }
    }
  }
});

// ---------- como ativar: o npm run novo-cliente gera config válida para cada modelo (numa cópia, fora do repositório) ----------
test("npm run novo-cliente -- <slug> --bot <modelo> gera config válida, ativo: false, com só os blocos que o bot usa", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ramos-modelos-"));
  try {
    fs.cpSync(path.join(RAIZ, "clientes", "_modelo"), path.join(tmp, "clientes", "_modelo"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "clientes", "index.js"), "// novo-cliente: imports acima desta linha\nexport default [\n  // novo-cliente: itens acima desta linha\n];\n");
    for (const id of MODELOS) fs.cpSync(path.join(RAIZ, "ramos", id), path.join(tmp, "ramos", id), { recursive: true });
    const esperado = { lanchonete: { produtos: true, pagamentos: true, entrega: true }, "salao-barbearia": { produtos: true, pagamentos: false, entrega: true }, loja: { produtos: false, pagamentos: false, entrega: false } };
    for (const id of MODELOS) {
      const slug = `teste-${id}`;
      const r = spawnSync(process.execPath, [path.join(RAIZ, "scripts", "novo-cliente.mjs"), slug, "--bot", id, "Negócio Fictício", "--raiz", tmp], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const c = (await import(pathToFileURL(path.join(tmp, "clientes", slug, "config.js")).href)).default;
      assert.equal(c.ativo, false); assert.equal(c.status, "teste"); assert.equal(c.bot, id);
      for (const [bloco, tem] of Object.entries(esperado[id])) assert.equal(bloco in c, tem, `${id}: bloco ${bloco}`);
      assert.deepEqual(clientes.validarCliente(c), [], id);
    }
    assert.ok(!fs.existsSync(path.join(RAIZ, "clientes", "teste-lanchonete")), "nada criado no repositório");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("os exemplos de config FICTÍCIA de docs/ramos-modelos.md são válidos e nascem desligados", async () => {
  const doc = fs.readFileSync(path.join(RAIZ, "..", "..", "docs", "ramos-modelos.md"), "utf8");
  const blocos = doc.split("```js\n").slice(1).map(b => b.split("\n```")[0]);
  assert.equal(blocos.length, 3);
  const bots = [];
  for (const b of blocos) {
    const c = (await import("data:text/javascript;base64," + Buffer.from(b).toString("base64"))).default;
    assert.equal(c.ativo, false, c.slug); assert.equal(c.status, "teste");
    assert.deepEqual(clientes.validarCliente(c), [], c.slug);
    assert.ok(!fs.existsSync(path.join(RAIZ, "clientes", c.slug)), `nada em clientes/${c.slug}`);
    bots.push(c.bot);
  }
  assert.deepEqual(bots, MODELOS);
});

test("o MD de cada modelo é lido do arquivo do repositório (sem cópia no teste)", () => {
  for (const id of MODELOS) assert.doesNotThrow(() => lerInstrucoes(fs.readFileSync(md(id), "utf8"), { arquivo: id }));
});
