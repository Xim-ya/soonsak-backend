import { ContentMatchResult, IContentSearchPort } from '@/application/ports/content-search.port';

import { openingCreditLines, matchesCreditYear, named, normalizeWorkTitle as normalize } from './match-credited-title';

export async function matchBilingualCredit(search: IContentSearchPort, opening: string): Promise<ContentMatchResult | null> {
  for (const line of opening.split('\n')) {
    const credit = line.trim().match(/^(?:영화\s*[:：]\s*)?([가-힣][가-힣 0-9·:：!-]{1,65}?)\s*(?:[(（[]\s*|\s+)([A-Za-z0-9][A-Za-z0-9 '&:,.!?-]{1,90}?)\s*,\s*((?:19|20)\d{2})\s*[)）\]]?\s*(?:입니다[.!]?)?$/u);
    if (!credit) continue;
    const [, localName, originalName, year] = credit;
    const candidates: ContentMatchResult[] = [];
    for (const type of ['movie', 'tv'] as const) {
      const lookup = (query: string) => type === 'movie' ? search.searchMovies(query, year) : search.searchTV(query, year);
      const [local, original] = await Promise.all([lookup(localName.trim()), lookup(originalName.trim())]);
      for (const data of local) {
        if (named(data, localName) && original.some(item => item.id === data.id) &&
            await matchesCreditYear(search, { type, data }, year)) candidates.push({ type, data });
      }
    }
    if (candidates.length === 1) return candidates[0];
  }
  return null;
}

export async function matchSourceEvidence(search: IContentSearchPort, title: string, description: string, keywords: string[] = []): Promise<ContentMatchResult | null> {
  const opening = openingCreditLines(description);
  const claims = new Map<string, Set<number>>();
  for (const match of (title + '\n' + opening).matchAll(/[《≪〈]([^》≫〉\n]{1,70}?)(?:\s*시즌\s*(\d+)\s*[》≫〉]|[》≫〉]\s*시즌\s*(\d+))/gu)) {
    const name = match[1].trim();
    const seasons = claims.get(name) ?? new Set<number>();
    seasons.add(Number(match[2] || match[3]));
    claims.set(name, seasons);
  }
  if (claims.size > 1) return null;
  for (const [name, seasons] of claims) {
    const hits = (await search.searchTV(name)).filter(item => named(item, name));
    const supported = [];
    for (const data of hits) {
      const details = await search.getDetails(data.id, 'tv');
      if ([...seasons].every(n => details.seasonNumbers?.includes(n))) supported.push(data);
    }
    return supported.length === 1 ? { type: 'tv', data: supported[0] } : null;
  }
  const keywordSet = new Set(keywords.map(normalize));
  const titleTags = new Set([...description.matchAll(/#([\p{L}\p{N}_]+)/gu)]
    .map(match => match[1]).filter(tag => keywordSet.has(normalize(tag)) && !/영화|리뷰|추천|결말|드라마|시리즈|넷플릭스/u.test(tag)));
  if (titleTags.size > 0 && titleTags.size <= 8 && keywordSet.size >= 3) {
    const supported: ContentMatchResult[] = [];
    for (const name of titleTags) for (const type of ['movie', 'tv'] as const) {
      const items = type === 'movie' ? await search.searchMovies(name) : await search.searchTV(name);
      for (const data of items.filter(item => named(item, name))) {
        const details = await search.getDetails(data.id, type);
        const people = new Set(details.mainCast?.filter(actor => keywordSet.has(normalize(actor.name))).map(actor => actor.id));
        if (people.size >= 2) supported.push({ type, data });
      }
    }
    if (supported.length === 1) return supported[0];
  }
  const actors = title.match(/([가-힣]{2,5}(?:\s*[Xx×]\s*[가-힣]{2,5}){1,3})\s*주연/u);
  const tag = opening.match(/^\s*#([가-힣A-Za-z0-9]+)/u);
  if (!actors || !tag || !title.includes('영화') || /드라마|시리즈/u.test(title)) return null;
  const names = new Set(actors[1].split(/\s*[Xx×]\s*/u));
  if (names.size < 2) return null;
  const supported = [];
  for (const data of (await search.searchMovies(tag[1])).filter(item => named(item, tag[1]))) {
    const details = await search.getDetails(data.id, 'movie');
    if ([...names].every(name => details.mainCast?.some(actor => actor.name === name))) supported.push(data);
  }
  return supported.length === 1 ? { type: 'movie', data: supported[0] } : null;
}
