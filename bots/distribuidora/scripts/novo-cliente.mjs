#!/usr/bin/env node
// Cria clientes/<slug>/config.js a partir de clientes/_modelo/config.js e registra em clientes/index.js.
// Uso: npm run novo-cliente -- <slug> --bot <id-do-bot> ["Nome do negócio"]      (opção de teste: --raiz <pasta>)
// O bot tem de existir e estar válido (ramos/<id>/instrucoes.md). O cliente nasce ativo: false e status "teste".
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lerInstrucoes } from "../lib/instrucoes.js";

const args = process.argv.slice(2);
const iRaiz = args.indexOf("--raiz");
const raiz = iRaiz >= 0 ? path.resolve(args.splice(iRaiz, 2)[1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sair = (msg) => { console.error("novo-cliente: " + msg); process.exit(1); };
const iBot = args.indexOf("--bot");
if (iBot < 0 || !args[iBot + 1] || args[iBot + 1].startsWith("--")) sair("informe o bot: npm run novo-cliente -- <slug> --bot <id> [\"Nome\"] (bots em ramos/)");
const bot = args.splice(iBot, 2)[1];
const [slug, nome] = args;

if (!slug || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug) || slug.startsWith("_")) sair("informe um slug com 2 a 41 caracteres: letras minúsculas, números e '-' (ex.: pizzaria-centro)");
const pasta = path.join(raiz, "clientes", slug);
const indice = path.join(raiz, "clientes", "index.js");
if (fs.existsSync(pasta)) sair(`clientes/${slug} já existe`);
if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(bot)) sair(`bot "${bot}" inválido`);
const mdBot = path.join(raiz, "ramos", bot, "instrucoes.md");
if (!fs.existsSync(mdBot)) sair(`bot "${bot}" não existe (falta ramos/${bot}/instrucoes.md; crie com npm run novo-bot)`);
let info;
try { info = lerInstrucoes(fs.readFileSync(mdBot, "utf8"), { arquivo: `ramos/${bot}/instrucoes.md` }); } catch (err) { sair(`o bot "${bot}" está inválido: ${err.message}`); }
// BUG-28: a config segue o bot (como o gerador do /admin): sem produtos, pagamentos ou entrega se o bot não usa.
// Marcas do modelo (podem ser aninhadas, cada uma fecha com "// [fim]"): "// [bloco <nome>]" pelas etapas do bot e
// "// [atendimento <tipos>]" pelo tipo de atendimento do bot (entrega, retirada, agendamento, solicitacao).
const TIPOS = ["entrega", "retirada", "agendamento", "solicitacao"];
const usa = { produtos: info.sequencia.includes("produto"), pagamentos: info.sequencia.includes("pagamento"), entrega: info.sequencia.includes("produto") || info.sequencia.includes("endereco") };
const blocos = (txt) => {
  const out = [], pilha = [];
  for (const l of txt.split("\n")) {
    const ini = l.match(/^\s*\/\/ \[bloco (\w+)\]\s*$/), tip = l.match(/^\s*\/\/ \[atendimento ([a-z ]+)\]\s*$/);
    if (ini) { if (!Object.hasOwn(usa, ini[1])) sair(`bloco desconhecido no modelo: ${ini[1]}`); pilha.push(usa[ini[1]]); continue; }
    if (tip) {
      const tipos = tip[1].trim().split(/\s+/);
      for (const t of tipos) if (!TIPOS.includes(t)) sair(`tipo de atendimento desconhecido no modelo: ${t}`);
      pilha.push(tipos.includes(info.atendimento)); continue;
    }
    if (/^\s*\/\/ \[fim\]\s*$/.test(l)) { if (!pilha.length) sair("modelo com [fim] sem bloco aberto"); pilha.pop(); continue; }
    if (pilha.every(Boolean)) out.push(l);
  }
  if (pilha.length) sair("modelo com bloco sem [fim]");
  return out.join("\n");
};
const modelo = blocos(fs.readFileSync(path.join(raiz, "clientes", "_modelo", "config.js"), "utf8"));
const ENV = slug.toUpperCase().replace(/-/g, "_");
const conteudo = modelo
  .replace(/^\/\/ MODELO de cliente[\s\S]*?\n\/\/\n/, `// Cliente ${slug}. Criado por \`npm run novo-cliente\`. Explicação dos campos: comentários abaixo e docs/clientes.md.\n//\n`)
  .replace(/^\/\/ Blocos marcados[\s\S]*?\n(?=export default)/m, `// Bot "${bot}", atendimento "${info.atendimento}": só ficaram os campos que esse bot usa.\n`)
  .replaceAll("__SLUG__", slug).replaceAll("SLUG_ENV", ENV).replaceAll("__BOT__", bot).replaceAll("__NOME__", (nome || slug).replace(/["\\]/g, ""))
  .replace(/\n{3,}/g, "\n\n"); // blocos tirados não deixam buracos

let idx = fs.readFileSync(indice, "utf8");
const ident = "c_" + slug.replace(/-/g, "_");
const MARCA_IMP = "// novo-cliente: imports acima desta linha", MARCA_LISTA = "  // novo-cliente: itens acima desta linha";
if (!idx.includes(MARCA_IMP) || !idx.includes(MARCA_LISTA)) sair("clientes/index.js sem as marcas do novo-cliente");
idx = idx.replace(MARCA_IMP, `import ${ident} from "./${slug}/config.js";\n${MARCA_IMP}`).replace(MARCA_LISTA, `  ${ident},\n${MARCA_LISTA}`);

fs.mkdirSync(pasta, { recursive: true });
fs.writeFileSync(path.join(pasta, "config.js"), conteudo);
fs.writeFileSync(indice, idx);
console.log(`Criado clientes/${slug}/config.js (bot "${bot}", atendimento "${info.atendimento}", status "teste", ativo: false) e registrado em clientes/index.js.
Próximos passos (docs/clientes.md):
  1. Edite clientes/${slug}/config.js (${["nome", ...(usa.produtos ? [info.atendimento === "agendamento" ? "serviços e preços de tabela" : "produtos e preços"] : []), ...(usa.pagamentos ? ["pagamentos"] : []), "horário", ...(usa.entrega ? ["entrega"] : []), "privacidade"].join(", ")}).
  2. Peça ao Thiago para criar na Vercel (só ele cola os valores):
       WA_PHONE_ID__${ENV}   EQUIPE_WA__${ENV}   PAINEL_SENHA__${ENV}
       opcionais: ${usa.pagamentos ? `PIX_CHAVE__${ENV}   ` : ""}WA_TOKEN__${ENV}
  3. npm test (tem de passar) e publique.
  4. O cliente nasce com ativo: false (não atende nem abre o painel). Depois de conferir tudo e com o OK do Thiago,
     mude para ativo: true e publique de novo.`);
