/**
 * Checks a material sign-up before anything is saved.
 *
 * `campo_b7` is a field hidden from people: only a robot fills it, and its name
 * means nothing so that autofill leaves it alone. It is answered
 * as a success, so the robot learns nothing, and nothing is saved. Time on the
 * page is not a sign of a robot: autofill signs a person up in a second.
 */

export type Cadastro =
  | { ok: true; robo?: false; nome: string; email: string }
  | { ok: false; robo: true }
  | { ok: false; robo?: false; erro: string };

const EMAIL = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[a-z]{2,}$/i;

export function validarCadastro(body: Record<string, unknown>): Cadastro {
  if (typeof body.campo_b7 === "string" && body.campo_b7.trim() !== "") return { ok: false, robo: true };

  const nome = String(body.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 254);

  if (nome.length < 2) return { ok: false, erro: "Escreve o seu nome." };
  if (/https?:|www\.|\.[a-z]{2,}\/|[<>]/i.test(nome)) return { ok: false, erro: "Escreve só o seu nome." };
  if (!EMAIL.test(email)) return { ok: false, erro: "Confere o seu e-mail." };
  return { ok: true, nome, email };
}
