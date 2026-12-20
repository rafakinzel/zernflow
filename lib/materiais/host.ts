/**
 * Where a request to materiais.thiagoborrelli.com goes inside this app.
 *
 * That address shows only the material pages, their PDFs and the sign-up:
 * "/<slug>" is served from /materiais/<slug>, and everything else there is a
 * 404, the root included (no page lists every material, Rafa 18/12/2026),
 * so the dashboard and the rest of the API are never reachable through it.
 */

import { ehCaminhoDeImagem, ehCaminhoDeMaterial } from "./arquivo";

export function ehHostDeMateriais(host: string | null): boolean {
  return (host ?? "").split(":")[0].toLowerCase().startsWith("materiais.");
}

export type Destino = { tipo: "reescrever"; caminho: string } | { tipo: "seguir" } | { tipo: "nao_existe" };

export function destinoDeMateriais(pathname: string): Destino {
  if (pathname === "/api/materiais/cadastro") return { tipo: "seguir" };
  if (pathname.startsWith("/materiais/")) return { tipo: "seguir" };
  if (pathname.startsWith("/material/")) {
    const caminho = pathname.slice("/material/".length);
    return ehCaminhoDeMaterial(caminho) || ehCaminhoDeImagem(caminho) ? { tipo: "seguir" } : { tipo: "nao_existe" };
  }
  const slug = /^\/([a-z0-9-]{2,60})\/?$/.exec(pathname)?.[1];
  if (slug) return { tipo: "reescrever", caminho: `/materiais/${slug}` };
  return { tipo: "nao_existe" };
}
