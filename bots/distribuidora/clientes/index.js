// Lista dos clientes atendidos por este deploy. `npm run novo-cliente -- <slug>` acrescenta as linhas.
// O primeiro da lista é o cliente padrão (/painel redireciona para ele).
import distribuidora_teste from "./distribuidora-teste/config.js";
import modelo_lanchonete from "./modelo-lanchonete/config.js"; // cliente-modelo fictício, INATIVO
// novo-cliente: imports acima desta linha

export default [
  distribuidora_teste,
  modelo_lanchonete,
  // novo-cliente: itens acima desta linha
];
