// Outils communs aux routes du formulaire de contact.
// Les fichiers de api/_lib ne deviennent pas des routes sur Vercel (préfixe « _ »).

/** Réponse JSON ; `code` permet au navigateur d'afficher le bon message */
export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Adresse IP et navigateur du visiteur, tels que les transmet Vercel */
export function clientInfo(request) {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "inconnue";
  const ua = (request.headers.get("user-agent") ?? "inconnu").slice(0, 300);
  return { ip, ua };
}

/** Variable d'environnement obligatoire : null si elle manque (la route répond alors 500) */
export function env(name) {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : null;
}

/** Adresse publique du site, pour les liens des e-mails (jamais déduite de l'en-tête Host) */
export function siteUrl() {
  return (env("CONTACT_SITE_URL") ?? "https://clementlequeurre.com").replace(/\/+$/, "");
}

/** Expéditeur : CONTACT_FROM_EMAIL, avec un nom affiché si la variable n'en a pas */
export function sender() {
  const from = env("CONTACT_FROM_EMAIL");
  if (!from) return null;
  return from.includes("<") ? from : `Clément Lequeurre <${from}>`;
}

/** Clé de signature des liens : refusée si elle est trop courte pour être sûre */
export function tokenSecret() {
  const secret = env("CONTACT_TOKEN_SECRET");
  return secret && secret.length >= 32 ? secret : null;
}
