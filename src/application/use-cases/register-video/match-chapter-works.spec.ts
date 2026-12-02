import { IContentSearchPort } from '@/application/ports';
import { chapteredWorks } from './match-chapter-works';

describe('multi-work chapters', () => {
  const titles = ['푸른 밤', '붉은 해'];
  const search = { searchMulti: jest.fn(async (name: string) => titles.includes(name)
    ? [{ type: 'movie', data: { id: titles.indexOf(name) + 1, title: name } }] : []) } as unknown as IContentSearchPort;
  const title = '한국 영화 명장면 모음';
  it('requires two distinct works at separate timestamps', async () => {
    await expect(chapteredWorks(title, '00:00 인트로\n00:15 - 푸른 밤\n03:12 - 붉은 해', search)).resolves.toEqual(titles);
    await expect(chapteredWorks(title, '00:00 푸른 밤\n00:00 붉은 해\n01:00 푸른 밤', search)).resolves.toEqual(['푸른 밤']);
  });
  it('skips episode markers and ordinary chapter headings', async () => {
    await expect(chapteredWorks(title, '00:00 푸른 밤 1화\n01:00 푸른 밤 2화', search)).resolves.toEqual([]);
    await expect(chapteredWorks('푸른 밤 리뷰', '00:00 푸른 밤\n05:00 붉은 해', search)).resolves.toEqual([]);
  });
});
