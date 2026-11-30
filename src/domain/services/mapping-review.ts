// A short franchise title can retrieve both the original and a separately catalogued
// adaptation. An exact hit on the short name alone cannot identify the edition.
export function needsEditionReview(
  selected: { id: number; title?: string; name?: string },
  type: string,
  candidates: ReadonlyArray<{ type: string; data: { id: number; title?: string; name?: string } }>,
): boolean {
  const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();
  const base = normalize(selected.title || selected.name || '');
  if (base.length < 2) return false;
  return candidates.some(({ type: otherType, data }) => {
    if (otherType !== type || data.id === selected.id) return false;
    const other = normalize(data.title || data.name || '');
    return other === base || (other.startsWith(base) && /^[\s:：–—-]/u.test(other.slice(base.length)));
  });
}

export function conflictingCreditType(description: string, type: string): boolean {
  const line = description.trimStart().split(/\r?\n/, 1)[0] ?? '';
  const credit = line.match(/^(영화|드라마|시리즈)\s*["“‘'][^"”’']{2,80}["”’']\s*(?:입니다|$)/u);
  return Boolean(credit && (credit[1] === '영화' ? 'movie' : 'tv') !== type);
}
