// Limites d'envoi et liens à usage unique, dans Upstash Redis.
// Les fonctions Vercel ne gardent rien en mémoire d'un appel à l'autre : les compteurs vivent dans Redis.
// Les adresses e-mail et IP n'y sont jamais en clair : seule leur empreinte SHA-256 sert de clé.
import { createHash } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const NONCE_TTL_SECONDS = 24 * 60 * 60;

let cached = null;

/** Clients Redis et limiteurs, créés au premier appel. null si Upstash n'est pas configuré. */
function store() {
  if (cached) return cached;
  // Noms posés par l'intégration Vercel Marketplace (KV_…) ou par Upstash directement
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;

  const redis = new Redis({ url, token });
  cached = {
    redis,
    // 3 soumissions par heure et par adresse IP
    ip: new Ratelimit({ redis, prefix: "contact:ip", limiter: Ratelimit.slidingWindow(3, "1 h") }),
    // 3 e-mails de confirmation par jour et par adresse saisie
    email: new Ratelimit({ redis, prefix: "contact:email", limiter: Ratelimit.slidingWindow(3, "24 h") }),
    // 50 e-mails par jour en tout (quota gratuit de Resend), chaque e-mail compte
    global: new Ratelimit({ redis, prefix: "contact:global", limiter: Ratelimit.slidingWindow(50, "24 h") }),
  };
  return cached;
}

const fingerprint = (value) => createHash("sha256").update(value).digest("hex");

export function isConfigured() {
  return store() !== null;
}

/** Une soumission depuis cette IP ; false si la limite est atteinte */
export async function allowIp(ip) {
  const { success } = await store().ip.limit(fingerprint(ip));
  return success;
}

/** Un e-mail de confirmation vers cette adresse ; false si la limite est atteinte */
export async function allowEmail(email) {
  const { success } = await store().email.limit(fingerprint(email.toLowerCase()));
  return success;
}

/** Réserve `count` e-mails sur le plafond global du jour ; false s'il est atteint */
export async function allowGlobal(count) {
  const { success } = await store().global.limit("all", { rate: count });
  return success;
}

/**
 * Marque le nonce comme utilisé (lien à usage unique).
 * true si c'est la première utilisation, false si le lien a déjà servi.
 */
export async function claimNonce(nonce) {
  const result = await store().redis.set(`contact:nonce:${nonce}`, 1, { nx: true, ex: NONCE_TTL_SECONDS });
  return result === "OK";
}

/** Rend le lien de nouveau utilisable (l'envoi a échoué après la réservation du nonce) */
export async function releaseNonce(nonce) {
  await store().redis.del(`contact:nonce:${nonce}`);
}

/** Messages affichés par le formulaire quand une limite est atteinte (réponse 429) */
export const LIMIT_MESSAGES = {
  ip: "Trop d'envois depuis votre connexion. Réessayez dans une heure.",
  email: "Trop de demandes de confirmation pour cette adresse aujourd'hui. Réessayez demain.",
  global: "Le formulaire a atteint sa limite d'envois pour aujourd'hui. Réessayez demain, ou écrivez-moi directement par e-mail.",
};
