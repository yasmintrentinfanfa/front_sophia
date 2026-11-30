import type { NextConfig } from "next";

const emDesenvolvimento = process.env.NODE_ENV === "development";

/**
 * Política de conteúdo (CSP): o navegador só carrega scripts, estilos, frames e conexões do
 * próprio site e do login do Google. Um script injetado não consegue mandar dados para outro
 * domínio nem carregar código de fora, e o site não abre dentro de iframe de terceiros.
 * 'unsafe-inline' fica porque o Next injeta scripts e estilos inline (sem nonce, as páginas
 * continuam estáticas); 'unsafe-eval' e ws: só no `next dev`.
 */
const GOOGLE = "https://accounts.google.com/gsi/";
const politica = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${GOOGLE}client${emDesenvolvimento ? " 'unsafe-eval'" : ""}`,
  `style-src 'self' 'unsafe-inline' ${GOOGLE}style`,
  "img-src 'self' blob: data: https://*.googleusercontent.com",
  "font-src 'self' data:",
  `connect-src 'self' ${GOOGLE}${emDesenvolvimento ? " ws: wss:" : ""}`,
  `frame-src ${GOOGLE}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(emDesenvolvimento ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const cabecalhosDeSeguranca = [
  { key: "Content-Security-Policy", value: politica },
  // Navegadores antigos que não entendem frame-ancestors.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Microfone só para o próprio site (gravação da conversa); o resto desligado.
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()" },
  // O login do Google abre em popup e precisa conversar com a janela que o abriu.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...(emDesenvolvimento
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  // Não anuncia "X-Powered-By: Next.js" (menos pista para quem procura falhas conhecidas).
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: cabecalhosDeSeguranca }];
  },
};

export default nextConfig;
