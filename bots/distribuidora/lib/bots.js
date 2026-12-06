// Registro dos bots (ramos). Cada bot = ramos/<id>/instrucoes.md, lido e validado uma vez na carga.
// Pastas começadas por "_" (modelo, exemplo de teste) não entram no registro nem no deploy (.vercelignore).
// Bot com MD inválido fica fora (erro no log, sem derrubar os outros); cliente que aponta para ele é recusado.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lerInstrucoes } from "./instrucoes.js";
import { TEXTOS_PADRAO, preencher } from "./textos.js";
import { log } from "./log.js";

export const PASTA_RAMOS = fileURLToPath(new URL("../ramos/", import.meta.url));

/** Lê todos os ramos de uma pasta. Pasta ilegível = exceção (é erro de empacotamento do deploy). */
export function carregarRamos(pasta = PASTA_RAMOS) {
  const bots = new Map(), erros = [];
  for (const d of fs.readdirSync(pasta, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith("_") || d.name.startsWith(".")) continue;
    const arquivo = `ramos/${d.name}/instrucoes.md`;
    try {
      const bot = lerBotDeArquivo(path.join(pasta, d.name, "instrucoes.md"), arquivo);
      if (bot.id !== d.name) throw new Error(`${arquivo}: o id do cabeçalho ("${bot.id}") tem de ser igual ao nome da pasta ("${d.name}")`);
      bots.set(bot.id, bot);
    } catch (err) { erros.push({ id: d.name, erro: String(err.message || err) }); }
  }
  return { bots, erros };
}
export const lerBotDeArquivo = (caminho, arquivo = caminho) => lerInstrucoes(fs.readFileSync(caminho, "utf8"), { arquivo });

const carga = carregarRamos();
export const BOTS = carga.bots;          // os testes acrescentam bots fictícios com registrarBot
export const ERROS_BOTS = carga.erros;
for (const e of ERROS_BOTS) log("bot_invalido", { bot: e.id, erro: e.erro.slice(0, 300) }, "erro");

export const registrarBot = (bot) => { BOTS.set(bot.id, bot); return bot; };
export const botPorId = (id) => (id && BOTS.get(id)) || null;
export function botDe(cfg) {
  const b = botPorId(cfg?.bot);
  if (!b) throw new Error(`bot "${cfg?.bot}" não existe (cliente ${cfg?.slug})`);
  return b;
}

/** Texto final: `textos` da config do cliente > mensagens do MD do bot > padrão do motor. Marcadores {loja} e vars. */
export function mensagem(cfg, chave, vars = {}) {
  const modelo = cfg.textos?.[chave] ?? botPorId(cfg.bot)?.mensagens?.[chave] ?? TEXTOS_PADRAO[chave];
  return preencher(modelo, { loja: cfg.nome, ...vars });
}
