// Dados FICTÍCIOS da demonstração (/demo/atendente, /demo/pedidos, /demo/conversas). Tudo inventado e fixo:
// nomes "Cliente Exemplo N", telefones só no formato "+55 00 00000-0000" (DDD 00 não existe) ou mascarados, endereços
// "Rua Exemplo, 100, Bairro Demonstração, Cidade Fictícia", Pix "CHAVE-PIX-DEMO". Critérios: docs/seguranca.md 7-F.
// Nada aqui lê banco, variáveis de ambiente ou a config de um cliente real. Só as horas acompanham o relógio
// (para o "há quanto tempo" fazer sentido na hora de mostrar).
import { hojeISO, somaDias } from "./tempo.js";

export const CFG_DEMO = Object.freeze({
  slug: "demo", nome: "Distribuidora Exemplo (fictícia)", bot: "gas-agua", fuso: "America/Fortaleza", textos: {}, pix: "CHAVE-PIX-DEMO",
  produtos: [
    { id: "gas13", nome: "Gás P13 (13 kg)", preco: 110 }, { id: "gas45", nome: "Gás P45 (45 kg)", preco: 420 },
    { id: "agua20", nome: "Água 20 L (galão)", preco: 14 }, { id: "agua10", nome: "Água 10 L", preco: 9 },
  ],
  pagamentos: [{ id: "pix", nome: "Pix" }, { id: "dinheiro", nome: "Dinheiro", troco: true }, { id: "cartao", nome: "Cartão na entrega" }],
  entrega: { taxa: 0 },
});
export const TEL_DEMO = (i) => `+55 00 00000-${String(100 + i).padStart(4, "0")}`; // +55 00 00000-0101...
export const ID_DEMO = (i) => "exemplo-" + i; // id de conversa fictício (os reais têm 20 hex)
const MASC = (i) => `+55 (00) •••••-${TEL_DEMO(i).slice(-4)}`;
export const ATENDENTE_DEMO = "Atendente Demo";
const item = (id, qtd) => { const p = CFG_DEMO.produtos.find(x => x.id === id); return { id, qtd, nome: p.nome, preco: p.preco }; };

export function dadosDemo(agora = Date.now()) {
  const MIN = 60e3, iso = (minAtras) => new Date(agora - minAtras * MIN).toISOString(), ms = (minAtras) => agora - minAtras * MIN;
  const dia = hojeISO(new Date(agora), CFG_DEMO.fuso);
  const ped = (n, i, itens, extra) => {
    const total = itens.reduce((t, x) => t + x.qtd * x.preco, 0);
    return { n, telefone: TEL_DEMO(i), nomeCliente: `Cliente Exemplo ${i}`, itens, subtotal: total, taxa: 0, total, endereco: `Rua Exemplo, ${n}, Bairro Demonstração, Cidade Fictícia`,
      referencia: "", local: null, mapa: "", pagamento: "pix", troco: "", dia, diaPedido: dia, status: "novo", ...extra };
  };
  const pedidos = [
    ped(106, 6, [item("gas13", 1)], { dia: somaDias(dia, 1), agendado: "08:00", criadoEm: iso(50) }),
    ped(105, 5, [item("agua20", 1)], { status: "cancelado", criadoEm: iso(140), atualizadoEm: iso(120) }),
    ped(104, 4, [item("agua10", 2)], { status: "entregue", criadoEm: iso(95), atualizadoEm: iso(60) }),
    ped(103, 3, [item("gas45", 1)], { status: "saiu", pagamento: "cartao", criadoEm: iso(48), atualizadoEm: iso(22) }),
    ped(102, 2, [item("agua20", 3)], { criadoEm: iso(4), endereco: "Avenida Exemplo, 45, Bairro Demonstração, Cidade Fictícia", referencia: "portão azul" }),
    ped(101, 1, [item("gas13", 2)], { criadoEm: iso(12), pagamento: "dinheiro", troco: 250 }),
  ];
  const sessao = { 7: { etapa: "humano", atualizado: ms(6) }, 8: { etapa: "humano", assumidoPor: ATENDENTE_DEMO, assumidoEm: iso(15) },
    1: { etapa: "fim" }, 2: { etapa: "fim" }, 9: { etapa: "produto" } };
  const msgs = {
    7: [["c", "oi", 9], ["b", "Olá! Aqui é a Distribuidora Exemplo (simulação). O que você precisa hoje? [lista: Ver produtos]", 9], ["c", "Quero falar com uma pessoa, por favor", 6], ["b", "Certo! Já chamei alguém da equipe para falar com você.", 6]],
    8: [["c", "boa tarde, o gás de vocês é de qual marca?", 18], ["b", "Já chamei alguém da equipe para falar com você.", 18], ["s", "Atendente Demo assumiu a conversa", 15], ["a", "Boa tarde! Trabalhamos com a marca Exemplo (fictícia). Posso ajudar com o pedido?", 14], ["c", "pode sim, obrigado", 13]],
    1: [["c", "oi", 14], ["b", "Olá! O que você precisa hoje? [lista: Ver produtos]", 14], ["c", "[escolheu] Gás P13 (13 kg)", 13], ["c", "[escolheu] 2", 13], ["b", "Pedido #101 confirmado! Previsão: 30 a 50 minutos.", 12]],
    2: [["c", "boa noite", 6], ["c", "[escolheu] Água 20 L (galão)", 5], ["b", "Pedido #102 confirmado! Previsão: 30 a 50 minutos.", 4]],
    9: [["c", "vocês entregam no Bairro Demonstração?", 2], ["b", "Olá! O que você precisa hoje? [lista: Ver produtos]", 2]],
  };
  const quem = { 8: ATENDENTE_DEMO };
  const ids = Object.keys(msgs).map(Number);
  const resumo = (i) => { const s = sessao[i] || {}; return { etapa: s.etapa || null, humano: s.etapa === "humano", assumidoPor: s.assumidoPor || null, assumidoEm: s.assumidoEm || null, precisa: s.etapa === "humano" && !s.assumidoPor }; };
  const ultimaDe = (i) => { const m = msgs[i].filter(x => x[0] !== "s").at(-1); return { d: m[0], t: m[1], em: ms(m[2]) }; };
  const emDe = (i) => ms(msgs[i].at(-1)[2]);
  // formato de listarConversas já mapeado (tela do atendente)
  const conversas = ids.map(i => ({ id: ID_DEMO(i), nome: `Cliente Exemplo ${i}`, tel: MASC(i), em: emDe(i), ultima: ultimaDe(i), sessao: sessao[i] || null }));
  // formato dos endpoints /lista e /ver (tela de conversas)
  const lista = ids.map(i => ({ id: ID_DEMO(i), nome: `Cliente Exemplo ${i}`, tel: MASC(i), em: emDe(i), ultima: ultimaDe(i), naoLidas: i === 7 ? 2 : i === 9 ? 1 : 0, ...resumo(i) }))
    .sort((a, b) => b.em - a.em);
  const ver = Object.fromEntries(ids.map(i => [ID_DEMO(i), {
    v: "demo", id: ID_DEMO(i), nome: `Cliente Exemplo ${i}`, tel: MASC(i), telDemo: TEL_DEMO(i), ...resumo(i),
    janela: { aberta: true, ate: emDe(i) + 24 * 3600e3 },
    msgs: msgs[i].map(([d, t, min]) => ({ d, t, em: ms(min), st: d === "b" || d === "a" ? "lida" : null, por: d === "a" ? quem[i] : d === "s" ? quem[i] : null })),
  }]));
  const idPorTel = Object.fromEntries(ids.map(i => [TEL_DEMO(i), ID_DEMO(i)]));
  return { cfg: CFG_DEMO, dia, pedidos, conversas, lista, ver, idConversaDe: (tel) => idPorTel[tel] || null };
}
// Antes de ir para a página: em/desde/ate viram "minutos atrás" (o navegador converte; sem carimbos de 13 dígitos no HTML)
export function paraRelativo(o, agora) {
  if (Array.isArray(o)) return o.map(x => paraRelativo(x, agora));
  if (!o || typeof o !== "object") return o;
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" && ["em", "desde", "ate"].includes(k) ? Math.round((agora - v) / 60000) : paraRelativo(v, agora)]));
}
