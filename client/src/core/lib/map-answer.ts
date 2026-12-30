// A map answer goes to the agent as an English data line. New messages carry a
// clean summary; conversations saved before that show the raw line on reopening
// ("FLOOD_HEAT risk, intervention: cooling network…"), so it is read back here.
export function readableMapAnswer(content: string, lang: 'pt' | 'en'): string | null {
  if (!content.startsWith('Map selection (')) return null;
  const names = Array.from(content.matchAll(/^- \[([\w-]+)\] (.+?)(?:: | \(drawn area\)| at \(|$)/gm))
    .map(m => m[2].replace(/\s*\(\d+ vertices\)/, '').replace(/\s*\(-?[\d.]+, -?[\d.]+\)/, '').trim())
    .map(n => (lang === 'en' ? { 'Ponto marcado': 'Marked place', 'Área desenhada': 'Drawn area' }[n] : undefined) ?? n).filter(Boolean);
  return `${lang === 'pt' ? 'No mapa' : 'On the map'}: ${Array.from(new Set(names)).join(' · ') || (lang === 'pt' ? 'lugar marcado' : 'place marked')}`;
}
