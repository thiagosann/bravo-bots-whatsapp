// Versão do motor (a mesma do package.json; um teste confere). Usada por /api/saude.
export const VERSAO = "0.7.0";
// Commit curto: só existe em deploy feito pelo Git na Vercel (VERCEL_GIT_COMMIT_SHA). Deploy pela API = null.
export const commitCurto = (env = process.env) => (/^[0-9a-f]{7,40}$/.test(env.VERCEL_GIT_COMMIT_SHA || "") ? env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : null);
