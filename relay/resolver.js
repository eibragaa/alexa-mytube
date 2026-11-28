'use strict';

/**
 * Resolvedor de YouTube Music usando apenas a API HTTPS interna do YouTube.
 * Compatível com Node 16, usado pela hospedagem Alexa-Hosted Skill.
 * Nenhuma credencial é necessária.
 */

const https = require('https');

const API_KEY = process.env.YOUTUBE_API_KEY || '';
const SEARCH_CLIENT = {
  clientName: 'ANDROID_MUSIC',
  clientVersion: '7.16.52',
  androidSdkVersion: 30,
  hl: 'pt',
  gl: 'BR'
};
const PLAYER_CLIENTS = [
  { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, hl: 'pt', gl: 'BR' },
  { clientName: 'ANDROID_VR', clientVersion: '1.60.19', androidSdkVersion: 32, hl: 'pt', gl: 'BR' },
  { clientName: 'ANDROID_MUSIC', clientVersion: '7.16.52', androidSdkVersion: 30, hl: 'pt', gl: 'BR' },
  { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.1.22D72', hl: 'pt', gl: 'BR' },
  { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0', hl: 'pt', gl: 'BR', thirdParty: { embedUrl: 'https://www.youtube.com/' } },
  { clientName: 'WEB_EMBEDDED_PLAYER', clientVersion: '1.20250310.00.00', hl: 'pt', gl: 'BR', thirdParty: { embedUrl: 'https://www.youtube.com/' } }
];

const CACHE_TTL_MS = 5 * 60 * 60 * 1000;
const cache = new Map();

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const request = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
          'user-agent': 'com.google.android.apps.youtube.music/7.16.52 (Linux; U; Android 11) gzip'
        },
        timeout: 9000
      },
      response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            resolve(JSON.parse(text));
          } catch (error) {
            reject(new Error('Resposta inválida do YouTube: ' + text.slice(0, 80)));
          }
        });
      }
    );
    request.on('timeout', () => request.destroy(new Error('Tempo esgotado ao consultar o YouTube')));
    request.on('error', reject);
    request.write(payload);
    request.end();
  });
}

function cleanQuery(song, artist) {
  const parts = [song, artist].filter(Boolean).map(s => String(s).trim()).filter(Boolean);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function artistFromSubtitle(subtitle) {
  if (!subtitle) return 'Desconhecido';
  const parts = String(subtitle).split('•').map(s => s.trim()).filter(Boolean);
  if (parts.length > 1 && /^(vídeo|música|álbum|single|ep)$/i.test(parts[0])) {
    return parts[1];
  }
  return parts[0] || 'Desconhecido';
}

async function searchTracks(query, limit) {
  const max = limit || 5;
  if (!query || !String(query).trim()) return [];

  const data = await postJson(
    'https://music.youtube.com/youtubei/v1/search?key=' + API_KEY + '&prettyPrint=false',
    { context: { client: SEARCH_CLIENT }, query: String(query).trim() }
  );

  const found = [];
  const seen = new Set();

  function visit(node) {
    if (!node || typeof node !== 'object') return;
    const endpoint = node.onTap && node.onTap.innertubeCommand && node.onTap.innertubeCommand.watchEndpoint;
    const id = endpoint && endpoint.videoId;
    if (id && typeof node.title === 'string' && !seen.has(id)) {
      seen.add(id);
      found.push({
        id: id,
        title: node.title,
        artist: artistFromSubtitle(node.subtitle),
        duration: null
      });
    }
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i += 1) {
      visit(node[keys[i]]);
    }
  }

  visit(data);
  return found.slice(0, max);
}

function pickFormat(formats) {
  const usable = (formats || []).filter(format => format.url && format.hasAudio !== false);
  const byItag = itag => usable.find(format => format.itag === itag);
  return byItag(140) || byItag(139) || byItag(141) || byItag(251) || byItag(250) || usable[0] || null;
}

async function resolveTrack(videoId) {
  if (!videoId) throw new Error('videoId ausente');

  const cached = cache.get(videoId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return Object.assign({}, cached.data, { fromCache: true });
  }

  let chosen = null;
  let lastReason = 'sem resposta';
  for (let i = 0; i < PLAYER_CLIENTS.length; i += 1) {
    const client = PLAYER_CLIENTS[i];
    try {
      const data = await postJson(
        'https://www.youtube.com/youtubei/v1/player?key=' + API_KEY + '&prettyPrint=false',
        {
          context: { client: client },
          videoId: videoId,
          contentCheckOk: true,
          racyCheckOk: true
        }
      );
      const status = data.playabilityStatus || {};
      const formats = (data.streamingData && data.streamingData.adaptiveFormats) || [];
      const format = pickFormat(formats);
      console.log('player', client.clientName, status.status, 'formatos', formats.length, 'url', !!format);
      if (status.status === 'OK' && format && format.url) {
        chosen = { data: data, format: format };
        break;
      }
      lastReason = status.reason || status.status || 'sem formato';
    } catch (error) {
      console.log('player', client.clientName, 'erro', error.message);
      lastReason = error.message;
    }
  }

  if (!chosen) {
    throw new Error('Vídeo indisponível: ' + lastReason);
  }

  const data = chosen.data;
  const format = chosen.format;

  const details = data.videoDetails || {};
  const result = {
    id: videoId,
    title: details.title || 'Música',
    artist: details.author || 'Desconhecido',
    streamUrl: format.url,
    itag: format.itag,
    durationSeconds: Number(details.lengthSeconds) || null
  };

  cache.set(videoId, { at: Date.now(), data: result });
  return result;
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
    return Object.assign({}, resolved, {
      queue: tracks.filter(track => track.id !== first.id)
    });
  }

  return Object.assign({}, resolved, { queue: tracks });
}

function clearCache() {
  cache.clear();
}

module.exports = {
  cleanQuery,
  searchTracks,
  resolveTrack,
  playQuery,
  clearCache
};
