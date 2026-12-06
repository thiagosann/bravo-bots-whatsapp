// N-27: token CSRF com parte aleatória e carimbo de tempo: "<t>.<nonce>.<hmac>".
//   t = segundos (base 36) em que o token foi gerado · nonce = 12 bytes aleatórios (muda a cada página) ·
//   hmac = HMAC-SHA256(chave derivada do segredo, escopo|t|nonce). Vale por VALIDADE_CSRF_MS; outro escopo (cliente) ou outro
//   segredo (senha trocada) = inválido. Sem estado no servidor (funciona com várias instâncias da Vercel).
import crypto from "node:crypto";

export const VALIDADE_CSRF_MS = 12 * 3600e3;
const chave = (segredo) => crypto.createHmac("sha256", String(segredo)).update("csrf-chave-v3").digest();
const assinar = (segredo, escopo, t, nonce) => crypto.createHmac("sha256", chave(segredo)).update(`${escopo}|${t}|${nonce}`).digest("base64url");

export function gerarCsrf(segredo, escopo, agora = Date.now()) {
  const s = segredo || crypto.randomBytes(32).toString("hex"); // sem segredo: token que nunca vale
  const t = Math.floor(agora / 1000).toString(36), nonce = crypto.randomBytes(12).toString("base64url");
  return `${t}.${nonce}.${assinar(s, escopo, t, nonce)}`;
}
export function csrfValido(token, segredo, escopo, agora = Date.now()) {
  if (!segredo || typeof token !== "string" || token.length > 120) return false;
  const p = token.split(".");
  if (p.length !== 3 || !/^[0-9a-z]{1,10}$/.test(p[0]) || !/^[A-Za-z0-9_-]{16}$/.test(p[1])) return false;
  const t = parseInt(p[0], 36) * 1000;
  if (!(t <= agora + 60e3 && agora - t <= VALIDADE_CSRF_MS)) return false; // vencido ou do futuro
  const a = Buffer.from(p[2]), b = Buffer.from(assinar(segredo, escopo, p[0], p[1]));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
