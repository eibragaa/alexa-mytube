'use strict';

const assert = require('assert');
const resolver = require('../lambda/resolver');

(async () => {
  const query = process.argv[2] || 'Shape of You Ed Sheeran';
  console.log('Buscando:', query);

  const tracks = await resolver.searchTracks(query, 3);
  assert.ok(tracks.length, 'nenhuma faixa encontrada');
  console.log('Faixas:', tracks.map(t => `${t.title} - ${t.artist}`).join(' | '));

  const resolved = await resolver.resolveTrack(tracks[0].id);
  console.log('URL HTTPS:', resolved.streamUrl.startsWith('https://'), 'itag:', resolved.itag);
  assert.ok(resolved.streamUrl.startsWith('https://'), 'URL nao HTTPS');

  const response = await fetch(resolved.streamUrl, { headers: { Range: 'bytes=0-2047' } });
  console.log('HTTP:', response.status, 'tipo:', response.headers.get('content-type'));
  assert.ok([200, 206].includes(response.status), 'stream nao respondeu com audio');
  await response.arrayBuffer();

  console.log('OK: resolucao e stream funcionais');
})().catch(error => {
  console.error('FALHA:', error.message);
  process.exit(1);
});
