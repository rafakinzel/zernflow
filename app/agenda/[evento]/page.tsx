import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Sora } from "next/font/google";
import { acharEvento, botoesDaAgenda } from "@/lib/agenda/evento";

const sora = Sora({ subsets: ["latin"], weight: ["700"] });
const AZUL = "#003B5C";

type Props = { params: Promise<{ evento: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const evento = acharEvento((await params).evento);
  if (!evento) return {};
  return {
    title: { absolute: evento.titulo },
    description: `${evento.dia}. ${evento.hora}.`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
    icons: {
      icon: [{ url: "/materiais/icone-64.png", sizes: "64x64", type: "image/png" }],
      apple: "/materiais/icone-180.png",
    },
  };
}

export default async function PaginaAgenda({ params }: Props) {
  const evento = acharEvento((await params).evento);
  if (!evento) notFound();
  const botoes = botoesDaAgenda(evento, (await headers()).get("user-agent") ?? "");

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-10 text-[#1B2A33] antialiased" style={{ background: AZUL }}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl md:p-8">
        <h1 className={`${sora.className} text-2xl font-bold leading-tight`}>{evento.titulo}</h1>
        <p className="mt-4 text-lg font-semibold">{evento.dia}</p>
        <p className="mt-1 text-base">{evento.hora}</p>
        <p className="mt-1 text-base text-[#56656F]">{evento.onde}</p>

        {botoes.map((botao, i) => (
          <a
            key={botao.rotulo}
            href={botao.href}
            className={`flex w-full items-center justify-center rounded-xl px-5 py-4 text-center text-base font-semibold ${
              i === 0 ? "mt-6 text-white" : "mt-3 border border-[#D5DEE3]"
            }`}
            style={i === 0 ? { background: AZUL } : undefined}
          >
            {botao.rotulo}
          </a>
        ))}

        <div className="mt-7 border-t border-[#D5DEE3] pt-5">
          <p className="text-[15px] leading-relaxed text-[#56656F]">
            A agenda não abriu? Entra no grupo VIP: o link do ao vivo e os avisos do dia chegam por lá.
          </p>
          <a
            href={evento.grupoVip}
            className="mt-3 flex w-full items-center justify-center rounded-xl border border-[#D5DEE3] px-5 py-4 text-base font-semibold"
          >
            Entrar no grupo VIP
          </a>
        </div>
      </div>
    </main>
  );
}
