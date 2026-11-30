import sharp from "sharp";

const maxInputPixels = 25_000_000;
const allowedFormats: Record<string, string> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function preparePhotoFiles(
  files: Express.Multer.File[],
): Promise<Buffer[]> {
  const prepared: Buffer[] = [];
  for (const file of files) {
    const image = sharp(file.buffer, {
      failOn: "error",
      limitInputPixels: maxInputPixels,
    });
    const metadata = await image.metadata();
    if (
      !metadata.format ||
      allowedFormats[file.mimetype] !== metadata.format ||
      (metadata.pages ?? 1) > 1
    ) {
      throw new Error("Each file must be a valid, non-animated JPEG, PNG, or WebP image.");
    }

    prepared.push(
      await sharp(file.buffer, {
        failOn: "error",
        limitInputPixels: maxInputPixels,
      })
        .rotate()
        .webp({ quality: 85 })
        .toBuffer(),
    );
  }
  return prepared;
}
