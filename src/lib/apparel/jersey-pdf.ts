// PDF de planche maillots aux dimensions réelles : une page A4/A3 par planche, image 300 dpi
// plein cadre (miroir déjà appliqué dans le tracé). PDF minimal écrit à la main, aucune
// dépendance : les pages sont des JPEG intégrés tels quels (DCTDecode).

export interface JerseyPdfPage {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
}

const MM_TO_PT = 72 / 25.4;

export function buildJerseyPdf(pages: JerseyPdfPage[], sheetWidthMm: number, sheetHeightMm: number): Blob {
  const widthPt = Math.round(sheetWidthMm * MM_TO_PT * 100) / 100;
  const heightPt = Math.round(sheetHeightMm * MM_TO_PT * 100) / 100;
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: () => void) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  // 1 catalogue, 2 pages, puis par page : page, contenu, image.
  const pageIds = pages.map((_, i) => 3 + i * 3);
  push("%PDF-1.4\n");
  object(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  object(2, () =>
    push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`),
  );
  pages.forEach((page, i) => {
    const pageId = pageIds[i]!;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    object(pageId, () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
    const content = `q ${widthPt} 0 0 ${heightPt} 0 0 cm /Im${i} Do Q`;
    object(contentId, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    object(imageId, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${page.widthPx} /Height ${page.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      );
      push(page.jpeg);
      push("\nendstream");
    });
  });

  const xrefAt = length;
  const count = 3 + pages.length * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) push(`${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}
