// npx ts-node -r tsconfig-paths/register scripts/evaluate-confirmed-mappings.ts snapshot.jsonl
// One JSON object per line: videoId, title, expectedId, expectedType. Keep the same
// independent snapshot across revisions. Stdout is JSONL for paired comparisons.
import 'dotenv/config';
import { readFileSync } from 'fs';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RegisterVideoUseCase } from '../src/application/use-cases/register-video';
import { Test } from '@nestjs/testing';
import { INJECTION_TOKENS as T } from '../src/shared/constants';
import { YouTubeExtractorAdapter } from '../src/infrastructure/external-services/youtube/adapters';
import { TMDBAdapter } from '../src/infrastructure/external-services/tmdb/tmdb.adapter';
import { OpenAIAdapter } from '../src/infrastructure/external-services/openai';
import { WebSearchAdapter } from '../src/infrastructure/external-services/web-search';
import { TitleExtractionService, EndingDetectionService, PrimaryVideoSelectionService } from '../src/domain/services';
import { Content } from '../src/domain/entities';

async function main() {
  Logger.overrideLogger(false);
  const samples = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const module = await Test.createTestingModule({ providers: [
    RegisterVideoUseCase, ConfigService, TitleExtractionService, EndingDetectionService, PrimaryVideoSelectionService,
    { provide: T.YOUTUBE_EXTRACTOR, useClass: YouTubeExtractorAdapter },
    { provide: T.CONTENT_SEARCH, useClass: TMDBAdapter },
    { provide: T.AI_ANALYZER, useClass: OpenAIAdapter },
    { provide: T.WEB_SEARCH, useClass: WebSearchAdapter },
    { provide: T.VIDEO_REPOSITORY, useValue: { exists: () => false, save: () => {}, queueMappingReview: () => {}, findByContentId: () => [] } },
    { provide: T.CONTENT_REPOSITORY, useValue: { findById: () => null, save: (c: Content) => c.id.getValue() } },
    { provide: T.CHANNEL_REPOSITORY, useValue: { exists: () => true } },
  ] }).compile();
  await module.init();
  try {
    for (const sample of samples) {
      const result = await module.get(RegisterVideoUseCase).execute({
        videoId: sample.videoId, title: sample.title, description: '', publishedAt: '', updatedAt: '',
        channelId: '', channelName: '', thumbnail: '',
      });
      const status = result.reviewPending ? 'review' : !result.data ? 'failed' :
        result.data.tmdbId === sample.expectedId && result.data.tmdbType === sample.expectedType ? 'correct' : 'wrong';
      console.log(JSON.stringify({ videoId: sample.videoId, status, result }));
    }
  } finally { await module.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
