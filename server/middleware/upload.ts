import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { Request, Response, NextFunction, RequestHandler } from "express";
import { normalizeUploadedFilename } from "../utils/filenameUtils";

export const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || "uploads");

// Ensure upload directories exist
const SUBDIRS = ["media", "profiles", "assignments", "submissions", "corrected", "resources", "tickets"];
for (const sub of SUBDIRS) {
  const dir = path.join(UPLOAD_ROOT, sub);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Blocked dangerous executable / scriptable extensions
const BLOCKED_EXTENSIONS = new Set([
  ".exe", ".msi", ".php", ".phtml", ".php3", ".php4", ".php5", ".phps", ".phar",
  ".sh", ".bash", ".bat", ".cmd", ".com", ".js", ".mjs", ".cjs", ".vbs", ".ps1",
  ".py", ".rb", ".cgi", ".pl", ".jar", ".war", ".jsp", ".jspx", ".dll", ".so",
  ".bin", ".html", ".htm", ".xhtml", ".svg", ".svgz", ".htaccess"
]);

// Strict allowlist of educational file extensions -> accepted MIME types
const ALLOWED_EDUCATIONAL_FILES: Record<string, string[]> = {
  ".pdf": ["application/pdf"],
  ".doc": ["application/msword", "application/octet-stream"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/zip", "application/octet-stream"],
  ".ppt": ["application/vnd.ms-powerpoint", "application/octet-stream"],
  ".pptx": ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/zip", "application/octet-stream"],
  ".xls": ["application/vnd.ms-excel", "application/octet-stream"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/zip", "application/octet-stream"],
  ".zip": ["application/zip", "application/x-zip-compressed", "multipart/x-zip", "application/octet-stream"],
  ".txt": ["text/plain"],
  ".csv": ["text/csv", "text/plain", "application/vnd.ms-excel"],
  ".md": ["text/markdown", "text/plain"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"],
  ".webp": ["image/webp"],
  ".gif": ["image/gif"],
  ".mp3": ["audio/mpeg", "audio/mp3"],
  ".wav": ["audio/wav", "audio/x-wav", "audio/wave"],
  ".ogg": ["audio/ogg", "video/ogg"],
  ".m4a": ["audio/mp4", "audio/x-m4a"],
  ".mp4": ["video/mp4"],
  ".webm": ["video/webm", "audio/webm"],
  ".mov": ["video/quicktime"]
};

const ALLOWED_IMAGE_EXTENSIONS: Record<string, string[]> = {
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"],
  ".webp": ["image/webp"],
  ".gif": ["image/gif"]
};

function createStorage(subfolder: string) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dest = path.join(UPLOAD_ROOT, subfolder);
      if (!fs.existsSync(dest)) {
        fs.mkdirSync(dest, { recursive: true });
      }
      cb(null, dest);
    },
    filename: (_req, file, cb) => {
      file.originalname = normalizeUploadedFilename(file.originalname);
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, "");
      const randomHex = crypto.randomBytes(16).toString("hex");
      cb(null, `${randomHex}${ext}`);
    }
  });
}

function createStrictFilter(allowedMap: Record<string, string[]>, label: string) {
  return (_req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    file.originalname = normalizeUploadedFilename(file.originalname);
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = String(file.mimetype || "").toLowerCase().split(";")[0].trim();

    if (!ext || BLOCKED_EXTENSIONS.has(ext)) {
      return cb(new Error(`Invalid or prohibited file type (${ext || "unknown"}). Executable and script files are not allowed.`));
    }

    const allowedMimes = allowedMap[ext];
    if (!allowedMimes) {
      return cb(new Error(`Unsupported ${label} file format (${ext}). Allowed formats: ${Object.keys(allowedMap).join(", ")}.`));
    }

    if (mime && !allowedMimes.includes(mime)) {
      return cb(new Error(`File MIME type (${mime}) does not match extension (${ext}).`));
    }

    cb(null, true);
  };
}

const educationalFileFilter = createStrictFilter(ALLOWED_EDUCATIONAL_FILES, "educational");
const imageFileFilter = createStrictFilter(ALLOWED_IMAGE_EXTENSIONS, "image");

const maxSizeBytes = parseInt(process.env.MAX_FILE_SIZE || "15728640", 10); // 15MB default
const maxResourceSizeBytes = parseInt(process.env.MAX_RESOURCE_FILE_SIZE || "26214400", 10); // 25MB
const maxTicketSizeBytes = parseInt(process.env.MAX_TICKET_FILE_SIZE || "10485760", 10); // 10MB

export const uploadMedia = multer({
  storage: createStorage("media"),
  limits: { fileSize: maxSizeBytes },
  fileFilter: educationalFileFilter
});

export const uploadProfile = multer({
  storage: createStorage("profiles"),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: imageFileFilter
});

export const uploadSubmission = multer({
  storage: createStorage("submissions"),
  limits: { fileSize: maxSizeBytes },
  fileFilter: educationalFileFilter
});

export const uploadAssignmentFile = multer({
  storage: createStorage("assignments"),
  limits: { fileSize: maxResourceSizeBytes, files: 10 },
  fileFilter: educationalFileFilter
});

export const uploadResourceFile = multer({
  storage: createStorage("resources"),
  limits: { fileSize: maxResourceSizeBytes },
  fileFilter: educationalFileFilter
});

export const uploadCorrectedFile = multer({
  storage: createStorage("corrected"),
  limits: { fileSize: maxSizeBytes },
  fileFilter: educationalFileFilter
});

export const uploadTicketAttachment = multer({
  storage: createStorage("tickets"),
  limits: { fileSize: maxTicketSizeBytes },
  fileFilter: educationalFileFilter
});

/**
 * Wraps a multer middleware so file validation and size-limit errors return clean 400 JSON responses.
 */
export function handleUpload(multerMiddleware: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    multerMiddleware(req, res, (err: any) => {
      if (!err) {
        if (req.file) {
          req.file.originalname = normalizeUploadedFilename(req.file.originalname);
        }
        if (Array.isArray(req.files)) {
          for (const f of req.files) {
            f.originalname = normalizeUploadedFilename(f.originalname);
          }
        } else if (req.files && typeof req.files === "object") {
          for (const list of Object.values(req.files)) {
            if (Array.isArray(list)) {
              for (const f of list) {
                f.originalname = normalizeUploadedFilename(f.originalname);
              }
            }
          }
        }
        return next();
      }
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            success: false,
            error: {
              code: "FILE_TOO_LARGE",
              message: "Uploaded file exceeds the maximum allowed size limit."
            }
          });
        }
        if (err.code === "LIMIT_FILE_COUNT") {
          return res.status(400).json({
            success: false,
            error: {
              code: "TOO_MANY_FILES",
              message: "Too many files uploaded at once. Maximum 10 attachments allowed."
            }
          });
        }
        return res.status(400).json({
          success: false,
          error: {
            code: "UPLOAD_ERROR",
            message: err.message || "File upload failed."
          }
        });
      }

      return res.status(400).json({
        success: false,
        error: {
          code: "INVALID_FILE_TYPE",
          message: err.message || "Unsupported or invalid file uploaded."
        }
      });
    });
  };
}

/**
 * Safely deletes uploaded temporary/orphaned files from disk when a DB write fails.
 */
export function cleanupUploadedFiles(files?: Express.Multer.File | Express.Multer.File[] | null) {
  if (!files) return;
  const list = Array.isArray(files) ? files : [files];
  for (const f of list) {
    if (f?.path) {
      try {
        const resolved = path.resolve(f.path);
        if (resolved.startsWith(UPLOAD_ROOT + path.sep) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
      } catch {
        // Best-effort cleanup
      }
    }
  }
}

export function formatBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
