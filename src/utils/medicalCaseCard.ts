import type { Language, MedicalCase } from '../types';
import { generateUnifiedMedicalCaseCardBlob } from './pullmanCardEngine';

/**
 * Generates the unified official Pullman Zamzam Makkah HSE medical case PNG card
 * using the single standardized #3B443B olive-charcoal header/footer card engine.
 */
export async function generateMedicalCaseCardBlob(
  mc: MedicalCase,
  lang: Language = 'ar'
): Promise<Blob> {
  return generateUnifiedMedicalCaseCardBlob(mc, lang);
}
