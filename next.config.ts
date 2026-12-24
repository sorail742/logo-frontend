import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            // HTTPS imposé pendant un an, sous-domaines compris, comme l'API.
            // Pas de preload : quasi irréversible, décision du domaine définitif.
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            // Aucun Referer : les pages publiques kit/BAT/invitation portent
            // leur jeton dans l'URL, il ne doit repartir ni vers un tiers ni
            // en même origine (journaux, statistiques).
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          { key: "X-Frame-Options", value: "DENY" },
          {
            // CSP minimale et sûre : aucun encadrement, aucune balise <base>
            // détournée, aucun objet embarqué, aucun formulaire vers un tiers.
            // Scripts/styles/images ne sont pas restreints ici (Next, Google,
            // photos externes) pour ne rien casser de l'expérience.
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
          },
          {
            key: "Permissions-Policy",
            // Presse-papiers et plein écran restent permis pour l'app elle-même
            // (copier un lien, mode présentation du Studio), le reste est refusé.
            value:
              "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=(), display-capture=(), clipboard-write=(self), fullscreen=(self)",
          },
          // Isole le contexte de navigation des fenêtres ouvertes (WhatsApp, sites publiés)
          // tout en autorisant ces ouvertures volontaires.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          // Aucune politique cross-domain héritée (Flash/Acrobat) autorisée.
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          // Pages et ressources du front non lisibles depuis un autre site
          // (les fichiers publics des sites publiés viennent de l'API, qui
          // relève cet en-tête pour eux). Les aperçus de partage récupèrent
          // la page côté serveur et ne sont pas concernés.
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
