// Registro de bots e clientes para a tela de admin (a tela vem depois). Funções puras de leitura:
// NUNCA devolvem o valor de uma variável de ambiente, só se ela está configurada (true/false).
import { BOTS, ERROS_BOTS } from "./bots.js";
import { CLIENTES, validarCliente } from "./clientes.js";

const CAMPOS_ENV = ["phoneId", "token", "equipe", "pix", "senhaPainel"];
const configurada = (nomes, env) => [].concat(nomes || []).some(n => env[n] != null && String(env[n]).trim() !== "");

/** Bots (ramos) carregados e inválidos, com os clientes que usam cada um. */
export function listarBots({ bots = BOTS, erros = ERROS_BOTS, clientes = CLIENTES } = {}) {
  const usa = (id) => clientes.filter(c => c?.bot === id).map(c => c.slug);
  return [
    ...[...bots.values()].map(b => ({ id: b.id, nome: b.nome, ramo: b.ramo, versao: b.versao, status: b.status, atendimento: b.atendimento, valido: true,
      etapas: b.sequencia.length, clientes: usa(b.id) })),
    ...erros.map(e => ({ id: e.id, nome: null, ramo: null, versao: null, status: null, valido: false, erro: e.erro, etapas: 0, clientes: usa(e.id) })),
  ].sort((a, b) => a.id.localeCompare(b.id));
}

/** Clientes da config: situação e quais variáveis existem (booleano). `env` só é lido, nunca copiado. */
export function listarClientes({ clientes = CLIENTES, env = process.env } = {}) {
  return clientes.map(c => {
    const erros = validarCliente(c);
    const variaveis = Object.fromEntries(CAMPOS_ENV.map(k => [k, configurada(c?.env?.[k], env)]));
    // token: vale o geral (WHATSAPP_TOKEN) quando o do cliente não existe
    if (!variaveis.token) variaveis.token = configurada("WHATSAPP_TOKEN", env);
    return {
      slug: c?.slug ?? null, nome: c?.nome ?? null, bot: c?.bot ?? null,
      ativo: c?.ativo !== false, status: c?.status || "teste",
      valido: erros.length === 0, erros,
      variaveis, phoneIdConfigurado: variaveis.phoneId,
      ia: c?.ia?.ativa === true,
    };
  });
}
