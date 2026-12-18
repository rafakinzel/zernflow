import {
  addContactToList,
  findContactIdByEmail,
  getContactDetail,
  syncContact,
  type ActiveCampaignCredentials,
} from "@/lib/activecampaign";

/**
 * Saves a material sign-up in ActiveCampaign and returns the contact's id.
 *
 * Nobody confirms the e-mail they type, so a person who is already there keeps
 * the name and @ they have, and only empty ones are filled in: typing somebody
 * else's e-mail must not rewrite that person's record.
 */
export async function salvarNoActiveCampaign(
  credentials: ActiveCampaignCredentials,
  cadastro: { nome: string; email: string; instagram: string | null; campoInstagram: string }
): Promise<string> {
  const { nome, email, instagram, campoInstagram } = cadastro;
  const fieldValues = instagram ? [{ field: campoInstagram, value: instagram }] : undefined;

  const existente = await findContactIdByEmail(credentials, email);
  if (!existente) return syncContact(credentials, { email, firstName: nome, fieldValues });

  const detalhe = await getContactDetail(credentials, existente);
  if (!detalhe) return existente;
  const falta = {
    ...(detalhe.firstName ? {} : { firstName: nome }),
    ...(fieldValues && !detalhe.fields[campoInstagram] ? { fieldValues } : {}),
  };
  if (Object.keys(falta).length === 0) return existente;
  return syncContact(credentials, { email, ...falta });
}

/**
 * Puts the contact on a list, unless they have ever been on it or have left
 * any other: the weekly letter goes to many lists, and somebody who
 * unsubscribed must not be brought back by an e-mail nobody confirmed.
 * Returns whether the contact was added now.
 */
export async function inscreverNaLista(
  credentials: ActiveCampaignCredentials,
  contactId: string,
  listId: string
): Promise<boolean> {
  const detalhe = await getContactDetail(credentials, contactId);
  if (!detalhe || detalhe.lists.some((l) => l.list === listId || l.status === "2")) return false;
  await addContactToList(credentials, { contactId, listId });
  return true;
}
