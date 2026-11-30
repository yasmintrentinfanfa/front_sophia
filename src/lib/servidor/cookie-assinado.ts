import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Cookie de sessão no formato `<userId>.<emitidoEm>.<assinatura>`, com HMAC-SHA256.
 *
 * Sem a assinatura, bastaria trocar o valor do cookie pelo UUID de outra pessoa
 * para entrar na conta e nos casos dela. Com ela, qualquer alteração invalida o
 * cookie e a rota trata como "sem sessão".
 *
 * `emitidoEm` (segundos, assinado junto) dá prazo à sessão: um cookie copiado de um
 * computador ou de um log deixa de valer em 30 dias, mesmo que o navegador o guarde.
 * Cookies no formato antigo, sem a data, não valem mais (a pessoa entra de novo uma vez).
 */

/** Mesmo prazo do `maxAge` do cookie (back.ts). */
export const VALIDADE_SESSAO_SEGUNDOS = 60 * 60 * 24 * 30;
/** Folga para relógios de servidores diferentes. */
const FOLGA_RELOGIO_SEGUNDOS = 5 * 60;

const segredoDeDesenvolvimento = randomBytes(32).toString("hex");

/**
 * `SESSION_SECRET` é obrigatória em produção. Em desenvolvimento, sem ela, usa um
 * segredo aleatório por processo: funciona, mas todos saem da conta ao reiniciar
 * o `next dev`.
 */
export function segredoDaSessao() {
  const segredo = process.env.SESSION_SECRET;
  if (segredo) return segredo;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Defina SESSION_SECRET no ambiente para assinar o cookie de sessão.");
  }
  return segredoDeDesenvolvimento;
}

function assinatura(conteudo: string, segredo: string) {
  return createHmac("sha256", segredo).update(conteudo).digest("base64url");
}

const agoraEmSegundos = () => Math.floor(Date.now() / 1000);

export function assinarSessao(userId: string, segredo = segredoDaSessao(), emitidoEm = agoraEmSegundos()) {
  const conteudo = `${userId}.${emitidoEm}`;
  return `${conteudo}.${assinatura(conteudo, segredo)}`;
}

/** Devolve o `userId` só se a assinatura conferir e a sessão estiver no prazo; senão `""`. */
export function lerSessaoAssinada(
  valor: string | undefined,
  segredo = segredoDaSessao(),
  agora = agoraEmSegundos(),
) {
  if (!valor) return "";
  const ponto = valor.lastIndexOf(".");
  if (ponto <= 0) return "";

  const conteudo = valor.slice(0, ponto);
  const recebida = Buffer.from(valor.slice(ponto + 1));
  const esperada = Buffer.from(assinatura(conteudo, segredo));
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return "";

  const separador = conteudo.lastIndexOf(".");
  if (separador <= 0) return "";
  const userId = conteudo.slice(0, separador);
  const emitidoEm = Number(conteudo.slice(separador + 1));
  if (!Number.isInteger(emitidoEm)) return "";
  if (emitidoEm > agora + FOLGA_RELOGIO_SEGUNDOS) return "";
  if (agora - emitidoEm > VALIDADE_SESSAO_SEGUNDOS) return "";
  return userId;
}
