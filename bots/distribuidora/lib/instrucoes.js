// Parser das instruções de um bot (ramos/<id>/instrucoes.md). Sem dependências.
// Lê o Markdown (front-matter + seções de título fixo) e devolve a estrutura que o fluxo usa.
// MD inválido = exceção com mensagem clara (arquivo, linha e o que corrigir). Formato: docs/instrucoes-bot.md.
import { TEXTOS_PADRAO, ATENDIMENTOS, PADROES_ATENDIMENTO, problemasTexto, tamanhoMaximo, LIMITES_WA, MAX_TITULO_RESUMO } from "./textos.js";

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
const FRONT_OPCIONAL = ["atendimento"];
const SECOES = { "tom": "tom", "mensagens": "mensagens", "triagem": "triagem", "dados obrigatorios": "dados", "validacoes": "validacoes", "repasse para humano": "repasse", "proibido": "proibido", "instrucoes para ia": "ia" };
const OBRIGATORIAS = ["tom", "mensagens", "triagem", "dados", "repasse", "proibido"];
const TITULO = { tom: "Tom", mensagens: "Mensagens", triagem: "Triagem", dados: "Dados obrigatórios", validacoes: "Validações", repasse: "Repasse para humano", proibido: "Proibido", ia: "Instruções para IA" };
// Chaves aceitas em "## Mensagens": os textos do motor, menos os das etapas (esses vêm da Triagem)
const RESERVADAS = new Set([...Object.values(CHAVE_DA_ETAPA), "perguntaNomePerfil"]);
export const CHAVES_MENSAGEM = Object.keys(TEXTOS_PADRAO).filter(k => !RESERVADAS.has(k));
// N-17: limites de tamanho (antes de qualquer outra leitura). Um MD é texto de treinamento: 64 KB e 2000 caracteres por linha
// sobram (o gas-agua tem ~7 KB e a maior linha ~200).
export const MAX_ARQUIVO = 64 * 1024, MAX_LINHA = 2000;

// N-26: só chaves próprias (nada de "constructor", "__proto__", "toString" vindos do protótipo)
const tem = (obj, k) => Object.hasOwn(obj, k);
const semAcento = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const valor = (s) => String(s).trim().replaceAll("\\n", "\n");
const ESPACO = new Set([" ", "\t", "\f", "\v", " "]);
const ehEspaco = (c) => ESPACO.has(c);
const CHAVE_RE = /^[A-Za-z_][A-Za-z0-9_.]*$/; // só classes simples e âncoras: tempo linear
const ID_RE = /^[a-z][a-z0-9_]*$/;
// N-17: leitores por operação de string (sem regex com retrocesso). Devolvem null quando a linha não é daquele tipo.
// "## Título ##" -> "Título"
function lerTitulo(l) {
  if (!l.startsWith("##") || l.startsWith("###") || !ehEspaco(l[2] ?? "")) return null;
  let t = l.slice(2).trim();
  let f = t.length; while (f > 0 && t[f - 1] === "#") f--;
  t = t.slice(0, f).trim();
  return t || null;
}
// "- texto", "* texto", "1. texto", "1) texto" -> "texto"
function lerItem(l) {
  let i = 0;
  if (l[0] === "-" || l[0] === "*") i = 1;
  else { while (i < l.length && l[i] >= "0" && l[i] <= "9") i++; if (i === 0 || (l[i] !== "." && l[i] !== ")")) return null; i++; }
  if (!ehEspaco(l[i] ?? "")) return null;
  return l.slice(i).trim();
}
// "chave: resto" -> [chave, resto] (a chave sem espaço nas pontas); sem ":" -> null
function separar(t) {
  const i = t.indexOf(":");
  return i < 0 ? null : [t.slice(0, i).trim(), t.slice(i + 1).trim()];
}
// "  chave: valor" (2+ espaços de recuo, chave a-z e _) -> {k, v}
function lerAtributo(l) {
  let i = 0; while (i < l.length && ehEspaco(l[i])) i++;
  if (i < 2) return null;
  const par = separar(l.slice(i));
  return par && /^[a-z_]+$/.test(par[0]) ? { k: par[0], v: par[1] } : null;
}
// BUG-25: chave com acento ganha um erro que diz o que fazer
const dicaAcento = (k) => (/[^\x00-\x7f]/.test(k) && CHAVE_RE.test(semAcento(k).replace(/\s/g, "")) ? `chave inválida "${k}": use sem acento (ex.: ${semAcento(k)})` : null);

/** @returns bot pronto para o fluxo. Lança ErroInstrucoes. */
export function lerInstrucoes(md, { arquivo = "instrucoes.md" } = {}) {
  const falha = (msg, linha) => { throw new ErroInstrucoes(`${arquivo}${linha ? ` (linha ${linha})` : ""}: ${msg}`); };
  const bruto = String(md ?? "");
  // N-17: tamanho antes de tudo
  const bytes = Buffer.byteLength(bruto, "utf8");
  if (bytes > MAX_ARQUIVO) falha(`arquivo grande demais (${Math.ceil(bytes / 1024)} KB; limite ${MAX_ARQUIVO / 1024} KB). Divida o texto ou encurte as mensagens`);
  const linhasBrutas = bruto.split("\n");
  for (let i = 0; i < linhasBrutas.length; i++) if (linhasBrutas[i].length > MAX_LINHA) falha(`linha longa demais (${linhasBrutas[i].length} caracteres; limite ${MAX_LINHA})`, i + 1);
  // comentários HTML somem (o modelo é comentado assim), preservando a contagem de linhas. Busca por indexOf (linear).
  let texto = bruto.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  for (let a = texto.indexOf("<!--"); a >= 0; a = texto.indexOf("<!--", a)) {
    const b = texto.indexOf("-->", a + 4);
    const fim = b < 0 ? texto.length : b + 3;
    texto = texto.slice(0, a) + texto.slice(a, fim).replace(/[^\n]/g, "") + texto.slice(fim);
  }
  const linhas = texto.split("\n");
  if (linhas[0]?.charCodeAt(0) === 0xfeff) linhas[0] = linhas[0].slice(1); // BOM

  // front-matter
  if (linhas[0]?.trim() !== "---") falha("o arquivo tem de começar com o cabeçalho entre linhas '---' (id, nome, ramo, versao, status)", 1);
  const fim = linhas.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (fim < 0) falha("cabeçalho sem a linha '---' de fechamento", 1);
  const meta = {};
  for (let i = 1; i < fim; i++) {
    const l = linhas[i].trim(); if (!l) continue;
    const par = separar(l);
    if (!par || !/^[a-z_]+$/.test(par[0])) falha(dicaAcento(par?.[0] ?? "") || `linha do cabeçalho não está no formato "chave: valor"`, i + 1);
    if (!FRONT.includes(par[0]) && !FRONT_OPCIONAL.includes(par[0])) falha(`campo de cabeçalho desconhecido "${par[0]}" (aceitos: ${[...FRONT, ...FRONT_OPCIONAL].join(", ")})`, i + 1);
    let v = par[1];
    if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v.at(-1) === v[0]) v = v.slice(1, -1);
    meta[par[0]] = v.trim();
  }
  for (const k of FRONT) if (!meta[k]) falha(`falta "${k}" no cabeçalho`);
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(meta.id)) falha(`id "${meta.id}" inválido (só a-z, 0-9 e '-')`);
  if (!STATUS.includes(meta.status)) falha(`status "${meta.status}" inválido (use teste ou producao)`);
  if (!/^\d{1,4}\.\d{1,4}(\.\d{1,4})?$/.test(meta.versao)) falha(`versao "${meta.versao}" inválida (ex.: 1.0.0)`);
  if (meta.atendimento != null && !ATENDIMENTOS.includes(meta.atendimento)) falha(`atendimento "${meta.atendimento}" inválido (use ${ATENDIMENTOS.join(", ")})`);

  // seções "## Título"
  const secoes = {};
  let atual = null;
  for (let i = fim + 1; i < linhas.length; i++) {
    const l = linhas[i];
    const h = lerTitulo(l);
    if (h) {
      const chave = semAcento(h);
      if (!tem(SECOES, chave)) falha(`seção desconhecida "## ${h}" (aceitas: ${Object.values(TITULO).join(", ")})`, i + 1);
      const nome = SECOES[chave];
      if (secoes[nome]) falha(`seção "## ${h}" repetida`, i + 1);
      secoes[nome] = []; atual = nome; continue;
    }
    if (l.startsWith("###")) { if (atual) falha(`sub-título "${l.trim()}" não é aceito dentro das seções`, i + 1); continue; }
    if (l.startsWith("#") && ehEspaco(l[1] ?? "")) continue; // título do documento
    if (atual) secoes[atual].push({ l, n: i + 1 });
  }
  for (const s of OBRIGATORIAS) if (!secoes[s]) falha(`falta a seção obrigatória "## ${TITULO[s]}"`);

  // "chave:" no começo da linha (com ou sem "(tipo)") = parece item esquecido sem "- "
  const pareceChave = (t) => {
    const par = separar(t); if (!par) return false;
    let k = par[0];
    if (k.endsWith(")")) { const a = k.lastIndexOf("("); if (a < 0 || !/^[a-z]+$/.test(k.slice(a + 1, -1))) return false; k = k.slice(0, a).trim(); }
    return CHAVE_RE.test(k) || !!dicaAcento(k);
  };
  // itens "- chave: valor" (ou "1. chave: valor") com atributos indentados "  chave: valor"
  const itens = (nome, { atributos = false } = {}) => {
    const out = [];
    for (const { l, n } of secoes[nome] || []) {
      if (!l.trim()) continue;
      const item = lerItem(l);
      if (item !== null) { out.push({ txt: item, n, attrs: [] }); continue; }
      const attr = lerAtributo(l);
      if (attr && atributos && out.length) { out.at(-1).attrs.push({ ...attr, n }); continue; }
      // parágrafo explicativo (sem "chave:" no começo e sem recuo) é aceito e ignorado; "chave: texto" sem "- " é erro
      if (!ehEspaco(l[0]) && !pareceChave(l.trim())) continue;
      falha(`linha fora do formato da seção "## ${TITULO[nome]}" (use "- chave: texto"${atributos ? " e atributos indentados com 2 espaços" : ""})`, n);
    }
    return out;
  };
  const textoLivre = (nome) => (secoes[nome] || []).map(x => x.l).join("\n").trim();
  const par = (it, nome) => {
    const p = separar(it.txt);
    if (!p || !CHAVE_RE.test(p[0])) falha((p && dicaAcento(p[0])) || `item sem "chave: texto" na seção "## ${TITULO[nome]}"`, it.n);
    return p;
  };
  // BUG-22 / BUG-29 / N-18: marcadores, limite do WhatsApp e regras de LGPD de cada texto
  const conferir = (chave, v, n, opcoes) => { const p = problemasTexto(chave, v, opcoes); if (p.length) falha(p[0], n); };

  const bot = { id: meta.id, nome: meta.nome, ramo: meta.ramo, versao: meta.versao, status: meta.status, atendimento: meta.atendimento || null, arquivo,
    tom: textoLivre("tom"), instrucoesIA: textoLivre("ia"), proibido: [], mensagens: {}, etapas: [], sequencia: [], dados: [],
    validacoes: { ...VALIDACOES_PADRAO }, repasse: { palavras: [], frases: [], escolhas: [] } };
  if (!bot.tom) falha(`a seção "## Tom" está vazia`);

  // ## Mensagens
  for (const it of itens("mensagens")) {
    const [k, v] = par(it, "mensagens");
    if (RESERVADAS.has(k)) falha(`a mensagem "${k}" é o texto de uma etapa: escreva-a na "## Triagem"`, it.n);
    if (!CHAVES_MENSAGEM.includes(k)) falha(`chave de mensagem desconhecida "${k}" (lista em docs/instrucoes-bot.md)`, it.n);
    if (tem(bot.mensagens, k)) falha(`mensagem "${k}" repetida`, it.n);
    if (!v) falha(`mensagem "${k}" vazia`, it.n);
    bot.mensagens[k] = valor(v);
    conferir(k, bot.mensagens[k], it.n);
  }

  // ## Triagem
  const vistos = new Set();
  for (const it of itens("triagem", { atributos: true })) {
    // "id", "id: texto", "id (tipo)", "id (tipo): texto"
    const p = separar(it.txt);
    let cab = p ? p[0] : it.txt.trim(), txt = p ? p[1] : "", tipo;
    if (cab.endsWith(")")) { const a = cab.lastIndexOf("("); if (a < 0) falha(`etapa fora do formato "- etapa: texto" ou "- id (pergunta|escolha): texto"`, it.n); tipo = cab.slice(a + 1, -1).trim(); cab = cab.slice(0, a).trim(); }
    const id = cab;
    if (!ID_RE.test(id) || (tipo != null && !/^[a-z]+$/.test(tipo))) falha(dicaAcento(id) || `etapa fora do formato "- etapa: texto" ou "- id (pergunta|escolha): texto"`, it.n);
    if (vistos.has(id)) falha(`etapa "${id}" repetida`, it.n);
    vistos.add(id);
    if (tipo == null) {
      if (!tem(ETAPAS_MOTOR, id)) falha(`etapa desconhecida "${id}" (o motor conhece: ${Object.keys(ETAPAS_MOTOR).join(", ")}; para uma pergunta nova use "- ${id} (pergunta): texto" ou "(escolha)")`, it.n);
      if (txt) {
        const chave = CHAVE_DA_ETAPA[id];
        bot.mensagens[chave] = valor(txt);
        conferir(chave, bot.mensagens[chave], it.n, chave === "tituloResumo" ? { limite: MAX_TITULO_RESUMO } : undefined);
      }
      for (const a of it.attrs) {
        const chave = tem(ATRIBUTOS_MOTOR, id) && tem(ATRIBUTOS_MOTOR[id], a.k) ? ATRIBUTOS_MOTOR[id][a.k] : null;
        if (!chave) falha(`atributo "${a.k}" não existe na etapa "${id}"`, a.n);
        bot.mensagens[chave] = valor(a.v);
        conferir(chave, bot.mensagens[chave], a.n);
      }
      bot.etapas.push({ id, sessao: ETAPAS_MOTOR[id], n: it.n });
      continue;
    }
    if (!TIPOS_GENERICOS.includes(tipo)) falha(`tipo de etapa desconhecido "(${tipo})" (aceitos: ${TIPOS_GENERICOS.join(", ")})`, it.n);
    if (tem(ETAPAS_MOTOR, id)) falha(`"${id}" é nome de etapa do motor; escolha outro id para a ${tipo}`, it.n);
    if (id.length > 30) falha(`id "${id}" longo demais (até 30)`, it.n);
    if (!txt) falha(`a ${tipo} "${id}" precisa do texto da pergunta`, it.n);
    const e = { id, sessao: "g:" + id, tipo, pergunta: valor(txt), rotulo: id, n: it.n };
    conferir(id, e.pergunta, it.n, { aceitos: ["loja"], tipo: tipo === "escolha" ? "interativo" : "texto" });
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
      } else {
        e[a.k] = valor(a.v);
        if (a.k === "erro") conferir(`${id}.erro`, e.erro, a.n, { aceitos: ["loja"], tipo: "texto" });
      }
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
  bot.temPedido = bot.sequencia.includes("produto");
  // BUG-23: tipo de atendimento; sem declarar, deduz pelas etapas (endereço = entrega; pedido sem endereço = retirada)
  if (!bot.atendimento) bot.atendimento = bot.sequencia.includes("endereco") ? "entrega" : bot.temPedido ? "retirada" : "solicitacao";
  if (bot.atendimento === "entrega" && !bot.sequencia.includes("endereco")) falha(`atendimento "entrega" precisa da etapa "endereco" na Triagem (ou use retirada, agendamento ou solicitacao)`);

  // ## Dados obrigatórios
  const coleta = new Set(bot.etapas.map(e => e.id));
  for (const it of itens("dados")) {
    const p = separar(it.txt);
    const dado = p ? p[0] : it.txt.trim(), motivo = p ? p[1] : "";
    if (!ID_RE.test(dado)) falha(dicaAcento(dado) || `dado fora do formato "- dado: mensagem quando faltar"`, it.n);
    const generico = bot.etapas.find(e => e.tipo && e.id === dado);
    if (!tem(DADOS_MOTOR, dado) && !generico) falha(`dado desconhecido "${dado}" (aceitos: ${Object.keys(DADOS_MOTOR).join(", ")} ou o id de uma pergunta/escolha da Triagem)`, it.n);
    if (tem(DADOS_MOTOR, dado) && !coleta.has(DADOS_MOTOR[dado])) falha(`o dado "${dado}" é obrigatório mas a Triagem não tem a etapa "${DADOS_MOTOR[dado]}"`, it.n);
    if (bot.dados.some(d => d.dado === dado)) falha(`dado "${dado}" repetido`, it.n);
    const m = motivo ? valor(motivo) : "";
    if (m) conferir(`${dado} (dado obrigatório)`, m, it.n, { aceitos: [], tipo: "texto" });
    bot.dados.push({ dado, motivo: m || `Falta responder: ${generico ? generico.rotulo : dado}.`, etapa: generico ? generico.sessao : ETAPAS_MOTOR[DADOS_MOTOR[dado]] });
  }
  if (!bot.dados.length) falha(`a seção "## Dados obrigatórios" precisa de pelo menos um dado`);
  // na ordem da Triagem (a validação central pergunta o primeiro que falta)
  bot.dados.sort((a, b) => bot.sequencia.indexOf(a.etapa) - bot.sequencia.indexOf(b.etapa));

  // ## Validações
  for (const it of itens("validacoes")) {
    const [k, v] = par(it, "validacoes");
    if (!tem(VALIDACOES_PADRAO, k)) falha(`validação desconhecida "${k}" (aceitas: ${Object.keys(VALIDACOES_PADRAO).join(", ")})`, it.n);
    const [lo, hi] = tem(FAIXA_VALIDACAO, k) ? FAIXA_VALIDACAO[k] : [1, 1000];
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
        const ps = par2.split("=");
        const eid = ps[0].trim(), opc = ps.slice(1).join("=").trim();
        if (ps.length < 2 || !ID_RE.test(eid) || !opc) falha(`"escolhas" no formato "id_da_escolha = Opção"`, it.n);
        const e = bot.etapas.find(x => x.tipo === "escolha" && x.id === eid);
        if (!e) falha(`"escolhas": "${eid}" não é uma escolha da Triagem`, it.n);
        if (!e.opcoes.some(o => semAcento(o) === semAcento(opc))) falha(`"escolhas": "${opc}" não é opção de "${eid}"`, it.n);
        bot.repasse.escolhas.push({ etapa: e.sessao, opcao: semAcento(opc) });
      }
    } else falha(`chave de repasse desconhecida "${k}" (aceitas: palavras, frases, escolhas)`, it.n);
  }
  if (!bot.repasse.palavras.length && !bot.repasse.frases.length) falha(`"## Repasse para humano" precisa de "- palavras: ..." ou "- frases: ..." (o cliente sempre tem de conseguir chamar uma pessoa)`);

  // ## Proibido (lista de frases; vai para as instruções da IA e para a documentação; NÃO é filtro do roteiro)
  for (const it of itens("proibido")) bot.proibido.push(valor(it.txt));

  // BUG-29: mensagens montadas com mais de um texto (saudação + aviso + 1ª pergunta etc.) cabem no limite do WhatsApp
  const p = problemasComposicao(bot, {});
  if (p.length) falha(p[0]);

  for (const e of bot.etapas) delete e.n;
  return bot;
}

/** Texto efetivo de uma chave para um bot (+ `textos` da config): config > MD > padrão do tipo de atendimento > padrão do motor. */
export function textoEfetivo(bot, textos, chave) {
  if (textos && tem(textos, chave) && textos[chave] != null) return String(textos[chave]);
  if (bot && tem(bot.mensagens, chave)) return bot.mensagens[chave];
  const tipo = bot?.atendimento && tem(PADROES_ATENDIMENTO, bot.atendimento) ? PADROES_ATENDIMENTO[bot.atendimento] : {};
  return tem(tipo, chave) ? tipo[chave] : TEXTOS_PADRAO[chave];
}
/**
 * BUG-29: limites das mensagens que o motor monta juntando textos (com os marcadores no tamanho máximo).
 * Devolve a lista de problemas (vazia = ok). Usado na carga do MD e na validação da config do cliente (`textos`).
 */
export function problemasComposicao(bot, textos = {}) {
  const T = (k) => textoEfetivo(bot, textos, k);
  const tam = (k) => tamanhoMaximo(T(k));
  const p = [];
  const I = LIMITES_WA.interativo, X = LIMITES_WA.texto;
  const prim = bot.etapas?.[0] || null;
  // pergunta da 1ª etapa (o começo da conversa: saudação + aviso de fechado/devolvido + pergunta)
  let perg = 0, lim = X;
  if (prim?.tipo) { perg = tamanhoMaximo(prim.pergunta); lim = prim.tipo === "escolha" ? I : X; }
  else if (prim?.id === "produto") { perg = tam("perguntaProduto"); lim = I; }
  else if (prim?.id === "nome") { perg = Math.max(tam("perguntaNomePerfil"), tam("perguntaNome")); lim = I; }
  else if (prim?.id === "endereco") perg = tam("perguntaEndereco") + 133;
  const aviso = Math.max(tam("fechadoAgendado"), tam("devolvido"));
  const comeco = tam("saudacao") + 1 + aviso + 2 + perg;
  if (comeco > lim) p.push(`a 1ª mensagem (saudacao + aviso de fechado/devolvido + pergunta da 1ª etapa) pode chegar a ${comeco} caracteres e passa do limite de ${lim} do WhatsApp; encurte a saudação, o aviso ou a pergunta`);
  if (bot.sequencia?.includes("produto")) {
    const m = Math.max(tam("numeroNoProduto"), tam("produtoNaoAchado")) + 2 + tam("perguntaProduto");
    if (m > I) p.push(`"numeroNoProduto"/"produtoNaoAchado" + "perguntaProduto" pode chegar a ${m} caracteres e passa do limite de ${I} (lista)`);
  }
  const ap = tam("apagarFeito") + 2 + tam("apagarPendente");
  if (ap > X) p.push(`"apagarFeito" + "apagarPendente" pode chegar a ${ap} caracteres e passa do limite de ${X}`);
  const conf = Math.max(tam("confirmacao"), tam("confirmacaoAgendado")) + 120 + tam("confirmacaoNovo");
  if (conf > X) p.push(`"confirmacao" + linha do Pix + "confirmacaoNovo" pode chegar a ${conf} caracteres e passa do limite de ${X}`);
  const longo = tam("longoDemais") + 1 + tam("enderecoLongo");
  if (longo > X) p.push(`"longoDemais" + "enderecoLongo" pode chegar a ${longo} caracteres e passa do limite de ${X}`);
  if (tam("tituloResumo") > MAX_TITULO_RESUMO) p.push(`o texto de "confirmar" (título do resumo) passa de ${MAX_TITULO_RESUMO} caracteres`);
  return p;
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
