// Rodada final (2026-12-06): parser do MD sem retrocesso e com limites (N-17), Object.hasOwn (N-26), marcadores (BUG-22),
// chave com acento (BUG-25), limites do WhatsApp (BUG-29) e tipo de atendimento no cabeçalho (BUG-23/24).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fluxo, cfg, clientes } from "./ajuda.mjs";
import { lerInstrucoes, ErroInstrucoes, MAX_ARQUIVO, MAX_LINHA } from "../lib/instrucoes.js";
import { TEXTOS_PADRAO, PADROES_ATENDIMENTO, problemasTexto } from "../lib/textos.js";
import { registrarBot } from "../lib/bots.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MD_GAS = fs.readFileSync(path.join(RAIZ, "ramos", "gas-agua", "instrucoes.md"), "utf8");
const MIN = `---
id: minimo
nome: Mínimo
ramo: Teste
versao: 1.0.0
status: teste
---
## Tom
Curto.
## Mensagens
- saudacao: Oi da {loja}!
## Triagem
- motivo (escolha): Qual o motivo?
  opcoes: A | B
- confirmar
## Dados obrigatórios
- motivo
## Repasse para humano
- palavras: atendente
- escolhas: motivo = B
## Proibido
- Nada de promessas.
`;
const erro = (md) => { try { lerInstrucoes(md, { arquivo: "x.md" }); } catch (err) { assert.ok(err instanceof ErroInstrucoes, String(err)); return err.message; } assert.fail("o MD inválido foi aceito"); };
const cronometrar = (fn) => { const t0 = performance.now(); try { fn(); } catch { /* recusa também vale */ } return performance.now() - t0; };

// ---------- N-17 ----------
test("N-17: linha patológica (20 mil espaços no título) é recusada em menos de 100 ms, com erro claro", () => {
  const ruim = MIN.replace("## Tom", "## Tom" + " ".repeat(20000) + "x");
  let msg;
  const ms = cronometrar(() => { msg = erro(ruim); });
  assert.ok(ms < 100, `levou ${ms.toFixed(1)} ms`);
  assert.match(msg, /^x\.md \(linha 8\): linha longa demais \(20007 caracteres; limite 2000\)/);
  // outras linhas patológicas dentro do limite de 2000 caracteres: tudo por operação de string, sem retrocesso
  const casos = [
    MIN.replace("## Tom", "## Tom" + " ".repeat(1990) + "x"), // o caso cúbico da regex antiga (~1 s com 2000 espaços)
    MIN.replace("## Tom", "## Tom" + " ".repeat(1990) + "#"),
    MIN.replace("## Tom", "##" + " ".repeat(1990) + "x"),
    MIN.replace("- Nada de promessas.", "- a" + " ".repeat(1990) + "b"),
    MIN.replace("- motivo (escolha)", "- motivo" + " ".repeat(1900) + "x (escolha)"),
    MIN.replace("- escolhas: motivo = B", "- escolhas: motivo = B" + " ".repeat(1900) + "y"),
    MIN.replace("Curto.", "a" + " ".repeat(1990) + "b"),
    MIN.replace("Curto.", "<!--" + "<!--".repeat(490)),
  ];
  for (const [i, md] of casos.entries()) { const t = cronometrar(() => lerInstrucoes(md)); assert.ok(t < 100, `caso ${i}: ${t.toFixed(1)} ms`); }
});

test("N-17: arquivo acima de 64 KB e linha acima de 2000 caracteres são recusados antes de qualquer leitura", () => {
  assert.equal(MAX_ARQUIVO, 64 * 1024); assert.equal(MAX_LINHA, 2000);
  const grande = MIN + ("Parágrafo explicativo de enchimento.\n").repeat(2000);
  assert.match(erro(grande), /^x\.md: arquivo grande demais \(\d+ KB; limite 64 KB\)/);
  assert.match(erro(MIN.replace("Curto.", "x".repeat(2001))), /\(linha 9\): linha longa demais \(2001 caracteres; limite 2000\)/);
  assert.doesNotThrow(() => lerInstrucoes(MIN.replace("Curto.", "x".repeat(2000))), "2000 ainda vale");
  // os bots reais cabem com folga
  assert.ok(Buffer.byteLength(MD_GAS) < MAX_ARQUIVO / 4);
  // o título continua aceitando "## Título ##" e espaços no fim (leitura por string)
  assert.equal(lerInstrucoes(MIN.replace("## Tom", "## Tom ##   ")).tom, "Curto.");
});

// ---------- N-26 ----------
test("N-26: nomes do protótipo (constructor, __proto__, toString) são recusados como desconhecidos", () => {
  assert.match(erro(MIN.replace("- motivo (escolha)", "- constructor: texto\n- motivo (escolha)")), /etapa desconhecida "constructor"/);
  assert.match(erro(MIN.replace("## Proibido", "## Validações\n- toString: 5\n## Proibido")), /validação desconhecida "toString"/);
  assert.match(erro(MIN.replace("## Proibido", "## Validações\n- __proto__: 5\n## Proibido")), /validação desconhecida "__proto__"/);
  assert.match(erro(MIN.replace("## Tom", "## constructor\n## Tom")), /seção desconhecida "## constructor"/);
  assert.match(erro(MIN.replace("- saudacao:", "- constructor:")), /chave de mensagem desconhecida "constructor"/);
  assert.match(erro(MIN.replace("## Dados obrigatórios\n- motivo", "## Dados obrigatórios\n- motivo\n- constructor")), /dado desconhecido "constructor"/);
  assert.match(erro(MIN.replace("- confirmar", "- nome\n  __proto__: x\n- confirmar")), /atributo "__proto__" não existe na etapa "nome"/);
  // config do cliente: textos e limites também
  const erros = (extra) => clientes.validarCliente({ ...cfg, ...extra });
  assert.ok(erros({ textos: JSON.parse('{"constructor":"x"}') }).some(e => /textos\.constructor: chave de mensagem desconhecida/.test(e)));
  assert.ok(erros({ textos: JSON.parse('{"__proto__":"x"}') }).some(e => /textos\.__proto__: chave de mensagem desconhecida/.test(e)));
  assert.ok(erros({ limites: JSON.parse('{"toString":5}') }).some(e => /limites\.toString/.test(e)));
});

// ---------- BUG-22 / BUG-25 ----------
test("BUG-22: marcador desconhecido = erro com os marcadores válidos daquela chave", () => {
  assert.match(erro(MIN.replace("Oi da {loja}!", "Olá {cliente}, aqui é a {loja}")), /\(linha 11\): marcador desconhecido \{cliente\} em "saudacao" \(válidos aqui: \{loja\}\)/);
  assert.match(erro(MIN.replace("Oi da {loja}!", "Oi da {Loja} {n}")), /marcador desconhecido \{Loja\} \{n\} em "saudacao"/);
  assert.match(erro(MIN.replace("Qual o motivo?", "Qual o motivo, {produto}?")), /marcador desconhecido \{produto\} em "motivo" \(válidos aqui: \{loja\}\)/);
  assert.match(erro(MIN.replace("- saudacao: Oi da {loja}!", "- confirmacao: Pedido {n} ok {previsao} {total}")), /marcador desconhecido \{total\} em "confirmacao" \(válidos aqui: \{loja\} \{n\} \{previsao\}\)/);
  assert.match(erro(MD_GAS.replace("Quantos? Toque", "Quantos {itens}? Toque")), /marcador desconhecido \{itens\} em "perguntaQtd" \(válidos aqui: \{loja\} \{produto\} \{preco\}\)/);
  // os marcadores válidos passam (e todo texto padrão do motor e dos tipos de atendimento obedece às próprias regras)
  assert.doesNotThrow(() => lerInstrucoes(MIN.replace("Oi da {loja}!", "Oi da {loja}! {loja}")));
  for (const [k, v] of Object.entries(TEXTOS_PADRAO)) assert.deepEqual(problemasTexto(k, v, k === "tituloResumo" ? { limite: 200 } : undefined), [], k);
  for (const [tipo, t] of Object.entries(PADROES_ATENDIMENTO)) for (const [k, v] of Object.entries(t)) assert.deepEqual(problemasTexto(k, v), [], `${tipo}.${k}`);
  // config do cliente: a mesma regra
  assert.ok(clientes.validarCliente({ ...cfg, textos: { saudacao: "Oi {cliente}" } }).some(e => /textos\.saudacao: marcador desconhecido \{cliente\}/.test(e)));
});

test("BUG-25: chave com acento = 'chave inválida: use sem acento' (Mensagens, Triagem, Dados, Validações, cabeçalho)", () => {
  assert.match(erro(MIN.replace("- saudacao:", "- saudação:")), /\(linha 11\): chave inválida "saudação": use sem acento \(ex\.: saudacao\)/);
  assert.match(erro(MIN.replace("- motivo (escolha): Qual o motivo?", "- serviço (escolha): Qual o motivo?")), /chave inválida "serviço": use sem acento \(ex\.: servico\)/);
  assert.match(erro(MIN.replace("## Proibido", "## Validações\n- endereço.max: 5\n## Proibido")), /chave inválida "endereço\.max": use sem acento \(ex\.: endereco\.max\)/);
  assert.match(erro(MIN.replace("ramo: Teste", "ramo: Teste\nversão: 1")), /chave inválida "versão": use sem acento \(ex\.: versao\)/);
  // a mesma linha sem o "- " continua "fora do formato" (item esquecido), também com acento
  assert.match(erro(MIN.replace("- saudacao: Oi da {loja}!", "saudação: Oi")), /linha fora do formato/);
});

// ---------- BUG-29 ----------
test("BUG-29: texto acima do limite do WhatsApp para o tipo (1024 botões/lista, 4096 texto) é recusado, contando os marcadores", () => {
  // pergunta de escolha (vira botões/lista) com 1100 caracteres
  assert.match(erro(MIN.replace("Qual o motivo?", "Q".repeat(1100))), /"motivo" pode chegar a 1100 caracteres e passa do limite de 1024 do WhatsApp para botões\/lista/);
  // a mesma pergunta como texto livre (pergunta) cabe
  assert.doesNotThrow(() => lerInstrucoes(MIN.replace("- motivo (escolha): Qual o motivo?\n  opcoes: A | B", "- motivo (pergunta): " + "Q".repeat(1100)).replace("- escolhas: motivo = B\n", "")));
  // texto (4096): 300 {loja} = 1800 caracteres escritos, mas até 18000 depois de trocar o nome do cliente (60 cada)
  assert.match(erro(MIN.replace("- saudacao: Oi da {loja}!", "- cancelado: " + "{loja}".repeat(300))), /"cancelado" pode chegar a 18000 caracteres e passa do limite de 4096 do WhatsApp para texto/);
  // mensagem montada: saudação + aviso de fechado + 1ª pergunta passam de 1024 juntas
  assert.match(erro(MIN.replace("Oi da {loja}!", "O".repeat(900))), /a 1ª mensagem \(saudacao \+ aviso de fechado\/devolvido \+ pergunta da 1ª etapa\) pode chegar a \d+ caracteres e passa do limite de 1024/);
  // título do resumo com margem documentada (200)
  assert.match(erro(MIN.replace("- confirmar", "- confirmar: " + "T".repeat(201))), /"tituloResumo" pode chegar a 201 caracteres e passa do limite de 200/);
  // config do cliente: texto longo recusado (antes era cortado em silêncio no envio)
  assert.ok(clientes.validarCliente({ ...cfg, textos: { naoEntendi: "x".repeat(5000) } }).some(e => /textos\.naoEntendi: "naoEntendi" pode chegar a 5000/.test(e)));
  assert.ok(clientes.validarCliente({ ...cfg, textos: { saudacao: "x".repeat(900) } }).some(e => /textos: a 1ª mensagem/.test(e)));
  assert.ok(clientes.validarCliente({ ...cfg, nome: "N".repeat(61) }).some(e => /nome: até 60/.test(e)));
});

test("BUG-29: 'mais algum produto?' com muitos itens resume a lista para caber em 1024", () => {
  const produtos = Array.from({ length: 30 }, (_, i) => ({ id: "p" + i, nome: `Produto de nome bem comprido número ${i} xx`, preco: 10 }));
  const c = { ...cfg, produtos };
  const s = { etapa: "qtd", atual: "p29", itens: produtos.slice(0, 29).map(p => ({ id: p.id, qtd: 2 })) };
  const r = fluxo.passo(s, { de: "1", texto: "3" }, c);
  assert.equal(r.sessao.etapa, "mais");
  const m = r.respostas[0];
  assert.equal(m.tipo, "botoes");
  assert.ok(m.texto.length <= 1024, `${m.texto.length}`);
  assert.match(m.texto, /• 61 itens de 30 produtos — R\$ 610,00\n\nQuer mais algum produto\?/);
  // poucos itens: a lista completa, como antes
  const r2 = fluxo.passo({ etapa: "qtd", atual: "p0", itens: [] }, { de: "1", texto: "2" }, c);
  assert.match(r2.respostas[0].texto, /• 2x Produto de nome bem comprido número 0 xx — R\$ 20,00/);
});

// ---------- BUG-23 / BUG-24: atendimento no cabeçalho ----------
test("BUG-23/24: 'atendimento:' no cabeçalho; padrão deduzido; 'entrega' exige endereço; valor inválido = erro", () => {
  assert.equal(lerInstrucoes(MIN).atendimento, "solicitacao", "sem produto nem endereço = solicitacao");
  assert.equal(lerInstrucoes(MD_GAS).atendimento, "entrega");
  assert.equal(lerInstrucoes(MIN.replace("status: teste", "status: teste\natendimento: agendamento")).atendimento, "agendamento");
  assert.match(erro(MIN.replace("status: teste", "status: teste\natendimento: delivery")), /atendimento "delivery" inválido \(use entrega, retirada, agendamento, solicitacao\)/);
  assert.match(erro(MIN.replace("status: teste", "status: teste\natendimento: entrega")), /atendimento "entrega" precisa da etapa "endereco"/);
  // pedido sem endereço = retirada (textos sem "entrega")
  const ret = lerInstrucoes(MD_GAS.replace("atendimento: entrega\n", "").replace(/^4\. endereco:.*\n5\. referencia:.*\n/m, "").replace("- endereco: Falta o endereço de entrega.\n", "").replace("8. nome: Para quem é a entrega? Escreva o nome de quem vai receber.", "8. nome: Qual o seu nome?").replace("com_perfil: Para quem é a entrega? Posso", "com_perfil: Posso"));
  assert.equal(ret.atendimento, "retirada");
  // os padrões de cada tipo: LGPD e status sem "entrega"/"endereço" fora do tipo entrega
  for (const tipo of ["retirada", "agendamento", "solicitacao"]) {
    const t = PADROES_ATENDIMENTO[tipo];
    for (const k of ["avisoPrivacidade", "apagarPergunta", "apagarFeito", "apagarPendente", "statusSaiu", "statusEntregue", "painelSaiu", "painelEntregue"]) {
      assert.ok(t[k], `${tipo}.${k}`);
      assert.doesNotMatch(t[k], /entreg|endere/i, `${tipo}.${k}`);
    }
  }
  assert.match(PADROES_ATENDIMENTO.solicitacao.avisoPrivacidade, /os dados do seu atendimento/);
  // o _modelo declara o tipo
  assert.match(fs.readFileSync(path.join(RAIZ, "ramos", "_modelo", "instrucoes.md"), "utf8"), /^atendimento: solicitacao$/m);
  registrarBot(lerInstrucoes(MIN.replace("id: minimo", "id: minimo-reg")));
});
