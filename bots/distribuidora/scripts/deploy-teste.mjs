// Publica o que está no repositório (esta pasta, respeitando .vercelignore) no projeto de TESTE da Vercel.
// Uso: NODE_USE_ENV_PROXY=1 node scripts/deploy-teste.mjs        (só lista os arquivos)
//      NODE_USE_ENV_PROXY=1 node scripts/deploy-teste.mjs --ir   (roda npm test e, se tudo passar, publica)
// Sem token no arquivo: o acesso à API da Vercel vem do ambiente (proxy da sessão ou VERCEL_TOKEN da pessoa).
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEAM = "team_Vs653irnpf1DZuL1Drxb7Rwi", PROJ = "prj_TH1YPh6hMtRR1aME0vAHAG4swyj0", NOME = "bot-distribuidora-teste";
const ign = fs.readFileSync(path.join(RAIZ, ".vercelignore"), "utf8").split("\n").map(s => s.trim()).filter(s => s && !s.startsWith("#"));
const re = ign.map(p => new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + (p.endsWith("/") ? "" : "($|/)")));
const arquivos = [];
(function andar(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const abs = path.join(d, e.name), rel = path.relative(RAIZ, abs) + (e.isDirectory() ? "/" : "");
  if (rel.startsWith("node_modules/") || re.some(r => r.test(rel))) continue; if (e.isDirectory()) andar(abs); else arquivos.push(rel); } })(RAIZ);
console.log(arquivos.join("\n"));
if (process.argv[2] !== "--ir") process.exit(0);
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
