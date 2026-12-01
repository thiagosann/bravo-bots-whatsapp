// Envio pela WhatsApp Cloud API (Meta). Token e ID do número ficam nas variáveis da Vercel.
// Versão da Graph API: padrão v25.0 (expira em 29/07/2028, ver docs/integracoes.md §1.8,
// fonte: developers.facebook.com/docs/graph-api/changelog/versions). Pode ser trocada por WHATSAPP_API_VERSION.
export const VERSAO_PADRAO = "v25.0";
const versao = () => (/^v\d+\.\d+$/.test(process.env.WHATSAPP_API_VERSION || "") ? process.env.WHATSAPP_API_VERSION : VERSAO_PADRAO);
const cut = (s, n) => String(s || "").slice(0, n);
export const MAX_LINHAS_LISTA = 10; // limite oficial: 10 linhas no total, somando as seções

export async function enviar(to, msg) {
  const token = process.env.WHATSAPP_TOKEN, phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !phoneId) throw new Error("faltam WHATSAPP_TOKEN e WHATSAPP_PHONE_ID");
  const body = { messaging_product: "whatsapp", recipient_type: "individual", to, ...paraApi(msg) };
  const r = await fetch(`https://graph.facebook.com/${versao()}/${phoneId}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`whatsapp ${r.status}: ${j?.error?.message || ""}`); e.code = j?.error?.code; throw e; }
  return j;
}

// Seções da lista respeitando o total de 10 linhas. A última seção (ex.: atendimento) nunca é cortada:
// o corte acontece nas seções anteriores.
function secoesLista(m) {
  const secoes = m.secoes || [{ titulo: m.secao || "Opções", itens: m.itens || [] }];
  const fixas = secoes.length > 1 ? secoes[secoes.length - 1].itens.length : 0;
  let resta = MAX_LINHAS_LISTA - fixas;
  return secoes.map((s, i) => {
    const ultima = i === secoes.length - 1 && secoes.length > 1;
    const itens = ultima ? s.itens.slice(0, MAX_LINHAS_LISTA) : s.itens.slice(0, Math.max(0, resta));
    if (!ultima) resta -= itens.length;
    return { title: cut(s.titulo || "Opções", 24), rows: itens.map(x => ({ id: cut(x.id, 200), title: cut(x.titulo, 24), description: cut(x.desc || "", 72) })) };
  }).filter(s => s.rows.length);
}

// Formato interno simples -> formato da API
export function paraApi(m) {
  if (m.tipo === "texto") return { type: "text", text: { body: cut(m.texto, 4096), preview_url: !!m.preview } };
  if (m.tipo === "botoes") return { type: "interactive", interactive: { type: "button", body: { text: cut(m.texto, 1024) },
    action: { buttons: m.botoes.slice(0, 3).map(b => ({ type: "reply", reply: { id: cut(b.id, 256), title: cut(b.titulo, 20) } })) } } };
  if (m.tipo === "lista") return { type: "interactive", interactive: { type: "list", body: { text: cut(m.texto, 1024) },
    action: { button: cut(m.botao || "Ver opções", 20), sections: secoesLista(m) } } };
  throw new Error("tipo de mensagem desconhecido: " + m.tipo);
}

// Lê a mensagem recebida e devolve {de, nome, id, tipo, texto, escolha, local}.
// `de` = telefone (from, ou wa_id do contato). Se vier vazio (cliente com username, só BSUID; ver
// docs/integracoes.md §1.1), `de` fica "" e o webhook ignora a mensagem.
export function lerEntrada(value) {
  const m = value?.messages?.[0]; if (!m) return null;
  const c = value?.contacts?.[0] || {};
  const nome = c?.profile?.name || "";
  const de = String(m.from || c.wa_id || "").trim();
  const e = { de, nome, id: m.id, tipo: m.type, texto: "", escolha: "", local: null };
  if (m.type === "text") e.texto = m.text?.body || "";
  else if (m.type === "interactive") e.escolha = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || "";
  else if (m.type === "button") { e.escolha = m.button?.payload || ""; e.texto = m.button?.text || ""; }
  if (m.type === "location") e.local = { lat: m.location?.latitude, lng: m.location?.longitude, endereco: [m.location?.name, m.location?.address].filter(Boolean).join(" · ") };
  return e;
}
