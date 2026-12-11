import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { HIDDEN_PAGES, NOT_FOUND, PAGES, applyMeta, applyStaticContent, buildSitemap, type PageMeta } from "./src/seo";

type ApiHandler = { POST: (request: Request) => Promise<Response> };
type NodeEnv = Record<string, string | undefined>;
// Le strict nécessaire de la requête Node, sans dépendre de @types/node
type IncomingRequest = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
} & AsyncIterable<BlobPart>;

// Routes serveur servies en local, et variables du .env qu'elles lisent
const API_ROUTES = { "/api/contact": "/api/contact.js", "/api/contact-confirm": "/api/contact-confirm.js" };
const SERVER_ENV = [
  "RESEND_API_KEY",
  "CONTACT_TO",
  "CONTACT_FROM_EMAIL",
  "CONTACT_TOKEN_SECRET",
  "CONTACT_SITE_URL",
  "TURNSTILE_SECRET_KEY",
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
];

/**
 * En développement seulement : fait tourner les fonctions de api/ dans le serveur de Vite,
 * avec les variables du fichier .env. En ligne, c'est Vercel qui s'en charge.
 */
function localApi(): Plugin {
  return {
    name: "api-locale",
    apply: "serve",
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, "");
      const processEnv = (globalThis as unknown as { process: { env: NodeEnv } }).process.env;
      for (const key of SERVER_ENV) {
        if (env[key]) processEnv[key] = env[key];
      }

      for (const [route, file] of Object.entries(API_ROUTES)) {
        server.middlewares.use(route, async (req, res, next) => {
          const request = req as unknown as IncomingRequest;
          if (request.method !== "POST") return next();
          try {
            const chunks: BlobPart[] = [];
            for await (const chunk of request) chunks.push(chunk);
            // En-têtes transmis comme sur Vercel (IP et navigateur servent aux limites et aux traces)
            const headers = new Headers();
            for (const [key, value] of Object.entries(request.headers)) {
              if (typeof value === "string") headers.set(key, value);
            }
            if (!headers.has("x-forwarded-for") && request.socket?.remoteAddress) {
              headers.set("x-forwarded-for", request.socket.remoteAddress);
            }
            const { POST } = (await server.ssrLoadModule(file)) as ApiHandler;
            const response = await POST(
              new Request(`http://localhost${route}`, { method: "POST", headers, body: new Blob(chunks) }),
            );
            res.statusCode = response.status;
            res.setHeader("Content-Type", response.headers.get("Content-Type") ?? "application/json");
            res.end(await response.text());
          } catch (error) {
            next(error);
          }
        });
      }
    },
  };
}

/**
 * Au build : une page HTML par route, avec son titre, sa description et ses balises de partage
 * (lisibles sans JavaScript par les moteurs et les réseaux sociaux), un plan du site en HTML
 * dans #root, une vraie page 404 et le sitemap.
 * Vercel sert /projets depuis projets.html grâce à « cleanUrls ».
 */
function seoPages(): Plugin {
  return {
    name: "pages-seo",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (!index || index.type !== "asset") return;
      const html = String(index.source);
      const render = (meta: PageMeta) => applyStaticContent(applyMeta(html, meta), meta);
      for (const meta of [...PAGES, ...HIDDEN_PAGES]) {
        const fileName = meta.path === "/" ? "index.html" : `${meta.path.slice(1)}.html`;
        if (fileName === "index.html") index.source = render(meta);
        else this.emitFile({ type: "asset", fileName, source: render(meta) });
      }
      this.emitFile({ type: "asset", fileName: "404.html", source: render(NOT_FOUND) });
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: buildSitemap(new Date().toISOString().slice(0, 10)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApi(), seoPages()],
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // Fonction plutôt qu'objet : avec un objet, Rollup range aussi les dépendances
        // partagées (React, zustand…) dans le paquet 3D, que la page principale
        // importait alors dès le chargement.
        manualChunks(id) {
          // React et zustand à part : sinon Rollup les place dans le paquet 3D, qu'ils partagent
          if (/node_modules\/(react|react-dom|scheduler|zustand|react-router|react-router-dom)\//.test(id)) return "react";
          if (/node_modules\/(three|@react-three)\//.test(id)) return "three";
          // Flip ne sert qu'à la page Projets : il reste dans son paquet
          if (/node_modules\/gsap\/(?!.*Flip)/.test(id)) return "gsap";
          return undefined;
        },
      },
    },
  },
});
