import type { TFunction } from 'i18next';

/** "FLOOD_LANDSLIDE" (how the zone file writes it) → "Inundação + Deslizamento". */
export function hazardWords(t: TFunction, code: string | null | undefined): string {
  return String(code ?? '').toLowerCase().split('_').filter(Boolean)
    .map(w => t(`hazardWords.${w}`, { defaultValue: w })).join(' + ');
}
