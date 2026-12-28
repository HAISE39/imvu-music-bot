# Bot Radio IMVU (@imvu/client + @imvu/bot) untuk Wispbyte

Bot ini masuk ke satu room IMVU milik akun kamu, lalu mengendalikan **Room Radio** IMVU lewat command chat.
Model command mengikuti gaya [umutxyp/MusicBot](https://github.com/umutxyp/MusicBot): play, search, pick, nowplaying, pause, resume, skip, previous, stop, queue, remove, clear, shuffle.
Sumber lagu utama: **folder Dropbox kamu** (app Vusic).

Library yang dipakai: [`@imvu/client`](https://www.npmjs.com/package/@imvu/client) dan [`@imvu/bot`](https://www.npmjs.com/package/@imvu/bot) (dokumentasi: <https://dhkatz.github.io/imvu.js/>).

## Penting: versi Node.js di Wispbyte

Library ini butuh **Node.js 22 atau lebih baru**. Di Wispbyte, versi Node ditentukan oleh **Docker Image** server:

1. Buka <https://wispbyte.com/client>, pilih server kamu.
2. Buka menu **Startup** (di sidebar server, bagian Server Management).
3. Di bagian **Docker Image**, pilih **Node.js 22** (atau 24 kalau ada), lalu **Save**.
4. Restart server dari **Console**.

Kalau kolom Docker Image tidak bisa diubah atau Node 22 tidak ada di daftar, minta bantuan di Discord/support Wispbyte. Node.js 19.9.0 tidak bisa menjalankan library ini.

## Sumber musik: Dropbox (app Vusic)

Radio IMVU (pemutar `mpg123`) **hanya memutar stream MP3**. Bot mencari file `.mp3` di folder Dropbox, lalu saat lagu diputar bot meminta **link sementara Dropbox** (`files/get_temporary_link`, berlaku 4 jam) dan memberi link itu ke radio room. Jadi file tidak diunduh ke server bot.

Urutan pencarian `!play <input>`:

1. URL stream MP3 langsung (`!play https://contoh.com/lagu.mp3`) -> langsung diputar.
2. Nama stasiun di `stations.json` (`!play lush`) -> diputar.
3. Judul lagu di Dropbox (`!play bad news stellar`) -> cari di nama file. Semua kata harus ada di nama file.
   - Satu hasil: langsung diputar.
   - Lebih dari satu: bot menampilkan daftar, contoh `Found 2 songs for "bad news stellar" in Dropbox: 1. Stellar - Bad News | 2. Stellar - Bad News (Remix) - Reply !pick <number> to play.` lalu moderator mengetik `!pick 2`. Daftar berlaku 2 menit.

Daftar file Dropbox di-cache 5 menit, jadi perintah berikutnya tidak memanggil API lagi.

### Menyiapkan Dropbox

1. Buka <https://www.dropbox.com/developers/apps>, pilih app **Vusic** (atau buat baru: **Scoped access**, pilih **App folder** atau **Full Dropbox**).
2. Tab **Permissions**: centang `files.metadata.read` dan `files.content.read`, lalu **Submit**.
3. Tab **Settings**: salin **App key** dan **App secret**.
4. Buat **refresh token** (sekali saja, berlaku lama):
   - Di komputer, salin `.env.example` menjadi `.env`, lalu isi `DROPBOX_APP_KEY` dan `DROPBOX_APP_SECRET` (dari app Vusic).
   - Jalankan di folder project:
     ```bash
     node scripts/dropbox-token.js
     ```
   - Script menampilkan URL otorisasi. Buka di browser, login, klik **Allow**.
   - Salin kode yang muncul, atau salin seluruh alamat di bar URL browser kalau halaman pindah ke alamat lain. Tempel ke script, lalu tekan Enter.
   - Script menukar kode jadi token, menguji token itu, lalu menampilkan `DROPBOX_REFRESH_TOKEN`. Salin nilainya ke env `DROPBOX_REFRESH_TOKEN`.
   - Tidak punya Node.js di komputer? Pakai `curl` setelah klik **Allow**:
     ```bash
     curl -s https://api.dropboxapi.com/oauth2/token -d code=<KODE> -d grant_type=authorization_code -u <APP_KEY>:<APP_SECRET>
     ```
     Ambil nilai `refresh_token` dari hasil JSON. URL otorisasi: `https://www.dropbox.com/oauth2/authorize?client_id=<APP_KEY>&response_type=code&token_access_type=offline`

   Kalau gagal, biasanya karena:
   - **Kode kedaluwarsa / sudah dipakai**: kode hanya berlaku sekali, sekitar 10 menit. Buka URL otorisasi lagi dan langsung tempel.
   - **URL otorisasi salah**: harus ada `response_type=code` dan `token_access_type=offline`. Kalau `token_access_type` tidak ada, Dropbox memberi access token saja tanpa refresh token.
   - **App key / app secret tertukar**: salin ulang dari app Vusic -> tab Settings. Jangan pakai tombol **Generate** di tab Settings (itu access token 4 jam, bukan refresh token).
   - **Browser pindah ke localhost dan gagal dibuka**: itu normal. Kodenya ada di alamat browser (`...?code=XXXX`). Salin alamat itu, script bisa mengambil kodenya.
   - **Terdaftar Redirect URI di app**: hapus isinya di tab Settings, lalu buka URL otorisasi tanpa parameter `redirect_uri`.
   - **Invalid client_id or client_secret**: app key/secret salah atau app berbeda.
5. Taruh file MP3 di Dropbox:
   - App **App folder**: taruh di folder `Apps/<nama app>` (misalnya `Apps/Vusic`). `DROPBOX_FOLDER` boleh kosong.
   - App **Full Dropbox**: isi `DROPBOX_FOLDER` dengan folder lagu, misalnya `/Vusic`. Kosong = seluruh Dropbox.
6. Isi `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REFRESH_TOKEN`, dan `DROPBOX_FOLDER` di server (Wispbyte: tab **Startup > Server Configuration**), lalu restart.
7. Cek **Console**. Kalau benar, muncul: `Dropbox music source ready: 12 MP3 file(s) in folder "/Vusic".` Kalau gagal, log menampilkan sebabnya (token salah, izin kurang, folder tidak ada).

Untuk uji cepat tanpa refresh token, kamu boleh mengisi `DROPBOX_ACCESS_TOKEN` dengan tombol **Generate** di tab Settings (berlaku ~4 jam). Untuk bot yang jalan lama, pakai refresh token.

Catatan:

- Hanya file `.mp3` yang dipakai. File lain di Dropbox diabaikan.
- Judul lagu diambil dari nama file (tanpa `.mp3`, garis bawah diganti spasi).
- Track Dropbox tidak punya durasi, jadi bot tidak bisa lanjut otomatis saat lagu habis. Moderator mengetik `!skip` untuk lagu berikutnya. Stasiun radio (`stations.json`) dan URL langsung tanpa durasi dibiarkan terus berbunyi.
- Link sementara Dropbox berlaku 4 jam. Bot mengambil link baru setiap kali lagu mulai diputar.
- Kalau Dropbox belum diatur, `!play <judul>` membalas pesan bahwa Dropbox belum diatur. `!play <mp3 url>` dan `!stations` tetap bisa dipakai.
- Bot ini tidak mengunduh audio dari YouTube.

## Command

| Command | Fungsi | Izin |
| --- | --- | --- |
| `!play <judul lagu>` | Cari lagu di Dropbox. Satu hasil langsung diputar; lebih dari satu menampilkan daftar bernomor | Moderator room |
| `!play <nama stasiun>` | Putar stasiun dari `stations.json` (atau masukkan ke antrean) | Moderator room |
| `!play <url mp3>` | Putar URL stream MP3 langsung | Moderator room |
| `!search <judul>` (`!find`) | Cari lagu di Dropbox dan tampilkan daftar bernomor, tanpa langsung memutar | Semua orang |
| `!pick <nomor>` | Putar lagu nomor itu dari daftar `!play`/`!search` (berlaku 2 menit) | Moderator room |
| `!nowplaying` (`!np`) | Lihat lagu yang sedang diputar | Semua orang |
| `!queue` | Lihat lagu sekarang dan daftar antrean | Semua orang |
| `!skip` | Lewati lagu sekarang, putar lagu berikutnya dari antrean | Moderator room |
| `!previous` (`!prev`) | Putar lagi lagu sebelumnya | Moderator room |
| `!pause` | Hentikan radio sementara (antrean tetap disimpan) | Moderator room |
| `!resume` | Lanjutkan lagu yang sedang diputar | Moderator room |
| `!stop` | Matikan radio dan kosongkan antrean | Moderator room |
| `!remove <nomor>` | Hapus lagu antrean nomor itu | Moderator room |
| `!clear` | Kosongkan antrean (lagu sekarang tetap jalan) | Moderator room |
| `!shuffle` | Acak urutan antrean | Moderator room |
| `!stations` | Lihat daftar stasiun dari `stations.json` | Semua orang |
| `!help` | Daftar command (bawaan @imvu/bot) | Semua orang |

"Moderator room" artinya owner room atau moderator lain di room itu; akun yang ada di `BOT_ADMINS` juga boleh memakai semua command. IMVU sendiri mewajibkan pengubah radio punya hak owner/moderator room.

## Catatan radio room

`RoomRadio` hanya ada jika room sudah punya media player radio (`web_radio`). Di IMVU, radio room baru muncul setelah ada yang memasukkan link stasiun di pengaturan room. Jadi sebelum `!play` pertama, buka room di IMVU, isi link radio (link MP3 apa pun, misalnya `https://ice1.somafm.com/lush-128-mp3`), lalu nyalakan sekali. Kalau belum, bot membalas "This room has no radio. Add a radio station link in the room settings in IMVU first, then try again." Bot memuat ulang data room saat command dipakai, jadi tidak perlu restart. Saat start, log konsol juga menampilkan penyebabnya, misalnya `room data has no media_experience link`.

## Struktur file

```text
.
├── index.js                 # start: login, cek Dropbox, buat bot, masuk room
├── stations.json            # daftar stasiun (nama + URL MP3)
├── scripts/
│   └── dropbox-token.js     # tukar kode otorisasi Dropbox jadi refresh token
├── src/
│   ├── client.js            # login + sesi (cookies.json)
│   ├── room.js              # join room + cache pengendali radio
│   ├── radio.js             # RadioController: play, skip, previous, stop, pause, resume, antrean
│   ├── events.js            # log event room, error, command
│   ├── commands/            # play, search, pick, nowplaying, queue, skip, previous, pause, resume, stop, remove, clear, shuffle, stations
│   └── music/
│       ├── dropbox.js       # token, daftar MP3, pencarian judul, link sementara
│       ├── choices.js       # daftar pilihan untuk !pick
│       ├── queue.js         # antrean (hapus, acak, kosongkan)
│       ├── search.js        # stasiun + URL MP3 langsung
│       └── stream.js        # validasi URL
├── .env.example
└── package.json
```

## Deploy ke Wispbyte

1. Buat server (Free Plan, Docker Image Node.js), lalu ubah ke **Node.js 22+** di Startup seperti di atas.
2. Buka tab **Files**, upload:
   - `index.js`, `package.json`, `stations.json`, `README.md`
   - folder `src/` dan `scripts/` beserta semua isinya (upload dalam bentuk folder/zip, lalu ekstrak)
   Jangan upload `node_modules`, `.env`, atau `cookies.json`.
3. Buka tab **Startup**. Di **Server Configuration** (environment variables), isi:
   - `IMVU_USERNAME` = username akun IMVU
   - `IMVU_PASSWORD` = password akun IMVU
   - `IMVU_ROOM_ID` = ID room, ambil dari ujung URL room (contoh `123456-1`)
   - `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REFRESH_TOKEN`, `DROPBOX_FOLDER`
   Kalau panel tidak punya kolom env untuk variabel ini, buat file `.env` di tab **Files** (isi seperti `.env.example`).
4. Startup command default Wispbyte menjalankan `npm install` lalu `node index.js`, jadi dependency dipasang otomatis. Kalau ada kolom **Additional Node.js Packages**, isi `@imvu/client` dan `@imvu/bot`.
5. Buka **Console** lalu tekan **Start**. Tunggu log seperti:
   ```text
   Logged in as <username>.
   Dropbox music source ready: 12 MP3 file(s) in folder "/Vusic".
   Joined room "<nama room>" (...) - N present.
   Radio ready for room "<nama room>". Station: ... (stopped).
   ```
6. Masuk ke room itu di IMVU, lalu coba `!search bad news stellar`, `!pick 2`, `!nowplaying`, `!queue`, `!skip`, `!stop`.

## Pengaturan opsional

| Env | Default | Keterangan |
| --- | --- | --- |
| `IMVU_USERNAME` | - | **Wajib.** Username akun IMVU |
| `IMVU_PASSWORD` | - | Password akun IMVU |
| `IMVU_TWO_FACTOR_CODE` | kosong | Kode 2FA saat login (jika akun memakai 2FA) |
| `IMVU_ROOM_ID` | - | **Wajib.** ID room, contoh `123456-1` |
| `DROPBOX_APP_KEY` | - | **Wajib untuk Dropbox.** App key app Vusic |
| `DROPBOX_APP_SECRET` | - | **Wajib untuk Dropbox.** App secret app Vusic |
| `DROPBOX_REFRESH_TOKEN` | kosong | Refresh token (disarankan). Dibuat lewat `scripts/dropbox-token.js` |
| `DROPBOX_ACCESS_TOKEN` | kosong | Alternatif refresh token; kedaluwarsa ~4 jam |
| `DROPBOX_FOLDER` | kosong | Folder lagu, contoh `/Vusic`. Kosong = seluruh App folder |
| `COMMAND_PREFIX` | `!` | Awalan command |
| `BOT_ADMINS` | kosong | ID akun yang boleh semua command, pisahkan dengan koma |
| `WELCOME_MESSAGE` | kosong | Pesan saat user join, `{name}` diganti nama user. Kosong = mati |
| `STATIONS_FILE` | `stations.json` | Lokasi file daftar stasiun |

## Menjalankan lokal (opsional)

```bash
npm install
cp .env.example .env   # lalu isi nilainya
node scripts/dropbox-token.js <KODE>   # sekali saja, untuk membuat refresh token Dropbox
npm start
```

Butuh Node.js 22+. Sesi login disimpan di `cookies.json` dan dipakai ulang saat restart. Jangan bagikan file itu, `.env`, atau token Dropbox.

## Catatan Wispbyte

- Free tier: 512 MB RAM, 1 GB disk, 1 server per akun.
- Login ke panel Wispbyte minimal sekali setiap 2 minggu agar server gratis tetap jalan.
- Simpan username, password, token Dropbox, dan `cookies.json` hanya di server. Jangan taruh di GitHub.
