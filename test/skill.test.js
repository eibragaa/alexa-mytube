'use strict';

const assert = require('assert');

const resolver = require('../lambda/resolver');

resolver.playQuery = async query => ({
  id: 'vid1',
  title: 'Shape of You',
  artist: 'Ed Sheeran',
  streamUrl: 'https://example.com/vid1.m4a',
  queue: [
    { id: 'vid1', title: 'Shape of You', artist: 'Ed Sheeran' },
    { id: 'vid2', title: 'Perfect', artist: 'Ed Sheeran' }
  ],
  query
});

resolver.resolveTrack = async id => ({
  id,
  title: `Faixa ${id}`,
  artist: 'Artista',
  streamUrl: `https://example.com/${id}.m4a`
});

resolver.stationFor = async videoId => ([
  { id: videoId, title: 'Raiz', artist: 'Artista' },
  { id: 'station2', title: 'Segunda da estação', artist: 'Artista' },
  { id: 'station3', title: 'Terceira da estação', artist: 'Artista' }
]);

const { buildSkill } = require('../lambda/index').__test;

class MemoryAdapter {
  constructor() {
    this.store = {};
  }
  key(requestEnvelope) {
    const session = requestEnvelope.session || {};
    return ((session.user || {}).userId) || 'anon';
  }
  async getAttributes(requestEnvelope) {
    return this.store[this.key(requestEnvelope)] || {};
  }
  async saveAttributes(requestEnvelope, attributes) {
    this.store[this.key(requestEnvelope)] = JSON.parse(JSON.stringify(attributes));
  }
}

function envelope(request) {
  return {
    version: '1.0',
    session: {
      new: false,
      sessionId: 'SessionId.abc',
      application: { applicationId: 'amzn1.ask.skill.example' },
      attributes: {},
      user: { userId: 'amzn1.ask.account.example' }
    },
    request: Object.assign({
      requestId: 'EdwRequestId.abc',
      timestamp: new Date().toISOString(),
      locale: 'pt-BR'
    }, request)
  };
}

function intent(name, slots) {
  return envelope({ type: 'IntentRequest', intent: { name, slots: slots || {} } });
}

const adapter = new MemoryAdapter();
const skill = buildSkill(adapter);

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('LaunchRequest fala saudação', async () => {
  const response = await skill.invoke(envelope({ type: 'LaunchRequest' }), {});
  assert.ok(response.response.outputSpeech.ssml.includes('Pronto'), 'saudação ausente');
});

test('PlaySongIntent toca e salva fila', async () => {
  const response = await skill.invoke(intent('PlaySongIntent', { song: { name: 'song', value: 'Shape of You' } }), {});
  const directive = response.response.directives.find(d => d.type === 'AudioPlayer.Play');
  assert.ok(directive, 'directive AudioPlayer.Play ausente');
  assert.strictEqual(directive.playBehavior, 'REPLACE_ALL');
  assert.ok(directive.audioItem.stream.url.startsWith('https://'));
  assert.ok(directive.audioItem.stream.token.startsWith('vid1:'));
  assert.ok(response.response.outputSpeech.ssml.includes('Estação criada'));
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.queue.length, 3);
  assert.strictEqual(attrs.player.station, true);
  assert.strictEqual(attrs.player.index, 0);
});

test('AMAZON.PauseIntent para o áudio', async () => {
  const response = await skill.invoke(intent('AMAZON.PauseIntent'), {});
  assert.ok(response.response.directives.some(d => d.type === 'AudioPlayer.Stop'));
});

test('AMAZON.NextIntent avança na fila', async () => {
  const response = await skill.invoke(intent('AMAZON.NextIntent'), {});
  const directive = response.response.directives.find(d => d.type === 'AudioPlayer.Play');
  assert.ok(directive, 'próxima não tocou');
  assert.ok(directive.audioItem.stream.token.startsWith('station2:1'));
});

test('PlaybackNearlyFinished enfileira próxima', async () => {
  await skill.invoke(intent('PlaySongIntent', { song: { name: 'song', value: 'Shape of You' } }), {});
  const response = await skill.invoke(envelope({ type: 'AudioPlayer.PlaybackNearlyFinished' }), {});
  const directives = (response.response && response.response.directives) || [];
  const directive = directives.find(d => d.type === 'AudioPlayer.Play');
  assert.ok(directive, 'enqueue ausente');
  assert.strictEqual(directive.playBehavior, 'ENQUEUE');
});

test('PlaybackStopped guarda posição', async () => {
  await skill.invoke(envelope({ type: 'AudioPlayer.PlaybackStopped', offsetInMilliseconds: 42000 }), {});
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.offsetMs, 42000);
});

test('AMAZON.ResumeIntent retoma do ponto salvo', async () => {
  const response = await skill.invoke(intent('AMAZON.ResumeIntent'), {});
  const directive = response.response.directives.find(d => d.type === 'AudioPlayer.Play');
  assert.ok(directive, 'retomada sem directive');
  assert.strictEqual(directive.audioItem.stream.offsetInMilliseconds, 42000);
});

test('PlayArtistIntent usa o artista como busca', async () => {
  const original = resolver.playQuery;
  let received;
  resolver.playQuery = async query => {
    received = query;
    return original(query);
  };
  const response = await skill.invoke(intent('PlayArtistIntent', { artist: { name: 'artist', value: 'Ed Sheeran' } }), {});
  assert.ok(response.response.directives.some(d => d.type === 'AudioPlayer.Play'));
  assert.strictEqual(received, 'Ed Sheeran');
  resolver.playQuery = original;
});

test('StationFromSongIntent monta estação e fala', async () => {
  const response = await skill.invoke(intent('StationFromSongIntent', { song: { name: 'song', value: 'Emaús' } }), {});
  const directive = response.response.directives.find(d => d.type === 'AudioPlayer.Play');
  assert.ok(directive, 'estação sem directive');
  assert.strictEqual(directive.playBehavior, 'REPLACE_ALL');
  assert.ok(response.response.outputSpeech.ssml.includes('Estação'), 'fala da estação ausente');
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.station, true);
  assert.strictEqual(attrs.player.seedId, 'vid1');
  assert.strictEqual(attrs.player.queue.length, 3);
});

test('StationFromArtistIntent usa artista como semente', async () => {
  const original = resolver.playQuery;
  let received;
  resolver.playQuery = async query => {
    received = query;
    return original(query);
  };
  const response = await skill.invoke(intent('StationFromArtistIntent', { artist: { name: 'artist', value: 'Ed Sheeran' } }), {});
  assert.strictEqual(received, 'Ed Sheeran');
  assert.ok(response.response.outputSpeech.ssml.includes('Estação de Ed Sheeran'));
  resolver.playQuery = original;
});

test('PlaybackNearlyFinished enfileira sem avançar o índice salvo', async () => {
  await skill.invoke(intent('StationFromSongIntent', { song: { name: 'song', value: 'Emaús' } }), {});
  const response = await skill.invoke(envelope({ type: 'AudioPlayer.PlaybackNearlyFinished' }), {});
  const directive = (response.response.directives || []).find(d => d.type === 'AudioPlayer.Play');
  assert.ok(directive, 'enqueue da estação ausente');
  assert.strictEqual(directive.playBehavior, 'ENQUEUE');
  assert.ok(directive.audioItem.stream.token.startsWith('station2:1'));
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.index, 0);
});

test('PlaybackStarted alinha o índice ao token', async () => {
  await skill.invoke(envelope({ type: 'AudioPlayer.PlaybackStarted', token: 'station2:1' }), {});
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.index, 1);
  assert.strictEqual(attrs.player.current.id, 'station2');
  assert.strictEqual(attrs.player.offsetMs, 0);
});

test('Estação renova a lista ao chegar ao fim', async () => {
  await skill.invoke(intent('StationFromSongIntent', { song: { name: 'song', value: 'Emaús' } }), {});
  const original = resolver.stationFor;
  resolver.stationFor = async () => ([
    { id: 'novo1', title: 'Nova', artist: 'A' },
    { id: 'novo2', title: 'Nova 2', artist: 'A' }
  ]);
  await skill.invoke(envelope({ type: 'AudioPlayer.PlaybackStarted', token: 'station3:2' }), {});
  const response = await skill.invoke(envelope({ type: 'AudioPlayer.PlaybackNearlyFinished' }), {});
  const directive = (response.response.directives || []).find(d => d.type === 'AudioPlayer.Play');
  assert.ok(directive, 'renovação sem enqueue');
  assert.ok(directive.audioItem.stream.token.startsWith('novo1:0'));
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.refreshes, 1);
  assert.strictEqual(attrs.player.queue.length, 2);
  resolver.stationFor = original;
});

test('AMAZON.StopIntent encerra a estação', async () => {
  await skill.invoke(intent('StationFromSongIntent', { song: { name: 'song', value: 'Emaús' } }), {});
  const response = await skill.invoke(intent('AMAZON.StopIntent'), {});
  assert.ok(response.response.directives.some(d => d.type === 'AudioPlayer.Stop'));
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.station, false);
});

(async () => {
  let failures = 0;
  for (const item of tests) {
    try {
      await item.fn();
      console.log('PASS', item.name);
    } catch (error) {
      failures += 1;
      console.log('FAIL', item.name, '-', error.message);
    }
  }
  console.log(`\n${tests.length - failures}/${tests.length} testes passaram`);
  process.exit(failures ? 1 : 0);
})();
