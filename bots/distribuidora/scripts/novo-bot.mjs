#!/usr/bin/env node
// Cria ramos/<id>/instrucoes.md (o "treinamento" de um bot novo) a partir do modelo comentado ramos/_modelo/instrucoes.md.
// Uso: npm run novo-bot -- <id> --ramo "<ramo>" ["Nome do bot"]      (opção de teste: --raiz <pasta>)
// O bot nasce com status "teste" e versão 0.1.0. Formato: docs/instrucoes-bot.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lerInstrucoes } from "../lib/instrucoes.js";

const args = process.argv.slice(2);
const sair = (msg) => { console.error("novo-bot: " + msg); process.exit(1); };
const opcao = (nome) => {
  const i = args.indexOf(nome);
  if (i < 0) return null;
  if (!args[i + 1] || args[i + 1].startsWith("--")) sair(`${nome} sem valor`);
  return args.splice(i, 2)[1];
};
const raizArg = opcao("--raiz");
const raiz = raizArg ? path.resolve(raizArg) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ramo = opcao("--ramo");
const [id, nome] = args;

if (!id || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) sair("informe um id com 2 a 41 caracteres: letras minúsculas, números e '-' (ex.: pizzaria)");
if (!ramo || !ramo.trim()) sair('informe o ramo: npm run novo-bot -- <id> --ramo "Pizzaria (pedidos com entrega)"');
const limpa = (s) => String(s).replace(/[\r\n]/g, " ").trim().slice(0, 80);
const pasta = path.join(raiz, "ramos", id);
if (fs.existsSync(pasta)) sair(`ramos/${id} já existe`);
const arqModelo = path.join(raiz, "ramos", "_modelo", "instrucoes.md");
if (!fs.existsSync(arqModelo)) sair("não achei ramos/_modelo/instrucoes.md");
const modelo = fs.readFileSync(arqModelo, "utf8");
const conteudo = modelo
  .replace(/^<!--\nMODELO de bot\.[^\n]*\n[^\n]*\n\n/m, "<!--\nBot criado por `npm run novo-bot`. Formato completo, campo a campo: docs/instrucoes-bot.md.\n\n")
  .replaceAll("__ID__", id).replaceAll("__RAMO__", limpa(ramo)).replaceAll("__NOME__", limpa(nome || `Bot ${id}`));
// o arquivo criado tem de passar no parser (mesma validação da carga)
try { lerInstrucoes(conteudo, { arquivo: `ramos/${id}/instrucoes.md` }); } catch (err) { sair("o modelo gerou um arquivo inválido: " + err.message); }
fs.mkdirSync(pasta, { recursive: true });
fs.writeFileSync(path.join(pasta, "instrucoes.md"), conteudo);
console.log(`Criado ramos/${id}/instrucoes.md (status "teste", versão 0.1.0).
Próximos passos (docs/instrucoes-bot.md):
  1. Edite o Tom, a Triagem (perguntas em ordem), os Dados obrigatórios, o Repasse e o Proibido.
  2. npm test (o teste "bots do repositório são válidos" acusa erro de formato).
  3. Aponte um cliente para ele: npm run novo-cliente -- <slug> --bot ${id} "Nome do cliente"`);
