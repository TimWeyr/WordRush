import { plainContext } from '@/logic/flightFeedback';

/** Reads a word aloud. Calls back as soon as it is clear that nobody will hear it. */
export class Speaker {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private attempt = 0;

  constructor(private readonly language: string) {}

  /** Browsers that need a tap before the first sound get it from the start button. */
  static unlock(): void {
    try {
      window.speechSynthesis?.speak(new SpeechSynthesisUtterance(''));
    } catch {
      // Without speech the word is shown instead.
    }
  }

  speak(word: string, onSilent: () => void): void {
    const attempt = ++this.attempt;
    clearTimeout(this.timer);
    const silent = () => {
      if (attempt !== this.attempt) return;
      clearTimeout(this.timer);
      this.attempt++;
      onSilent();
    };
    const synthesis = typeof window === 'undefined' ? undefined : window.speechSynthesis;
    if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined') return silent();
    const voices = synthesis.getVoices();
    const prefix = this.language.slice(0, 2).toLowerCase();
    const voice = voices.find(v => v.lang.replace('_', '-').toLowerCase() === this.language.toLowerCase())
      ?? voices.find(v => v.lang.toLowerCase().startsWith(prefix));
    // Another language would teach the wrong pronunciation.
    if (voices.length && !voice) return silent();
    const utterance = new SpeechSynthesisUtterance(plainContext(word));
    utterance.lang = this.language;
    utterance.rate = 0.9;
    if (voice) utterance.voice = voice;
    utterance.onstart = () => { if (attempt === this.attempt) clearTimeout(this.timer); };
    utterance.onerror = silent;
    synthesis.cancel();
    synthesis.speak(utterance);
    this.timer = setTimeout(silent, 2500);
  }

  stop(): void {
    this.attempt++;
    clearTimeout(this.timer);
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  }
}
