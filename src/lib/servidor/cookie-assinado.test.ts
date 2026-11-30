import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { assinarSessao, lerSessaoAssinada } from "@/lib/servidor/cookie-assinado";

const SEGREDO = "segredo-de-teste";
const ANA = "98ff6434-655e-486f-b255-1bd89542ea7f";
const BRUNO = "d11143d4-e6d6-435b-9807-4ecd182e905f";

describe("cookie de sessão assinado", () => {
  it("devolve o usuário quando o cookie é legítimo", () => {
    expect(lerSessaoAssinada(assinarSessao(ANA, SEGREDO), SEGREDO)).toBe(ANA);
  });

  it("recusa o UUID puro (o formato antigo, que permitia se passar por outro usuário)", () => {
    expect(lerSessaoAssinada(BRUNO, SEGREDO)).toBe("");
  });

  it("recusa trocar o UUID mantendo a assinatura de outra pessoa", () => {
    const daAna = assinarSessao(ANA, SEGREDO);
    const forjado = `${BRUNO}.${daAna.split(".").pop()}`;
    expect(lerSessaoAssinada(forjado, SEGREDO)).toBe("");
  });

  it("recusa cookie assinado com outro segredo", () => {
    expect(lerSessaoAssinada(assinarSessao(BRUNO, "segredo-do-atacante"), SEGREDO)).toBe("");
  });

  it("sessão vale 30 dias: depois disso o cookie copiado não abre mais a conta", () => {
    const emitido = 1_800_000_000;
    const cookie = assinarSessao(ANA, SEGREDO, emitido);
    const dia = 24 * 60 * 60;
    expect(lerSessaoAssinada(cookie, SEGREDO, emitido + 29 * dia)).toBe(ANA);
    expect(lerSessaoAssinada(cookie, SEGREDO, emitido + 31 * dia)).toBe("");
  });

  it("recusa data de emissão no futuro ou trocada (a data também é assinada)", () => {
    const emitido = 1_800_000_000;
    expect(lerSessaoAssinada(assinarSessao(ANA, SEGREDO, emitido + 3600), SEGREDO, emitido)).toBe("");
    const [id, , sig] = assinarSessao(ANA, SEGREDO, emitido).split(".");
    expect(lerSessaoAssinada(`${id}.${emitido + 31 * 24 * 3600}.${sig}`, SEGREDO, emitido)).toBe("");
  });

  it("recusa o formato antigo sem data (usuário.assinatura), mesmo com assinatura válida", () => {
    const antigo = `${ANA}.${createHmac("sha256", SEGREDO).update(ANA).digest("base64url")}`;
    expect(lerSessaoAssinada(antigo, SEGREDO)).toBe("");
  });

  it("recusa assinatura alterada, vazia ou cookie ausente", () => {
    const legitimo = assinarSessao(ANA, SEGREDO);
    expect(lerSessaoAssinada(`${legitimo}x`, SEGREDO)).toBe("");
    expect(lerSessaoAssinada(`${ANA}.`, SEGREDO)).toBe("");
    expect(lerSessaoAssinada(undefined, SEGREDO)).toBe("");
    expect(lerSessaoAssinada("", SEGREDO)).toBe("");
  });
});
