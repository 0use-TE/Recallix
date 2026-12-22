/**
 * Speech synthesis utility for automatic word pronunciation.
 * Uses browser Web Speech API with US/UK accent preference.
 */
export function speakWord(word: string, accent: 'en-US' | 'en-GB' = 'en-US'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !word) {
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = accent;
    utterance.rate = 0.92;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const preferred =
        voices.find((v) => v.lang.toLowerCase() === accent.toLowerCase() && /google|samantha|daniel|natural|zira|david/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === accent.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (preferred) {
        utterance.voice = preferred;
      }
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // Silently ignore browser autoplay restrictions until user interacts
  }
}
