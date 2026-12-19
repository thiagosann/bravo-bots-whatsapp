// Envio pela WhatsApp Cloud API (Meta). Token e ID do número vêm do contexto do cliente (variáveis da Vercel).
// Versão da Graph API: padrão v25.0 (expira em 29/07/2028, ver docs/integracoes.md §1.8,
// fonte: developers.facebook.com/docs/graph-api/changelog/versions). Pode ser trocada por WHATSAPP_API_VERSION.
export const VERSAO_PADRAO = "v25.0";
const versao = () => (/^v\d+\.\d+$/.test(process.env.WHATSAPP_API_VERSION || "") ? process.env.WHATSAPP_API_VERSION : VERSAO_PADRAO);
const cut = (s, n) => String(s || "").slice(0, n);
export const MAX_LINHAS_LISTA = 10;
// N-39: prazo de cada envio à Meta (objeto para o teste encurtar). 8 s cabe na trava do contato (20 s) com folga.
export const ENVIO_META = { timeoutMs: 8000 }; // limite oficial: 10 linhas no total, somando as seções

// Devolve o id da mensagem (wamid) aceita pela Meta. Erro: lança Error com `.code` (código da Meta).
export async function enviar(ctx, to, msg) {
  const token = ctx.token(), phoneId = ctx.phoneId();
  if (!token || !phoneId) { const e = new Error("faltam token ou phone_number_id do cliente"); e.code = "config"; throw e; }
  const body = { messaging_product: "whatsapp", recipient_type: "individual", to, ...paraApi(msg) };
  let r;
  try {
    r = await fetch(`https://graph.facebook.com/${versao()}/${phoneId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(ENVIO_META.timeoutMs), // N-39: a Meta lenta não segura a execução (nem a trava do contato)
    });
  } catch (err) { const e = new Error("whatsapp: sem resposta"); e.code = err?.name === "TimeoutError" ? "meta_timeout" : "meta_rede"; throw e; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`whatsapp ${r.status}`); e.code = j?.error?.code ?? r.status; throw e; }
  return j?.messages?.[0]?.id || "";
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
  // modelo (template) aprovado na Meta: só parâmetros de texto no corpo. Parâmetro não pode ter quebra de linha.
  if (m.tipo === "modelo") return { type: "template", template: { name: m.nome, language: { code: m.idioma || "pt_BR" },
    components: m.params?.length ? [{ type: "body", parameters: m.params.map(p => ({ type: "text", text: cut(String(p).replace(/\s+/g, " ").trim() || "-", 1000) })) }] : [] } };
  throw new Error("tipo de mensagem desconhecido: " + m.tipo);
}

// Lê a mensagem recebida e devolve {de, nome, id, tipo, texto, escolha, local}.
// `de` = telefone (from, ou wa_id do contato). Se vier vazio (cliente com username, só BSUID; ver
// docs/integracoes.md §1.1), `de` fica "" e o webhook ignora a mensagem.
export function lerEntrada(value) { return lerEntradas(value)[0] || null; }
// Todas as mensagens do lote, na ordem em que vieram (OBS-19)
export function lerEntradas(value) { return (value?.messages || []).map(m => entrada(m, value)); }
function entrada(m, value) {
  const c = (value?.contacts || []).find(x => x.wa_id && x.wa_id === m.from) || value?.contacts?.[0] || {};
  const nome = c?.profile?.name || "";
  const de = String(m.from || c.wa_id || "").trim();
  const e = { de, nome, id: m.id, tipo: m.type, texto: "", escolha: "", titulo: "", local: null };
  if (m.type === "text") e.texto = m.text?.body || "";
  else if (m.type === "interactive") {
    e.escolha = m.interactive?.button_reply?.id || m.interactive?.list_reply?.id || "";
    e.titulo = m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "";
  }
  else if (m.type === "button") { e.escolha = m.button?.payload || ""; e.texto = m.button?.text || ""; }
  if (m.type === "location") e.local = { lat: m.location?.latitude, lng: m.location?.longitude, endereco: [m.location?.name, m.location?.address].filter(Boolean).join(" · ") };
  return e;
}

// Texto legível de uma mensagem recebida, para o histórico do dashboard. Mídia não é baixada: só o marcador.
const MIDIA = { audio: "[áudio]", voice: "[áudio]", image: "[imagem]", video: "[vídeo]", document: "[documento]", sticker: "[figurinha]", contacts: "[contato]" };
export function textoRecebido(m, e) {
  if (m.type === "text") return e.texto;
  if (m.type === "interactive") return e.titulo ? `[escolheu] ${e.titulo}` : `[escolheu] ${e.escolha}`;
  if (m.type === "button") return `[botão] ${e.texto || e.escolha}`;
  if (m.type === "location") return `[localização] ${e.local?.endereco || ""}`.trim();
  if (m.type === "reaction") return `[reação ${m.reaction?.emoji || ""}]`.replace(" ]", "]");
  if (MIDIA[m.type]) { const leg = m[m.type]?.caption || (m.type === "document" ? m.document?.filename : ""); return leg ? `${MIDIA[m.type]} ${leg}` : MIDIA[m.type]; }
  return "[mensagem não suportada]";
}
// Texto legível de uma mensagem enviada (formato interno)
export function textoEnviado(m) {
  if (m.tipo === "texto") return m.texto;
  if (m.tipo === "botoes") return `${m.texto}\n[botões: ${m.botoes.map(b => b.titulo).join(" | ")}]`;
  if (m.tipo === "lista") return `${m.texto}\n[lista: ${m.botao || "Ver opções"}]`;
  if (m.tipo === "modelo") return `[modelo ${m.nome}]`;
  return "";
}
