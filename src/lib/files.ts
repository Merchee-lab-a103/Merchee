/** Bukti/berkas bisa gambar atau PDF; ditebak dari nama file atau URL. */
export const isImageFile = (name: string) =>
  /\.(jpe?g|png|webp|gif|heic)$/i.test(name);

export const isLegacyUpload = (url: string | null | undefined) =>
  Boolean(url?.startsWith("https://storage.merchee.id/uploads/"));

/** Unduh lewat link supaya nama file dari Content-Disposition terpakai. */
export function downloadUrl(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = "";
  a.click();
}

/** Simpan file yang sudah diterima (mis. hasil POST) dengan nama tertentu. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Perkecil foto JPG/PNG yang sisi terpanjangnya > `maxSide` sebelum diunggah,
 * dengan format tetap sama. Foto kecil, format lain (GIF, WebP), atau kalau
 * browser gagal memproses: berkas asli dikembalikan apa adanya.
 */
export async function shrinkImage(file: File, maxSide = 1600): Promise<File> {
  if (file.type !== "image/jpeg" && file.type !== "image/png") return file;
  try {
    // Orientasi EXIF (foto HP) ikut diterapkan.
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = maxSide / Math.max(bitmap.width, bitmap.height);
    if (scale >= 1) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, file.type, 0.85),
    );
    return blob && blob.size < file.size
      ? new File([blob], file.name, { type: file.type })
      : file;
  } catch {
    return file;
  }
}
