import { conflictingCreditType, needsEditionReview } from './mapping-review';

describe('mapping review', () => {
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
