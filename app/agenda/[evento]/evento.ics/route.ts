import { acharEvento, arquivoDaAgenda } from "@/lib/agenda/evento";

/** The event as a calendar file. Public: it holds only what the page shows. */
export async function GET(_req: Request, { params }: { params: Promise<{ evento: string }> }) {
  const evento = acharEvento((await params).evento);
  if (!evento) return new Response("Not found", { status: 404 });
  return new Response(arquivoDaAgenda(evento), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // Inline, not attachment: Safari then offers to add the event right away.
      "Content-Disposition": `inline; filename="${evento.slug}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
