import { Queue } from './music/queue.js';
import { Playlist } from './music/playlist.js';
import { TrackSource } from './music/source.js';
import { findSoundCloudMatch, ytdlpBinary } from './music/youtube.js';
import { card, nowPlayingCard } from './view.js';

const HISTORY_LIMIT = 20;
const PREFETCH_SECONDS = 45;
const MAX_RESUMES = 2;
const MAX_PLAYLIST_FAILURES = 3;
const PLAYLIST_RETRY_MS = 5 * 60_000;
const YOUTUBE_BLOCK_MS = 10 * 60_000;
const BOT_CHECK_RE = /confirm you.?re not a bot|cookies are no longer valid/i;

const needsDownload = (track) => track.type === 'youtube' || track.type === 'soundcloud';
const soundCloudOn = () => !/^(0|off|false|no)$/i.test((process.env.SOUNDCLOUD_FALLBACK || '').trim());

/**
 * Pemutar musik satu room. Bot tidak pernah menyentuh pengaturan radio room:
 * link stream dipasang manual sekali, dan semua lagu lewat stream itu.
 *
 * Urutan prioritas: request user, lalu playlist, lalu diam.
 */
export class RadioController {
  constructor(room, streamer, { playlist = new Playlist(), createSource } = {}) {
    this.room = room; // BotRoom
    this.streamer = streamer; // LocalStreamServer
    this.playlist = playlist;
    this.queue = new Queue();
    this.history = [];
    this.playing = null; // lagu yang terdengar sekarang
    this.loading = null; // lagu yang sedang disiapkan
    this.held = false; // true setelah !stop: playlist diam sampai ada perintah baru
    this.generation = 0;
    this.prefetched = null; // { url, source: Promise<TrackSource> }
    this.playlistFailures = 0;
    this.playlistRetryAt = 0;
    this.youtubeBlockedUntil = 0;
    this.soundHintGiven = false;
    this.createSource =
      createSource ??
      (async (track) =>
        new TrackSource({
          ytdlpPath: await ytdlpBinary(),
          url: track.url,
          useCookies: track.type === 'youtube',
        }));

    streamer.onTrackStart = () => this.#onStart();
    streamer.onTrackEnd = () => this.#onEnd();
    streamer.onTrackError = (error, meta, elapsed) => this.#onError(error, elapsed);
    streamer.onListener = () => this.wakePlaylist();
    this.timer = setInterval(() => this.#tick(), 2000);
    this.timer.unref?.();
  }

  /** Lagu yang sedang diputar atau disiapkan. */
  get current() {
    return this.playing ?? this.loading;
  }

  get paused() {
    return this.streamer.status === 'paused';
  }

  get elapsedSeconds() {
    return this.playing ? this.streamer.elapsedSeconds : 0;
  }

  /** True jika request user sedang diputar atau disiapkan. Stasiun radio tidak pernah selesai, jadi boleh diganti. */
  get #busy() {
    const track = this.loading ?? this.playing;
    return Boolean(track?.request && !track.live);
  }

  /**
   * Request dari user. Lagu playlist langsung digantikan; request lain mengantre.
   * @returns {{ status: 'loading' } | { status: 'queued', position: number }}
   */
  play(track, requestedBy = '') {
    this.held = false;
    const request = { ...track, requestedBy, request: true, resumes: 0 };
    if (this.#busy || this.queue.size > 0) {
      this.queue.add(request);
      return { status: 'queued', position: this.queue.size };
    }
    void this.#load(request);
    return { status: 'loading' };
  }

  /** Lewati lagu sekarang. Mengembalikan lagu berikutnya, atau null jika tidak ada. */
  skip() {
    return this.#next({ silence: true });
  }

  /** Putar lagi lagu sebelumnya. Null jika belum ada riwayat. */
  previous() {
    if (this.history.length < 2) return null;
    this.history.pop();
    const track = { ...this.history.pop(), resumes: 0 };
    void this.#load(track);
    return track;
  }

  /** Hentikan musik, kosongkan antrean, dan tahan playlist. */
  stop() {
    this.held = true;
    this.queue.clear();
    this.history = [];
    this.#idle();
  }

  pause() {
    return Boolean(this.playing) && this.streamer.pause();
  }

  resume() {
    return this.streamer.resume();
  }

  /** Mulai playlist jika tidak ada lagu, playlist aktif, dan ada pendengar. */
  wakePlaylist() {
    if (!this.current && this.queue.size === 0) this.#next();
  }

  #canPlayPlaylist() {
    return (
      this.playlist.enabled &&
      this.playlist.size > 0 &&
      !this.held &&
      this.streamer.listenerCount > 0 &&
      Date.now() >= this.playlistRetryAt
    );
  }

  #upcoming() {
    return this.queue.upcoming[0] ?? (this.#canPlayPlaylist() ? this.playlist.peek() : null);
  }

  #next({ silence = false } = {}) {
    let track = this.queue.shift();
    if (!track && this.#canPlayPlaylist()) track = { ...this.playlist.next(), request: false, resumes: 0 };
    if (!track) {
      this.#idle();
      return null;
    }
    if (silence) {
      this.streamer.stopTrack();
      this.playing = null;
    }
    void this.#load(track);
    return track;
  }

  #idle() {
    this.generation++;
    this.playing = null;
    this.loading = null;
    this.#dropPrefetch();
    this.streamer.stopTrack();
  }

  #dropPrefetch() {
    void this.prefetched?.source.then((source) => source.destroy(), () => {});
    this.prefetched = null;
  }

  #takeSource(track) {
    const ready = this.prefetched;
    if (ready?.url === track.url) {
      this.prefetched = null;
      return ready.source;
    }
    return this.createSource(track);
  }

  /** Siapkan audio, lalu ganti lagu yang terdengar begitu audio pertama tersedia. */
  async #load(track, startAt = 0) {
    const generation = ++this.generation;
    this.loading = track;
    let source = null;
    try {
      if (needsDownload(track)) {
        if (track.type === 'youtube' && Date.now() < this.youtubeBlockedUntil) {
          const replacement = await this.#soundCloudVersion(track);
          if (generation !== this.generation) return;
          if (replacement) return void this.#load(replacement);
        }
        source = await this.#takeSource(track);
        if (generation === this.generation) await source.ready;
      }
      if (generation !== this.generation) {
        source?.destroy();
        return;
      }
      this.loading = null;
      this.playing = { ...track, announced: track.resumes > 0 };
      if (source) this.streamer.playSource({ source, title: track.title, url: track.url, startAt });
      else this.streamer.playUrl({ title: track.title, url: track.url });
    } catch (error) {
      source?.destroy();
      if (generation !== this.generation) return;
      this.loading = null;
      await this.#fail(track, error, 0);
    }
  }

  async #soundCloudVersion(track) {
    if (track.type !== 'youtube' || !soundCloudOn()) return null;
    const match = await findSoundCloudMatch(track).catch((error) => {
      console.warn('SoundCloud search failed:', error.message);
      return null;
    });
    return match && { ...track, ...match, resumes: 0 };
  }

  /** Lagu gagal: lanjutkan dari detik terakhir, coba SoundCloud, atau lewati. */
  async #fail(track, error, elapsed) {
    console.error(`Stream error for "${track.title}" at ${elapsed}s:`, error.message);

    if (elapsed > 0) {
      if (track.duration > 0 && elapsed >= track.duration - 2) return void this.#next();
      if (track.resumes < MAX_RESUMES) {
        const startAt = needsDownload(track) ? elapsed : 0;
        console.log(`Resuming "${track.title}" from ${startAt}s.`);
        return void this.#load({ ...track, resumes: track.resumes + 1 }, startAt);
      }
    }
    if (track.type === 'youtube' && BOT_CHECK_RE.test(error.message)) {
      this.youtubeBlockedUntil = Date.now() + YOUTUBE_BLOCK_MS;
      console.warn('YouTube refused this server. Renew cookies.txt (see README). Using SoundCloud for 10 minutes.');
    }

    const generation = ++this.generation;
    this.loading = track;
    const replacement = elapsed > 0 ? null : await this.#soundCloudVersion(track);
    if (generation !== this.generation) return;
    if (replacement) {
      console.log(`Using SoundCloud for "${track.title}": ${replacement.url}`);
      return void this.#load(replacement);
    }
    this.loading = null;

    if (track.request) {
      this.#say(`❌ Could not play: ${track.title}`);
    } else if (++this.playlistFailures >= Math.min(MAX_PLAYLIST_FAILURES, this.playlist.size)) {
      this.playlistFailures = 0;
      this.playlistRetryAt = Date.now() + PLAYLIST_RETRY_MS;
      console.warn('Playlist songs keep failing. Trying again in 5 minutes.');
    }
    // Lagu playlist yang masih terdengar tetap jalan jika request yang menggantikannya gagal.
    if (!this.playing || this.queue.size > 0) this.#next();
  }

  #onStart() {
    const track = this.playing;
    if (!track) return;
    if (!track.request) this.playlistFailures = 0;
    if (track.announced) return;
    track.announced = true;
    this.history.push(track);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.#say(card(nowPlayingCard(track), this.#soundHint()));
  }

  /**
   * Restart bot memutus semua radio, dan IMVU baru menyambung lagi saat user masuk ulang.
   * Tanpa petunjuk ini lagu terlihat diputar padahal tidak ada yang mendengar.
   */
  #soundHint() {
    const listeners = this.streamer.listenerCount;
    if (listeners === 0) return '🔇 Belum ada radio yang tersambung. Keluar lalu masuk room lagi biar ada suara';
    const people = (this.room.participants?.size ?? 0) - 1; // tanpa bot
    if (this.soundHintGiven || listeners >= people) return '';
    this.soundHintGiven = true;
    return '🔇 Tidak ada suara? Keluar lalu masuk room lagi';
  }

  #onEnd() {
    this.playing = null;
    if (!this.loading) this.#next();
  }

  #onError(error, elapsed) {
    const track = this.playing;
    this.playing = null;
    // Pengganti sudah disiapkan, jadi lagu ini tidak perlu diselamatkan.
    if (track && !this.loading) void this.#fail(track, error, elapsed);
  }

  /** Siapkan lagu berikutnya menjelang akhir lagu; coba lagi playlist yang sempat gagal. */
  #tick() {
    if (!this.current) return this.wakePlaylist();
    const track = this.playing;
    if (!track?.duration || this.loading) return;
    if (track.duration - this.streamer.elapsedSeconds > PREFETCH_SECONDS) return;
    const next = this.#upcoming();
    if (this.prefetched) {
      if (this.prefetched.url === next?.url) return;
      this.#dropPrefetch();
    }
    if (!next || !needsDownload(next) || Date.now() < this.youtubeBlockedUntil) return;
    const source = this.createSource(next);
    source.catch(() => {});
    this.prefetched = { url: next.url, source };
  }

  #say(text) {
    this.room.say(text).catch((error) => console.warn('Could not send chat message:', error.message));
  }

  destroy() {
    clearInterval(this.timer);
    this.#idle();
  }
}
