import { IContentSearchPort } from '@/application/ports';
import { normalizeWorkTitle } from './match-credited-title';

/** Chapter headings are often scene descriptions. Require a compilation cue and two catalog titles. */
export async function chapteredWorks(title: string, description: string, search: IContentSearchPort): Promise<string[]> {
  if (!/(?:장면|작품|영화|드라마|명작).{0,12}(?:모음|모아보기|총정리|추천\s*목록)|(?:영화|드라마)\s*(?:TOP|베스트)\s*\d+/iu.test(title)) return [];
  const works = new Map<string, string>();
  const seenTimes = new Set<number>();
  const headings = description.split(/\r?\n/u).map(line =>
    line.match(/^\s*((?:\d{1,2}:){1,2}\d{2})\s*(?:[-–—|]\s*)?(.{2,60}?)\s*$/u)).filter(match => match !== null);
  for (const match of headings.slice(0, 20)) {
    const seconds = match[1].split(':').reduce((t, n) => t * 60 + Number(n), 0);
    if (seenTimes.has(seconds)) continue;
    seenTimes.add(seconds);
    const chapter = match[2].trim();
    if (/^(?:인트로|오프닝|엔딩|아웃트로|예고편|intro|outro|opening|ending|credits)$|(?:시즌\s*\d+|\d+\s*(?:화|회)(?:\s|$))/iu.test(chapter)) continue;
    const normalized = normalizeWorkTitle(chapter);
    const hits = (await search.searchMulti(chapter)).filter(item =>
      [item.data.title, item.data.name, item.data.originalTitle, item.data.originalName]
        .some(name => name && normalizeWorkTitle(name) === normalized));
    if (hits.length === 1) works.set(hits[0].type + '/' + hits[0].data.id, chapter);
    if (works.size >= 2) break;
  }
  return [...works.values()];
}
