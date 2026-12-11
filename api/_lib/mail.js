// Envoi des e-mails par l'API HTTP de Resend, et leurs gabarits (HTML + texte brut).
// Tout ce qu'écrit le visiteur est échappé avant d'entrer dans le HTML.

// Les e-mails ne lisent pas tokens.css : reprise des couleurs de la palette du site
const COLORS = { night: "#0B0F14", slate: "#1E2A3A", cyan: "#2BD4C8", cream: "#EDE6D9", muted: "#5B6878", page: "#F4F1EA" };
const FONT = "Montserrat, 'Segoe UI', Arial, sans-serif";

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Texte du visiteur en HTML : échappé, retours à la ligne conservés */
const multiline = (value) => escapeHtml(value).replace(/\n/g, "<br />");

/** Date lisible, heure de Paris */
export function formatDate(timestamp) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "full",
    timeStyle: "medium",
    timeZone: "Europe/Paris",
  }).format(new Date(timestamp));
}

/** Envoie un e-mail ; true si Resend l'a accepté */
export async function sendEmail({ apiKey, from, to, subject, html, text, replyTo }) {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Cadre commun des e-mails */
function layout(title, content) {
  return `<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:24px 12px;background:${COLORS.page};font-family:${FONT};color:${COLORS.night};">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border-top:4px solid ${COLORS.cyan};padding:28px 24px;">
    <h1 style="margin:0 0 20px;font-size:20px;line-height:1.3;color:${COLORS.slate};">${title}</h1>
    ${content}
  </div>
</body>
</html>`;
}

const paragraph = (html) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;">${html}</p>`;
const small = (html) => `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:${COLORS.muted};">${html}</p>`;
const quote = (text) =>
  `<div style="margin:0 0 20px;padding:12px 16px;background:${COLORS.page};border-left:3px solid ${COLORS.cyan};font-size:15px;line-height:1.6;">${multiline(text)}</div>`;

/** Au visiteur : lien de confirmation. Le message n'y figure pas, pour ne rien transmettre à une adresse usurpée. */
export function confirmationEmail({ name, link }) {
  const subject = "Confirmez l'envoi de votre message à Clément";
  const html = layout(
    "Confirmez l'envoi de votre message",
    paragraph(`Bonjour ${escapeHtml(name)},`) +
      paragraph(
        "Vous venez d'écrire à Clément Lequeurre depuis son portfolio. Pour que votre message lui parvienne, confirmez l'envoi&nbsp;:",
      ) +
      `<p style="margin:0 0 24px;"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 22px;background:${COLORS.cyan};color:${COLORS.night};font-weight:700;text-decoration:none;text-transform:uppercase;letter-spacing:0.05em;">Confirmer l'envoi</a></p>` +
      small("Le lien est valable 24&nbsp;heures et ne sert qu'une fois.") +
      small("Vous n'avez rien envoyé&nbsp;? Ignorez simplement cet e-mail&nbsp;: aucun message ne sera transmis."),
  );
  const text = `Bonjour ${name},

Vous venez d'écrire à Clément Lequeurre depuis son portfolio. Pour que votre message lui parvienne, confirmez l'envoi en ouvrant ce lien :
${link}

Le lien est valable 24 heures et ne sert qu'une fois.
Vous n'avez rien envoyé ? Ignorez simplement cet e-mail : aucun message ne sera transmis.`;
  return { subject, html, text };
}

/** À Clément : le message confirmé, avec les traces de soumission et de confirmation */
export function ownerEmail({ payload, confirmIp, confirmUa, confirmedAt }) {
  const subject = `Portfolio : message de ${payload.name}`;
  const trace = [
    ["IP (soumission)", payload.ip],
    ["Navigateur (soumission)", payload.ua],
    ["Soumis le", formatDate(payload.submittedAt)],
    ["IP (confirmation)", confirmIp],
    ["Navigateur (confirmation)", confirmUa],
    ["Confirmé le", formatDate(confirmedAt)],
  ];
  const html = layout(
    `Message de ${escapeHtml(payload.name)}`,
    paragraph(`<strong>Nom&nbsp;:</strong> ${escapeHtml(payload.name)}<br /><strong>E-mail&nbsp;:</strong> ${escapeHtml(payload.email)} (vérifié)`) +
      quote(payload.message) +
      `<hr style="border:none;border-top:1px solid ${COLORS.cream};margin:24px 0 12px;" />` +
      trace.map(([label, value]) => small(`<strong>${label}&nbsp;:</strong> ${escapeHtml(value)}`)).join(""),
  );
  const text = `Nom : ${payload.name}
E-mail : ${payload.email} (vérifié)

${payload.message}

----
${trace.map(([label, value]) => `${label} : ${value}`).join("\n")}`;
  return { subject, html, text };
}

/** Au visiteur, après confirmation : accusé de réception avec un rappel du message */
export function autoReplyEmail({ name, message }) {
  const subject = "Merci, j'ai bien reçu votre message";
  const html = layout(
    "Merci, j'ai bien reçu votre message",
    paragraph(`Bonjour ${escapeHtml(name)},`) +
      paragraph("Votre message est bien arrivé. Je vous réponds rapidement, en général sous 48&nbsp;heures.") +
      small("Pour rappel, voici votre message&nbsp;:") +
      quote(message) +
      paragraph("Clément Lequeurre"),
  );
  const text = `Bonjour ${name},

Votre message est bien arrivé. Je vous réponds rapidement, en général sous 48 heures.

Pour rappel, voici votre message :
${message}

Clément Lequeurre`;
  return { subject, html, text };
}
