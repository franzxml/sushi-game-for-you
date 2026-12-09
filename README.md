# Sushi Game for You

Daki arena sushi 8-bit yang terus bertambah. Ambil sushi untuk melompat lebih tinggi, hindari duri, dan geser dari jalur kuning sebelum cabai jatuh.

## Main lokal

Gunakan Node.js 20.9 atau lebih baru dan npm.

```bash
npm ci
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) dan pilih **Mulai Mendaki**. Game langsung membuka mode latihan saat basis data belum dikonfigurasi.

| Aksi | Keyboard | Layar sentuh |
| --- | --- | --- |
| Bergerak ke kiri | A | Kiri |
| Bergerak ke kanan | D | Kanan |
| Lompat | W atau Space | Lompat |
| Turun cepat | S | Turun |

Setiap percobaan dimulai dengan tiga nyawa. Jatuh memunculkan pemain di pijakan aman terakhir selama masih ada nyawa. Cabai muncul mulai 40 m dan menyerang lebih sering setelah 100 m dan 200 m. **Main Lagi** membuka arena acak baru setelah nyawa habis.

## Papan peringkat opsional

Buat basis data PostgreSQL sendiri. Atur `DATABASE_URL` di lingkungan server atau di `.env.local`. Jalankan migrasi awal dengan URL untuk koneksi administratif.

```bash
PGDATABASE="$DATABASE_URL" psql -v ON_ERROR_STOP=1 -f db/migrations/001_leaderboard.sql
```

Jalankan ulang server. Isi nama panggilan untuk menyimpan hasil ke papan peringkat. Skor diurutkan menurut tinggi terbaik dan waktu tercepat mencapainya. Pilih **Main Tanpa Peringkat** untuk latihan dengan hasil per sesi.

## Pemeriksaan

Jalankan `npm run check` untuk tes Node, lint, dan build produksi. Build pertama mengunduh font. Untuk menguji API, jalankan `npm run test:integration` saat server memakai PostgreSQL uji yang sudah dimigrasi. Tes ini menulis percobaan dan skor sintetis. Atur `SUSHI_TEST_URL` jika server berjalan di alamat selain `http://127.0.0.1:3000`.

## Lisensi

Kode dan sprite sushi orisinal tersedia dengan lisensi MIT. [Lisensi](./LICENSE)

Font memakai SIL Open Font License 1.1. [Geist Mono](https://github.com/google/fonts/blob/main/ofl/geistmono/OFL.txt), [Press Start 2P](https://github.com/google/fonts/blob/main/ofl/pressstart2p/OFL.txt)
