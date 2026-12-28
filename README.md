# Bot Radio IMVU (@imvu/client + @imvu/bot) untuk Wispbyte

Bot ini masuk ke satu room IMVU milik akun kamu, lalu mengendalikan **Room Radio** IMVU lewat command chat.

Library yang dipakai: [`@imvu/client`](https://www.npmjs.com/package/@imvu/client) dan [`@imvu/bot`](https://www.npmjs.com/package/@imvu/bot) (dokumentasi: <https://dhkatz.github.io/imvu.js/>).

## Penting: versi Node.js di Wispbyte

Library ini butuh **Node.js 22 atau lebih baru**. Di Wispbyte, versi Node ditentukan oleh **Docker Image** server:

1. Buka <https://wispbyte.com/client>, pilih server kamu.
2. Buka menu **Startup** (di sidebar server, bagian Server Management).
3. Di bagian **Docker Image**, pilih **Node.js 22** (atau 24 kalau ada), lalu **Save**.
4. Restart server dari **Console**.

Kalau kolom Docker Image tidak bisa diubah atau Node 22 tidak ada di daftar, minta bantuan di Discord/support Wispbyte. Node.js 19.9.0 tidak bisa menjalankan library ini.

## Command

| Command | Fungsi | Izin |
| --- | --- | --- |
| `!play <url mp3>` | Putar URL stream MP3 di radio room | Moderator room |
| `!play <judul lagu>` | Cari lagu di Audius (katalog musik terbuka). Kalau hasilnya satu, langsung diputar. Kalau lebih dari satu, bot menampilkan daftar bernomor | Moderator room |
| `!pick <nomor>` | Putar lagu nomor itu dari daftar yang baru ditampilkan `!play` (berlaku 2 menit) | Moderator room |
| `!play <nama stasiun>` | Cari stasiun di `stations.json`, lalu putar (atau masukkan ke antrean) | Moderator room |
| `!skip` | Lewati track sekarang, putar track berikutnya dari antrean | Moderator room |
| `!stop` | Matikan radio dan kosongkan antrean | Moderator room |
| `!pause` | Hentikan radio sementara (antrean tetap disimpan) | Moderator room |
| `!resume` | Lanjutkan track yang sedang diputar | Moderator room |
| `!queue` | Lihat track sekarang dan daftar antrean | Semua orang |
| `!stations` | Lihat daftar stasiun dari `stations.json` | Semua orang |
| `!help` | Daftar command (bawaan @imvu/bot) | Semua orang |

"Moderator room" artinya owner room atau moderator lain di room itu; akun yang ada di `BOT_ADMINS` juga boleh memakai semua command. IMVU sendiri mewajibkan pengubah radio punya hak owner/moderator room.

## Sumber musik (penting)

Radio IMVU (pemutar `mpg123`) **hanya memutar stream MP3**. Setiap pengunjung room terhubung sendiri ke URL stream tersebut.

Bot ini **tidak** mengunduh audio dari YouTube. Mengunduh audio YouTube melanggar aturan YouTube dan hak cipta, sehingga tidak dimasukkan. Sebagai gantinya:

- `!play <judul lagu>` mencari lagu di [Audius](https://audius.co) lewat API publiknya, lalu memutar URL stream MP3 lagu itu. Bot tidak perlu meng-host audio; Audius yang menyediakan stream-nya. Hanya lagu di katalog Audius (lagu terbuka/artis independen) yang bisa diputar, lagu label besar biasanya tidak ada. Kalau tidak ada yang cocok, bot membalas "No song or station matches ...".
- `!play https://contoh.com/lagu.mp3` memutar URL stream MP3 langsung.
- `stations.json` berisi daftar stasiun (nama + URL MP3). Bot mencari berdasarkan nama, misalnya `!play lush`. Stasiun default memakai stream radio publik SomaFM. Tambahkan stasiun sendiri kalau perlu.

Urutan pencarian `!play`: URL MP3 -> nama stasiun di `stations.json` -> judul lagu di Audius. Kalau Audius memberi lebih dari satu hasil, bot tidak langsung memutar. Bot menampilkan daftarnya, contoh: `Found 3 songs for "stellar": 1. XBOT - STELLAR (4:08) | 2. VIRIQ - STELLAR (2:47) | ... - Reply !pick <number> to play.` Lalu moderator mengetik `!pick 2`. Daftar berlaku 2 menit.

Lagu hasil Audius punya durasi, jadi setelah habis bot otomatis memutar antrean berikutnya (atau mematikan radio kalau antrean kosong). Stasiun radio tanpa durasi dibiarkan terus berbunyi.

Hosting: kamu tidak perlu menaruh lagu di Dropbox atau hosting lain. Radio IMVU cukup diberi URL stream Audius. Dropbox tidak cocok karena link baginya halaman web (bukan stream MP3), dan ada batas bandwidth.

Kalau nanti kamu punya sumber lagu berlisensi (misalnya server Icecast milikmu sendiri atau katalog musik berlisensi), masukkan URL MP3-nya ke `stations.json`.

Catatan: `RoomRadio` hanya ada jika room sudah punya media player radio (`web_radio`). Di IMVU, radio room baru muncul setelah ada yang memasukkan link stasiun di pengaturan room. Jadi sebelum `!play` pertama, buka room di IMVU, isi link radio (link MP3 apa pun, misalnya `https://ice1.somafm.com/lush-128-mp3`), lalu nyalakan sekali. Kalau belum, bot membalas "This room has no radio. Add a radio station link in the room settings in IMVU first, then try again." Bot memuat ulang data room saat command dipakai, jadi tidak perlu restart. Saat start, log konsol juga menampilkan penyebabnya, misalnya `room data has no media_experience link`.

## Struktur file

```text
.
├── index.js                 # start: login, buat bot, masuk room
├── stations.json            # daftar stasiun (nama + URL MP3)
├── src/
│   ├── client.js            # login + sesi (cookies.json)
│   ├── room.js              # join room + cache pengendali radio
│   ├── radio.js             # RadioController: play, skip, stop, pause, resume
│   ├── events.js            # log event room, error, command
│   ├── commands/            # play, pause, resume, skip, stop, queue, stations
│   └── music/               # queue, search (stations), stream (validasi URL)
├── .env.example
└── package.json
```

## Deploy ke Wispbyte

1. Buat server (Free Plan, Docker Image Node.js), lalu ubah ke **Node.js 22+** di Startup seperti di atas.
2. Buka tab **Files**, upload:
   - `index.js`, `package.json`, `stations.json`, `README.md`
   - folder `src/` beserta semua isinya (upload dalam bentuk folder/zip, lalu ekstrak)
   Jangan upload `node_modules`, `.env`, atau `cookies.json`.
3. Buka tab **Startup**. Di **Server Configuration** (environment variables), isi:
   - `IMVU_USERNAME` = username akun IMVU
   - `IMVU_PASSWORD` = password akun IMVU
   - `IMVU_ROOM_ID` = ID room, ambil dari ujung URL room (contoh `123456-1`)
   Kalau panel tidak punya kolom env untuk variabel ini, buat file `.env` di tab **Files** (isi seperti `.env.example`).
4. Startup command default Wispbyte menjalankan `npm install` lalu `node index.js`, jadi dependency dipasang otomatis. Kalau ada kolom **Additional Node.js Packages**, isi `@imvu/client` dan `@imvu/bot`.
5. Buka **Console** lalu tekan **Start**. Tunggu log seperti:
   ```text
   Logged in as <username>.
   Joined room "<nama room>" (...) - N present.
   Radio ready for room "<nama room>". Station: ... (stopped).
   ```
6. Masuk ke room itu di IMVU, lalu coba `!stations`, `!play lush`, `!queue`, `!skip`, `!stop`.

## Pengaturan opsional

| Env | Default | Keterangan |
| --- | --- | --- |
| `IMVU_USERNAME` | - | **Wajib.** Username akun IMVU |
| `IMVU_PASSWORD` | - | Password akun IMVU |
| `IMVU_TWO_FACTOR_CODE` | kosong | Kode 2FA saat login (jika akun memakai 2FA) |
| `IMVU_ROOM_ID` | - | **Wajib.** ID room, contoh `123456-1` |
| `COMMAND_PREFIX` | `!` | Awalan command |
| `BOT_ADMINS` | kosong | ID akun yang boleh semua command, pisahkan dengan koma |
| `WELCOME_MESSAGE` | kosong | Pesan saat user join, `{name}` diganti nama user. Kosong = mati |
| `STATIONS_FILE` | `stations.json` | Lokasi file daftar stasiun |
| `AUDIUS_APP_NAME` | `imvu-radio-bot` | Nama aplikasi yang dikirim ke API Audius |

## Menjalankan lokal (opsional)

```bash
npm install
cp .env.example .env   # lalu isi nilainya
npm start
```

Butuh Node.js 22+. Sesi login disimpan di `cookies.json` dan dipakai ulang saat restart. Jangan bagikan file itu.

## Catatan Wispbyte

- Free tier: 512 MB RAM, 1 GB disk, 1 server per akun.
- Login ke panel Wispbyte minimal sekali setiap 2 minggu agar server gratis tetap jalan.
- Simpan username, password, dan `cookies.json` hanya di server. Jangan taruh di GitHub.
