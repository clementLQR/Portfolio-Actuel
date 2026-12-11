import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Blob } from "../components/ui/Blob";
import { OrganicWave } from "../components/ui/Decor";
import { Button } from "../components/ui/Button";
import { ChamferCard } from "../components/ui/ChamferCard";
import { Icon } from "../components/ui/Icon";
import { Sparkle } from "../components/ui/Sparkle";
import { useMascotteStore } from "../three/useMascotteStore";
import "./Contact.scss";

// Page ouverte depuis l'e-mail de confirmation : /contact/confirmer#<jeton>.
// Ouvrir la page ne valide rien (un antivirus ou un aperçu de lien peut l'ouvrir) :
// seul le bouton envoie la confirmation, en POST, à api/contact-confirm.js.

type Status = "ready" | "sending" | "done" | "expired" | "used" | "invalid" | "error";

interface Preview {
  name: string;
  email: string;
  message: string;
  expiresAt: number;
}

/** Lit le contenu du jeton pour l'afficher (la signature, elle, n'est vérifiée que par le serveur) */
function readPreview(token: string): Preview | null {
  try {
    const encoded = token.split(".")[0] ?? "";
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes)) as Partial<Preview>;
    if (typeof data.name !== "string" || typeof data.message !== "string" || typeof data.expiresAt !== "number")
      return null;
    return { name: data.name, email: String(data.email ?? ""), message: data.message, expiresAt: data.expiresAt };
  } catch {
    return null;
  }
}

const ENDINGS: Record<"expired" | "used" | "invalid", { title: [string, string]; text: string }> = {
  expired: {
    title: ["Lien", "expiré"],
    text: "Ce lien de confirmation n'est valable que 24 heures. Votre message ne m'a pas été transmis : vous pouvez l'écrire de nouveau.",
  },
  used: {
    title: ["Déjà", "confirmé"],
    text: "Ce message a déjà été confirmé et m'a bien été transmis. Chaque lien ne sert qu'une fois.",
  },
  invalid: {
    title: ["Lien", "invalide"],
    text: "Ce lien de confirmation est incomplet ou abîmé. Ouvrez-le de nouveau depuis l'e-mail reçu, ou écrivez un nouveau message.",
  },
};

export default function ContactConfirm() {
  const navigate = useNavigate();
  // Le jeton est lu une fois : il reste en mémoire même après son retrait de l'adresse
  const [token] = useState(() => window.location.hash.slice(1));
  const [preview] = useState(() => readPreview(token));
  const [status, setStatus] = useState<Status>(() => {
    if (!preview) return "invalid";
    return preview.expiresAt <= Date.now() ? "expired" : "ready";
  });
  const [errorText, setErrorText] = useState("");
  const { setMood, pulseMood, say } = useMascotteStore.getState();

  useEffect(
    () => () => {
      useMascotteStore.getState().resetMood();
    },
    [],
  );

  const confirm = () => {
    setStatus("sending");
    setMood("reflechie");
    fetch("/api/contact-confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; code?: string };
        if (response.ok && result.ok) {
          setStatus("done");
          pulseMood("heureuse", 3500);
          say("Message bien reçu, merci !", 3500);
          // Le jeton quitte l'adresse : un rechargement ne propose plus de confirmer
          navigate("/contact/confirmer", { replace: true });
          return;
        }
        if (result.code === "expired" || result.code === "used" || result.code === "invalid") {
          setStatus(result.code);
          pulseMood("surprise", 2500);
          return;
        }
        throw new Error(result.error ?? "La confirmation a échoué.");
      })
      .catch((error: unknown) => {
        setErrorText(error instanceof Error && error.message !== "Failed to fetch" ? error.message : "La confirmation a échoué.");
        setStatus("error");
        pulseMood("surprise", 2500);
        say("Oups, ça n'est pas passé !", 3000);
      });
  };

  const ending = status === "expired" || status === "used" || status === "invalid" ? ENDINGS[status] : null;
  const title: [string, string] = ending
    ? ending.title
    : status === "done"
      ? ["Message", "envoyé"]
      : ["Confirmer", "votre message"];

  return (
    <div className="contact contact-confirm container">
      <div className="page-decor" aria-hidden="true">
        <OrganicWave corner="bottom-left" tone="warm" width="clamp(220px, 30vw, 480px)" />
        <Blob variant="glow-warm" size="36vw" style={{ right: "-14%", top: "10%" }} />
      </div>

      <header className="page-head">
        <div className="page-head__text">
          <h1>
            {title[0]} <span className="text-gradient">{title[1]}</span>
          </h1>
          {status === "ready" || status === "sending" ? (
            <p className="lead">Vérifiez votre message, puis confirmez l'envoi&nbsp;: c'est seulement à ce moment qu'il me sera transmis.</p>
          ) : null}
        </div>
        <div
          className="page-head__mascot"
          data-mascot-anchor="contact"
          data-mascot-mood={ending ? "surprise" : "neutre"}
          data-mascot-gaze="down-left"
        />
      </header>

      <ChamferCard tone="cyan-violet" className="contact__card contact-confirm__card">
        <div className="contact__success" role="status" aria-live="polite">
          {status === "done" ? (
            <>
              <Sparkle tone="highlight" size={26} style={{ right: "12%", top: "16%" }} />
              <span className="contact__success-icon">
                <Icon name="check" size={32} />
              </span>
              <p className="lead">
                Merci&nbsp;! Votre message m'a bien été transmis. Un accusé de réception vient de partir dans votre boîte mail,
                et je vous réponds rapidement.
              </p>
              <Button to="/">Retour au hub</Button>
            </>
          ) : ending ? (
            <>
              <span className="contact-confirm__icon">
                <Icon name={status === "used" ? "check" : "alert"} size={28} />
              </span>
              <p className="lead">{ending.text}</p>
              <Button to={status === "used" ? "/" : "/contact"}>
                {status === "used" ? "Retour au hub" : "Écrire un nouveau message"}
              </Button>
            </>
          ) : (
            preview && (
              <>
                <dl className="contact-confirm__recap">
                  <div>
                    <dt className="label">De</dt>
                    <dd>
                      {preview.name} <span className="contact-confirm__email">({preview.email})</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="label">Message</dt>
                    <dd className="contact-confirm__message">{preview.message}</dd>
                  </div>
                </dl>
                <div className="contact__submit">
                  <Button type="button" onClick={confirm} disabled={status === "sending"}>
                    {status === "sending" ? "Envoi en cours" : "Confirmer l'envoi"}
                  </Button>
                  {status === "error" && (
                    <p className="field__error" role="alert">
                      {errorText} Réessayez dans un instant.
                    </p>
                  )}
                </div>
              </>
            )
          )}
        </div>
      </ChamferCard>
    </div>
  );
}
