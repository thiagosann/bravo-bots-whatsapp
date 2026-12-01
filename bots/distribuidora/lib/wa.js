// Envio pela WhatsApp Cloud API (Meta). Token e ID do número ficam nas variáveis da Vercel.
const V = process.env.WHATSAPP_API_VERSION || "v21.0";
const cut = (s, n) => String(s || "").slice(0, n);

export async function enviar(to, msg) {
  const token = process.env.WHATSAPP_TOKEN, phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !phoneId) throw new Error("faltam WHATSAPP_TOKEN e WHATSAPP_PHONE_ID");
  const body = { messaging_product: "whatsapp", recipient_type: "individual", to, ...paraApi(msg) };
  const r = await fetch(`https://graph.facebook.com/${V}/${phoneId}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`whatsapp ${r.status}: ${j?.error?.message || ""}`); e.code = j?.error?.code; throw e; }
  return j;
}

// Formato interno simples -> formato da API
export function paraApi(m) {
  if (m.tipo === "texto") return { type: "text", text: { body: cut(m.texto, 4096), preview_url: !!m.preview } };
  if (m.tipo === "botoes") return { type: "interactive", interactive: { type: "button", body: { text: cut(m.texto, 1024) },
    action: { buttons: m.botoes.slice(0, 3).map(b => ({ type: "reply", reply: { id: cut(b.id, 256), title: cut(b.titulo, 20) } })) } } };
  if (m.tipo === "lista") return { type: "interactive", interactive: { type: "list", body: { text: cut(m.texto, 1024) },
    action: { button: cut(m.botao || "Ver opções", 20), sections: [{ title: cut(m.secao || "Opções", 24), rows: m.itens.slice(0, 10).map(i => ({ id: cut(i.id, 200), title: cut(i.titulo, 24), description: cut(i.desc || "", 72) })) }] } } };
  throw new Error("tipo de mensagem desconhecido: " + m.tipo);
}

// Lê a mensagem recebida e devolve {de, nome, id, tipo, texto, escolha, local}
export function lerEntrada(value) {
  const m = value?.messages?.[0]; if (!m) return null;
  const nome = value?.contacts?.[0]?.profile?.name || "";
  const e = { de: m.from, nome, id: m.id, tipo: m.type, texto: "", escolha: "", local: null };
  if (m.type === "text") e.texto = m.text?.body || "";
  else if (m.type === "interactive") e.escolha = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || "";
  else if (m.type === "button") { e.escolha = m.button?.payload || ""; e.texto = m.button?.text || ""; }
  if (m.type === "location") e.local = { lat: m.location?.latitude, lng: m.location?.longitude, endereco: [m.location?.name, m.location?.address].filter(Boolean).join(" · ") };
  return e;
}
