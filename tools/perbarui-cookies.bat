@echo off
rem Membuat cookies.txt YouTube untuk bot tanpa ekstensi browser.
rem Butuh Firefox. Login disimpan di profil khusus, terpisah dari Firefox harian.
setlocal
cd /d "%~dp0"

set "FF=%ProgramFiles%\Mozilla Firefox\firefox.exe"
if not exist "%FF%" set "FF=%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe"
if not exist "%FF%" set "FF=%LocalAppData%\Mozilla Firefox\firefox.exe"
if not exist "%FF%" (
  echo Firefox tidak ditemukan. Pasang dari https://www.mozilla.org/firefox
  pause
  exit /b 1
)

if not exist yt-dlp.exe (
  echo Mengunduh yt-dlp dari rilis resmi GitHub...
  curl.exe -fL -o yt-dlp.exe https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe
  if errorlevel 1 (
    del yt-dlp.exe 2>nul
    echo Unduhan gagal. Cek internet lalu coba lagi.
    pause
    exit /b 1
  )
)

if not exist profil-bot mkdir profil-bot
echo.
echo Firefox akan terbuka. Login YouTube dengan akun cadangan, lalu TUTUP jendelanya.
echo Kalau sudah pernah login, langsung tutup saja.
start "" /wait "%FF%" -no-remote -profile "%~dp0profil-bot" https://www.youtube.com
echo Kalau Firefox sudah ditutup, tekan tombol apa saja.
pause >nul

del semua-cookies.txt 2>nul
yt-dlp.exe --cookies-from-browser "firefox:%~dp0profil-bot" --cookies semua-cookies.txt --simulate --flat-playlist --playlist-end 1 "https://www.youtube.com/feed/history" >nul
if not exist semua-cookies.txt (
  echo Cookies tidak terbaca. Pastikan jendela Firefox bot sudah ditutup.
  pause
  exit /b 1
)

rem Hanya cookies YouTube yang disimpan.
> cookies.txt echo # Netscape HTTP Cookie File
findstr /C:"youtube.com" semua-cookies.txt >> cookies.txt
del semua-cookies.txt

findstr /C:"SAPISID" cookies.txt >nul
if errorlevel 1 (
  echo Belum login YouTube. Jalankan file ini lagi dan login dulu.
  del cookies.txt
  pause
  exit /b 1
)
echo.
echo Selesai. Upload cookies.txt di folder ini ke panel, lalu restart bot.
echo Jangan kirim cookies.txt atau folder profil-bot ke siapa pun.
pause
