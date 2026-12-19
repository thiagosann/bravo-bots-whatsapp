// 2º cliente-modelo (clientes/modelo-lanchonete, INATIVO, fictício) e o modelo genérico de cliente (clientes/_modelo).
// Nada chama a Meta (ajuda.mjs simula o fetch). O cliente só é ligado numa CÓPIA em memória dentro de um teste.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { clientes, enviados, post, novoCliente, texto, opcoes, T, BT, L, tempo, ABERTO, PHONE_ID, DISTRIB, pn } from "./ajuda.mjs";
import { listarClientes, listarBots } from "../lib/registro.js";
import { checklist, situacao } from "../lib/admin.js";
import { lerInstrucoes } from "../lib/instrucoes.js";
import { registrarBot, BOTS } from "../lib/bots.js";
import repo from "../clientes/index.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SLUG = "modelo-lanchonete";
const MODELO = repo.find(c => c.slug === SLUG);
const VARS = ["WA_PHONE_ID__MODELO_LANCHONETE", "WA_TOKEN__MODELO_LANCHONETE", "EQUIPE_WA__MODELO_LANCHONETE", "PIX_CHAVE__MODELO_LANCHONETE", "PAINEL_SENHA__MODELO_LANCHONETE"];
const comEnv = async (vars, fn) => {
  const antes = Object.fromEntries(Object.keys(vars).map(k => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { return await fn(); } finally { for (const [k, v] of Object.entries(antes)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
};
const basic = (s) => ({ authorization: "Basic " + Buffer.from("x:" + s).toString("base64") });
const painel = (slug, senha) => pn.GET(new Request(`https://bot.teste/painel/${slug}`, { headers: basic(senha) }));

test("modelo-lanchonete: registrado no índice, config válida, INATIVO, em teste, com variáveis só dele e que não existem", () => {
  assert.ok(MODELO, "clientes/index.js registra o modelo-lanchonete");
  assert.ok(clientes.CLIENTES.includes(MODELO));
  assert.equal(repo[0].slug, "distribuidora-teste", "o cliente padrão (/painel) continua a distribuidora");
  assert.deepEqual(clientes.validarCliente(MODELO), []);
  assert.equal(MODELO.ativo, false); assert.equal(MODELO.status, "teste"); assert.equal(MODELO.bot, "lanchonete");
  assert.equal(MODELO.nome, "Lanchonete Modelo");
  assert.equal(MODELO.entrega.taxa, 0);
  assert.deepEqual(MODELO.ia, { ativa: false });
  assert.deepEqual(MODELO.pagamentos.map(p => p.id), ["pix", "dinheiro", "cartao"]);
  assert.ok(MODELO.produtos.length >= 2 && MODELO.produtos.length <= 9, "cardápio cabe na lista do WhatsApp");
  for (const p of MODELO.produtos) assert.ok(p.nome.length <= 24, p.nome);
  const nomes = Object.values(MODELO.env).flat().filter(n => n !== "WHATSAPP_TOKEN");
  assert.deepEqual(nomes.sort(), [...VARS].sort());
  for (const n of VARS) assert.equal(process.env[n], undefined, `${n} não existe no ambiente`);
  // o arquivo diz que é fictício e que os preços são de exemplo
  const txt = fs.readFileSync(path.join(RAIZ, "clientes", SLUG, "config.js"), "utf8");
  assert.match(txt, /FICTÍCIA/); assert.match(txt, /preço de exemplo/); assert.match(txt, /Horário de EXEMPLO/);
  assert.doesNotMatch(txt, /\b55\d{10,11}\b/, "nenhum telefone");
});

test("modelo-lanchonete inativo: webhook com o phone_id dele não responde, nem com a variável criada; nada quebra sem variáveis", async () => {
  const antes = enviados.length;
  // sem variável nenhuma: o número é de ninguém
  let r = await post(novoCliente(), T("oi"), { phoneId: "900900900" });
  assert.equal(r.status, 200); assert.equal(enviados.length, antes);
  // mesmo que alguém crie as variáveis na Vercel, ativo: false mantém o silêncio
  await comEnv({ WA_PHONE_ID__MODELO_LANCHONETE: "900900900", EQUIPE_WA__MODELO_LANCHONETE: "5588900000001", PAINEL_SENHA__MODELO_LANCHONETE: "senha-modelo-lanchonete-000000000" }, async () => {
    assert.equal(clientes.clientePorPhoneId("900900900"), null);
    const de = novoCliente();
    r = await post(de, T("oi"), { phoneId: "900900900" });
    assert.equal(r.status, 200);
    assert.equal(enviados.length, antes, "nenhuma mensagem ao cliente nem à equipe");
    assert.equal(await clientes.contexto(MODELO).st.getSessao(de), null, "nenhuma sessão gravada");
    // painel: inativo responde igual a inexistente, mesmo com a senha certa
    const [p1, p2] = await Promise.all([painel(SLUG, "senha-modelo-lanchonete-000000000"), painel("nao-existe-xyz", "senha-modelo-lanchonete-000000000")]);
    assert.equal(p1.status, p2.status); assert.notEqual(p1.status, 200);
  });
  // contexto sem variáveis: valores vazios, sem exceção
  const ctx = clientes.contexto(MODELO);
  assert.equal(ctx.phoneId(), ""); assert.deepEqual(ctx.equipe(), []); assert.equal(ctx.senha(), ""); assert.equal(ctx.pixChave(), "");
  // o cliente de teste continua atendendo normalmente
  r = await post(novoCliente(), T("oi"), { phoneId: PHONE_ID });
  assert.equal(r.status, 200); assert.ok(r.cliente.length >= 1);
});

test("admin: modelo-lanchonete aparece como inativo, o bot lanchonete o lista, e o checklist mostra o que falta", () => {
  const l = listarClientes({ env: {} }).find(c => c.slug === SLUG);
  assert.equal(l.ativo, false); assert.equal(l.valido, true); assert.equal(l.status, "teste");
  assert.deepEqual(l.variaveis, { phoneId: false, token: false, equipe: false, pix: false, senhaPainel: false });
  assert.equal(situacao(MODELO), "inativo");
  assert.deepEqual(listarBots().find(b => b.id === "lanchonete").clientes, [SLUG]);
  const ck = Object.fromEntries(checklist(MODELO, { env: {} }).map(i => [i.id, i]));
  assert.equal(ck.config.estado, "ok"); assert.equal(ck.bot.estado, "ok");
  for (const id of ["phoneId", "equipe", "senhaPainel", "senhaForte", "ativo", "privacidade", "modeloAviso"]) assert.equal(ck[id].estado, "falta", id);
  assert.match(ck.phoneId.faca, /WA_PHONE_ID__MODELO_LANCHONETE/);
  assert.match(ck.equipe.faca, /EQUIPE_WA__MODELO_LANCHONETE/);
  assert.match(ck.senhaPainel.faca, /PAINEL_SENHA__MODELO_LANCHONETE/);
  assert.equal(ck.pix.estado, "opcional"); assert.match(ck.pix.faca, /PIX_CHAVE__MODELO_LANCHONETE/);
  assert.ok(!ck.conflito, "nenhuma variável repetida com outro cliente");
});

test("conversa ponta a ponta com uma CÓPIA ativa (só em memória): pedido gravado no prefixo do modelo e aviso à equipe", async () => {
  const COPIA = { ...structuredClone(MODELO), ativo: true };
  const i = clientes.CLIENTES.indexOf(MODELO);
  clientes.CLIENTES.splice(i, 1, COPIA); // troca o original pela cópia (mesmo slug e variáveis)
  const EQUIPE = "5588900000002", PID = "900900901";
  const relogio = tempo.relogio.agora;
  tempo.relogio.agora = () => new Date("2026-12-02T22:00:00Z"); // quarta 19:00 em Fortaleza: aberto no horário de exemplo
  try {
    await comEnv({ WA_PHONE_ID__MODELO_LANCHONETE: PID, EQUIPE_WA__MODELO_LANCHONETE: EQUIPE, PAINEL_SENHA__MODELO_LANCHONETE: "senha-copia-modelo-lanchonete-0000" }, async () => {
      const de = novoCliente();
      const ir = (m) => post(de, m, { phoneId: PID });
      let r = await ir(T("oi"));
      assert.match(texto(r.cliente[0]), /^Olá! 🍔 Aqui é a Lanchonete Modelo\./);
      assert.deepEqual(opcoes(r.cliente[0]), [...MODELO.produtos.map(p => p.nome), "Falar com atendente"]);
      r = await ir(L("prod:xburguer"));
      assert.match(texto(r.cliente[0]), /\*X-burguer\* \(R\$ 20,00 cada\)/);
      await ir(BT("q:2"));
      r = await ir(BT("mais:nao"));
      assert.match(texto(r.cliente[0]), /Alguma observação do pedido\?/);
      r = await ir(T("sem cebola"));
      assert.deepEqual(opcoes(r.cliente[0]), ["Entrega", "Retirada"]);
      r = await ir(T("entrega"));
      assert.match(texto(r.cliente[0]), /Atendemos: Bairros de exemplo\./);
      r = await ir(T("Rua de Exemplo, 100, Bairro Fictício"));
      assert.match(texto(r.cliente[0]), /Total: \*R\$ 40,00\*/);
      assert.deepEqual(opcoes(r.cliente[0]), ["Pix", "Dinheiro", "Cartão (maquininha)"]);
      r = await ir(BT("pag:pix"));
      r = await ir(BT("nome:ok"));
      assert.match(texto(r.cliente[0]), /^\*Confira o pedido:\*/);
      const antes = enviados.length;
      r = await ir(BT("ok"));
      assert.match(texto(r.cliente[0]), /^✅ Pedido \*#\d+\* recebido! Tempo estimado: 40 a 60 min \(entrega\) ou 20 min \(retirada\)\./);
      const eq = enviados.slice(antes).filter(x => x.body.to === EQUIPE).map(x => texto(x.body));
      assert.equal(eq.length, 1, "aviso à equipe do modelo"); assert.match(eq[0], /NOVO PEDIDO/);
      assert.ok(!enviados.slice(antes).some(x => x.body.to === DISTRIB), "a equipe da distribuidora não recebe nada");
      const st = clientes.contexto(COPIA).st;
      const [p] = (await st.pedidosDoDia(st.hoje())).filter(x => x.telefone === de);
      assert.ok(p, "pedido gravado no prefixo t:modelo-lanchonete:");
      assert.equal(p.total, 40); assert.equal(p.pagamento, "pix");
    });
  } finally {
    tempo.relogio.agora = relogio;
    clientes.CLIENTES.splice(clientes.CLIENTES.indexOf(COPIA), 1, MODELO);
  }
  assert.equal(clientes.clientePorPhoneId("900900901"), null, "depois do teste, o modelo volta a ser inativo");
  assert.equal(tempo.relogio.agora(), ABERTO);
});

test("nenhuma config de clientes/ usa a mesma variável de outra (fora o token geral WHATSAPP_TOKEN)", () => {
  assert.ok(repo.length >= 2);
  const dono = new Map();
  for (const c of repo) for (const [campo, ns] of Object.entries(c.env || {})) for (const n of [].concat(ns)) {
    if (campo === "token" && n === "WHATSAPP_TOKEN") continue;
    assert.ok(!dono.has(n) || dono.get(n) === c.slug, `${n} em ${dono.get(n)} e ${c.slug}`);
    dono.set(n, c.slug);
  }
  assert.equal(clientes.conflitosEnv(repo).size, 0);
  for (const c of repo) assert.deepEqual(clientes.validarCliente(c), [], c.slug);
});

// ---------- modelo genérico: npm run novo-cliente para os 4 bots (e um bot de retirada) ----------
test("npm run novo-cliente gera config coerente e válida para os 4 bots (e para um bot de retirada)", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cliente-modelo-"));
  try {
    fs.cpSync(path.join(RAIZ, "clientes", "_modelo"), path.join(tmp, "clientes", "_modelo"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "clientes", "index.js"), "// novo-cliente: imports acima desta linha\nexport default [\n  // novo-cliente: itens acima desta linha\n];\n");
    fs.cpSync(path.join(RAIZ, "ramos"), path.join(tmp, "ramos"), { recursive: true });
    // bot de RETIRADA (só no tmp): a lanchonete sem a etapa de endereço nem a escolha entrega/retirada
    const lanche = fs.readFileSync(path.join(RAIZ, "ramos", "lanchonete", "instrucoes.md"), "utf8");
    const retirada = lanche.replace("id: lanchonete", "id: balcao-ficticio").replace("atendimento: entrega", "atendimento: retirada")
      .replace(/^5\. modo \(escolha\)[\s\S]*?^6\. endereco:.*\n/m, "").replace(/^7\. pagamento/m, "5. pagamento").replace(/^8\. troco/m, "6. troco")
      .replace(/^9\. nome/m, "7. nome").replace(/^10\. confirmar/m, "8. confirmar")
      .replace(/^- (modo|endereco):.*\n/gm, "").replace(/^- endereco\.(min|max):.*\n/gm, "");
    fs.mkdirSync(path.join(tmp, "ramos", "balcao-ficticio"));
    fs.writeFileSync(path.join(tmp, "ramos", "balcao-ficticio", "instrucoes.md"), retirada);
    const balcao = lerInstrucoes(retirada, { arquivo: "ramos/balcao-ficticio/instrucoes.md" });
    assert.equal(balcao.atendimento, "retirada"); assert.ok(!balcao.sequencia.includes("endereco"));
    registrarBot(balcao); // só na memória deste teste (validarCliente consulta o registro); removido no fim

    const esperado = {
      "gas-agua": { tipo: "entrega", produtos: "produto1", pagamentos: "Cartão na entrega", previsao: "30 a 50 minutos", pix: true },
      lanchonete: { tipo: "entrega", produtos: "produto1", pagamentos: "Cartão na entrega", previsao: "30 a 50 minutos", pix: true },
      "balcao-ficticio": { tipo: "retirada", produtos: "produto1", pagamentos: "Cartão", previsao: "20 minutos", pix: true },
      "salao-barbearia": { tipo: "agendamento", produtos: "servico1", pagamentos: null, previsao: "", pix: false },
      loja: { tipo: "solicitacao", produtos: null, pagamentos: null, previsao: null, pix: false },
    };
    for (const [bot, e] of Object.entries(esperado)) {
      const slug = `novo-${bot}`, ENV = slug.toUpperCase().replace(/-/g, "_");
      const r = spawnSync(process.execPath, [path.join(RAIZ, "scripts", "novo-cliente.mjs"), slug, "--bot", bot, "Negócio Fictício", "--raiz", tmp], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, new RegExp(`atendimento "${e.tipo}"`));
      const arq = path.join(tmp, "clientes", slug, "config.js");
      const txt = fs.readFileSync(arq, "utf8");
      assert.doesNotMatch(txt, /\[bloco|\[atendimento|\[fim\]|Blocos marcados|__SLUG__|SLUG_ENV|__BOT__|__NOME__|MODELO de cliente/, bot);
      assert.doesNotMatch(txt, /\n\n\n/, `${bot}: sem buracos`);
      assert.match(txt, new RegExp(`Bot "${bot}", atendimento "${e.tipo}"`));
      const c = (await import(pathToFileURL(arq).href)).default;
      assert.deepEqual(clientes.validarCliente(c), [], bot);
      assert.equal(c.ativo, false); assert.equal(c.status, "teste"); assert.equal(c.bot, bot); assert.equal(c.nome, "Negócio Fictício");
      assert.deepEqual(c.ia, { ativa: false });
      assert.equal(c.produtos?.[0]?.id ?? null, e.produtos, `${bot}: produtos`);
      assert.equal(c.pagamentos?.find(p => p.id === "cartao")?.nome ?? null, e.pagamentos, `${bot}: pagamentos`);
      assert.equal(c.entrega?.previsao ?? null, e.previsao, `${bot}: previsão`);
      if (c.entrega) assert.equal(c.entrega.taxa, 0, `${bot}: taxa 0`);
      assert.equal("pix" in c.env, e.pix, `${bot}: env.pix só com pagamento`);
      assert.equal(c.env.phoneId, `WA_PHONE_ID__${ENV}`); assert.equal(c.env.equipe, `EQUIPE_WA__${ENV}`); assert.equal(c.env.senhaPainel, `PAINEL_SENHA__${ENV}`);
      if (!e.pix) assert.doesNotMatch(r.stdout, /PIX_CHAVE__/, `${bot}: sem Pix nos próximos passos`);
    }
    const lista = (await import(pathToFileURL(path.join(tmp, "clientes", "index.js")).href)).default;
    assert.equal(lista.length, Object.keys(esperado).length);
    assert.equal(clientes.conflitosEnv(lista).size, 0, "cada cliente gerado tem variáveis próprias");
    assert.ok(!fs.existsSync(path.join(RAIZ, "clientes", "novo-loja")), "nada criado no repositório");
  } finally { BOTS.delete("balcao-ficticio"); fs.rmSync(tmp, { recursive: true, force: true }); }
});
