# Serah terima Pemesanan Sprint 1

Alur pembeli mencakup link PO, Google sign-in, pemilihan merch, checkout, bukti transfer, pelacakan pesanan, dan perubahan ukuran. Pesanan yang sama dipakai sepanjang alur. Status ditampilkan dari data yang sudah disimpan di PostgreSQL.

## Kontrak antarmodul

- **PO dan bidang.** Link publik memakai `PreOrder.publicSlug`. Checkout mengambil produk, paket, bidang, metode pembayaran, dan tenggat dari PO yang sama. Satu pembeli memiliki satu pesanan per PO. Pesanan yang sudah tersimpan tetap bisa dibuka lewat link PO setelah PO ditutup.
- **Verifikasi PIC.** Ambil bukti aktif dari `GET /api/orders/[orderId]/payment-proof` dengan sesi PIC pemilik PO. Saat memproses bukti, cocokkan `Order.proofUploadedAt` dengan bukti yang sedang diperiksa. Simpan `PAID` atau `REJECTED`, alasan penolakan bila perlu, dan baris `OrderStatusHistory` dalam satu transaksi. Bukti disimpan di `MERCHEE_PAYMENT_PROOF_DIR/<orderId>/`. Deployment memerlukan volume privat yang persisten dan bisa dibaca semua instance yang melayani endpoint.
- **Rekap dan vendor.** Kelompokkan `OrderItem` menurut produk dan kombinasi `selectedOptions`, lalu jumlahkan `quantity` dari barang paket dan satuan. Sertakan pesanan belum bayar. Ambil varian terbaru dari baris yang sama dan waktu perubahan dari `Order.optionsUpdatedAt`. Nilai tagihan pesanan berasal dari `Order.totalAmount`.
- **Produksi dan distribusi.** Simpan perubahan `Order.status` dan riwayatnya bersamaan. Estimasi ditampilkan jika semua barang pesanan merujuk ke satu `VendorOrder` berstatus `SENT` pada PO yang sama. Jadwal dan lokasi berasal dari `PreOrder`, kontak dari `Subsection` pesanan. Saat klaim, simpan `PICKED_UP`, `claimed`, `claimedAt`, dan riwayat untuk pesanan tersebut.

## Integrasi yang masih menunggu tim

- Endpoint penutupan PO, antrean dan keputusan verifikasi PIC, rekap dan ekspor, pengiriman vendor, produksi, serta klaim distribusi masih berupa stub pada branch ini. Tes buyer memakai record fixture untuk hasil yang seharusnya ditulis modul-modul tersebut. Ulangi alur dari dashboard PIC dan HR setelah endpoint persisten tersedia.
- Tabel ukuran memerlukan data produk. Estimasi untuk pesanan multi-vendor dan identitas orang yang benar-benar mengambil memerlukan keputusan sumber data. Halaman saat ini menampilkan HR yang ditugaskan serta waktu klaim yang tercatat.
- Perubahan ukuran berlaku untuk seluruh unit dalam baris yang dipilih ketika pesanan lunas, PO terbuka, dan tenggat belum lewat. Aturan bila PO ditutup lebih awal perlu disepakati sebelum memperbolehkan edit setelah penutupan.

## Verifikasi lokal

Gunakan server Merchee dan PostgreSQL lokal. Jalankan dari root repo dengan Node 24.

```powershell
$env:MERCHEE_TEST_URL = 'http://localhost:3000'
$env:MERCHEE_PAYMENT_PROOF_DIR = Join-Path $env:LOCALAPPDATA 'Merchee/payment-proofs'
node --env-file=.env tests/buyer-ordering.integration.mjs
```

Samakan direktori bukti pada proses tes dan server. Sebelum menjalankan perintah, isi `MERCHEE_PLAYWRIGHT_ENTRY` dengan path absolut modul Playwright yang sudah terpasang untuk mengaktifkan tes Chrome. `MERCHEE_SCREENSHOT_DIR` opsional untuk menyimpan tangkapan layar. Tes memakai data terisolasi di PostgreSQL lokal dan membersihkan record serta file yang dibuatnya.

Untuk smoke test manual, buat PO uji dengan barang bervarian dan kontak HR. Masuk dari link PO, beli dua ukuran barang yang sama, lalu cocokkan ringkasan sebelum dan sesudah checkout. Uji unggah bukti setelah tenggat, keputusan PIC, perubahan ukuran saat PO terbuka, dan klaim setelah jadwal terisi dengan skenario uji yang sesuai. Verifikasi Google interaktif tetap memakai akun Google yang diizinkan untuk aplikasi lokal.
