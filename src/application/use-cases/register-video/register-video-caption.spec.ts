import { Test } from '@nestjs/testing';
import { INJECTION_TOKENS as T } from '@/shared/constants';
import { TitleExtractionService, EndingDetectionService, PrimaryVideoSelectionService } from '@/domain/services';
import { RegisterVideoUseCase } from './register-video.use-case';

it.each(['rate_limited', 'login_required', 'cooldown', 'unconfirmed'])(
  'queues an unpublished review with unknown ending on %s', async failure => {
    const queueMappingReview = jest.fn();
    const save = jest.fn();
    const video = { title: '결말포함 리뷰', duration: 1800, channelId: 'channel', thumbnail: '', publishedAt: '' };
    const module = await Test.createTestingModule({ providers: [
      RegisterVideoUseCase,
      { provide: T.YOUTUBE_EXTRACTOR, useValue: { getVideoInfo: () => video, getTranscript: () => ({text: '', failure}) } },
      { provide: T.VIDEO_REPOSITORY, useValue: { exists: () => false, save, queueMappingReview } },
      { provide: T.CHANNEL_REPOSITORY, useValue: { exists: () => true } },
      ...[T.CONTENT_REPOSITORY,T.CONTENT_SEARCH,T.AI_ANALYZER,T.WEB_SEARCH,TitleExtractionService,
        EndingDetectionService,PrimaryVideoSelectionService].map(provide => ({provide,useValue:{}})),
    ] }).compile();
    const result = await module.get(RegisterVideoUseCase).execute({videoId:'5749Mr542Yk',title:video.title,
      channelId:'channel',channelName:'채널',description:'',publishedAt:'',updatedAt:'',thumbnail:''});
    expect(result.reviewPending).toBe(true);
    expect(queueMappingReview).toHaveBeenCalledWith(expect.objectContaining({
      includesEnding:null, reason:expect.stringContaining(failure),
    }));
    expect(save).not.toHaveBeenCalled();
    await module.close();
  });

it('leaves the ending unknown when verified chapters refer to different films', async () => {
  const queueMappingReview = jest.fn();
  const estimateEnding = jest.fn();
  const video = { title: '영화 모음', description: '00:00 첫 번째 영화\n12:30 두 번째 영화', duration: 1800,
    channelId: 'channel', thumbnail: '', publishedAt: '', transcript: '첫 번째 작품과 두 번째 작품을 소개합니다.' };
  const module = await Test.createTestingModule({ providers: [
    RegisterVideoUseCase,
    { provide: T.YOUTUBE_EXTRACTOR, useValue: { getVideoInfo: () => video } },
    { provide: T.VIDEO_REPOSITORY, useValue: { exists: () => false, queueMappingReview } },
    { provide: T.CHANNEL_REPOSITORY, useValue: { exists: () => true } },
    { provide: T.AI_ANALYZER, useValue: { estimateEnding } },
    { provide: T.CONTENT_SEARCH, useValue: { searchMulti: (title: string) => [{
      type: 'movie', data: { id: title.startsWith('첫') ? 1 : 2, title },
    }] } },
    ...[T.CONTENT_REPOSITORY, T.WEB_SEARCH, TitleExtractionService, EndingDetectionService, PrimaryVideoSelectionService]
      .map(provide => ({ provide, useValue: {} })),
  ] }).compile();
  try {
    const result = await module.get(RegisterVideoUseCase).execute({ videoId: '5749Mr542Yk', title: video.title,
      description: video.description, channelId: 'channel', channelName: '채널', publishedAt: '', updatedAt: '', thumbnail: '' });
    expect(result.reviewPending).toBe(true);
    expect(queueMappingReview).toHaveBeenCalledWith(expect.objectContaining({ includesEnding: null }));
    expect(estimateEnding).not.toHaveBeenCalled();
  } finally { await module.close(); }
});
