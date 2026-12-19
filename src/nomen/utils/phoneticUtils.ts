import { LinguisticProfile } from '../types/nomen';
import {
  getExpectedStressedSyllableIndex,
  splitPhonologicalSyllables,
} from '../engine/phonotactics';

function syllableToIPA(syl: string, profile: LinguisticProfile): string {
  let ipaText = syl.toLowerCase();

  if (profile.id === 'kuun-juuret') {
    ipaText = ipaText
      .replace(/aa/g, 'aː')
      .replace(/uu/g, 'uː')
      .replace(/ii/g, 'iː')
      .replace(/oo/g, 'oː')
      .replace(/ee/g, 'eː')
      .replace(/yy/g, 'yː')
      .replace(/ä/g, 'æ')
      .replace(/ö/g, 'ø')
      .replace(/j/g, 'j');
  } else if (profile.id === 'zenith') {
    ipaText = ipaText
      .replace(/vyr/g, 'vɨr')
      .replace(/ch/g, 'tʃ')
      .replace(/sh/g, 'ʃ')
      .replace(/zh/g, 'ʒ')
      .replace(/kh/g, 'x')
      .replace(/grad/g, 'ɡrat')
      .replace(/mir/g, 'mʲir')
      .replace(/ov$/g, 'ɔf');
  } else if (profile.id === 'etereo') {
    ipaText = ipaText
      .replace(/ael/g, 'aɪ̯l')
      .replace(/ien/g, 'jɛn')
      .replace(/th/g, 'θ')
      .replace(/ph/g, 'f')
      .replace(/ae/g, 'ɛː')
      .replace(/oe/g, 'øː');
  } else if (profile.id === 'avenir') {
    ipaText = ipaText
      .replace(/mont$/g, 'mɔ̃')
      .replace(/court$/g, 'kuːr')
      .replace(/stein$/g, 'ʃtaɪ̯n')
      .replace(/ard$/g, 'aʁ')
      .replace(/ian$/g, 'jɑ̃')
      .replace(/qu/g, 'k');
  } else if (profile.id === 'origem-desconhecida') {
    ipaText = ipaText
      .replace(/['’]/g, 'ʔ')
      .replace(/x/g, 'χ')
      .replace(/kh/g, 'x')
      .replace(/th/g, 'θ')
      .replace(/q/g, 'q')
      .replace(/gh/g, 'ɣ');
  }

  ipaText = ipaText
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/g(?=[eiy])/g, 'ʒ')
    .replace(/['’]/g, 'ʔ');

  return ipaText;
}

/**
 * Enhanced International Phonetic Alphabet (IPA / AFI) generator
 * Produces phonological transcriptions with syllable breaks (.) and primary stress mark (ˈ)
 * strictly conforming to the profile's stressPattern.
 */
export function generateDetailedIPA(
  word: string,
  profile: LinguisticProfile
): {
  ipa: string;
  brazilianApprox: string;
} {
  const clean = word
    .replace(/\([^)]*\)/g, '')
    .replace(/^Código:\s*/i, '')
    .replace(/["""«»]/g, '')
    .trim();

  const wordTokens = clean.split(/\s+/).filter(Boolean);
  const transcribedWords = wordTokens.map((token) => {
    const hyphenParts = token.split('-').filter(Boolean);
    const transcribedHyphenParts = hyphenParts.map((part) => {
      const hasGlottal = /['’]/.test(part);
      const rawSyllables = splitPhonologicalSyllables(part, profile);
      if (rawSyllables.length === 0) return part.toLowerCase();

      const ipaSyllables = rawSyllables.map((s) => syllableToIPA(s, profile));
      if (ipaSyllables.length === 1) {
        return hasGlottal ? ipaSyllables[0] : `ˈ${ipaSyllables[0]}`;
      }

      const stressIdx = getExpectedStressedSyllableIndex(ipaSyllables.length, profile);
      ipaSyllables[stressIdx] = 'ˈ' + ipaSyllables[stressIdx];
      return ipaSyllables.join('.');
    });
    return transcribedHyphenParts.join('-');
  });

  const ipaResult = `/${transcribedWords.join(' ')}/`;

  const brazilianApprox = clean
    .replace(/th/gi, 't')
    .replace(/kh/gi, 'r')
    .replace(/w/gi, 'v')
    .replace(/y/gi, 'i')
    .replace(/ä/gi, 'é')
    .replace(/ö/gi, 'ê')
    .replace(/['’]/g, '-');

  return {
    ipa: ipaResult,
    brazilianApprox,
  };
}
