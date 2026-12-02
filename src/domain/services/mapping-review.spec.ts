import { contradictorySubjectType, multipleReviewedFilms } from './mapping-review';
import { conflictingCreditType, needsEditionReview } from './mapping-review';

describe('mapping review', () => {
  it('requires review for a slate announcement and a cross-work pre-release recap', () => {
    expect(multipleReviewedFilms('총 5편의 MCU 마블 애니메이션 총정리!', '')).toBe(true);
    expect(multipleReviewedFilms('둠스데이 보기 전 필수 내용 + 엔드게임 이후 모든 스토리 총정리', '')).toBe(true);
    expect(multipleReviewedFilms('호크아이 5화 총정리', '')).toBe(false);
  });
  const base = { id: 1, name: '작품' };
  const sequel = { type: 'tv', data: { id: 2, name: '작품: 리부트' } };
  it('holds a base-title match with a distinct related edition', () => {
    expect(needsEditionReview(base, 'tv', [sequel])).toBe(true);
    expect(needsEditionReview(sequel.data, 'tv', [{ type: 'tv', data: base }])).toBe(false);
    expect(needsEditionReview(base, 'movie', [sequel])).toBe(false);
  });
  it('checks explicit opening credits without treating genre hashtags as credits', () => {
    expect(conflictingCreditType('영화 "작품" 입니다', 'tv')).toBe(true);
    expect(conflictingCreditType('#영화추천 #드라마', 'tv')).toBe(false);
  });
});

describe('inconsistent review credits', () => {
  it('holds a title naming a drama when the description credits a movie', () => {
    expect(contradictorySubjectType('1년 후를 그린 드라마 (영화/드라마 리뷰)', '영화 "북쪽 길" 입니다')).toBe(true);
    expect(contradictorySubjectType('80년대 공포영화 (영화/드라마 리뷰)', '영화 "북쪽 길" 입니다')).toBe(false);
  });
});
