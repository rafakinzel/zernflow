/**
 * Where a free material's PDF lives and the address people see for it.
 *
 * The file is in the public `iscas` bucket; the reader must never see the
 * storage host (Rafa, 07/12 and 18/12/2026), so
 * materiais.thiagoborrelli.com/material/<path> serves the file itself instead
 * of redirecting to it.
 */

export const MATERIAL_BASE = "https://materiais.thiagoborrelli.com/material/";

const CAMINHO = /^\d{4}-\d{2}\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.pdf$/;

const IMAGEM = /^\d{4}-\d{2}\/[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.jpg$/;

/** True only for "<yyyy-mm>/<file>.pdf": nothing else in the storage is reachable. */
export function ehCaminhoDeMaterial(caminho: string): boolean {
  return CAMINHO.test(caminho);
}

/** The same for a picture of one of the PDF's pages. */
export function ehCaminhoDeImagem(caminho: string): boolean {
  return IMAGEM.test(caminho);
}

/** The file's own address, for the server only. */
export function enderecoDoArquivo(caminho: string): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !(ehCaminhoDeMaterial(caminho) || ehCaminhoDeImagem(caminho))) return null;
  return `${base}/storage/v1/object/public/iscas/${caminho}`;
}

/** A link saved before 18/12/2026 redirected to the storage host. */
export function linkSemDesvio(url: string): string {
  return url.replace(/^https:\/\/(?:www\.)?thiagoborrelli\.com\/material\//, MATERIAL_BASE);
}
