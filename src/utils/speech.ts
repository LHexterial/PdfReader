import { audioAddress } from '../core/translation/providerHttp';

let stopActive: (() => void) | undefined;

export async function pronounce(text: string, source?: string) {
  stopActive?.();
  const synthesis = window.speechSynthesis;
  const address = audioAddress(source);
  return new Promise<void>((resolve, reject) => {
    let audio: HTMLAudioElement | undefined;
    let utterance: SpeechSynthesisUtterance | undefined;
    let finished = false;
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true;
      if (stopActive === stop) stopActive = undefined;
      error ? reject(error) : resolve();
    };
    const stop = () => {
      finish();
      if (audio) audio.pause();
      if (utterance) synthesis.cancel();
    };
    stopActive = stop;

    const speak = () => {
      if (finished || utterance) return;
      if (audio) {
        audio.onerror = null;
        audio.onended = null;
        audio.pause();
        audio = undefined;
      }
      if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined') {
        finish(new Error('Pronunciation is unavailable in this browser.'));
        return;
      }
      utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.onend = () => finish();
      utterance.onerror = () => finish(new Error('Pronunciation is unavailable in this browser.'));
      synthesis.cancel();
      synthesis.speak(utterance);
    };
    if (!address || typeof Audio === 'undefined') {
      speak();
      return;
    }
    audio = new Audio(address);
    audio.onerror = speak;
    audio.onended = () => finish();
    try {
      void audio.play().catch(speak);
    } catch {
      speak();
    }
  });
}
