import { describe, expect, it } from "vitest";
import { acharEvento, arquivoDaAgenda, botoesDaAgenda, linkDoGoogle } from "./evento";
import { destinoDeMateriais } from "@/lib/materiais/host";
import { materiaisDoFlow } from "@/lib/materiais/conferir-link";

const evento = acharEvento("imersao")!;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36 Instagram 350.0";

describe("event calendar page", () => {
  it("is at 19:00 to 21:30 in Sydney on 13 January", () => {
    const local = (v: string) =>
      new Date(v.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/, "$1-$2-$3T$4:$5:$6Z")).toLocaleString("en-GB", {
        timeZone: evento.fuso, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
      });
    expect(local(evento.inicio)).toMatch(/Wednesday.*13 January 2027.*19:00/);
    expect(local(evento.fim)).toMatch(/13 January 2027.*21:30/);
  });

  it("leaves Instagram for Safari on the iPhone, and stays put in Safari", () => {
    expect(botoesDaAgenda(evento, `${IPHONE} Instagram 350.0`)[0].href).toBe(
      "x-safari-https://materiais.thiagoborrelli.com/agenda/imersao/evento.ics"
    );
    expect(botoesDaAgenda(evento, `${IPHONE} Safari/604.1`)[0].href).toMatch(/^https:.*evento\.ics$/);
  });

  it("opens the calendar app on Android, with the site as the way back", () => {
    const { href } = botoesDaAgenda(evento, ANDROID)[0];
    expect(href).toMatch(/^intent:\/\/calendar\.google\.com\/calendar\/render\?/);
    expect(href).toContain("package=com.google.android.calendar");
    expect(href).toContain(encodeURIComponent(linkDoGoogle(evento)));
  });

  it("offers both calendars elsewhere", () => {
    expect(botoesDaAgenda(evento, "Mozilla/5.0 (Macintosh)")).toHaveLength(2);
  });

  it("writes a valid file, with commas escaped", () => {
    const ics = arquivoDaAgenda(evento);
    expect(ics).toContain("DTSTART:20270113T080000Z\r\n");
    expect(ics).toContain("21h30\\, horário");
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const linha of ics.split("\r\n")) expect(Buffer.byteLength(linha)).toBeLessThanOrEqual(75);
  });

  it("is reachable on the public address and is not taken for a material", () => {
    expect(destinoDeMateriais("/agenda/imersao")).toEqual({ tipo: "seguir" });
    expect(destinoDeMateriais("/agenda/imersao/evento.ics")).toEqual({ tipo: "seguir" });
    expect(destinoDeMateriais("/agenda/imersao/outra")).toEqual({ tipo: "nao_existe" });
    expect(materiaisDoFlow([{ url: "https://materiais.thiagoborrelli.com/agenda/imersao" }])).toEqual([]);
  });
});
