// Upstash Redis (REST) com prefixo obrigatório por cliente: toda chave começa com "t:<slug>:".
// Sem as variáveis do Redis usa memória (só serve para teste local: na Vercel perde tudo a cada execução).
import { hojeISO } from "./tempo.js";

const redisUrl = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const redisToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const mem = new Map();
export const diag = { aoComando: null, chaves: () => [...mem.keys()] }; // só para os testes

async function cmd(...args) {
  if (diag.aoComando) diag.aoComando(String(args[0]).toUpperCase(), ...args.slice(1));
  const url = redisUrl(), token = redisToken();
  if (!url || !token) return memCmd(args);
  const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error("redis: " + j.error);
  return j.result;
}
function memCmd([c, k, ...a]) {
  c = String(c).toUpperCase();
  if (c === "GET") return mem.has(k) ? mem.get(k) : null;
  if (c === "SET") { if (a.includes("NX") && mem.has(k)) return null; mem.set(k, a[0]); return "OK"; }
  if (c === "DEL") { let n = 0; for (const x of [k, ...a]) n += mem.delete(x) ? 1 : 0; return n; }
  if (c === "MGET") return [k, ...a].map(x => (mem.has(x) ? mem.get(x) : null));
  if (c === "INCR") { const v = Number(mem.get(k) || 0) + 1; mem.set(k, String(v)); return v; }
  if (c === "LPUSH") { const l = mem.get(k) || []; l.unshift(a[0]); mem.set(k, l); return l.length; }
  if (c === "LRANGE") { const l = mem.get(k) || []; return l.slice(Number(a[0]), Number(a[1]) === -1 ? undefined : Number(a[1]) + 1); }
  if (c === "EXPIRE") return 1;
  throw new Error("memCmd: " + c);
}

const SLUG_OK = /^[a-z0-9][a-z0-9-]{0,40}$/;
const ANONIMO = { nomeCliente: "", telefone: "", endereco: "", referencia: "", local: null, mapa: "", troco: "" };

/**
 * Store de um cliente. Prazos (docs/dados.md §6): sessão 2 h; ids de mensagem 7 dias; pedido, índices e
 * marca de contato `retencaoDias` contados da criação (mudar status não renova); contadores 90 dias.
 */
export function criarStore(slug, { retencaoDias = 90, fuso } = {}) {
  if (!SLUG_OK.test(String(slug || ""))) throw new Error("slug inválido para o store");
  const P = `t:${slug}:`, k = (s) => P + s;
  const RET = Math.max(1, Number(retencaoDias) || 90) * 86400;
  const SESSAO_TTL = 2 * 60 * 60;
  const restante = (p) => Math.max(60, Math.floor(RET - (Date.now() - new Date(p.criadoEm || Date.now()).getTime()) / 1000));
  const st = {
    prefixo: P,
    hoje: (d) => hojeISO(d, fuso),
    async getSessao(wa) { const v = await cmd("GET", k(`s:${wa}`)); return v ? JSON.parse(v) : null; },
    async setSessao(wa, s) {
      await cmd("SET", k(`s:${wa}`), JSON.stringify(s), "EX", String(SESSAO_TTL));
      // marca "tinha pedido em andamento" (sem dado do pedido), para avisar se a sessão expirar
      if (s?.itens?.length && s.etapa !== "fim") await cmd("SET", k(`sx:${wa}`), "1", "EX", "86400");
      else await cmd("DEL", k(`sx:${wa}`));
    },
    async delSessao(wa) { await cmd("DEL", k(`s:${wa}`)); },
    // true se havia pedido em andamento cuja sessão expirou (a marca é consumida)
    async sessaoExpirou(wa) { return (await cmd("DEL", k(`sx:${wa}`))) > 0; },
    // a Meta pode reenviar por até 7 dias (docs/integracoes.md §1.1)
    async primeiraVez(msgId) { return (await cmd("SET", k(`m:${msgId}`), "1", "NX", "EX", String(7 * 86400))) === "OK"; },
    async travar(chave, seg) { return (await cmd("SET", k(`lk:${chave}`), "1", "NX", "EX", String(seg))) === "OK"; },
    async destravar(chave) { await cmd("DEL", k(`lk:${chave}`)); },
    async reservarPedido(chave) { return (await cmd("SET", k(`pk:${chave}`), "1", "NX", "EX", "86400")) === "OK"; },
    async liberarPedido(chave) { await cmd("DEL", k(`pk:${chave}`)); },
    // true na primeira mensagem do contato (dentro do prazo de retenção)
    async novoContato(wa) { return (await cmd("SET", k(`c:${wa}:v`), "1", "NX", "EX", String(RET))) === "OK"; },
    // true se a equipe já foi avisada de "atendente" deste contato nos últimos `seg` segundos
    async atendenteRecente(wa, seg = 600) { return (await cmd("SET", k(`at:${wa}`), "1", "NX", "EX", String(seg))) !== "OK"; },
    async novoPedido(p, dia = st.hoje()) {
      const n = await cmd("INCR", k("pedido:seq"));
      const ped = { ...p, n, dia, status: "novo", criadoEm: new Date().toISOString() };
      await cmd("SET", k(`p:${n}`), JSON.stringify(ped), "EX", String(RET));
      await cmd("LPUSH", k(`d:${dia}`), String(n));
      await cmd("EXPIRE", k(`d:${dia}`), String(RET));
      if (p.telefone) { // índice por contato: apagar a pedido do titular sem varrer o banco
        await cmd("LPUSH", k(`c:${p.telefone}:p`), String(n));
        await cmd("EXPIRE", k(`c:${p.telefone}:p`), String(RET));
      }
      return ped;
    },
    async getPedido(n) { const v = await cmd("GET", k(`p:${n}`)); return v ? JSON.parse(v) : null; },
    async salvarPedido(p) { await cmd("SET", k(`p:${p.n}`), JSON.stringify(p), "EX", String(restante(p))); },
    async pedidosDoDia(dia) {
      const ns = (await cmd("LRANGE", k(`d:${dia}`), "0", "-1")) || [];
      if (!ns.length) return [];
      const vs = (await cmd("MGET", ...ns.map(n => k(`p:${n}`)))) || []; // 1 LRANGE + 1 MGET por recarga
      return vs.filter(Boolean).map(v => JSON.parse(v));
    },
    // LGPD: apaga sessão e marcas do contato e anonimiza os pedidos dele. Devolve quantos pedidos.
    async apagarTitular(wa) {
      const ns = [...new Set((await cmd("LRANGE", k(`c:${wa}:p`), "0", "-1")) || [])];
      let n = 0;
      for (const num of ns) {
        const p = await st.getPedido(num);
        if (!p || p.telefone !== wa) continue;
        await st.salvarPedido({ ...p, ...ANONIMO, anonimizadoEm: new Date().toISOString() }); n++;
      }
      await cmd("DEL", k(`s:${wa}`), k(`sx:${wa}`), k(`c:${wa}:v`), k(`c:${wa}:p`), k(`at:${wa}`));
      return n;
    },
    // contadores do dia (sem dado pessoal)
    async somar(nome, dia = st.hoje()) { const v = await cmd("INCR", k(`f:${dia}:${nome}`)); await cmd("EXPIRE", k(`f:${dia}:${nome}`), String(90 * 86400)); return v; },
    async contador(nome, dia = st.hoje()) { return Number((await cmd("GET", k(`f:${dia}:${nome}`))) || 0); },
    // mensagens enviadas que interessam ao webhook de status (ex.: aviso à equipe)
    async marcarEnvio(wamid, dados) { if (wamid) await cmd("SET", k(`w:${wamid}`), JSON.stringify(dados), "EX", String(7 * 86400)); },
    async lerEnvio(wamid) { const v = wamid ? await cmd("GET", k(`w:${wamid}`)) : null; return v ? JSON.parse(v) : null; },
    // limite de tentativas de senha do painel (chave = hash do IP)
    async falhasSenha(id) { return Number((await cmd("GET", k(`rl:${id}`))) || 0); },
    async registrarFalhaSenha(id, seg) { const v = await cmd("INCR", k(`rl:${id}`)); if (v === 1) await cmd("EXPIRE", k(`rl:${id}`), String(seg)); return v; },
    async limparFalhasSenha(id) { await cmd("DEL", k(`rl:${id}`)); },
  };
  return st;
}
export { hojeISO };
