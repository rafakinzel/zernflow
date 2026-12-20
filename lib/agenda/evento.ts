/**
 * The "Adicionar na agenda" page of a launch event (Rafa, 20/12/2026).
 *
 * A Google Calendar link in the direct opens inside Instagram's own browser,
 * where nobody is signed in, and asks for a login. The page picks, for each
 * phone, the way out to the calendar the person already uses.
 *
 * One entry per event. Add one for each launch; old ones can be removed once
 * no message carries their link.
 */

export interface EventoDaAgenda {
  slug: string;
  titulo: string;
  /** UTC, written `YYYYMMDDTHHMMSSZ` as both calendars want it. */
  inicio: string;
  fim: string;
  fuso: string;
  dia: string;
  hora: string;
  onde: string;
  grupoVip: string;
}

export const EVENTOS: EventoDaAgenda[] = [
  {
    slug: "imersao",
    titulo: "Imersão online com Thiago Borrelli",
    // 13/01/2027, 19:00 to 21:30 in Sydney (UTC+11 in January).
    inicio: "20270113T080000Z",
    fim: "20270113T103000Z",
    fuso: "Australia/Sydney",
    dia: "Quarta-feira, 13 de janeiro",
    hora: "Das 19h às 21h30, horário de NSW",
    onde: "Ao vivo no YouTube",
    grupoVip: "https://chat.whatsapp.com/LpwqkFdrkNDGJ1GHs8p0VO",
  },
];

const BASE = "https://materiais.thiagoborrelli.com/agenda";

export function acharEvento(slug: string): EventoDaAgenda | null {
  return EVENTOS.find((e) => e.slug === slug) ?? null;
}

export function linkDoArquivo(evento: EventoDaAgenda): string {
  return `${BASE}/${evento.slug}/evento.ics`;
}

export function linkDoGoogle(evento: EventoDaAgenda): string {
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: evento.titulo,
    dates: `${evento.inicio}/${evento.fim}`,
    ctz: evento.fuso,
    details: `${evento.onde}. ${evento.hora}.`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Text values escape backslash, comma, semicolon and line break (RFC 5545). */
function texto(valor: string): string {
  return valor.replace(/([\\,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
}

export function arquivoDaAgenda(evento: EventoDaAgenda): string {
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Thiago Borrelli//Agenda//PT",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      // Fixed, so adding it twice updates the event instead of repeating it.
      `UID:${evento.slug}-${evento.inicio}@thiagoborrelli.com`,
      `DTSTAMP:${evento.inicio}`,
      `DTSTART:${evento.inicio}`,
      `DTEND:${evento.fim}`,
      `SUMMARY:${texto(evento.titulo)}`,
      `DESCRIPTION:${texto(`${evento.onde}. ${evento.hora}.`)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${texto(evento.titulo)}`,
      "TRIGGER:-PT1H",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n") + "\r\n"
  );
}

export interface BotaoDaAgenda {
  rotulo: string;
  href: string;
}

/** The calendar buttons for this phone, the best one first. */
export function botoesDaAgenda(evento: EventoDaAgenda, userAgent: string): BotaoDaAgenda[] {
  const google = linkDoGoogle(evento);
  const arquivo = linkDoArquivo(evento);
  const dentroDeApp = /Instagram|FBAN|FBAV|FB_IAB/i.test(userAgent);

  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    // Only Safari shows the "add event" sheet; Instagram's browser may not.
    const href = dentroDeApp ? arquivo.replace(/^https:/, "x-safari-https:") : arquivo;
    return [{ rotulo: "Adicionar na agenda do iPhone", href }];
  }
  if (/Android/i.test(userAgent)) {
    // Opens the Google Calendar app, already signed in; without it, the site.
    const intent =
      google.replace(/^https:/, "intent:") +
      `#Intent;scheme=https;package=com.google.android.calendar;S.browser_fallback_url=${encodeURIComponent(google)};end`;
    return [{ rotulo: "Adicionar na agenda", href: intent }];
  }
  return [
    { rotulo: "Adicionar no Google Agenda", href: google },
    { rotulo: "Outra agenda (Apple, Outlook)", href: arquivo },
  ];
}
