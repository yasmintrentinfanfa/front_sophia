import { idDoUsuarioNaSessao } from "@/lib/servidor/sessao-usuario";
import { fetchDoBack } from "@/lib/servidor/chamar-back";

export async function POST(pedido: Request) {
  const corpo = (await pedido.json()) as {
    casoId?: string;
    texto?: string;
    duracaoSegundos?: number;
    origem?: string;
  };
  const casoId = (corpo.casoId ?? "").trim();
  const texto = (corpo.texto ?? "").trim();
  const duracao = Number(corpo.duracaoSegundos);
  const duracaoSegundos =
    Number.isFinite(duracao) && duracao > 0 ? Math.min(Math.round(duracao), 360_000) : undefined;
  // "audio" = transcrição; "manual" = relato escrito à mão.
  const origem = corpo.origem === "manual" ? "manual" : "audio";
  const userId = await idDoUsuarioNaSessao();
  if (!userId) {
    return Response.json({ erro: "Entre na sua conta para salvar a transcrição." }, { status: 401 });
  }
  if (!casoId || !texto) {
    return Response.json({ erro: "Informe o caso e o texto da transcrição." }, { status: 400 });
  }

  try {
    const res = await fetchDoBack("/salvar-transcricao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        texto,
        user_id: userId,
        caso_id: casoId,
        origem,
        ...(duracaoSegundos === undefined ? {} : { duracao_segundos: duracaoSegundos }),
      }),
    });
    const dados = await res.json().catch(() => ({}));
    return Response.json(dados, { status: res.status });
  } catch {
    return Response.json({ erro: "Não foi possível salvar no banco." }, { status: 503 });
  }
}
