import { ContentMatchResult, IAIAnalyzerPort, IContentSearchPort, YouTubeVideoInfo } from '@/application/ports';
import { named, normalizeWorkTitle, readWorkCredit } from './match-credited-title';

/** Working titles such as numbered sequels can remain in trailers after the release title changes. */
export async function matchSequelAlias(ai: IAIAnalyzerPort, search: IContentSearchPort, title: string, opening: string) {
  const credit = readWorkCredit(title, opening);
  const number = credit?.work.match(/\d+$/u)?.[0];
  if (!number || !credit || !credit.explicitlyNamed) return null;
  const sourceTags = [...opening.matchAll(/#([\p{L}\p{N}_]+)/gu)].map(match => normalizeWorkTitle(match[1]));
  if (!sourceTags.includes(normalizeWorkTitle(credit.work))) return null;
  const forms = (await ai.transliterateWorkTitle(credit.work, 'english')).filter(word => word.match(/\d+$/u)?.[0] === number);
  const spellings = new Set([credit.work, ...forms].map(normalizeWorkTitle));
  const seen = new Map<string, ContentMatchResult>();
  for (const form of forms.slice(0, 2)) {
    for (const item of await search.searchMulti(form)) seen.set(item.type + '/' + item.data.id, item);
  }
  const matches = [];
  for (const item of seen.values()) {
    const details = await search.getDetails(item.data.id, item.type);
    const names = [item.data.originalTitle, item.data.originalName, ...(details.aliases || [])];
    if (names.some(name => name && spellings.has(normalizeWorkTitle(name)))) matches.push(item);
  }
  return matches.length === 1 ? matches[0] : null;
}

/** A standalone title and year from one description can describe a different installment. */
export async function needsSequelCreditReview(ai: IAIAnalyzerPort, search: IContentSearchPort,
  video: YouTubeVideoInfo, film: ContentMatchResult['data']): Promise<boolean> {
  const title = normalizeWorkTitle(film.title);
  if (!film.title || !title || normalizeWorkTitle(video.title).includes(title)) return false;
  const credit = video.description.split(/\r?\n/u).some(line => {
    const match = line.match(/^[^\p{L}\p{N}]*([^()\n]+?)\s*\(((?:19|20)\d{2})\)\s*$/u);
    return match && named(film, match[1].trim());
  });
  if (!credit) return false;
  const family = await search.searchMulti(film.title).catch(() => null);
  if (!family) return true;
  const hasSequel = family.some(({ type, data }) => {
    const other = normalizeWorkTitle(data.title);
    return type === 'movie' && data.id !== film.id && other.startsWith(title) && /^\d/u.test(other.slice(title.length));
  });
  if (!hasSequel || video.transcript || await ai.getMappingTranscript(video.id).catch(() => '')) return false;
  const frame = await ai.readFrameCredit(video.id).catch(() => null);
  return !(frame?.year && named(film, frame.title) && film.releaseDate?.startsWith(frame.year));
}
