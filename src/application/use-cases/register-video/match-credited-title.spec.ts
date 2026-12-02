import { TitleExtractionService } from '@/domain/services/title-extraction.service';
import { needsSequelCreditReview } from "./match-sequel-alias";
import { IAIAnalyzerPort, IContentSearchPort, YouTubeVideoInfo } from '@/application/ports';
import { matchChapteredSeries, matchCreditedTitle, openingCreditLines } from './match-credited-title';

describe('explicit work credits', () => {
  const data = (id: number, year: string) => ({ id, title: '창', releaseDate: year, mediaType: 'movie' });
  const lookup = (movies: ReturnType<typeof data>[], casts: Record<number, string[]> = {}) => ({
    searchMovies: jest.fn().mockResolvedValue(movies), searchTV: jest.fn().mockResolvedValue([]),
    getDetails: jest.fn(async (id: number) => ({ mainCast: casts[id]?.map(name => ({ name })) || [] })),
  }) as unknown as IContentSearchPort;
  it('distinguishes quoted emphasis from a labeled recap title', async () => {
    const title = '미국에서 쓰레기 "참교육"을 위해 경찰이 되는 범죄 드라마《더 쉴드》몰아보기!!';
    expect(new TitleExtractionService().extractCandidates(title)).toEqual(['더 쉴드']);
    const service = lookup([]);
    jest.spyOn(service, 'searchTV').mockResolvedValue([{
      id: 1414, name: '더 쉴드', mediaType: 'tv', overview: '', popularity: 0, voteAverage: 0, voteCount: 0,
    }]);
    await expect(matchCreditedTitle(service, title, '', [])).resolves.toMatchObject({ type: 'tv', data: { id: 1414 } });
    await expect(matchCreditedTitle(service, '《다른 작품》과 범죄 드라마《더 쉴드》몰아보기', '', [])).resolves.toBeNull();
  });
  it('keeps competing same-name releases in review', async () => {
    const service = lookup([data(1, '1998'), data(2, '2020')]);
    await expect(matchCreditedTitle(service, '', '영화 제목 - 어둠의 창', [])).resolves.toBeNull();
    const entries = [data(1, '1998'), data(2, '2020')].map(item => ({ ...item, title: '어둠의 창' }));
    await expect(matchCreditedTitle(lookup(entries), '', '영화 제목 - 어둠의 창', [])).resolves.toBeNull();
    await expect(matchCreditedTitle(lookup(entries), '', '영화 어둠의 창 (2020년작) 리뷰입니다.', []))
      .resolves.toMatchObject({ type: 'movie', data: { id: 2 } });
  });
  it('uses an explicitly credited performer to disambiguate the named subject', async () => {
    const entries = [data(1, '1998'), data(2, '2020')].map(item => ({ ...item, title: '파란 창' }));
    await expect(matchCreditedTitle(lookup(entries, { 2: ['김나래'] }), '김나래 주연', "오늘 소개한 분석 작품은 '파란 창'입니다", []))
      .resolves.toMatchObject({ data: { id: 2 } });
  });
  it('accepts a fused English article only when the catalog original carries the article', async () => {
    const candidate = { ...data(1, '2022'), title: '뱅큇', originalTitle: 'A Banquet', overview: '', popularity: 0, voteAverage: 0, voteCount: 0, mediaType: 'movie' as const };
    const service = lookup([]);
    const search = jest.spyOn(service, 'searchMovies').mockImplementation(async query => query === '뱅큇' ? [candidate] : []);
    await expect(matchCreditedTitle(service, '', '영화 "어뱅큇" 입니다', [])).resolves.toMatchObject({ data: { id: 1 } });
    search.mockImplementation(async query => query === '뱅큇' ? [{ ...candidate, originalTitle: 'Banquet' }] : []);
    await expect(matchCreditedTitle(service, '', '영화 "어뱅큇" 입니다', [])).resolves.toBeNull();
  });
  it('excludes promotional footers from work credits', () => {
    expect(openingCreditLines('구독과 좋아요 부탁드립니다\n영화 제목 - 다른 영화')).not.toContain('다른 영화');
  });
});

describe('series credits with chapters', () => {
  const data = { id: 17, name: '새벽', mediaType: 'tv' as const, overview: '', popularity: 0, voteAverage: 0, voteCount: 0 };
  const search = { searchTV: jest.fn(), getDetails: jest.fn() } as unknown as IContentSearchPort;
  const header = '공포 드라마 (영화리뷰)';
  const intro = '영화 " 새벽 시리즈 " 입니다';
  const chapters = intro + '\n00:00 새벽\n35:12 새벽 : 귀환';
  it('requires a unique series, multiple real seasons and separate credits with distinct timestamps', async () => {
    jest.spyOn(search, 'searchTV').mockResolvedValue([data]);
    jest.spyOn(search, 'getDetails').mockResolvedValue({ id: 17, seasonNumbers: [0, 1, 2] });
    await expect(matchChapteredSeries(search, header, chapters)).resolves.toEqual({ type: 'tv', data });
    await expect(matchChapteredSeries(search, '공포 영화', chapters)).resolves.toBeNull();
    await expect(matchChapteredSeries(search, header, chapters.replace('35:12', '00:00'))).resolves.toBeNull();
    jest.spyOn(search, 'getDetails').mockResolvedValue({ id: 17, seasonNumbers: [0, 1] });
    await expect(matchChapteredSeries(search, header, chapters)).resolves.toBeNull();
    jest.spyOn(search, 'searchTV').mockResolvedValue([data, { ...data, id: 18 }]);
    await expect(matchChapteredSeries(search, header, chapters)).resolves.toBeNull();
  });
});

describe('sparse catalog credits for a movie with a sequel', () => {
  it('holds a lone description credit and accepts an independently dated screen credit', async () => {
    const film = { id: 1, title: '하얀 밤', releaseDate: '2014-02-01', mediaType: 'movie' as const, overview: '', popularity: 0, voteAverage: 0, voteCount: 0 };
    const video = { id: 'example', title: '눈이 내린 날', description: '✔하얀 밤(2014)' } as YouTubeVideoInfo;
    const search = { searchMulti: jest.fn().mockResolvedValue([{ type: 'movie', data: { ...film, id: 2, title: '하얀 밤 2' } }]) } as unknown as IContentSearchPort;
    const ai = { getMappingTranscript: jest.fn().mockResolvedValue(''), readFrameCredit: jest.fn().mockResolvedValue(null) } as unknown as IAIAnalyzerPort;
    await expect(needsSequelCreditReview(ai, search, video, film)).resolves.toBe(true);
    jest.spyOn(ai, 'readFrameCredit').mockResolvedValue({ title: film.title, year: '2016' });
    await expect(needsSequelCreditReview(ai, search, video, film)).resolves.toBe(true);
    jest.spyOn(ai, 'readFrameCredit').mockResolvedValue({ title: film.title, year: '2014' });
    await expect(needsSequelCreditReview(ai, search, video, film)).resolves.toBe(false);
  });
});
