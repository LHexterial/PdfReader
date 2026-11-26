import { afterEach, describe, expect, it, vi } from 'vitest';
import { pronounce } from '../src/utils/speech';

class MockUtterance {
  lang = '';
  onend?: () => void;
  onerror?: () => void;
  constructor(public text: string) {}
}

function stubSpeech() {
  const speech = { speak: vi.fn<(utterance: MockUtterance) => void>(), cancel: vi.fn() };
  vi.stubGlobal('window', { speechSynthesis: speech });
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  return speech;
}

afterEach(() => vi.unstubAllGlobals());

describe('pronunciation', () => {
  it('plays the dictionary recording first', async () => {
    const speech = stubSpeech();
    const audio = { play: vi.fn(async () => {}), pause: vi.fn(), onended: () => {} };
    const Audio = vi.fn(function () { return audio; });
    vi.stubGlobal('Audio', Audio);
    const pending = pronounce('cache', '//audio.example/cache.mp3');
    expect(Audio).toHaveBeenCalledWith('https://audio.example/cache.mp3');
    expect(audio.play).toHaveBeenCalledOnce();
    audio.onended();
    await pending;
    expect(speech.speak).not.toHaveBeenCalled();
  });

  it('falls back to Web Speech in en-US when the recording fails', async () => {
    const speech = stubSpeech();
    const audio = { play: vi.fn(async () => { throw new Error('media unavailable'); }), pause: vi.fn() };
    vi.stubGlobal('Audio', function () { return audio; });
    const pending = pronounce('heuristic', 'https://audio.example/heuristic.mp3');
    await vi.waitFor(() => expect(speech.speak).toHaveBeenCalledOnce());
    const utterance = speech.speak.mock.calls[0][0];
    expect(utterance).toMatchObject({ lang: 'en-US', text: 'heuristic' });
    utterance.onend?.();
    await pending;
  });

  it('replaces an active utterance and signals when speech is unavailable', async () => {
    const speech = stubSpeech();
    const first = pronounce('first');
    const second = pronounce('second');
    await first;
    expect(speech.speak.mock.calls.map(([utterance]) => utterance.text)).toEqual(['first', 'second']);
    speech.speak.mock.lastCall?.[0].onend?.();
    await second;
    vi.stubGlobal('window', {});
    await expect(pronounce('silent')).rejects.toThrow(/unavailable/);
  });
});
