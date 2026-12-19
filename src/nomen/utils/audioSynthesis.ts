/**
 * Audio synthesis helper for fictional pronunciations
 * Uses Web Speech API with fallback and phonetic compensation
 */

export function speakName(name: string, ipaOrLang?: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      console.warn('Síntese de voz não suportada neste navegador.');
      resolve(false);
      return;
    }

    try {
      window.speechSynthesis.cancel(); // Stop any pending speech

      // Clean string for speech synthesis
      const cleanName = name
        .replace(/[\[\]]/g, '')
        .replace(/['’]/g, ' ')
        .trim();

      const utterance = new SpeechSynthesisUtterance(cleanName);

      // Prefer Portuguese or International voice
      const voices = window.speechSynthesis.getVoices();
      const ptVoice = voices.find((v) => v.lang.startsWith('pt')) || voices.find((v) => v.lang.startsWith('es')) || voices[0];
      if (ptVoice) {
        utterance.voice = ptVoice;
      }

      utterance.rate = 0.85; // Slightly slower for clear fictitious syllables
      utterance.pitch = 0.95; // Solemn, clear tone

      utterance.onend = () => resolve(true);
      utterance.onerror = () => resolve(false);

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.error('Erro na síntese de áudio:', e);
      resolve(false);
    }
  });
}
