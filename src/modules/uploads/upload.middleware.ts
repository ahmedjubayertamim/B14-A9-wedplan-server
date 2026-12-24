import multer from "multer";
import type { RequestHandler } from "express";

export const MAX_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024;

const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: MAX_IMAGE_UPLOAD_BYTES,
    files: 1,
    fields: 0,
    parts: 2,
  },

  fileFilter: (_req, file, callback) => {
    callback(null, allowedMimeTypes.has(file.mimetype));
  },
});

export const uploadSingleImage: RequestHandler = (
  req,
  res,
  next
) => {
  upload.single("image")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      res.status(
        error.code === "LIMIT_FILE_SIZE" ? 413 : 400
      ).json({
        success: false,
        error: {
          code: error.code,
          message:
            error.code === "LIMIT_FILE_SIZE"
              ? "Image must not exceed 4 MB."
              : "Invalid image upload.",
        },
      });

      return;
    }

    if (error) {
      next(error);
      return;
    }

    if (!req.file) {
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_IMAGE",
          message: "Please upload a JPG, PNG or WebP image.",
        },
      });

      return;
    }

    next();
  });
};