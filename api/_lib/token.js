// Jeton signé du message en attente de confirmation (pas de base de données).
// Format : base64url(JSON) + "." + base64url(HMAC-SHA256(JSON encodé)), clé CONTACT_TOKEN_SECRET.
// Le jeton est signé, pas chiffré : il n'est envoyé qu'à l'adresse saisie dans le formulaire.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;

function sign(encodedPayload, secret) {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

/** Crée le jeton : contenu du message, traces de la soumission, expiration et nonce */
export function createToken({ name, email, message, ip, ua }, secret, now = Date.now()) {
  const payload = {
    name,
    email,
    message,
    ip,
    ua,
    submittedAt: now,
    expiresAt: now + TOKEN_LIFETIME_MS,
    nonce: randomBytes(16).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded, secret)}`;
}

/**
 * Vérifie la signature (à temps constant) puis l'expiration.
 * Renvoie { payload } ou { error: "invalid" | "expired" }.
 */
export function verifyToken(token, secret, now = Date.now()) {
  if (typeof token !== "string" || token.length > 20000) return { error: "invalid" };
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { error: "invalid" };
  const [encoded, signature] = parts;

  const expected = Buffer.from(sign(encoded, secret), "base64url");
  const given = Buffer.from(signature, "base64url");
  // timingSafeEqual exige deux tampons de même longueur
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { error: "invalid" };

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return { error: "invalid" };
  }
  if (typeof payload?.nonce !== "string" || typeof payload?.expiresAt !== "number") return { error: "invalid" };
  if (payload.expiresAt <= now) return { error: "expired" };
  return { payload };
}
