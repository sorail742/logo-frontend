// Site web publié depuis le Studio : la création rendue par l'API, servie sous
// /creation/<adresse>. Page autonome, aucun JavaScript requis.

const API_URL = (process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1").replace(/\/$/, "");
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,60}[a-z0-9])$/;
/** Page rendue par l'API (SVG intégrés) : bornée large, jamais sans limite. */
const MAX_HTML_BYTES = 20 * 1024 * 1024;

/** Lecture bornée : le délai borne l'attente, pas la taille du corps reçu. */
async function readLimitedText(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if ((Number.isFinite(declared) && declared > MAX_HTML_BYTES) || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("page trop lourde");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_HTML_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new Error("page trop lourde");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

const NOT_FOUND = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Site introuvable</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;color:#1f2937;background:#f8fafc;text-align:center;padding:24px}h1{font-size:1.4rem;margin:0 0 .5rem}p{color:#64748b;margin:0}</style></head><body><main><h1>Ce site n'est pas (ou plus) en ligne</h1><p>Vérifiez l'adresse, ou revenez un peu plus tard.</p></main></body></html>`;

function html(body: string, status: number, cache: string) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": cache,
    },
  });
}

function canonicalSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: raw } = await params;
  // Adresse collée ou tapée à la main (« Café_Conakry », espaces aux bords) :
  // même forme canonique que celle stockée côté API à la définition de l'adresse.
  const slug = canonicalSlug(raw);
  if (!SLUG.test(slug)) return html(NOT_FOUND, 404, "no-store");
  try {
    // Délai borné : l'API gratuite s'endort entre deux visites (laisser le
    // temps du réveil), mais le visiteur ne doit pas attendre sans fin —
    // au-delà, la page d'indisponibilité ci-dessous répond en 503.
    const cookie = request.headers.get("cookie") ?? "";
    const access = new RegExp(`(?:^|;\\s*)marka_site_${slug}=([a-f0-9]{64})`).exec(cookie);
    const response = await fetch(`${API_URL}/public/design-sites/${slug}`, {
      cache: "no-store",
      headers: {
        Accept: "text/html",
        ...(access ? { Cookie: `marka_site_${slug}=${access[1]}` } : {}),
      },
      signal: AbortSignal.timeout(75_000),
    });
    if (!response.ok) return html(NOT_FOUND, 404, "no-store");
    const locked = response.headers.get("x-marka-site-locked") === "1";
    return html(
      await readLimitedText(response),
      200,
      locked || access ? "private, no-store" : "public, max-age=60, stale-while-revalidate=300",
    );
  } catch {
    return html(NOT_FOUND, 503, "no-store");
  }
}

/**
 * Ouverture d'un site protégé par mot de passe : le formulaire sans
 * JavaScript de la page verrouillée poste ici, l'API vérifie le mot et
 * pose le cookie d'accès HttpOnly sur ce domaine, puis retour à la page.
 */
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: raw } = await params;
  const slug = canonicalSlug(raw);
  if (!SLUG.test(slug)) return html(NOT_FOUND, 404, "no-store");
  let password = "";
  try {
    const form = await request.formData();
    const value = form.get("password");
    password = typeof value === "string" ? value.slice(0, 72) : "";
  } catch {
    password = "";
  }
  try {
    const response = await fetch(`${API_URL}/public/design-sites/${slug}/unlock`, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "text/html" },
      body: JSON.stringify({ password }),
      redirect: "manual",
      signal: AbortSignal.timeout(75_000),
    });
    if (response.status === 303) {
      const headers = new Headers({ Location: new URL(request.url).pathname, "Cache-Control": "no-store" });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) headers.set("Set-Cookie", setCookie);
      return new Response(null, { status: 303, headers });
    }
    if (response.status === 401) return html(await readLimitedText(response), 401, "no-store");
    return html(NOT_FOUND, 404, "no-store");
  } catch {
    return html(NOT_FOUND, 503, "no-store");
  }
}
