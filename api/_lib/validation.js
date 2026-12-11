// Règles du formulaire, revérifiées côté serveur (le navigateur applique les mêmes)

export const LIMITS = { nameMin: 2, nameMax: 100, emailMax: 254, messageMin: 20, messageMax: 2000 };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Nettoie et vérifie les champs. Renvoie { values } ou { error }.
 * Le nom sert dans l'objet des e-mails : on retire les retours à la ligne.
 */
export function validateContact(data) {
  const name = String(data?.name ?? "").replace(/[\r\n\t]+/g, " ").trim();
  const email = String(data?.email ?? "").trim();
  const message = String(data?.message ?? "").replace(/\r\n?/g, "\n").trim();

  if (!name || !email || !message) return { error: "Tous les champs sont obligatoires." };
  if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax)
    return { error: `Le nom doit faire entre ${LIMITS.nameMin} et ${LIMITS.nameMax} caractères.` };
  if (email.length > LIMITS.emailMax || !EMAIL_PATTERN.test(email)) return { error: "Adresse e-mail invalide." };
  if (message.length < LIMITS.messageMin || message.length > LIMITS.messageMax)
    return { error: `Le message doit faire entre ${LIMITS.messageMin} et ${LIMITS.messageMax} caractères.` };

  return { values: { name, email, message } };
}
