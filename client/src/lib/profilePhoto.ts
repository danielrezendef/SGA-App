import {
  PROFILE_PHOTO_DIMENSION,
  PROFILE_PHOTO_MAX_BASE64,
  PROFILE_PHOTO_PREFIX,
} from "@shared/profilePhoto";

/** Recorta o centro da imagem em quadrado, reduz e devolve o JPEG em base64. */
export async function prepareProfilePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error("Não foi possível ler a imagem. Use uma foto JPG, PNG ou WEBP.");
    }
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error("Não foi possível ler a imagem. Use uma foto JPG, PNG ou WEBP.");

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = PROFILE_PHOTO_DIMENSION;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível processar a imagem.");
    // JPEG não tem transparência: sem o fundo, um PNG transparente ficaria preto.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height
    );

    for (const quality of [0.88, 0.75, 0.6, 0.4, 0.2]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (!data.startsWith(PROFILE_PHOTO_PREFIX)) break;
      const base64 = data.slice(PROFILE_PHOTO_PREFIX.length);
      if (base64.length <= PROFILE_PHOTO_MAX_BASE64) return base64;
    }
    throw new Error("Não foi possível processar a imagem.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
