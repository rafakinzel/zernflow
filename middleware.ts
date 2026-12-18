import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { destinoDeMateriais, ehHostDeMateriais } from "@/lib/materiais/host";

export async function middleware(request: NextRequest) {
  // materiais.thiagoborrelli.com: public material pages only, no session.
  if (ehHostDeMateriais(request.headers.get("host"))) {
    const destino = destinoDeMateriais(request.nextUrl.pathname);
    if (destino.tipo === "nao_existe") return new NextResponse("Not found", { status: 404 });
    if (destino.tipo === "reescrever") {
      const url = request.nextUrl.clone();
      url.pathname = destino.caminho;
      return NextResponse.rewrite(url);
    }
    return NextResponse.next();
  }
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
