export type GeneratedImage = {
  bytes: Uint8Array;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  extension: "jpg" | "png" | "webp";
};

export type GeneratedImageParse =
  | { ok: true; value: GeneratedImage }
  | { ok: false; error: string };

const MAX_GENERATED_IMAGE_BYTES = 16 * 1024 * 1024;

function hasPngSignature(bytes: Uint8Array) {
  return bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
}

function hasJpegSignature(bytes: Uint8Array) {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
}

function hasWebpSignature(bytes: Uint8Array) {
  return bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
}

export function decodeGeneratedImageDataUrl(
  dataUrl: unknown,
): GeneratedImageParse {
  if (typeof dataUrl !== "string") {
    return { ok: false, error: "No image returned from AI" };
  }
  const match = dataUrl.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i,
  );
  if (!match) {
    return { ok: false, error: "AI returned an unsupported image encoding" };
  }

  const requestedType = match[1].toLowerCase() === "image/jpg"
    ? "image/jpeg"
    : match[1].toLowerCase();
  const extension = requestedType === "image/jpeg"
    ? "jpg"
    : requestedType.slice("image/".length);
  const encoded = match[2];
  if (encoded.length > Math.ceil(MAX_GENERATED_IMAGE_BYTES / 3) * 4) {
    return { ok: false, error: "AI image exceeds the 16 MB limit" };
  }

  try {
    const binary = atob(encoded);
    if (binary.length === 0 || binary.length > MAX_GENERATED_IMAGE_BYTES) {
      return {
        ok: false,
        error: "AI image is empty or exceeds the 16 MB limit",
      };
    }
    const bytes = Uint8Array.from(
      binary,
      (character) => character.charCodeAt(0),
    );
    const signatureMatches = requestedType === "image/png"
      ? hasPngSignature(bytes)
      : requestedType === "image/jpeg"
      ? hasJpegSignature(bytes)
      : hasWebpSignature(bytes);
    if (!signatureMatches) {
      return {
        ok: false,
        error: "AI image bytes do not match the declared format",
      };
    }

    return {
      ok: true,
      value: {
        bytes,
        contentType: requestedType as GeneratedImage["contentType"],
        extension: extension as GeneratedImage["extension"],
      },
    };
  } catch {
    return { ok: false, error: "AI returned invalid base64 image data" };
  }
}
