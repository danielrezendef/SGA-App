/** Lado (px) da foto de perfil já recortada em quadrado pelo navegador. */
export const PROFILE_PHOTO_DIMENSION = 320;
/**
 * Limite da foto já reduzida. Em base64 ela precisa caber na coluna
 * `users.profilePhoto` (TEXT, 65.535 bytes): 45.000 bytes viram ~60.000 caracteres.
 */
export const PROFILE_PHOTO_MAX_BYTES = 45_000;
export const PROFILE_PHOTO_PREFIX = "data:image/jpeg;base64,";
export const PROFILE_PHOTO_MAX_BASE64 = Math.ceil(PROFILE_PHOTO_MAX_BYTES / 3) * 4;
