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

// Some channels use a generic "movie" template while the actual headline identifies a TV series.
export function contradictorySubjectType(headline: string, description: string): boolean {
  const subject = headline.replace(/[(（][^()（）]*[)）]/gu, ' ').replace(/#\S+/gu, ' ');
  return /드라마|TV\s*시리즈|시즌\s*\d+/iu.test(subject) && !/영화/u.test(subject) &&
    /^\s*영화\s*["“‘'][^"”’'\n]{2,80}["”’']\s*입니다/u.test(description);
}

export function multipleReviewedFilms(title: string, description: string): boolean {
  const intro = (title + '\n' + description.slice(0, 750)).normalize('NFKC');
  if (/총\s*\d+\s*편의.{0,30}(?:총정리|라인업|예고편)/u.test(title) ||
      /보기\s*전.{0,32}(?:모든|전체)\s*(?:스토리|작품|캐릭터)/u.test(title)) return true;
  const installments = /(?:\d+\s*[,·]\s*)+\d+\s*편/u.test(intro) || /극장판\s*\d+편/u.test(title);
  return installments && /복습|통합본|지난\s*스토리|한\s*번에|한번에|풀스토리/u.test(intro);
}

// Require the introduction and the body to support the same editorial scope.
export function nonRecapReason(title: string, transcript: string): string | null {
  const opening = transcript.slice(0, 1800);
  const trailerAnalysis = /(?:예고편|트레일러|티저)\s*(?:(?:속|모든|숨은|완벽|떡밥|및)\s*)*(?:떡밥|분석|리뷰|총정리|공개)/u.test(title);
  if (trailerAnalysis && (/예고편|트레일러|티저/u.test(transcript) ||
      /(?:공식|[1-9]차)\s*(?:예고편|트레일러|티저)/u.test(title))) {
    return '예고편을 해설하는 영상으로 본편 매핑 보류';
  }
  if (/(?:촬영\s*트레이닝\s*시작|오프닝\s*루머\s*총정리|코믹콘.{0,35}후기|영화.{0,30}프리뷰)/u.test(title) &&
      /루머|개봉|소식|코믹콘/u.test(transcript)) {
    return '제작 소식·행사 후기 또는 개봉 전 전망을 다루는 영상';
  }
  if (/감상법|연출(?:의|을)?\s*(?:기법|분석)|촬영\s*기법/u.test(title) &&
      /참고할\s*만한\s*(?:표현|장면|예)|예시로\s*(?:들|살펴)/u.test(transcript)) {
    return '연출을 설명하기 위해 인용한 작품으로 단일 본편 리뷰가 아님';
  }
  if (/(?:개봉|공개)(?:을|를)?\s*앞두고/u.test(opening) &&
      /(?:소식|뉴스)(?:을|를)?\s*.{0,18}(?:확인|정리|전해|알아)/u.test(opening) &&
      /프로모(?:션)?\s*(?:이미지|아트)|공식\s*(?:티저|예고편)/u.test(transcript)) {
    return '개봉 전 홍보 자료와 소식을 소개해 본편 매핑 보류';
  }
  return null;
}
