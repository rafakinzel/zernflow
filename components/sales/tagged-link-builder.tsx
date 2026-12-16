"use client";

import { useState, useTransition } from "react";
import { shortenLink } from "@/lib/actions/short-links";
import {
  LINK_LAUNCHES,
  LINK_MEDIUMS,
  LINK_PAGES,
  LINK_SOURCES,
  buildTaggedLink,
  type LinkMedium,
  type LinkSource,
} from "@/lib/sales/links";
import { dayIn } from "@/lib/sales/captacao/dates";
import { CAPTURE_TIME_ZONE } from "@/lib/sales/captacao/config";

const field = "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";

/** The "Links com etiquetas" tab: pick, type the piece, copy. Only "Encurtar" stores anything (code → link). */
export function TaggedLinkBuilder() {
  const [page, setPage] = useState<string>(LINK_PAGES[0].url);
  const [source, setSource] = useState<LinkSource>("instagram");
  const [medium, setMedium] = useState<LinkMedium>("stories");
  const [campaign, setCampaign] = useState<string>(LINK_LAUNCHES[0].campaign);
  const [piece, setPiece] = useState("");
  const [day, setDay] = useState(() => dayIn(CAPTURE_TIME_ZONE));
  const [copied, setCopied] = useState<"" | "long" | "short">("");
  const [short, setShort] = useState<{ for: string; url?: string; error?: string } | null>(null);
  const [shortening, startShortening] = useTransition();

  const dated = LINK_MEDIUMS.find((m) => m.value === medium)?.dated;
  const link = buildTaggedLink({ pageUrl: page, source, medium, campaign, piece, day });

  // A short link shown for an older version of the link would be wrong, so it only shows for this one.
  const shortNow = short?.for === link ? short : null;

  async function copy(text: string, which: "long" | "short") {
    await navigator.clipboard.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(""), 2000);
  }

  function shorten() {
    const target = link;
    startShortening(async () => {
      const r = await shortenLink(target);
      setShort("short" in r ? { for: target, url: r.short } : { for: target, error: r.error });
    });
  }

  return (
    <div className="mt-6 space-y-5 text-sm">
      <p className="text-muted-foreground">
        Para bio, stories, posts, direct, e-mail, WhatsApp e YouTube. Anúncios ficam de fora: lá as
        etiquetas são postas pelo gestor de tráfego.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="font-medium">Página</span>
          <select className={field} value={page} onChange={(e) => setPage(e.target.value)}>
            {LINK_PAGES.map((p) => <option key={p.url} value={p.url}>{p.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Lançamento</span>
          <select className={field} value={campaign} onChange={(e) => setCampaign(e.target.value)}>
            {LINK_LAUNCHES.map((l) => <option key={l.campaign} value={l.campaign}>{l.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Origem</span>
          <select className={field} value={source} onChange={(e) => setSource(e.target.value as LinkSource)}>
            {LINK_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Lugar</span>
          <select className={field} value={medium} onChange={(e) => setMedium(e.target.value as LinkMedium)}>
            {LINK_MEDIUMS.map((m) => <option key={m.value} value={m.value}>{m.value}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Peça</span>
          <input
            className={field}
            value={piece}
            onChange={(e) => setPiece(e.target.value)}
            placeholder={medium === "email" ? "ex.: 01 convite" : "ex.: convite"}
            maxLength={60}
          />
        </label>
        {dated && (
          <label className="block">
            <span className="font-medium">Data da peça</span>
            <input type="date" className={field} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </label>
        )}
      </div>

      <div className="rounded-lg border border-border bg-muted/40 p-3">
        <p className="break-all font-mono text-xs" aria-live="polite">{link}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => copy(link, "long")}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
          >
            {copied === "long" ? "Copiado" : "Copiar link"}
          </button>
          {!shortNow?.url && (
            <button
              type="button"
              onClick={shorten}
              disabled={shortening}
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-60"
            >
              {shortening ? "Encurtando…" : "Encurtar"}
            </button>
          )}
        </div>

        {shortNow?.url && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">Link curto (leva para o link acima, com as etiquetas)</p>
            <p className="mt-1 break-all font-mono text-xs" aria-live="polite">{shortNow.url}</p>
            <button
              type="button"
              onClick={() => copy(shortNow.url!, "short")}
              className="mt-2 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              {copied === "short" ? "Copiado" : "Copiar link curto"}
            </button>
          </div>
        )}
        {shortNow?.error && <p className="mt-3 text-xs text-red-600" role="alert">{shortNow.error}</p>}
      </div>
    </div>
  );
}
