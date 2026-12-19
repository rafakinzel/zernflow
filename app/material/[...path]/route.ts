import { ehCaminhoDeImagem, enderecoDoArquivo } from "@/lib/materiais/arquivo";

/**
 * The PDF itself, at materiais.thiagoborrelli.com/material/<yyyy-mm>/<file>.pdf,
 * and the pictures of its pages (.jpg).
 * Served, not redirected, so the address bar keeps Thiago's domain.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const caminho = (await params).path.join("/");
  const endereco = enderecoDoArquivo(caminho);
  if (!endereco) return new Response("Not found", { status: 404 });

  const arquivo = await fetch(endereco, { cache: "no-store" }).catch((error) => {
    console.error("[materiais] could not reach the storage:", error);
    return null;
  });
  if (!arquivo) return new Response("Indisponível agora. Tenta de novo em instantes.", { status: 502 });
  if (!arquivo.ok || !arquivo.body) return new Response("Not found", { status: 404 });

  const headers = new Headers({
    "Content-Type": ehCaminhoDeImagem(caminho) ? "image/jpeg" : "application/pdf",
    "Content-Disposition": `inline; filename="${caminho.split("/")[1].replace(/^\d{10,}-/, "")}"`,
    "Cache-Control": "public, max-age=3600, s-maxage=86400",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
  });
  const tamanho = arquivo.headers.get("content-length");
  if (tamanho) headers.set("Content-Length", tamanho);
  return new Response(arquivo.body, { headers });
}
