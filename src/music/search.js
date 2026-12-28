import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStreamUrl } from './stream.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Baca daftar stasiun dari stations.json (atau STATIONS_FILE). */
export function loadStations(file = process.env.STATIONS_FILE || path.join(ROOT, 'stations.json')) {
  try {
    if (!existsSync(file)) return [];
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(data)) return [];
    return data
      .filter((station) => station && typeof station.url === 'string' && isStreamUrl(station.url))
      .map((station) => ({
        title: String(station.title || station.name || station.url),
        url: station.url.trim(),
      }));
  } catch (error) {
    console.error('Could not read stations file:', error.message);
    return [];
  }
}

/**
 * Ubah input !play menjadi track { title, url }.
 * Input bisa berupa URL stream MP3 langsung, atau nama stasiun di stations.json.
 */
export function resolveTrack(input, stations = loadStations()) {
  const text = (input || '').trim();
  if (!text) return null;

  if (isStreamUrl(text)) {
    return { title: text, url: text };
  }

  const query = text.toLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  let best = null;
  let bestScore = 0;

  for (const station of stations) {
    const title = station.title.toLowerCase();
    let score = 0;
    if (title === query) score += 100;
    if (title.includes(query)) score += 10;
    for (const word of words) {
      if (title.includes(word)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = station;
    }
  }

  return best;
}
