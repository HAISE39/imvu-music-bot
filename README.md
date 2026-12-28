# Bot Radio Room IMVU — Server MP3 Bawaan + Cloudflare Quick Tunnel

Bot ini masuk ke room IMVU milikmu dan mengendalikan **Room Radio** dengan command chat gaya [umutxyp/MusicBot](https://github.com/umutxyp/MusicBot).

Semua lagu (YouTube, URL MP3 langsung, dan daftar di `stations.json`) di-stream ke **satu server MP3 bawaan bot** (`/stream.mp3`). **Cloudflare Quick Tunnel** membungkus server itu menjadi link HTTPS gratis `https://xxxx.trycloudflare.com/stream.mp3` tanpa akun atau kartu kredit. Link itu disetel otomatis ke radio room IMVU, jadi:

- Tidak perlu MyRadioStream / Icecast dan tidak ada masalah `http://` atau TLS.
- Tidak perlu Dropbox.
- URL radio di room IMVU tetap. Saat `!skip`, `!pause`, `!resume`, atau ganti lagu, koneksi listener IMVU **tidak putus** (saat idle/pause bot mengirim silence).
- Audio tidak ditulis ke disk.

## Command

| Command | Alias | Fungsi | Izin |
| --- | --- | --- | --- |
| `!play <judul / link YouTube / nama stasiun / URL MP3>` | `!p` | Putar atau antrekan lagu | Moderator |
| `!search <judul>` | `!find` | Cari 5 lagu di YouTube | Semua |
| `!pick <nomor>` | — | Pilih lagu dari hasil `!search` (berlaku 2 menit) | Moderator |
| `!nowplaying` | `!np`, `!playing` | Lagu yang sedang diputar + progres | Semua |
| `!queue` | — | Lagu aktif & antrean | Semua |
| `!skip` | `!s`, `!next` | Lewati ke antrean berikutnya | Moderator |
| `!previous` | `!prev` | Putar ulang lagu sebelumnya | Moderator |
| `!pause` | — | Pause (stream tetap hidup) | Moderator |
| `!resume` | — | Lanjutkan lagu | Moderator |
| `!stop` | — | Hentikan lagu & kosongkan antrean (stream tetap standby) | Moderator |
| `!remove <nomor>` | — | Hapus lagu dari antrean | Moderator |
| `!clear` | — | Kosongkan antrean yang menunggu | Moderator |
| `!shuffle` | `!shufflequeue` | Acak urutan antrean | Moderator |
| `!stations` | — | Daftar stasiun di `stations.json` | Semua |
| `!stream` | `!url`, `!radioinfo` | Lihat link HTTPS stream & status | Semua |
| `!reconnect` | — | Jalankan ulang Cloudflare tunnel (link baru, radio room disetel ulang otomatis) | Moderator |
| `!help` | — | Daftar command bawaan `@imvu/bot` | Semua |

Command yang mengubah radio butuh hak **owner atau moderator room**. Jadikan akun bot moderator room (atau pakai akun owner).

## Yang Diunduh Otomatis

Saat bot start, tiga program ini disiapkan sendiri (butuh internet, sekali saja):

- `ffmpeg` dari paket `ffmpeg-static` (dipasang oleh `npm install`).
- `yt-dlp` diunduh ke folder `bin/` (diperbarui tiap 3 hari).
- `cloudflared` diunduh ke folder `bin/` (diperbarui tiap 7 hari).

Folder `bin/` tidak perlu di-upload ke Wispbyte. Kalau `npm` memblokir install script `ffmpeg-static`, jalankan sekali:

```
node node_modules/ffmpeg-static/install.js
```

Atau isi `FFMPEG_PATH` dengan path ffmpeg yang sudah ada di server.

## Setup di Wispbyte

1. Buka server di https://wispbyte.com/client, menu **Startup**, pilih **Docker Image Node.js 22** (atau 24), lalu Save.
2. Upload semua file bot: `index.js`, `package.json`, `package-lock.json`, `stations.json`, folder `src/`. Jangan upload `node_modules`, `.env`, `bin/`, `cookies.txt`.
3. Isi **Startup > Server Configuration** (atau buat file `.env` dari `.env.example`):

```dotenv
IMVU_USERNAME=username_bot_imvu
IMVU_PASSWORD=password_bot_imvu
IMVU_TWO_FACTOR_CODE=
IMVU_ROOM_ID=123456-1

STREAM_PORT=8888
STREAM_BITRATE=128
STREAM_STATION_NAME=IMVU Music Bot
CLOUDFLARED_PROTOCOL=
```

4. Start/restart server. Di Console kamu akan melihat:

```
Local MP3 stream server ready at http://127.0.0.1:8888/stream.mp3 (128 kbps).
Cloudflare Quick Tunnel URL: https://xxxx.trycloudflare.com (waiting for public DNS...)
Logged in as <username_bot>.
Radio ready for room "<nama_room>". Station: https://xxxx.trycloudflare.com/stream.mp3 (playing).
Cloudflare tunnel is reachable: https://xxxx.trycloudflare.com
```

5. Bot otomatis menyetel link `https://xxxx.trycloudflare.com/stream.mp3` ke radio room IMVU (awal start dan setiap link tunnel berganti). Kamu juga bisa cek link dengan `!stream`.
6. Kalau bot belum jadi moderator room, setel link itu manual sekali di **Media / Radio room IMVU** (pakai akun owner/moderator). Setelah bot jadi moderator, bot bisa menyetelnya sendiri.
7. Uji di chat room: `!search <judul>`, `!pick <nomor>`, `!play <judul>`, `!nowplaying`, `!skip`, `!pause`, `!resume`.

## Catatan Penting Cloudflare Quick Tunnel

- Link `trycloudflare.com` **berganti setiap bot restart atau tunnel restart**. Bot otomatis menyetel link baru ke radio room. Jika room belum ter-update, moderator bisa memakai `!reconnect` atau bot akan menyetelnya saat lagu berikutnya diputar.
- Sejak pertengahan Desember 2026, Cloudflare kadang butuh **puluhan detik sampai beberapa menit** untuk mempublikasikan nama `trycloudflare.com` baru ke DNS publik (bahkan ada nama yang tidak pernah terbit). Bot menunggu sampai nama itu bisa di-resolve dan tunnel benar-benar menjawab sebelum menyetelnya ke room, dan menampilkan `Waiting for Cloudflare DNS to publish ...` di Console. Selama menunggu, `!stream` menunjukkan status `waiting-dns`. Jika setelah 5 menit nama itu belum terbit, bot otomatis membuat quick tunnel baru (maksimal 2 kali), lalu menunggu tanpa batas.
- Quick tunnel gratis tanpa jaminan uptime. Jika cloudflared putus, bot otomatis menjalankan ulang tunnel dan menyetel link barunya.
- Bot butuh akses keluar (outbound) ke Cloudflare. `CLOUDFLARED_PROTOCOL` kosong = otomatis: cloudflared mencoba QUIC lalu fallback ke http2 (TCP) jika UDP diblokir. Isi `http2` untuk memaksa TCP.

## Sumber Lagu

- **Judul lagu** → dicari di YouTube lewat `yt-search`, audionya diambil `yt-dlp` lalu di-encode `ffmpeg` ke MP3. Video lebih dari `MAX_SONG_MINUTES` (default 10) dan siaran live dilewati.
- **Link YouTube** → langsung diputar.
- **URL MP3 / stream** → diputar lewat server MP3.
- **Nama stasiun** → lihat `stations.json`.

Kalau YouTube meminta verifikasi bot, ekspor cookies browser ke `cookies.txt` (ekstensi _Get cookies.txt LOCALLY_), upload ke server bot, lalu isi `YTDLP_COOKIES=./cookies.txt`.

**Cadangan SoundCloud:** server gratis (termasuk Wispbyte) sering diblokir YouTube dengan pesan `Sign in to confirm you're not a bot`, sehingga lagu YouTube gagal diputar. Bila itu terjadi, bot otomatis mencari judul yang sama di SoundCloud lewat `yt-dlp` lalu memutarnya, dan memberi tahu di chat (`YouTube failed. Trying SoundCloud: ...`). Jika tidak ada yang cocok, bot membalas `Could not play: ... Skipping...`. Isi `SOUNDCLOUD_FALLBACK=0` untuk mematikan cadangan ini.

## Environment Variables

| Nama | Wajib | Keterangan |
| --- | --- | --- |
| `IMVU_USERNAME`, `IMVU_PASSWORD`, `IMVU_ROOM_ID` | Ya | Login bot dan ID room tujuan |
| `IMVU_TWO_FACTOR_CODE` | Tidak | Kode 2FA saat login |
| `STREAM_PORT` | Tidak | Port lokal server MP3 (default `8888`) |
| `STREAM_HOST` | Tidak | Alamat bind lokal (default `127.0.0.1`) |
| `STREAM_BITRATE` | Tidak | Bitrate MP3 kbps (default `128`) |
| `STREAM_STATION_NAME` | Tidak | Nama stasiun di radio room |
| `CLOUDFLARED_PROTOCOL` | Tidak | Kosong = otomatis (quic lalu fallback http2); atau `http2` / `quic` |
| `CLOUDFLARED_PATH` | Tidak | Path binary cloudflared sendiri |
| `MAX_SONG_MINUTES` | Tidak | Durasi maksimal lagu YouTube (default `10`) |
| `YTDLP_COOKIES` | Tidak | Path `cookies.txt` untuk YouTube |
| `SOUNDCLOUD_FALLBACK` | Tidak | `1` (default) = cari lagu di SoundCloud bila YouTube memblokir server; `0` = matikan |
| `YTDLP_PATH` | Tidak | Path yt-dlp sendiri |
| `FFMPEG_PATH` | Tidak | Path ffmpeg sendiri |
| `COMMAND_PREFIX` | Tidak | Default `!` |
| `BOT_ADMINS` | Tidak | ID akun yang boleh semua command, pisahkan koma |
| `WELCOME_MESSAGE` | Tidak | Pesan sambutan saat user join |
| `STATIONS_FILE` | Tidak | File stasiun lain (default `stations.json`) |

## Troubleshooting

- **`Could not download yt-dlp` / `Could not download cloudflared`** — server tidak bisa mengakses GitHub. Coba restart, atau unduh binary sendiri lalu isi `YTDLP_PATH` / `CLOUDFLARED_PATH`.
- **`Failed to start ffmpeg encoder: spawn ... ENOENT`** — jalankan `node node_modules/ffmpeg-static/install.js` atau isi `FFMPEG_PATH`.
- **`Waiting for Cloudflare DNS to publish ...` lama** — normal saat Cloudflare lambat. Tunggu; bot akan menyetel link begitu DNS siap, atau membuat tunnel baru setelah 5 menit. Cek juga `!stream`.
- **`HTTP 530` / `Origin DNS error` / link `trycloudflare.com` tidak bisa dibuka** — nama tunnel belum terbit di DNS atau tunnel lamanya sudah mati. Link lama mati setelah bot/tunnel restart; pakai link terbaru dari `!stream` atau Console. Tunggu atau `!reconnect`.
- **`Could not play: ... Skipping...`** — lihat baris `Stream error for ...` di Console. Kalau isinya `Sign in to confirm you're not a bot`, YouTube memblokir IP server: isi `YTDLP_COOKIES`, atau biarkan cadangan SoundCloud mencari lagunya (`SOUNDCLOUD_FALLBACK`).
- **Bot bilang room tidak punya radio** — tambahkan radio di pengaturan room IMVU dulu (atau pastikan bot moderator). Bot akan membacanya ulang di command berikutnya.
- **Radio IMVU tidak berbunyi tapi `!stream` online** — cek `listener(s)` di `!stream`: kalau 0, pemutar IMVU belum tersambung ke link. Jalankan `!reconnect` lalu coba `!play` lagi.
- **RAM penuh di Wispbyte (512 MB)** — turunkan `STREAM_BITRATE` ke 64/96. Satu encoder ffmpeg + decoder + yt-dlp berjalan bersamaan saat lagu diputar.

## Struktur File

```
.
├── index.js                  # entry point: server MP3, tunnel, login IMVU, join room
├── stations.json             # daftar stasiun radio
├── .env.example              # contoh konfigurasi environment
└── src/
    ├── client.js             # login @imvu/client
    ├── events.js             # event log & welcome message
    ├── radio.js              # RadioController (antrean + streamer)
    ├── room.js               # pengelolaan radio room & streamer/tunnel bersama
    ├── music/
    │   ├── localstream.js    # server MP3 lokal (/stream.mp3) + encoder ffmpeg persisten
    │   ├── tunnel.js         # Cloudflare Quick Tunnel (cloudflared)
    │   ├── youtube.js        # pencarian yt-search, cadangan SoundCloud & downloader yt-dlp
    │   ├── queue.js          # antrean lagu
    │   ├── choices.js        # hasil !search untuk !pick
    │   ├── search.js         # pencocokan stations.json & URL langsung
    │   └── stream.js         # validasi URL http/https
    └── commands/             # seluruh command chat bot
```
