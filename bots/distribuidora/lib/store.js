// Guarda conversas e pedidos no Upstash Redis (REST). Sem variáveis, usa memória (só para teste local).
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const mem = new Map();
export const diag = { aoComando: null }; // usado só pelos testes para contar comandos

async function cmd(...args) {
  if (diag.aoComando) diag.aoComando(String(args[0]).toUpperCase());
  if (!URL_ || !TOKEN) return memCmd(args);
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error("redis: " + j.error);
  return j.result;
}
function memCmd([c, k, ...a]) {
  c = String(c).toUpperCase();
  if (c === "GET") return mem.has(k) ? mem.get(k) : null;
  if (c === "SET") { if (a.includes("NX") && mem.has(k)) return null; mem.set(k, a[0]); return "OK"; }
  if (c === "DEL") { return mem.delete(k) ? 1 : 0; }
  if (c === "MGET") return [k, ...a].map(x => (mem.has(x) ? mem.get(x) : null));
  if (c === "INCR") { const v = Number(mem.get(k) || 0) + 1; mem.set(k, String(v)); return v; }
  if (c === "LPUSH") { const l = mem.get(k) || []; l.unshift(a[0]); mem.set(k, l); return l.length; }
  if (c === "LRANGE") { const l = mem.get(k) || []; return l.slice(Number(a[0]), Number(a[1]) === -1 ? undefined : Number(a[1]) + 1); }
  if (c === "EXPIRE") return 1;
  throw new Error("memCmd: " + c);
}

const SESSAO_TTL = 2 * 60 * 60; // 2 h sem resposta = começa de novo
export const store = {
  async getSessao(wa) { const v = await cmd("GET", `s:${wa}`); return v ? JSON.parse(v) : null; },
  async setSessao(wa, s) { await cmd("SET", `s:${wa}`, JSON.stringify(s), "EX", String(SESSAO_TTL)); },
  async delSessao(wa) { await cmd("DEL", `s:${wa}`); },
  // a Meta pode reenviar por até 7 dias (docs/integracoes.md §1.1)
  async primeiraVez(msgId) { return (await cmd("SET", `m:${msgId}`, "1", "NX", "EX", String(7 * 86400))) === "OK"; },
  // trava curta (SET NX EX): true se conseguiu
  async travar(chave, seg) { return (await cmd("SET", `lk:${chave}`, "1", "NX", "EX", String(seg))) === "OK"; },
  async destravar(chave) { await cmd("DEL", `lk:${chave}`); },
  // chave de idempotência do pedido: true só na primeira vez que a chave aparece
  async reservarPedido(chave) { return (await cmd("SET", `pk:${chave}`, "1", "NX", "EX", "86400")) === "OK"; },
  async liberarPedido(chave) { await cmd("DEL", `pk:${chave}`); },
  async novoPedido(p) {
    const n = await cmd("INCR", "pedido:seq");
    const dia = hojeISO();
    const ped = { ...p, n, dia, status: "novo", criadoEm: new Date().toISOString() };
    await cmd("SET", `p:${n}`, JSON.stringify(ped), "EX", String(90 * 86400));
    await cmd("LPUSH", `d:${dia}`, String(n));
    await cmd("EXPIRE", `d:${dia}`, String(90 * 86400));
    return ped;
  },
  async getPedido(n) { const v = await cmd("GET", `p:${n}`); return v ? JSON.parse(v) : null; },
  async salvarPedido(p) { await cmd("SET", `p:${p.n}`, JSON.stringify(p), "EX", String(90 * 86400)); },
  async pedidosDoDia(dia) {
    const ns = (await cmd("LRANGE", `d:${dia}`, "0", "-1")) || [];
    if (!ns.length) return [];
    const vs = (await cmd("MGET", ...ns.map(n => `p:${n}`))) || []; // 1 LRANGE + 1 MGET por recarga
    return vs.filter(Boolean).map(v => JSON.parse(v));
  },
};
export function hojeISO(d = new Date()) {
  // dia no fuso de Fortaleza (UTC-3, sem horário de verão)
  return new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10);
}
