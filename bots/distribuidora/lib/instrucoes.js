// Parser das instruções de um bot (ramos/<id>/instrucoes.md). Sem dependências.
// Lê o Markdown (front-matter + seções de título fixo) e devolve a estrutura que o fluxo usa.
// MD inválido = exceção com mensagem clara (arquivo, linha e o que corrigir). Formato: docs/instrucoes-bot.md.
import { TEXTOS_PADRAO } from "./textos.js";

export class ErroInstrucoes extends Error {}

// Etapas do motor que o MD pode ligar/ordenar (nome no MD -> nome da etapa na sessão)
export const ETAPAS_MOTOR = { produto: "produto", quantidade: "qtd", mais: "mais", endereco: "endereco", referencia: "referencia", pagamento: "pagamento", troco: "troco", nome: "nome", confirmar: "confirmar" };
// Etapas genéricas declaráveis no MD: "- <id> (pergunta): texto" e "- <id> (escolha): texto"
export const TIPOS_GENERICOS = ["pergunta", "escolha"];
// Texto de cada etapa do motor = esta chave de mensagem (a config do cliente pode sobrescrever pela mesma chave)
export const CHAVE_DA_ETAPA = { produto: "perguntaProduto", quantidade: "perguntaQtd", mais: "perguntaMais", endereco: "perguntaEndereco", referencia: "perguntaReferencia", pagamento: "perguntaPagamento", troco: "perguntaTroco", nome: "perguntaNome", confirmar: "tituloResumo" };
const ATRIBUTOS_MOTOR = { nome: { com_perfil: "perguntaNomePerfil" } };
const ATRIBUTOS_GENERICOS = { pergunta: ["rotulo", "min", "max", "formato", "erro"], escolha: ["rotulo", "opcoes", "erro"] };
const FORMATOS = ["texto", "numero"];
// Dados que a validação central (pendencia) sabe conferir, e a etapa que coleta cada um
export const DADOS_MOTOR = { produtos: "produto", endereco: "endereco", pagamento: "pagamento", nome: "nome" };
// Limites de texto/quantidade que o MD pode mudar (padrão do motor ao lado; faixa permitida)
export const VALIDACOES_PADRAO = { "endereco.min": 8, "endereco.max": 200, "referencia.max": 120, "nome.min": 2, "nome.max": 60, "troco.max": 20, "quantidade.max": 20 };
const FAIXA_VALIDACAO = { "quantidade.max": [1, 99] }; // os outros: 1 a 1000
const STATUS = ["teste", "producao"];
const FRONT = ["id", "nome", "ramo", "versao", "status"];
const SECOES = { "tom": "tom", "mensagens": "mensagens", "triagem": "triagem", "dados obrigatorios": "dados", "validacoes": "validacoes", "repasse para humano": "repasse", "proibido": "proibido", "instrucoes para ia": "ia" };
const OBRIGATORIAS = ["tom", "mensagens", "triagem", "dados", "repasse", "proibido"];
const TITULO = { tom: "Tom", mensagens: "Mensagens", triagem: "Triagem", dados: "Dados obrigatórios", validacoes: "Validações", repasse: "Repasse para humano", proibido: "Proibido", ia: "Instruções para IA" };
// Chaves aceitas em "## Mensagens": os textos do motor, menos os das etapas (esses vêm da Triagem)
const RESERVADAS = new Set([...Object.values(CHAVE_DA_ETAPA), "perguntaNomePerfil"]);
export const CHAVES_MENSAGEM = Object.keys(TEXTOS_PADRAO).filter(k => !RESERVADAS.has(k));

const semAcento = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const valor = (s) => String(s).trim().replace(/\\n/g, "\n");

/** @returns bot pronto para o fluxo. Lança ErroInstrucoes. */
export function lerInstrucoes(md, { arquivo = "instrucoes.md" } = {}) {
  const falha = (msg, linha) => { throw new ErroInstrucoes(`${arquivo}${linha ? ` (linha ${linha})` : ""}: ${msg}`); };
  // comentários HTML somem (o modelo é comentado assim), preservando a contagem de linhas
  const texto = String(md ?? "").replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ""));
  const linhas = texto.split("\n");

  // front-matter
  if (linhas[0]?.trim() !== "---") falha("o arquivo tem de começar com o cabeçalho entre linhas '---' (id, nome, ramo, versao, status)", 1);
  const fim = linhas.indexOf("---", 1);
  if (fim < 0) falha("cabeçalho sem a linha '---' de fechamento", 1);
  const meta = {};
  for (let i = 1; i < fim; i++) {
    const l = linhas[i].trim(); if (!l) continue;
    const m = l.match(/^([a-z_]+)\s*:\s*(.*)$/);
    if (!m) falha(`linha do cabeçalho não está no formato "chave: valor"`, i + 1);
    if (!FRONT.includes(m[1])) falha(`campo de cabeçalho desconhecido "${m[1]}" (aceitos: ${FRONT.join(", ")})`, i + 1);
    meta[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  for (const k of FRONT) if (!meta[k]) falha(`falta "${k}" no cabeçalho`);
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(meta.id)) falha(`id "${meta.id}" inválido (só a-z, 0-9 e '-')`);
  if (!STATUS.includes(meta.status)) falha(`status "${meta.status}" inválido (use teste ou producao)`);
  if (!/^\d+\.\d+(\.\d+)?$/.test(meta.versao)) falha(`versao "${meta.versao}" inválida (ex.: 1.0.0)`);

  // seções "## Título"
  const secoes = {};
  let atual = null;
  for (let i = fim + 1; i < linhas.length; i++) {
    const l = linhas[i];
    const h = l.match(/^##\s+(.+?)\s*#*\s*$/);
    if (h) {
      const nome = SECOES[semAcento(h[1])];
      if (!nome) falha(`seção desconhecida "## ${h[1]}" (aceitas: ${Object.values(TITULO).join(", ")})`, i + 1);
      if (secoes[nome]) falha(`seção "## ${h[1]}" repetida`, i + 1);
      secoes[nome] = []; atual = nome; continue;
    }
    if (/^#\s/.test(l) || /^###/.test(l)) { if (atual && /^###/.test(l)) falha(`sub-título "${l.trim()}" não é aceito dentro das seções`, i + 1); continue; }
    if (atual) secoes[atual].push({ l, n: i + 1 });
  }
  for (const s of OBRIGATORIAS) if (!secoes[s]) falha(`falta a seção obrigatória "## ${TITULO[s]}"`);

  // itens "- chave: valor" (ou "1. chave: valor") com atributos indentados "  chave: valor"
  const itens = (nome, { atributos = false } = {}) => {
    const out = [];
    for (const { l, n } of secoes[nome] || []) {
      if (!l.trim()) continue;
      const item = l.match(/^(?:[-*]|\d+[.)])\s+(.*)$/);
      if (item) { out.push({ txt: item[1].trim(), n, attrs: [] }); continue; }
      const attr = l.match(/^\s{2,}([a-z_]+)\s*:\s*(.*)$/);
      if (attr && atributos && out.length) { out.at(-1).attrs.push({ k: attr[1], v: attr[2].trim(), n }); continue; }
      // parágrafo explicativo (sem "chave:" no começo e sem recuo) é aceito e ignorado; "chave: texto" sem "- " é erro
      if (!/^\s/.test(l) && !/^[A-Za-z_][\w.]*(\s*\([a-z]+\))?\s*:/.test(l.trim())) continue;
      falha(`linha fora do formato da seção "## ${TITULO[nome]}" (use "- chave: texto"${atributos ? " e atributos indentados com 2 espaços" : ""})`, n);
    }
    return out;
  };
  const textoLivre = (nome) => (secoes[nome] || []).map(x => x.l).join("\n").trim();
  const par = (it, nome) => {
    const m = it.txt.match(/^([A-Za-z_][\w.]*)\s*:\s*(.*)$/);
    if (!m) falha(`item sem "chave: texto" na seção "## ${TITULO[nome]}"`, it.n);
    return [m[1], m[2].trim()];
  };

  const bot = { id: meta.id, nome: meta.nome, ramo: meta.ramo, versao: meta.versao, status: meta.status, arquivo,
    tom: textoLivre("tom"), instrucoesIA: textoLivre("ia"), proibido: [], mensagens: {}, etapas: [], sequencia: [], dados: [],
    validacoes: { ...VALIDACOES_PADRAO }, repasse: { palavras: [], frases: [], escolhas: [] } };
  if (!bot.tom) falha(`a seção "## Tom" está vazia`);

  // ## Mensagens
  for (const it of itens("mensagens")) {
    const [k, v] = par(it, "mensagens");
    if (RESERVADAS.has(k)) falha(`a mensagem "${k}" é o texto de uma etapa: escreva-a na "## Triagem"`, it.n);
    if (!CHAVES_MENSAGEM.includes(k)) falha(`chave de mensagem desconhecida "${k}" (lista em docs/instrucoes-bot.md)`, it.n);
    if (k in bot.mensagens) falha(`mensagem "${k}" repetida`, it.n);
    if (!v) falha(`mensagem "${k}" vazia`, it.n);
    bot.mensagens[k] = valor(v);
  }

  // ## Triagem
  const vistos = new Set();
  for (const it of itens("triagem", { atributos: true })) {
    const m = it.txt.match(/^([a-z][a-z0-9_]*)\s*(?:\(([a-z]+)\))?\s*(?::\s*(.*))?$/);
    if (!m) falha(`etapa fora do formato "- etapa: texto" ou "- id (pergunta|escolha): texto"`, it.n);
    const [, id, tipo, txt = ""] = m;
    if (vistos.has(id)) falha(`etapa "${id}" repetida`, it.n);
    vistos.add(id);
    if (!tipo) {
      if (!(id in ETAPAS_MOTOR)) falha(`etapa desconhecida "${id}" (o motor conhece: ${Object.keys(ETAPAS_MOTOR).join(", ")}; para uma pergunta nova use "- ${id} (pergunta): texto" ou "(escolha)")`, it.n);
      if (txt) bot.mensagens[CHAVE_DA_ETAPA[id]] = valor(txt);
      for (const a of it.attrs) {
        const chave = ATRIBUTOS_MOTOR[id]?.[a.k];
        if (!chave) falha(`atributo "${a.k}" não existe na etapa "${id}"`, a.n);
        bot.mensagens[chave] = valor(a.v);
      }
      bot.etapas.push({ id, sessao: ETAPAS_MOTOR[id], n: it.n });
      continue;
    }
    if (!TIPOS_GENERICOS.includes(tipo)) falha(`tipo de etapa desconhecido "(${tipo})" (aceitos: ${TIPOS_GENERICOS.join(", ")})`, it.n);
    if (id in ETAPAS_MOTOR) falha(`"${id}" é nome de etapa do motor; escolha outro id para a ${tipo}`, it.n);
    if (id.length > 30) falha(`id "${id}" longo demais (até 30)`, it.n);
    if (!txt) falha(`a ${tipo} "${id}" precisa do texto da pergunta`, it.n);
    const e = { id, sessao: "g:" + id, tipo, pergunta: valor(txt), rotulo: id, n: it.n };
    if (tipo === "pergunta") Object.assign(e, { min: 1, max: 200, formato: "texto" });
    for (const a of it.attrs) {
      if (!ATRIBUTOS_GENERICOS[tipo].includes(a.k)) falha(`atributo "${a.k}" não existe em (${tipo}) (aceitos: ${ATRIBUTOS_GENERICOS[tipo].join(", ")})`, a.n);
      if (a.k === "min" || a.k === "max") {
        const v = Number(a.v);
        if (!Number.isInteger(v) || v < 1 || v > 1000) falha(`${a.k} da pergunta "${id}" tem de ser inteiro de 1 a 1000`, a.n);
        e[a.k] = v;
      } else if (a.k === "formato") {
        if (!FORMATOS.includes(a.v)) falha(`formato "${a.v}" desconhecido (aceitos: ${FORMATOS.join(", ")})`, a.n);
        e.formato = a.v;
      } else if (a.k === "opcoes") {
        e.opcoes = a.v.split("|").map(s => s.trim()).filter(Boolean);
      } else e[a.k] = valor(a.v);
    }
    if (!e.rotulo || e.rotulo.length > 24) falha(`rotulo de "${id}" com 1 a 24 caracteres`, it.n);
    if (tipo === "pergunta" && e.min > e.max) falha(`pergunta "${id}": min maior que max`, it.n);
    if (tipo === "escolha") {
      const o = e.opcoes || [];
      if (o.length < 2 || o.length > 10) falha(`escolha "${id}" precisa de 2 a 10 opções ("  opcoes: A | B | C")`, it.n);
      const lim = o.length <= 3 ? 20 : 24; // botões (até 3) aceitam 20 caracteres; lista, 24
      for (const x of o) if (x.length > lim) falha(`opção "${x}" de "${id}" passa de ${lim} caracteres`, it.n);
      if (new Set(o.map(semAcento)).size !== o.length) falha(`escolha "${id}" com opção repetida`, it.n);
    }
    bot.etapas.push(e);
  }
  validarOrdem(bot.etapas, falha);
  bot.sequencia = bot.etapas.map(e => e.sessao);

  // ## Dados obrigatórios
  const coleta = new Set(bot.etapas.map(e => e.id));
  for (const it of itens("dados")) {
    const m = it.txt.match(/^([a-z][a-z0-9_]*)\s*(?::\s*(.*))?$/);
    if (!m) falha(`dado fora do formato "- dado: mensagem quando faltar"`, it.n);
    const [, dado, motivo = ""] = m;
    const generico = bot.etapas.find(e => e.tipo && e.id === dado);
    if (!(dado in DADOS_MOTOR) && !generico) falha(`dado desconhecido "${dado}" (aceitos: ${Object.keys(DADOS_MOTOR).join(", ")} ou o id de uma pergunta/escolha da Triagem)`, it.n);
    if (dado in DADOS_MOTOR && !coleta.has(DADOS_MOTOR[dado])) falha(`o dado "${dado}" é obrigatório mas a Triagem não tem a etapa "${DADOS_MOTOR[dado]}"`, it.n);
    if (bot.dados.some(d => d.dado === dado)) falha(`dado "${dado}" repetido`, it.n);
    bot.dados.push({ dado, motivo: motivo ? valor(motivo) : `Falta responder: ${generico ? generico.rotulo : dado}.`, etapa: generico ? generico.sessao : ETAPAS_MOTOR[DADOS_MOTOR[dado]] });
  }
  if (!bot.dados.length) falha(`a seção "## Dados obrigatórios" precisa de pelo menos um dado`);
  // na ordem da Triagem (a validação central pergunta o primeiro que falta)
  bot.dados.sort((a, b) => bot.sequencia.indexOf(a.etapa) - bot.sequencia.indexOf(b.etapa));

  // ## Validações
  for (const it of itens("validacoes")) {
    const [k, v] = par(it, "validacoes");
    if (!(k in VALIDACOES_PADRAO)) falha(`validação desconhecida "${k}" (aceitas: ${Object.keys(VALIDACOES_PADRAO).join(", ")})`, it.n);
    const [lo, hi] = FAIXA_VALIDACAO[k] || [1, 1000];
    const num = Number(v);
    if (!Number.isInteger(num) || num < lo || num > hi) falha(`"${k}" tem de ser inteiro de ${lo} a ${hi}`, it.n);
    bot.validacoes[k] = num;
  }
  for (const c of ["endereco", "nome"]) if (bot.validacoes[c + ".min"] > bot.validacoes[c + ".max"]) falha(`${c}.min maior que ${c}.max`);

  // ## Repasse para humano
  for (const it of itens("repasse")) {
    const [k, v] = par(it, "repasse");
    const lista = v.split(/[,|]/).map(s => semAcento(s)).filter(Boolean);
    if (k === "palavras" || k === "frases") { if (!lista.length) falha(`"${k}" vazio`, it.n); bot.repasse[k].push(...lista); }
    else if (k === "escolhas") {
      for (const par2 of v.split(";")) { // várias: "a = X; b = Y" (vírgula pode estar na opção)
        const mm = par2.match(/^\s*([a-z][a-z0-9_]*)\s*=\s*(.+?)\s*$/);
        if (!mm) falha(`"escolhas" no formato "id_da_escolha = Opção"`, it.n);
        const e = bot.etapas.find(x => x.tipo === "escolha" && x.id === mm[1]);
        if (!e) falha(`"escolhas": "${mm[1]}" não é uma escolha da Triagem`, it.n);
        if (!e.opcoes.some(o => semAcento(o) === semAcento(mm[2]))) falha(`"escolhas": "${mm[2]}" não é opção de "${mm[1]}"`, it.n);
        bot.repasse.escolhas.push({ etapa: e.sessao, opcao: semAcento(mm[2]) });
      }
    } else falha(`chave de repasse desconhecida "${k}" (aceitas: palavras, frases, escolhas)`, it.n);
  }
  if (!bot.repasse.palavras.length && !bot.repasse.frases.length) falha(`"## Repasse para humano" precisa de "- palavras: ..." ou "- frases: ..." (o cliente sempre tem de conseguir chamar uma pessoa)`);

  // ## Proibido (lista de frases; vai para as instruções da IA e para a documentação)
  for (const it of itens("proibido")) bot.proibido.push(valor(it.txt));

  bot.temPedido = bot.sequencia.includes("produto");
  for (const e of bot.etapas) delete e.n;
  return bot;
}

// Regras de ordem das etapas do motor (dependências entre elas). Etapas genéricas podem ficar em qualquer lugar fora dos blocos.
function validarOrdem(etapas, falha) {
  const ids = etapas.map(e => e.id);
  const pos = (id) => ids.indexOf(id);
  const linha = (id) => etapas[pos(id)]?.n;
  if (pos("confirmar") < 0) falha(`a Triagem precisa terminar em "confirmar"`);
  if (pos("confirmar") !== ids.length - 1) falha(`"confirmar" tem de ser a última etapa`, linha("confirmar"));
  if (ids.length < 2) falha(`a Triagem precisa de pelo menos uma etapa antes de "confirmar"`);
  const logo = (depois, antes) => {
    if (pos(depois) < 0) return;
    if (pos(antes) < 0) falha(`"${depois}" precisa da etapa "${antes}"`, linha(depois));
    if (pos(depois) !== pos(antes) + 1) falha(`"${depois}" tem de vir logo depois de "${antes}"`, linha(depois));
  };
  logo("quantidade", "produto");
  if (pos("mais") >= 0) logo("mais", pos("quantidade") >= 0 ? "quantidade" : "produto");
  logo("referencia", "endereco");
  logo("troco", "pagamento");
  if (pos("pagamento") >= 0) {
    if (pos("produto") < 0) falha(`"pagamento" precisa da etapa "produto" (o total vem dos produtos)`, linha("pagamento"));
    if (pos("pagamento") < pos("produto")) falha(`"pagamento" tem de vir depois de "produto"`, linha("pagamento"));
  }
}
