This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Demo publik

Buka `/login` dan pilih **Masuk sebagai PIC Demo** untuk melihat PO
**Merch Staff COMPFEST 18**, **Masuk sebagai Pembeli Demo** untuk membuka
katalog dan checkout, atau **Masuk sebagai Vendor Demo** untuk mencoba pesanan,
penawaran, dan ketersediaan. Klik **Keluar** untuk berpindah peran. Semua reviewer
berbagi data simulasi. Pesanan portal Vendor mempunyai fixture tersendiri.

### Menyiapkan instance demo

Gunakan proyek Compose `merchee-demo` dengan volume PostgreSQL baru, database
`merchee_demo`, bucket RustFS khusus demo, dan secret Better Auth tersendiri.
Mulai dari `.env.production.example`, lalu simpan konfigurasi demo di file
privat, misalnya `/etc/merchee/demo.env`. Set `MERCHEE_DEMO_ENABLED=true`,
`POSTGRES_DB=merchee_demo`, `POSTGRES_VOLUME=merchee-demo-postgres`,
`DATABASE_URL` ke database tersebut,
`MERCHEE_APP_PORT=3035`, `MERCHEE_IMAGE=merchee-demo`, dan
`NEXT_PUBLIC_APP_URL` ke origin HTTPS demo. Kosongkan kredensial Google.
Gunakan nama volume dan kredensial storage yang khusus untuk stack ini.

Bangun image aplikasi dengan origin yang sama dengan konfigurasi instance.
Arahkan proxy HTTPS ke `127.0.0.1:3035` dan gunakan alamat klien dari proxy
tepercaya untuk `X-Forwarded-For` agar pembatasan login berlaku per alamat.

```sh
docker build --target runner --build-arg NEXT_PUBLIC_APP_URL=https://demo.example.com -t merchee-demo:production .
docker build --target migrator -t merchee-demo:migrate-production .
docker volume create merchee-demo-postgres
dc_demo() { docker compose --env-file /etc/merchee/demo.env -p merchee-demo -f compose.production.yml "$@"; }
dc_demo run --rm seed-demo && dc_demo up -d app
```

Service `seed-demo` menunggu migrasi dan inisialisasi bucket selesai.
Seed ini membuat PO **COMPFEST 18 · Rekap** dan **COMPFEST 18 · Checkout** dari
`scripts/products.csv`, `scripts/divisions.csv`, dan `scripts/orders.csv`.
Buka PO Rekap dari dashboard PIC Demo atau masuk sebagai Pembeli Demo untuk
membuat pesanan baru di PO Checkout.
Perintah di atas memulai app setelah seed berhasil. Di lokal, siapkan
database `merchee_demo` dan storage privat, jalankan
`bunx --bun prisma migrate deploy --config prisma7.config.ts`, lalu
`bun run seed:demo` dengan `MERCHEE_DEMO_ENABLED=true`. Untuk storage lokal,
set `MERCHEE_PAYMENT_PROOF_DIR` ke direktori absolut khusus demo.

Seed ulang mempertahankan perubahan reviewer dan menambahkan fixture Vendor
yang belum ada. Untuk reset ketiga peran, tutup trafik dan jalankan
`bun run reset:demo /etc/merchee/demo.env` dari repo dengan file env demo aktif.
Reset membangun image aplikasi, seed, dan migrator dari checkout saat ini
sebelum menghentikan demo. Gunakan file env baru yang dicetak untuk perintah
Compose berikutnya. Reset menyimpan image, volume, dan bucket sebelumnya.
Untuk rollback, hentikan app demo,
aktifkan kembali database dengan file env sebelumnya, jalankan ulang
`storage-init` dengan file tersebut, lalu mulai kembali app dan worker demo
yang sebelumnya aktif. Jadwal kedua PO mengikuti tanggal di seed COMPFEST.

## Deploy produksi

Workflow **Build and deploy** menerbitkan tag `production` untuk aplikasi dan
`migrate-production` untuk migrator dari branch `main`. Compose memakai
kedua tag tersebut. Workflow juga menyimpan tag berbasis SHA untuk rollback.
Set variabel GitHub Environment
`NEXT_PUBLIC_APP_URL` ke origin HTTPS tanpa garis miring di akhir. Pakai origin
yang sama pada file env host dan daftarkan
`https://<host>/api/auth/callback/google` di Google OAuth.
Isi `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` untuk login produksi.

1. Salin `.env.production.example` ke file host seperti
   `/etc/merchee/production.env` dengan izin baca terbatas. Isi nilai produksi.
   Temukan volume database yang sedang dipakai
   dengan `docker inspect <container-db-lama> --format '{{json .Mounts}}'`.
   Isi `POSTGRES_VOLUME` dengan nama volume pada mount data PostgreSQL dan
   pertahankan nama role serta database. Konfigurasi `POSTGRES_PASSWORD` hanya
   menginisialisasi volume kosong. Jika role masih memakai password contoh
   `db`, rotasi lewat `\password` di sesi `psql` saat maintenance dan perbarui
   `DATABASE_URL` yang dipakai app, migrator, dan worker.
2. Gunakan perintah berikut dari checkout rilis. Proxy HTTPS host meneruskan
   permintaan ke `127.0.0.1:3034`, mempertahankan `Host`, dan meneruskan
   `X-Forwarded-Proto: https` serta `X-Forwarded-For`. Untuk Nginx, set
   `client_max_body_size 21m;`.

   ```sh
   dc() { docker compose --env-file /etc/merchee/production.env -p merchee-production -f compose.production.yml "$@"; }
   dc config --quiet
   dc pull
   ```

   Untuk rilis dengan migrasi, jalankan `dc up -d migrate` dan periksa
   `dc wait migrate` sebelum memperbarui app. Restart app oleh Watchtower
   tidak menjalankan ulang job migrasi Compose.

3. Sebelum mengganti app, inventarisasi direktori lama dari
   `MERCHEE_PAYMENT_PROOF_DIR` dan `docker inspect <container-app-lama>` pada
   host. Tutup trafik agar unggahan berhenti. Simpan backup PostgreSQL
   (`pg_dump -Fc` dengan role dan database yang sedang dipakai), image rilis
   lama, serta salinan lengkap direktori bukti. Jika file ada di writable
   layer, gunakan `docker cp <container-app-lama>:<path-bukti-lama>/. <direktori-backup>`
   sebelum container dihapus. Struktur backup harus
   `<direktori-backup>/<orderId>/<key>`. Hentikan app dan PostgreSQL lama
   sebelum memasang volume PostgreSQL di stack baru.
4. Siapkan database dan bucket, periksa hasil kedua job, lalu impor bukti
   sebelum membuka trafik. Salinan bukti harus bisa dibaca oleh user app
   dalam container. Importer mencocokkan SHA-256 setiap bukti dengan file
   sumber, memeriksa seluruh referensi database, dan gagal jika file hilang
   atau checksum berbeda. Menjalankannya ulang memverifikasi objek yang
   sudah tersimpan.

   ```sh
   dc up -d migrate storage-init
   dc wait migrate
   dc wait storage-init
   dc ps -a
   dc logs migrate storage-init
   dc run --rm --no-deps -v "$PROOF_BACKUP:/legacy-proofs:ro" \
     app bun /app/import-payment-proofs.js /legacy-proofs
   dc up -d app
   ```

   Set `PROOF_BACKUP` ke path absolut direktori backup. Lanjutkan hanya jika
   kedua job berstatus `Exited (0)` dan importer melaporkan seluruh referensi
   terverifikasi. Pertahankan project Compose yang sama agar volume RustFS
   dipakai ulang.

5. Uji login Google lewat HTTPS, unggah dan unggah ulang bukti, buka bukti
   impor sebagai pembeli dan PIC pemilik, lalu verifikasi penolakan untuk
   pengguna anonim dan PIC lain. Buka trafik setelah pengujian lolos.
   Sebelum trafik dibuka, image sebelumnya dan salinan bukti lama dapat
   dipakai untuk rollback. Setelah RustFS menerima unggahan produksi,
   gunakan rilis perbaikan yang tetap membaca RustFS.

Di staging, gunakan project Compose, volume PostgreSQL eksternal, dan
kredensial yang terpisah. Uji kegagalan masing-masing job secara terpisah
dan pastikan app tertahan. Buat ulang container, periksa data dan bukti,
lalu uji worker pada PO kedaluwarsa dengan `dc --profile po-close up -d po-close-worker`.

## Worker penutupan PO

Jalankan `bun /app/close-expired-pos.js` sebagai proses terpisah dari image
aplikasi, dengan `DATABASE_URL` yang sama dan restart otomatis. Worker menutup
PO kedaluwarsa saat startup dan memeriksa ulang setiap menit. Untuk satu siklus
di lingkungan lokal, jalankan `bun scripts/close-expired-pos.ts --once`.
Untuk menguji worker lewat suite integrasi pembeli, set
`MERCHEE_TEST_PO_WORKER=1` dan gunakan database lokal yang khusus untuk tes.

Aktifkan worker produksi bersama rilis yang menyediakan halaman `/rekap`.
Dashboard PIC mengalihkan PO yang sudah ditutup ke halaman tersebut.

## Vendor dan Mailpit untuk Sprint 2

Jalankan migrasi dengan `bunx --bun prisma migrate deploy --config prisma7.config.ts`.
Masuk lewat **Terima pesanan** untuk pendaftaran mandiri. Untuk menguji undangan,
penawaran masuk, bukti, dan kekurangan, siapkan database lokal khusus pengujian.
Gunakan ID serta email akun uji yang sedang masuk. Jalankan
`MERCHEE_VENDOR_FIXTURES=true bun scripts/seed-vendor-fixtures.ts <user-id> <email>`
dan buka tautan undangan yang dicetak. Skrip mengisi tabel simulasi Vendor.

Untuk memeriksa email, jalankan `docker compose up -d mailpit`. Set
`MERCHEE_MAILPIT_ENABLED=true` dan mulai ulang app. App memproses antrean
email di latar belakang. Buka inbox Mailpit di `http://127.0.0.1:8025`.
Jika proses worker email lama masih berjalan, hentikan saat beralih ke rilis ini.
Jika port lokal sedang dipakai, atur `MERCHEE_MAILPIT_PORT` dan
`MERCHEE_MAILPIT_UI_PORT` untuk Compose, serta port SMTP yang sama untuk app.
Set `MERCHEE_MAILPIT_HOST=mailpit` bila app berada di jaringan privat yang
sama dengan Mailpit. Konfigurasi Compose produksi menonaktifkan email secara default.

## AI Assistance

Codex (OpenAI) was used in the ideation of this apps architecture, and also in the full development cycle of this app.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
