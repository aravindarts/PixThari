/**
 * Print-Ready PDF Generation via pdf-lib
 * Embeds full-resolution JPEG spreads with exact physical MediaBox & TrimBox.
 */

import { PDFDocument } from 'pdf-lib';

const MM_TO_PT = 72 / 25.4;

export interface PdfSpreadPage {
  jpegBytes: Buffer;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
}

export async function buildPrintPdf(pages: PdfSpreadPage[], title: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setProducer('PixThari — Weave your memories.');
  doc.setCreator('PixThari');
  doc.setCreationDate(new Date());

  for (const p of pages) {
    const wPt = p.widthMm * MM_TO_PT;
    const hPt = p.heightMm * MM_TO_PT;
    const bleedPt = (p.bleedMm || 0) * MM_TO_PT;

    const img = await doc.embedJpg(p.jpegBytes);
    const page = doc.addPage([wPt, hPt]);
    if (bleedPt > 0) {
      page.setTrimBox(bleedPt, bleedPt, wPt - bleedPt * 2, hPt - bleedPt * 2);
      page.setBleedBox(0, 0, wPt, hPt);
    }
    page.drawImage(img, { x: 0, y: 0, width: wPt, height: hPt });
  }

  return doc.save();
}
