// Ambiente de teste: variáveis fictícias, Redis em memória e a Meta simulada (nenhuma chamada real sai daqui).
import crypto from "node:crypto";

for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "WHATSAPP_API_VERSION", "PIX_CHAVE"]) delete process.env[k];
Object.assign(process.env, {
  WHATSAPP_TOKEN: "token-ficticio", WHATSAPP_PHONE_ID: "123", VERIFY_TOKEN: "verif",
  DISTRIBUIDORA_WA: "5588999990000", PAINEL_SENHA: "s3nha", APP_SECRET: "segredo-de-teste",
});
export const DISTRIB = "5588999990000";

// Meta simulada: guarda o que seria enviado; `falhar(corpo)` permite simular erro de envio.
export const enviados = [];
export const meta = { falhar: null, codigo: 190 };
let wamidSeq = 0;
globalThis.fetch = async (url, opt = {}) => {
  if (String(url).startsWith("https://graph.facebook.com/")) {
    const body = JSON.parse(opt.body);
    if (meta.falhar && meta.falhar(body)) return new Response(JSON.stringify({ error: { message: "falha simulada", code: meta.codigo } }), { status: 400 });
    const id = "wamid.out" + (++wamidSeq);
    enviados.push({ url: String(url), body, id });
    return new Response(JSON.stringify({ messages: [{ id }] }), { status: 200 });
  }
  throw new Error("rede bloqueada no teste: " + url);
};

export const wh = await import("../api/webhook.js");
export const pn = await import("../api/painel.js");
export const { diag } = await import("../lib/store.js");
export const fluxo = await import("../lib/fluxo.js");
export const wa = await import("../lib/wa.js");
export const clientes = await import("../lib/clientes.js");
export const tempo = await import("../lib/tempo.js");

// Relógio fixo dentro do horário de funcionamento: quarta 02/12/2026 10:00 em Fortaleza
export const ABERTO = new Date("2026-12-02T13:00:00Z");
tempo.relogio.agora = () => ABERTO;

export const SLUG = "distribuidora-teste";
export const PHONE_ID = "123";
export const cfg = clientes.clientePorSlug(SLUG);
export const ctx = clientes.contexto(cfg);
export const store = ctx.st;
export const hojeISO = () => store.hoje();

let seq = 0, cli = 5588911110000;
export const novoCliente = () => String(++cli);
export const assinar = (raw, secret = process.env.APP_SECRET) => "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");

// tipos de mensagem (formato do webhook da Meta)
export const T = (t) => ({ type: "text", text: { body: t } });
export const BT = (id) => ({ type: "interactive", interactive: { type: "button_reply", button_reply: { id } } });
export const L = (id) => ({ type: "interactive", interactive: { type: "list_reply", list_reply: { id } } });
export const LOC = { type: "location", location: { latitude: -3.68, longitude: -40.34, name: "Casa" } };
export const AUDIO = { type: "audio", audio: { id: "a1", mime_type: "audio/ogg" } };
export const IMAGEM = { type: "image", image: { id: "i1" } };
export const FIGURINHA = { type: "sticker", sticker: { id: "f1" } };
export const REACAO = { type: "reaction", reaction: { message_id: "wamid.y", emoji: "👍" } };
export const NAO_SUPORTADO = { type: "unsupported", errors: [{ code: 131051 }] };

export const corpoMeta = (de, m, { nome = "Maria Teste", id, phoneId = PHONE_ID } = {}) => ({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "550000000000", phone_number_id: phoneId },
    contacts: [{ profile: { name: nome }, wa_id: de }], messages: [{ from: de, id: id || "wamid.t" + (++seq), timestamp: "1", ...m }] } }] }],
});

export async function postRaw(raw, headers = {}) {
  return wh.POST(new Request("https://bot.teste/api/webhook", { method: "POST", headers, body: raw }));
}
// Manda uma mensagem assinada e devolve o status e o que foi enviado ao cliente e à distribuidora.
export async function post(de, m, opts = {}) {
  const antes = enviados.length;
  const raw = JSON.stringify(opts.corpo || corpoMeta(de, m, opts));
  const r = await postRaw(raw, { "x-hub-signature-256": assinar(raw) });
  const novos = enviados.slice(antes).map(x => x.body);
  return { status: r.status, cliente: novos.filter(x => x.to === de), distrib: novos.filter(x => x.to === DISTRIB), todos: novos };
}
export async function conversa(de, msgs) { let ult; for (const m of msgs) ult = await post(de, m); return ult; }

export const texto = (b) => b.text?.body || b.interactive?.body?.text || "";
export const opcoes = (b) => [
  ...(b.interactive?.action?.buttons || []).map(x => x.reply.title),
  ...(b.interactive?.action?.sections || []).flatMap(s => s.rows.map(x => x.title)),
];
export const linhasLista = (b) => (b.interactive?.action?.sections || []).flatMap(s => s.rows);

// Caminho até cada etapa (pedido de gás + água, dinheiro)
export const ROTEIRO = [
  ["produto", T("oi")], ["qtd", L("prod:gas13")], ["mais", BT("q:2")], ["endereco", BT("mais:nao")],
  ["referencia", T("Rua das Flores, 123, Centro")], ["pagamento", T("casa azul")], ["troco", BT("pag:dinheiro")],
  ["nome", T("300")], ["confirmar", BT("nome:ok")],
];
export async function irAte(de, etapa) {
  for (const [e, m] of ROTEIRO) { await post(de, m); if (e === etapa) break; }
  const s = await store.getSessao(de);
  if (s?.etapa !== etapa) throw new Error(`não chegou na etapa ${etapa} (está em ${s?.etapa})`);
  return s;
}
export async function pedidosDe(de) { return (await store.pedidosDoDia(hojeISO())).filter(p => p.telefone === de); }
