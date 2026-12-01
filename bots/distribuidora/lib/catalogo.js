// Catálogo de EXEMPLO. Troque nomes, preços e textos aqui e publique de novo.
export const LOJA = {
  nome: "Distribuidora (teste)",
  taxaEntrega: 0,            // em reais; 0 = grátis
  previsao: "30 a 50 minutos",
  pixChave: process.env.PIX_CHAVE || "", // opcional: mostrada ao cliente que escolher Pix
};

export const PRODUTOS = [
  { id: "gas13", nome: "Gás P13 (13 kg)", preco: 110.0 },
  { id: "gas45", nome: "Gás P45 (45 kg)", preco: 420.0 },
  { id: "agua20", nome: "Água 20 L (galão)", preco: 14.0 },
  { id: "agua10", nome: "Água 10 L", preco: 9.0 },
];

export const PAGAMENTOS = [
  { id: "pix", nome: "Pix" },
  { id: "dinheiro", nome: "Dinheiro" },
  { id: "cartao", nome: "Cartão na entrega" },
];

export const brl = (v) => "R$ " + Number(v || 0).toFixed(2).replace(".", ",");
