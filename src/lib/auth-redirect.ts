export type Role = "PIC" | "BUYER" | "HR_BIDANG" | "VENDOR";

export const DEFAULT_AFTER_LOGIN = "/pilih-peran";

// Hanya izinkan path internal
export function safeCallback(raw: string | null | undefined) {
  return raw && raw.startsWith("/") && !raw.startsWith("//")
    ? raw
    : DEFAULT_AFTER_LOGIN;
}

// Peran dari link asal
export function roleFromDestination(path: string): Role | null {
  if (path.startsWith("/po/")) return "BUYER"; // datang dari link PO
  if (path.startsWith("/vendor/undangan/")) return "VENDOR"; // link undangan vendor
  return null; // tanpa link: pengguna memilih sendiri di /pilih-peran
}

// Simpan peran ke akun. Satu akun boleh punya lebih dari satu peran.
export async function addRole(role: Role) {
  const res = await fetch("/api/me/roles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message ?? "Gagal menyimpan peran.");
  }
}
