/** An affirmative editorial label, including a review tag or a hashtag. */
export function hasEndingLabel(title: string): boolean {
  const text = title.normalize('NFKC');
  if (/예고편|티저|루머|결말\s*(?:미포함|불포함|제외)|결말\s*포함\s*(?:아님|아니|안|없|여부|인가|[?？])/u.test(text)) return false;
  return /(?:^|[\s#(【［\[/|·,])결말\s*포함(?=$|[)】］\]#/|·,!]|\s)/u.test(text);
}

// A plot question that leads straight into the series pitch and a viewing invitation.
export function endsWithSeriesPitch(tail: string): boolean {
  const outro = tail.slice(-1800).replace(/\s+/gu, ' ');
  const questions = [...outro.matchAll(/과연[^.!?？]{1,95}?(?:할|될|낼|울|을|갈|일|볼|릴|일어날)\s*까요[?？.!]?/gu)];
  const question = questions.at(-1);
  if (!question) return false;
  const after = outro.slice(question.index! + question[0].length).trim();
  if (!/^[^.!?？]{1,55}?(?:은|는)\s+[^.!?？]{1,200}?(?:이야기|그린|그려낸|드라마|시리즈|코미디)/u.test(after)) return false;
  return /(?:찾아보|시청|본방|본편|정주행|감상)[^.!?？]{0,40}(?:추천|바랍니다|바라며|확인|보세요)/u.test(after)
    && !/(?:결국|마침내|알고\s*보니|사실은|끝내).{0,75}(?:했|됐|졌|됩|합니다|됩니다)|결말을\s*(?:맞|보여)|이야기[가는]\s*끝/u.test(after);
}

/** Reconcile a negative ending assessment with explicit late narration. */
export function reconcileEndingNarration(
  initial: boolean | null, type: string, title: string, tail: string,
  probability: number, direct?: boolean,
): boolean | null {
  if (initial === null) return null;
  const outro = tail.slice(-4500).replace(/\s+/gu, ' ');
  if (initial) {
    // A review that explicitly ends by deferring the conflict to the sequel.
    if (type === 'movie' && /후기/u.test(title) &&
        /(?:후속편|다음\s*편|마지막\s*\d+편)[^.?!]{0,90}남겨\s*둔\s*채[^.?!]{0,90}예고하며\s*영화가\s*끝/u.test(outro)) return null;
    return true;
  }
  const labeled = (type === 'movie' || type === 'tv') && hasEndingLabel(title);
  if (labeled && probability >= 95 && probability <= 100) return true;
  if (type === 'movie' && probability >= 90 && probability <= 100 && !/예고편|티저|루머/u.test(title)) {
    // An aftermath followed closely by the film's closing narration. An isolated
    // twist, channel sign-off, or promise that a future event will occur is insufficient.
    const aftermath = /(?:일상(?:으로\s*돌아|을\s*되찾)|세상으로\s*나[가서]|(?:다시|새로이)\s*길을\s*(?:나서|떠나))/gu;
    const closure = /(?:영화(?:는|가)\s*(?:끝이\s*(?:납니다|난다)|막을\s*내(?:립니다|린다))|끝을\s*맞이(?:합니다|한다))/u;
    for (const match of outro.matchAll(aftermath)) {
      const following = outro.slice(match.index + match[0].length, match.index + match[0].length + 400);
      const end = closure.exec(following);
      if (end && !/^(?:지\s*못|지\s*않|면|게\s*될까)/u.test(following) && !/(?:예고편|다음\s*작품|과연|[?？]|을까요|될까요|는다면|면\s*어떨)/u.test(following.slice(0, end.index))) return true;
    }
  }
  if (type === 'tv' && direct === true) {
    const range = title.match(/(\d{1,3})\s*(?:화|회)?\s*(?:~|[-–]|부터)\s*(\d{1,3})\s*[화회]/u);
    if (range && Number(range[1]) >= 1 && Number(range[1]) < Number(range[2])) {
      const closes = outro.matchAll(/(\d{1,3})\s*[화회]\s*까지(?:의)?\s*(?:이야기|스토리|줄거리)(?:는|가)?\s*(?:모두\s*)?(?:끝이\s*(?:납니다|난다)|마무리됩니다)/gu);
      for (const close of closes) if (Number(close[1]) === Number(range[2])) return null;
    }
  }
  return labeled ? null : initial;
}

// Only a stated final scene qualifies, not a bare episode number or a preview.
export function narratedEpisodeEnd(tail: string): { episode: number; narration: string } | null {
  const outro = tail.slice(-4500).replace(/\s+/gu, ' ');
  const close = /장면을\s*끝으로\s*(\d{1,3})\s*[화회]\s*까지(?:의)?\s*(?:스토리|이야기|줄거리)(?:가|는)?\s*끝이\s*(?:납니다|난다)/u.exec(outro);
  if (!close || Number(close[1]) === 0) return null;
  return { episode: Number(close[1]), narration: outro.slice(0, close.index) };
}

// Pair a named recipient with a completed action in narration and the corresponding
// action in the episode overview. A shared character name alone is insufficient.
export function corroboratesEpisodeAction(narration: string, overview: string): boolean {
  const text = overview.replace(/\s+/gu, ' ');
  const actions = narration.matchAll(/([가-힣]{2,8}(?:에게|한테))\s+([가-힣]{2,8}?)(?:했습니다|하였다|했다|했죠|했어요)/gu);
  for (const [, recipient, action] of actions) {
    // Both captures contain Hangul only. Avoid treating a negated or hypothetical
    // action (e.g. 고백하지 않는다 / 고백할까) as corroboration.
    const affirmative = new RegExp(recipient + ' ' + action + '(?:하는데|한다|했다|했습니다|하며|하고|한 뒤)', 'u');
    if (affirmative.test(text)) return true;
  }
  return false;
}

// The narrator finishes the adaptation first, then explicitly changes medium.
export function narratesAdaptationFinale(tail: string): boolean {
  const transition = tail.search(/(?:애니(?:메이션)?|드라마)\s*결말\s*이후.{0,32}원작/u);
  if (transition < 0) return false;
  const adaptation = tail.slice(Math.max(0, transition - 1600), transition);
  return /(?:끝을\s*맞이(?:합니다|했습니다)|이야기[가는]\s*끝(?:이\s*납|납)니다)[.!\s]/u.test(adaptation) &&
    /(?:원작.{0,50}완결되기\s*전|(?:애니(?:메이션)?|드라마).{0,90}마무리되)/u.test(adaptation);
}
