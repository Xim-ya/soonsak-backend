import { CatalogEvidence, ContentMatchResult, IAIAnalyzerPort, IContentSearchPort, YouTubeVideoInfo } from '@/application/ports';
import { creditedCountry, named, openingCreditLines, readWorkCredit, normalizeWorkTitle } from './match-credited-title';

function excerpt(text: string): string {
  if (text.length <= 12000) return text;
  const middle = Math.floor(text.length / 2);
  return [text.slice(0, 5000), text.slice(middle - 1500, middle + 1500), text.slice(-4000)].join('\n…\n');
}

function collectDistinctQuotes(pairs: Array<{source: string; catalog: string}>, source: string, facts: string) {
  const compact = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
  const sourceText = compact(source), catalogText = compact(facts);
  const accepted: typeof pairs = [];
  for (const pair of pairs) {
    const a = compact(pair.source), b = compact(pair.catalog);
    if (a.length < 3 || b.length < 3 || !sourceText.includes(a) || !catalogText.includes(b)) continue;
    if (accepted.some(other => other.source.includes(a) || a.includes(other.source) ||
        other.catalog.includes(b) || b.includes(other.catalog))) continue;
    accepted.push({ source: a, catalog: b });
  }
  return accepted;
}

export async function matchStoryEvidence(ai: IAIAnalyzerPort, search: IContentSearchPort, video: YouTubeVideoInfo, previous: ContentMatchResult[]) {
  if (/극장판\s*\d+편|\d+편.{0,24}(?:통합본|풀스토리)/u.test(video.title)) return null;
  const credit = readWorkCredit(video.title, openingCreditLines(video.description));
  const opening = video.transcript || await ai.getMappingTranscript(video.id);
  const transcript = video.endingTranscript && !opening.endsWith(video.endingTranscript)
    ? opening + '\n' + video.endingTranscript : opening;
  const source = [video.title, video.description.slice(0, 3500), (video.keywords || []).join(' '), excerpt(transcript.replace(/&gt;|&lt;|\[(?:음악|박수)\]/gu, ' ').replace(/\s+/gu, ' '))].join('\n');
  const suggested = await ai.suggestStoryTitles(source);
  const terms = [...new Set(suggested.flatMap(term => term.split(/\s+\/\s+/u))
    .map(term => term.replace(/\s*\((?:19|20)\d{2}(?: film)?\)\s*$/iu, '').trim())
    .filter(term => term.length > 1))].slice(0, 8);
  if (!terms.length) return null;
  const queries = await Promise.all(terms.map(query => search.searchMulti(query)));
  const found = new Map<string, ContentMatchResult>();
  const key = (item: ContentMatchResult) => item.type + '/' + item.data.id;
  const all = [...queries.flat(), ...previous];
  if (credit) all.push(...(await Promise.all(credit.types.map(async type => {
    const hits = type === 'tv' ? await search.searchTV(credit.work) : await search.searchMovies(credit.work);
    return hits.map(data => ({ type, data }));
  }))).flat());
  if (credit) {
    for (const item of all.filter(c => credit.types.includes(c.type) && named(c.data, credit.work))) found.set(key(item), item);
  }
  for (const item of all.filter(item => terms.some(term => named(item.data, term)))) found.set(key(item), item);
  for (const hits of queries) for (const item of hits.slice(0, 2)) found.set(key(item), item);
  let shortlist = [...found.values()];
  if (credit) {
    shortlist = shortlist.filter(item => credit.types.includes(item.type) &&
      (!credit.year || (item.data.releaseDate || item.data.firstAirDate)?.startsWith(credit.year)));
    const exact = shortlist.filter(({ data }) => {
      if (named(data, credit.work)) return true;
      const original = data.originalTitle || data.originalName || '';
      const local = data.title || data.name || '';
      const article = /^(?:a|an)\s/iu.test(original) ? '어' : /^the\s/iu.test(original) ? '더' : '';
      return article && normalizeWorkTitle(article + local) === normalizeWorkTitle(credit.work);
    });
    if (exact.length) shortlist = exact;
    else {
      const forms = await ai.transliterateWorkTitle(credit.work, 'english');
      const roman = (name: string) => normalizeWorkTitle(name.replace(/^(?:the|an|a)\s+/iu, ''));
      const aliases = new Set(forms.filter(s => /^[A-Za-z][A-Za-z '-]+$/u.test(s)).map(roman));
      const direct = shortlist.filter(({ data }) => [data.originalTitle, data.originalName, data.name, data.title]
        .some(name => name && aliases.has(roman(name))));
      if (direct.length) shortlist = direct;
      else {
        const plausible = shortlist.filter(({data}) => terms.some(term => named(data, term))).slice(0, 5);
        const verified: ContentMatchResult[] = [];
        for (const item of plausible) {
          const original = item.data.originalTitle || item.data.originalName || '';
          if (!/^[a-z][a-z '-]{1,60}$/iu.test(original)) continue;
          const article = /^the\s+/iu.test(original) ? /^더/u : /^(?:a|an)\s+/iu.test(original) ? /^(?:어|언|에이)/u : /^$/u;
          const sounds = (s: string) => normalizeWorkTitle(s).replace(article, '').normalize('NFD').replace(/ᆯ(?=ᄅ)/gu, '');
          const forms = await ai.transliterateWorkTitle(original.replace(/^(?:the|an|a)\s+/iu, ''), 'korean');
          if (forms.some(form => sounds(form) === sounds(credit.work))) verified.push(item);
        }
        shortlist = verified;
      }
    }
  }
  shortlist = shortlist.slice(0, 12);
  const country = creditedCountry(video.title, openingCreditLines(video.description));
  const mismatchedCountries = new Set<string>();
  const castSupported: ContentMatchResult[] = [];
  const subjectTags = [...video.description.matchAll(/#([\p{L}\p{N}_]{2,30})/gu)].map(m => normalizeWorkTitle(m[1]));
  const narrative = normalizeWorkTitle(transcript);
  const candidates: CatalogEvidence[] = await Promise.all(shortlist.map(async item => {
    const details = await search.getDetails(item.data.id, item.type);
    if (country && details.originCountry?.length && !details.originCountry.includes(country)) mismatchedCountries.add(key(item));
    const overview = normalizeWorkTitle(item.data.overview || details.overview);
    if (credit && named(item.data, credit.work) && details.characters?.some(name =>
      name.trim().split(/\s+/u).length >= 2 && normalizeWorkTitle(name).length >= 6 && narrative.includes(normalizeWorkTitle(name))) &&
      subjectTags.some(tag => tag !== normalizeWorkTitle(credit.work) && overview.includes(tag))) castSupported.push(item);
    const facts = [item.data.name || item.data.title, item.data.originalName || item.data.originalTitle,
      item.data.releaseDate || item.data.firstAirDate,
      details.releaseDate !== (item.data.releaseDate || item.data.firstAirDate) ? details.releaseDate : undefined, details.originCountry?.join(' '),
      details.characters?.join(', '), details.directors?.map(p => p.name).join(', '), details.mainCast?.map(p => p.name).join(', '),
      item.data.overview || details.overview, details.englishOverview].filter(Boolean).join('\n');
    return { key: key(item), facts };
  }));
  if (castSupported.length === 1 && !mismatchedCountries.has(key(castSupported[0]))) return castSupported[0];
  if (!candidates.length) return null;
  const identifier = source.match(/\bSCP[\s-]*(\d{2,5})\b/iu);
  const eligible = candidates.filter(c => !mismatchedCountries.has(c.key) && (!identifier ||
    new RegExp('SCP[\\s-]*' + identifier[1] + '\\b', 'iu').test(c.facts)));
  if (!eligible.length) return null;
  const answer = await ai.identifyStory(source, eligible);
  const chosen = eligible.find(c => c.key === answer?.key);
  if (!chosen || !answer) return null;
  let pairs = collectDistinctQuotes(answer.evidence, source, chosen.facts);
  // Recheck a long transcript around verified excerpts if the remaining quotations were inexact.
  if (pairs.length < 2 && transcript.length > 3000) {
    const anchors = answer.evidence.map(pair => pair.source.trim()).filter(quote => quote.length >= 5 && transcript.includes(quote));
    const passages = anchors.map(quote => {
      const offset = transcript.indexOf(quote);
      return transcript.slice(Math.max(0, offset - 900), offset + quote.length + 900);
    });
    const focus = [...new Set([transcript.slice(0, 2300), ...passages])].join('\n');
    const checked = await ai.identifyStory(focus, eligible);
    if (checked?.key === chosen.key) {
      pairs = collectDistinctQuotes([...answer.evidence, ...checked.evidence], source, chosen.facts);
    }
  }
  if (pairs.length < 2 || !pairs.some(p => p.catalog.length >= 5 &&
      !candidates.some(c => c !== chosen && c.facts.normalize('NFKC').toLowerCase().replace(/\s+/gu, '').includes(p.catalog)))) return null;
  const winner = found.get(chosen.key);
  if (!winner) return null;
  const baseTitle = normalizeWorkTitle(winner.data.title || winner.data.name);
  const relatedEdition = all.some(other => {
    const otherName = normalizeWorkTitle(other.data.title || other.data.name);
    return other.type === winner.type && other.data.id !== winner.data.id && baseTitle.length >= 2 &&
      otherName.length > baseTitle.length && otherName.startsWith(baseTitle);
  });
  if (relatedEdition && /원작|리메이크|리부트|재해석/u.test(source)) {
    const details = await search.getDetails(winner.data.id, winner.type);
    const knownPeople = [...(details.mainCast || []), ...(details.directors || [])];
    const year = (winner.data.releaseDate || winner.data.firstAirDate)?.slice(0, 4);
    const namedYear = year && new RegExp(year + '(?:년작|년\\s*(?:개봉|방영)|[)）])', 'u').test(source);
    if (!namedYear && !knownPeople.some(person => person.name.length >= 2 && source.includes(person.name))) return null;
  }
  return winner;
}

/** For an explicitly tagged work, distinguish its editions using the narrated story alone. */
export async function verifyTaggedEdition(ai: IAIAnalyzerPort, search: IContentSearchPort,
  video: YouTubeVideoInfo, selected: ContentMatchResult, alternatives: ContentMatchResult[]) {
  const title = selected.data.title || selected.data.name;
  if (!title || ![...video.description.matchAll(/#([\p{L}\p{N}_]+)/gu)].some(m => named(selected.data, m[1]))) return false;
  const transcript = video.transcript || await ai.getMappingTranscript(video.id);
  if (!transcript.trim()) return false;
  const base = normalizeWorkTitle(title);
  const family = new Map([[selected.data.id, selected]]);
  for (const item of [...alternatives, ...await search.searchMulti(title)]) {
    const name = normalizeWorkTitle(item.data.title || item.data.name);
    if (item.type === selected.type && name.startsWith(base)) family.set(item.data.id, item);
  }
  if (family.size < 2 || family.size > 12) return false;
  const candidates = await Promise.all([...family.values()].map(async item => {
    const details = await search.getDetails(item.data.id, item.type);
    return { key: item.type + '/' + item.data.id, facts: details.overview || details.englishOverview || '' };
  }));
  if (candidates.some(item => !item.facts.trim())) return false;
  const source = excerpt(transcript);
  const answer = await ai.identifyStory(source, candidates);
  const chosen = candidates[0];
  if (answer?.key !== chosen.key) return false;
  const pairs = collectDistinctQuotes(answer.evidence, source, chosen.facts);
  return pairs.filter(p => p.catalog.length >= 5 && candidates.slice(1).every(other =>
    !other.facts.normalize('NFKC').toLowerCase().replace(/\s+/gu, '').includes(p.catalog))).length >= 2;
}

// A country's history and the events in a synopsis can identify an event shared by
// several productions. Require a production credit before publishing an event-led review.
export async function needsHistoricalCreditReview(ai: IAIAnalyzerPort, search: IContentSearchPort,
  video: YouTubeVideoInfo, selected: ContentMatchResult) {
  const opening = openingCreditLines(video.description);
  const text = video.title + '\n' + opening;
  if (!/세계\s*대전|[12]차\s*대전|전쟁|내전|학살|항쟁|독립운동|혁명|역사적\s*사건/u.test(text)) return false;
  const details = await search.getDetails(selected.data.id, selected.type);
  if (!(details.genreIds || selected.data.genreIds || []).includes(36)) return false;
  const source = normalizeWorkTitle(text);
  const names = [selected.data.title, selected.data.originalTitle, selected.data.name, selected.data.originalName, ...(details.aliases || [])];
  if (names.some(name => name && normalizeWorkTitle(name).length >= 3 && source.includes(normalizeWorkTitle(name)))) return false;
  const people = [...(details.directors || []), ...(details.mainCast || [])];
  if (people.some(person => normalizeWorkTitle(person.name).length >= 3 && source.includes(normalizeWorkTitle(person.name)))) return false;
  const frame = await ai.readFrameCredit(video.id).catch(() => null);
  if (!frame || !names.some(name => name && normalizeWorkTitle(name) === normalizeWorkTitle(frame.title))) return true;
  return Boolean(frame.year && details.releaseDate && !details.releaseDate.startsWith(frame.year));
}

// A local theatrical release can fall in the year after the original premiere.
// Require title, compatible year and two catalog-grounded narrative quotations.
export async function matchDatedRecap(ai: IAIAnalyzerPort, search: IContentSearchPort, video: YouTubeVideoInfo) {
  const credit = video.title.match(/(?:^|\s[-–/]\s)([^-–/()]{1,60})\s*\(((?:19|20)\d{2})\)\s*$/u);
  if (!credit) return null;
  const work = credit[1].trim();
  const year = Number(credit[2]);
  const [movies, series] = await Promise.all([search.searchMovies(work), search.searchTV(work)]);
  const entries: ContentMatchResult[] = [
    ...movies.map(data => ({type:'movie' as const, data})),
    ...series.map(data => ({type:'tv' as const, data})),
  ];
  const hits = entries.filter(({data}) => named(data, work) &&
    Math.abs(year - Number((data.releaseDate || data.firstAirDate || '').slice(0,4))) <= 1 && data.posterPath && data.overview);
  if (!hits.length) return null;
  const candidates = hits.map(({type,data}) => ({ key: type + '/' + data.id, facts: data.overview! }));
  const source = excerpt([video.transcript,video.endingTranscript].filter(Boolean).join('\n'));
  const answer = await ai.identifyStory(source, candidates);
  const index = candidates.findIndex(candidate => candidate.key === answer?.key);
  if (!answer || index < 0) return null;
  const pairs = collectDistinctQuotes(answer.evidence,source,candidates[index].facts);
  const distinctive = pairs.filter(pair => pair.catalog.length >= 5 && !candidates.some((candidate,n) =>
    n !== index && normalizeWorkTitle(candidate.facts).includes(normalizeWorkTitle(pair.catalog))));
  return pairs.length >= 2 && distinctive.length ? hits[index] : null;
}

// Dub credits name the characters even when automatic captions misspell the title.
export function dubRoleNames(description: string): string[] {
  return [...new Set([...description.matchAll(/^\s*([가-힣A-Za-z][가-힣A-Za-z ·]{1,35})\s*[(（]\s*CV\s*[.:：]/gimu)]
    .map(match => match[1].trim()))];
}

export async function matchDubCredits(ai: IAIAnalyzerPort, search: IContentSearchPort, video: YouTubeVideoInfo, names: string[]) {
  if (names.length < 3 || !/(?:총\s*\d+\s*(?:화|회)|\d+\s*(?:화|회|편).{0,16}(?:방영|방송|제작)|시즌\s*\d+)/u.test(
    [video.description,video.transcript,video.endingTranscript].filter(Boolean).join(' '))) return null;
  const fullNames = names.filter(n => n.trim().split(/\s+/u).length >= 2).slice(0,5);
  if (fullNames.length < 2) return null;
  const aliases = await Promise.all(fullNames.map(n=>ai.transliterateWorkTitle(n,'english')));
  const creditText = fullNames.map((n,i)=>n + ' / ' + aliases[i].join(' / ')).join('\n');
  const terms = await ai.suggestStoryTitles('Character credits for the same television series:\n' + creditText +
    '\n' + (video.transcript || '').slice(0, 1600));
  const results = await Promise.all(terms.map(term=>search.searchTV(term)));
  const found = new Map(results.flat().filter(data=>data.posterPath).map(data=>[data.id,data]));
  const canonical = (name:string) => name.replace(/\([^)]*\)/gu,'').toLowerCase().normalize('NFKD')
    .replace(/\p{M}/gu,'').trim().split(/[\s-]+/u).sort().join(' ');
  const supported = [];
  for (const data of [...found.values()].slice(0,12)) {
    const details = await search.getDetails(data.id,'tv');
    const roles = new Set((details.characters || []).map(canonical));
    const matched = new Set<string>();
    for (const forms of aliases) {
      const credited = forms.map(canonical).find(form=>form.includes(' ') && roles.has(form));
      if (credited) matched.add(credited);
    }
    if (matched.size >= 2) supported.push(data);
  }
  return supported.length===1 ? {type:'tv' as const,data:supported[0]} : null;
}
