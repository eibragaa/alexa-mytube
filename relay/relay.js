'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { URL } = require('url');
const resolver = require('./resolver');
const TOKEN = process.env.YTM_TOKEN || fs.readFileSync(path.join(__dirname, 'token.txt'), 'utf8').trim();
const PORT = 8766;
function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (error) { reject(new Error('JSON invalido')); }
    });
    request.on('error', reject);
  });
}
// A URL da API interna so entrega o primeiro 1 MiB; o yt-dlp devolve uma
// URL que aceita range em qualquer offset, necessaria para o Echo.
const { execFile } = require('child_process');
const RESOLVE_SCRIPT = path.join(__dirname, 'resolve_url.py');
const STATION_SCRIPT = path.join(__dirname, 'station.py');
const URL_CACHE_TTL = 4 * 60 * 60 * 1000;
const STATION_CACHE_TTL = 24 * 60 * 60 * 1000;
const urlCache = new Map();
const stationCache = new Map();

async function readStation(videoId, limit) {
  const key = videoId + ':' + limit;
  const cached = stationCache.get(key);
  if (cached && Date.now() - cached.at < STATION_CACHE_TTL) return cached.data;
  const data = await new Promise((resolve, reject) => {
    execFile('/usr/bin/python3', [STATION_SCRIPT, videoId, String(limit)],
      { timeout: 60000, maxBuffer: 400000 }, (error, stdout, stderr) => {
        if (error) return reject(new Error('yt-dlp: ' + String(stderr || error.message).slice(0, 160)));
        try { resolve(JSON.parse(stdout)); }
        catch (parseError) { reject(new Error('yt-dlp: resposta invalida')); }
      });
  });
  if (data && Array.isArray(data.tracks) && data.tracks.length) {
    stationCache.set(key, { at: Date.now(), data });
  }
  return data;
}
async function resolveAudioUrl(videoId) {
  const cached = urlCache.get(videoId);
  if (cached && Date.now() - cached.at < URL_CACHE_TTL) return cached.data;
  const data = await new Promise((resolve, reject) => {
    execFile('/usr/bin/python3', [RESOLVE_SCRIPT, videoId],
      { timeout: 45000, maxBuffer: 200000 }, (error, stdout, stderr) => {
        if (error) return reject(new Error('yt-dlp: ' + String(stderr || error.message).slice(0, 160)));
        try { resolve(JSON.parse(stdout)); }
        catch (parseError) { reject(new Error('yt-dlp: resposta invalida')); }
      });
  });
  if (data && data.url) urlCache.set(videoId, { at: Date.now(), data });
  return data;
}
function streamFrom(upstreamUrl, headers, response, redirects, headOnly) {
  if (redirects > 5) {
    if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain' });
    response.end('Stream: muitos redirecionamentos');
    return;
  }
  https.get(upstreamUrl, { headers }, upstream => {
    const status = upstream.statusCode || 200;
    if ([301, 302, 303, 307, 308].includes(status) && upstream.headers.location) {
      upstream.resume();
      streamFrom(new URL(upstream.headers.location, upstreamUrl), headers, response, redirects + 1, headOnly);
      return;
    }
    const outbound = {
      'content-type': upstream.headers['content-type'] || 'audio/mp4',
      'accept-ranges': 'bytes',
      'cache-control': 'no-store'
    };
    for (const key of ['content-length', 'content-range']) {
      if (upstream.headers[key]) outbound[key] = upstream.headers[key];
    }
    response.writeHead(status, outbound);
    if (headOnly) {
      response.end();
      upstream.resume();
      return;
    }
    upstream.pipe(response);
  }).on('error', error => {
    if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain' });
    response.end('Stream: ' + error.message);
  });
}
function send(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  response.end(body);
}
const server = http.createServer(async (request, response) => {
  if ((request.method === 'GET' || request.method === 'HEAD') && (request.url || '').startsWith('/stream')) {
    try {
      const query = new URL(request.url, 'http://localhost').searchParams;
      const videoId = query.get('videoId');
      if (!videoId) { send(response, 400, { error: 'videoId ausente' }); return; }
      const track = await resolveAudioUrl(videoId);
      const headers = { 'user-agent': 'Mozilla/5.0' };
      if (request.headers.range) headers.range = request.headers.range;
      streamFrom(new URL(track.url), headers, response, 0, request.method === 'HEAD');
    } catch (error) {
      if (!response.headersSent) response.writeHead(500, { 'content-type': 'text/plain' });
      response.end(error.message);
    }
    return;
  }
  if (request.headers['x-ytm-token'] !== TOKEN) { send(response, 401, { error: 'unauthorized' }); return; }
  if (request.method !== 'POST') { send(response, 404, { error: 'not found' }); return; }
  try {
    const body = await readBody(request);
    if (request.url === '/resolve') { send(response, 200, await resolver.resolveTrack(body.videoId)); return; }
    if (request.url === '/search') { send(response, 200, { tracks: await resolver.searchTracks(body.query, body.limit || 5) }); return; }
    const videoId = body.videoId;
    if (request.url === '/station' && typeof videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      const limit = Math.min(80, Math.max(5, Number(body.limit) || 50));
      send(response, 200, await readStation(videoId, limit));
      return;
    }
    send(response, 404, { error: 'not found' });
  } catch (error) { send(response, 500, { error: error.message }); }
});
server.listen(PORT, '127.0.0.1', () => console.log('ytm relay listening on 127.0.0.1:' + PORT));
