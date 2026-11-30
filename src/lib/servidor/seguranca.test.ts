/**
 * Proteções do lado do Next: os cabeçalhos que o backend confere (chave, usuário, IP) e a
 * recusa de pedidos de outra origem (CSRF). `next/headers` e o backend são simulados.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { assinarSessao } from "@/lib/servidor/cookie-assinado";
import { pedidoDeOutraOrigem } from "@/lib/servidor/origem";

const ANA = "98ff6434-655e-486f-b255-1bd89542ea7f";

const requisicao = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  cabecalhos: {} as Record<string, string>,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (requisicao.cookie === undefined ? undefined : { value: requisicao.cookie }),
    set: vi.fn(),
    delete: vi.fn(),
  }),
  headers: async () => new Headers(requisicao.cabecalhos),
}));

const { fetchDoBack, ipDoNavegador } = await import("@/lib/servidor/chamar-back");
const rotaChat = await import("@/app/api/chat/route");
const { POST: entrar } = await import("@/app/api/auth/entrar/route");

let backend: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  backend = vi.fn<typeof fetch>(async () => Response.json({ mensagens: [], usuario: { _id: ANA } }));
  vi.stubGlobal("fetch", backend);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  requisicao.cookie = undefined;
  requisicao.cabecalhos = {};
});

const cabecalhosEnviados = (indice = 0) => new Headers(backend.mock.calls[indice][1]?.headers);

describe("chamadas do Next ao backend", () => {
  it("levam a chave secreta, o usuário do cookie assinado e o IP do navegador", async () => {
    vi.stubEnv("SOPHIA_API_SECRET", "segredo-entre-next-e-backend");
    requisicao.cookie = assinarSessao(ANA);
    requisicao.cabecalhos = { "x-forwarded-for": "203.0.113.7, 10.0.0.2" };

    await fetchDoBack("/casos?user_id=x", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });

    const enviados = cabecalhosEnviados();
    expect(enviados.get("X-Sophia-Chave")).toBe("segredo-entre-next-e-backend");
    expect(enviados.get("X-Sophia-Usuario")).toBe(ANA);
    expect(enviados.get("X-Sophia-IP")).toBe("203.0.113.7");
    expect(enviados.get("Content-Type")).toBe("application/json"); // o que a rota pôs continua
    expect(String(backend.mock.calls[0][0])).toMatch(/\/casos\?user_id=x$/);
  });

  it("sem a variável, não inventa chave; cookie forjado não vira usuário", async () => {
    vi.stubEnv("SOPHIA_API_SECRET", "");
    requisicao.cookie = `${ANA}.123.assinatura-falsa`;
    await fetchDoBack("/health");
    const enviados = cabecalhosEnviados();
    expect(enviados.has("X-Sophia-Chave")).toBe(false);
    expect(enviados.has("X-Sophia-Usuario")).toBe(false);
  });

  it("rotas reais passam pela função: o chat chega ao backend com a chave", async () => {
    vi.stubEnv("SOPHIA_API_SECRET", "segredo-entre-next-e-backend");
    requisicao.cookie = assinarSessao(ANA);
    await rotaChat.POST(new Request("http://x/api/chat", {
      method: "POST",
      body: JSON.stringify({ casoId: "c1", mensagem: "Quais os riscos?" }),
    }));
    expect(cabecalhosEnviados().get("X-Sophia-Chave")).toBe("segredo-entre-next-e-backend");
  });

  it("login (sem sessão) também leva a chave e o IP, para o limite de tentativas por IP", async () => {
    vi.stubEnv("SOPHIA_API_SECRET", "segredo-entre-next-e-backend");
    requisicao.cabecalhos = { "x-real-ip": "198.51.100.23" };
    await entrar(new Request("http://x/api/auth/entrar", {
      method: "POST",
      body: JSON.stringify({ email: "ana@ex.com", senha: "x" }),
    }));
    const enviados = cabecalhosEnviados();
    expect(enviados.get("X-Sophia-Chave")).toBe("segredo-entre-next-e-backend");
    expect(enviados.get("X-Sophia-IP")).toBe("198.51.100.23");
    expect(enviados.has("X-Sophia-Usuario")).toBe(false);
  });

  it("IP: prefere x-real-ip, depois o primeiro do x-forwarded-for", () => {
    expect(ipDoNavegador(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(ipDoNavegador(new Headers({ "x-forwarded-for": " 3.3.3.3 , 4.4.4.4" }))).toBe("3.3.3.3");
    expect(ipDoNavegador(new Headers())).toBe("");
  });
});

describe("pedido de outro site (CSRF)", () => {
  const h = (valores: Record<string, string>) => new Headers(valores);

  it("recusa POST, PATCH e DELETE vindos de outra origem", () => {
    const deFora = h({ origin: "https://site-malicioso.example", host: "front-sophia-one.vercel.app" });
    for (const metodo of ["POST", "PATCH", "DELETE"]) expect(pedidoDeOutraOrigem(metodo, deFora)).toBe(true);
    expect(pedidoDeOutraOrigem("POST", h({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(pedidoDeOutraOrigem("POST", h({ origin: "null", host: "front-sophia-one.vercel.app" }))).toBe(true);
  });

  it("aceita o próprio site, leituras e clientes que não são navegador", () => {
    const mesmo = h({ origin: "https://front-sophia-one.vercel.app", host: "front-sophia-one.vercel.app" });
    expect(pedidoDeOutraOrigem("POST", mesmo)).toBe(false);
    expect(pedidoDeOutraOrigem("POST", h({ origin: "http://localhost:3000", host: "localhost:3000" }))).toBe(false);
    expect(pedidoDeOutraOrigem("GET", h({ origin: "https://site-malicioso.example", host: "a" }))).toBe(false);
    expect(pedidoDeOutraOrigem("POST", h({ host: "front-sophia-one.vercel.app" }))).toBe(false);
  });

  it("atrás do proxy da Vercel usa o x-forwarded-host", () => {
    const vercel = h({ origin: "https://front-sophia-one.vercel.app", host: "interno", "x-forwarded-host": "front-sophia-one.vercel.app" });
    expect(pedidoDeOutraOrigem("POST", vercel)).toBe(false);
  });
});
