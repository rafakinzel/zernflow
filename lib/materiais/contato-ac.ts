import {
  findContactIdByEmail,
  getContactDetail,
  syncContact,
  type ActiveCampaignCredentials,
} from "@/lib/activecampaign";

/**
 * Saves a material sign-up in ActiveCampaign and returns the contact's id.
 *
 * Nobody confirms the e-mail they type, so a person who is already there keeps
 * their name, and their @ is filled in only when it is empty: typing somebody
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

  if (!fieldValues) return existente;
  const detalhe = await getContactDetail(credentials, existente);
  if (!detalhe || detalhe.fields[campoInstagram]) return existente;
  return syncContact(credentials, { email, fieldValues });
}
