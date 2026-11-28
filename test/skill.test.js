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
      application: { applicationId: 'amzn1.ask.skill.test' },
      attributes: {},
      user: { userId: 'amzn1.ask.account.test' }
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
  const attrs = await adapter.getAttributes(envelope({ type: 'LaunchRequest' }));
  assert.strictEqual(attrs.player.queue.length, 2);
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
  assert.ok(directive.audioItem.stream.token.startsWith('vid2:'));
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
