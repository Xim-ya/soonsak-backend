import { endsWithSeriesPitch, corroboratesEpisodeAction, narratedEpisodeEnd, reconcileEndingNarration } from './ending-narration-patterns';

describe('late narration evidence', () => {
  const film = (tail: string, score = 95) => reconcileEndingNarration(false, 'movie', '영화 리뷰', tail, score);
  it('requires an aftermath before a nearby film closing', () => {
    expect(film('평온한 일상을 되찾고 영화는 막을 내립니다')).toBe(true);
    expect(film('영화는 막을 내립니다. 이전 작품에선 일상을 되찾고')).toBe(false);
    expect(reconcileEndingNarration(false, 'movie', '예고편 리뷰', '다시 길을 나서며 끝을 맞이합니다', 99)).toBe(false);
    expect(film('일상을 되찾지 못한다면 영화는 끝이 납니다')).toBe(false);
    expect(film('초기화되며 영화는 끝이 납니다')).toBe(false);
    expect(film('과연 일상을 되찾을까요? 영화는 끝이 납니다')).toBe(false);
    expect(film('다시 길을 나서며 끝을 맞이합니다', 89)).toBe(false);
    expect(reconcileEndingNarration(null, 'movie', '', '다시 길을 나서며 끝을 맞이합니다', 100)).toBeNull();
  });
  it('queues only conflicting assessments with the same explicit episode endpoint', () => {
    const check = (end: number, direct?: boolean) => reconcileEndingNarration(false, 'tv', '2~5화 총정리',
      end + '화까지의 이야기는 모두 끝이납니다', 8, direct);
    expect(check(5, true)).toBeNull();
    expect(check(15, true)).toBe(false);
    expect(check(5, false)).toBe(false);
  });
});

describe('editor and catalog evidence', () => {
  it('accepts a bracketed declaration only for a mapped work with strong narration evidence', () => {
    const check = (title: string, p: number, type = 'tv') => reconcileEndingNarration(false, type, title, '', p);
    expect(check('(결말 포함) 작품', 95)).toBe(true);
    expect(check('(결말 포함) 작품', 94)).toBeNull();
    expect(check('매즈 미켈슨 신작 (영화리뷰 결말 포함)', 96, 'movie')).toBe(true);
    expect(check('매즈 미켈슨 신작 (영화리뷰 결말 포함)', 20, 'movie')).toBeNull();
    expect(check('영화리뷰 #결말포함', 55)).toBeNull();
    expect(check('영화리뷰 결말 포함 아님', 97)).toBe(false);
    expect(check('(결말 포함) 작품', 99, '')).toBe(false);
    expect(check('[결말포함] 티저', 99)).toBe(false);
    expect(check('결말 포함인가요?', 99)).toBe(false);
  });

  it('holds a review which explicitly defers the conflict to the sequel', () => {
    const deferred = '마지막 3편을 남겨둔 채 싸움을 예고하며 영화가 끝이 났습니다.';
    expect(reconcileEndingNarration(true, 'movie', '스포일러 후기', deferred, 99)).toBeNull();
    expect(reconcileEndingNarration(true, 'movie', '스포일러 후기', '사건은 해결됐습니다. 후속편도 기대됩니다.', 99)).toBe(true);
  });

  it('checks the named recipient and the completed action before the narrated episode end', () => {
    const end = narratedEpisodeEnd('수진에게 고백했습니다. 두 사람이 만나는 장면을 끝으로 8화까지의 이야기가 끝이납니다.');
    expect(end?.episode).toBe(8);
    expect(corroboratesEpisodeAction(end!.narration, '민재는 수진에게 고백하는데…')).toBe(true);
    expect(corroboratesEpisodeAction(end!.narration, '정민에게 고백하는데…')).toBe(false);
    expect(corroboratesEpisodeAction(end!.narration, '수진에게 고백하지 않는다')).toBe(false);
    expect(corroboratesEpisodeAction('수진에게 고백할까요?', '수진에게 고백하는데…')).toBe(false);
    expect(narratedEpisodeEnd('8화까지의 이야기가 끝이납니다.')).toBeNull();
  });
});

describe('series pitch after a story question', () => {
  const pitch = '과연 사랑을 쟁취할 수 있을까요 보스 프린세스는 경호원이 되는 이야기를 그린 로맨틱코미디인데요. 전체 6부작으로 넷플릭스에서 찾아보시길 추천드립니다.';
  it('recognizes a cut to a premise without requiring ASR punctuation', () => {
    expect(endsWithSeriesPitch(pitch)).toBe(true);
    expect(endsWithSeriesPitch('두 사람은 재회합니다. 넷플릭스에서 찾아보시길 추천드립니다.')).toBe(false);
    expect(endsWithSeriesPitch(pitch.replace('보스 프린세스는', '결국 두 사람은 결혼합니다. 보스 프린세스는'))).toBe(false);
  });
});
