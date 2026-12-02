import { Injectable, Logger } from '@nestjs/common';
import { Video } from '@/domain/entities';
import { IVideoRepository } from '@/domain/repositories';
import { VideoId, TMDBId } from '@/domain/value-objects';
import { VideoMapper, VideoDBRecord } from '../mappers';
import { SupabaseClientProvider } from '../supabase-client.provider';
import { SUPABASE_TABLES } from '../supabase-tables';

/**
 * Supabase 비디오 리포지토리 구현체
 */
@Injectable()
export class SupabaseVideoRepository implements IVideoRepository {
  private readonly logger = new Logger(SupabaseVideoRepository.name);

  constructor(private readonly supabaseProvider: SupabaseClientProvider) {}

  async endingReferences(channelId: string, excludeVideoId: string) {
    const { data, error } = await this.supabaseProvider.getClient().from(SUPABASE_TABLES.VIDEOS)
      .select('title,runtime,includes_ending,content_id,content_type').eq('channel_id', channelId)
      .eq('status', 'confirmed').neq('id', excludeVideoId).not('includes_ending', 'is', null)
      .not('content_id', 'is', null).order('id').limit(1000);
    if (error) throw new Error(error.message);
    return (data || []).map(row => ({ title: row.title, runtime: row.runtime, includesEnding: row.includes_ending,
      workId: row.content_id, workType: row.content_type }));
  }

  async queueMappingReview(input: Parameters<IVideoRepository['queueMappingReview']>[0]): Promise<void> {
    const { error } = await this.supabaseProvider.getClient().from(SUPABASE_TABLES.VIDEOS)
      .upsert({ id: input.id, title: input.title, channel_id: input.channelId, thumbnail_url: input.thumbnail,
        runtime: input.runtime, includes_ending: input.includesEnding, uploaded_at: input.uploadedAt,
        status: 'needs_review', mapping_review_reason: input.reason, is_primary: false },
      { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }

  async exists(id: VideoId): Promise<boolean> {
    const { data, error } = await this.supabaseProvider.getClient()
      .from(SUPABASE_TABLES.VIDEOS)
      .select('id')
      .eq('id', id.getValue())
      .single();

    return !error && !!data;
  }

  async findById(id: VideoId): Promise<Video | null> {
    const { data, error } = await this.supabaseProvider.getClient()
      .from(SUPABASE_TABLES.VIDEOS)
      .select('*')
      .eq('id', id.getValue())
      .single();

    if (error || !data) {
      return null;
    }

    return VideoMapper.toDomain(data as VideoDBRecord);
  }

  async findByContentId(contentId: TMDBId): Promise<Video[]> {
    const { data, error } = await this.supabaseProvider.getClient()
      .from(SUPABASE_TABLES.VIDEOS)
      .select('*')
      .eq('content_id', contentId.getValue());

    if (error || !data) {
      return [];
    }

    return data.map((record) => VideoMapper.toDomain(record as VideoDBRecord));
  }

  async save(video: Video): Promise<void> {
    const record = VideoMapper.toPersistence(video);

    const { error } = await this.supabaseProvider.getClient().from(SUPABASE_TABLES.VIDEOS).upsert(record, {
      onConflict: 'id',
    });

    if (error) {
      this.logger.error(`Failed to save video: ${error.message}`);
      throw new Error(`Failed to save video: ${error.message}`);
    }
  }

  async updatePrimaryStatus(id: VideoId, isPrimary: boolean): Promise<void> {
    const { error } = await this.supabaseProvider.getClient()
      .from(SUPABASE_TABLES.VIDEOS)
      .update({
        is_primary: isPrimary,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id.getValue());

    if (error) {
      this.logger.error(`Failed to update primary status: ${error.message}`);
      throw new Error(`Failed to update primary status: ${error.message}`);
    }
  }

  async findPrimaryByContentId(contentId: TMDBId): Promise<Video | null> {
    const { data, error } = await this.supabaseProvider.getClient()
      .from(SUPABASE_TABLES.VIDEOS)
      .select('*')
      .eq('content_id', contentId.getValue())
      .eq('is_primary', true)
      .single();

    if (error || !data) {
      return null;
    }

    return VideoMapper.toDomain(data as VideoDBRecord);
  }

  async getRecentVideoIds(channelId: string, limit = 50): Promise<string[]> {
    const { data, error } = await this.supabaseProvider.getClient()
      .from(SUPABASE_TABLES.VIDEOS)
      .select('id')
      .eq('channel_id', channelId)
      .order('uploaded_at', { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return (data || []).map((row) => row.id);
  }

  async findExistingIds(videoIds: string[]): Promise<string[]> {
    if (videoIds.length === 0) {
      return [];
    }

    const { data, error } = await this.supabaseProvider.getClient()
      .from(SUPABASE_TABLES.VIDEOS)
      .select('id')
      .in('id', videoIds);

    if (error) {
      this.logger.error(`Failed to find existing ids: ${error.message}`);
      return [];
    }

    return (data || []).map((row) => row.id);
  }
}
