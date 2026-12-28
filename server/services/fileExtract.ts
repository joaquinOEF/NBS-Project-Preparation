// Unified upload extractor — turns any supported file into grounding text.
//
// Inspired by the OEF Knowledge Base MCP / Funga `file-extract.ts` leaf module,
// adapted to this repo's infra: instead of pulling in the Anthropic SDK +
// OpenAI Whisper key, it reuses the Replit AI Integrations OpenAI-compatible
// client that's already configured here (server/services/openaiClient.ts) for
// BOTH image vision and audio transcription — so no new API keys are needed.
//
// Coverage: pdf (text + embedded-image vision) · pptx (slide text + embedded-
//           image vision) · docx · xlsx · csv/tsv/txt/md/json/xml/yaml ·
//           images incl. HEIC/HEIF (vision) · audio (transcription).
//
// Contract: parser failures THROW (caller can distinguish transient errors);
// "unsupported / too big / bad format" return { ok:false, reason, fix } with an
// actionable, user-facing fix string.

import fs from "fs/promises";
import path from "path";
import { toFile } from "openai";
import { openai } from "./openaiClient";

export type ExtractKind = "pdf" | "pptx" | "docx" | "xlsx" | "text" | "image" | "audio";
export type ExtractResult =
  /** `caption` — images only: one sentence about the SITE, in the session's
   *  language, for the pages people print (see `CAPTION_RULE`). */
  | { ok: true; kind: ExtractKind; text: string; caption?: string }
  | { ok: false; reason: string; fix?: string };

// Replit AI Integrations models. Vision goes through the chat-completions
// endpoint with an image_url block; transcription through the audio endpoint.
const VISION_MODEL = process.env.UPLOAD_VISION_MODEL || "gpt-5.2";
const TRANSCRIBE_MODEL = process.env.UPLOAD_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe";

const MAX_IMAGE_BYTES = 18 * 1024 * 1024; // generous; data-url base64 inflates ~33%
const MAX_AUDIO_BYTES = 24 * 1024 * 1024; // transcription endpoint ceiling is ~25MB

const AUDIO_EXT = new Set(["mp3", "wav", "m4a", "webm", "ogg", "oga", "opus", "aac", "flac", "mp4", "mpeg", "mpga"]);
// heic/heif are iPhone's default photo format — converted to JPEG before vision.
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "heic", "heif"]);
const TEXT_EXT = new Set(["txt", "md", "markdown", "csv", "tsv", "json", "xml", "yaml", "yml", "log", "html", "htm"]);

function extOf(filename: string): string {
  return path.extname(filename).replace(".", "").toLowerCase();
}

function imageMediaType(ext: string): string | null {
  switch (ext) {
    case "png": return "image/png";
    case "jpg":
    case "jpeg": return "image/jpeg";
    case "gif": return "image/gif";
    case "webp": return "image/webp";
    default: return null;
  }
}

const IMAGE_PROMPT =
  "Transcribe and describe this image so it can be used as grounding context for a project profile. " +
  "If it is a scan, screenshot, or photo of a document — including HANDWRITING or a faint/low-quality scan — " +
  "transcribe ALL legible text verbatim and preserve its structure (headings, tables, lists). " +
  "If it is a chart or diagram, describe its structure, labels, axes, and any data values shown. " +
  "Then briefly describe what is shown (e.g. a site photo, a hand-drawn plan, a budget table). " +
  "Be faithful and literal — only report what is actually visible; never infer or invent. " +
  "Output only the transcription/description, no preamble. " +
  "Respond in the language of the document, or English if there is no text.";

/**
 * ⚠️ THE CAPTION IS FOR THE PAGE, THE DESCRIPTION IS FOR THE MODEL.
 *
 * The Perfil PDF captioned every site photo with the first 280 characters of
 * the description above — and a photo has no text, so "English if there is
 * no text" made it English, and "faithful and literal" made it an inventory
 * of the frame ("A concrete courtyard with a blue wall and a person…").
 * Vila Flores, 24 Sept: printed for the technical visits, it read as neither.
 * The description stays literal (it is grounding for every model pass); the
 * same call now ends with ONE line in the session's language saying what the
 * photo shows about the place — the thing a technician would note.
 */
const CAPTION_MARK = "LEGENDA:";
function captionRule(lang: "pt" | "en"): string {
  return lang === "pt"
    ? `\n\nAt the very end, on its own line, write "${CAPTION_MARK} " followed by ONE sentence in Brazilian Portuguese (max 25 words) saying what this photo shows about the place as a site for nature-based solutions — where water collects or runs, the ground (earth, paving, grass), shade and trees, slope, the state of drains or walls. Third person, no "the photo shows", nothing about people or the camera. If it is a document or a plan, say what document it is. If it shows people rather than the place, write only "Foto de pessoas da organização."`
    : `\n\nAt the very end, on its own line, write "${CAPTION_MARK} " followed by ONE sentence in English (max 25 words) saying what this photo shows about the place as a site for nature-based solutions — where water collects or runs, the ground (earth, paving, grass), shade and trees, slope, the state of drains or walls. Third person, no "the photo shows", nothing about people or the camera. If it is a document or a plan, say what document it is. If it shows people rather than the place, write only "Photo of people from the organisation."`;
}
/** Split the caption line off the description. No line → no caption, and the text is untouched. */
export function splitCaption(raw: string): { text: string; caption?: string } {
  const i = raw.lastIndexOf(CAPTION_MARK);
  if (i === -1) return { text: raw };
  const caption = raw.slice(i + CAPTION_MARK.length).split("\n")[0].replace(/^[\s*_]+|[\s*_]+$/g, "").trim();
  const text = raw.slice(0, i).replace(/[\s*_]+$/, "").trim();
  return caption ? { text: text || raw, caption } : { text: raw };
}

/**
 * Main entry — route a buffer to the right extractor by extension/mime.
 */
export async function extractUpload(
  buf: Buffer,
  opts: { filename: string; mimeType?: string; lang?: "pt" | "en" },
): Promise<ExtractResult> {
  const ext = extOf(opts.filename);
  const mime = (opts.mimeType || "").toLowerCase();

  if (AUDIO_EXT.has(ext) || mime.startsWith("audio/")) return extractAudio(buf, opts.filename, ext);
  if (IMAGE_EXT.has(ext) || mime.startsWith("image/")) return extractImage(buf, ext, mime, opts.lang ?? "pt");
  if (ext === "pdf" || mime === "application/pdf") return { ok: true, kind: "pdf", text: await extractPdf(buf) };
  if (ext === "pptx" || mime.includes("presentationml")) return { ok: true, kind: "pptx", text: await extractPptx(buf) };
  if (ext === "docx" || mime.includes("wordprocessingml")) return { ok: true, kind: "docx", text: await extractDocx(buf) };
  if (ext === "xlsx" || mime.includes("spreadsheetml")) return { ok: true, kind: "xlsx", text: await extractXlsx(buf) };
  if (TEXT_EXT.has(ext) || mime.startsWith("text/")) return { ok: true, kind: "text", text: buf.toString("utf-8") };

  if (ext === "doc") return { ok: false, reason: "Legacy .doc isn't supported.", fix: "Save as .docx or PDF and re-upload." };
  if (ext === "ppt") return { ok: false, reason: "Legacy .ppt isn't supported.", fix: "Save as .pptx or PDF and re-upload." };
  return { ok: false, reason: `Unsupported file type: .${ext || "?"}`, fix: "Try a PDF, slides, Word doc, image, spreadsheet, or audio recording." };
}

const MAX_PDF_VISION_BYTES = 25 * 1024 * 1024;
const PDF_VISION_PROMPT =
  "This PDF's text layer was empty or sparse — it's likely a scan, a photo, or an image-heavy " +
  "one-pager. Read it visually: transcribe all legible text verbatim (preserve headings, tables, " +
  "lists), and briefly describe any diagrams, plans, or photos. Be faithful and literal — only " +
  "report what is actually visible. Respond in the language of the document.";

async function extractPdf(buf: Buffer): Promise<string> {
  // Text-first: pdf-parse v2 exports a PDFParse class (not the old default fn).
  const { createRequire } = (await import("module")) as any;
  const req = createRequire(import.meta.url);
  const { PDFParse } = req("pdf-parse");
  const parser = new PDFParse(new Uint8Array(buf));
  try {
    await parser.load();
    const result = await parser.getText();
    const pages: any[] = result.pages || [];
    const pageCount = pages.length || 1;
    const text = pages.map((p: any) => p.text).join("\n\n").trim();

    // Hybrid: vision-describe the raster images embedded in the PDF (charts,
    // photos, figures, maps) so the visuals become grounding context the text
    // layer misses. Best-effort; never blocks the text capture. A scanned page
    // is itself one big embedded image, so this also OCRs scans.
    let visuals = "";
    try {
      visuals = await describePdfMedia(parser);
    } catch (e: any) {
      console.error("[fileExtract] PDF embedded-image vision failed:", e?.message || e);
    }

    // For empty/sparse text layers (scan / photo / image-only deck) where
    // pdf-parse gets nothing AND no embedded rasters were found, fall back to a
    // whole-PDF vision pass.
    const thin = text.length < Math.max(250, pageCount * 100);
    let base = text;
    if (thin && !visuals) {
      const visioned = await pdfVisionFallback(buf).catch((e) => {
        console.error("[fileExtract] PDF vision fallback failed:", e?.message || e);
        return "";
      });
      if (visioned.trim()) {
        base = text ? `${text}\n\n[Vision pass over scanned/visual pages]\n${visioned}` : visioned;
      } else if (!text) {
        base = "[No selectable text in this PDF — it may be a scan. Describe it in chat or upload a photo of the key page.]";
      }
    }

    return visuals ? `${base}\n\n---\n\n## Embedded visuals\n\n${visuals}` : base;
  } finally {
    try { await (parser as any).destroy?.(); } catch { /* ignore teardown errors */ }
  }
}

/**
 * Describe the raster images embedded in a PDF (cover art, charts, figures,
 * maps) via vision, so they add grounding context the text layer misses. Uses
 * pdf-parse's getImage (PNG buffers). Caps the count + skips tiny/oversize
 * images to bound cost; best-effort, a failed image is skipped. Limited to the
 * first pages so a huge PDF can't hang extraction.
 */
async function describePdfMedia(parser: any, max = 6, firstPages = 25): Promise<string> {
  const result = await parser.getImage({ imageBuffer: true, imageDataUrl: false, imageThreshold: 64, first: firstPages });
  const out: string[] = [];
  let done = 0;
  let skipped = 0;
  for (const page of result?.pages || []) {
    for (const img of page?.images || []) {
      const data: Uint8Array | undefined = img?.data;
      if (!data || !data.length) continue;
      const imgBuf = Buffer.from(data);
      if (imgBuf.length < 3000 || imgBuf.length > MAX_IMAGE_BYTES) { skipped++; continue; }
      if (done >= max) { skipped++; continue; }
      try {
        const desc = await describeImageBuffer(imgBuf, "image/png");
        if (desc) { out.push(`### Page ${page.pageNumber}${img.name ? ` — ${img.name}` : ""}\n\n${desc}`); done++; }
      } catch { skipped++; }
    }
  }
  if (skipped > 0 && done > 0) out.push(`_(+${skipped} more embedded image(s) not described)_`);
  return out.join("\n\n");
}

// Send the whole PDF to a vision-capable model via the Responses API (the same
// endpoint openaiClient uses). The model renders the pages internally, so we
// avoid a heavy local PDF→image render dependency. Best-effort: the caller
// treats any throw / empty return as "no vision available" and keeps the text.
async function pdfVisionFallback(buf: Buffer): Promise<string> {
  if (buf.length > MAX_PDF_VISION_BYTES) return "";
  const dataUrl = `data:application/pdf;base64,${buf.toString("base64")}`;
  const resp: any = await openai.responses.create({
    model: VISION_MODEL,
    max_output_tokens: 4096,
    input: [{
      role: "user",
      content: [
        { type: "input_text", text: PDF_VISION_PROMPT },
        { type: "input_file", filename: "document.pdf", file_data: dataUrl },
      ],
    }],
  } as any);
  // Pull text out of the Responses output (mirrors openaiClient's extractor).
  const out: any[] = resp?.output || [];
  return out
    .filter((i: any) => i.type === "message")
    .flatMap((i: any) => i.content || [])
    .filter((p: any) => p.type === "output_text")
    .map((p: any) => p.text)
    .join("")
    .trim();
}

// .pptx = a zip of per-slide XML. Slide text lives in <a:t> runs inside
// ppt/slides/slideN.xml; speaker notes in ppt/notesSlides/notesSlideN.xml.
// Hybrid: exact slide text + vision over the embedded images (diagrams, charts,
// photos). Vector/SmartArt diagrams aren't rasters, so they aren't captured.
async function extractPptx(buf: Buffer): Promise<string> {
  const JSZip: any = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buf);
  const slideNum = (name: string): number => {
    const m = name.match(/slide(\d+)\.xml$/);
    return m ? parseInt(m[1], 10) : 0;
  };
  const drawingText = (xml: string): string =>
    (xml.match(/<a:t>([\s\S]*?)<\/a:t>/g) || [])
      .map(r => r.replace(/<a:t>([\s\S]*?)<\/a:t>/, "$1"))
      .map(decodeXmlEntities)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  const slideFiles = Object.keys(zip.files)
    .filter((n: string) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a: string, b: string) => slideNum(a) - slideNum(b));

  const out: string[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const n = slideNum(slideFiles[i]);
    const text = drawingText(await zip.files[slideFiles[i]].async("string"));
    const notesFile = zip.files[`ppt/notesSlides/notesSlide${n}.xml`];
    const notes = notesFile ? drawingText(await notesFile.async("string")) : "";
    if (!text && !notes) continue;
    out.push(`## Slide ${i + 1}\n\n${text || "_(no text)_"}${notes ? `\n\n_Notes:_ ${notes}` : ""}`);
  }
  const slideText = out.join("\n\n").trim();

  let visuals = "";
  try {
    visuals = await describePptxMedia(zip);
  } catch (e: any) {
    console.error("[fileExtract] PPTX embedded-image vision failed:", e?.message || e);
  }
  return visuals ? `${slideText}\n\n---\n\n## Embedded visuals\n\n${visuals}` : slideText;
}

// Describe the images embedded in a .pptx (ppt/media/*) — diagrams, charts,
// photos baked into the slides. Capped + best-effort like the PDF path.
async function describePptxMedia(zip: any, max = 6): Promise<string> {
  const names = Object.keys(zip.files)
    .filter((n: string) => /^ppt\/media\/.*\.(png|jpe?g|gif|webp)$/i.test(n))
    .sort();
  const out: string[] = [];
  let done = 0;
  for (const n of names) {
    if (done >= max) { out.push(`_(+${names.length - done} more embedded image(s) not described)_`); break; }
    try {
      const imgBuf: Buffer = await zip.files[n].async("nodebuffer");
      if (imgBuf.length < 3000 || imgBuf.length > MAX_IMAGE_BYTES) continue;
      const ext = (n.split(".").pop() || "").toLowerCase();
      const mt = imageMediaType(ext);
      if (!mt) continue;
      const desc = await describeImageBuffer(imgBuf, mt);
      if (desc) { out.push(`### ${n.split("/").pop()}\n\n${desc}`); done++; }
    } catch { /* skip this image */ }
  }
  return out.join("\n\n");
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

/**
 * A picture inside a Word file comes out as its bytes in base64: tens of
 * thousands of characters nobody can read, sent to the model on every call and
 * counted against each file's room. What a picture shows is described elsewhere.
 */
export const dropInlineImages = (text: string): string => text.replace(/!\[[^\]]*\]\(data:[^)]*\)/g, "");

async function extractDocx(buf: Buffer): Promise<string> {
  const mammoth: any = await import("mammoth");
  // Prefer markdown (keeps headings/lists); fall back to raw text.
  try {
    const r = await mammoth.convertToMarkdown({ buffer: buf });
    const text = dropInlineImages(r?.value ?? "");
    if (text.trim()) return text;
  } catch { /* fall through */ }
  const r = await mammoth.extractRawText({ buffer: buf });
  return r.value;
}

async function extractXlsx(buf: Buffer): Promise<string> {
  // The namespace under ESM, the module itself under CJS — both carry Workbook somewhere.
  const mod: any = await import("exceljs");
  const ExcelJS: any = mod.Workbook ? mod : mod.default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const MAX_ROWS = 500, MAX_COLS = 30;
  const out: string[] = [];
  wb.eachSheet((sheet: any) => {
    out.push(`## Sheet: ${sheet.name}`);
    let rowCount = 0;
    sheet.eachRow({ includeEmpty: false }, (row: any) => {
      if (rowCount++ >= MAX_ROWS) return;
      const cells: string[] = [];
      for (let c = 1; c <= Math.min(sheet.columnCount || MAX_COLS, MAX_COLS); c++) {
        const v = row.getCell(c).value as any;
        cells.push(cellToText(v));
      }
      out.push(cells.join(" | "));
    });
    if ((sheet.rowCount || 0) > MAX_ROWS) out.push(`(…truncated at ${MAX_ROWS} rows)`);
  });
  return out.join("\n");
}

function cellToText(v: any): string {
  if (v == null) return "";
  if (typeof v === "object") {
    if ("text" in v) return String(v.text);                 // hyperlink / richtext
    if ("result" in v) return String(v.result);             // formula result
    if ("richText" in v) return v.richText.map((t: any) => t.text).join("");
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v);
}

// Shared vision call — send an image buffer to the vision model and return a
// faithful transcription/description. Reused by direct image uploads + the
// embedded-image describers (PDF / PPTX). Throws on API error.
async function describeImageBuffer(buf: Buffer, mediaType: string, prompt = IMAGE_PROMPT): Promise<string> {
  const dataUrl = `data:${mediaType};base64,${buf.toString("base64")}`;
  const resp = await openai.chat.completions.create({
    model: VISION_MODEL,
    max_completion_tokens: 4096, // headroom: gpt-5.2 spends some budget on reasoning
    messages: [{
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: dataUrl } } as any,
      ] as any,
    }],
  });
  return resp.choices[0]?.message?.content?.toString().trim() || "";
}

async function extractImage(buf: Buffer, ext: string, mime: string, lang: "pt" | "en" = "pt"): Promise<ExtractResult> {
  if (buf.length > MAX_IMAGE_BYTES) {
    return { ok: false, reason: "That image is too large to read.", fix: "Re-export it under 18MB (a phone photo is usually fine)." };
  }
  let imgBuf = buf;
  let mediaType = imageMediaType(ext);

  // iPhone photos default to HEIC/HEIF, which vision models don't accept —
  // convert to JPEG first (pure-JS, no native libs). Best-effort: a convert
  // failure returns an actionable fix rather than a broken upload.
  const isHeic = ext === "heic" || ext === "heif" || mime.includes("heic") || mime.includes("heif");
  if (isHeic) {
    try {
      const heicConvert: any = (await import("heic-convert")).default;
      const out = await heicConvert({ buffer: imgBuf, format: "JPEG", quality: 0.9 });
      imgBuf = Buffer.from(out);
      mediaType = "image/jpeg";
    } catch (e: any) {
      console.error("[fileExtract] HEIC convert failed:", e?.message || e);
      return { ok: false, reason: "Couldn't read that HEIC photo.", fix: "On iPhone set Camera → Formats → Most Compatible, or share it as JPG." };
    }
  }

  if (!mediaType && mime.startsWith("image/") && !isHeic) mediaType = mime;
  if (!mediaType) {
    return { ok: false, reason: `Can't read .${ext} images.`, fix: "Convert to PNG or JPG and re-upload." };
  }
  const { text, caption } = splitCaption(await describeImageBuffer(imgBuf, mediaType, IMAGE_PROMPT + captionRule(lang)));
  return { ok: true, kind: "image", text: text || "[Image uploaded — no readable content detected.]", ...(caption ? { caption } : {}) };
}

/** A caption for a photo already stored — the backfill for uploads from before captions existed. */
export async function captionImage(buf: Buffer, filename: string, mimeType: string | undefined, lang: "pt" | "en"): Promise<string | null> {
  const r = await extractImage(buf, extOf(filename), (mimeType || "").toLowerCase(), lang);
  return r.ok ? r.caption ?? null : null;
}

async function extractAudio(buf: Buffer, filename: string, ext: string): Promise<ExtractResult> {
  const r = await transcribeAudio(buf, ext);
  if (!r.ok) return r;
  // Document-grounding context wants the filename header; an empty transcript
  // is annotated so the agent knows audio came through but had no speech.
  return { ok: true, kind: "audio", text: r.text ? `[Transcription of ${filename}]\n${r.text}` : "[Audio uploaded — no speech detected.]" };
}

/**
 * Transcribe an audio buffer to RAW text (no filename header, no placeholder).
 * Shared by the document upload path (extractAudio) and the voice-note input
 * route, which drops the raw transcript straight into the chat composer for the
 * user to review before sending. `lang` is an optional ISO-639-1 hint
 * (e.g. "pt") that nudges the model toward the right language.
 */
export async function transcribeAudio(
  buf: Buffer,
  ext: string,
  lang?: string,
): Promise<{ ok: true; text: string } | { ok: false; reason: string; fix?: string }> {
  if (buf.length > MAX_AUDIO_BYTES) {
    return { ok: false, reason: "That recording is too long to transcribe.", fix: "Send a clip under ~20MB, or split it into parts." };
  }
  // Pass the real extension so the transcription endpoint detects the format.
  const file = await toFile(buf, `audio.${ext || "mp3"}`);
  const resp = await openai.audio.transcriptions.create({
    file,
    model: TRANSCRIBE_MODEL,
    ...(lang ? { language: lang } : {}),
  });
  return { ok: true, text: (resp as any).text?.trim() || "" };
}

/**
 * Convenience wrapper for the disk path: read the saved file and extract.
 * Used by saveAndParseUpload. Returns a plain string (extracted text, or a
 * human-readable fallback for unsupported / failed files) so existing callers
 * that feed the agent a string keep working.
 */
export async function extractFromPath(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return extractToString(buf, path.basename(filePath));
}

export async function extractToString(buf: Buffer, filename: string, mimeType?: string): Promise<string> {
  try {
    const r = await extractUpload(buf, { filename, mimeType });
    if (r.ok) return r.text;
    return `[Couldn't read ${filename}: ${r.reason}${r.fix ? ` ${r.fix}` : ""}]`;
  } catch (e: any) {
    console.error(`[fileExtract] ${filename} failed:`, e?.message || e);
    return `[Couldn't read ${filename} — it may be corrupt or in an unexpected format. Tell me what's in it and we'll keep going.]`;
  }
}
