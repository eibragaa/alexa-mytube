'use strict';

const Alexa = require('ask-sdk-core');
const { S3PersistenceAdapter } = require('ask-sdk-s3-persistence-adapter');
const resolver = require('./resolver');

const persistenceAdapter = new S3PersistenceAdapter({
  bucketName: process.env.S3_PERSISTENCE_BUCKET || 'ytmusic-local-dev'
});

const EMPTY_STATE = {
  queue: [], index: 0, current: null, offsetMs: 0,
  station: false, seedId: null, refreshes: 0
};

async function loadState(handlerInput) {
  const attrs = await handlerInput.attributesManager.getPersistentAttributes();
  if (!attrs.player) return { ...EMPTY_STATE };
  return {
    queue: Array.isArray(attrs.player.queue) ? attrs.player.queue : [],
    index: Number(attrs.player.index) || 0,
    current: attrs.player.current || null,
    offsetMs: Number(attrs.player.offsetMs) || 0,
    station: Boolean(attrs.player.station),
    seedId: attrs.player.seedId || null,
    refreshes: Number(attrs.player.refreshes) || 0
  };
}

async function saveState(handlerInput, state) {
  const attrs = await handlerInput.attributesManager.getPersistentAttributes();
  attrs.player = state;
  handlerInput.attributesManager.setPersistentAttributes(attrs);
  await handlerInput.attributesManager.savePersistentAttributes();
}

function tokenFor(track, index) {
  return `${track.id}:${index}`;
}

function playDirective(state, behavior, offsetMs) {
  const track = state.current;
  if (!track || !track.streamUrl) return null;
  return {
    type: 'AudioPlayer.Play',
    playBehavior: behavior || 'REPLACE_ALL',
    audioItem: {
      stream: {
        token: tokenFor(track, state.index),
        url: track.streamUrl,
        offsetInMilliseconds: offsetMs || 0
      },
      metadata: {
        title: track.title || 'Música',
        subtitle: track.artist || 'YouTube Music'
      }
    }
  };
}

function playResponse(handlerInput, state, behavior, offsetMs, speech) {
  const directive = playDirective(state, behavior, offsetMs);
  const builder = handlerInput.responseBuilder;
  if (directive) {
    const title = (state.current && state.current.title) || 'a música';
    builder.speak(speech || `Tocando ${title}.`);
    builder.addDirective(directive);
  } else {
    builder.speak('Não consegui carregar o áudio agora.');
  }
  return builder.withShouldEndSession(true).getResponse();
}

function isRequestType(type) {
  return handlerInput => handlerInput.requestEnvelope.request.type === type;
}

function isIntent(name) {
  return handlerInput => {
    const request = handlerInput.requestEnvelope.request;
    return request.type === 'IntentRequest' && request.intent.name === name;
  };
}

function isOneOfIntents(names) {
  return handlerInput => {
    const request = handlerInput.requestEnvelope.request;
    return request.type === 'IntentRequest' && names.includes(request.intent.name);
  };
}

const LaunchRequestHandler = {
  canHandle: isRequestType('LaunchRequest'),
  async handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak('Pronto. Diga o nome de uma música ou de um artista.')
      .reprompt('Que música você quer ouvir?')
      .getResponse();
  }
};

const PlaySongIntentHandler = {
  canHandle: isIntent('PlaySongIntent'),
  async handle(handlerInput) {
    const slots = handlerInput.requestEnvelope.request.intent.slots || {};
    const song = (slots.song && slots.song.value) || Alexa.getSlotValue(handlerInput.requestEnvelope, 'song');
    if (!song) {
      return handlerInput.responseBuilder
        .speak('Que música você quer ouvir?')
        .reprompt('Diga o nome da música.')
        .getResponse();
    }

    try {
      const result = await resolver.playQuery(song);
      if (!result) {
        return handlerInput.responseBuilder
          .speak(`Não encontrei ${song} no YouTube Music. Tente outro nome.`)
          .getResponse();
      }

      const queue = (result.queue || []).map(item => ({
        id: item.id,
        title: item.title,
        artist: item.artist
      }));
      const state = {
        queue: queue.length ? queue : [{ id: result.id, title: result.title, artist: result.artist }],
        index: 0,
        current: { ...result },
        offsetMs: 0,
        station: false,
        seedId: null,
        refreshes: 0
      };
      await saveState(handlerInput, state);
      return playResponse(handlerInput, state);
    } catch (error) {
      console.error('PlaySongIntent:', error.message);
      return handlerInput.responseBuilder
        .speak('Não consegui buscar essa música agora. Tente de novo em instantes.')
        .getResponse();
    }
  }
};

const PlayArtistIntentHandler = {
  canHandle: isIntent('PlayArtistIntent'),
  async handle(handlerInput) {
    const slots = handlerInput.requestEnvelope.request.intent.slots || {};
    const artist = (slots.artist && slots.artist.value) || Alexa.getSlotValue(handlerInput.requestEnvelope, 'artist');
    if (!artist) {
      return handlerInput.responseBuilder
        .speak('De qual artista?')
        .reprompt('Diga o nome do artista.')
        .getResponse();
    }
    return PlaySongIntentHandler.handle({
      ...handlerInput,
      requestEnvelope: {
        ...handlerInput.requestEnvelope,
        request: {
          ...handlerInput.requestEnvelope.request,
          intent: { name: 'PlaySongIntent', slots: { song: { name: 'song', value: artist } } }
        }
      }
    });
  }
};

async function startStation(handlerInput, query, speechFor) {
  try {
    const result = await resolver.playQuery(query);
    if (!result) {
      return handlerInput.responseBuilder
        .speak(`Não encontrei ${query}. Tente outro nome.`)
        .getResponse();
    }
    let tracks = [];
    try {
      tracks = await resolver.stationFor(result.id, 50);
    } catch (error) {
      console.error('stationFor:', error.message);
    }
    const seed = { id: result.id, title: result.title, artist: result.artist };
    if (!tracks.length) {
      tracks = (result.queue || []).map(item => ({ id: item.id, title: item.title, artist: item.artist }));
    }
    if (!tracks.some(item => item.id === result.id)) tracks.unshift(seed);
    const state = {
      queue: tracks.slice(0, 50).map(item => ({ id: item.id, title: item.title, artist: item.artist })),
      index: 0,
      current: { ...result },
      offsetMs: 0,
      station: true,
      seedId: result.id,
      refreshes: 0
    };
    await saveState(handlerInput, state);
    return playResponse(handlerInput, state, 'REPLACE_ALL', 0, speechFor(result));
  } catch (error) {
    console.error('startStation:', error.message);
    return handlerInput.responseBuilder
      .speak('Não consegui montar a estação agora. Tente de novo em instantes.')
      .getResponse();
  }
}

const StationFromSongIntentHandler = {
  canHandle: isIntent('StationFromSongIntent'),
  async handle(handlerInput) {
    const slots = handlerInput.requestEnvelope.request.intent.slots || {};
    const song = (slots.song && slots.song.value) || Alexa.getSlotValue(handlerInput.requestEnvelope, 'song');
    if (!song) {
      return handlerInput.responseBuilder
        .speak('Com qual música você quer começar a estação?')
        .reprompt('Diga o nome da música.')
        .getResponse();
    }
    return startStation(handlerInput, song, track => `Estação com ${track.title}.`);
  }
};

const StationFromArtistIntentHandler = {
  canHandle: isIntent('StationFromArtistIntent'),
  async handle(handlerInput) {
    const slots = handlerInput.requestEnvelope.request.intent.slots || {};
    const artist = (slots.artist && slots.artist.value) || Alexa.getSlotValue(handlerInput.requestEnvelope, 'artist');
    if (!artist) {
      return handlerInput.responseBuilder
        .speak('De qual artista você quer a estação?')
        .reprompt('Diga o nome do artista.')
        .getResponse();
    }
    return startStation(handlerInput, artist, () => `Estação de ${artist}.`);
  }
};

const PauseIntentHandler = {
  canHandle: isOneOfIntents(['AMAZON.PauseIntent']),
  async handle(handlerInput) {
    return handlerInput.responseBuilder
      .addDirective({ type: 'AudioPlayer.Stop' })
      .speak('Pausado.')
      .withShouldEndSession(true)
      .getResponse();
  }
};

const StopIntentHandler = {
  canHandle: isOneOfIntents(['AMAZON.StopIntent', 'AMAZON.CancelIntent']),
  async handle(handlerInput) {
    const state = await loadState(handlerInput);
    await saveState(handlerInput, { ...EMPTY_STATE, offsetMs: state.offsetMs });
    return handlerInput.responseBuilder
      .addDirective({ type: 'AudioPlayer.Stop' })
      .speak('Pronto.')
      .withShouldEndSession(true)
      .getResponse();
  }
};

const ResumeIntentHandler = {
  canHandle: isOneOfIntents(['AMAZON.ResumeIntent']),
  async handle(handlerInput) {
    const state = await loadState(handlerInput);
    if (!state.current) {
      return handlerInput.responseBuilder.speak('Diga uma música para começar.').getResponse();
    }
    await saveState(handlerInput, { ...state, offsetMs: 0 });
    return playResponse(handlerInput, state, 'REPLACE_ALL', state.offsetMs);
  }
};

async function advance(handlerInput, step) {
  const state = await loadState(handlerInput);
  if (!state.queue.length) {
    return handlerInput.responseBuilder.speak('Não há uma fila ativa.').getResponse();
  }
  let index = state.index + step;
  if (index < 0) index = state.queue.length - 1;
  if (index >= state.queue.length) {
    return handlerInput.responseBuilder
      .addDirective({ type: 'AudioPlayer.Stop' })
      .speak('Chegou ao fim da fila.')
      .getResponse();
  }
  const item = state.queue[index];
  try {
    const resolved = await resolver.resolveTrack(item.id);
    const next = { ...state, index, current: { ...resolved }, offsetMs: 0 };
    await saveState(handlerInput, next);
    return playResponse(handlerInput, next);
  } catch (error) {
    console.error('advance:', error.message);
    return handlerInput.responseBuilder
      .speak('Não consegui carregar a próxima música.')
      .getResponse();
  }
}

const NextIntentHandler = {
  canHandle: isOneOfIntents(['AMAZON.NextIntent', 'NextIntent']),
  handle: handlerInput => advance(handlerInput, 1)
};

const PreviousIntentHandler = {
  canHandle: isOneOfIntents(['AMAZON.PreviousIntent', 'PreviousIntent']),
  handle: handlerInput => advance(handlerInput, -1)
};

const RepeatIntentHandler = {
  canHandle: isIntent('AMAZON.RepeatIntent'),
  async handle(handlerInput) {
    const state = await loadState(handlerInput);
    if (!state.current) {
      return handlerInput.responseBuilder.speak('Não há música para repetir.').getResponse();
    }
    return playResponse(handlerInput, { ...state, offsetMs: 0 }, 'REPLACE_ALL', 0);
  }
};

const HelpIntentHandler = {
  canHandle: isOneOfIntents(['AMAZON.HelpIntent']),
  async handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak('Diga, por exemplo, tocar Shape of You de Ed Sheeran, ou criar uma estação com essa música. Você também pode pedir a próxima, a anterior ou pausar.')
      .reprompt('Que música você quer ouvir?')
      .getResponse();
  }
};

const FallbackIntentHandler = {
  canHandle: isOneOfIntents(['AMAZON.FallbackIntent']),
  async handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak('Não entendi. Diga o nome de uma música.')
      .reprompt('Que música você quer ouvir?')
      .getResponse();
  }
};

const SessionEndedRequestHandler = {
  canHandle: isRequestType('SessionEndedRequest'),
  async handle() {
    return {};
  }
};

const PlaybackControllerHandler = {
  canHandle(handlerInput) {
    return handlerInput.requestEnvelope.request.type.startsWith('PlaybackController.');
  },
  async handle(handlerInput) {
    const name = handlerInput.requestEnvelope.request.type;
    if (name === 'PlaybackController.PlayCommandIssued') return ResumeIntentHandler.handle(handlerInput);
    if (name === 'PlaybackController.PauseCommandIssued') return PauseIntentHandler.handle(handlerInput);
    if (name === 'PlaybackController.NextCommandIssued') return advance(handlerInput, 1);
    if (name === 'PlaybackController.PreviousCommandIssued') return advance(handlerInput, -1);
    return {};
  }
};

async function enqueueAt(handlerInput, state, index) {
  const item = state.queue[index];
  if (!item) return null;
  const resolved = await resolver.resolveTrack(item.id);
  const next = { ...state, current: { ...resolved } };
  await saveState(handlerInput, next);
  return playDirective({ ...next, index }, 'ENQUEUE', 0);
}

function enqueueResponse(handlerInput, directive) {
  if (!directive) return {};
  return handlerInput.responseBuilder
    .addDirective(directive)
    .withShouldEndSession(true)
    .getResponse();
}

const AudioPlayerHandler = {
  canHandle(handlerInput) {
    return handlerInput.requestEnvelope.request.type.startsWith('AudioPlayer.');
  },
  async handle(handlerInput) {
    const request = handlerInput.requestEnvelope.request;
    const state = await loadState(handlerInput);

    if (request.type === 'AudioPlayer.PlaybackStarted') {
      const parts = String(request.token || '').split(':');
      const tokenIndex = parts.length > 1 ? Number(parts[1]) : NaN;
      const index = Number.isFinite(tokenIndex) ? tokenIndex : state.index;
      let current = state.current;
      const item = state.queue[index];
      if (item && (!current || current.id !== item.id)) {
        try {
          current = await resolver.resolveTrack(item.id);
        } catch (error) {
          console.error('PlaybackStarted resolve:', error.message);
          current = { ...item };
        }
      }
      await saveState(handlerInput, { ...state, index, current, offsetMs: 0 });
      return {};
    }

    if (request.type === 'AudioPlayer.PlaybackStopped') {
      const offset = (request.offsetInMilliseconds !== undefined && request.offsetInMilliseconds !== null)
        ? Number(request.offsetInMilliseconds)
        : 0;
      await saveState(handlerInput, { ...state, offsetMs: offset });
      return {};
    }

    if (request.type === 'AudioPlayer.PlaybackNearlyFinished') {
      const nextIndex = state.index + 1;
      if (nextIndex < state.queue.length) {
        try {
          return enqueueResponse(handlerInput, await enqueueAt(handlerInput, state, nextIndex));
        } catch (error) {
          console.error('ENQUEUE:', error.message);
          return {};
        }
      }
      if (!state.station || !state.seedId || state.refreshes >= 4) return {};
      try {
        const tracks = await resolver.stationFor(state.seedId, 50);
        if (!tracks.length) return {};
        const refreshed = {
          ...state,
          queue: tracks.slice(0, 50).map(item => ({ id: item.id, title: item.title, artist: item.artist })),
          index: -1,
          refreshes: state.refreshes + 1
        };
        return enqueueResponse(handlerInput, await enqueueAt(handlerInput, refreshed, 0));
      } catch (error) {
        console.error('STATION refresh:', error.message);
        return {};
      }
    }

    if (request.type === 'AudioPlayer.PlaybackFailed') {
      console.error('PlaybackFailed:', request.error && request.error.message);
      if (state.station) {
        return AudioPlayerHandler.handle({
          ...handlerInput,
          requestEnvelope: {
            ...handlerInput.requestEnvelope,
            request: { ...request, type: 'AudioPlayer.PlaybackNearlyFinished' }
          }
        });
      }
      return {};
    }

    return {};
  }
};

const ErrorHandler = {
  canHandle() {
    return true;
  },
  async handle(handlerInput, error) {
    console.error('ErrorHandler:', error && error.stack);
    return handlerInput.responseBuilder
      .speak('Houve um problema. Tente de novo.')
      .getResponse();
  }
};

function buildBuilder(adapter) {
  const builder = Alexa.SkillBuilders.custom()
    .addRequestHandlers(
      LaunchRequestHandler,
      PlaySongIntentHandler,
      PlayArtistIntentHandler,
      StationFromSongIntentHandler,
      StationFromArtistIntentHandler,
      PauseIntentHandler,
      StopIntentHandler,
      ResumeIntentHandler,
      NextIntentHandler,
      PreviousIntentHandler,
      RepeatIntentHandler,
      HelpIntentHandler,
      FallbackIntentHandler,
      SessionEndedRequestHandler,
      PlaybackControllerHandler,
      AudioPlayerHandler
    )
    .addErrorHandlers(ErrorHandler)
    .withPersistenceAdapter(adapter || persistenceAdapter);

  if (process.env.SKILL_ID) {
    builder.withSkillId(process.env.SKILL_ID);
  }
  return builder;
}

function buildSkill(adapter) {
  return buildBuilder(adapter).create();
}

exports.handler = buildBuilder().lambda();
exports.__test = {
  buildSkill,
  loadState,
  saveState,
  playDirective
};
