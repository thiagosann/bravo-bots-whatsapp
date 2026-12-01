// Log estruturado (uma linha JSON). NUNCA passar telefone, nome, endereço, texto do cliente, chave Pix ou token.
export function log(evento, dados = {}, nivel = "info") {
  const linha = JSON.stringify({ evento, ...dados });
  if (nivel === "erro") console.error(linha); else if (nivel === "aviso") console.warn(linha); else console.log(linha);
}
