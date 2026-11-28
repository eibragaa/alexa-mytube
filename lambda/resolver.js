'use strict';
/**
 * Resolvedor da Lambda: delega busca e stream ao relay publico do servidor.
 * O YouTube bloqueia o IP da AWS, mas nao bloqueia o IP do servidor.
 */
const https = require('https');
const HOST = process.env.RELAY_HOST || 'seu-relay.example.com';
const PORT = 443;
const PREFIX = '/relay';
const TOKEN = process.env.YTM_TOKEN || '';
const CACHE_TTL_MS = 5 * 60 * 60 * 1000;
const cache = new Map();

function postJson(endpoint, body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const request = https.request({
      host: HOST,
      port: PORT,
      path: PREFIX + endpoint,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload),
        'x-ytm-token': TOKEN
      },
      timeout: 12000
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (response.statusCode !== 200) {
          reject(new Error('Relay HTTP ' + response.statusCode + ': ' + text.slice(0, 120)));
          return;
        }
        try { resolve(JSON.parse(text)); }
        catch (error) { reject(new Error('Relay resposta invalida')); }
      });
    });
    request.on('timeout', () => request.destroy(new Error('Relay tempo esgotado')));
    request.on('error', reject);
    request.write(payload);
    request.end();
  });
}

function cleanQuery(song, artist) {
  const parts = [song, artist].filter(Boolean).map(s => String(s).trim()).filter(Boolean);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

async function searchTracks(query, limit) {
  if (!query || !String(query).trim()) return [];
  const result = await postJson('/search', { query: String(query).trim(), limit: limit || 5 });
  return (result && result.tracks) || [];
}

async function resolveTrack(videoId) {
  if (!videoId) throw new Error('videoId ausente');
  const cached = cache.get(videoId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return Object.assign({}, cached.data, { fromCache: true });
  }
  const data = await postJson('/resolve', { videoId: videoId });
  if (!data || !data.streamUrl) throw new Error('Relay sem URL de audio');
  const result = {
    id: videoId,
    title: data.title || 'Musica',
    artist: data.artist || 'Desconhecido',
    streamUrl: 'https://' + HOST + PREFIX + '/stream?videoId=' + encodeURIComponent(videoId),
    itag: data.itag,
    durationSeconds: data.durationSeconds || null
  };
  cache.set(videoId, { at: Date.now(), data: result });
  return result;
}

async function stationFor(videoId, limit) {
  if (!videoId) return [];
  const result = await postJson('/station', { videoId: videoId, limit: limit || 50 });
  return (result && result.tracks) || [];
}

async function playQuery(query) {
  const tracks = await searchTracks(query, 5);
  if (!tracks.length) return null;
  const first = tracks[0];
  let resolved;
  try {
    resolved = await resolveTrack(first.id);
  } catch (error) {
    const fallback = tracks.find(track => track.id !== first.id);
    if (!fallback) throw error;
    resolved = await resolveTrack(fallback.id);
    return Object.assign({}, resolved, { queue: tracks.filter(track => track.id !== first.id) });
  }
  return Object.assign({}, resolved, { queue: tracks });
}

function clearCache() { cache.clear(); }

module.exports = { cleanQuery, searchTracks, resolveTrack, playQuery, stationFor, clearCache };
