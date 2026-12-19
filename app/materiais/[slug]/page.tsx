import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Sora } from "next/font/google";
import { acharIsca, podeAbrir } from "@/lib/materiais/iscas";
import { lerCodigo } from "@/lib/materiais/codigo";
import { createServiceClient } from "@/lib/supabase/server";
import { FormularioMaterial } from "./formulario";

const sora = Sora({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-sora" });

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ c?: string; previa?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const isca = await acharIsca(await createServiceClient(), slug);
  if (!isca || !podeAbrir(isca, (await searchParams).previa)) return {};
  return {
    title: { absolute: `${isca.titulo} · Thiago Borrelli` },
    description: isca.subtitulo,
    robots: isca.teste || isca.previa ? { index: false, follow: false } : undefined,
    referrer: "no-referrer",
    // Thiago's own icon: without it the tab shows the BorrelliChat one.
    icons: {
      icon: [{ url: "/materiais/icone-64.png", sizes: "64x64", type: "image/png" }],
      apple: "/materiais/icone-180.png",
    },
    twitter: {
      card: "summary_large_image",
      title: isca.titulo,
      description: isca.subtitulo,
      images: [`https://materiais.thiagoborrelli.com${isca.paginas[0]}`],
    },
    openGraph: {
      title: isca.titulo,
      description: isca.subtitulo,
      url: `https://materiais.thiagoborrelli.com/${isca.slug}`,
      siteName: "Thiago Borrelli",
      images: [{ url: `https://materiais.thiagoborrelli.com${isca.paginas[0]}` }],
    },
  };
}

export default async function PaginaMaterial({ params, searchParams }: Props) {
  const { slug } = await params;
  const { c, previa } = await searchParams;
  const supabase = await createServiceClient();
  const isca = await acharIsca(supabase, slug);
  if (!isca || !podeAbrir(isca, previa)) notFound();

  // Count the visit: "tapped the button" is the step between "got the direct"
  // and "signed up". Only a valid code ties it to a contact.
  // A look at the preview is not a visit.
  const contactId = isca.previa ? null : lerCodigo(c ?? null);
  if (!isca.previa) {
    try {
      const { error } = await supabase.from("analytics_events").insert({
        workspace_id: isca.workspaceId,
        contact_id: contactId,
        event_type: "material_view",
        metadata: { slug: isca.slug, com_codigo: Boolean(contactId) },
      });
      if (error) console.error("[materiais] view not recorded:", error);
    } catch (error) {
      console.error("[materiais] view not recorded:", error);
    }
  }

  return (
    <div className={`${sora.variable} min-h-screen bg-[#F2F6F8] text-[#1B2A33] antialiased`}>
      <FormularioMaterial
        slug={isca.slug}
        codigo={contactId ? c! : null}
        previa={isca.previa ?? null}
        titulo={isca.titulo}
        subtitulo={isca.subtitulo}
        itens={isca.itens}
        paginas={isca.paginas}
      />
    </div>
  );
}
