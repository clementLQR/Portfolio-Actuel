// Fonction serveur Vercel : soumission du formulaire de contact (étape 1 du double opt-in).
// Rien n'est envoyé à Clément ici : le visiteur reçoit un lien de confirmation, valable 24 h,
// qui contient le message dans un jeton signé (voir api/contact-confirm.js pour l'étape 2).
// Variables d'environnement : voir .env.example.
import { clientInfo, env, json, sender, siteUrl, tokenSecret } from "./_lib/http.js";
import { LIMIT_MESSAGES, allowEmail, allowGlobal, allowIp, isConfigured } from "./_lib/limits.js";
import { confirmationEmail, sendEmail } from "./_lib/mail.js";
import { createToken } from "./_lib/token.js";
import { verifyTurnstile } from "./_lib/turnstile.js";
import { validateContact } from "./_lib/validation.js";

export async function POST(request) {
  let data;
  try {
    data = await request.json();
  } catch {
    return json(400, { error: "Requête invalide." });
  }

  // Champ piège invisible : seul un robot le remplit. On fait comme si tout s'était bien passé.
  if (String(data?.website ?? "")) return json(200, { ok: true });

  const checked = validateContact(data);
  if (checked.error) return json(400, { error: checked.error });
  const { name, email, message } = checked.values;

  const apiKey = env("RESEND_API_KEY");
  const secret = tokenSecret();
  const turnstileSecret = env("TURNSTILE_SECRET_KEY");
  const from = sender();
  if (!apiKey || !secret || !turnstileSecret || !from || !isConfigured()) {
    console.error("Formulaire de contact : variable d'environnement manquante");
    return json(500, { error: "Envoi non configuré." });
  }

  const { ip, ua } = clientInfo(request);

  // Anti-robots avant les compteurs : un robot ne consomme pas les quotas des visiteurs
  if (!(await verifyTurnstile(data?.turnstileToken, turnstileSecret, ip))) {
    return json(400, { error: "La vérification anti-robots a échoué. Rechargez la page et réessayez.", code: "turnstile" });
  }

  try {
    if (!(await allowIp(ip))) return json(429, { error: LIMIT_MESSAGES.ip, code: "limit" });
    if (!(await allowEmail(email))) return json(429, { error: LIMIT_MESSAGES.email, code: "limit" });
    if (!(await allowGlobal(1))) return json(429, { error: LIMIT_MESSAGES.global, code: "limit" });
  } catch (error) {
    console.error("Formulaire de contact : Redis indisponible", error);
    return json(503, { error: "Service momentanément indisponible. Réessayez plus tard." });
  }

  const token = createToken({ name, email, message, ip, ua }, secret);
  // Jeton après « # » : il n'est jamais envoyé au serveur, ni dans les journaux, ni dans le Referer
  const link = `${siteUrl()}/contact/confirmer#${token}`;
  const mail = confirmationEmail({ name, link });

  const sent = await sendEmail({ apiKey, from, to: email, ...mail });
  if (!sent) return json(502, { error: "L'e-mail de confirmation n'a pas pu être envoyé." });
  return json(200, { ok: true });
}
