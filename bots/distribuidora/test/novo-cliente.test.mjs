import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validarCliente } from "../lib/clientes.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(RAIZ, "scripts", "novo-cliente.mjs");
function copiaDosClientes() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "novo-cliente-"));
  fs.cpSync(path.join(RAIZ, "clientes"), path.join(tmp, "clientes"), { recursive: true });
  fs.cpSync(path.join(RAIZ, "ramos"), path.join(tmp, "ramos"), { recursive: true });
  return tmp;
}
const rodar = (tmp, ...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--raiz", tmp], { encoding: "utf8" });

test("npm run novo-cliente cria clientes/<slug>/config.js válido e registra no índice", async () => {
  const tmp = copiaDosClientes();
  try {
    // BUG-21: o teste não depende da lista real de clientes. Simula um repositório que já tem outro cliente registrado
    // (como depois do 1º cliente real): o novo aparece no fim e os existentes continuam, na mesma ordem.
    const existentes = (await import(pathToFileURL(path.join(RAIZ, "clientes", "index.js")).href)).default.map(c => c.slug);
    assert.equal(rodar(tmp, "cliente-real-ja-existente", "--bot", "gas-agua").status, 0);
    const antesDoNovo = [...existentes, "cliente-real-ja-existente"];
    const r = rodar(tmp, "pizzaria-centro", "--bot", "gas-agua", "Pizzaria Centro");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /WA_PHONE_ID__PIZZARIA_CENTRO/);
    const lista = (await import(pathToFileURL(path.join(tmp, "clientes", "index.js")).href)).default;
    assert.deepEqual(lista.map(c => c.slug), [...antesDoNovo, "pizzaria-centro"], "existentes continuam e o novo aparece");
    const c = lista.find(x => x.slug === "pizzaria-centro");
    assert.deepEqual(validarCliente(c), []);
    assert.equal(c.nome, "Pizzaria Centro");
    assert.equal(c.ativo, false, "OBS-27: cliente novo nasce desligado");
    assert.equal(c.bot, "gas-agua", "config já aponta o bot");
    assert.equal(c.status, "teste");
    assert.deepEqual(c.ia, { ativa: false }, "IA nasce desligada");
    assert.match(r.stdout, /ativo: false/);
    assert.deepEqual(c.env, { phoneId: "WA_PHONE_ID__PIZZARIA_CENTRO", token: ["WA_TOKEN__PIZZARIA_CENTRO", "WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__PIZZARIA_CENTRO", pix: "PIX_CHAVE__PIZZARIA_CENTRO", senhaPainel: "PAINEL_SENHA__PIZZARIA_CENTRO" });
    const txt = fs.readFileSync(path.join(tmp, "clientes", "pizzaria-centro", "config.js"), "utf8");
    assert.ok(!txt.includes("__SLUG__") && !txt.includes("SLUG_ENV") && !txt.includes("__BOT__") && !txt.includes("MODELO de cliente"));
    // repetido ou inválido = erro, nada muda
    const antes = fs.readFileSync(path.join(tmp, "clientes", "index.js"), "utf8");
    for (const ruim of [["pizzaria-centro", "--bot", "gas-agua"], ["Pizzaria", "--bot", "gas-agua"], ["_modelo", "--bot", "gas-agua"], ["a", "--bot", "gas-agua"], ["--bot", "gas-agua"], [],
      ["loja-sem-bot"], ["loja-x", "--bot"], ["loja-x", "--bot", "nao-existe"], ["loja-x", "--bot", "_modelo"], ["loja-x", "--bot", "../clientes"]]) {
      const rr = rodar(tmp, ...ruim);
      assert.notEqual(rr.status, 0, JSON.stringify(ruim));
      assert.match(rr.stderr, /novo-cliente: /, "erro claro: " + JSON.stringify(ruim));
    }
    assert.match(rodar(tmp, "loja-x", "--bot", "nao-existe").stderr, /bot "nao-existe" não existe/);
    assert.ok(!fs.existsSync(path.join(tmp, "clientes", "loja-x")));
    // bot com MD inválido também é recusado
    fs.mkdirSync(path.join(tmp, "ramos", "quebrado"));
    fs.writeFileSync(path.join(tmp, "ramos", "quebrado", "instrucoes.md"), "---\nid: quebrado\n---\n");
    assert.match(rodar(tmp, "loja-x", "--bot", "quebrado").stderr, /está inválido/);
    assert.equal(fs.readFileSync(path.join(tmp, "clientes", "index.js"), "utf8"), antes);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
