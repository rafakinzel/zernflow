import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { buildCaptureReport, type GroupLine } from "@/lib/sales/captacao/report";
import { summarizeClarity } from "@/lib/sales/captacao/clarity";
import {
  CAPTURE_LIST_ID,
  CAPTURE_TIME_ZONE,
  CLARITY_RECORDINGS_URL,
} from "@/lib/sales/captacao/config";

/**
 * The "Captação L24" tab. Reads through the signed-in session, so the
 * database's sales lock applies (can_view_sales). Only numbers reach the
 * screen: the e-mail column is never selected.
 */
export async function CaptacaoReport({
  supabase,
  workspaceId,
}: {
  supabase: SupabaseClient<Database>;
  workspaceId: string;
}) {
  const PAGE = 1000;
  async function all<T>(
    query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
  ): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await query(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) return rows;
    }
  }

  let loaded;
  try {
    loaded = await Promise.all([
    all((from, to) =>
      supabase
        .from("sales_signups")
        .select("ac_contact_id, subscribed_at, utm_source, utm_campaign, utm_medium, utm_content, utm_term, device")
        .eq("workspace_id", workspaceId)
        .eq("list_id", CAPTURE_LIST_ID)
        .order("id")
        .range(from, to)
    ),
    all((from, to) =>
      supabase
        .from("sales_ad_spend")
        .select("ad_name, adset_name, campaign_name, spend, currency, updated_at")
        .eq("workspace_id", workspaceId)
        .order("day")
        .order("ad_id")
        .range(from, to)
    ),
    supabase
      .from("sales_clarity_daily")
      .select("day, metrics")
      .eq("workspace_id", workspaceId)
      .order("day", { ascending: false })
      .limit(7),
  ]);
  } catch {
    // Most likely the tables of migration 00036 are not in this database yet.
    return (
      <p className="mt-6 rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
        Os números da captação ainda não estão disponíveis: as tabelas novas não foram criadas neste banco.
      </p>
    );
  }
  const [signups, spend, clarity] = loaded;

  const now = new Date();
  const r = buildCaptureReport(signups, spend, now, CAPTURE_TIME_ZONE);
  const currency = spend.find((s) => s.currency)?.currency ?? "AUD";
  const lastSpend = spend.reduce<string | null>((m, s) => (!m || s.updated_at > m ? s.updated_at : m), null);
  const money = (n: number | null) =>
    n == null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(n);
  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat("pt-BR", { timeZone: CAPTURE_TIME_ZONE, dateStyle: "short", timeStyle: "short" }).format(new Date(iso))
      : "ainda não";
  const maxHour = Math.max(1, ...r.hourlyToday);

  return (
    <div className="mt-6 space-y-8 text-sm">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Inscritos" value={String(r.signups)} hint={`${r.fromAds} de anúncio · ${r.organic} orgânico · ${r.signups - r.withOrigin} sem etiqueta`} />
        <Stat label="Hoje" value={String(r.today)} hint="pelo horário de Sydney" />
        <Stat label="Gasto no Meta" value={money(r.spend)} hint={`atualizado: ${when(lastSpend)}`} />
        <Stat label="Custo por inscrito" value={money(r.cost)} hint="gasto ÷ inscritos de anúncio" />
      </div>

      <section>
        <h2 className="font-semibold">Hoje, hora a hora</h2>
        <div className="mt-3 flex h-24 items-end gap-1" role="img" aria-label={`Inscritos por hora hoje: ${r.hourlyToday.join(", ")}`}>
          {r.hourlyToday.map((n, h) => (
            <div key={h} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full rounded-sm bg-primary/70"
                style={{ height: `${(n / maxHour) * 72}px` }}
                title={`${h}h: ${n}`}
              />
              <span className="text-[10px] text-muted-foreground">{h % 3 === 0 ? h : ""}</span>
            </div>
          ))}
        </div>
      </section>

      <h2 className="border-b border-border pb-2 text-base font-semibold">Anúncios</h2>
      <Table title="Por campanha" rows={r.byCampaign} money={money} />
      <Table title="Por conjunto" rows={r.byAdset} money={money} />
      <Table title="Por anúncio" rows={r.byAd} money={money} />
      <div className="grid gap-8 lg:grid-cols-2">
        <Table title="Por ângulo" rows={r.byAngle} money={money} />
        <Table title="Por foto" rows={r.byPhoto} money={money} />
        <Table title="Por legenda" rows={r.byCaption} money={money} />
        <Table title="Por formato" rows={r.byFormat} money={money} />
        <Table title="Por posicionamento" rows={r.byPlacement} money={money} onlySignups />
      </div>

      <h2 className="border-b border-border pb-2 text-base font-semibold">Orgânico</h2>
      <p className="-mt-6 text-xs text-muted-foreground">
        Links fora dos anúncios: bio, stories, posts, direct, e-mail, WhatsApp e YouTube. Sem custo.
      </p>
      <div className="grid gap-8 lg:grid-cols-2">
        <Table title="Por origem" rows={r.organicBySource} money={money} onlySignups />
        <Table title="Por lugar" rows={r.organicByPlace} money={money} onlySignups />
      </div>
      <Table title="Por peça" rows={r.organicByPiece} money={money} onlySignups />

      <h2 className="border-b border-border pb-2 text-base font-semibold">Todos os inscritos</h2>
      <Table title="Por aparelho" rows={r.byDevice} money={money} onlySignups />

      <section>
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-semibold">Página da Imersão (Clarity)</h2>
          <a
            href={CLARITY_RECORDINGS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Ver gravações
          </a>
        </div>
        {clarity.data?.length ? (
          <table className="mt-3 w-full text-left">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Dia</th>
                <th className="py-1 text-right font-medium">Visitas</th>
                <th className="py-1 text-right font-medium">Rolagem média</th>
                <th className="py-1 text-right font-medium">Cliques de irritação</th>
                <th className="py-1 text-right font-medium">Cliques sem efeito</th>
                <th className="py-1 text-right font-medium">Saídas rápidas</th>
              </tr>
            </thead>
            <tbody>
              {clarity.data.map((d) => {
                const c = summarizeClarity(d.metrics);
                const n = (v: number | null, suffix = "") => (v == null ? "—" : `${Math.round(v)}${suffix}`);
                return (
                  <tr key={d.day} className="border-t border-border">
                    <td className="py-1.5">{d.day.split("-").reverse().join("/")}</td>
                    <td className="py-1.5 text-right">{n(c.sessions)}</td>
                    <td className="py-1.5 text-right">{n(c.scrollDepth, "%")}</td>
                    <td className="py-1.5 text-right">{n(c.rageClicks)}</td>
                    <td className="py-1.5 text-right">{n(c.deadClicks)}</td>
                    <td className="py-1.5 text-right">{n(c.quickBacks)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="mt-3 text-muted-foreground">
            A primeira foto do dia ainda não chegou. Ela fica pronta de manhã, com as últimas 24 horas.
          </p>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Inscritos chegam segundos depois da inscrição, com uma conferência a cada 15 minutos. O gasto
        atualiza de hora em hora, e o Meta ainda ajusta os últimos 1 a 3 dias. Posicionamento e
        aparelho mostram só inscritos: o gasto do Meta não vem separado assim.
      </p>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function Table({
  title,
  rows,
  money,
  onlySignups,
}: {
  title: string;
  rows: GroupLine[];
  money: (n: number | null) => string;
  onlySignups?: boolean;
}) {
  return (
    <section>
      <h2 className="font-semibold">{title}</h2>
      {rows.length ? (
        <table className="mt-2 w-full text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">Nome</th>
              <th className="py-1 text-right font-medium">Inscritos</th>
              {!onlySignups && (
                <>
                  <th className="py-1 text-right font-medium">Gasto</th>
                  <th className="py-1 text-right font-medium">Por inscrito</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((l) => (
              <tr key={l.name} className="border-t border-border">
                <td className="max-w-[18rem] truncate py-1.5" title={l.name}>{l.name}</td>
                <td className="py-1.5 text-right">{l.signups}</td>
                {!onlySignups && (
                  <>
                    <td className="py-1.5 text-right">{l.spend ? money(l.spend) : "—"}</td>
                    <td className="py-1.5 text-right">{money(l.cost)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-2 text-muted-foreground">Nada ainda.</p>
      )}
    </section>
  );
}
