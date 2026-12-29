# Bot Musik Room IMVU

Bot ini masuk ke room IMVU dan memutar lagu lewat satu link MP3 yang tetap. Lagu dicari di YouTube, diubah ke MP3 oleh `ffmpeg`, lalu disiarkan di `/stream.mp3` lewat Tailscale Funnel.

Bot **tidak bisa mengubah radio room**. Pemilik room memasang link stream sekali di pengaturan radio IMVU. Setelah itu semua lagu, `!skip`, dan `!pause` lewat link yang sama tanpa memutus pendengar.

## Command

Semua user:

| Command | Alias | Fungsi |
| --- | --- | --- |
| `!play judul / link YouTube` | `!p` | Putar lagu, atau masukkan ke antrean |
| `!search judul` | `!find` | Tampilkan 5 lagu dari YouTube |
| `!pick nomor` | | Pilih lagu dari hasil `!search` sendiri (berlaku 2 menit) |
| `!queue` | `!q` | Antrean bernomor beserta nama yang request |
| `!nowplaying` | `!np` | Lagu yang sedang diputar dan posisinya |
| `!playlist` | `!pl` | Isi playlist otomatis |
| `!hug nama`, `!pat`, `!kiss`, `!highfive`, `!poke`, `!slap`, `!bonk` | | Bot dan orangnya bergerak bersama (pelukan, tos) kalau IMVU menyediakan aksinya. Tanpa nama berarti ke kamu sendiri |
| `!roles` | | Daftar role user |
| `!help` | | Daftar command, atau `!help play` untuk penjelasan |

Hanya owner dan moderator room, atau ID di `BOT_ADMINS`:

| Command | Fungsi |
| --- | --- |
| `!pause`, `!resume`, `!skip`, `!previous`, `!stop` | Kontrol pemutaran |
| `!remove nomor`, `!clear`, `!shuffle` | Atur antrean |
| `!playlist add judul / link YouTube / link playlist YouTube` | Tambah lagu ke playlist (maksimal 300) |
| `!playlist remove nomor`, `shuffle`, `clear`, `on`, `off` | Atur playlist |
| `!play URL MP3` | Putar URL langsung |
| `!gerak nod` | Bot bergerak di tempat. Pilihan: clap, nod, yay, smile, nope, breakdance, kick, sleep |
| `!setrole username role` | Tentukan sikap bot ke user itu di obrolan, contoh `!setrole HAISE39 BigBoss` |
| `!delrole username` | Hapus role |
| `!stream` | Lihat link stream dan jumlah pendengar |
| `!reconnect` | Jalankan ulang tunnel |

Khusus owner room:

| Command | Fungsi |
| --- | --- |
| `!here` | Bot menempati kursi kamu, tapi menunggu dulu sampai kamu pindah dari kursi itu. Ketik lagi mengganti target ke posisi kamu yang baru |

### Perpindahan tempat

Bot tidak pernah pindah tempat sendiri. Obrolan AI hanya membalas teks, tanpa gerakan dan tanpa mendekat. Aksi seperti `!hug`, `!pat`, `!slap`, dan `!gerak` dimainkan di tempat. Satu-satunya yang memindahkan bot adalah `!here` dari owner room.

### Urutan pemutaran

1. Request dari `!play` dan `!pick` selalu didahulukan. Lagu playlist yang sedang jalan diganti begitu audio request siap.
2. Request berikutnya masuk antrean bernomor.
3. Saat antrean habis, bot lanjut ke lagu playlist berikutnya. Playlist hanya jalan kalau ada pendengar.

`!stop` juga menahan playlist sampai ada `!play` atau `!playlist on`. Playlist disimpan di `playlist.json`, jadi tidak hilang saat restart.

## Setup di panel

1. Pakai Node.js 22 atau lebih baru.
2. Upload semua file bot. Jangan timpa `.env`, `cookies.txt`, `playlist.json`, `roles.json`, dan folder `.tailscale/`.
3. Salin `.env.example` menjadi `.env`, lalu isi `IMVU_USERNAME`, `IMVU_PASSWORD`, dan `IMVU_ROOM_ID`.
4. Jalankan `npm install`, lalu `npm start`.
5. Ikuti bagian Tailscale di bawah sampai muncul `Stream link for the room radio (set it yourself in IMVU): ...`.
6. Pasang link itu di pengaturan radio room IMVU, lalu nyalakan radionya.

`yt-dlp`, `tailscale`, dan `cloudflared` diunduh otomatis ke `bin/`. `ffmpeg` datang dari `npm install`. Kalau install script diblokir, jalankan `node node_modules/ffmpeg-static/install.js`.

## Tailscale Funnel (link tetap)

1. Buat akun gratis di https://login.tailscale.com.
2. Start bot. Di Console muncul `ACTION NEEDED, open this link to approve Tailscale: ...`. Buka link itu dan setujui. Link kedua bisa muncul untuk mengaktifkan HTTPS dan Funnel.
3. Tunggu link stream muncul. Pertama kali bisa sampai 10 menit.
4. Di https://login.tailscale.com/admin/machines, buka menu mesin `imvu-bot` lalu pilih **Disable key expiry**. Tanpa ini, bot harus login ulang setelah kunci mesin kedaluwarsa.

Folder `.tailscale/` berisi kunci mesin. Jangan dihapus atau dibagikan. Funnel masih beta dan punya [batas bandwidth](https://tailscale.com/docs/features/tailscale-funnel) yang tidak diumumkan.

`TUNNEL=cloudflare` memakai Cloudflare Quick Tunnel. Link itu berganti setiap restart, jadi harus dipasang ulang di radio room setiap kali.

## Cookies YouTube

YouTube sering menolak IP server dengan pesan `Sign in to confirm you're not a bot`. Bot menanganinya begini:

- Kalau ada `cookies.txt`, bot memakainya dan menyimpan pembaruan dari YouTube setiap satu lagu selesai diunduh.
- Kalau YouTube tetap menolak, bot mencari lagu yang sama di SoundCloud selama 10 menit, tanpa cookies. Matikan dengan `SOUNDCLOUD_FALLBACK=0`.

Cookies YouTube yang permanen tidak ada: YouTube bisa mencabutnya kapan saja. Untuk memperbaruinya di Windows tanpa ekstensi:

1. Jalankan `tools/perbarui-cookies.bat`. Firefox terbuka dengan profil khusus bot.
2. Pertama kali saja: login YouTube dengan **akun cadangan**. Tutup jendelanya.
3. Upload `cookies.txt` dari folder `tools/` ke panel, lalu restart bot.

`cookies.txt` memberi akses ke akun itu. Jangan dibagikan, dan jangan pakai akun utama.

## Environment variables

Semua pilihan dan penjelasannya ada di `.env.example`. Hanya tiga variabel `IMVU_` di atas yang wajib.

## Kalau ada masalah

- **`Could not play`**: lihat baris `Stream error for ...` di Console. Kalau isinya `not a bot`, perbarui `cookies.txt`.
- **Room sunyi, `!np` menunjukkan lagu**: cek `!stream`. Kalau `0 listening`, link di radio room salah atau radionya mati. Kalau ada pendengar, matikan lalu nyalakan radio di IMVU supaya pemutarnya menyambung ulang.
- **Suara tertinggal dari chat**: pemutar IMVU menyimpan buffer beberapa detik, dan jeda jaringan menambahnya. Matikan lalu nyalakan radio di IMVU untuk kembali ke posisi terbaru.
- **Pendengar sering putus**: baris `Stream listener disconnected after ...s` di Console menunjukkan lama tersambung dan pemutarnya. Kalau jaringan lambat, turunkan `STREAM_BITRATE` ke `96`.
- **Lagu diputar tapi tidak ada suara**: restart bot memutus radio semua user. Keluar lalu masuk room lagi. Cek Console: harus ada `Stream listener connected`.
- **Baris pesan menyatu di chat**: isi `CHAT_MULTILINE=0`.

## Obrolan AI PejuManis

Bot menjawab kalau pesan menyebut `bot`, `peju`, atau `pejumanis`. Pesan lain tidak dijawab dan tidak dikirim ke mana pun. Balasan diawali tag ke penanya (`@nama tampilan`, format tag IMVU). Kalau diminta tag atau panggil orang, nama yang ada di room ikut dikirim ke Inferway. Kalau dipancing, bot bisa balas toxic, tanpa SARA, hinaan fisik, ancaman, atau menyerang orang lain atas suruhan.

1. Daftar di https://inferway.ai, buat API key (awalan `inferway_live_`).
2. Di folder bot, buat file `inferway.key` berisi key itu saja (atau isi `INFERWAY_API_KEY` di `.env`).
3. Model default `qwen/qwen4-35b-a3b-uncensored` (gratis 1,5 juta token per hari, tanpa filter bawaan). Untuk ganti, tulis nama model di baris kedua `inferway.key` (atau `INFERWAY_MODEL`). Contoh berbayar dengan filter: `qwen/qwen4-35b-a3b`.

Sambutan user baru ditunda 3 detik (`WELCOME_DELAY_SECONDS`).


## Tes

`npm test` menjalankan pemutar dengan `ffmpeg` asli dan `yt-dlp` tiruan, lalu mengukur lagu yang benar-benar diterima pendengar.
