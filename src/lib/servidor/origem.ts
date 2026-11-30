/**
 * Proteção contra CSRF nas rotas /api: um site de terceiros não consegue mandar o navegador de
 * quem está logado criar caso, apagar documento, gastar a IA etc.
 *
 * O cookie já é `SameSite=Lax` (o navegador não o envia em POST vindo de outro site); esta
 * conferência é a segunda camada: pedido que altera dados e vem de outra origem é recusado.
 * Sem `Origin` e sem `Sec-Fetch-Site` não é navegador (curl, servidor): CSRF não se aplica, e o
 * cookie de alguém teria de ter vazado antes.
 */

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

export function pedidoDeOutraOrigem(
  metodo: string,
  cabecalhos: Pick<Headers, "get">,
): boolean {
  if (METODOS_SEGUROS.has(metodo.toUpperCase())) return false;
  const site = cabecalhos.get("sec-fetch-site");
  if (site === "cross-site") return true;
  const origem = cabecalhos.get("origin");
  if (!origem) return false;
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host");
  if (!host) return true;
  try {
    return new URL(origem).host !== host.split(",")[0].trim();
  } catch {
    return true; // "null" (iframe sandbox, arquivo local) ou lixo
  }
}
