/**
 * The comment-to-DM flow the Central TB prepares for one keyword.
 *
 * Same shape the builder produces when Rafa draws one by hand: a `trigger`
 * node of type `comment_keyword` wired to a `sendMessage` node. The engine
 * has no DM conversation yet when a comment arrives, so it delivers the
 * first bubble of that node as Instagram's private reply to the comment
 * (`sendFirstMessageAsPrivateReply` in lib/flow-engine/engine.ts). One
 * bubble, then. Since 08/11/2026 that private reply carries the node's
 * buttons, so the link goes on a button when the routine names one (`botao`,
 * Rafa, 24/11/2026: a link pasted in the text "não fica inteligente"). Without
 * `botao`, the link goes inside the text, as before.
 *
 * With `convite` (Rafa, 20/12/2026, lead magnets during a launch's sign-up
 * window) the graph is longer: ask, deliver on the tap, wait, invite to the
 * event, go to the event's flow. The person has to tap first: until they do,
 * Instagram allows nothing after the private reply, so an invitation sent
 * after a first message that already carried the link would never arrive.
 */

export const CENTRAL_CREATED_VIA = "central_agent";

/** What Rafa sees under the flow's name in the builder. */
export const CENTRAL_DESCRIPTION =
  "Criado pela equipe da Central TB, esperando a Rafa";

export type MatchType = "exact" | "contains" | "startsWith";

export interface CommentToDmInput {
  keyword: string;
  /** The DM text. `{{link}}` marks where the PDF link goes; otherwise it is appended. */
  message: string;
  pdfUrl: string;
  name?: string;
  /** Public replies under the comment, one picked at random per comment. */
  commentReplies?: string[];
  /**
   * The DM keyword of a live flow this one invites the person on to (e.g. "FA").
   * Checked, never wired: the message must invite them to send it.
   */
  levaPara?: string;
  /**
   * The button that carries the link, up to 20 characters ("Quero o guia").
   * With it, the message must not place or paste the link: the button does.
   */
  botao?: string;
  /** After the material, invite the person to an event and take them to its flow. */
  convite?: ConviteInput;
}

export interface ConviteInput {
  /** DM keyword of the event's flow, which must be on the air (e.g. "IMERSAO"). */
  palavra: string;
  /** First message, the one that answers the comment: offers the material, no link. */
  abertura: string;
  /** Its button. The tap is what lets the next messages arrive. */
  botaoAbertura: string;
  /** The invitation, sent a little after the material. */
  message: string;
  /** Its button, which goes to the event's flow. */
  botao: string;
  /** Sent in place of the invitation to whoever is already signed up to this event. */
  jaInscrito: string;
  /**
   * Ignored: the button on `jaInscrito` opens the VIP group found in the
   * event's own flow (`grupoDoFlow`). It replaced a calendar link (Rafa,
   * 21/12/2026): Instagram's browser on the iPhone opens neither the Google
   * login nor the phone's own calendar.
   */
  grupoUrl?: string;
}

const BOTAO_GRUPO = "Entrar no grupo VIP";
/**
 * The VIP group of an event's flow: the WhatsApp group its buttons open. The
 * lead magnets of a launch take it from there (Rafa, 21/12/2026), so a new
 * launch only needs its own event flow and nobody has to remember a link.
 * An error when the flow has none, or more than one, to choose from.
 */
export function grupoDoFlow(nodes: unknown): { grupo: string } | { erro: "nenhum" | "varios" } {
  const grupos = new Set<string>();
  for (const node of Array.isArray(nodes) ? nodes : []) {
    for (const m of Array.isArray(node?.data?.messages) ? node.data.messages : []) {
      for (const b of Array.isArray(m?.buttons) ? m.buttons : []) {
        const url = typeof b?.url === "string" ? b.url.trim() : "";
        if (b?.type === "url" && /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+\/?$/.test(url)) grupos.add(url.replace(/\/$/, ""));
      }
    }
  }
  if (grupos.size === 0) return { erro: "nenhum" };
  if (grupos.size > 1) return { erro: "varios" };
  return { grupo: [...grupos][0] };
}

const FRASE_GRUPO = "Se ainda não entrou no grupo VIP, entra pelo botão abaixo.";

/** The reminder points to the group, never to a calendar that does not open. */
export function semAgenda(texto: string): string {
  return texto.replace(/[^.!?\n]*\bagenda\b[^.!?\n]*[.!?]?/gi, (frase) => (frase.startsWith(" ") ? " " : "") + FRASE_GRUPO);
}

/** Time to open the material before the invitation lands on top of it. */
export const ESPERA_CONVITE_MINUTOS = 2;

export interface CommentToDmFlow {
  name: string;
  keyword: string;
  /** The two ways a comment can ask for it; see `keywordMatches`. */
  keywords: Array<{ value: string; matchType: MatchType }>;
  dmText: string;
  /** The button carrying the link, when there is one. */
  botao?: string;
  convite?: ConviteInput;
  nodes: Array<Record<string, unknown>>;
  edges: Array<Record<string, unknown>>;
  triggerConfig: {
    keywords: Array<{ value: string; matchType: MatchType }>;
    replyTexts?: string[];
  };
}

/** Instagram cuts a DM at 1000 characters. */
const MAX_DM_LENGTH = 1000;
const MAX_KEYWORD_LENGTH = 40;
/** Instagram cuts a button title at 20 characters. */
export const MAX_BUTTON_TITLE = 20;

/**
 * The keyword as typed, without a leading `#`, for storing and showing.
 * Comparison goes through `keywordKey`.
 */
export function cleanKeyword(raw: string): string {
  return raw.trim().replace(/^#+/, "").trim();
}

/** Case-insensitive, `#`-insensitive identity of a keyword. */
export function keywordKey(raw: string): string {
  return cleanKeyword(raw).toLowerCase();
}

export class InputError extends Error {}

/**
 * How a comment asks for the lead magnet, as Rafa set it.
 *
 * - The word alone, `SS` (any case): the whole comment must be just that.
 *   The matcher lowercases the comment and tests the keyword against it, so
 *   `contains` on a bare two-letter word would fire on "assim", "isso" and
 *   half of every comment section, sending the PDF to people who never
 *   asked for it. "quero SS" does not fire either: a bare word inside a
 *   sentence is too often just a word.
 * - With the hashtag, `#SS`: anywhere in the comment ("quero o #SS!"). The
 *   `#` is deliberate, nobody types it by accident, so a sentence is fine.
 *
 * Fixed rather than chosen by the routine: this is a decision about who
 * gets messaged, and it is Rafa's.
 */
export function keywordMatches(keyword: string): Array<{ value: string; matchType: MatchType }> {
  return [
    { value: keyword, matchType: "exact" },
    { value: `#${keyword}`, matchType: "contains" },
  ];
}

/** One text of the invitation: present, short enough, and with no link in it. */
function textoDoConvite(value: unknown, campo: string, max: number): string {
  if (typeof value !== "string" || !value.trim()) throw new InputError(`convite.${campo} é obrigatório.`);
  const text = value.trim();
  if (text.length > max) {
    throw new InputError(`convite.${campo} tem ${text.length} caracteres; o Instagram aceita ${max}.`);
  }
  if (text.includes("{{link}}") || /https?:\/\//i.test(text)) {
    throw new InputError(`convite.${campo} não leva link: o material vai no botao e o convite leva ao flow do evento.`);
  }
  return text;
}

/**
 * Builds the graph, or throws InputError with a reason the routine can act on.
 * `destinoId` is the flow `convite.palavra` answers on, looked up by the store.
 */
export function buildCommentToDmFlow(
  input: CommentToDmInput,
  destinoId?: string,
  /** The event's ActiveCampaign list, when its signups are known here. */
  listaDoEvento?: string,
  /** The VIP group the event's flow sends people to (`grupoDoFlow`). */
  grupoDoEvento?: string
): CommentToDmFlow {
  if (typeof input.keyword !== "string" || !cleanKeyword(input.keyword)) {
    throw new InputError("keyword é obrigatório.");
  }
  const keyword = cleanKeyword(input.keyword);
  if (keyword.length > MAX_KEYWORD_LENGTH) {
    throw new InputError(`keyword passa de ${MAX_KEYWORD_LENGTH} caracteres.`);
  }

  if (typeof input.message !== "string" || !input.message.trim()) {
    throw new InputError("message é obrigatório.");
  }
  if (typeof input.pdfUrl !== "string" || !isHttpsUrl(input.pdfUrl)) {
    throw new InputError("pdfUrl precisa ser um link https.");
  }

  // A sign-up page needs the person's code, and the code is filled in only on buttons.
  if (/^https:\/\/materiais\.thiagoborrelli\.com\/(?!material\/)/i.test(input.pdfUrl)) {
    if (!input.pdfUrl.endsWith("?c={{codigo_lead}}")) {
      throw new InputError("O link da página precisa terminar em ?c={{codigo_lead}}: use o linkDoBotao que a porta devolveu.");
    }
    if (!input.botao) throw new InputError("Com o link da página, mande também o botao: o código da pessoa só entra no botão.");
  }

  const keywords = keywordMatches(keyword);

  const message = input.message.trim();
  let botao: string | undefined;
  if (input.botao !== undefined && input.botao !== null) {
    if (typeof input.botao !== "string" || !input.botao.trim()) {
      throw new InputError("botao precisa ser o texto do botão.");
    }
    botao = input.botao.trim();
    if (botao.length > MAX_BUTTON_TITLE) {
      throw new InputError(
        `O texto do botão tem ${botao.length} caracteres; o Instagram aceita ${MAX_BUTTON_TITLE}.`
      );
    }
    if (message.includes("{{link}}") || /https?:\/\//i.test(message)) {
      throw new InputError("Com botao, o link vai só no botão: tire o {{link}} e qualquer link do texto.");
    }
  }
  const dmText = botao
    ? message
    : message.includes("{{link}}")
      ? message.split("{{link}}").join(input.pdfUrl)
      : `${message}\n\n${input.pdfUrl}`;
  if (dmText.length > MAX_DM_LENGTH) {
    throw new InputError(
      `A mensagem com o link tem ${dmText.length} caracteres; o Instagram aceita ${MAX_DM_LENGTH}.`
    );
  }

  let convite: ConviteInput | undefined;
  if (input.convite !== undefined && input.convite !== null) {
    if (typeof input.convite !== "object") throw new InputError("convite precisa ser um objeto.");
    if (!botao) throw new InputError("Com convite, mande também o botao: o link do material vai nele.");
    if (input.levaPara) throw new InputError("Use convite ou levaPara, não os dois.");
    convite = {
      palavra: textoDoConvite(input.convite.palavra, "palavra", MAX_KEYWORD_LENGTH),
      abertura: textoDoConvite(input.convite.abertura, "abertura", MAX_DM_LENGTH),
      botaoAbertura: textoDoConvite(input.convite.botaoAbertura, "botaoAbertura", MAX_BUTTON_TITLE),
      message: textoDoConvite(input.convite.message, "message", MAX_DM_LENGTH),
      botao: textoDoConvite(input.convite.botao, "botao", MAX_BUTTON_TITLE),
      // An old routine may still send the calendar sentence and `agendaUrl`:
      // the sentence becomes the group's, the link is never used.
      jaInscrito: semAgenda(textoDoConvite(input.convite.jaInscrito, "jaInscrito", MAX_DM_LENGTH)),
      ...(grupoDoEvento ? { grupoUrl: grupoDoEvento } : {}),
    };
    if (!destinoId) throw new InputError("O convite precisa do flow do evento no ar.");
  }

  const commentReplies = Array.isArray(input.commentReplies)
    ? input.commentReplies
        .map((r) => (typeof r === "string" ? r.trim() : ""))
        .filter((r) => r.length > 0)
    : [];

  const name =
    typeof input.name === "string" && input.name.trim()
      ? input.name.trim()
      : `Central TB · ${keyword}`;

  const stamp = Date.now();
  const triggerId = `node_${stamp}_central_trigger`;
  const messageId = `node_${stamp}_central_dm`;

  const nodes: Array<Record<string, unknown>> = [
    {
      id: triggerId,
      type: "trigger",
      position: { x: 0, y: 0 },
      data: {
        triggerType: "comment_keyword",
        keywords,
        ...(commentReplies.length ? { commentReplies } : {}),
      },
    },
    {
      id: messageId,
      type: "sendMessage",
      position: { x: 320, y: 0 },
      data: {
        messages: [
          botao
            ? { text: dmText, buttons: [{ type: "url", title: botao, url: input.pdfUrl }] }
            : { text: dmText },
        ],
      },
    },
  ];

  const edge = (source: string, target: string, sourceHandle?: string) => ({
    id: `edge_${source}_${sourceHandle ? `${sourceHandle}_` : ""}${target}`,
    source,
    target,
    ...(sourceHandle ? { sourceHandle } : {}),
    animated: true,
    style: { stroke: "var(--border)", strokeWidth: 2 },
  });
  const edges: Array<Record<string, unknown>> = [];

  if (convite) {
    const id = (nome: string) => `node_${stamp}_central_${nome}`;
    // Named after the word: a tap on an old message is matched by payload, and
    // two materials must never answer to the same one.
    const chave = keyword.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toUpperCase() || String(stamp);
    const querMaterial = `ISCA_${chave}_MATERIAL`;
    const querEvento = `ISCA_${chave}_EVENTO`;
    // 20 hours stays inside Instagram's 24-hour window.
    const pergunta = (text: string, title: string, payload: string) => ({
      messages: [{ text, buttons: [{ type: "postback", title, payload }] }],
      waitForReply: true,
      timeout: 20,
      timeoutUnit: "hours",
    });
    nodes[1].position = { x: 680, y: 0 };
    nodes.push(
      {
        id: id("abertura"),
        type: "sendMessage",
        position: { x: 320, y: 0 },
        data: pergunta(convite.abertura, convite.botaoAbertura, querMaterial),
      },
      {
        id: id("espera"),
        type: "delay",
        position: { x: 1040, y: 0 },
        data: { duration: ESPERA_CONVITE_MINUTOS, unit: "minutes" },
      },
      {
        id: id("convite"),
        type: "sendMessage",
        position: { x: 1400, y: 0 },
        data: pergunta(convite.message, convite.botao, querEvento),
      },
      {
        id: id("evento"),
        type: "action",
        position: { x: 1760, y: 0 },
        data: { actionType: "goToFlow", flowId: destinoId },
      }
    );
    edges.push(
      edge(triggerId, id("abertura")),
      edge(id("abertura"), messageId, querMaterial),
      edge(messageId, id("espera")),
      edge(id("convite"), id("evento"), querEvento)
    );
    if (listaDoEvento) {
      nodes.push(
        {
          id: id("inscrito"),
          type: "condition",
          position: { x: 1220, y: 240 },
          data: {
            logic: "and",
            conditions: [{ field: `event_signup:${listaDoEvento}`, operator: "equals", value: "true" }],
          },
        },
        {
          id: id("lembrete"),
          type: "sendMessage",
          position: { x: 1580, y: 300 },
          data: {
            messages: [
              {
                text: convite.jaInscrito,
                ...(convite.grupoUrl
                  ? { buttons: [{ type: "url", title: BOTAO_GRUPO, url: convite.grupoUrl }] }
                  : {}),
              },
            ],
          },
        }
      );
      edges.push(
        edge(id("espera"), id("inscrito")),
        edge(id("inscrito"), id("lembrete"), "yes"),
        edge(id("inscrito"), id("convite"), "no")
      );
    } else {
      edges.push(edge(id("espera"), id("convite")));
    }
  } else {
    edges.push(edge(triggerId, messageId));
  }

  return {
    name,
    keyword,
    keywords,
    dmText,
    ...(botao ? { botao } : {}),
    ...(convite ? { convite } : {}),
    nodes,
    edges,
    triggerConfig: {
      keywords,
      ...(commentReplies.length ? { replyTexts: commentReplies } : {}),
    },
  };
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
