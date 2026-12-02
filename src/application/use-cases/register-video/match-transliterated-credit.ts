import { IAIAnalyzerPort, IContentSearchPort, ContentMatchResult } from '@/application/ports';

function pronunciation(value: string): string {
  return value.trim().replace(/^더\s+/u, '').replace(/\s+/gu, '').normalize('NFD').replace(/ᆯ(?=ᄅ)/gu, '');
}

const english = (s: string) => s.toLowerCase().replace(/^(?:the|an|a)\s+/u, '').replace(/[^a-z0-9]/gu, '');

export async function matchTransliteratedCredit(ai: IAIAnalyzerPort, search: IContentSearchPort, title: string, description: string): Promise<ContentMatchResult | null> {
  const source = description.trimStart().match(/^영화\s*["“‘']([가-힣 ]{3,40})["”’']\s*입니다/u)?.[1].trim();
  const decade = title.match(/(?:^|[^0-9])((?:19|20)?[0-9]0)년대/u)?.[1];
  if (!source || !decade) return null;
  const genres = [[/공포|호러/u, 27], [/코미디/u, 35], [/액션/u, 28], [/애니메이션/u, 16], [/SF/iu, 878]] as const;
  const genreIds = genres.filter(([pattern]) => pattern.test(title)).map(([, id]) => Number(id));
  if (!genreIds.length) return null;
  const queries = [...new Set(await ai.transliterateWorkTitle(source, 'english'))]
    .filter(query => /^[A-Za-z][A-Za-z '\-]+$/u.test(query) && query.replace(/^(?:the|an|a)\s+/iu, '').trim().includes(' '));
  const candidates = new Map<number, ContentMatchResult>();
  for (const query of queries) {
    for (const data of await search.searchMovies(query)) {
      const original = data.originalTitle;
      const year = data.releaseDate?.slice(0, 4);
      if (original && year && english(original) === english(query) &&
          year.slice(0, 3).endsWith(decade.slice(0, -1)) && data.genreIds?.some(id => genreIds.includes(id))) {
        candidates.set(data.id, { type: 'movie', data });
      }
    }
  }
  if (candidates.size !== 1) return null;
  const [match] = candidates.values();
  const canonical = match.data.originalTitle!.replace(/^(?:the|an|a)\s+/iu, '');
  const readings = await ai.transliterateWorkTitle(canonical, 'korean');
  return readings.some(reading => pronunciation(reading) === pronunciation(source)) ? match : null;
}
