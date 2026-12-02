import { ContentMatchResult, IAIAnalyzerPort, IContentSearchPort, YouTubeVideoInfo } from '@/application/ports';
import { matchesCreditYear, named, normalizeWorkTitle, openingCreditLines, readWorkCredit } from './match-credited-title';

export async function matchFrameCredit(ai: IAIAnalyzerPort, search: IContentSearchPort, video: YouTubeVideoInfo) {
  const source = video.title + '\n' + video.description;
  const tags = new Set([...source.matchAll(/#([\p{L}\p{N}_]{2,24})/gu)].map(match => normalizeWorkTitle(match[1])));
  const tv = /드라마\s*몰아보기|시리즈|드라마\s*리뷰|(?:[1-9]\d*화.{0,10}){2}/u.test(source);
  if (!tags.size && !tv && !/주연|출연|감독/u.test(source)) return null;
  const credit = await ai.readFrameCredit(video.id);
  if (!credit || normalizeWorkTitle(credit.title) === normalizeWorkTitle(video.channelTitle)) return null;
  const declared = readWorkCredit(video.title, openingCreditLines(video.description));
  const filmOrSeriesTag = tags.has(normalizeWorkTitle(credit.title)) || normalizeWorkTitle(declared?.work) === normalizeWorkTitle(credit.title);
  const tvCredit = tv && normalizeWorkTitle(credit.title).length >= 6;
  const sourceText = normalizeWorkTitle(source);
  const supported: ContentMatchResult[] = [];
  for (const type of ['movie', 'tv'] as const) {
    const hits = type === 'movie' ? await search.searchMovies(credit.title, credit.year || undefined) : await search.searchTV(credit.title, credit.year || undefined);
    for (const data of hits.filter(item => named(item, credit.title))) {
      if (declared && !declared.types.includes(type)) continue;
      if (credit.year && !await matchesCreditYear(search, { type, data }, credit.year)) continue;
      const details = await search.getDetails(data.id, type);
      const people = [...(details.mainCast || []), ...(details.directors || [])];
      const creditedPerson = people.some(person => {
        const name = normalizeWorkTitle(person.name);
        return name.length >= 3 && (tags.has(name) || sourceText.includes(name));
      });
      if ((credit.year && (creditedPerson || filmOrSeriesTag)) || creditedPerson || (type === 'tv' && tvCredit)) {
        supported.push({ type, data });
      }
    }
  }
  return supported.length === 1 ? supported[0] : null;
}
