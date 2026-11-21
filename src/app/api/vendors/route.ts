import { ok } from "@/lib/api-stub";

export async function GET() {
  return ok([
    { id: "vnd_01", name: "Konveksi Sinar Jaya", category: "Konveksi" },
    { id: "vnd_02", name: "Lanyard Print ID", category: "Percetakan" },
    { id: "vnd_03", name: "Stickerin", category: "Toko Online" },
    { id: "vnd_04", name: "Tumblr.co", category: "Toko Online" },
  ]);
}
