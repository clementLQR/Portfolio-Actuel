import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Blob } from "../components/ui/Blob";
import { OrganicWave, PixelSparkle } from "../components/ui/Decor";
import { Button } from "../components/ui/Button";
import { ChamferCard } from "../components/ui/ChamferCard";
import { Icon } from "../components/ui/Icon";
import { Sparkle } from "../components/ui/Sparkle";
import { Turnstile } from "../components/ui/Turnstile";
import { CV, EXTERNAL_LINK, SOCIAL_LINKS } from "../data/navigation";
import { useMascotteStore } from "../three/useMascotteStore";
import "./Contact.scss";

type Field = "name" | "email" | "message";
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string>>;
type Status = "idle" | "sending" | "success" | "error";

const EMPTY: Values = { name: "", email: "", message: "" };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Mêmes limites que la fonction serveur (api/_lib/validation.js)
const NAME_MAX = 100;
const MESSAGE_MIN = 20;
const MESSAGE_MAX = 2000;

function validate(values: Values): Errors {
  const errors: Errors = {};
  const name = values.name.trim();
  const message = values.message.trim();
  if (name.length < 2) errors.name = "Indiquez votre nom (2 caractères minimum).";
  else if (name.length > NAME_MAX) errors.name = `Votre nom ne peut pas dépasser ${NAME_MAX} caractères.`;
  if (!values.email.trim()) errors.email = "Indiquez votre adresse e-mail.";
  else if (!EMAIL_PATTERN.test(values.email.trim()) || values.email.trim().length > 254)
    errors.email = "Cette adresse e-mail ne semble pas valide (exemple : nom@domaine.fr).";
  if (message.length < MESSAGE_MIN) errors.message = `Votre message doit faire au moins ${MESSAGE_MIN} caractères.`;
  else if (message.length > MESSAGE_MAX)
    errors.message = `Votre message ne peut pas dépasser ${MESSAGE_MAX} caractères (actuellement ${message.length}).`;
  return errors;
}

const DEFAULT_ERROR = "Le message n'a pas pu être envoyé.";

const TOKEN_WAIT_MS = 8000;
const TURNSTILE_PENDING =
  "La vérification anti-robots n'a pas abouti. Si une case de vérification s'affiche au-dessus du bouton, cochez-la puis renvoyez.";

/** Attend le jeton Turnstile au plus `timeout` ms ; null s'il n'arrive pas */
function waitForToken(ref: { current: string | null }, timeout: number): Promise<string | null> {
  return new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      if (ref.current) resolve(ref.current);
      else if (Date.now() - start >= timeout) resolve(null);
      else window.setTimeout(check, 200);
    };
    check();
  });
}

/** Erreur expliquée par le serveur (limite atteinte, vérification échouée…), affichée telle quelle */
class ServerError extends Error {}

const LABELS: Record<Field, string> = { name: "Nom*", email: "E-mail*", message: "Message*" };

export default function Contact() {
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>("idle");
  // Message d'erreur renvoyé par le serveur (limite atteinte, vérification anti-robots…)
  const [serverError, setServerError] = useState(DEFAULT_ERROR);
  // Jeton Turnstile obtenu en arrière-plan (widget invisible sauf si Cloudflare demande une action)
  const turnstileToken = useRef<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { setMood, pulseMood, resetMood, say } = useMascotteStore.getState();

  useEffect(
    () => () => {
      useMascotteStore.getState().resetMood();
    },
    [],
  );

  const onChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const field = event.target.name as Field;
    const next = { ...values, [field]: event.target.value };
    setValues(next);
    // Une erreur déjà affichée se met à jour pendant la saisie
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: validate(next)[field] }));
  };

  const onBlur = (field: Field) => {
    if (values[field]) setErrors((prev) => ({ ...prev, [field]: validate(values)[field] }));
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      pulseMood("surprise", 2200);
      say("Oups, il manque quelque chose !", 3000);
      // On amène le focus sur le récapitulatif des erreurs
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }

    // Envoi à la fonction serveur (api/contact.js), qui envoie un lien de confirmation au visiteur
    setStatus("sending");
    setMood("reflechie");
    const honeypot = new FormData(event.currentTarget).get("website");
    // Un clic rapide peut précéder la fin de la vérification : on l'attend quelques secondes
    waitForToken(turnstileToken, TOKEN_WAIT_MS)
      .then((token) => {
        if (!token) throw new ServerError(TURNSTILE_PENDING);
        return fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...values, website: typeof honeypot === "string" ? honeypot : "", turnstileToken: token }),
        });
      })
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        // Seule la réponse de la fonction serveur compte (pas une page HTML renvoyée par erreur)
        if (!response.ok || !result.ok) throw new ServerError(result.error ?? DEFAULT_ERROR);
        setStatus("success");
        pulseMood("heureuse", 3500);
        say("Plus qu'à confirmer !", 3500);
        setValues(EMPTY);
        formRef.current?.reset();
      })
      .catch((error: unknown) => {
        // Le message saisi est conservé : le visiteur peut réessayer ou écrire directement
        setServerError(error instanceof ServerError ? error.message : DEFAULT_ERROR);
        setStatus("error");
        pulseMood("surprise", 2500);
        say("Oups, le message n'est pas parti !", 3000);
      })
      // Un jeton Turnstile ne sert qu'une fois : nouvelle vérification pour le prochain envoi
      .finally(() => {
        // Sans jeton, rien n'a été consommé : la vérification en cours continue
        if (turnstileToken.current) setTurnstileReset((count) => count + 1);
      });
  };

  const errorList = (Object.keys(errors) as Field[]).filter((field) => errors[field]);

  return (
    <div className="contact container">
      {/* Décor pleine largeur : il passe sous le rail jusqu'au bord de l'écran */}
      <div className="page-decor" aria-hidden="true">
        <OrganicWave corner="bottom-left" tone="warm" width="clamp(220px, 30vw, 480px)" />
        <Blob variant="glow-warm" size="36vw" style={{ right: "-14%", top: "10%" }} />
        <Blob variant="planet-blue" size="clamp(130px, 14vw, 220px)" style={{ left: "-7%", bottom: "6%" }} />
      </div>
      <PixelSparkle tone="highlight" pixel={4} style={{ right: "34%", top: "10%" }} />

      <header className="page-head">
        <div className="page-head__text">
          <h1>
            Me <span className="text-gradient">contacter</span>
          </h1>
          <p className="lead">
            Je cherche un stage en développement web de 11 à 13 semaines, de mars à juin 2027. Une proposition ou une simple
            question ? Écrivez-moi, je réponds sous 48 heures.
          </p>
        </div>
        <div
          className="page-head__mascot"
          data-mascot-anchor="contact"
          data-mascot-mood="neutre"
          data-mascot-gaze="down-left"
        />
      </header>

      <div className="contact__layout">
        <ChamferCard tone="cyan-violet" className="contact__card">
          {status === "success" ? (
            <div className="contact__success" role="status">
              <Sparkle tone="highlight" size={26} style={{ right: "12%", top: "16%" }} />
              <Sparkle tone="detail" size={16} style={{ left: "14%", top: "30%" }} delay={0.5} />
              <span className="contact__success-icon">
                <Icon name="check" size={32} />
              </span>
              <h2>Plus qu'une étape&nbsp;!</h2>
              <p className="lead">
                Vérifiez votre boîte mail pour confirmer l'envoi (pensez à regarder les spams). Le lien est valable
                24&nbsp;heures&nbsp;: tant qu'il n'est pas confirmé, votre message ne m'est pas transmis.
              </p>
              <Button
                variant="secondary"
                icon={null}
                onClick={() => {
                  setStatus("idle");
                  resetMood();
                }}
              >
                Écrire un autre message
              </Button>
            </div>
          ) : (
            <form
              ref={formRef}
              className="contact__form"
              noValidate
              onSubmit={onSubmit}
              aria-busy={status === "sending"}
            >
              {errorList.length > 0 && (
                <div ref={summaryRef} className="contact__summary" role="alert" tabIndex={-1}>
                  <Icon name="alert" size={20} />
                  <div>
                    <p>
                      {errorList.length === 1
                        ? "Un champ est à corriger :"
                        : `${errorList.length} champs sont à corriger :`}
                    </p>
                    <ul>
                      {errorList.map((field) => (
                        <li key={field}>
                          <a href={`#field-${field}`}>{LABELS[field]}</a>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              <div className="contact__row">
                {(["name", "email"] as const).map((field) => (
                  <div key={field} className={`field${errors[field] ? " field--error" : ""}`}>
                    <label htmlFor={`field-${field}`} className="field__label">
                      {LABELS[field]}
                    </label>
                    <input
                      id={`field-${field}`}
                      name={field}
                      type={field === "email" ? "email" : "text"}
                      autoComplete={field === "email" ? "email" : "name"}
                      className="field__control"
                      value={values[field]}
                      onChange={onChange}
                      onBlur={() => onBlur(field)}
                      aria-invalid={Boolean(errors[field])}
                      aria-describedby={errors[field] ? `error-${field}` : undefined}
                      required
                    />
                    {errors[field] && (
                      <p id={`error-${field}`} className="field__error">
                        {errors[field]}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className={`field${errors.message ? " field--error" : ""}`}>
                <label htmlFor="field-message" className="field__label">
                  {LABELS.message}
                </label>
                <textarea
                  id="field-message"
                  name="message"
                  rows={6}
                  className="field__control"
                  value={values.message}
                  onChange={onChange}
                  onBlur={() => onBlur("message")}
                  aria-invalid={Boolean(errors.message)}
                  aria-describedby={errors.message ? "error-message" : "hint-message"}
                  required
                />
                {errors.message ? (
                  <p id="error-message" className="field__error">
                    {errors.message}
                  </p>
                ) : (
                  <p id="hint-message" className="field__hint">
                    Entre {MESSAGE_MIN} et {MESSAGE_MAX} caractères ({values.message.trim().length}&nbsp;/&nbsp;{MESSAGE_MAX}).
                    Parlez-moi de votre projet, de vos délais et de votre équipe.
                  </p>
                )}
              </div>

              {/* Champ piège : invisible, seuls les robots le remplissent */}
              <div className="contact__trap" aria-hidden="true">
                <label htmlFor="field-website">Site web</label>
                <input id="field-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
              </div>

              <Turnstile
                onToken={(token) => {
                  turnstileToken.current = token;
                }}
                resetSignal={turnstileReset}
              />

              <div className="contact__submit">
                <Button type="submit" disabled={status === "sending"}>
                  {status === "sending" ? "Envoi en cours" : "Envoyer"}
                </Button>
                {status === "error" && (
                  <p className="field__error" role="alert">
                    {serverError} Réessayez, ou écrivez-moi directement à{" "}
                    <a href={`mailto:${SOCIAL_LINKS.email}`}>{SOCIAL_LINKS.email}</a>.
                  </p>
                )}
              </div>
            </form>
          )}
        </ChamferCard>

        <aside className="contact__aside" aria-label="Autres moyens de contact">
          <Blob variant="planet-blue" size={96} mail style={{ right: "40%", top: "-20%" }} />
          <p className="label">// Autres canaux</p>
          <ul className="contact__links">
            <li>
              <a href={CV.href} download={CV.fileName} className="contact__link">
                <Icon name="download" size={22} />
                <span>
                  <span className="contact__link-title">Mon CV</span>
                  <span className="contact__link-sub">Télécharger en PDF</span>
                </span>
              </a>
            </li>
            <li>
              <a href={`mailto:${SOCIAL_LINKS.email}`} className="contact__link">
                <Icon name="mail" size={22} />
                <span>
                  <span className="contact__link-title">E-mail</span>
                  <span className="contact__link-sub">{SOCIAL_LINKS.email}</span>
                </span>
              </a>
            </li>
            <li>
              <a href={SOCIAL_LINKS.linkedin} {...EXTERNAL_LINK} className="contact__link">
                <Icon name="linkedin" size={22} />
                <span>
                  <span className="contact__link-title">LinkedIn</span>
                  <span className="contact__link-sub">Parcours et recommandations</span>
                  <span className="visually-hidden"> (nouvel onglet)</span>
                </span>
              </a>
            </li>
            <li>
              <a href={SOCIAL_LINKS.github} {...EXTERNAL_LINK} className="contact__link">
                <Icon name="github" size={22} />
                <span>
                  <span className="contact__link-title">GitHub</span>
                  <span className="contact__link-sub">Code et expérimentations</span>
                  <span className="visually-hidden"> (nouvel onglet)</span>
                </span>
              </a>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
