import { toast } from "@/components/ui/toast";

/** Toast saat perubahan gagal disimpan, dengan tombol Coba lagi. */
export function toastSaveFailed(retry: () => void) {
  toast.add({
    title: "Gagal menyimpan",
    description: "Perubahan terakhir belum tersimpan.",
    type: "error",
    actionProps: { children: "Coba lagi", onClick: retry },
  });
}
