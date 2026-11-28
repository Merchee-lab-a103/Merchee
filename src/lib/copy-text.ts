import { toast } from "@/components/ui/toast";

/** Salin teks ke clipboard lalu tampilkan toast hasilnya. */
export async function copyText(text: string, successTitle: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.add({ title: successTitle, type: "success" });
  } catch {
    toast.add({ title: "Gagal menyalin. Coba lagi.", type: "error" });
  }
}
