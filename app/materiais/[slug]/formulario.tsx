"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { linkSemDesvio } from "@/lib/materiais/arquivo";

type Props = {
  slug: string;
  codigo: string | null;
  /** The preview token: nothing is saved while the page waits for approval. */
  previa: string | null;
  titulo: string;
  subtitulo: string;
  itens: string[];
  paginas: string[];
};

const AZUL = "#003B5C";

export function FormularioMaterial({ slug, codigo, previa, titulo, subtitulo, itens, paginas }: Props) {
  const chave = `material:${slug}`;
  const [liberado, setLiberado] = useState<string | null>(null);
  // Somebody who already signed up on this device sees the material again.
  const salvo = useSyncExternalStore(
    () => () => {},
    () => {
      if (previa) return null; // the preview always starts at the form
      try {
        return window.localStorage.getItem(chave);
      } catch {
        return null;
      }
    },
    () => null
  );
  const pdfUrl = liberado ?? (salvo && linkSemDesvio(salvo));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (previa) return; // the address is what opens the preview
    // The code is for this person only: take it off the address bar so a
    // shared link does not carry their @ to somebody else's sign-up.
    // Kept for this tab, so a reload before signing up does not lose it.
    if (codigo) {
      try {
        window.sessionStorage.setItem(`${chave}:c`, codigo);
      } catch {}
    }
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [chave, codigo, previa]);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const dados = new FormData(e.currentTarget);
    let c = codigo;
    try {
      c = c ?? window.sessionStorage.getItem(`${chave}:c`);
    } catch {}
    try {
      const resposta = await fetch("/api/materiais/cadastro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          c,
          previa,
          nome: dados.get("nome"),
          email: dados.get("email"),
          campo_b7: dados.get("campo_b7"),
        }),
      });
      const json = await resposta.json().catch(() => ({}));
      if (!resposta.ok || !json.pdfUrl) {
        setErro(json.error ?? "Não deu para salvar agora. Tenta de novo em instantes.");
        return;
      }
      try {
        if (!previa) window.localStorage.setItem(chave, json.pdfUrl);
      } catch {}
      setLiberado(json.pdfUrl);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setErro("Sem conexão. Confere a internet e tenta de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main>
      {previa && (
        <p className="bg-[#FFF4D6] px-5 py-3 text-center text-sm font-medium text-[#5C4400]">
          Prévia para aprovação: a página ainda não está no ar e nenhum cadastro é salvo.
        </p>
      )}
      <header style={{ background: AZUL }} className="text-white">
        <div className="mx-auto max-w-5xl px-5 pb-14 pt-8 md:pb-20 md:pt-10">
          <p className="text-sm font-semibold tracking-wide text-white/80">Thiago Borrelli</p>

          <div className="mt-8 grid gap-10 md:mt-12 md:grid-cols-[1.1fr_1fr] md:items-start">
            <div>
              <p className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-medium uppercase tracking-wider text-white/90">
                Material gratuito
              </p>
              <h1
                className="mt-4 text-[2rem] font-bold leading-[1.12] md:text-5xl"
                style={{ fontFamily: "var(--font-sora), sans-serif" }}
              >
                {titulo}
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85 md:text-lg">{subtitulo}</p>
            </div>

            <div className="rounded-2xl bg-white p-6 text-[#1B2A33] shadow-xl md:p-7">
              {pdfUrl ? (
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wider text-[#13789A]">Pronto</p>
                  <h2 className="mt-2 text-2xl font-bold" style={{ fontFamily: "var(--font-sora), sans-serif" }}>
                    O seu material está aqui
                  </h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#56656F]">
                    O PDF abre no celular e no computador.
                  </p>
                  <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener"
                    className="mt-5 flex w-full items-center justify-center rounded-xl px-5 py-4 text-base font-semibold text-white transition hover:opacity-90"
                    style={{ background: "#13789A" }}
                  >
                    Baixar o PDF
                  </a>
                </div>
              ) : (
                <form onSubmit={enviar} noValidate>
                  <h2 className="text-xl font-bold" style={{ fontFamily: "var(--font-sora), sans-serif" }}>
                    Baixa o material aqui
                  </h2>
                  <p className="mt-1.5 text-[15px] text-[#56656F]">Coloca o seu nome e o seu e-mail, e o PDF abre aqui nesta página.</p>

                  <label className="mt-5 block text-sm font-medium" htmlFor="nome">
                    Nome
                  </label>
                  <input
                    id="nome"
                    name="nome"
                    type="text"
                    autoComplete="given-name"
                    required
                    maxLength={80}
                    className="mt-1.5 w-full rounded-xl border border-[#D5DEE3] bg-white px-4 py-3.5 text-base outline-none focus:border-[#13789A] focus:ring-2 focus:ring-[#13789A]/20"
                  />

                  <label className="mt-4 block text-sm font-medium" htmlFor="email">
                    E-mail
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    className="mt-1.5 w-full rounded-xl border border-[#D5DEE3] bg-white px-4 py-3.5 text-base outline-none focus:border-[#13789A] focus:ring-2 focus:ring-[#13789A]/20"
                  />

                  {/* Hidden from people; only robots fill it. */}
                  <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
                    <label htmlFor="campo_b7">Deixe em branco</label>
                    <input id="campo_b7" name="campo_b7" type="text" tabIndex={-1} autoComplete="off" />
                  </div>

                  {erro && (
                    <p role="alert" className="mt-4 rounded-lg bg-[#FDECEC] px-3 py-2 text-sm text-[#9B1C1C]">
                      {erro}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={enviando}
                    className="mt-5 w-full rounded-xl px-5 py-4 text-base font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                    style={{ background: "#13789A" }}
                  >
                    {enviando ? "Liberando..." : "Quero o material"}
                  </button>

                  <p className="mt-3 text-xs leading-relaxed text-[#56656F]">
                    Ao baixar, você também recebe e-mails do Thiago sobre dinheiro e investimentos na Austrália. Dá pra
                    sair quando quiser.{" "}
                    <a
                      href="https://thiagoborrelli.com/politica-de-privacidade/"
                      target="_blank"
                      rel="noopener"
                      className="underline"
                    >
                      Política de privacidade
                    </a>
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-5 py-12 md:py-16">
        <h2 className="text-2xl font-bold md:text-3xl" style={{ fontFamily: "var(--font-sora), sans-serif", color: AZUL }}>
          O que você vai saber no final
        </h2>
        <ol className="mt-6 grid gap-3 md:grid-cols-2">
          {itens.map((item, i) => (
            <li key={item} className="flex gap-4 rounded-2xl bg-white p-5 shadow-sm">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                style={{ background: AZUL }}
              >
                {i + 1}
              </span>
              <span className="pt-1.5 text-[15px] leading-relaxed">{item}</span>
            </li>
          ))}
        </ol>

        <h2
          className="mt-14 text-2xl font-bold md:text-3xl"
          style={{ fontFamily: "var(--font-sora), sans-serif", color: AZUL }}
        >
          {pdfUrl ? "As páginas" : "Uma olhada nas páginas"}
        </h2>
        <div className="-mx-5 mt-6 flex snap-x gap-4 overflow-x-auto px-5 pb-4 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
          {paginas.map((src, i) => {
            const fechada = !pdfUrl && i >= 3;
            return (
              <div key={src} className="relative w-44 shrink-0 snap-start md:w-auto">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`Página ${i + 1}`}
                  loading="lazy"
                  className={`w-full rounded-lg border border-[#D5DEE3] bg-white shadow-sm ${fechada ? "blur-[3px]" : ""}`}
                />
                {fechada && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold" style={{ color: AZUL }}>
                      No PDF completo
                    </span>
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {pdfUrl && (
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener"
            className="mt-8 inline-flex items-center justify-center rounded-xl px-6 py-4 text-base font-semibold text-white transition hover:opacity-90"
            style={{ background: "#13789A" }}
          >
            Baixar o PDF
          </a>
        )}
      </section>

      <footer className="border-t border-[#D5DEE3] bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 px-5 py-8 text-center text-sm text-[#56656F]">
          <div className="max-w-2xl leading-relaxed">
            <p>
              <strong className="text-[#1B2A33]">Thiago Borrelli</strong> é investidor, CNPI-P e Financial Adviser na
              Austrália.
            </p>
            <p>Esse material é conteúdo gratuito e não é recomendação de investimento.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <a href="https://www.instagram.com/thiagoborrelli/" target="_blank" rel="noopener" className="underline">
              @thiagoborrelli
            </a>
            <a href="https://thiagoborrelli.com/politica-de-privacidade/" target="_blank" rel="noopener" className="underline">
              Política de privacidade
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
