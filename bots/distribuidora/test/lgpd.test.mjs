import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pn, cfg, store, diag, clientes, novoCliente, post, conversa, irAte, pedidosDe, texto, opcoes, T, BT, L } from "./ajuda.mjs";
import { lerInstrucoes } from "../lib/instrucoes.js";

const AUTH = { authorization: "Basic " + Buffer.from("x:s3nha").toString("base64") };
const AVISO = /🔒 Para entregar, guardamos seu nome, telefone, endereço e pedido por até 90 dias.*apagar meus dados/s;

test("N-18: aviso de privacidade em mensagem PRÓPRIA, só na primeira mensagem do contato", async () => {
  const de = novoCliente();
  let r = await post(de, T("oi"));
  assert.equal(r.cliente.length, 2, "menu + aviso");
  assert.match(texto(r.cliente[0]), /^Olá! 👋 Aqui é a Distribuidora \(teste\)\.\nO que você precisa hoje\?/);
  assert.doesNotMatch(texto(r.cliente[0]), /🔒/, "o aviso não divide o corpo de 1024 da lista");
  assert.ok(opcoes(r.cliente[0]).includes("Gás P13 (13 kg)"));
  assert.equal(r.cliente[1].type, "text");
  assert.match(texto(r.cliente[1]), AVISO);
  r = await post(de, T("menu"));
  assert.ok(!r.cliente.some(m => /🔒/.test(texto(m))));
  // primeira mensagem = atendente: o aviso vai depois, também em mensagem própria
  const de2 = novoCliente();
  r = await post(de2, T("atendente"));
  assert.match(texto(r.cliente[0]), /Avisei a nossa equipe/);
  assert.match(texto(r.cliente[1]), AVISO);
});

test("N-18: saudação longa não corta nem esconde o aviso (antes ficava fora do corte de 1024)", async () => {
  cfg.textos.saudacao = "Olá! " + "x".repeat(700) + " {loja}";
  try {
    assert.deepEqual(clientes.validarCliente(cfg), []);
    const r = await post(novoCliente(), T("oi"));
    const aviso = r.cliente.find(m => /🔒/.test(texto(m)));
    assert.ok(aviso, "aviso enviado");
    assert.match(texto(aviso), AVISO);
    assert.ok(texto(r.cliente[0]).length <= 1024);
  } finally { delete cfg.textos.saudacao; }
});

test("N-18: aviso e apagar* só podem ser reescritos mantendo os marcadores obrigatórios", async () => {
  cfg.privacidade = { contato: "a gerência", link: "https://exemplo.invalid/privacidade" };
  try {
    let r = await post(novoCliente(), T("oi"));
    assert.match(texto(r.cliente[1]), /apagar meus dados\* ou fale com a gerência\. Política: https:\/\/exemplo\.invalid\/privacidade/);
    // reescrita válida: mantém {dias}, {contato}, {link} e "apagar meus dados"
    cfg.textos.avisoPrivacidade = "🔒 Aviso da {loja}: guardamos seus dados por {dias} dias. Para apagar, escreva *apagar meus dados*{contato}.{link}";
    assert.deepEqual(clientes.validarCliente(cfg), []);
    r = await post(novoCliente(), T("oi"));
    assert.match(texto(r.cliente[1]), /Aviso da Distribuidora \(teste\): guardamos seus dados por 90 dias\. .* ou fale com a gerência\. Política: /);
    // reescrita que tira o conteúdo obrigatório: cliente recusado (fica fora do ar, o erro aparece no npm test e no admin)
    for (const [k, v, falta] of [
      ["avisoPrivacidade", "Aviso próprio da {loja}.", /falta: \{dias\}, \{contato\}, \{link\}, "apagar meus dados"/],
      ["avisoPrivacidade", "Guardamos por {dias} dias. Para apagar, escreva *apagar meus dados*.", /falta: \{contato\}, \{link\}/],
      ["apagarFeito", "Tudo certo!", /falta: \{n\}, "apagad"/],
      ["apagarPendente", "Aguarde.", /falta: \{pedidos\}, "apagad"/],
      ["apagarPergunta", "Tem certeza?", /falta: "apagar"/],
      ["apagarDesistiu", "Ok.", /falta: "nada foi apagado"/],
    ]) {
      cfg.textos = { [k]: v };
      const erros = clientes.validarCliente(cfg);
      assert.ok(erros.some(e => e.includes(`textos.${k}`) && /texto de LGPD/.test(e) && falta.test(e)), `${k}: ${erros}`);
      assert.equal(clientes.clientePorSlug("distribuidora-teste"), null, "cliente com texto de LGPD inválido fica fora");
    }
    // no MD do bot vale a mesma regra
    const md = fs.readFileSync(new URL("../ramos/gas-agua/instrucoes.md", import.meta.url), "utf8");
    assert.throws(() => lerInstrucoes(md.replace("- saudacao:", "- avisoPrivacidade: Aviso curto da {loja}.\n- saudacao:"), { arquivo: "g.md" }), /linha \d+\): "avisoPrivacidade" é texto de LGPD/);
    assert.doesNotThrow(() => lerInstrucoes(md.replace("- saudacao:", "- avisoPrivacidade: Guardamos por {dias} dias. Para apagar: *apagar meus dados*{contato}.{link}\n- saudacao:"), { arquivo: "g.md" }));
  } finally { cfg.privacidade = { contato: "", link: "" }; cfg.textos = {}; }
});

test("'apagar meus dados': pergunta, apaga sessão e anonimiza os pedidos do contato (só dele)", async () => {
  const de = novoCliente(), outro = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  await irAte(outro, "confirmar"); await post(outro, BT("ok"));
  await conversa(de, [T("oi"), L("prod:gas13")]);                 // pedido em andamento
  const [p1, p2] = await pedidosDe(de);
  assert.ok(p1 && p2);
  for (const p of [p1, p2]) await store.salvarPedido({ ...p, status: "entregue" }); // concluídos (em aberto: BUG-06, teste próprio)

  let r = await post(de, T("Quero apagar meus dados"));
  assert.match(texto(r.cliente[0]), /Quer mesmo apagar seus dados\?/);
  assert.deepEqual(opcoes(r.cliente[0]), ["Sim, apagar", "Não"]);
  r = await post(de, BT("apagar:sim"));
  assert.equal(r.cliente.length, 1);
  assert.match(texto(r.cliente[0]), /seus dados foram apagados.*2 pedido\(s\)/s);
  assert.equal(await store.getSessao(de), null);

  for (const n of [p1.n, p2.n]) {
    const p = await store.getPedido(n);
    assert.equal(p.telefone, ""); assert.equal(p.nomeCliente, ""); assert.equal(p.endereco, ""); assert.equal(p.referencia, "");
    assert.equal(p.mapa, ""); assert.equal(p.local, null); assert.equal(p.troco, "");
    assert.ok(p.anonimizadoEm);
    assert.deepEqual(p.itens, [{ id: "gas13", qtd: 2, nome: "Gás P13 (13 kg)", preco: 110 }]); assert.equal(p.total, 220); assert.equal(p.status, "entregue");
  }
  assert.equal((await pedidosDe(outro))[0].nomeCliente, "Maria Teste", "pedido de outro contato intacto");
  assert.ok(!diag.chaves().some(k => k.includes(de)), "nenhuma chave com o telefone sobra");

  const h = await (await pn.GET(new Request("https://bot.teste/painel/distribuidora-teste", { headers: AUTH }))).text();
  assert.ok(h.includes("Dados pessoais apagados a pedido do cliente"));
  assert.ok(!h.includes(`wa.me/${de}`));

  r = await post(de, T("oi"));
  assert.match(texto(r.cliente.at(-1)), AVISO, "volta a ser contato novo");
});

test("'apagar meus dados' + 'não' não apaga; funciona também com atendente", async () => {
  let de = novoCliente();
  await irAte(de, "confirmar"); await post(de, BT("ok"));
  await post(de, T("apagar meus dados"));
  let r = await post(de, T("não"));
  assert.match(texto(r.cliente[0]), /nada foi apagado/);
  assert.equal((await pedidosDe(de))[0].nomeCliente, "Maria Teste");

  de = novoCliente();
  await post(de, T("oi")); await post(de, T("atendente"));
  r = await post(de, T("excluir meus dados"));
  assert.match(texto(r.cliente[0]), /Quer mesmo apagar/);
  r = await post(de, T("sim"));
  assert.match(texto(r.cliente[0]), /0 pedido\(s\)/);
  assert.equal(await store.getSessao(de), null);
});

test("retenção: pedido com prazo contado da criação (status não renova); sessão 2 h; ids 7 dias", async () => {
  const cmds = [];
  diag.aoComando = (c, ...a) => cmds.push([c, ...a]);
  let ped;
  try {
    ped = await store.novoPedido({ telefone: "5588900002222", nomeCliente: "X", itens: [{ id: "gas13", qtd: 1 }], total: 110, pagamento: "pix" });
    await store.salvarPedido({ ...ped, criadoEm: new Date(Date.now() - 10 * 86400e3).toISOString() });
    await store.setSessao("5588900002222", { etapa: "produto", itens: [] });
    await store.primeiraVez("wamid.ret");
  } finally { diag.aoComando = null; }
  const ex = (pred) => Number(cmds.find(pred)?.at(-1));
  assert.equal(ex(c => c[0] === "SET" && c[1].endsWith(`:p:${ped.n}`)), 90 * 86400);
  const renovado = cmds.filter(c => c[0] === "SET" && c[1].endsWith(`:p:${ped.n}`))[1];
  assert.ok(Math.abs(Number(renovado.at(-1)) - 80 * 86400) < 5, "salvar não renova os 90 dias");
  assert.equal(ex(c => c[0] === "EXPIRE" && c[1].endsWith(":c:5588900002222:p")), 90 * 86400, "índice por contato com o mesmo prazo");
  assert.equal(ex(c => c[0] === "SET" && c[1].endsWith(":s:5588900002222")), 7200);
  assert.equal(ex(c => c[0] === "SET" && c[1].endsWith(":m:wamid.ret")), 7 * 86400);
});
