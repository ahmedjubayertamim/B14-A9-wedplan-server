import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "../../config/env.js";

const imageResponseSchema = z.object({
  success: z.literal(true),

  data: z.object({
    id: z.string(),
    url: z.string().url(),
    display_url: z.string().url(),
  }),
});

export const uploadImageToImgBB = async (
  buffer: Buffer
) => {
  if (!env.IMGBB_API_KEY?.trim()) {
    throw new Error("ImgBB API key is not configured.");
  }

  const formData = new FormData();

  formData.append("key", env.IMGBB_API_KEY);
  formData.append("image", buffer.toString("base64"));
  formData.append("name", `wedplan-${randomUUID()}`);

  const response = await fetch(
    "https://api.imgbb.com/1/upload",
    {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(20000),
    }
  );

  if (!response.ok) {
    throw new Error("Image hosting service upload failed.");
  }

  const result = imageResponseSchema.safeParse(
    await response.json()
  );

  if (!result.success) {
    throw new Error("Invalid image hosting response.");
  }

  return {
    id: result.data.data.id,
    url: result.data.data.url,
    displayUrl: result.data.data.display_url,
  };
};