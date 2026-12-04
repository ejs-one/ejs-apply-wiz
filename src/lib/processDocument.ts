import * as pdfjsLib from "pdfjs-dist";
import { jsPDF } from "jspdf";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

// Only PDF files are accepted — enforced on every document upload site-wide.
export const ACCEPTED_DOC_TYPES = ".pdf";
export const ACCEPTED_DOC_MIME = "application/pdf";

// Files larger than this (bytes) are recompressed client-side.
const COMPRESS_THRESHOLD = 800 * 1024; // 800 KB
// Scale at which pages are rasterized (reduces resolution for smaller output).
const RASTER_SCALE = 1.2;
const JPEG_QUALITY = 0.7;
const MAX_PDF_PAGES = 20;

export interface ProcessedFile {
  file: File;
  compressed: boolean;
}

function isPdf(file: File): boolean {
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  return (
    type === "application/pdf" ||
    type === "application/x-pdf" ||
    name.endsWith(".pdf")
  );
}

/**
 * Validates that a file is a PDF. Returns an error message or null if valid.
 */
export function validateDocument(file: File): string | null {
  if (!isPdf(file)) {
    return "Only PDF documents are accepted (no images). Please convert your document to PDF and try again.";
  }
  if (file.size > 15 * 1024 * 1024) {
    return "This PDF is too large (max 15 MB).";
  }
  return null;
}

/**
 * Rasterizes the PDF pages and rebuilds a compressed PDF via jsPDF.
 */
async function compressPdf(file: File): Promise<File | null> {
  try {
    const data = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data }).promise;

    if (pdf.numPages > MAX_PDF_PAGES) {
      // Too many pages to safely recompress on a phone — keep original.
      return null;
    }

    const out = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4", compress: true });
    const A4_W = 595.28;
    const A4_H = 841.89;
    const MARGIN = 14; // pt

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: RASTER_SCALE });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      // White background (JPEG has no alpha).
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;

      const jpegDataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);

      // Fit the page within the A4 content area while preserving aspect ratio.
      const availW = A4_W - MARGIN * 2;
      const availH = A4_H - MARGIN * 2;
      const scale = Math.min(availW / viewport.width, availH / viewport.height);
      const drawW = viewport.width * scale;
      const drawH = viewport.height * scale;
      const offsetX = (A4_W - drawW) / 2;
      const offsetY = (A4_H - drawH) / 2;

      if (i === 1) {
        out.addImage(jpegDataUrl, "JPEG", offsetX, offsetY, drawW, drawH);
      } else {
        out.addPage("a4", "portrait");
        out.addImage(jpegDataUrl, "JPEG", offsetX, offsetY, drawW, drawH);
      }
    }

    // Scale page dimensions to fit A4 (595 x 842 pt).
    const blob = out.output("blob");
    const newFile = new File([blob], file.name.replace(/\.pdf$/i, "") + "-compressed.pdf", {
      type: "application/pdf",
    });
    return newFile;
  } catch (e) {
    console.error("PDF compression failed:", e);
    return null;
  }
}

/**
 * Validates a document and, if it is a large PDF, returns a compressed copy.
 * If the file is not a PDF, returns an error via the callback.
 */
export async function processDocument(
  file: File
): Promise<{ file: File; compressed: boolean }> {
  const error = validateDocument(file);
  if (error) {
    throw new Error(error);
  }

  // Only compress when the source PDF is large enough to benefit.
  if (file.size > COMPRESS_THRESHOLD) {
    const compressed = await compressPdf(file);
    if (compressed && compressed.size < file.size) {
      return { file: compressed, compressed: true };
    }
  }

  return { file, compressed: false };
}
