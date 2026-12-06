// listarBots / listarClientes (para a futura tela de admin): só booleanos sobre as variáveis, nunca os valores.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cfg, clientes } from "./ajuda.mjs";
import { listarBots, listarClientes } from "../lib/registro.js";

const SEGREDOS = ["token-ficticio", "s3nha", "segredo-de-teste", "5588999990000", "verif", "token-b-secreto", "chave-pix-secreta"];

test("listarBots: id, nome, ramo, versão, status e clientes alocados; bot inválido aparece com o erro", () => {
  const l = listarBots();
  const gas = l.find(b => b.id === "gas-agua");
  assert.deepEqual(gas, { id: "gas-agua", nome: "Bot de Gás e Água", ramo: "Distribuidora de gás e água (pedidos com entrega)", versao: "1.0.0", status: "teste", atendimento: "entrega", valido: true, etapas: 9, clientes: ["distribuidora-teste"] });
  const comErro = listarBots({ bots: new Map(), erros: [{ id: "quebrado", erro: "ramos/quebrado/instrucoes.md: falta a seção" }], clientes: [{ slug: "x", bot: "quebrado" }] });
  assert.deepEqual(comErro, [{ id: "quebrado", nome: null, ramo: null, versao: null, status: null, valido: false, erro: "ramos/quebrado/instrucoes.md: falta a seção", etapas: 0, clientes: ["x"] }]);
});

test("listarClientes: status, bot, variáveis configuradas (true/false) e phone_id; nenhum valor vaza", () => {
  const extra = { ...structuredClone(cfg), slug: "loja-z", nome: "Loja Z", ativo: false, status: "teste", bot: "nao-existe",
    env: { phoneId: "WA_PHONE_ID__LOJA_Z", token: ["WA_TOKEN__LOJA_Z", "WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__LOJA_Z", pix: "PIX_CHAVE__LOJA_Z", senhaPainel: "PAINEL_SENHA__LOJA_Z" } };
  const env = { ...process.env, WA_TOKEN__LOJA_Z: "token-b-secreto", PIX_CHAVE__LOJA_Z: "chave-pix-secreta", PIX_CHAVE: "  " };
  const l = listarClientes({ clientes: [cfg, extra], env });
  assert.deepEqual(l[0], {
    slug: "distribuidora-teste", nome: "Distribuidora (teste)", bot: "gas-agua", ativo: true, status: "teste", valido: true, erros: [],
    variaveis: { phoneId: true, token: true, equipe: true, pix: false, senhaPainel: true }, phoneIdConfigurado: true, ia: false,
  });
  const z = l[1];
  assert.equal(z.ativo, false); assert.equal(z.valido, false);
  assert.ok(z.erros.some(e => /bot "nao-existe"/.test(e)));
  assert.deepEqual(z.variaveis, { phoneId: false, token: true, equipe: false, pix: true, senhaPainel: false });
  assert.equal(z.phoneIdConfigurado, false);
  const tudo = JSON.stringify(l);
  for (const s of SEGREDOS) assert.ok(!tudo.includes(s), `não pode vazar ${s}`);
  for (const v of Object.values(l[0].variaveis)) assert.equal(typeof v, "boolean");
  // padrão: lê process.env e a lista real de clientes
  assert.deepEqual(listarClientes().map(c => c.slug), clientes.CLIENTES.map(c => c.slug));
  assert.ok(!JSON.stringify(listarClientes()).includes("token-ficticio"));
});
