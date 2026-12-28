const API_BASE = 'https://api.audius.co/v1';

function appName() {
  return (process.env.AUDIUS_APP_NAME || 'imvu-radio-bot').trim() || 'imvu-radio-bot';
}

function streamUrl(trackId) {
  const params = new URLSearchParams({ app_name: appName() });
  return `${API_BASE}/tracks/${encodeURIComponent(trackId)}/stream?${params}`;
}

/**
 * Cari lagu di Audius (katalog musik terbuka, stream MP3 penuh).
 * Mengembalikan track pertama yang bisa di-stream dan tidak terkunci.
 * @returns {Promise<{title: string, url: string, duration: number} | null>}
 */
export async function searchAudius(query) {
  const text = (query || '').trim();
  if (!text) return null;

  const app = appName();
  const params = new URLSearchParams({ query: text, limit: '5', app_name: app });
  const response = await fetch(`${API_BASE}/tracks/search?${params}`, {
    headers: { 'User-Agent': `${app} (IMVU room radio bot)`, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Audius search HTTP ${response.status}`);

  const body = await response.json();
  const track = (Array.isArray(body?.data) ? body.data : []).find(
    (item) => item && item.is_streamable !== false && !item.is_stream_gated
  );
  if (!track) return null;

  const artist = track.user?.name || track.user?.handle || '';
  const name = String(track.title || 'Unknown title');
  const duration = Number(track.duration);

  return {
    title: artist ? `${artist} - ${name}` : name,
    url: streamUrl(track.id),
    duration: duration > 0 ? duration : 0,
  };
}
