import { cookies, headers } from "next/headers";

import { COOKIE_USUARIO, urlDoBack } from "@/lib/servidor/back";
import { lerSessaoAssinada } from "@/lib/servidor/cookie-assinado";

/**
 * Cabeçalhos que o backend confere (backend: seguranca.py).
 *
 * - `X-Sophia-Chave`: segredo compartilhado (`SOPHIA_API_SECRET`, só no servidor, nunca
 *   `NEXT_PUBLIC_`). Com ele definido nos dois projetos, o backend recusa quem o chama direto,
 *   sem passar pelo login do Next.
 * - `X-Sophia-Usuario`: o usuário do cookie assinado, para o limite de uso por pessoa.
 * - `X-Sophia-IP`: o IP do navegador, para o limite por IP (login, cadastro).
 */
export const CABECALHO_CHAVE = "X-Sophia-Chave";
export const CABECALHO_USUARIO = "X-Sophia-Usuario";
export const CABECALHO_IP = "X-Sophia-IP";

let avisouSemChave = false;

/** IP do navegador como a Vercel informa (x-real-ip; senão o primeiro do x-forwarded-for). */
export function ipDoNavegador(cabecalhos: Pick<Headers, "get">) {
  const real = cabecalhos.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const encaminhado = cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim();
  return encaminhado ? encaminhado.slice(0, 64) : "";
}

export async function cabecalhosDoBack(): Promise<Record<string, string>> {
  const saida: Record<string, string> = {};
  const chave = process.env.SOPHIA_API_SECRET?.trim();
  if (chave) {
    saida[CABECALHO_CHAVE] = chave;
  } else if (process.env.NODE_ENV === "production" && !avisouSemChave) {
    avisouSemChave = true;
    console.warn("SOPHIA_API_SECRET não definida: o backend aceita chamadas sem a chave do Next.");
  }
  try {
    const usuario = lerSessaoAssinada((await cookies()).get(COOKIE_USUARIO)?.value);
    if (usuario) saida[CABECALHO_USUARIO] = usuario;
  } catch {
    // Fora de uma requisição (testes, scripts): segue sem o usuário.
  }
  try {
    const ip = ipDoNavegador(await headers());
    if (ip) saida[CABECALHO_IP] = ip;
  } catch {
    // Idem: sem os cabeçalhos da requisição, o backend conta pelo IP de quem chamou.
  }
  return saida;
}

/** `fetch` para o backend: monta a URL (`urlDoBack`) e junta os cabeçalhos de segurança. */
export async function fetchDoBack(caminho: string, init: RequestInit = {}) {
  const cabecalhos = new Headers(init.headers);
  for (const [nome, valor] of Object.entries(await cabecalhosDoBack())) cabecalhos.set(nome, valor);
  return fetch(urlDoBack(caminho), { ...init, headers: cabecalhos });
}
