// Upstash Redis (REST) com prefixo obrigatório por cliente: toda chave começa com "t:<slug>:".
// Sem as variáveis do Redis usa memória, SÓ fora da Vercel (teste local). Na Vercel (VERCEL=1 ou
// VERCEL_ENV=production) sem Redis, todo comando lança erro `redis_ausente` (N-1 de docs/seguranca.md).
import crypto from "node:crypto";
import { hojeISO, relogio, somaDias } from "./tempo.js";
import { log } from "./log.js";

const redisUrl = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const redisToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
export const redisConfigurado = () => !!(redisUrl() && redisToken());
export const naVercel = () => process.env.VERCEL === "1" || process.env.VERCEL_ENV === "production";
// false = banco obrigatório e ausente: webhook responde 503 e o painel mostra "banco não configurado"
export const bancoOk = () => redisConfigurado() || !naVercel();
const mem = new Map();
export const diag = { aoComando: null, chaves: () => [...mem.keys()], mem }; // só para os testes

function semBanco() { const e = new Error("banco não configurado"); e.code = "redis_ausente"; return e; }
async function rest(caminho, corpo) {
  let r;
  try {
    r = await fetch(redisUrl() + caminho, { method: "POST", headers: { Authorization: `Bearer ${redisToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo), signal: AbortSignal.timeout(5000) }); // N-14: 5 s
  } catch (err) { const e = new Error("redis: sem resposta"); e.code = err?.name === "TimeoutError" ? "redis_timeout" : "redis_rede"; throw e; } // sem chave nem texto
  const j = await r.json().catch(() => null);
  if (!r.ok && !Array.isArray(j)) { const e = new Error("redis: http " + r.status); e.code = "redis_http"; throw e; } // sem repetir o texto do Redis
  return j;
}
async function cmd(...args) {
  if (diag.aoComando) diag.aoComando(String(args[0]).toUpperCase(), ...args.slice(1));
  if (!redisConfigurado()) { if (naVercel()) throw semBanco(); return memCmd(args); }
  const j = await rest("", args);
  if (j?.error) { const e = new Error("redis: erro no comando " + String(args[0]).toUpperCase()); e.code = "redis_cmd"; throw e; }
  return j?.result;
}
// Vários comandos numa ida só (Upstash /pipeline). O Upstash cobra por comando: economiza tempo, não comandos.
async function pipe(lista) {
  if (!lista.length) return [];
  if (diag.aoComando) for (const a of lista) diag.aoComando(String(a[0]).toUpperCase(), ...a.slice(1));
  if (!redisConfigurado()) { if (naVercel()) throw semBanco(); return lista.map(a => memCmd(a)); }
  const j = await rest("/pipeline", lista);
  if (!Array.isArray(j)) { const e = new Error("redis: pipeline"); e.code = "redis_cmd"; throw e; }
  return j.map((x, i) => { if (x?.error) { const e = new Error("redis: erro no comando " + String(lista[i][0]).toUpperCase()); e.code = "redis_cmd"; throw e; } return x?.result; });
}
function memCmd([c, k, ...a]) {
  c = String(c).toUpperCase();
  const lista = () => mem.get(k) || [];
  const hash = () => mem.get(k) || {};
  const zset = () => mem.get(k) || new Map();
  if (c === "GET") return mem.has(k) ? mem.get(k) : null;
  if (c === "SET") { if (a.includes("NX") && mem.has(k)) return null; mem.set(k, String(a[0])); return "OK"; }
  if (c === "DEL") { let n = 0; for (const x of [k, ...a]) n += mem.delete(x) ? 1 : 0; return n; }
  if (c === "EXISTS") return [k, ...a].filter(x => mem.has(x)).length;
  if (c === "MGET") return [k, ...a].map(x => (mem.has(x) && typeof mem.get(x) === "string" ? mem.get(x) : null));
  if (c === "INCR") { const v = Number(mem.get(k) || 0) + 1; mem.set(k, String(v)); return v; }
  if (c === "INCRBY" || c === "DECRBY" || c === "DECR") { const d = c === "DECR" ? -1 : (c === "DECRBY" ? -1 : 1) * Number(a[0]); const v = Number(mem.get(k) || 0) + d; mem.set(k, String(v)); return v; }
  if (c === "LPUSH") { const l = lista(); l.unshift(...a.map(String)); mem.set(k, l); return l.length; }
  if (c === "LLEN") return lista().length;
  if (c === "LRANGE") { const l = lista(); const fim = Number(a[1]) < 0 ? l.length + Number(a[1]) + 1 : Number(a[1]) + 1; return l.slice(Number(a[0]), fim); }
  if (c === "LTRIM") { if (!mem.has(k)) return "OK"; const l = lista(); const fim = Number(a[1]) < 0 ? l.length + Number(a[1]) + 1 : Number(a[1]) + 1; const n = l.slice(Number(a[0]), fim); if (n.length) mem.set(k, n); else mem.delete(k); return "OK"; }
  if (c === "LREM") { const l = lista(); let n = 0, max = Number(a[0]) || Infinity; const r = l.filter(x => (x === String(a[1]) && n < max) ? (n++, false) : true); if (r.length) mem.set(k, r); else mem.delete(k); return n; }
  if (c === "HSET") { const h = hash(); let n = 0; for (let i = 0; i < a.length; i += 2) { if (!(a[i] in h)) n++; h[a[i]] = String(a[i + 1]); } mem.set(k, h); return n; }
  if (c === "HGET") return mem.has(k) && a[0] in hash() ? hash()[a[0]] : null;
  if (c === "HGETALL") return mem.has(k) ? Object.entries(hash()).flat() : [];
  if (c === "ZADD") { const z = zset(); let n = 0; for (let i = 0; i < a.length; i += 2) { if (!z.has(a[i + 1])) n++; z.set(String(a[i + 1]), Number(a[i])); } mem.set(k, z); return n; }
  if (c === "ZREM") { const z = zset(); let n = 0; for (const m of a) n += z.delete(String(m)) ? 1 : 0; if (!z.size) mem.delete(k); return n; }
  if (c === "ZREMRANGEBYSCORE") { const z = zset(); const max = Number(a[1]); let n = 0; for (const [m, sc] of z) if (sc <= max) { z.delete(m); n++; } if (!z.size) mem.delete(k); return n; }
  if (c === "ZREVRANGE") { const ord = [...zset()].sort((x, y) => y[1] - x[1] || (y[0] < x[0] ? -1 : 1)); const fim = Number(a[1]) < 0 ? ord.length : Number(a[1]) + 1; const sel = ord.slice(Number(a[0]), fim); return a.includes("WITHSCORES") ? sel.flatMap(([m, sc]) => [m, String(sc)]) : sel.map(x => x[0]); }
  if (c === "EXPIRE") return mem.has(k) ? 1 : 0;
  if (c === "EVAL" && k === SOLTAR_TRAVA) { const [, chave, dono] = a; if (mem.get(chave) === String(dono)) { mem.delete(chave); return 1; } return 0; }
  throw new Error("memCmd: " + c);
}

// N-39: soltar a trava só se ela ainda for de quem a pegou (valor aleatório guardado na trava). Script Lua pelo EVAL do
// Upstash (uma ida, atômico). Se o comando for recusado (plano sem EVAL), cai para GET + comparação + DEL: há uma janela
// de milissegundos entre o GET e o DEL em que a trava poderia vencer e ser pega por outro; é raro e o pior caso é o de
// antes (duas mensagens do mesmo contato juntas), com o pedido protegido pela chave de idempotência.
const SOLTAR_TRAVA = 'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end';

// N-27: contador com prazo numa ida só: "SET chave 0 EX seg NX" cria a chave JÁ com o prazo (só se não existir) e o INCR
// soma. Não existe mais o caso "INCR deu certo e o EXPIRE falhou" (chave sem prazo = bloqueio de senha para sempre).
async function incrComPrazo(chave, seg) {
  const [, v] = await pipe([["SET", chave, "0", "EX", String(seg), "NX"], ["INCR", chave]]);
  return Number(v);
}

// Id da conversa: hash curto do telefone (as chaves e os endereços do painel de conversas não levam o número).
export const idConversa = (wa) => crypto.createHash("sha256").update("conversa|" + String(wa)).digest("hex").slice(0, 20);
export const ID_CONVERSA = /^[0-9a-f]{20}$/;
// Id dos limites por contato (N-3): outro hash do telefone, para não reaparecer como chave da conversa
const idChave = (c) => crypto.createHash("sha256").update("pedido|" + String(c)).digest("hex").slice(0, 32);
const idLimite = (wa) => crypto.createHash("sha256").update("limite|" + String(wa)).digest("hex").slice(0, 20);
export const MAX_MSGS_CONVERSA = 300;
export const MAX_FALHAS = 200;
export const MAX_FALHAS_CONTATO = 5;
const RANK = { enviada: 1, entregue: 2, lida: 3, falhou: 4 };
const agoraMs = () => relogio.agora().getTime();
const minutoAtual = () => Math.floor(agoraMs() / 60000);
const SLUG_OK = /^[a-z0-9][a-z0-9-]{0,40}$/;
// Histórico do admin: contadores diários (só números) com prazo de 30 dias, criados já com o prazo (SET 0 EX NX + soma).
export const HIST_DIAS = 30, HIST_TTL = HIST_DIAS * 86400;
const centavos = (v) => Math.max(0, Math.round(Number(v || 0) * 100)) || 0;
const ANONIMO = { nomeCliente: "", telefone: "", endereco: "", referencia: "", local: null, mapa: "", troco: "" };
// LGPD (docs/ramos-modelos.md §5.1): respostas das etapas genéricas (observação, preferência, descrição...) são texto
// livre e podem ter dado pessoal. Ao anonimizar, o rótulo fica e o valor vira este marcador.
export const APAGADO = "apagado";
const anonimizarRespostas = (rs) => (Array.isArray(rs) ? rs.map(r => ({ ...r, valor: APAGADO })) : rs);

/**
 * Store de um cliente. Prazos (docs/dados.md §6): sessão 2 h; ids de mensagem 7 dias; pedido, índices e
 * marca de contato `retencaoDias` contados da criação (mudar status não renova); contadores 90 dias.
 */
export function criarStore(slug, { retencaoDias = 90, fuso, retencaoConversasDias = 30 } = {}) {
  if (!SLUG_OK.test(String(slug || ""))) throw new Error("slug inválido para o store");
  const P = `t:${slug}:`, k = (s) => P + s;
  const RET = Math.max(1, Number(retencaoDias) || 90) * 86400;
  const SESSAO_TTL = 2 * 60 * 60, SESSAO_ASSUMIDA_TTL = 24 * 60 * 60;
  const RET_CV = Math.max(1, Number(retencaoConversasDias) || 30) * 86400;
  const restante = (p) => Math.max(60, Math.floor(RET - (Date.now() - new Date(p.criadoEm || Date.now()).getTime()) / 1000));
  const marcaPedidos = () => ["SET", k("pdv"), `${agoraMs()}.${crypto.randomBytes(3).toString("hex")}`, "EX", String(2 * 86400)];
  const st = {
    prefixo: P,
    hoje: (d) => hojeISO(d, fuso),
    async getSessao(wa) { const v = await cmd("GET", k(`s:${wa}`)); return v ? JSON.parse(v) : null; },
    async setSessao(wa, s) {
      // conversa assumida por atendente: a sessão (e o silêncio do robô) dura 24 h desde a última mensagem
      const ttl = s?.etapa === "humano" && s?.assumidoPor ? SESSAO_ASSUMIDA_TTL : SESSAO_TTL;
      await cmd("SET", k(`s:${wa}`), JSON.stringify(s), "EX", String(ttl));
      // marca "tinha pedido em andamento" (sem dado do pedido), para avisar se a sessão expirar
      if ((s?.itens?.length || Object.keys(s?.respostas || {}).length) && s.etapa !== "fim") await cmd("SET", k(`sx:${wa}`), "1", "EX", "86400");
      else await cmd("DEL", k(`sx:${wa}`));
    },
    async delSessao(wa) { await cmd("DEL", k(`s:${wa}`)); },
    // true se havia pedido em andamento cuja sessão expirou (a marca é consumida)
    async sessaoExpirou(wa) { return (await cmd("DEL", k(`sx:${wa}`))) > 0; },
    // a Meta pode reenviar por até 7 dias (docs/integracoes.md §1.1)
    async primeiraVez(msgId) { return (await cmd("SET", k(`m:${msgId}`), "1", "NX", "EX", String(7 * 86400))) === "OK"; },
    // N-2: a marca m:<id> vira "1" só depois de processar com sucesso. Enquanto processa, "p" por 60 s
    // (impede processamento paralelo da mesma mensagem). Erro: a marca sai e a repetição da Meta reprocessa.
    // "f" = foi para a fila de falhas (a Meta para de reenviar; reprocessar pelo painel).
    async iniciarMensagem(msgId) { return (await cmd("SET", k(`m:${msgId}`), "p", "NX", "EX", "60")) === "OK"; },
    async estadoMensagem(msgId) { return cmd("GET", k(`m:${msgId}`)); },
    async concluirMensagem(msgId, marca = "1") { await cmd("SET", k(`m:${msgId}`), marca, "EX", String(7 * 86400)); },
    async liberarMensagem(msgId) { await cmd("DEL", k(`m:${msgId}`)); },
    async contarTentativa(msgId) { const [n] = await pipe([["INCR", k(`tf:${msgId}`)], ["EXPIRE", k(`tf:${msgId}`), "86400"]]); return n; },
    // Fila de falhas (7 dias, no máximo 200). Guarda o `value` bruto da mensagem: tem dado pessoal, nunca vai para o log.
    // N-40: no máximo MAX_FALHAS_CONTATO itens do mesmo contato (rajada de um número não empurra as falhas dos outros).
    // Devolve false quando não guardou.
    async guardarFalha({ value, motivo, wa = "", msgId = "" }) {
      if (wa && (await st.falhas()).filter(f => f.wa === wa).length >= MAX_FALHAS_CONTATO) return false;
      const item = JSON.stringify({ id: crypto.randomUUID(), em: agoraMs(), motivo: String(motivo || "erro").slice(0, 60), wa, msgId, value });
      await pipe([["LPUSH", k("falhas"), item], ["LTRIM", k("falhas"), "0", String(MAX_FALHAS - 1)], ["EXPIRE", k("falhas"), String(7 * 86400)]]);
      return true;
    },
    async falhas() { return ((await cmd("LRANGE", k("falhas"), "0", "-1")) || []).map(x => { try { return { ...JSON.parse(x), _raw: x }; } catch { return null; } }).filter(Boolean); },
    async contarFalhas() { return Number((await cmd("LLEN", k("falhas"))) || 0); },
    async removerFalha(id) {
      const f = (await st.falhas()).find(x => x.id === id);
      if (!f) return false;
      return (await cmd("LREM", k("falhas"), "1", f._raw)) > 0;
    },

    // ---------- conversas (dashboard) ----------
    // cv:<id> lista (mais nova primeiro, até 300) · cvm:<id> {tel,nome,entradaEm,u} (última entrada) · cvu:<id> última saída
    // cvn:<id> não lidas · cvs:<id> hash wamid→status · cvi ZSET id→última atividade · cvi:v versão (polling)
    async registrarEntrada(wa, { nome = "", texto = "", wamid = "" } = {}) {
      const id = idConversa(wa), em = agoraMs(), ret = String(RET_CV);
      const msg = { d: "c", t: String(texto).slice(0, 2000), em, ...(wamid ? { w: wamid } : {}) };
      const meta = { tel: String(wa), nome: String(nome).slice(0, 80), entradaEm: em, u: { d: "c", t: msg.t.slice(0, 120), em } };
      const r = await pipe([
        ["SET", k(`cvm:${id}`), JSON.stringify(meta), "EX", ret], ["LPUSH", k(`cv:${id}`), JSON.stringify(msg)], ["EXPIRE", k(`cv:${id}`), ret],
        ["ZADD", k("cvi"), String(em), id], ["EXPIRE", k("cvi"), ret], ["INCR", k(`cvn:${id}`)], ["EXPIRE", k(`cvn:${id}`), ret],
        ["SET", k("cvi:v"), `${em}.${crypto.randomBytes(3).toString("hex")}`, "EX", ret],
      ]);
      if (r[1] > MAX_MSGS_CONVERSA) await cmd("LTRIM", k(`cv:${id}`), "0", String(MAX_MSGS_CONVERSA - 1));
      return id;
    },
    // d = "b" (robô), "a" (atendente) ou "s" (nota do sistema: assumiu/devolveu). garantirMeta: contato sem conversa (aviso do painel)
    async registrarSaida(wa, { texto = "", d = "b", por = "", wamid = "", garantirMeta = false } = {}) {
      const id = idConversa(wa), em = agoraMs(), ret = String(RET_CV);
      const msg = { d, t: String(texto).slice(0, 2000), em, ...(por ? { por: String(por).slice(0, 40) } : {}), ...(wamid ? { w: wamid } : {}) };
      const cmds = [["LPUSH", k(`cv:${id}`), JSON.stringify(msg)], ["EXPIRE", k(`cv:${id}`), ret],
        ["SET", k(`cvu:${id}`), JSON.stringify({ d, t: msg.t.slice(0, 120), em }), "EX", ret], ["ZADD", k("cvi"), String(em), id],
        ["SET", k("cvi:v"), `${em}.${crypto.randomBytes(3).toString("hex")}`, "EX", ret]];
      if (wamid) cmds.push(["HSET", k(`cvs:${id}`), wamid, "enviada"], ["EXPIRE", k(`cvs:${id}`), ret]);
      if (garantirMeta) cmds.push(["SET", k(`cvm:${id}`), JSON.stringify({ tel: String(wa), nome: "", entradaEm: 0, u: null }), "NX", "EX", ret], ["EXPIRE", k("cvi"), ret]);
      const r = await pipe(cmds);
      if (r[0] > MAX_MSGS_CONVERSA) await cmd("LTRIM", k(`cv:${id}`), "0", String(MAX_MSGS_CONVERSA - 1));
      return id;
    },
    // Status de entrega (webhook). Só mensagens registradas (HGET), só para frente (enviada < entregue < lida; falhou vence).
    async statusMensagem(wa, wamid, status) {
      if (!RANK[status] || !wamid || !wa) return false;
      const id = idConversa(wa);
      const atual = await cmd("HGET", k(`cvs:${id}`), wamid);
      if (!atual || (RANK[atual] || 0) >= RANK[status]) return false;
      await pipe([["HSET", k(`cvs:${id}`), wamid, status], ["SET", k("cvi:v"), `${agoraMs()}.${crypto.randomBytes(3).toString("hex")}`, "EX", String(RET_CV)]]);
      return true;
    },
    async versaoConversas() { return (await cmd("GET", k("cvi:v"))) || "0"; },
    // Lista para o dashboard: 4 comandos (limpeza do índice + ZREVRANGE, MGET das metas, MGET das sessões)
    async listarConversas(limite = 100) {
      const [, ids] = await pipe([["ZREMRANGEBYSCORE", k("cvi"), "-inf", String(agoraMs() - RET_CV * 1000)], ["ZREVRANGE", k("cvi"), "0", String(limite - 1), "WITHSCORES"]]);
      const pares = []; for (let i = 0; i < (ids || []).length; i += 2) pares.push([ids[i], Number(ids[i + 1])]);
      if (!pares.length) return [];
      const vs = await cmd("MGET", ...pares.flatMap(([id]) => [k(`cvm:${id}`), k(`cvu:${id}`), k(`cvn:${id}`)]));
      const js = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
      const itens = pares.map(([id, em], i) => ({ id, em, meta: js(vs[3 * i]), saida: js(vs[3 * i + 1]), naoLidas: Number(vs[3 * i + 2] || 0) })).filter(x => x.meta?.tel);
      const ss = itens.length ? await cmd("MGET", ...itens.map(x => k(`s:${x.meta.tel}`))) : [];
      return itens.map((x, i) => ({ ...x, sessao: js(ss[i]) }));
    },
    async metaConversa(id) { const v = await cmd("GET", k(`cvm:${id}`)); try { return v ? JSON.parse(v) : null; } catch { return null; } },
    // Conversa aberta: LRANGE + HGETALL + MGET (meta, não lidas) + GET sessão; zera não lidas quando há.
    async lerConversa(id, { marcarLida = true } = {}) {
      const [lista, hs, mv] = await pipe([["LRANGE", k(`cv:${id}`), "0", "-1"], ["HGETALL", k(`cvs:${id}`)], ["MGET", k(`cvm:${id}`), k(`cvn:${id}`)]]);
      let meta = null; try { meta = mv?.[0] ? JSON.parse(mv[0]) : null; } catch {}
      if (!meta?.tel) return null;
      const stt = {}; for (let i = 0; i < (hs || []).length; i += 2) stt[hs[i]] = hs[i + 1];
      const limite = agoraMs() - RET_CV * 1000;
      const todas = (lista || []).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
      const validas = todas.filter(m => m.em >= limite);
      if (validas.length < todas.length) { // mensagens mais velhas que o prazo saem do banco (a lista é da mais nova para a mais velha)
        if (validas.length) await cmd("LTRIM", k(`cv:${id}`), "0", String(validas.length - 1)); else await cmd("DEL", k(`cv:${id}`));
      }
      const vistos = new Set(); // a mesma mensagem recebida registrada duas vezes (reenvio da Meta após erro) aparece uma vez
      const unicas = validas.slice().reverse().filter(m => !(m.d === "c" && m.w) || (vistos.has(m.w) ? false : vistos.add(m.w)));
      const msgs = unicas.map(m => ({ ...m, st: m.w ? stt[m.w] || null : null }));
      const naoLidas = Number(mv?.[1] || 0);
      if (marcarLida && naoLidas) await pipe([["DEL", k(`cvn:${id}`)], ["SET", k("cvi:v"), `${agoraMs()}.${crypto.randomBytes(3).toString("hex")}`, "EX", String(RET_CV)]]);
      return { id, meta, msgs, naoLidas, sessao: await st.getSessao(meta.tel) };
    },
    async apagarConversa(wa) {
      const id = idConversa(wa);
      await pipe([["DEL", k(`cv:${id}`), k(`cvm:${id}`), k(`cvu:${id}`), k(`cvn:${id}`), k(`cvs:${id}`)], ["ZREM", k("cvi"), id],
        ["SET", k("cvi:v"), `${agoraMs()}.${crypto.randomBytes(3).toString("hex")}`, "EX", String(RET_CV)]]);
    },

    // N-39: devolve o "dono" (valor aleatório) se pegou a trava, ou null. Soltar exige o mesmo dono.
    async travar(chave, seg) { const dono = crypto.randomBytes(12).toString("hex"); return (await cmd("SET", k(`lk:${chave}`), dono, "NX", "EX", String(seg))) === "OK" ? dono : null; },
    async destravar(chave, dono) {
      if (!dono) return false;
      const kk = k(`lk:${chave}`);
      try { return Number(await cmd("EVAL", SOLTAR_TRAVA, "1", kk, String(dono))) > 0; }
      catch (err) { if (err?.code !== "redis_cmd") throw err; }
      if ((await cmd("GET", kk)) !== String(dono)) return false; // sem EVAL: GET + comparação + DEL
      return (await cmd("DEL", kk)) > 0;
    },
    // a chave de idempotência pode ter o telefone (reserva sem `s.chave`): no nome da chave vai só um hash dela
    async reservarPedido(chave) { return (await cmd("SET", k(`pk:${idChave(chave)}`), "1", "NX", "EX", "86400")) === "OK"; },
    async liberarPedido(chave) { await cmd("DEL", k(`pk:${idChave(chave)}`)); },
    // true na primeira mensagem do contato (dentro do prazo de retenção)
    async novoContato(wa) { return (await cmd("SET", k(`c:${wa}:v`), "1", "NX", "EX", String(RET))) === "OK"; },
    // true se a equipe já foi avisada de "atendente" deste contato nos últimos `seg` segundos
    // N-34: true só na 1ª vez dentro do prazo (marca sem dado pessoal: ex. "cs:<n do pedido>")
    async primeiraVezPorPrazo(marca, seg) { return (await cmd("SET", k(`pz:${marca}`), "1", "NX", "EX", String(seg))) === "OK"; },
    async atendenteRecente(wa, seg = 600) { return (await cmd("SET", k(`at:${wa}`), "1", "NX", "EX", String(seg))) !== "OK"; },
    // BUG-04: `dia` = dia da entrega (agendado: o da abertura). O pedido aparece no painel desse dia e também no do
    // dia em que foi feito (`diaPedido`), lá marcado como agendado.
    async novoPedido(p, dia = st.hoje()) {
      const { diaEntrega, ...dados } = p;
      const diaPedido = st.hoje();
      const n = await cmd("INCR", k("pedido:seq"));
      const ped = { ...dados, n, dia, diaPedido, status: "novo", criadoEm: new Date().toISOString() };
      await cmd("SET", k(`p:${n}`), JSON.stringify(ped), "EX", String(RET));
      for (const d of dia === diaPedido ? [dia] : [dia, diaPedido]) {
        await cmd("LPUSH", k(`d:${d}`), String(n));
        await cmd("EXPIRE", k(`d:${d}`), String(RET));
      }
      if (p.telefone) { // índice por contato: apagar a pedido do titular sem varrer o banco
        await cmd("LPUSH", k(`c:${p.telefone}:p`), String(n));
        await cmd("EXPIRE", k(`c:${p.telefone}:p`), String(RET));
      }
      // histórico do admin (dia da entrega, como no painel) e "último pedido" (só número e hora). Falha aqui não desfaz o
      // pedido (já gravado): só vai para o log. 5 comandos num pipeline.
      try {
        const hp = k(`h:${dia}:pedidos`), hc = k(`h:${dia}:centavos`), T = String(HIST_TTL);
        await pipe([["SET", hp, "0", "EX", T, "NX"], ["INCR", hp], ["SET", hc, "0", "EX", T, "NX"], ["INCRBY", hc, String(centavos(ped.total))],
          ["SET", k("ult_pedido"), JSON.stringify({ n, em: agoraMs() }), "EX", String(90 * 86400)], marcaPedidos()]);
      } catch (err) { log("historico_falhou", { cliente: slug, codigo: String(err?.code || err?.name || "erro").slice(0, 40) }, "aviso"); }
      return ped;
    },
    async getPedido(n) { const v = await cmd("GET", k(`p:${n}`)); return v ? JSON.parse(v) : null; },
    // pdv = versão dos pedidos (tela do atendente: o polling só relê a fila quando ela muda). Mesma ida ao Redis do SET.
    async salvarPedido(p) { await pipe([["SET", k(`p:${p.n}`), JSON.stringify(p), "EX", String(restante(p))], marcaPedidos()]); },
    async versaoPedidos() { return (await cmd("GET", k("pdv"))) || "0"; },
    // Tela do atendente: versão das conversas + versão dos pedidos num MGET só (1 comando por ciclo de atualização)
    async versaoAtendente() { const [c, p] = (await cmd("MGET", k("cvi:v"), k("pdv"))) || []; return `${c || "0"}|${p || "0"}`; },
    async pedidosDoDia(dia) {
      const ns = (await cmd("LRANGE", k(`d:${dia}`), "0", "-1")) || [];
      if (!ns.length) return [];
      const vs = (await cmd("MGET", ...ns.map(n => k(`p:${n}`)))) || []; // 1 LRANGE + 1 MGET por recarga
      return vs.filter(Boolean).map(v => JSON.parse(v));
    },
    // Pedidos de vários dias (tela do atendente: hoje e os anteriores) sem repetir o agendado que está em 2 dias.
    // 1 pipeline de LRANGE (1 comando por dia) + 1 MGET.
    async pedidosDosDias(dias) {
      const listas = await pipe(dias.map(d => ["LRANGE", k(`d:${d}`), "0", "-1"]));
      const ns = [...new Set(listas.flatMap(l => l || []))];
      if (!ns.length) return [];
      const vs = (await cmd("MGET", ...ns.map(n => k(`p:${n}`)))) || [];
      return vs.filter(Boolean).map(v => JSON.parse(v));
    },
    async ultimoPedido(wa) { const [n] = (await cmd("LRANGE", k(`c:${wa}:p`), "0", "0")) || []; const p = n ? await st.getPedido(n) : null; return p && p.telefone === wa ? p : null; },
    async anonimizarPedido(p) {
      const a = { ...p, ...ANONIMO, ...("respostas" in p ? { respostas: anonimizarRespostas(p.respostas) } : {}), apagarAposConcluir: false, anonimizadoEm: new Date().toISOString() };
      await st.salvarPedido(a); return a;
    },
    // LGPD: apaga sessão e marcas do contato e anonimiza os pedidos dele. Devolve {n, pendentes}.
    // BUG-06: pedido em aberto (novo/saiu) não é anonimizado agora: fica marcado `apagarAposConcluir` e o painel
    // anonimiza quando ele for entregue ou cancelado (a equipe ainda precisa do endereço e do telefone para entregar).
    async apagarTitular(wa) {
      const ns = [...new Set((await cmd("LRANGE", k(`c:${wa}:p`), "0", "-1")) || [])];
      let n = 0; const pendentes = [];
      for (const num of ns) {
        const p = await st.getPedido(num);
        if (!p || p.telefone !== wa) continue;
        if (p.status === "novo" || p.status === "saiu") { await st.salvarPedido({ ...p, apagarAposConcluir: true }); pendentes.push(p.n); continue; }
        await st.anonimizarPedido(p); n++;
      }
      await cmd("DEL", k(`s:${wa}`), k(`sx:${wa}`), k(`c:${wa}:v`), k(`c:${wa}:p`), k(`at:${wa}`));
      await st.apagarConversa(wa); // histórico, índice, não lidas e status
      for (const f of await st.falhas()) if (f.wa === wa) await cmd("LREM", k("falhas"), "1", f._raw); // fila de falhas do contato
      return { n, pendentes };
    },
    // N-3: limites por contato (janelas fixas: minuto e dia). 2 comandos por mensagem (+2 na 1ª da janela).
    // As chaves usam um hash do telefone e somem em até 2 dias; "apagar meus dados" não zera o limite.
    async contarMensagem(wa) {
      const h = idLimite(wa), km = k(`lm:${h}:${minutoAtual()}`), kd = k(`ld:${h}:${st.hoje()}`);
      const [m, d] = await pipe([["INCR", km], ["INCR", kd]]);
      const exp = [];
      if (m === 1) exp.push(["EXPIRE", km, "120"]);
      if (d === 1) exp.push(["EXPIRE", kd, String(2 * 86400)]);
      if (exp.length) await pipe(exp);
      return { minuto: m, dia: d };
    },
    // true só na 1ª vez dentro do prazo: o aviso de limite vai 1 vez
    async avisarLimite(wa, seg) { return (await cmd("SET", k(`lw:${idLimite(wa)}`), "1", "NX", "EX", String(seg))) === "OK"; },
    async pedidosHoje(wa) { return Number((await cmd("GET", k(`lp:${idLimite(wa)}:${st.hoje()}`))) || 0); },
    async somarPedidoContato(wa) { return incrComPrazo(k(`lp:${idLimite(wa)}:${st.hoje()}`), 2 * 86400); },
    // contadores do dia (sem dado pessoal)
    async somar(nome, dia = st.hoje()) { return incrComPrazo(k(`f:${dia}:${nome}`), 90 * 86400); },
    async contador(nome, dia = st.hoje()) { return Number((await cmd("GET", k(`f:${dia}:${nome}`))) || 0); },
    async contadores(nomes, dia = st.hoje()) { const vs = (await cmd("MGET", ...nomes.map(x => k(`f:${dia}:${x}`)))) || []; return Object.fromEntries(nomes.map((x, i) => [x, Number(vs[i] || 0)])); },
    // mensagens enviadas que interessam ao webhook de status (ex.: aviso à equipe)
    async marcarEnvio(wamid, dados) { if (wamid) await cmd("SET", k(`w:${wamid}`), JSON.stringify(dados), "EX", String(7 * 86400)); },
    async lerEnvio(wamid) { const v = wamid ? await cmd("GET", k(`w:${wamid}`)) : null; return v ? JSON.parse(v) : null; },
    // limite de tentativas de senha do painel (chave = hash do IP)
    async falhasSenha(id) { return Number((await cmd("GET", k(`rl:${id}`))) || 0); },
    async registrarFalhaSenha(id, seg) { return incrComPrazo(k(`rl:${id}`), seg); },
    async limparFalhasSenha(id) { await cmd("DEL", k(`rl:${id}`)); },

    // ---------- IA (N-20, N-22): só contadores e o resultado já filtrado {intencao, itens:[{id,qtd}]}; nada do contato ----------
    // N-22: resultado da IA por id de mensagem (reenvio da Meta e "Reprocessar" não chamam a IA de novo). 7 dias, como m:<id>.
    async lerIA(msgId) { const v = msgId ? await cmd("GET", k(`ia:r:${msgId}`)) : null; if (v == null) return undefined; try { return JSON.parse(v).r ?? null; } catch { return undefined; } },
    async guardarIA(msgId, r) { if (msgId) await cmd("SET", k(`ia:r:${msgId}`), JSON.stringify({ r: r ?? null }), "EX", String(7 * 86400)); },
    // N-20: uso do dia (cliente e contato) e pausa do disjuntor
    async usoIA(wa) {
      const [p, d, c] = await pipe([["GET", k("ia:pausa")], ["GET", k(`f:${st.hoje()}:ia_chamada`)], ["GET", k(`ia:c:${idLimite(wa)}:${st.hoje()}`)]]);
      return { pausada: !!p, dia: Number(d || 0), contato: Number(c || 0) };
    },
    async contarIA(wa) { await st.somar("ia_chamada"); await incrComPrazo(k(`ia:c:${idLimite(wa)}:${st.hoje()}`), 2 * 86400); },
    async iaOk() { await cmd("DEL", k("ia:seq")); },
    // falha seguida: soma; chegou a `falhas` = pausa a IA por `pausaSeg` e zera a sequência. true = acabou de pausar.
    async iaFalhou(falhas, pausaSeg) {
      await st.somar("ia_falhou");
      const n = await incrComPrazo(k("ia:seq"), 86400);
      if (n < falhas) return false;
      await pipe([["SET", k("ia:pausa"), "1", "EX", String(pausaSeg)], ["DEL", k("ia:seq")]]);
      return true;
    },

    // ---------- admin (só agregados: nenhum dado pessoal sai daqui) ----------
    // Contador diário do histórico (ex.: "conversas" = atendimento iniciado sem sessão aberta). 2 comandos.
    async somarHistorico(nome, dia = st.hoje()) { const ch = k(`h:${dia}:${nome}`); await pipe([["SET", ch, "0", "EX", String(HIST_TTL), "NX"], ["INCR", ch]]); },
    // Pedido cancelado pelo painel: sai do histórico do dia dele (só se o contador do dia ainda existe). 1 a 3 comandos.
    async descontarCancelado(p) {
      if (!p?.dia) return false;
      const hp = k(`h:${p.dia}:pedidos`), hc = k(`h:${p.dia}:centavos`);
      if (!(await cmd("EXISTS", hp))) return false;
      await pipe([["DECR", hp], ["DECRBY", hc, String(centavos(p.total))]]);
      return true;
    },
    // Histórico para /admin/clientes/<slug>: os últimos `dias` dias (do mais antigo para hoje) com pedidos e total (dia da
    // entrega, sem cancelados pelo painel), conversas novas e avisos que falharam, + último pedido {n, em} e último webhook.
    // Custo: 1 MGET (4 chaves por dia + 2). Só números: nenhuma chave lida aqui tem dado pessoal.
    async historicoAdmin(dias = 14) {
      const n = Math.min(HIST_DIAS, Math.max(1, Number(dias) || 14));
      const hoje = st.hoje(), ds = Array.from({ length: n }, (_, i) => somaDias(hoje, i - n + 1));
      const vs = (await cmd("MGET", ...ds.flatMap(d => [k(`h:${d}:pedidos`), k(`h:${d}:centavos`), k(`h:${d}:conversas`), k(`f:${d}:aviso_falhou`)]),
        k("ult_pedido"), k("ult_webhook"))) || [];
      const num = (v) => Math.max(0, Number(v) || 0);
      let ult = null;
      try { const j = JSON.parse(vs[4 * n] || "null"); if (Number.isInteger(j?.n) && Number.isFinite(j?.em)) ult = { n: j.n, em: j.em }; } catch {}
      return {
        dias: ds.map((dia, i) => ({ dia, pedidos: num(vs[4 * i]), total: num(vs[4 * i + 1]) / 100, conversas: num(vs[4 * i + 2]), avisosFalhos: num(vs[4 * i + 3]) })),
        ultimoPedido: ult, ultimoWebhook: Number(vs[4 * n + 1] || 0) || null,
      };
    },
    // Carimbo "o webhook recebeu mensagem deste número" (hora, sem nada do contato). 90 dias.
    async carimbarWebhook() { await cmd("SET", k("ult_webhook"), String(agoraMs()), "EX", String(90 * 86400)); },
    async ultimoWebhook() { return Number((await cmd("GET", k("ult_webhook"))) || 0) || null; },
    // Resumo para o painel admin: pedidos de hoje e dos últimos 7 dias (contagem e total, sem cancelados, pelo dia da
    // entrega como no painel), contadores de hoje, fila de falhas, último webhook e conversas (ativas nas últimas 24 h e
    // "pediu atendente" sem ninguém assumir). Devolve SÓ números e horas. Custo: 1 pipeline (7 LRANGE + MGET + LLEN + GET)
    // + 1 MGET dos pedidos + 4 da lista de conversas (se ligada).
    async resumoAdmin({ conversas = true, dias = 7 } = {}) {
      const hoje = st.hoje(), ds = Array.from({ length: dias }, (_, i) => somaDias(hoje, -i));
      const CONT = ["aviso_falhou", "equipe_vazia", "msg_falhou", "envio_falhou", "ia_chamada", "ia_falhou", "ia_bloqueada", "avisos_suprimidos"];
      const r = await pipe([...ds.map(d => ["LRANGE", k(`d:${d}`), "0", "-1"]), ["MGET", ...CONT.map(x => k(`f:${hoje}:${x}`))], ["LLEN", k("falhas")], ["GET", k("ult_webhook")], ["GET", k("ia:pausa")]]);
      const ns = [...new Set(r.slice(0, dias).flatMap(l => l || []))];
      const vs = ns.length ? (await cmd("MGET", ...ns.map(n => k(`p:${n}`)))) || [] : [];
      const peds = vs.map(v => { try { return v ? JSON.parse(v) : null; } catch { return null; } }).filter(p => p && p.status !== "cancelado");
      const soma = (l) => ({ n: l.length, total: Math.round(l.reduce((t, p) => t + Number(p.total || 0), 0) * 100) / 100 });
      const [cont, fila, ult, iaPausa] = r.slice(dias);
      const res = {
        pedidosHoje: soma(peds.filter(p => (p.dia || p.diaPedido) === hoje)),
        pedidosSemana: soma(peds.filter(p => ds.includes(p.dia || p.diaPedido))),
        contadores: Object.fromEntries(CONT.map((x, i) => [x, Number(cont?.[i] || 0)])),
        falhasNaFila: Number(fila || 0), ultimoWebhook: Number(ult || 0) || null, iaPausada: !!iaPausa,
        conversasAtivas: null, precisaAtendente: null, ultimaEntrada: null,
      };
      if (conversas) {
        const l = await st.listarConversas(), desde = agoraMs() - 86400e3;
        res.conversasAtivas = l.filter(x => x.em >= desde).length;
        res.precisaAtendente = l.filter(x => x.sessao?.etapa === "humano" && !x.sessao.assumidoPor).length;
        res.ultimaEntrada = Math.max(0, ...l.map(x => Number(x.meta?.entradaEm) || 0)) || null;
      }
      return res;
    },
  };
  return st;
}

// Chaves globais do admin (sem dado de cliente): só o limite de tentativas de senha, por hash do IP ("adm:rl:<hash>").
export function storeAdmin() {
  const k = (s) => "adm:" + s;
  return {
    async falhasSenha(id) { return Number((await cmd("GET", k(`rl:${id}`))) || 0); },
    async registrarFalhaSenha(id, seg) { return incrComPrazo(k(`rl:${id}`), seg); },
    async limparFalhasSenha(id) { await cmd("DEL", k(`rl:${id}`)); },
  };
}
export { hojeISO };
