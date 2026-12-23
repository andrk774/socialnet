import { ApiError, upload } from "./api.js";
import { translate } from "./i18n.js";

export const documentAccept = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.epub,.djvu,.rtf,.txt,.md,.csv,.zip,.rar,.7z,.gz,.gif";
export const attachmentAccept = documentAccept + ",.jpg,.jpeg,.png,image/jpeg,image/png";
export const photoUploaded = "sn-library-photo-uploaded";

// Only select an endpoint here. The server still checks the actual contents.
// GIFs chosen as files stay documents so that animation is preserved.
export function isPhotoFile(file: File) {
  return /\.(jpe?g|png)$/i.test(file.name) || /^image\/(jpeg|png)$/i.test(file.type);
}

export async function uploadAttachment<T>(
  kind: "photo" | "document", file: File, options: { message?: boolean; signal?: AbortSignal } = {}
) {
  const photo = kind === "photo";
  try {
    const saved = await upload<T>(photo ? "/media" : "/documents", file,
      photo && options.message ? { purpose: "message" } : {}, options.signal);
    if (photo && !options.message) window.dispatchEvent(new Event(photoUploaded));
    return saved;
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (photo && err.status === 413)
      throw new ApiError(413, err.code, translate("upload.photoSize"));
    if (err.status === 415 || (photo && err.code === "bad_image")) {
      const key = photo ? "upload.invalidPhoto" : isPhotoFile(file) ? "upload.usePhotos" : "upload.invalidDocument";
      throw new ApiError(err.status, err.code, translate(key, { name: file.name }));
    }
    throw err;
  }
}
