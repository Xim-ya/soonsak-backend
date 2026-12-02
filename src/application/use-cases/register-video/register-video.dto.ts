import { ContentTypeValue } from '@/domain/value-objects';

/**
 * 비디오 등록 입력 DTO
 */
export interface RegisterVideoInput {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string;
  updatedAt: string;
  channelId: string;
  channelName: string;
  thumbnail: string;
  viewCount?: number;
  previousWork?: { id: number; type: ContentTypeValue };
}

/**
 * 비디오 등록 결과 DTO
 */
export interface RegisterVideoResult {
  success: boolean;
  reviewPending?: boolean;
  message: string;
  data?: {
    videoId: string;
    youtubeTitle: string;
    tmdbTitle: string;
    tmdbType: ContentTypeValue;
    tmdbId: number;
    includesEnding: boolean;
    contentId: number;
  };
}

/**
 * TMDB 후보 DTO
 */
export interface TMDBCandidateDTO {
  type: ContentTypeValue;
  data: {
    id: number;
    title?: string;
    name?: string;
    originalTitle?: string;
    originalName?: string;
    releaseDate?: string;
    firstAirDate?: string;
    overview: string;
    posterPath?: string;
    popularity: number;
    voteAverage: number;
  };
  confidence?: number;
  searchTerm?: string;
}
