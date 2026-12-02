export interface EndingInput {
  title: string;
  description: string;
  keywords?: string[];
  duration: number;
  channelId: string;
}

export function endingFeatures(video: EndingInput, type: string, tail: string, probability: number | null) {
  const values: Record<string, number> = {
    ['channel=' + video.channelId]: 1,
    ['type=' + (type || 'unknown')]: 1,
    duration: Math.log1p(video.duration),
    evidence: probability === null ? 0 : Math.log(Math.max(1, probability) / Math.max(1, 100 - probability)),
    missing: Number(probability === null),
  };
  const fields = {title: video.title, description: video.description.slice(0, 800), tags: (video.keywords || []).join(' ')};
  for (const [field, value] of Object.entries(fields)) {
    const text = value.replace(/\s+/gu, '');
    for (const term of ['결말포함','스포','예고','홍보','광고','개봉','시즌','총정리','몰아보기','최종','완결','결말','엔딩','요약','전편']) {
      if (text.includes(term)) values[field + '=' + term] = 1;
    }
  }
  const outro = tail.slice(-1800);
  values.invitation = Number(/직접.{0,20}(확인|감상)|궁금.{0,18}(극장|넷플릭스|본편)/u.test(outro));
  values.question = Number(/과연.{0,60}(있을까|될까|일까|까요)/u.test(outro));
  values.conclusion = Number(/막을 내|끝이 납|영화는 끝|마지막 장면|엔딩 크레딧/u.test(outro));
  const creator = 'format:' + video.channelId + ':';
  values[creator + 'runtime'] = Math.log((60 + video.duration) / 1200);
  values[creator + 'tv'] = Number(type === 'tv');
  values[creator + 'endingTitle'] = Number(video.title.includes('결말'));
  values[creator + 'episode'] = Number(/\d+\s*[화회부]/u.test(video.title));
  for (const tag of new Set(video.keywords || [])) values['format:tag:' + tag.trim().toLowerCase()] = 1;
  const signals = {
    partial: /[1-9]\d*\s*[화회].{0,12}(까지|리뷰)|다음.{0,6}(회차|에피소드)/u,
    teaser: /예고편|티저|방영 예정|개봉 예정|루머|예측/u,
    purchase: /유료광고|유료 광고|협찬|제작비|저작권자의/u,
    scope: /최종회|최종화|마지막 회|전체 줄거리|전편 몰아보기/u,
    resolves: /결국.{0,25}(죽|사망|재회|구출|떠나)|세월이 흐|몇 년 후/u,
  };
  for (const [key, pattern] of Object.entries(signals)) {
    values['format:source:' + key] = Number(pattern.test(video.title + ' ' + video.description.slice(0,800)));
    values['format:tail:' + key] = Number(pattern.test(outro));
  }
  return values;
}

/** Evidence about the scope of the recap, retaining which part of the video supplied it. */
export function recapScopeFeatures(video: EndingInput, opening: string, tail: string): Record<string, number> {
  const sections = {
    source: video.title + ' ' + video.description.slice(0, 800),
    intro: opening.slice(0, 900),
    tail: tail.slice(-2200),
  };
  const cues = {
    address: /여러분|구독자|오늘.{0,4}소개/gu,
    withheld: /결말.{0,7}(?:공개하지|포함하지|제외|없)|스포.{0,4}없이|나머지.{0,10}직접/gu,
    conclusion: /모든.{0,6}사건.{0,4}끝|그렇게.{0,20}끝|마지막.{0,4}장면|영화.{0,4}막을 내/gu,
    future: /다음.{0,5}(시즌|회차|화에서)|추후.{0,5}공개|과연.{0,36}까요/gu,
    exclusive: /까지.{0,4}(요약|리뷰)|시사회|유료\s*광고|스포일러.{0,4}포함/gu,
  };
  const result: Record<string, number> = {};
  for (const [section, text] of Object.entries(sections)) {
    const range = /\d{1,3}\s*(?:화|회|부)?\s*(?:~|[-–]|부터)\s*\d{1,3}\s*(?:화|회|부)|\d{1,3}\s*[화회]\s*까지/u;
    result[section + 'bounded'] = Number(range.test(text));
    for (const [cue, pattern] of Object.entries(cues)) {
      result[section + cue] = Math.min(3, (text.match(pattern) || []).length);
    }
  }
  return result;
}
