import path from "path";

export type ResourceFileCategory =
  | "pdf"
  | "word"
  | "powerpoint"
  | "excel"
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "other";

/**
 * Safely detects and repairs classic UTF-8-decoded-as-Latin-1 mojibake
 * (such as Multer/Busboy decoding Persian UTF-8 filenames using ISO-8859-1).
 *
 * Safeguards against corruption & double-decoding:
 * 1. If the input already contains any code point > 0xFF (e.g. valid Persian/Unicode),
 *    it is returned unchanged immediately.
 * 2. If the input is pure ASCII (all code points <= 0x7F), it is returned unchanged.
 * 3. Only decodes if the byte sequence contains valid UTF-8 multi-byte lead/continuation pairs,
 *    decodes without replacement characters (U+FFFD), round-trips back identically to latin1,
 *    and yields real Unicode script characters (such as Persian/Arabic/non-ASCII letters).
 */
export function repairMojibakeFilename(raw?: string | null): string {
  if (raw === null || raw === undefined) return "";
  const input = String(raw);
  if (!input) return "";

  let hasHighLatin1 = false;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    // Already contains genuine Unicode above Latin-1 (e.g. Persian U+0600-U+06FF) -> never touch
    if (code > 0xff) {
      return input;
    }
    if (code >= 0x80) {
      hasHighLatin1 = true;
    }
  }

  // Pure ASCII -> return as-is
  if (!hasHighLatin1) {
    return input;
  }

  // Check for UTF-8 multi-byte sequence signatures (2-, 3-, or 4-byte UTF-8 interpreted as Latin-1)
  const hasUtf8SequencePattern = /[\u00C2-\u00F4][\u0080-\u00BF]/.test(input);
  if (!hasUtf8SequencePattern) {
    return input;
  }

  try {
    const decoded = Buffer.from(input, "latin1").toString("utf8");
    if (!decoded || decoded === input || decoded.includes("\uFFFD")) {
      return input;
    }

    // Verify exact round-trip reversibility (proves input was exact UTF-8 byte sequence stored as latin1)
    const roundTripped = Buffer.from(decoded, "utf8").toString("latin1");
    if (roundTripped !== input) {
      return input;
    }

    // Ensure decoded result contains meaningful non-control Unicode characters (letters/digits/marks)
    if (!/[\p{L}\p{N}]/u.test(decoded)) {
      return input;
    }

    return decoded;
  } catch {
    return input;
  }
}

/**
 * Normalizes an uploaded original filename from Multer/Busboy into clean UTF-8:
 * - Repairs Latin-1 mojibake (preserving Persian, English, and mixed filenames)
 * - Strips path traversal segments and control characters
 * - Normalizes Unicode NFC form
 */
export function normalizeUploadedFilename(originalname?: string | null): string {
  const repaired = repairMojibakeFilename(originalname || "");
  const base = path.basename(repaired.replace(/\\/g, "/"));
  const cleaned = base
    .replace(/[\x00-\x1F\x7F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "file";
  try {
    return cleaned.normalize("NFC");
  } catch {
    return cleaned;
  }
}

/**
 * Classifies a resource into a normalized filter category using actual MIME type
 * and stored file extension first (never relying solely on the display filename).
 */
export function classifyResourceFileType(input: {
  mimeType?: string | null;
  storedName?: string | null;
  filePath?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  externalUrl?: string | null;
}): ResourceFileCategory {
  const mime = String(input.mimeType || "").toLowerCase().split(";")[0].trim();

  // 1. Authoritative MIME type checks
  if (mime === "application/pdf") return "pdf";
  if (
    mime === "application/msword" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "word";
  }
  if (
    mime === "application/vnd.ms-powerpoint" ||
    mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    return "powerpoint";
  }
  if (
    mime === "application/vnd.ms-excel" ||
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "text/csv"
  ) {
    return "excel";
  }
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (
    mime === "application/zip" ||
    mime === "application/x-zip-compressed" ||
    mime === "multipart/x-zip" ||
    mime === "application/x-rar-compressed" ||
    mime === "application/vnd.rar" ||
    mime === "application/x-7z-compressed" ||
    mime === "application/gzip"
  ) {
    // Distinguish Office OpenXML files that some browsers report as application/zip by checking extension
    const extHint = extractExt(input.storedName, input.filePath, input.fileName);
    if (extHint === ".docx" || extHint === ".doc") return "word";
    if (extHint === ".pptx" || extHint === ".ppt") return "powerpoint";
    if (extHint === ".xlsx" || extHint === ".xls") return "excel";
    return "archive";
  }

  // 2. Stored physical file extension (stored_name / file_path) before display name
  const ext = extractExt(input.storedName, input.filePath, input.fileName);
  if (ext === ".pdf") return "pdf";
  if (ext === ".doc" || ext === ".docx") return "word";
  if (ext === ".ppt" || ext === ".pptx") return "powerpoint";
  if (ext === ".xls" || ext === ".xlsx" || ext === ".csv") return "excel";
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"].includes(ext)) return "image";
  if ([".mp4", ".webm", ".mov", ".mkv", ".avi"].includes(ext)) return "video";
  if ([".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac"].includes(ext)) return "audio";
  if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(ext)) return "archive";

  // 3. Fallback to explicit stored file_type column
  const ft = String(input.fileType || "").toLowerCase().trim();
  if (ft === "pdf") return "pdf";
  if (ft === "doc" || ft === "docx" || ft === "word") return "word";
  if (ft === "ppt" || ft === "pptx" || ft === "slides" || ft === "powerpoint") return "powerpoint";
  if (ft === "xls" || ft === "xlsx" || ft === "excel" || ft === "csv") return "excel";
  if (ft === "image" || ft === "img" || ft === "jpg" || ft === "jpeg" || ft === "png" || ft === "webp") return "image";
  if (ft === "video" || ft === "mp4" || ft === "webm" || ft === "mov") return "video";
  if (ft === "audio" || ft === "mp3" || ft === "wav") return "audio";
  if (ft === "zip" || ft === "archive" || ft === "rar" || ft === "7z") return "archive";

  return "other";
}

function extractExt(...candidates: (string | null | undefined)[]): string {
  for (const c of candidates) {
    if (!c) continue;
    const clean = String(c).split("?")[0].split("#")[0].trim();
    const ext = path.extname(clean).toLowerCase();
    if (ext && ext.length <= 10) return ext;
  }
  return "";
}

/**
 * Builds an RFC 5987 + ASCII fallback Content-Disposition header so Persian,
 * English, and mixed filenames download accurately across all modern browsers.
 */
export function buildContentDispositionHeader(filename: string, disposition: "attachment" | "inline" = "attachment"): string {
  const safeUtf8 = normalizeUploadedFilename(filename);
  const ext = path.extname(safeUtf8).replace(/[^a-zA-Z0-9.]/g, "");
  const asciiBase = safeUtf8
    .slice(0, ext ? safeUtf8.length - ext.length : safeUtf8.length)
    .replace(/[^\x20-\x7E]/g, "_")
    .replace(/["\\;]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  const asciiFallback = `${asciiBase || "download"}${ext}`;
  const encodedUtf8 = encodeURIComponent(safeUtf8)
    .replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/\*/g, "%2A");

  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}
