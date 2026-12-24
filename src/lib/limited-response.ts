// Lecture bornée des réponses réseau : le délai borne l'attente, pas la
// taille — une réponse démesurée (panne, proxy, URL signée compromise) ne
// doit pas saturer la mémoire de l'onglet avant d'être refusée plus loin.

/** Réponse plus lourde que la borne de l'appelant. */
export class ResponseTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Réponse de plus de ${maxBytes} octets refusée`);
    this.name = "ResponseTooLargeError";
  }
}

/**
 * Octets d'une réponse, au plus `maxBytes` : longueur annoncée vérifiée
 * d'abord, flux annulé dès le dépassement. Lève ResponseTooLargeError
 * au-delà de la borne, jamais un corps partiel.
 */
export async function readLimitedBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new ResponseTooLargeError(maxBytes);
  }
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ResponseTooLargeError(maxBytes);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** JSON borné : lève ResponseTooLargeError ou SyntaxError, comme response.json(). */
export async function readLimitedJson(response: Response, maxBytes: number): Promise<unknown> {
  const bytes = await readLimitedBytes(response, maxBytes);
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

/** Blob borné, type de contenu conservé. */
export async function readLimitedBlob(response: Response, maxBytes: number): Promise<Blob> {
  const bytes = await readLimitedBytes(response, maxBytes);
  return new Blob([bytes as BlobPart], {
    type: response.headers.get("content-type") ?? undefined,
  });
}
