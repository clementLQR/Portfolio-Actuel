// Fonction serveur Vercel : confirmation du message (étape 2 du double opt-in).
// Appelée en POST par le bouton « Confirmer l'envoi » de la page /contact/confirmer :
// un antivirus ou un aperçu de lien qui ouvre l'URL (GET) ne valide donc rien.
// Vérifie la signature, l'expiration et le nonce (lien à usage unique), puis envoie
// le message à Clément et un accusé de réception au visiteur.
import { clientInfo, env, json, sender, tokenSecret } from "./_lib/http.js";
import { LIMIT_MESSAGES, allowGlobal, claimNonce, isConfigured, releaseNonce } from "./_lib/limits.js";
import { autoReplyEmail, ownerEmail, sendEmail } from "./_lib/mail.js";
import { verifyToken } from "./_lib/token.js";

const ERRORS = {
  invalid: "Ce lien de confirmation n'est pas valide.",
  expired: "Ce lien de confirmation a expiré.",
  used: "Ce message a déjà été confirmé.",
};

export async function POST(request) {
  let data;
  try {
    data = await request.json();
  } catch {
    return json(400, { error: ERRORS.invalid, code: "invalid" });
  }

  const apiKey = env("RESEND_API_KEY");
  const secret = tokenSecret();
  const ownerAddress = env("CONTACT_TO");
  const from = sender();
  if (!apiKey || !secret || !ownerAddress || !from || !isConfigured()) {
    console.error("Confirmation de contact : variable d'environnement manquante");
    return json(500, { error: "Envoi non configuré." });
  }

  const verified = verifyToken(data?.token, secret);
  if (verified.error) {
    return json(verified.error === "expired" ? 410 : 400, { error: ERRORS[verified.error], code: verified.error });
  }
  const payload = verified.payload;
  const { ip: confirmIp, ua: confirmUa } = clientInfo(request);

  try {
    // Réservation atomique du nonce : deux clics simultanés n'envoient qu'un seul message
    if (!(await claimNonce(payload.nonce))) return json(410, { error: ERRORS.used, code: "used" });
    // Deux e-mails à venir : le message pour Clément et l'accusé de réception
    if (!(await allowGlobal(2))) {
      await releaseNonce(payload.nonce);
      return json(429, { error: LIMIT_MESSAGES.global, code: "limit" });
    }
  } catch (error) {
    console.error("Confirmation de contact : Redis indisponible", error);
    return json(503, { error: "Service momentanément indisponible. Réessayez plus tard." });
  }

  const owner = ownerEmail({ payload, confirmIp, confirmUa, confirmedAt: Date.now() });
  // « Répondre » dans la boîte mail écrit directement au visiteur
  const delivered = await sendEmail({ apiKey, from, to: ownerAddress, replyTo: payload.email, ...owner });
  if (!delivered) {
    // Le lien reste utilisable : le visiteur pourra réessayer
    await releaseNonce(payload.nonce).catch(() => undefined);
    return json(502, { error: "Le message n'a pas pu être transmis. Réessayez dans un instant.", code: "send" });
  }

  // L'accusé de réception est un plus : son échec ne remet pas en cause l'envoi
  const reply = autoReplyEmail({ name: payload.name, message: payload.message });
  await sendEmail({ apiKey, from, to: payload.email, replyTo: ownerAddress, ...reply });

  return json(200, { ok: true });
}
