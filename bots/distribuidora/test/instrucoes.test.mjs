// Instruções do bot em Markdown (ramos/<id>/instrucoes.md): parser, bots do repositório, distribuidora vinda do MD,
// sobrescrita pela config do cliente e os scripts novo-bot / novo-cliente.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fluxo, clientes, cfg, store, novoCliente, post, conversa, irAte, texto, opcoes, T, BT, L } from "./ajuda.mjs";
import { lerInstrucoes, ErroInstrucoes, CHAVES_MENSAGEM } from "../lib/instrucoes.js";
import { BOTS, ERROS_BOTS, registrarBot, carregarRamos, lerBotDeArquivo, mensagem } from "../lib/bots.js";
import { TEXTOS_PADRAO } from "../lib/textos.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MD_GAS = fs.readFileSync(path.join(RAIZ, "ramos", "gas-agua", "instrucoes.md"), "utf8");
const MINIMO = `---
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
- motivo (pergunta): Qual o motivo?
- confirmar
## Dados obrigatórios
- motivo
## Repasse para humano
- palavras: atendente
## Proibido
- Nada de promessas.
`;
const erro = (md) => { try { lerInstrucoes(md, { arquivo: "x.md" }); } catch (err) { assert.ok(err instanceof ErroInstrucoes); return err.message; } assert.fail("o MD inválido foi aceito"); };

test("parser: MD válido vira a estrutura que o fluxo usa", () => {
  const b = lerInstrucoes(MINIMO);
  assert.deepEqual({ id: b.id, nome: b.nome, ramo: b.ramo, versao: b.versao, status: b.status }, { id: "minimo", nome: "Mínimo", ramo: "Teste", versao: "1.0.0", status: "teste" });
  assert.deepEqual(b.sequencia, ["g:motivo", "confirmar"]);
  assert.equal(b.mensagens.saudacao, "Oi da {loja}!");
  assert.deepEqual(b.dados, [{ dado: "motivo", motivo: "Falta responder: motivo.", etapa: "g:motivo" }]);
  assert.deepEqual(b.repasse.palavras, ["atendente"]);
  assert.deepEqual(b.proibido, ["Nada de promessas."]);
  assert.equal(b.temPedido, false);
  assert.equal(b.instrucoesIA, "");
  // \n vira quebra de linha; comentários HTML somem; acentos no título da seção não importam
  const b2 = lerInstrucoes(MINIMO.replace("- saudacao: Oi da {loja}!", "<!-- comentário\n- naoexiste: x -->\n- saudacao: Oi\\nda {loja}!").replace("## Dados obrigatórios", "## Dados Obrigatorios"));
  assert.equal(b2.mensagens.saudacao, "Oi\nda {loja}!");
});

test("parser: MD inválido é recusado com erro claro (arquivo, linha e o que corrigir)", () => {
  const casos = [
    [MINIMO.replace("## Triagem", "## Perguntas"), /seção desconhecida "## Perguntas"/],
    [MINIMO.replace(/## Proibido\n- Nada de promessas\.\n/, ""), /falta a seção obrigatória "## Proibido"/],
    [MINIMO.replace("## Tom\nCurto.", "## Tom\n"), /"## Tom" está vazia/],
    [MINIMO.replace("- motivo (pergunta)", "- sintoma: Qual? \n- motivo (pergunta)"), /etapa desconhecida "sintoma"/],
    [MINIMO.replace("- motivo (pergunta)", "- motivo (data)"), /tipo de etapa desconhecido "\(data\)"/],
    [MINIMO.replace("- saudacao:", "- saudação:"), /chave inválida "saudação": use sem acento \(ex\.: saudacao\)/], // BUG-25
    [MINIMO.replace("- saudacao:", "- boasVindas:"), /chave de mensagem desconhecida "boasVindas"/],
    [MINIMO.replace("- saudacao: Oi da {loja}!", "- perguntaEndereco: x"), /texto de uma etapa: escreva-a na "## Triagem"/],
    [MINIMO.replace("status: teste", "status: pronto"), /status "pronto" inválido/],
    [MINIMO.replace("id: minimo\n", ""), /falta "id" no cabeçalho/],
    [MINIMO.replace("---\nid", "id"), /começar com o cabeçalho/],
    [MINIMO.replace("versao: 1.0.0", "versao: um"), /versao "um" inválida/],
    [MINIMO.replace("ramo: Teste", "ramo: Teste\ncor: azul"), /campo de cabeçalho desconhecido "cor"/],
    [MINIMO.replace("- confirmar\n", ""), /terminar em "confirmar"/],
    [MINIMO.replace("- motivo (pergunta): Qual o motivo?\n- confirmar", "- confirmar\n- motivo (pergunta): Qual o motivo?"), /"confirmar" tem de ser a última/],
    [MINIMO.replace("- motivo (pergunta): Qual o motivo?", "- motivo (escolha): Qual?\n  opcoes: Só uma"), /2 a 10 opções/],
    [MINIMO.replace("- motivo (pergunta): Qual o motivo?", "- motivo (pergunta): Qual?\n  cor: azul"), /atributo "cor" não existe/],
    [MINIMO.replace("- motivo (pergunta): Qual o motivo?", "- motivo (pergunta)"), /precisa do texto da pergunta/],
    [MINIMO.replace("## Dados obrigatórios\n- motivo", "## Dados obrigatórios\n- endereco"), /o dado "endereco" é obrigatório mas a Triagem não tem a etapa "endereco"/],
    [MINIMO.replace("## Dados obrigatórios\n- motivo", "## Dados obrigatórios\n- cpf"), /dado desconhecido "cpf"/],
    [MINIMO.replace("- palavras: atendente", "- gatilho: atendente"), /chave de repasse desconhecida "gatilho"/],
    [MINIMO.replace("- palavras: atendente", ""), /precisa de "- palavras: \.\.\."/],
    [MINIMO.replace("## Proibido", "## Validações\n- cep.max: 9\n## Proibido"), /validação desconhecida "cep\.max"/],
    [MINIMO.replace("- saudacao: Oi da {loja}!", "saudacao: Oi"), /linha fora do formato/],
  ];
  casos.forEach(([md, re], i) => { let m; try { m = erro(md); } catch (err) { throw new Error(`caso ${i} (${re}): ${err.message}`); } assert.match(m, re, `caso ${i}`); });
  // a mensagem diz o arquivo e a linha
  assert.match(erro(MINIMO.replace("- saudacao:", "- boasVindas:")), /^x\.md \(linha 11\): /);
  // ordem/dependências das etapas do motor
  const linha = (n) => MD_GAS.match(new RegExp(`^${n}\\. .*$`, "m"))[0];
  const trocaPagTroco = MD_GAS.replace(linha(6), "@@").replace(linha(7), linha(6)).replace("@@", linha(7));
  assert.match(erro(trocaPagTroco), /"troco" tem de vir logo depois de "pagamento"/);
  assert.match(erro(MD_GAS.replace(linha(6) + "\n", "").replace("- pagamento: Falta a forma de pagamento.\n", "")), /"troco" precisa da etapa "pagamento"/);
  assert.match(erro(MD_GAS.replace(linha(4) + "\n", "").replace("- endereco: Falta o endereço de entrega.\n", "")), /"referencia" precisa da etapa "endereco"/);
  assert.match(erro(MD_GAS.replace(linha(1) + "\n", "")), /"quantidade" precisa da etapa "produto"/);
  assert.match(erro(MD_GAS.replace(linha(9), linha(9) + "\n10. referencia: de novo?")), /etapa "referencia" repetida/);
});

test("bots do repositório: todos válidos, id igual à pasta; _modelo e _exemplo-teste fora do registro", () => {
  assert.deepEqual(ERROS_BOTS, [], JSON.stringify(ERROS_BOTS));
  assert.ok(BOTS.has("gas-agua"));
  assert.ok(![...BOTS.keys()].some(id => id.startsWith("_") || id === "exemplo-teste"));
  for (const c of clientes.CLIENTES) assert.ok(BOTS.has(c.bot), `cliente ${c.slug} aponta para bot existente`);
  // o modelo (com os marcadores trocados) e o exemplo de teste também passam no parser
  const modelo = fs.readFileSync(path.join(RAIZ, "ramos", "_modelo", "instrucoes.md"), "utf8").replaceAll("__ID__", "x-y").replaceAll("__NOME__", "X").replaceAll("__RAMO__", "Y");
  assert.equal(lerInstrucoes(modelo).id, "x-y");
  assert.equal(lerBotDeArquivo(path.join(RAIZ, "ramos", "_exemplo-teste", "instrucoes.md")).id, "exemplo-teste");
  // pasta com id diferente do cabeçalho ou MD quebrado: fica fora, com erro, sem derrubar os outros
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ramos-"));
  try {
    fs.mkdirSync(path.join(tmp, "bom")); fs.writeFileSync(path.join(tmp, "bom", "instrucoes.md"), MINIMO.replace("id: minimo", "id: bom"));
    fs.mkdirSync(path.join(tmp, "outro-nome")); fs.writeFileSync(path.join(tmp, "outro-nome", "instrucoes.md"), MINIMO);
    fs.mkdirSync(path.join(tmp, "quebrado")); fs.writeFileSync(path.join(tmp, "quebrado", "instrucoes.md"), "nada");
    fs.mkdirSync(path.join(tmp, "_rascunho")); fs.writeFileSync(path.join(tmp, "_rascunho", "instrucoes.md"), "nada");
    const r = carregarRamos(tmp);
    assert.deepEqual([...r.bots.keys()], ["bom"]);
    assert.deepEqual(r.erros.map(e => e.id).sort(), ["outro-nome", "quebrado"]);
    assert.match(r.erros.find(e => e.id === "outro-nome").erro, /igual ao nome da pasta/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("distribuidora vem do MD: textos do MD = textos de antes; cada etapa e mensagem do roteiro é a do arquivo", async () => {
  const b = BOTS.get("gas-agua");
  assert.equal(cfg.bot, "gas-agua");
  assert.deepEqual(b.sequencia, ["produto", "qtd", "mais", "endereco", "referencia", "pagamento", "troco", "nome", "confirmar"]);
  assert.deepEqual(b.dados.map(d => d.dado), ["produtos", "endereco", "pagamento", "nome"]);
  // textos idênticos aos do motor antes da mudança (o MD foi escrito a partir deles)
  for (const [k, v] of Object.entries(b.mensagens)) assert.equal(v, TEXTOS_PADRAO[k], k);
  assert.ok(Object.keys(b.mensagens).length >= 40);
  assert.deepEqual(b.validacoes, { "endereco.min": 8, "endereco.max": 200, "referencia.max": 120, "nome.min": 2, "nome.max": 60, "troco.max": 20, "quantidade.max": 20 });

  // prova de uso: trocar o texto no bot carregado muda o que o cliente recebe (referência, troco, título do resumo, equipe)
  const antes = { ...b.mensagens };
  try {
    b.mensagens.perguntaReferencia = "REF-DO-MD";
    b.mensagens.tituloResumo = "*RESUMO-DO-MD*";
    b.mensagens.equipeTitulo = "EQUIPE-DO-MD #{n}";
    b.mensagens.confirmacao = "CONF-DO-MD #{n} {previsao}";
    const de = novoCliente();
    let r = await conversa(de, [T("oi"), L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua das Flores, 123, Centro")]);
    assert.equal(texto(r.cliente[0]), "REF-DO-MD");
    r = await conversa(de, [BT("ref:pular"), BT("pag:pix"), BT("nome:ok")]);
    assert.match(texto(r.cliente[0]), /^\*RESUMO-DO-MD\*\n/);
    r = await post(de, BT("ok"));
    assert.match(texto(r.cliente[0]), /^CONF-DO-MD #\d+ 30 a 50 minutos/);
    assert.match(texto(r.distrib[0]), /^EQUIPE-DO-MD #\d+/);
  } finally { Object.assign(b.mensagens, antes); }

  // ativação: um bot igual sem "referencia" e sem "quantidade" pula as duas etapas (1 unidade por produto)
  const md = MD_GAS.replace("id: gas-agua", "id: gas-agua-curto").replace(/^2\. quantidade:.*$/m, "").replace(/^5\. referencia:.*$/m, "");
  registrarBot(lerInstrucoes(md));
  const c2 = { ...cfg, bot: "gas-agua-curto" };
  let s = fluxo.passo(null, { de: "1", texto: "oi" }, c2).sessao;
  let r = fluxo.passo(s, { de: "1", escolha: "prod:agua20" }, c2);
  assert.equal(r.sessao.etapa, "mais");
  assert.deepEqual(r.sessao.itens, [{ id: "agua20", qtd: 1 }]);
  r = fluxo.passo(r.sessao, { de: "1", escolha: "mais:nao" }, c2);
  r = fluxo.passo(r.sessao, { de: "1", texto: "Rua das Flores, 123, Centro" }, c2);
  assert.equal(r.sessao.etapa, "pagamento", "sem referência: do endereço direto ao pagamento");
  r = fluxo.passo(r.sessao, { de: "1", texto: "voltar" }, c2);
  assert.equal(r.sessao.etapa, "endereco", "voltar respeita a ordem do MD");
});

test("ordem do MD: nome antes do endereço funciona (blocos do motor reordenados)", () => {
  const md = MD_GAS.replace("id: gas-agua", "id: gas-agua-nome-antes").replace(/^(8\. nome:.*\n  com_perfil:.*\n)/m, "").replace(/^(4\. endereco:)/m, (m) => MD_GAS.match(/^8\. nome:.*\n  com_perfil:.*\n/m)[0] + m);
  const b = registrarBot(lerInstrucoes(md));
  assert.deepEqual(b.sequencia, ["produto", "qtd", "mais", "nome", "endereco", "referencia", "pagamento", "troco", "confirmar"]);
  const c = { ...cfg, bot: b.id };
  let r = fluxo.passo(null, { de: "1", texto: "oi" }, c);
  for (const x of [{ escolha: "prod:gas13" }, { escolha: "q:1" }, { escolha: "mais:nao" }]) r = fluxo.passo(r.sessao, { de: "1", nome: "Ana", ...x }, c);
  assert.equal(r.sessao.etapa, "nome");
  r = fluxo.passo(r.sessao, { de: "1", nome: "Ana", escolha: "nome:ok" }, c);
  assert.equal(r.sessao.etapa, "endereco");
  for (const x of [{ texto: "Rua das Flores, 123, Centro" }, { escolha: "ref:pular" }, { escolha: "pag:cartao" }]) r = fluxo.passo(r.sessao, { de: "1", nome: "Ana", ...x }, c);
  assert.equal(r.sessao.etapa, "confirmar");
  r = fluxo.passo(r.sessao, { de: "1", escolha: "ok" }, c);
  assert.equal(r.pedido.nomeCliente, "Ana");
  assert.equal(r.pedido.endereco, "Rua das Flores, 123, Centro");
});

test("config do cliente sobrescreve mensagens pontuais do MD; chave desconhecida é recusada", async () => {
  assert.equal(mensagem(cfg, "perguntaReferencia"), BOTS.get("gas-agua").mensagens.perguntaReferencia);
  cfg.textos = { perguntaReferencia: "Ponto de referência da {loja}?", saudacao: "Oi, {loja} aqui." };
  try {
    const de = novoCliente();
    let r = await post(de, T("oi"));
    assert.match(texto(r.cliente[0]), /^Oi, Distribuidora \(teste\) aqui\./);
    r = await conversa(de, [L("prod:gas13"), BT("q:1"), BT("mais:nao"), T("Rua das Flores, 123, Centro")]);
    assert.equal(texto(r.cliente[0]), "Ponto de referência da Distribuidora (teste)?");
    assert.deepEqual(opcoes(r.cliente[0]), ["Pular"]);
    r = await post(de, BT("ref:pular"));
    assert.match(texto(r.cliente[0]), /^Total: \*R\$ 110,00\*\.\nComo vai pagar\?$/, "o resto continua vindo do MD");
  } finally { cfg.textos = {}; }
  assert.deepEqual(clientes.validarCliente({ ...cfg, textos: { perguntaReferencia: "x" } }), []);
  assert.ok(clientes.validarCliente({ ...cfg, textos: { boasVindas: "x" } }).some(e => e.includes("textos.boasVindas")));
  // as chaves aceitas no MD são as do motor (menos as das etapas)
  assert.ok(CHAVES_MENSAGEM.includes("saudacao") && !CHAVES_MENSAGEM.includes("perguntaEndereco"));
});

test("cliente: bot inexistente/ausente é recusado; status teste|producao; produção não usa bot em teste", () => {
  const erros = (c) => clientes.validarCliente(c);
  assert.ok(erros({ ...cfg, bot: "nao-existe" }).some(e => /bot "nao-existe" não existe/.test(e)));
  assert.ok(erros({ ...cfg, bot: undefined }).some(e => /falta bot/.test(e)));
  assert.ok(erros({ ...cfg, status: "pronto" }).some(e => /status/.test(e)));
  assert.ok(erros({ ...cfg, status: "producao" }).some(e => /cliente em produção não pode usar o bot "gas-agua" em teste/.test(e)));
  assert.ok(erros({ ...cfg, ia: { ativa: "sim" } }).some(e => /^ia:/.test(e)));
  assert.deepEqual(erros({ ...cfg, status: "teste" }), []);
  // cliente com bot inexistente não atende (o número fica sem cliente)
  const x = { ...structuredClone(cfg), slug: "sem-bot", bot: "nao-existe", env: { phoneId: "WA_PHONE_ID__SEM_BOT", equipe: "EQUIPE_WA__SEM_BOT", senhaPainel: "PAINEL_SENHA__SEM_BOT" } };
  process.env.WA_PHONE_ID__SEM_BOT = "999";
  clientes.CLIENTES.push(x);
  try { assert.equal(clientes.clientePorPhoneId("999"), null); assert.equal(clientes.clientePorSlug("sem-bot"), null); }
  finally { clientes.CLIENTES.splice(clientes.CLIENTES.indexOf(x), 1); delete process.env.WA_PHONE_ID__SEM_BOT; }
});

test("npm run novo-bot cria ramos/<id>/instrucoes.md válido a partir do modelo; recusa id/ramo ruim e repetido", () => {
  const SCRIPT = path.join(RAIZ, "scripts", "novo-bot.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "novo-bot-"));
  const rodar = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--raiz", tmp], { encoding: "utf8" });
  try {
    fs.cpSync(path.join(RAIZ, "ramos"), path.join(tmp, "ramos"), { recursive: true });
    const r = rodar("clinica", "--ramo", "Clínica (agendamento)", "Bot da Clínica");
    assert.equal(r.status, 0, r.stderr);
    const md = fs.readFileSync(path.join(tmp, "ramos", "clinica", "instrucoes.md"), "utf8");
    const b = lerInstrucoes(md);
    assert.deepEqual({ id: b.id, nome: b.nome, ramo: b.ramo, status: b.status, versao: b.versao }, { id: "clinica", nome: "Bot da Clínica", ramo: "Clínica (agendamento)", status: "teste", versao: "0.1.0" });
    assert.ok(!md.includes("__ID__") && !md.includes("MODELO de bot"));
    // o registro carrega o bot novo
    assert.ok(carregarRamos(path.join(tmp, "ramos")).bots.has("clinica"));
    for (const ruim of [["clinica", "--ramo", "X"], ["Clinica", "--ramo", "X"], ["_x", "--ramo", "X"], ["x"], ["sem-ramo"], ["y", "--ramo"], []]) {
      const rr = rodar(...ruim);
      assert.notEqual(rr.status, 0, JSON.stringify(ruim));
      assert.match(rr.stderr, /^novo-bot: /m, JSON.stringify(ruim)); // /m: com NODE_USE_ENV_PROXY=1 (deploy:teste) o Node escreve um aviso antes
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
