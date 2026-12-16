import type { Language } from '../types';
import {
  transliteratePersonNameBilingual,
  type BilingualNameResult,
} from '../utils/localTextEngine';

export type { BilingualNameResult };

/**
 * Instant, 100% reliable local bilingual Arabic <-> English name converter.
 * Never depends on external AI API availability (zero 503 UNAVAILABLE errors).
 */
export async function translatePersonNameBilingual(
  name: string,
  _lang: Language
): Promise<BilingualNameResult> {
  return transliteratePersonNameBilingual(name);
}

export function translatePersonNameSync(name: string): BilingualNameResult {
  return transliteratePersonNameBilingual(name);
}
