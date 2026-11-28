import { toast } from "@/components/ui/toast";

// Hanya satu toast gagal simpan yang tampil; gagal berikutnya menggantikannya.
let current: string | undefined;

/** Toast saat perubahan gagal disimpan, dengan tombol Coba lagi. */
export function toastSaveFailed(retry: () => void) {
  if (current) toast.close(current);
  const id = toast.add({
    title: "Gagal menyimpan.",
    description: "Perubahan terakhir belum tersimpan.",
    type: "error",
    actionProps: {
      children: "Coba lagi",
      // Toast.Action tidak menutup toast sendiri, jadi ditutup dulu baru coba lagi.
      onClick: () => {
        toast.close(id);
        retry();
      },
    },
  });
  current = id;
}
