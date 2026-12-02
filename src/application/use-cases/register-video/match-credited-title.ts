import { headlineRecapCredit } from '@/domain/services/title-extraction.service';
import { ContentMatchResult, IContentSearchPort } from '@/application/ports';

export const normalizeWorkTitle = (text = '') => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function named(item: ContentMatchResult['data'], name: string) {
  const wanted = normalizeWorkTitle(name);
  const names = [item.name, item.title, item.originalName, item.originalTitle];
  if (names.some(title => normalizeWorkTitle(title) === wanted)) return true;
  if (/\d$/u.test(wanted) && names.some(title => title && normalizeWorkTitle(title.split(/[:：]/u)[0]) === wanted)) return true;
  const original = item.originalTitle || item.originalName || '';
  const article = /^the\s+/iu.test(original) ? '더' : /^(?:a|an)\s+/iu.test(original) ? '어' : '';
  return Boolean(article && normalizeWorkTitle(article + (item.title || item.name || '')) === wanted);
}

const productionCountries: Record<string, string> = { 한국: 'KR', 미국: 'US', 영국: 'GB', 프랑스: 'FR', 일본: 'JP', 중국: 'CN', 폴란드: 'PL', 호주: 'AU' };

export function creditedCountry(title: string, opening: string): string | undefined {
  const text = title + '\n' + opening.replace(/#\S+/gu, '');
  const matches = [...text.matchAll(/(한국|미국|영국|프랑스|일본|중국|폴란드|호주)(?:판|\s*(?:영화|드라마|시리즈))/gu)];
  const countries = new Set(matches.map(match => productionCountries[match[1]]));
  return countries.size === 1 ? [...countries][0] : undefined;
}

export async function matchesCreditYear(search: IContentSearchPort, item: ContentMatchResult, year: string) {
  if ((item.data.releaseDate || item.data.firstAirDate)?.startsWith(year)) return true;
  // Regional search results can show the Korean premiere; details carry the original release.
  return Boolean((await search.getDetails(item.data.id, item.type)).releaseDate?.startsWith(year));
}

export const openingCreditLines = (description: string) => description.split(/\r?\n/u)
  .filter(line => line.trim()).slice(0, 10).join('\n')
  .split(/비즈니스\s*문의|협업\s*문의|구독과\s*좋아요/u)[0];

/** Identify a work explicitly credited as the subject. Actor and edition evidence must refer to the same subject. */
export function readWorkCredit(title: string, opening: string) {
  const heading = opening.match(/^\s*(영화|드라마|시리즈)\s*제목\s*[-:：]\s*([^\n]{2,65})\s*$/mu);
  const declaration = opening.match(/(?:^\s*|(?:소개|전해).{0,12}작품은\s*)(영화|드라마|시리즈)\s*[《≪〈\["“‘']([^《≪〈\[“‘》≫〉\]"”’'\n]{2,65})[》≫〉\]"”’']\s*입니다/mu);
  const series = opening.match(/시리즈\s*완전판\s*[《≪〈]([^》≫〉\n]{2,65})[》≫〉]/u);
  const chapter = opening.match(/(?:^|\n)\s*(?:\d{1,2}:){1,2}\d{2}\s*[《≪〈]([^》≫〉\n]{2,65})[》≫〉]\s*\d+(?:\s*[-~]\s*\d+)?\s*화/u);
  const episodeCredit = (opening + '\n' + title).match(/[《≪〈\["“‘']([^《≪〈\[“‘》≫〉\]"”’'\n]{2,65})[》≫〉\]"”’']\s*\d+(?:\s*[-~]\s*\d+)?\s*(?:회|화)\s*(?:리뷰|몰아보기|요약|정리)/u);
  const season = opening.match(/작품은\s+([^\n《》]{2,65}?)\s+시즌\s*(\d+(?:\s*[+~]\s*\d+)*)/u);
  const dated = opening.match(/영화\s+([^\n(]{2,60}?)\s*\(((?:19|20)\d{2})년작\)/u);
  const introduction = opening.match(/(?:소개.{0,12}작품은|분석\s*작품은)[^\n"“‘']{0,38}["“‘']([^"”’'\n]{2,65})["”’']\s*입니다/u);
  const labeled = opening.match(/^\s*[^\p{L}\p{N}\n]{0,7}(영화|드라마|시리즈)\s*[:：]\s*([^[(\n]{2,60})\s*$/mu);
  const preview = title.match(/[《≪〈\[]([^》≫〉\]\n]{2,65})[》≫〉\]]\s*(?:공식\s*)?(?:예고편|티저|전체 스토리 루머)\s*(?:리뷰|분석|총정리)/u);
  const labeledSeason = labeled?.[2].trim().match(/^(.+?)\s*시즌\s*(\d+)\s*(?:\d+\s*(?:회|화))?$/u);
  const availability = opening.match(/[《≪〈]([^》≫〉\n]{2,65})[》≫〉](?:는|은)[\s\S]{0,85}?(?:시청|감상)\s*가능/u)?.[1]?.trim();
  const taggedAvailability = availability && [...opening.matchAll(/#([\p{L}\p{N}_]+)/gu)]
    .some(match => normalizeWorkTitle(match[1]) === normalizeWorkTitle(availability)) ? availability : undefined;
  const episodicLabel = labeled?.[2].trim().match(/^(.+?)\s+\d+(?:\s*[-~]\s*\d+)?\s*(?:화|회)(?:\s*(?:몰아보기|리뷰|요약))?(?:\s*입니다)?[.!]?$/u);
  const recap = headlineRecapCredit(title);
  const work = (heading?.[2] || declaration?.[2] || series?.[1] || chapter?.[1] || episodeCredit?.[1] || season?.[1] || dated?.[1] || introduction?.[1] || labeledSeason?.[1] || episodicLabel?.[1] || labeled?.[2] || preview?.[1] || taggedAvailability || recap?.work)?.trim();
  if (!work || (recap && normalizeWorkTitle(recap.work) !== normalizeWorkTitle(work))) return null;
  const explicitKind = (heading || declaration || labeled)?.[1] || recap?.kind;
  const isTV = series || chapter || episodeCredit || season || labeledSeason || episodicLabel || explicitKind === '드라마' || explicitKind === '시리즈';
  const types: Array<'movie' | 'tv'> = isTV ? ['tv'] : dated || explicitKind === '영화' ? ['movie'] : ['movie', 'tv'];
  const year = dated?.[2] || title.match(/((?:19|20)\d{2})년\s*(?:\d{1,2}월\s*)?(?:신작|개봉)/u)?.[1];
  return { work, types, year, explicitlyNamed: Boolean(taggedAvailability || preview),
    seasons: labeledSeason ? [Number(labeledSeason[2])] : season?.[2].match(/\d+/gu)?.map(Number) || [] };
}

export async function matchCreditedTitle(search: IContentSearchPort, title: string, opening: string, keywords: string[]): Promise<ContentMatchResult | null> {
  const credit = readWorkCredit(title, opening);
  if (!credit) return null;
  const { work, types, year, seasons } = credit;
  const candidates = new Map<string, ContentMatchResult>();
  let queries = [work];
  const articleFree = work.replace(/^(?:더|어|언)\s*(?=[가-힣]{2})/u, '');
  if (articleFree !== work) queries.push(articleFree);
  const compound = work.match(/[가-힣]{3,10}/u);
  if (compound && compound.index !== undefined) {
    const start = compound.index;
    queries = queries.concat(Array.from({ length: compound[0].length - 1 }, (_, i) =>
      work.slice(0, start + i + 1) + ' ' + work.slice(start + i + 1)));
  }
  for (const type of types) {
    const results = await Promise.all(queries.map(query => type === 'movie' ? search.searchMovies(query) : search.searchTV(query)));
    for (const data of results.flat().filter(item => named(item, work))) candidates.set(type + '/' + data.id, { type, data });
  }
  const country = creditedCountry(title, opening);
  const source = title + '\n' + opening;
  const supported: ContentMatchResult[] = [];
  for (const item of candidates.values()) {
    const countryDetails = country ? await search.getDetails(item.data.id, item.type) : undefined;
    if (country && !countryDetails?.originCountry?.includes(country)) continue;
    if (year && !await matchesCreditYear(search, item, year)) continue;
    if (seasons.length) {
      const details = await search.getDetails(item.data.id, item.type);
      if (!seasons.every(n => details.seasonNumbers?.includes(n))) continue;
    }
    if (candidates.size === 1 && (types.length === 1 || year || credit.explicitlyNamed)) {
      supported.push(item);
      continue;
    }
    const details = countryDetails || await search.getDetails(item.data.id, item.type);
    const people = [...(details.mainCast || []), ...(details.directors || [])];
    if (year || people.some(p => normalizeWorkTitle(p.name).length >= 3 && normalizeWorkTitle(source + ' ' + keywords.join(' ')).includes(normalizeWorkTitle(p.name)))) supported.push(item);
  }
  return supported.length === 1 ? supported[0] : null;
}

// A generic movie template can contain a series credit. Require the headline and
// separately timestamped chapters to corroborate it before resolving the type conflict.
export async function matchChapteredSeries(search: IContentSearchPort, title: string, description: string): Promise<ContentMatchResult | null> {
  const headline = title.replace(/[(（][^()（）]*[)）]/gu, ' ').replace(/#\S+/gu, '');
  if (!/드라마|TV\s*시리즈/iu.test(headline) || /영화/u.test(headline)) return null;
  const intro = description.trimStart().split(/\r?\n/u)[0];
  const declared = intro.match(/^영화\s*["“‘']\s*(.{2,60}?)\s+시리즈\s*["”’']\s*입니다/u);
  if (!declared) return null;
  const work = declared[1].trim();
  const chapters = [...description.matchAll(/^\s*[^\p{L}\p{N}\n]{0,5}((?:\d{1,2}:){1,2}\d{2})\s*[~-]?\s*(\S[^\n]*)$/gmu)];
  const base = chapters.find(chapter => normalizeWorkTitle(chapter[2]) === normalizeWorkTitle(work));
  if (!base || !chapters.some(chapter => {
    const [prefix, subtitle] = chapter[2].split(/[:：]/u);
    return chapter[1] !== base[1] && normalizeWorkTitle(prefix) === normalizeWorkTitle(work) && Boolean(subtitle?.trim());
  })) return null;
  const candidates = (await search.searchTV(work)).filter(item => named(item, work));
  if (candidates.length !== 1) return null;
  const data = candidates[0];
  const details = await search.getDetails(data.id, 'tv');
  if ((details.seasonNumbers || []).filter(number => number > 0).length < 2) return null;
  return { type: 'tv', data };
}
