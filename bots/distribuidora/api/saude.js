// GET /api/saude: pública e sem dados (nenhum nome de cliente, nenhuma variável). Serve para conferir o deploy.
// Não carrega bots nem clientes (responde mesmo se um MD estiver quebrado; para isso há o /admin/bots).
import { VERSAO, commitCurto } from "../lib/versao.js";

export function GET() {
  return new Response(JSON.stringify({ ok: true, versao: VERSAO, commit: commitCurto() }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
      "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}
