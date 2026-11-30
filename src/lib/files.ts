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
