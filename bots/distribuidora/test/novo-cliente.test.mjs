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
  return tmp;
}
const rodar = (tmp, ...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--raiz", tmp], { encoding: "utf8" });

test("npm run novo-cliente cria clientes/<slug>/config.js válido e registra no índice", async () => {
  const tmp = copiaDosClientes();
  try {
    const r = rodar(tmp, "pizzaria-centro", "Pizzaria Centro");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /WA_PHONE_ID__PIZZARIA_CENTRO/);
    const lista = (await import(pathToFileURL(path.join(tmp, "clientes", "index.js")).href)).default;
    assert.deepEqual(lista.map(c => c.slug), ["distribuidora-teste", "pizzaria-centro"]);
    const c = lista[1];
    assert.deepEqual(validarCliente(c), []);
    assert.equal(c.nome, "Pizzaria Centro");
    assert.equal(c.ativo, false, "OBS-27: cliente novo nasce desligado");
    assert.match(r.stdout, /ativo: false/);
    assert.deepEqual(c.env, { phoneId: "WA_PHONE_ID__PIZZARIA_CENTRO", token: ["WA_TOKEN__PIZZARIA_CENTRO", "WHATSAPP_TOKEN"], equipe: "EQUIPE_WA__PIZZARIA_CENTRO", pix: "PIX_CHAVE__PIZZARIA_CENTRO", senhaPainel: "PAINEL_SENHA__PIZZARIA_CENTRO" });
    const txt = fs.readFileSync(path.join(tmp, "clientes", "pizzaria-centro", "config.js"), "utf8");
    assert.ok(!txt.includes("__SLUG__") && !txt.includes("SLUG_ENV") && !txt.includes("MODELO de cliente"));
    // repetido ou inválido = erro, nada muda
    const antes = fs.readFileSync(path.join(tmp, "clientes", "index.js"), "utf8");
    for (const ruim of [["pizzaria-centro"], ["Pizzaria"], ["_modelo"], ["a"], []]) assert.notEqual(rodar(tmp, ...ruim).status, 0, JSON.stringify(ruim));
    assert.equal(fs.readFileSync(path.join(tmp, "clientes", "index.js"), "utf8"), antes);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
