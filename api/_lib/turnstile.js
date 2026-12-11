// Vérification côté serveur du jeton Cloudflare Turnstile (anti-robots)
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** true si Cloudflare valide le jeton du widget */
export async function verifyTurnstile(token, secret, ip) {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "inconnue") body.set("remoteip", ip);
  try {
    const response = await fetch(VERIFY_URL, { method: "POST", body });
    if (!response.ok) return false;
    const result = await response.json();
    return result?.success === true;
  } catch {
    return false;
  }
}
