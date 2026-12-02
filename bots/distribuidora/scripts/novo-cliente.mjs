#!/usr/bin/env node
// Cria clientes/<slug>/config.js a partir de clientes/_modelo/config.js e registra em clientes/index.js.
// Uso: npm run novo-cliente -- <slug> ["Nome do negócio"]      (opção de teste: --raiz <pasta>)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const iRaiz = args.indexOf("--raiz");
const raiz = iRaiz >= 0 ? path.resolve(args.splice(iRaiz, 2)[1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [slug, nome] = args;
const sair = (msg) => { console.error("novo-cliente: " + msg); process.exit(1); };

if (!slug || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug) || slug.startsWith("_")) sair("informe um slug com 2 a 41 caracteres: letras minúsculas, números e '-' (ex.: pizzaria-centro)");
const pasta = path.join(raiz, "clientes", slug);
const indice = path.join(raiz, "clientes", "index.js");
if (fs.existsSync(pasta)) sair(`clientes/${slug} já existe`);
const modelo = fs.readFileSync(path.join(raiz, "clientes", "_modelo", "config.js"), "utf8");
const ENV = slug.toUpperCase().replace(/-/g, "_");
const conteudo = modelo
  .replace(/^\/\/ MODELO de cliente[\s\S]*?\n\/\/\n/, `// Cliente ${slug}. Criado por \`npm run novo-cliente\`. Explicação dos campos: comentários abaixo e docs/clientes.md.\n//\n`)
  .replaceAll("__SLUG__", slug).replaceAll("SLUG_ENV", ENV).replaceAll("__NOME__", (nome || slug).replace(/["\\]/g, ""));

let idx = fs.readFileSync(indice, "utf8");
const ident = "c_" + slug.replace(/-/g, "_");
const MARCA_IMP = "// novo-cliente: imports acima desta linha", MARCA_LISTA = "  // novo-cliente: itens acima desta linha";
if (!idx.includes(MARCA_IMP) || !idx.includes(MARCA_LISTA)) sair("clientes/index.js sem as marcas do novo-cliente");
idx = idx.replace(MARCA_IMP, `import ${ident} from "./${slug}/config.js";\n${MARCA_IMP}`).replace(MARCA_LISTA, `  ${ident},\n${MARCA_LISTA}`);

fs.mkdirSync(pasta, { recursive: true });
fs.writeFileSync(path.join(pasta, "config.js"), conteudo);
fs.writeFileSync(indice, idx);
console.log(`Criado clientes/${slug}/config.js e registrado em clientes/index.js.
Próximos passos (docs/clientes.md):
  1. Edite clientes/${slug}/config.js (nome, produtos, preços, pagamentos, horário, entrega).
  2. Peça ao Thiago para criar na Vercel (só ele cola os valores):
       WA_PHONE_ID__${ENV}   EQUIPE_WA__${ENV}   PAINEL_SENHA__${ENV}
       opcionais: PIX_CHAVE__${ENV}   WA_TOKEN__${ENV}
  3. npm test (tem de passar) e publique.
  4. O cliente nasce com ativo: false (não atende nem abre o painel). Depois de conferir tudo e com o OK do Thiago,
     mude para ativo: true e publique de novo.`);
