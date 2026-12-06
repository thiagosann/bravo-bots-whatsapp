// Publica o que está no repositório (esta pasta, respeitando .vercelignore) no projeto de TESTE da Vercel.
// Uso: NODE_USE_ENV_PROXY=1 node scripts/deploy-teste.mjs        (só lista os arquivos)
//      NODE_USE_ENV_PROXY=1 node scripts/deploy-teste.mjs --ir   (roda npm test e, se tudo passar, publica)
// Sem token no arquivo: o acesso à API da Vercel vem do ambiente (proxy da sessão ou VERCEL_TOKEN da pessoa).
// N-24: além do .vercelignore, uma LISTA DE BLOQUEIO fixa (abaixo) confere cada arquivo que seria enviado; se achar algum,
// lista, recusa e para (nada é testado nem publicado). Opção de teste: --raiz <pasta> (só faz sentido sem --ir).
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const args = process.argv.slice(2);
const iRaiz = args.indexOf("--raiz");
const RAIZ = iRaiz >= 0 ? path.resolve(args[iRaiz + 1] || ".") : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IR = args.includes("--ir");
if (IR && iRaiz >= 0) { console.error("deploy-teste: --raiz não pode ser usado com --ir (publica só a pasta do repositório)"); process.exit(2); }
// Bloqueio fixo (vale mesmo que o .vercelignore seja apagado ou mude): segredos, chaves, git, dependências, logs, config local da Vercel
const BLOQUEIO = [
  [(p, nome) => nome.startsWith(".env"), ".env*"],
  [(p, nome) => /\.(pem|key|p12|pfx|crt)$/i.test(nome), "*.pem / *.key / certificado"],
  [(p) => p.split("/").some(s => s === ".git" || s === ".vercel" || s === "node_modules"), ".git/, .vercel/ ou node_modules/"],
  [(p, nome) => /secret|token|senha|password|credential/i.test(nome), "nome com secret/token/senha/credential"],
  [(p, nome) => /\.log$/i.test(nome) || nome === ".npmrc" || nome === "id_rsa" || nome.startsWith("id_ed25519"), "*.log, .npmrc ou chave SSH"],
];
export const bloqueado = (rel) => { const nome = rel.split("/").at(-1); const b = BLOQUEIO.find(([f]) => f(rel, nome)); return b ? b[1] : ""; };
const TEAM = "team_Vs653irnpf1DZuL1Drxb7Rwi", PROJ = "prj_TH1YPh6hMtRR1aME0vAHAG4swyj0", NOME = "bot-distribuidora-teste";
const ign = fs.readFileSync(path.join(RAIZ, ".vercelignore"), "utf8").split("\n").map(s => s.trim()).filter(s => s && !s.startsWith("#"));
const re = ign.map(p => new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + (p.endsWith("/") ? "" : "($|/)")));
const arquivos = [];
(function andar(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const abs = path.join(d, e.name), rel = path.relative(RAIZ, abs).split(path.sep).join("/") + (e.isDirectory() ? "/" : "");
  if (re.some(r => r.test(rel))) continue;
  if (e.isDirectory()) { if (bloqueado(rel.slice(0, -1) + "/x")) arquivos.push(rel); else andar(abs); } else arquivos.push(rel); } })(RAIZ);
console.log(arquivos.join("\n"));
const ruins = arquivos.map(a => [a, bloqueado(a.endsWith("/") ? a + "x" : a)]).filter(([, b]) => b);
if (ruins.length) {
  console.error(`\ndeploy-teste: RECUSADO. ${ruins.length} arquivo(s) da lista de bloqueio iriam para a Vercel:\n${ruins.map(([a, b]) => `  ${a}  (${b})`).join("\n")}\nTire da pasta (ou ponha no .vercelignore, se não for segredo) e rode de novo. Nada foi testado nem publicado.`);
  process.exit(1);
}
if (!IR) process.exit(0);
execSync("npm test", { cwd: RAIZ, stdio: "inherit" }); // falhou → para aqui, nada é publicado
const H = { Authorization: `Bearer ${process.env.VERCEL_TOKEN || "dummy"}` };
const files = [];
for (const f of arquivos) {
  const buf = fs.readFileSync(path.join(RAIZ, f)); const sha = crypto.createHash("sha1").update(buf).digest("hex");
  const r = await fetch(`https://api.vercel.com/v2/files?teamId=${TEAM}`, { method: "POST", headers: { ...H, "Content-Type": "application/octet-stream", "x-vercel-digest": sha, "Content-Length": String(buf.length) }, body: buf });
  if (!r.ok) throw new Error(f + " " + r.status + " " + await r.text());
  files.push({ file: f, sha, size: buf.length });
}
const r = await fetch(`https://api.vercel.com/v13/deployments?teamId=${TEAM}&skipAutoDetectionConfirmation=1`, { method: "POST", headers: { ...H, "Content-Type": "application/json" },
  body: JSON.stringify({ name: NOME, project: PROJ, target: "production", files, projectSettings: { framework: null } }) });
const d = await r.json(); console.log(r.status, d.id, d.url, d.readyState, d.error ? JSON.stringify(d.error) : "");
