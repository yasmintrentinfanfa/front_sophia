import { NextResponse, type NextRequest } from "next/server";

import { pedidoDeOutraOrigem } from "@/lib/servidor/origem";

/** Recusa, nas rotas /api, pedido que altera dados vindo de outro site (CSRF). */
export function proxy(request: NextRequest) {
  if (pedidoDeOutraOrigem(request.method, request.headers)) {
    return NextResponse.json({ erro: "Pedido recusado: origem não permitida." }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
