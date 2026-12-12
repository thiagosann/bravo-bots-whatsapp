// Painel admin da Bravo (/admin): visão geral, bots, clientes (só agregados), checklist de integração e gerador de config.
// Acesso: Basic auth com a senha ADMIN_SENHA (mesmo esquema dos painéis; justificativa no LEIA.md).
//   sem ADMIN_SENHA = 401 para tudo (sem dica) · senha errada = 401 · 10 erros em 15 min por IP = 429 (chave adm:rl:<hash>)
//   na Vercel, ADMIN_SENHA com menos de 20 caracteres = 503 "senha fraca" só para quem acerta a senha.
// Isolamento: o admin vê só números e horas por cliente (nada de nome, telefone, endereço ou texto de conversa); os dados
// detalhados ficam em /painel/<slug>, que pede a senha do próprio cliente. Nenhum valor de variável aparece aqui.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CLIENTES, contexto, senhasRepetidas } from "../lib/clientes.js";
import { gerarCsrf, csrfValido } from "../lib/csrf.js";
import { tetosIA } from "../lib/ia.js";
import { BOTS, botPorId, PASTA_RAMOS } from "../lib/bots.js";
import { listarBots, listarClientes } from "../lib/registro.js";
import { bancoOk, naVercel, redisConfigurado, storeAdmin } from "../lib/store.js";
import { VERSAO, commitCurto } from "../lib/versao.js";
import { brl } from "../lib/fluxo.js";
import { FUSO_PADRAO } from "../lib/tempo.js";
import { checklist, alertasCliente, itensGlobais, gerarConfig, sugerirSlug, situacao, NOME_SITUACAO, MIN_SENHA, SLUG_RE, DIAS_SEMANA, PAGAMENTOS_BASE,
  secoesBot, lerFiltros, filtrarClientes, ORDENS } from "../lib/admin.js";
import { esc, comSeg, erroPainel, origemOk, LIMITE_TENTATIVAS, BLOQUEIO_SEG } from "./painel.js";
import { log } from "../lib/log.js";

const REALM = 'Basic realm="Admin Bravo", charset="UTF-8"';
const pedeSenha = () => new Response("Senha necessária", { status: 401, headers: { "WWW-Authenticate": REALM, "Content-Type": "text/plain; charset=utf-8" } });
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
const senhaAdmin = () => String(process.env.ADMIN_SENHA ?? "").trim();

// ---------- acesso ----------
function senhaDigitada(request) {
  const h = request.headers.get("authorization") || "";
  if (!h.startsWith("Basic ")) return null;
  const dec = Buffer.from(h.slice(6), "base64").toString("utf8");
  const i = dec.indexOf(":");
  return i < 0 ? null : dec.slice(i + 1);
}
const ipId = (request) => {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip") || "local";
  return crypto.createHash("sha256").update("admin|" + ip).digest("hex").slice(0, 24); // não guarda o IP
};
// Limite de tentativas: no Redis (chave global adm:rl:<hash>); sem banco ou com o banco fora, em memória (por instância).
const memRl = new Map();
const limiteMem = {
  async falhasSenha(id) { const x = memRl.get(id); return x && x.ate > Date.now() ? x.n : 0; },
  async registrarFalhaSenha(id, seg) { const x = memRl.get(id); const n = x && x.ate > Date.now() ? x.n + 1 : 1; memRl.set(id, { n, ate: x && x.ate > Date.now() ? x.ate : Date.now() + seg * 1000 }); if (memRl.size > 5000) memRl.clear(); return n; },
  async limparFalhasSenha(id) { memRl.delete(id); },
};
async function limite(fn) {
  if (bancoOk()) { try { return await fn(storeAdmin()); } catch (err) { log("admin_limite_sem_banco", { codigo: String(err?.code || "erro").slice(0, 40) }, "aviso"); } }
  return fn(limiteMem);
}
// Cache curto do resumo (N-27 c): 60 s em memória por instância; o botão "Atualizar agora" (POST com CSRF) limpa.
// Não guarda resultado com erro de banco. A chave muda se a lista de clientes ou o banco mudar.
const cacheResumo = { ms: 60e3, agora: () => Date.now(), val: null };
export const _teste = {
  limparLimiteMemoria: () => memRl.clear(),
  limparCache: () => { cacheResumo.val = null; },
  cache: (o) => { Object.assign(cacheResumo, o); cacheResumo.val = null; },
};

async function entrar(request, nonce) {
  const senha = senhaAdmin();
  if (!senha) return pedeSenha(); // sem a variável: igual a senha errada (sem dica)
  const id = ipId(request);
  const falhas = await limite(l => l.falhasSenha(id));
  if (falhas >= LIMITE_TENTATIVAS) return new Response("Muitas tentativas de senha. Tente de novo em 15 minutos.", { status: 429, headers: { "Retry-After": String(BLOQUEIO_SEG) } });
  const dada = senhaDigitada(request);
  if (dada === null || !crypto.timingSafeEqual(hash(dada), hash(senha))) {
    if (request.headers.get("authorization")) { // o 1º acesso sem senha (o navegador ainda vai pedir) não conta
      const n = await limite(l => l.registrarFalhaSenha(id, BLOQUEIO_SEG));
      if (n >= LIMITE_TENTATIVAS) log("admin_bloqueado", {}, "aviso");
    }
    return pedeSenha();
  }
  if (falhas) await limite(l => l.limparFalhasSenha(id));
  // N-19: ADMIN_SENHA igual à senha de algum painel = admin desligado (só quem acerta a senha vê o motivo e os slugs)
  const rep = senhasRepetidas();
  if (rep.admin.length) {
    log("senhas_repetidas", { admin: true, clientes: rep.admin.length }, "erro");
    return html(pagina("Senhas repetidas", `<p class="alerta">⚠️ <b>Senhas repetidas</b>: a <code>ADMIN_SENHA</code> é igual à senha do painel de ${rep.admin.map(s => `<code>${esc(s)}</code>`).join(", ")}. O admin (e esse painel) ficam desligados até cada senha ser trocada na Vercel por uma diferente (gerenciador de senhas, 32+ caracteres) e o projeto ser publicado de novo.</p>`, nonce), 503);
  }
  if (naVercel() && senha.length < MIN_SENHA) {
    log("admin_senha_fraca", {}, "erro");
    return html(pagina("Senha fraca", `<p class="alerta">⚠️ <b>Senha do admin fraca</b> (menos de ${MIN_SENHA} caracteres). O admin fica desligado até a variável <code>ADMIN_SENHA</code> ser trocada na Vercel e o projeto ser publicado de novo.</p>`, nonce), 503);
  }
  return null;
}
// N-27: token com carimbo de tempo e parte aleatória (lib/csrf.js); muda a cada página e vence em 12 h
export const tokenCsrf = (agora = Date.now()) => gerarCsrf(senhaAdmin(), "admin", agora);
function csrfOk(request, f) {
  if (!origemOk(request)) return false;
  return csrfValido(String(f.get("csrf") || ""), senhaAdmin(), "admin");
}

// ---------- rotas ----------
function rota(request) {
  const u = new URL(request.url);
  const m = u.pathname.match(/^\/admin(?:\/([^/]+))?(?:\/([^/]+))?\/?$/);
  const dec = (x) => { try { return decodeURIComponent(x); } catch { return "?"; } }; // %E0 malformado = página inexistente
  if (m) return { p: dec(m[1] || ""), c: m[2] ? dec(m[2]) : "" };
  if (/^\/api\/admin\/?$/.test(u.pathname)) return { p: u.searchParams.get("p") || "", c: u.searchParams.get("c") || "" };
  return { p: "?", c: "" };
}
export async function GET(request) { return responder(request, "GET"); }
export async function POST(request) { return responder(request, "POST"); }
async function responder(request, metodo) {
  const nonce = crypto.randomBytes(16).toString("base64");
  let r;
  try {
    r = await entrar(request, nonce);
    if (!r) r = await (metodo === "POST" ? postAdmin(request, nonce) : getAdmin(request, nonce));
  } catch (err) { r = erroPainel(err, "admin_" + metodo.toLowerCase()); }
  r.headers.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);
  r.headers.set("X-Robots-Tag", "noindex, nofollow");
  r.headers.set("Cache-Control", "no-store");
  return comSeg(r);
}
async function getAdmin(request, nonce) {
  const { p, c } = rota(request);
  const origem = new URL(request.url).origin;
  if (p === "") return visaoGeral(nonce);
  if (p === "bots" && !c) return paginaBots(nonce);
  if (p === "bots" && c) return paginaBot(c, nonce);
  if (p === "clientes" && !c) return paginaClientes(nonce, lerFiltros(new URL(request.url).searchParams));
  if ((p === "clientes" && c) || (p === "cliente" && c)) return paginaChecklist(c, origem, nonce);
  if (p === "novo-cliente" && !c) return paginaNovo(nonce, {});
  return naoEncontrado(nonce);
}
async function postAdmin(request, nonce) {
  const { p, c } = rota(request);
  const f = new URLSearchParams(await request.text());
  if (!csrfOk(request, f)) return new Response("Pedido recusado (origem inválida). Recarregue a página.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (p === "atualizar" && !c) { // limpa o cache do resumo e volta para a tela (só endereços do próprio admin)
    cacheResumo.val = null;
    const v = String(f.get("volta") || "");
    const volta = v.length <= 300 && /^\/admin(\/clientes)?(\?[A-Za-z0-9=&%._+-]*)?$/.test(v) ? v : "/admin";
    return new Response(null, { status: 303, headers: { Location: volta } });
  }
  if (p !== "novo-cliente" || c) return naoEncontrado(nonce);
  const dados = { nome: f.get("nome"), slug: f.get("slug"), bot: f.get("bot"), dias: f.getAll("dias"), abre: f.get("abre"), fecha: f.get("fecha"),
    h24: f.get("h24") === "1", taxa: f.get("taxa"), pagamentos: f.getAll("pagamentos"), area: f.get("area") };
  const g = gerarConfig(dados);
  if (!g.erros.length && f.get("acao") === "baixar")
    return new Response(g.texto, { status: 200, headers: { "Content-Type": "text/javascript; charset=utf-8", "Content-Disposition": `attachment; filename="config.js"` } });
  return paginaNovo(nonce, { dados, g }, g.erros.length ? 400 : 200);
}

// ---------- dados ----------
const hora = (ms, fuso = FUSO_PADRAO) => new Date(ms).toLocaleString("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
// Resumo (só números) de cada cliente, lido pelas funções do store do próprio cliente (prefixo t:<slug>:).
// null = sem banco; { erro } = o banco falhou para esse cliente.
async function resumos(lista) {
  if (!bancoOk()) return new Map();
  const pares = await Promise.all(lista.map(async (c) => {
    if (!SLUG_RE.test(c?.slug || "")) return [c?.slug, { erro: true }];
    try { return [c.slug, await contexto(c).st.resumoAdmin({ conversas: c.conversas !== false })]; }
    catch (err) { log("admin_resumo_falhou", { cliente: c.slug, codigo: String(err?.code || err?.name || "erro").slice(0, 40) }, "aviso"); return [c.slug, { erro: true }]; }
  }));
  return new Map(pares);
}
async function resumosCache() {
  const agora = cacheResumo.agora();
  const chave = `${bancoOk()}|${redisConfigurado()}|${CLIENTES.map(c => c?.slug).join(",")}`;
  const v = cacheResumo.val;
  if (v && v.chave === chave && agora - v.em >= 0 && agora - v.em < cacheResumo.ms) return { mapa: v.mapa, idade: agora - v.em };
  const mapa = await resumos(CLIENTES);
  cacheResumo.val = cacheResumo.ms > 0 && mapa.size && ![...mapa.values()].some(r => r?.erro) ? { chave, em: agora, mapa } : null;
  return { mapa, idade: 0 };
}
// "atualizado há X s" + botão que limpa o cache (POST com CSRF) e volta para `volta`
const atualizado = (idade, volta) => (!bancoOk() ? "" : `<form method="post" action="/admin/atualizar" class="upd"><span class="fraco">Números atualizados há ${Math.max(0, Math.round(idade / 1000))} s (guardados por até ${Math.round(cacheResumo.ms / 1000)} s).</span>
<input type="hidden" name="csrf" value="${tokenCsrf()}"><input type="hidden" name="volta" value="${esc(volta)}"><button>Atualizar agora</button></form>`);
const SEM_BANCO = `<p class="alerta">⚠️ <b>Banco não configurado</b>: os números (pedidos, conversas, falhas) não estão disponíveis. O resto (bots, clientes, variáveis) é lido do repositório e das variáveis.</p>`;

// ---------- páginas ----------
const html = (corpo, status = 200) => new Response(corpo, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const naoEncontrado = (nonce) => html(pagina("Não encontrado", `<p>Página não encontrada. <a href="/admin">Voltar à visão geral</a>.</p>`, nonce), 404);
const NAV = [["", "Visão geral"], ["bots", "Bots"], ["clientes", "Clientes"], ["novo-cliente", "Novo cliente"]];
function pagina(titulo, corpo, nonce, { ativo = null, script = "" } = {}) {
  const nav = NAV.map(([p, n]) => p === ativo ? `<b>${n}</b>` : `<a href="/admin${p ? "/" + p : ""}">${n}</a>`).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(titulo)} · Admin Bravo</title>
<style nonce="${nonce}">:root{color-scheme:light dark;--bg:#f4f3ef;--fg:#151515;--card:#fff;--borda:#ddd;--fraco:#6b6b6b;--ok:#2e7d4f;--falta:#b3261e;--info:#2f6fb5;--alerta-bg:#fde8e8;--alerta-fg:#8a1c1c;--chip:#0000000f}
@media(prefers-color-scheme:dark){:root{--bg:#151515;--fg:#eee;--card:#222;--borda:#333;--fraco:#a0a0a0;--ok:#6cc58f;--falta:#ff8a80;--info:#8ab4f8;--alerta-bg:#3a1f1f;--alerta-fg:#ffb4ab;--chip:#ffffff14}}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--fg)}main{max-width:980px;margin:0 auto;padding:16px}
h1{font-size:21px;margin:4px 0 12px}h2{font-size:17px;margin:18px 0 8px}a{color:var(--info)}nav.top{display:flex;flex-wrap:wrap;gap:6px 16px;margin-bottom:10px;font-size:15px}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}.card{background:var(--card);border:1px solid var(--borda);border-radius:10px;padding:10px 12px;min-width:0;overflow-wrap:anywhere}
.num{font-size:26px;font-weight:700}.fraco{color:var(--fraco);font-size:13px}.chip{display:inline-block;font-size:12px;padding:1px 8px;border-radius:99px;background:var(--chip);margin-right:4px}
.alerta{background:var(--alerta-bg);color:var(--alerta-fg);border-radius:8px;padding:8px 12px;margin:8px 0}ul{padding-left:20px;margin:6px 0}dl{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:6px 0}dt{color:var(--fraco)}dd{margin:0}
.ck{list-style:none;padding:0}.ck li{background:var(--card);border:1px solid var(--borda);border-radius:10px;padding:8px 12px;margin-bottom:6px}.ck .faca{font-size:14px;margin-top:4px}.ck li.falta{border-left:5px solid var(--falta)}.ck li.ok{border-left:5px solid var(--ok)}
code,pre,textarea{font:13px ui-monospace,monospace}pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0}textarea{width:100%;min-height:340px;background:var(--card);color:var(--fg);border:1px solid var(--borda);border-radius:8px;padding:8px}
input[type=text],input[type=time],select{font:inherit;padding:6px 8px;border:1px solid var(--borda);border-radius:8px;background:var(--card);color:var(--fg);width:100%;max-width:420px}label{display:block;margin:8px 0 2px;font-weight:600}.inl label{display:inline-flex;gap:4px;font-weight:400;margin-right:12px}
button{font:inherit;border:0;border-radius:8px;padding:8px 14px;background:var(--fg);color:var(--bg);cursor:pointer;margin:10px 8px 0 0}.err{color:var(--falta)}
.txt{white-space:pre-wrap;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid var(--borda);padding:4px 6px;text-align:left;vertical-align:top}td.txt{min-width:0}.tw{overflow-x:auto}
ol.tri{padding-left:22px}ol.tri li{margin-bottom:8px}.upd{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:6px 0}.upd button{margin:0;padding:5px 10px;font-size:13px}
.filtro{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-end;margin:8px 0}.filtro label{margin:0;font-weight:400;font-size:13px}.filtro input,.filtro select{max-width:200px}.filtro button{margin:0}
.gr{display:flex;align-items:flex-end;gap:2px;height:110px;margin:4px 0 2px}.col{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;font-size:10px}
.bar{width:100%;background:var(--info);border-radius:3px 3px 0 0}.bar.ruim{background:var(--falta)}.eixo{display:flex;gap:2px;font-size:10px;color:var(--fraco)}.eixo span{flex:1;min-width:0;text-align:center;overflow:hidden}
${Array.from({ length: 21 }, (_, i) => `.b${i}{height:${i * 4}%}`).join("")}.tl{list-style:none;padding:0}.tl li{border-left:3px solid var(--info);padding:2px 10px;margin-bottom:6px}</style></head>
<body><main><nav class="top">${nav}</nav><h1>${esc(titulo)}</h1>${corpo}</main>${script ? `<script nonce="${nonce}">${script}</script>` : ""}</body></html>`;
}

async function visaoGeral(nonce) {
  const bots = listarBots(), clis = listarClientes();
  const por = { teste: 0, producao: 0, inativo: 0 };
  for (const c of CLIENTES) por[situacao(c)]++;
  const { mapa: rs, idade } = await resumosCache();
  const globais = itensGlobais().filter(i => i.estado !== "ok");
  const ruins = bots.filter(b => !b.valido);
  const cards = CLIENTES.map((c, i) => {
    const r = rs.get(c?.slug);
    const al = alertasCliente(c, r && !r.erro ? r : null);
    if (r?.erro) al.push("não foi possível ler o banco deste cliente agora");
    return `<div class="card"><b>${esc(c?.nome || "(sem nome)")}</b> <span class="chip">${esc(NOME_SITUACAO[situacao(c)])}</span><div class="fraco">${esc(c?.slug || "")} · bot ${esc(c?.bot || "?")}</div>
${al.length ? `<ul class="err">${al.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : `<p class="fraco">Sem alertas${rs.size ? "" : " (sem banco: alertas do dia indisponíveis)"}.</p>`}
${SLUG_RE.test(c?.slug || "") ? `<a href="/admin/clientes/${esc(c.slug)}">Checklist de integração</a>` : ""}</div>`;
  }).join("");
  const corpo = `${bancoOk() ? "" : SEM_BANCO}${atualizado(idade, "/admin")}
<div class="g"><div class="card"><div class="fraco">Bots</div><div class="num">${bots.length - ruins.length}</div><div class="fraco">${ruins.length ? `<span class="err">${ruins.length} com erro de carga</span>` : "todos carregados"}</div></div>
<div class="card"><div class="fraco">Clientes</div><div class="num">${CLIENTES.length}</div><div class="fraco">teste ${por.teste} · produção ${por.producao} · inativo ${por.inativo}</div></div></div>
${globais.length ? `<h2>Configuração geral</h2><ul class="ck">${globais.map(itemCk).join("")}</ul>` : ""}
${ruins.length ? `<p class="alerta">⚠️ Bot com erro de carga: ${ruins.map(b => esc(b.id)).join(", ")}. Veja <a href="/admin/bots">Bots</a>.</p>` : ""}
<h2>Alertas por cliente</h2><div class="g">${cards || "<p>Nenhum cliente cadastrado.</p>"}</div>
<p class="fraco">${clis.filter(c => !c.valido).length} cliente(s) com configuração inválida. O admin mostra só totais; pedidos e conversas ficam no painel de cada cliente (senha do cliente).</p>`;
  return html(pagina("Visão geral", corpo, nonce, { ativo: "" }));
}

const linkBot = (id) => `/admin/bots/${encodeURIComponent(id)}`;
const nomeStatus = (st) => (st === "producao" ? "produção" : st === "teste" ? "teste" : "?");
function cartaoBot(b) {
  if (!b.valido) return `<div class="card"><b><code>${esc(b.id)}</code></b> <span class="chip err">erro de carga</span><p class="err">${esc(String(b.erro || "").slice(0, 300))}</p><p class="fraco">Corrija ramos/${esc(b.id)}/instrucoes.md (formato em docs/instrucoes-bot.md) e rode npm test. Clientes que apontam para ele ficam fora do ar${b.clientes.length ? `: ${b.clientes.map(esc).join(", ")}` : ""}.</p><a href="${esc(linkBot(b.id))}">Ver detalhes</a></div>`;
  return `<div class="card"><b>${esc(b.nome)}</b> <span class="chip">${nomeStatus(b.status)}</span>${b.clientes.length ? "" : ` <span class="chip">disponível, sem cliente</span>`}<dl><dt>id</dt><dd><code>${esc(b.id)}</code></dd><dt>ramo</dt><dd>${esc(b.ramo)}</dd><dt>versão</dt><dd>${esc(b.versao)}</dd><dt>atendimento</dt><dd>${esc(b.atendimento || "")}</dd><dt>etapas</dt><dd>${b.etapas}</dd>
<dt>clientes</dt><dd>${b.clientes.length ? b.clientes.map(s => `<a href="/admin/clientes/${esc(s)}">${esc(s)}</a>`).join(", ") : "nenhum"}</dd></dl><a href="${esc(linkBot(b.id))}">Ver instruções</a></div>`;
}
function paginaBots(nonce) {
  const todos = listarBots();
  const usados = todos.filter(b => b.valido && b.clientes.length), livres = todos.filter(b => b.valido && !b.clientes.length), ruins = todos.filter(b => !b.valido);
  const grade = (l, vazio) => `<div class="g">${l.map(cartaoBot).join("") || `<p class="fraco">${vazio}</p>`}</div>`;
  const corpo = `<p class="fraco">Cada bot é um arquivo ramos/&lt;id&gt;/instrucoes.md no repositório (pastas começadas por "_" ficam fora). Bot novo: <code>npm run novo-bot</code>.</p>
<h2>Em uso (${usados.length})</h2>${grade(usados, "Nenhum bot com cliente.")}
<h2>Disponíveis, sem cliente (${livres.length})</h2><p class="fraco">Modelos prontos em ramos/ que nenhum cliente usa ainda. Para usar: <a href="/admin/novo-cliente">Novo cliente</a>. O status (teste/produção) é o do MD.</p>${grade(livres, "Nenhum.")}
${ruins.length ? `<h2>Com erro de carga (${ruins.length})</h2>${grade(ruins, "")}` : ""}`;
  return html(pagina("Bots", corpo, nonce, { ativo: "bots" }));
}

// Página de um bot: cabeçalho, clientes e as instruções do MD em seções (tudo escapado; nada do MD vira HTML).
function lerMdBruto(id) { // só para bot com erro de carga; id vem do registro (nome de pasta lido do disco), nunca da URL
  try { const t = fs.readFileSync(path.join(PASTA_RAMOS, id, "instrucoes.md"), "utf8"); return t.length > 65536 ? t.slice(0, 65536) + "\n[cortado]" : t; } catch { return null; }
}
function paginaBot(id, nonce) {
  const b = listarBots().find(x => x.id === id);
  if (!b) return naoEncontrado(nonce);
  const clis = b.clientes.length ? b.clientes.map(s => `<a href="/admin/clientes/${esc(s)}">${esc(s)}</a>`).join(", ") : "nenhum (disponível, sem cliente)";
  if (!b.valido) {
    const md = lerMdBruto(b.id);
    const corpo = `<p><span class="chip err">erro de carga</span> clientes: ${clis}</p>
<h2>Erro do parser</h2><p class="alerta txt">${esc(String(b.erro || "").slice(0, 2000))}</p>
<p class="fraco">Corrija ramos/${esc(b.id)}/instrucoes.md (formato em docs/instrucoes-bot.md), rode <code>npm test</code> e publique. Clientes que apontam para este bot ficam fora do ar.</p>
${md != null ? `<details><summary>Ver o arquivo como está (texto puro)</summary><pre>${esc(md)}</pre></details>` : ""}`;
    return html(pagina(`Bot · ${b.id}`, corpo, nonce, { ativo: null }));
  }
  const x = secoesBot(botPorId(b.id));
  const tabela = (cab, linhas) => `<div class="tw"><table><thead><tr>${cab.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${linhas.join("")}</tbody></table></div>`;
  const det = (l) => (l.length ? `<dl>${l.map(([k, v]) => `<dt>${esc(k)}</dt><dd class="txt">${esc(v)}</dd>`).join("")}</dl>` : "");
  const lista = (l) => (l.length ? l.map(esc).join(", ") : "—");
  const corpo = `<dl><dt>nome</dt><dd>${esc(b.nome)}</dd><dt>id</dt><dd><code>${esc(b.id)}</code></dd><dt>ramo</dt><dd>${esc(b.ramo)}</dd><dt>versão</dt><dd>${esc(b.versao)}</dd>
<dt>status</dt><dd><span class="chip">${nomeStatus(b.status)}</span></dd><dt>atendimento</dt><dd>${esc(b.atendimento || "")}</dd><dt>clientes</dt><dd>${clis}</dd></dl>
<p class="fraco">Visualização do arquivo ramos/${esc(b.id)}/instrucoes.md como o motor o leu. Para mudar: edite o MD no repositório, rode <code>npm test</code> e publique. <code>{loja}</code> e outros marcadores são trocados na hora do envio.</p>
<h2>Tom</h2><div class="card txt">${esc(x.tom)}</div>
<h2>Triagem (ordem das etapas)</h2><ol class="tri">${x.triagem.map(e => `<li><b><code>${esc(e.id)}</code></b> <span class="chip">${e.tipo === "motor" ? "etapa do motor" : esc(e.tipo)}</span>${e.tipo === "motor" && !e.proprio ? ` <span class="fraco">(texto padrão)</span>` : ""}<div class="txt">${esc(e.texto)}</div>${det(e.detalhes)}</li>`).join("")}</ol>
<h2>Dados obrigatórios</h2>${tabela(["dado", "mensagem quando falta"], x.dados.map(d => `<tr><td><code>${esc(d.dado)}</code></td><td class="txt">${esc(d.motivo)}</td></tr>`))}
<h2>Validações</h2>${tabela(["regra", "valor", "padrão do motor"], x.validacoes.map(v => `<tr><td><code>${esc(v.chave)}</code></td><td>${v.valor !== v.padrao ? `<b>${esc(v.valor)}</b>` : esc(v.valor)}</td><td>${esc(v.padrao)}</td></tr>`))}
<h2>Repasse para humano</h2><dl><dt>palavras</dt><dd>${lista(x.repasse.palavras)}</dd><dt>frases</dt><dd>${lista(x.repasse.frases)}</dd><dt>escolhas</dt><dd>${lista(x.repasse.escolhas)}</dd></dl>
<h2>Proibido</h2>${x.proibido.length ? `<ul>${x.proibido.map(t => `<li class="txt">${esc(t)}</li>`).join("")}</ul>` : `<p class="fraco">Nenhum item.</p>`}
<h2>Mensagens</h2>${x.mensagens.length ? tabela(["chave", "texto"], x.mensagens.map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td class="txt">${esc(v)}</td></tr>`)) : `<p class="fraco">Nenhuma: valem os textos padrão do tipo de atendimento.</p>`}
${x.ia ? `<h2>Instruções para IA</h2><div class="card txt">${esc(x.ia)}</div>` : ""}`;
  return html(pagina(`Bot · ${b.nome}`, corpo, nonce, { ativo: null }));
}

async function paginaClientes(nonce, f = lerFiltros(null)) {
  const info = new Map(listarClientes().map(c => [c.slug, c]));
  const { mapa: rs, idade } = await resumosCache();
  const visiveis = filtrarClientes(CLIENTES, f, rs);
  const num = (r, f) => (!bancoOk() ? "banco não configurado" : !r || r.erro ? "erro ao ler o banco" : f(r));
  const cards = visiveis.map(c => {
    const i = info.get(c?.slug) || {}, r = rs.get(c?.slug), fuso = c?.fuso || FUSO_PADRAO;
    const ult = r && !r.erro ? Math.max(r.ultimoWebhook || 0, r.ultimaEntrada || 0) : 0;
    const ok = SLUG_RE.test(c?.slug || "");
    return `<div class="card"><b>${esc(c?.nome || "(sem nome)")}</b> <span class="chip">${esc(NOME_SITUACAO[situacao(c)])}</span>${i.valido ? "" : ` <span class="chip err">config inválida</span>`}
<dl><dt>slug</dt><dd><code>${esc(c?.slug || "")}</code></dd><dt>bot</dt><dd>${esc(c?.bot || "?")}</dd><dt>número</dt><dd>${i.phoneIdConfigurado ? "configurado: sim" : `<span class="err">configurado: não</span>`}</dd>
<dt>pedidos hoje</dt><dd>${num(r, x => `${x.pedidosHoje.n} · ${brl(x.pedidosHoje.total)}`)}</dd><dt>7 dias</dt><dd>${num(r, x => `${x.pedidosSemana.n} · ${brl(x.pedidosSemana.total)}`)}</dd>
<dt>conversas ativas</dt><dd>${num(r, x => (x.conversasAtivas == null ? "registro desligado" : `${x.conversasAtivas} (24 h)`))}</dd><dt>precisa de atendente</dt><dd>${num(r, x => (x.precisaAtendente == null ? "—" : x.precisaAtendente ? `<b class="err">${x.precisaAtendente}</b>` : "0"))}</dd>
<dt>última mensagem</dt><dd>${num(r, () => (ult ? esc(hora(ult, fuso)) : "nenhuma"))}</dd>
<dt>IA hoje</dt><dd>${c?.ia?.ativa === true ? "" : "desligada · "}${num(r, x => { const t = tetosIA(c); const k = x.contadores || {}; return `${k.ia_chamada || 0} chamada(s) de ${t.maxPorDia} · ${k.ia_falhou || 0} falha(s) · ${k.ia_bloqueada || 0} bloqueada(s)${x.iaPausada ? ` · <b class="err">pausada (disjuntor)</b>` : ""}`; })}</dd></dl>
${ok ? `<a href="/admin/clientes/${esc(c.slug)}">Checklist</a> · <a href="/painel/${esc(c.slug)}">Painel</a>${c.conversas !== false ? ` · <a href="/painel/${esc(c.slug)}/conversas">Conversas</a>` : ""}` : ""}</div>`;
  }).join("");
  const q = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !(k === "ordem" && v === "nome")));
  const volta = "/admin/clientes" + (q.size ? "?" + q : "");
  const bots = [...new Set(CLIENTES.map(c => c?.bot).filter(b => SLUG_RE.test(b || "")))].sort();
  const sel = (v, x) => (v === x ? " selected" : "");
  const filtro = `<form method="get" action="/admin/clientes" class="filtro" role="search">
<label>Buscar (nome ou slug)<br><input type="text" name="busca" maxlength="60" value="${esc(f.busca)}"></label>
<label>Bot<br><select name="bot"><option value="">todos</option>${bots.map(b => `<option value="${esc(b)}"${sel(f.bot, b)}>${esc(b)}</option>`).join("")}</select></label>
<label>Situação<br><select name="situacao"><option value="">todas</option>${Object.entries(NOME_SITUACAO).map(([k, n]) => `<option value="${k}"${sel(f.situacao, k)}>${esc(n)}</option>`).join("")}</select></label>
<label>Ordenar por<br><select name="ordem">${Object.entries(ORDENS).map(([k, n]) => `<option value="${k}"${sel(f.ordem, k)}>${esc(n)}</option>`).join("")}</select></label>
<button>Filtrar</button>${q.size ? ` <a href="/admin/clientes">limpar</a>` : ""}</form>
<p class="fraco" data-contagem="${visiveis.length}">${visiveis.length} de ${CLIENTES.length} cliente(s).</p>`;
  return html(pagina("Clientes", `${bancoOk() ? "" : SEM_BANCO}${atualizado(idade, volta)}${filtro}<p class="fraco">Totais sem cancelados, pelo dia da entrega. Painel e Conversas pedem a senha do próprio cliente: o admin não abre dados de pedidos nem de conversas (isolamento).</p><div class="g">${cards || `<p>${CLIENTES.length ? "Nenhum cliente com esse filtro." : "Nenhum cliente."}</p>`}</div>`, nonce, { ativo: "clientes" }));
}

const ICONE = { ok: "✅", falta: "❌", opcional: "⚪", info: "ℹ️" };
const itemCk = (i) => `<li class="${i.estado}" data-item="${esc(i.id)}">${ICONE[i.estado]} <b>${esc(i.titulo)}</b>${i.detalhe ? ` <span class="fraco">${esc(i.detalhe)}</span>` : ""}${i.faca ? `<div class="faca">${esc(i.faca)}</div>` : ""}</li>`;

async function paginaChecklist(slug, origem, nonce) {
  const cfg = SLUG_RE.test(slug) ? CLIENTES.find(c => c?.slug === slug) : null;
  if (!cfg) return naoEncontrado(nonce);
  let ultimoWebhook, hist = null, erroHist = false;
  if (bancoOk()) {
    try { hist = await contexto(cfg).st.historicoAdmin(DIAS_HIST); ultimoWebhook = hist.ultimoWebhook; }
    catch (err) { erroHist = true; ultimoWebhook = undefined; log("admin_historico_falhou", { cliente: cfg.slug, codigo: String(err?.code || err?.name || "erro").slice(0, 40) }, "aviso"); }
  }
  const itens = checklist(cfg, { origem, ultimoWebhook, hora: (ms) => hora(ms, cfg.fuso || FUSO_PADRAO) });
  const faltam = itens.filter(i => i.estado === "falta").length;
  const fuso = cfg.fuso || FUSO_PADRAO;
  const corpo = `<p><span class="chip">${esc(NOME_SITUACAO[situacao(cfg)])}</span> <code>${esc(cfg.slug)}</code> · bot ${SLUG_RE.test(cfg.bot || "") ? `<a href="/admin/bots/${esc(cfg.bot)}">${esc(cfg.bot)}</a>` : esc(cfg.bot || "?")} · ${faltam ? `<b class="err">${faltam} pendência(s)</b>` : "<b>tudo pronto</b>"}</p>
${historico(hist, erroHist, fuso)}
<h2>Checklist de integração</h2>
<label for="wh">Link do webhook (copie para a Meta › WhatsApp › Configuration › Callback URL)</label><input id="wh" type="text" readonly value="${esc(origem + "/api/webhook")}">
<ul class="ck">${itens.map(itemCk).join("")}</ul>
<p class="fraco">Os valores das variáveis nunca aparecem aqui (só se existem). Quem cola os valores na Vercel é o Thiago. Painel do cliente: <a href="/painel/${esc(cfg.slug)}">/painel/${esc(cfg.slug)}</a> (senha do cliente).</p>`;
  return html(pagina(`Checklist · ${cfg.nome || cfg.slug}`, corpo, nonce, { ativo: null }));
}

// ---------- histórico e linha do tempo (só números e horas) ----------
const DIAS_HIST = 14;
const INICIO_INSTANCIA = Date.now();
const ddmm = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
// Gráfico de barras em HTML/CSS (classes .b0-.b20 definidas no <style> com nonce; a CSP bloqueia style="..." inline)
function grafico(titulo, dias, campo, fmt = String, ruim = false) {
  const vs = dias.map(d => d[campo]), max = Math.max(0, ...vs), soma = vs.reduce((a, b) => a + b, 0);
  const cols = dias.map(d => { const v = d[campo], n = max ? Math.max(v > 0 ? 1 : 0, Math.round((v / max) * 20)) : 0;
    return `<div class="col" title="${ddmm(d.dia)}: ${esc(fmt(v))}"><span>${v ? esc(fmt(v)) : ""}</span><div class="bar b${n}${ruim ? " ruim" : ""}"></div></div>`; }).join("");
  return `<div class="card" data-grafico="${campo}"><b>${esc(titulo)}</b> <span class="fraco">${DIAS_HIST} dias: ${esc(fmt(soma))}</span><div class="gr">${cols}</div><div class="eixo">${dias.map((d, i) => `<span>${i % 2 === dias.length % 2 ? "" : ddmm(d.dia).slice(0, 2)}</span>`).join("")}</div></div>`;
}
const reais = (v) => (v >= 1000 ? `${(Math.round(v / 100) / 10).toLocaleString("pt-BR")} mil` : String(Math.round(v)));
function historico(h, erro, fuso) {
  const versao = `<li><b>Versão do motor em uso</b>: ${esc(VERSAO)}${commitCurto() ? ` (commit <code>${esc(commitCurto())}</code>)` : ""} · esta instância do servidor desde ${esc(hora(INICIO_INSTANCIA, fuso))}</li>`;
  if (!h) return `<h2>Histórico (${DIAS_HIST} dias)</h2><p class="fraco">${erro ? "Erro ao ler o banco agora; tente de novo." : "Banco não configurado: histórico indisponível."}</p><h2>Linha do tempo de operação</h2><ul class="tl">${versao}</ul>`;
  const d = h.dias, falhou = [...d].reverse().find(x => x.avisosFalhos > 0);
  const tabela = `<details><summary>Ver os números</summary><div class="tw"><table><thead><tr><th>dia</th><th>pedidos</th><th>total</th><th>conversas novas</th><th>avisos que falharam</th></tr></thead><tbody>${[...d].reverse().map(x => `<tr><td>${ddmm(x.dia)}</td><td>${x.pedidos}</td><td>${esc(brl(x.total))}</td><td>${x.conversas}</td><td>${x.avisosFalhos}</td></tr>`).join("")}</tbody></table></div></details>`;
  return `<h2>Histórico (${DIAS_HIST} dias)</h2><p class="fraco">Pedidos e total pelo dia da entrega (cancelados pelo painel saem); conversa nova = mensagem sem atendimento aberto. Só números: nada de nome, telefone ou endereço. Contadores guardados por 30 dias.</p>
<div class="g">${grafico("Pedidos por dia", d, "pedidos")}${grafico("Total por dia (R$)", d, "total", reais)}${grafico("Conversas novas por dia", d, "conversas")}${grafico("Avisos que falharam por dia", d, "avisosFalhos", String, true)}</div>${tabela}
<h2>Linha do tempo de operação</h2><ul class="tl">${versao}
<li><b>Último webhook com mensagem</b>: ${h.ultimoWebhook ? esc(hora(h.ultimoWebhook, fuso)) : "nenhum ainda"}</li>
<li><b>Último pedido</b>: ${h.ultimoPedido ? `#${h.ultimoPedido.n} às ${esc(hora(h.ultimoPedido.em, fuso))}` : "nenhum ainda"}</li>
<li><b>Último dia com aviso que falhou</b> (${DIAS_HIST} dias): ${falhou ? `${ddmm(falhou.dia)} (${falhou.avisosFalhos})` : "nenhum"}</li></ul>`;
}

const SCRIPT_SLUG = `(function(){var n=document.getElementById("nome"),s=document.getElementById("slug"),mexeu=!!s.value;
s.addEventListener("input",function(){mexeu=!!s.value;});
n.addEventListener("input",function(){if(mexeu)return;var v=n.value.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,41).replace(/-+$/,"");s.value=v;});})();`;
function paginaNovo(nonce, { dados = null, g = null }, status = 200) {
  const d = dados || { nome: "", slug: "", bot: "", dias: ["seg", "ter", "qua", "qui", "sex", "sab"], abre: "08:00", fecha: "18:00", h24: false, taxa: "0", pagamentos: Object.keys(PAGAMENTOS_BASE), area: "" };
  const bots = [...BOTS.values()].sort((a, b) => a.id.localeCompare(b.id));
  const sel = (v, x) => (v === x ? " selected" : ""), chk = (l, x) => ((l || []).includes(x) ? " checked" : "");
  const form = `<form method="post" action="/admin/novo-cliente"><input type="hidden" name="csrf" value="${tokenCsrf()}">
<label for="nome">Nome do negócio</label><input id="nome" name="nome" type="text" maxlength="60" required value="${esc(d.nome)}">
<label for="slug">Slug (endereço do painel e prefixo no banco)</label><input id="slug" name="slug" type="text" maxlength="41" pattern="[a-z0-9][a-z0-9\\-]{1,40}" value="${esc(d.slug || (dados ? sugerirSlug(d.nome) : ""))}"><div class="fraco">Vazio = sugerido a partir do nome.</div>
<label for="bot">Bot</label><select id="bot" name="bot">${bots.map(b => `<option value="${esc(b.id)}"${sel(d.bot, b.id)}>${esc(b.nome)} (${esc(b.id)})</option>`).join("")}</select>
<label>Dias de funcionamento</label><div class="inl">${DIAS_SEMANA.map(x => `<label><input type="checkbox" name="dias" value="${x}"${chk(d.dias, x)}>${x}</label>`).join("")}</div>
<div class="inl"><label>abre <input type="time" name="abre" value="${esc(d.abre)}"></label><label>fecha <input type="time" name="fecha" value="${esc(d.fecha)}"></label><label><input type="checkbox" name="h24" value="1"${d.h24 ? " checked" : ""}>atende 24 h</label></div>
<label for="taxa">Taxa de entrega (R$)</label><input id="taxa" name="taxa" type="text" inputmode="decimal" value="${esc(d.taxa)}">
<label>Pagamentos (1 a 3)</label><div class="inl">${Object.values(PAGAMENTOS_BASE).map(p => `<label><input type="checkbox" name="pagamentos" value="${p.id}"${chk(d.pagamentos, p.id)}>${esc(p.nome)}</label>`).join("")}</div>
<label for="area">Área de entrega (opcional)</label><input id="area" name="area" type="text" maxlength="120" value="${esc(d.area)}">
<div><button name="acao" value="gerar">Gerar config</button><button name="acao" value="baixar">Baixar config.js</button></div></form>`;
  let res = "";
  if (g?.erros?.length) res = `<div class="alerta"><b>Corrija:</b><ul>${g.erros.map(e => `<li>${esc(e)}</li>`).join("")}</ul></div>`;
  else if (g) res = `<h2>clientes/${esc(g.slug)}/config.js</h2><textarea readonly spellcheck="false">${esc(g.texto)}</textarea>
<h2>Registrar em clientes/index.js</h2><pre>${esc(g.indice.join("\n"))}</pre><p class="fraco">Ou rode no repositório o comando equivalente (cria o arquivo e registra): <code>${esc(g.comando)}</code></p>
<h2>Variáveis a criar na Vercel (nomes exatos; valores só pelo Thiago)</h2><ul>${g.variaveis.obrigatorias.map(v => `<li><code>${esc(v)}</code></li>`).join("")}${g.variaveis.opcionais.map(v => `<li><code>${esc(v)}</code> <span class="fraco">(opcional)</span></li>`).join("")}</ul>
<p>Depois: commit, <code>npm test</code>, publicar e seguir o checklist em <a href="/admin/clientes/${esc(g.slug)}">/admin/clientes/${esc(g.slug)}</a>.</p>`;
  const corpo = `<p class="fraco">Esta tela só GERA o arquivo: nada é gravado no servidor. O cadastro vale quando o arquivo entra no repositório por commit e é publicado (o repositório é a fonte única).</p>${res}${form}`;
  return html(pagina("Novo cliente", corpo, nonce, { ativo: "novo-cliente", script: SCRIPT_SLUG }), status);
}
