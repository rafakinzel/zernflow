# Porta da Central TB

Rotas só para as rotinas do Claude na nuvem que operam a Central de conteúdo
do Instagram do Thiago. Elas preparam o flow de comentário→direct de cada post
com palavra-chave. **Nada que passa por aqui fica ativo**: o flow nasce como
rascunho, com o gatilho desligado, e só entra no ar quando a Rafa publica no
construtor.

O que a porta não faz, e não tem como fazer: ativar gatilho, publicar, editar
ou apagar flow existente, mexer em contatos. Isso está travado no código (não
existe rota nem parâmetro para isso) e num teste que lê o próprio código:
`lib/central-agent/central-agent.test.ts`.

A única exceção é o direct (rotas 5 e 6, para a Marina): ler as conversas
recentes do Instagram e mandar uma resposta que a Rafa ou o Thiago aprovaram.
Essas rotas têm regras próprias, também travadas num teste que lê o código
(`lib/central-agent/dm.test.ts`): só gravam o registro do envio da Central e,
como o inbox faz, a hora e a prévia da última mensagem da conversa. Nunca
mexem em flow, gatilho, contato, tag ou na pausa da automação.

Código: `app/api/v1/central/*` e `lib/central-agent/*`.

## Autenticação

Toda chamada precisa chegar com o cabeçalho
`Authorization: Bearer <chave>`. Sem a chave, com a chave errada, ou se
`CENTRAL_AGENT_KEY` não estiver configurada no servidor: `401`. A comparação
é em tempo constante e a chave nunca vai para o log.

**Nas rotinas da Central, a rotina não manda a chave.** Ela está guardada
como *Network secret* do ambiente na nuvem, para o site
`bot.thiagoborrelli.com`, e o proxy da Anthropic põe o cabeçalho em cada
chamada para esse site, fora da máquina da rotina. A chave não existe como
variável, nem em arquivo, e a rotina não tem como lê-la. Por isso os
exemplos abaixo não têm `-H "Authorization: …"`: não acrescente, um cabeçalho
mandado pela rotina (vazio, por exemplo) pode atrapalhar o que o proxy põe.

Fora desse ambiente (um teste no próprio computador, com a chave em mãos),
acrescente `-H "Authorization: Bearer $CENTRAL_AGENT_KEY"` em cada chamada.

Nos exemplos, `BASE` é a variável de ambiente `$BORRELLICHAT_URL`
(`https://bot.thiagoborrelli.com`).

## 0. O mapa (leia antes de tudo)

```bash
curl -s "$BASE/api/v1/central/mapa"
```

Só leitura. Todos os flows do workspace, os que estão no ar primeiro:

```json
{
  "geradoEm": "…",
  "flows": [
    {
      "id": "…", "nome": "Financial Advice", "status": "published", "noAr": true,
      "criadoPelaCentral": false,
      "gatilhos": [{ "tipo": "comment_keyword", "ativo": true, "palavras": [{ "value": "FA", "matchType": "contains" }] }],
      "passos": [
        { "tipo": "trigger", "resumo": "Começa com comentário: FA (contains)" },
        { "tipo": "sendMessage", "resumo": "Manda a mensagem: \"Oi! …\" botões: Agendar → https://…" },
        { "tipo": "addTag", "resumo": "Põe a tag \"lead-fa\"" }
      ],
      "levaPara": [], "convidaPara": [], "links": ["https://…"]
    }
  ],
  "ligacoes": [{ "de": "…", "para": "…", "como": "vai_para_flow" }],
  "palavras": [ "…a mesma lista da rota 1…" ]
}
```

- `passos`: cada nó em português, na ordem em que a pessoa passa por eles.
- `levaPara`: flows para onde este leva com o passo "ir para outro flow".
- `convidaPara`: flows cuja palavra de direct a mensagem deste convida a mandar (`#FA` no texto).
- `ligacoes`: as duas coisas acima, como lista de arestas entre flows.

Como a ferramenta funciona e as regras de ouro: `docs/CENTRAL-COMO-FUNCIONA.md`.

## 0b. Checar uma palavra antes de criar

```bash
curl -s -X POST "$BASE/api/v1/central/flows/checar" \
  -H "Content-Type: application/json" \
  -d '{"keyword": "FAMILIA", "levaPara": "FA"}'
```

Não grava nada. Resposta:

```json
{
  "palavra": "FAMILIA",
  "podeCriar": false,
  "conflitos": [{ "palavra": "FA", "flowNome": "Financial Advice", "noAr": true,
                  "motivo": "o comentário \"familia\" também dispararia o flow \"Financial Advice\"", "exemplo": "familia" }],
  "avisos": [],
  "levaPara": { "palavra": "#FA", "flowId": "…", "flowNome": "FA no direct" }
}
```

O teste usa a regra de comparação do próprio motor, nos dois sentidos: a
palavra nova não pode ser pega por uma existente e não pode pegar comentários
de uma existente. Palavra igual a uma de direct vira só `aviso`.
`levaPara` com `erro` quando a palavra não é de direct ou o flow não está no ar.

## 1. Quais palavras-chave já existem

```bash
curl -s "$BASE/api/v1/central/keywords"

# só uma palavra (ignora maiúscula e #)
curl -s "$BASE/api/v1/central/keywords?keyword=SS"
```

Resposta:

```json
{
  "keywords": [
    {
      "keyword": "FA",
      "type": "comment_keyword",
      "flowId": "…",
      "flowName": "Funil FA",
      "flowStatus": "published",
      "triggerActive": true,
      "live": true,
      "createdByCentral": false,
      "source": "trigger",
      "matches": [{ "value": "FA", "matchType": "contains" }],
      "warning": "\"FA\" com contains dispara em qualquer comentário que tenha essas letras dentro de outra palavra."
    }
  ]
}
```

- `type`: `comment_keyword` (comentário) ou `keyword` (DM).
- `live`: responde hoje (gatilho ativo **e** flow publicado).
- `source: "flow_node"`: a palavra está só no nó de um rascunho que nunca foi
  publicado (ainda sem linha em `triggers`). Conta como existente.
- `matches`: cada forma de comentário que dispara, como está gravada.
  `exact` = o comentário inteiro é só isso; `contains` = em qualquer lugar.
  "SS" e "#SS" do mesmo flow aparecem juntos aqui, numa entrada só.
- `warning`: aparece quando uma palavra curta, sem `#`, está como `contains`
  ou `startsWith`. Isso dispara em comentários que só têm as letras dentro de
  outra palavra ("ss" em "assim"). Vale avisar a Rafa; a porta não corrige
  flow existente.

Lista vazia para uma palavra = pode criar.

## 2. Criar o flow de comentário→direct (desligado)

```bash
curl -s -X POST "$BASE/api/v1/central/flows" \
  -H "Content-Type: application/json" \
  -d '{
    "keyword": "SS",
    "message": "Oi! Separei o guia que você pediu, é só tocar aqui embaixo.",
    "botao": "Quero o guia",
    "pdfUrl": "https://thiagoborrelli.com/material/2026-11/1730000000000-guia-ss.pdf",
    "commentReplies": ["Te mandei no direct!", "Corre no direct que chegou lá"]
  }'
```

Campos:

| campo | obrigatório | o que é |
|---|---|---|
| `keyword` | sim | a palavra do comentário, com ou sem `#` |
| `message` | sim | texto do direct; `{{link}}` marca onde entra o link do PDF (sem isso, o link vai no fim) |
| `pdfUrl` | sim | link `https` do botão: na isca, o `linkDoBotao` da rota 3a, inteiro; na palavra de oferta, a página do produto |
| `name` | não | nome do flow; padrão `Central TB · <palavra>` |
| `commentReplies` | não | respostas públicas embaixo do comentário, uma sorteada por vez |
| `botao` | não, mas use sempre | texto do botão que leva ao link, até 20 caracteres ("Quero o guia"). Com ele, a mensagem não leva `{{link}}` nem link nenhum: o link vai só no botão (Rafa, 24/11/2026) |
| `levaPara` | não | palavra de direct de um flow no ar para onde a mensagem convida a pessoa (ex.: `FA`); a mensagem precisa conter `#FA` |
| `convite` | não | depois do material, convida para um evento e leva ao flow dele (abaixo). Não vai junto com `levaPara` |

Qualquer outro campo é ignorado (mandar `status`, `is_active` ou `matchType`
não muda nada).

**Isca com convite para o evento (`convite`; Rafa, 20/12/2026).** Para a isca
que sai na captação de um lançamento. O flow fica assim: comentou → `abertura`
com botão → no toque, `message` com o botão do PDF → 2 minutos → `convite.message`
com botão → no toque, o flow do evento começa. O primeiro toque é obrigatório:
sem ele, o Instagram não entrega nada depois da resposta ao comentário.

```json
"convite": {
  "palavra": "IMERSAO",
  "abertura": "Posso te mandar o material por aqui?",
  "botaoAbertura": "Quero o material",
  "message": "Quero te fazer um convite…",
  "botao": "Quero participar",
  "jaInscrito": "E a gente se vê na imersão, hein?…"
}
```

**Quem já está inscrito neste evento** recebe `jaInscrito` no lugar do convite,
sempre com o botão "Entrar no grupo VIP", que abre o grupo do WhatsApp do próprio flow do evento. Se o flow do evento não tem o botão do grupo, ou tem grupos diferentes, a porta responde `400` e não cria nada: avise a Rafa. Não há botão de agenda: no iPhone, o navegador do Instagram não abre a agenda (Rafa, 21/12/2026). `grupoUrl` e `agendaUrl` são ignorados, e uma frase de `jaInscrito` que fale em agenda vira a do grupo VIP, para que uma rotina com instruções antigas não quebre o flow. O flow procura o
e-mail que a pessoa deixou no direct na lista em que o flow do evento
cadastra, então inscrição em outro lançamento não conta. Sem e-mail guardado,
ela recebe o convite. Se o flow do evento
não cadastra na lista do lançamento atual, a porta responde `400` e não cria
nada: avise a Rafa. A resposta traz `reconheceInscritos: true`.

Os campos são obrigatórios; os botões têm até 20 caracteres e nenhum
texto leva link (o do PDF vai no `botao` de fora, que também passa a ser
obrigatório). `palavra` precisa ser palavra de direct de um flow no ar; com ele
desligado, a porta responde `400` e não cria nada. Para conferir antes:
`POST /flows/checar` com `levaPara: "IMERSAO"`, que também devolve
`aceitaConvite: true`, `aceitaJaInscrito: true` e `aceitaGrupo: true`; sem esse campo, a porta no ar ainda não conhece o
convite e criaria o flow sem ele. A resposta de `POST /flows` traz `convite` com
`flowId` e `flowNome` do evento. Se o flow do evento sair do ar depois, quem
tocar em "Quero participar" fica sem resposta: pause também os flows das iscas
que levam a ele.

Quando o comentário dispara, sempre do mesmo jeito (regra da Rafa):

| comentário | dispara? | por quê |
|---|---|---|
| `SS`, `ss`, ` Ss ` | sim | a palavra sozinha (`exact`) |
| `#SS`, `quero o #SS!` | sim | com `#`, em qualquer lugar (`contains`) |
| `quero SS`, `SS por favor` | não | palavra sem `#` no meio de uma frase |
| `assim`, `isso`, `passei` | não | só têm as letras dentro de outra palavra |

Resposta `201`:

```json
{
  "flowId": "…",
  "triggerId": "…",
  "name": "Central TB · SS",
  "keyword": "SS",
  "keywords": [
    { "value": "SS", "matchType": "exact" },
    { "value": "#SS", "matchType": "contains" }
  ],
  "dmText": "Oi! Separei o guia que você pediu, é só tocar aqui embaixo.",
  "botao": "Quero o guia",
  "status": "draft",
  "triggerActive": false
}
```

Erros: `400` (campo faltando, link não https, `botao` com mais de 20 caracteres ou com link também no texto, mensagem acima de 1000
caracteres com o link, `levaPara` inválido ou mensagem sem o convite), `409`
se a palavra já tem gatilho ou conflita com uma existente (`conflitos` diz
qual flow e um exemplo de comentário).

O que é criado: um flow `draft` com a descrição "Criado pela equipe da Central
TB, esperando a Rafa", e (sem `convite`) o mesmo desenho que o construtor faz à mão — um nó
gatilho `comment_keyword` ligado a um nó Send Message com uma bolha só. No
comentário, o motor manda essa bolha como resposta privada do Instagram, com
os botões dela (desde 08/11/2026). Com `botao`, o link vai num botão de link;
se o Instagram recusar a versão com botão, o motor manda o texto de novo com o
link no fim, para a pessoa não ficar sem ele. Sem `botao`, o link vai dentro do
texto, como antes.

O comentário é comparado em minúsculas, e `contains` numa palavra curta sem
`#` dispararia em "assim" ou "isso", mandando o PDF para quem não pediu. Por
isso a palavra sozinha é `exact` e só a forma com `#` é `contains`. Com
`exact`, "SS 🙏" não dispara; a Rafa ajusta no construtor se quiser.

## 3. Subir o PDF

PDF até ~4 MB, direto:

```bash
curl -s -X POST "$BASE/api/v1/central/iscas" \
  -F "file=@guia-ss.pdf;type=application/pdf"
```

PDF maior (a Vercel não deixa passar corpo acima de ~4,5 MB): peça um endereço
de envio e mande o arquivo direto para o Storage.

```bash
curl -s -X POST "$BASE/api/v1/central/iscas" \
  -H "Content-Type: application/json" \
  -d '{"fileName": "guia-ss.pdf"}'
# → { "path": "...", "uploadUrl": "https://…", "publicUrl": "https://…" }

curl -s -X PUT "<uploadUrl>" \
  -H "Content-Type: application/pdf" \
  --data-binary @guia-ss.pdf
```

Resposta `201` nos dois casos: `{ "path", "publicUrl", "storageUrl" }` (mais
`uploadUrl` no segundo). O `path` vai em `pdfPath` na rota 3a, que cria a
página da isca. O `publicUrl` é `https://thiagoborrelli.com/material/<path>`,
o domínio do Thiago (Rafa, 07/12/2026). Uma regra de redirecionamento na Cloudflare
("Materiais gratuitos") leva esse endereço ao arquivo no bucket. O
`storageUrl` é o endereço direto no Supabase, só para conferência: nunca vai
para o botão. Bucket `iscas`,
público, PDF por esta rota (as imagens da página entram pela 3a), até 50 MB. Cada envio ganha nome próprio; nada é
sobrescrito.

## 3a. Página com cadastro do material (Rafa, 19/12/2026)

Toda isca nova sai em uma página que pede nome e e-mail. O PDF sobe antes
(rota 3). As imagens são as mesmas do card de Aprovações, em JPEG, na ordem do
PDF, até ~4 MB no total.

```bash
curl -s -X POST "$BASE/api/v1/central/materiais" \
  --form-string 'slug=organizar' \
  --form-string 'titulo=4 coisas para organizar o seu dinheiro antes de janeiro' \
  --form-string 'subtitulo=Um checklist com espaço pra você colocar as suas contas.' \
  --form-string 'item=Quanto custa o seu mês' --form-string 'item=...' --form-string 'item=...' \
  --form-string 'pdfPath=<path da rota 3>' \
  -F "pagina=@pag-1.jpg;type=image/jpeg" -F "pagina=@pag-2.jpg;type=image/jpeg"
# → { "slug", "estado": "previa", "previa": "https://materiais…/organizar?previa=…", "linkDoBotao": "https://materiais…/organizar?c={{codigo_lead}}" }
```

- Texto sempre com `--form-string` e aspas simples: com `-F`, o curl corta o
  texto num `;`, e com aspas duplas o shell engole `$2,600`.
- `slug`: o endereço que a pessoa lê, minúsculo, sem acento e sem "isca".
  `titulo` até 90 caracteres, `subtitulo` até 260, de 3 a 5 `item` de até 140.
- A prévia só abre com o link `previa`; não conta visita nem salva cadastro.
  Ajuste: repita a chamada com o mesmo `slug`; o link da prévia não muda.
- **Pôr no ar, só depois de a Rafa e o Thiago aprovarem o post:**
  `POST /api/v1/central/materiais/<slug>`, sem corpo. Cria a etiqueta
  `isca-<slug>` no ActiveCampaign e responde `estado: "no_ar"`. Se falhar, a
  página continua em prévia.
- O flow (rota 2) leva o `linkDoBotao` em `pdfUrl`, inteiro, com `botao`
  obrigatório. A Rafa não consegue publicar o flow enquanto a página está em
  prévia.
- Estado e números: `GET /api/v1/central/materiais/<slug>` (`estado`,
  `visitas`, `cadastros`).
- Página no ar recusa mudança (`409`). Correção que a Rafa pediu: a mesma
  chamada com `--form-string 'corrigirNoAr=true'`.

## 3b. Subir o Reels pronto (para a Metricool agendar)

A Metricool só agenda Reels com o vídeo num link público. Depois que a Rafa e
o Thiago aprovam, a rotina sobe o MP4 aqui e passa o `publicUrl` à Metricool.
Vídeo sempre passa de ~4,5 MB, então é sempre pelo endereço de envio:

```bash
curl -s -X POST "$BASE/api/v1/central/reels" \
  -H "Content-Type: application/json" \
  -d '{"fileName": "casas-e-juros.mp4"}'
# → { "path": "2026-11/1731000000000-casas-e-juros.mp4", "uploadUrl": "https://…", "publicUrl": "https://…" }

curl -s -X PUT "<uploadUrl>" \
  -H "Content-Type: video/mp4" \
  --data-binary @casas-e-juros.mp4
```

Resposta `201`: `{ "path", "uploadUrl", "publicUrl" }`. Bucket `reels`,
público, só MP4, até 50 MB. Cada envio ganha nome próprio; nada é sobrescrito.

Depois que o Reels sai no Instagram, apague o arquivo:

```bash
curl -s -X DELETE "$BASE/api/v1/central/reels?path=<path>"
# → { "path": "…", "apagado": true }
```

Só aceita um `path` que a própria rota entregou (`AAAA-MM/<número>-<nome>.mp4`).
Precisa da migração `supabase/migrations/00028_central_reels.sql`.

## 4. Estado de um flow criado pela porta

```bash
curl -s "$BASE/api/v1/central/flows/<flowId>"
```

```json
{
  "flowId": "…",
  "name": "Central TB · SS",
  "status": "draft",
  "state": "esperando_rafa",
  "live": false,
  "version": 1,
  "publishedAt": null,
  "updatedAt": "…",
  "keywords": [
    { "value": "SS", "matchType": "exact" },
    { "value": "#SS", "matchType": "contains" }
  ]
}
```

`state`:

- `esperando_rafa`: rascunho, ainda desligado.
- `ativo`: a Rafa publicou e o gatilho está ligado.
- `publicado_sem_gatilho_ativo`: publicado, mas o gatilho foi pausado.
- `arquivado`.

Só enxerga flows criados por esta porta (`flows.created_via =
'central_agent'`); qualquer outro id dá `404`.

## 4b. Trocar o link do PDF para o domínio do Thiago

```bash
curl -s -X POST "$BASE/api/v1/central/flows/<flowId>/link-material"
```

Sem corpo. Em um flow criado pela Central que **não está no ar**, troca todo
link do Supabase para o bucket `iscas` pelo mesmo arquivo em
`https://thiagoborrelli.com/material/<path>` (Rafa, 07/12/2026). Outros links
(página de produto, Instagram) ficam como estão.

Resposta `200`: `{ "flowId", "trocas": [{ "de", "para" }], "mudou" }`. Sem link
antigo, `mudou: false` e nada é gravado.

Antes de gravar, guarda uma cópia do flow em `zf_flow_backups`; se a cópia
falhar, nada muda. Recusa (`400`) flow no ar e flow com alguém no meio dele;
`409` quando a Rafa salvou o flow no mesmo instante (leia de novo e repita).
Flow no ar a Rafa troca no próprio Borrelli Chat.

## 5. Conversas do direct (só leitura)

```bash
curl -s "$BASE/api/v1/central/conversas?dias=2&limite=50"
```

- `dias`: conversas com mensagem nos últimos N dias. Padrão 2, máximo 60.
- `limite`: quantas conversas. Padrão 50, máximo 200. Acima do máximo vale o
  máximo; zero, negativo ou não número dá `400`.

Só Instagram, a conversa com mensagem mais recente primeiro. Resposta:

```json
{
  "geradoEm": "2026-11-06T12:00:00.000Z",
  "dias": 2,
  "limite": 50,
  "avisos": [],
  "conversas": [
    {
      "id": "3f0c…",
      "ultima_mensagem_em": "2026-11-06T11:00:00.000Z",
      "ultima_do_contato_em": "2026-11-06T11:00:00.000Z",
      "janela_aberta": true,
      "janela_fecha_em": "2026-11-07T11:00:00.000Z",
      "pausada": false,
      "aguardando_resposta": true,
      "tags": ["lead-ss"],
      "fonte": "zernio",
      "mensagens_omitidas": 0,
      "mensagens": [
        { "direcao": "contato", "texto": "SS", "em": "…" },
        { "direcao": "automacao", "texto": "Aqui está o guia: https://…", "em": "…" },
        { "direcao": "pessoa", "texto": "Oi! Sou eu, o Thiago", "em": "…" },
        { "direcao": "pessoa", "texto": "…", "em": "…", "central": true },
        { "direcao": "contato", "texto": null, "em": "…", "anexo": "image" }
      ]
    }
  ]
}
```

- `id`: o id da conversa no BorrelliChat. É o que vai em `conversa` na rota 6.
- `ultima_do_contato_em`: a última mensagem que a pessoa mandou.
- `janela_aberta`: dá para responder agora (janela de 24 horas do Instagram,
  ver `docs/CENTRAL-COMO-FUNCIONA.md`). `false` também nos últimos 10
  minutos da janela e quando não há registro de mensagem da pessoa.
  `janela_fecha_em`: quando fecha (ou fechou).
- `pausada`: alguém da equipe assumiu a conversa (atendimento humano) e a
  automação está parada. A Central não responde conversa pausada.
- `aguardando_resposta`: a última mensagem da conversa é da pessoa.
- `mensagens`: as 30 mais recentes, da mais antiga para a mais nova;
  `mensagens_omitidas` diz quantas mais antigas ficaram de fora. `texto` é
  `null` quando a pessoa só mandou foto, áudio etc.; `anexo` diz o tipo (o
  link do arquivo nunca vem).
- `direcao`:
  - `contato`: a pessoa escreveu.
  - `automacao`: mandado por um flow, uma sequência ou um nó de IA.
  - `pessoa`: mandado por alguém de verdade (Thiago ou Rafa, pelo inbox do
    BorrelliChat ou pelo app do Instagram). Com `central: true`, foi uma
    resposta da Central aprovada e mandada pela rota 6.
- `fonte`: `zernio` (a conversa inteira, lida no Zernio, como o inbox lê) ou
  `local` (o Zernio não respondeu ou limitou as chamadas, e a conversa veio
  do registro do BorrelliChat: as mensagens da pessoa e dos flows estão
  todas, mas uma resposta dada à mão pode faltar). Com `local`, `avisos`
  explica.

**Como `automacao` e `pessoa` são separados.** O Zernio não diz quem mandou
uma mensagem, só que saiu da conta. Todo envio automático (flow, sequência,
IA) grava no BorrelliChat uma linha na hora em que sai; o inbox e o app do
Instagram não gravam nada. Então: mensagem de saída que bate com um envio
automático gravado (pelo id da mensagem ou, sem id, pelo mesmo texto com até
10 minutos de diferença) é `automacao`; que bate com um envio da Central é
`pessoa` com `central: true`; qualquer outra mensagem de saída é `pessoa`.
É confiável para o que vem dos flows (eles sempre gravam). Os erros possíveis
vão para o lado seguro, fazendo a Central achar que alguém já respondeu: um
envio automático cuja gravação falhou e as mensagens de **transmissão**
(broadcast), que não são gravadas como mensagem, aparecem como `pessoa`.
Inbox e app do Instagram não se distinguem entre si: os dois são `pessoa`.

**Privacidade.** A resposta nunca traz @, nome, foto, telefone, e-mail, nem
id do Instagram, do Zernio ou do contato. O único id é o da conversa. O texto
das mensagens vem como a pessoa escreveu (pode ter o nome dela, se ela
escreveu).

Cada conversa é uma chamada ao Zernio, quatro de cada vez. Passando de 40
segundos, as que faltam vêm do registro local (`fonte: "local"`). Para ler
tudo do Zernio, peça menos conversas.

## 6. Responder no direct

```bash
curl -s -X POST "$BASE/api/v1/central/responder" \
  -H "Content-Type: application/json" \
  -d '{"conversa": "3f0c…", "texto": "Oi! Te explico sim…", "chave": "aprovacao-123"}'
```

| campo | obrigatório | o que é |
|---|---|---|
| `conversa` | sim | o `id` da rota 5 |
| `texto` | sim | a resposta aprovada, até 1000 caracteres (emoji conta 1) |
| `chave` | não, mas use | um id único do envio (o id da aprovação na Central, por exemplo). A mesma chave nas 24 horas seguintes é recusada, então repetir a chamada depois de um erro de rede não manda duas vezes |

Qualquer outro campo é ignorado. Manda pelo mesmo caminho do inbox
(o Zernio, na mesma conversa), como texto simples, sem a etiqueta de
"atendimento humano" (a Central só responde dentro das 24 horas, onde ela não
é necessária). Depois de mandar, faz o que o inbox faz: atualiza a hora e a
prévia da última mensagem da conversa. E grava o envio em
`central_dm_sends`, que é como a rota 5 reconhece o que a Central mandou.

Resposta `201`:

```json
{ "enviado": true, "conversa": "3f0c…", "envio": "9a1b…", "chave": "aprovacao-123", "em": "2026-11-06T12:00:03.000Z" }
```

Recusas (nada é mandado), sempre com `erro` em português e um `motivo` fixo:

| status | `motivo` | quando |
|---|---|---|
| 400 | `json_invalido`, `conversa_invalida`, `texto_vazio`, `texto_longo`, `chave_invalida` | pedido malformado |
| 400 | `nao_e_instagram` | a conversa não é do direct do Instagram |
| 404 | `conversa_nao_encontrada` | a conversa não existe neste workspace |
| 409 | `conversa_pausada` | alguém da equipe assumiu a conversa |
| 409 | `fora_da_janela` | passaram 24 horas da última mensagem da pessoa (ou faltam menos de 10 minutos), ou não há mensagem dela |
| 409 | `ja_respondida` | alguém já respondeu à mão depois da última mensagem da pessoa |
| 409 | `ja_respondida_pela_central` | a Central já respondeu depois da última mensagem da pessoa |
| 409 | `chave_repetida` | essa `chave` já foi usada nas últimas 24 horas |
| 409 | `sem_conversa_no_zernio`, `sem_chave_zernio` | a conversa não está ligada ao Zernio |
| 502 | `zernio_indisponivel` | não deu para ler a conversa no Zernio para conferir; tente de novo |
| 502 | `envio_falhou` | o Zernio recusou o envio; a mesma `chave` pode ser usada de novo |
| 503 | `migracao_pendente` | falta rodar a migração `00027_central_dm_sends.sql` |

Sem a chave de acesso: `401` com `{ "error": "Unauthorized" }`, como nas
outras rotas.

## 7. Fluxos que pararam para esperar uma pessoa (só leitura)

```bash
curl -s "$BASE/api/v1/central/fluxos-parados?dias=7"
```

Quando a pessoa digita algo que os botões não cobrem, o motor entende que é
uma pergunta para um humano: pausa a automação da conversa e encerra o fluxo
(`handOverToHuman` em `lib/flow-engine/engine.ts`). Ninguém era avisado, e
foi assim que uma lead que respondeu "Tá joia, pode perguntar!" ao primeiro
passo do #fa ficou sem resposta (07/11/2026). Esta rota lista essas paradas
para a Central avisar a Rafa.

- `dias`: paradas dos últimos N dias. Padrão 2, máximo 60.

Resposta:

```json
{
  "geradoEm": "2026-11-07T12:00:00.000Z",
  "dias": 7,
  "parados": [
    {
      "sessao": "…",
      "conversa": "0512…",
      "fluxo": { "id": "…", "nome": "Financial Adviser (#fa)" },
      "passo": { "id": "…", "mensagem": "Olá …! Vi que você quer saber mais…", "botoes": [{ "payload": "…", "titulo": "Claro, vamos lá 🔥" }] },
      "digitou": "Olá Thiago! Obrigada pelo retorno. Tá joia, pode perguntar!",
      "parou_em": "2026-11-07T10:02:37.000Z",
      "pausada": true,
      "alguem_respondeu": false,
      "retomado": false,
      "janela_aberta": true,
      "janela_fecha_em": "2026-11-08T10:02:36.694Z",
      "retomavel": true,
      "motivo_nao_retomavel": null
    }
  ]
}
```

- `retomavel: true` quer dizer que a pessoa ainda está esperando: a conversa
  continua pausada, ninguém respondeu à mão e a janela de 24 horas está
  aberta. Os outros casos vêm com `motivo_nao_retomavel`: `ja_retomado` (um
  fluxo novo já começou para ela), `alguem_respondeu`, `nao_esta_pausada`,
  `passo_sem_botao` ou `fora_da_janela`.
- `alguem_respondeu` olha o que o servidor registrou. Resposta digitada direto
  no app do Instagram só chega aqui pelo backfill, então confira também a rota
  5 (`direcao: "pessoa"` depois de `parou_em`).
- A porta **só lê**: ela não retoma o fluxo nem tira a pausa. Quem devolve a
  conversa ao robô é uma pessoa, no inbox, no botão "Bot paused · resume".
  Para uma dúvida de verdade, a Central prepara a resposta para a Rafa
  aprovar e mandar.

## 8. Leads do formulário do link na bio (só leitura)

`GET /api/v1/central/leads?dias=7&limite=200` (padrão 7 dias e 200 leads; máximo 1000 dias e 2000 leads). Para a Marina organizar os leads na Central (Rafa, 22/11/2026). Lê só a tabela `link_bio_leads` e não grava nada (travado em `lib/central-agent/leads.test.ts`).

Cada lead traz: `id` (nosso número), `criado_em`, `primeiro_nome`, `respostas` (momento, situacao, ajuda, patrimonio, renda_lar_semana, em português), `produto_recomendado`, `alternativas`, `aceita_contato`, `consentimento_em`, `consentimento_texto`, `origem` (utm), `faixa`, `motivos` e `antigo` (mais de 90 dias). Junto vêm `contagem` por faixa, `total` e `cortado` (bateu no limite: peça de novo com limite maior).

**Nunca sai:** sobrenome, e-mail, WhatsApp, navegador, página de origem e a pontuação crua. Os contatos ficam aqui até a etapa que fala com os leads ser construída e aprovada.

**Faixa (regra fixa, no código):** `quente` = aceitou contato e tem pelo menos um sinal (quer o Thiago olhando o caso, $50 mil ou mais guardados ou investidos, ou renda do lar de $2.000 ou mais por semana); `morno` = aceitou, sem sinal; `sem_contato` = não aceitou. Mudar a régua é uma mudança no código (`classificar`).

## Como o flow entra no ar

Só pela Rafa: ela abre o flow no construtor, revisa e clica em Publicar. O
Borrelli Chat recusa se o link do material não abre, e pede confirmação se
outro flow já entrega o mesmo material com palavras diferentes ou já está no
ar com a mesma palavra (18/12/2026). A
publicação reconstrói os gatilhos do flow a partir dos nós, já ativos, e muda
o status para `published`. O motor só dispara um comentário quando as duas
coisas valem (gatilho ativo e flow publicado, ver `lib/comment-processor.ts`),
então um rascunho com gatilho desligado está desligado duas vezes.

## Configuração no servidor

- `CENTRAL_AGENT_KEY` na Vercel: a chave (mínimo 32 caracteres; com menos,
  a porta recusa tudo). A mesma chave fica como Network secret no ambiente da
  rotina, para `bot.thiagoborrelli.com`, e `BORRELLICHAT_URL` como variável
  comum.
- `CENTRAL_REELS_MAC_KEY` na Vercel (opcional): uma segunda chave, guardada
  só no Mac da Rafa (`~/.borrellichat-reels-key`), para um Reels editado lá
  subir para o link público. Ela abre só a rota 3b (`reels`, POST e DELETE);
  todas as outras rotas a recusam (teste "the Mac's Reels key"). Mesmas
  regras da outra: mínimo 32 caracteres, e sem a variável ela não abre nada.
- `CENTRAL_AGENT_WORKSPACE_ID` (opcional): o workspace onde os flows são
  criados. Sem ele, usa o único workspace que existir; se houver mais de um,
  a porta recusa até a variável ser definida.
- Migração `supabase/migrations/00026_central_agent.sql`: coluna
  `flows.created_via` e bucket `iscas`.
- Migração `supabase/migrations/00027_central_dm_sends.sql`: tabela
  `central_dm_sends` (registro e trava contra envio repetido das respostas da
  Central). Sem ela, a rota 6 responde `503` e a rota 5 funciona, mas sem
  `central: true`.

Passo a passo para configurar: `docs/CENTRAL-PASSO-A-PASSO.md`.
