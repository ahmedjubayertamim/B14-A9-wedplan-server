import type { RequestHandler } from "express";
import { fileTypeFromBuffer } from "file-type";
import { uploadImageToImgBB } from "./upload.service.js";

const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const uploadImage: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!req.file) {
      res.status(400).json({
        success: false,
        error: {
          code: "IMAGE_REQUIRED",
          message: "An image file is required.",
        },
      });

      return;
    }

    const detectedType = await fileTypeFromBuffer(
      req.file.buffer
    );

    if (
      !detectedType ||
      !allowedMimeTypes.has(detectedType.mime) ||
      detectedType.mime !== req.file.mimetype
    ) {
      res.status(415).json({
        success: false,
        error: {
          code: "UNSUPPORTED_IMAGE",
          message: "Invalid or unsupported image format.",
        },
      });

      return;
    }

    const image = await uploadImageToImgBB(
      req.file.buffer
    );

    res.status(201).json({
      success: true,
      message: "Image uploaded successfully.",
      data: image,
    });
  } catch (error) {
    next(error);
  }
};