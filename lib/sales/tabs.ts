/**
 * The tabs of the sales area, in the order Rafa approved (07/12/2026,
 * `Central de Vendas/desenho-pagina-vendas.md`). `step` is the build step
 * that fills the tab; until then the tab shows what it will hold and where
 * its data will come from.
 */
export interface SalesTab {
  /** URL segment under /dashboard/vendas; empty for the first tab. */
  slug: string;
  name: string;
  step: number;
  shows: string;
  source: string;
}

export const SALES_TABS: readonly SalesTab[] = [
  {
    slug: "",
    name: "Resumo",
    step: 1,
    shows:
      "A semana numa tela só: quanto foi gasto em anúncio, quantas vendas, quanto entrou e de onde as vendas vieram, comparado com a semana anterior.",
    source: "Junta o que as outras abas guardam.",
  },
  {
    slug: "captacao",
    name: "Captação L24",
    step: 1,
    shows:
      "Inscritos da lista 26 em tempo real por campanha, conjunto e anúncio, gasto do Meta, custo por inscrito, somas por ângulo, foto, legenda, formato, posicionamento e aparelho, e a foto diária do Clarity.",
    source:
      "Aviso do ActiveCampaign conferido na API dele, gasto do Meta de hora em hora (só leitura) e exportação diária do Clarity.",
  },
  {
    slug: "links",
    name: "Links com etiquetas",
    step: 1,
    shows: "Monta e copia links com etiquetas UTM para bio, stories, posts, direct, e-mail, WhatsApp e YouTube.",
    source: "O padrão de `links-com-etiquetas.md` (Rafa, 16/12/2026). Não guarda nada.",
  },
  {
    slug: "vendas",
    name: "Vendas",
    step: 1,
    shows:
      "Cada venda, reembolso e cancelamento do Stripe e da Hotmart numa lista só, com produto, valor, data e origem. Assinaturas ativas e canceladas.",
    source:
      "Aviso automático do Stripe a cada venda (todas as vendas atuais), com uma chave só de leitura para o histórico. A Hotmart entra só para as renovações das assinaturas antigas.",
  },
  {
    slug: "clientes",
    name: "Clientes",
    step: 3,
    shows:
      "A lista única: cada pessoa com status (aluno ativo, cancelou, reembolsou, só lead), o que comprou e o caminho até a compra.",
    source:
      "Os contatos do BorrelliChat ligados às compras pelo e-mail ou telefone. Na dúvida, a ligação espera alguém confirmar.",
  },
  {
    slug: "anuncios",
    name: "Anúncios",
    step: 4,
    shows:
      "Por campanha e anúncio: gasto, vendas que o Meta diz e vendas de verdade, custo por venda real e quanto voltou por dólar gasto.",
    source:
      "Gasto pela API do Meta, com uma chave só de leitura. Vendas da aba Vendas, ligadas pela UTM do link do anúncio.",
  },
  {
    slug: "site",
    name: "Site",
    step: 5,
    shows:
      "Para cada página de venda: visitas, rolagem, cliques, cliques de irritação e saídas rápidas, com sugestões de melhoria.",
    source:
      "Microsoft Clarity no site do Thiago, com uma foto diária guardada aqui. Sugestões do agente Analista, uma vez por semana.",
  },
  {
    slug: "email",
    name: "E-mail",
    step: 6,
    shows:
      "Campanhas e automações: quantos receberam, abriram, clicaram e quantas vendas vieram de cada e-mail.",
    source: "A conexão com o ActiveCampaign que já existe, só para ler.",
  },
  {
    slug: "whatsapp",
    name: "WhatsApp",
    step: 7,
    shows:
      "Caixa de entrada do WhatsApp, quadro em colunas dos negócios e envios com modelos aprovados.",
    source:
      "API oficial do WhatsApp pelo Zernio. Número, quem responde e teto de gasto são decididos antes deste passo.",
  },
];

export const SALES_BASE_PATH = "/dashboard/vendas";

export function salesTabHref(tab: SalesTab): string {
  return tab.slug ? `${SALES_BASE_PATH}/${tab.slug}` : SALES_BASE_PATH;
}

/** The tab a URL segment names, or null for anything not on the list. */
export function findSalesTab(slug: string | undefined): SalesTab | null {
  const wanted = slug ?? "";
  return SALES_TABS.find((t) => t.slug === wanted) ?? null;
}
