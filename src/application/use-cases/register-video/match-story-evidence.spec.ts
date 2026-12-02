import { ContentMatchResult, IAIAnalyzerPort, IContentSearchPort, YouTubeVideoInfo } from '@/application/ports';
import { verifyTaggedEdition } from './match-story-evidence';

describe('narrated evidence for a tagged edition', () => {
  const data = { id: 1, title: '한밤', mediaType: 'movie' as const, overview: '', popularity: 0, voteAverage: 0, voteCount: 0 };
  const film: ContentMatchResult = { type: 'movie', data };
  const sequel: ContentMatchResult = { type: 'movie', data: { ...data, id: 2, title: '한밤 2' } };
  const plot = '언니가 우체국을 찾아간다. 상자에 든 편지를 연다.';
  const video = { title: '사라진 편지', description: '#한밤', transcript: plot } as YouTubeVideoInfo;
  const pair = (text: string) => ({ source: text, catalog: text });
  const ai = { identifyStory: jest.fn() } as unknown as IAIAnalyzerPort;
  const catalog = (other: string) => ({
    searchMulti: async () => [film, sequel], getDetails: async (id: number) => ({ overview: id === 1 ? plot : other }),
  }) as unknown as IContentSearchPort;

  it('requires two distinct, literal plot matches absent from competing editions', async () => {
    jest.spyOn(ai, 'identifyStory').mockResolvedValue({ key: 'movie/1', evidence: [pair('언니가 우체국을'), pair('상자에 든 편지를')] });
    await expect(verifyTaggedEdition(ai, catalog('두 형제가 항해한다.'), video, film, [])).resolves.toBe(true);
    await expect(verifyTaggedEdition(ai, catalog(plot), video, film, [])).resolves.toBe(false);
    await expect(verifyTaggedEdition(ai, catalog(''), video, film, [])).resolves.toBe(false);
    jest.spyOn(ai, 'identifyStory').mockResolvedValue({ key: 'movie/1', evidence: [pair('언니가 우체국을'), pair('배우가 등장한다')] });
    await expect(verifyTaggedEdition(ai, catalog('두 형제가 항해한다.'), video, film, [])).resolves.toBe(false);
  });
});
