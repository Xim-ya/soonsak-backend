jest.mock("youtubei.js", () => ({ Innertube: {} }));
import { ConfigService } from '@nestjs/config';
import { YouTubeExtractorAdapter } from './youtube-extractor.adapter';

const id = '5749Mr542Yk';
const other = 'ulUiTUXXhgg';
const track = 'https://www.youtube.com/api/timedtext?v=' + id;

function setup() {
  const adapter = new YouTubeExtractorAdapter(new ConfigService());
  adapter['captionTracks'].set(id, track);
  return adapter;
}

afterEach(() => jest.restoreAllMocks());

it('reads an advertised caption once for concurrent requests', async () => {
  const adapter = setup();
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n실제 자막'));
  const [a, b] = await Promise.all([adapter.getTranscript(id), adapter.getTranscript(id)]);
  expect(a).toEqual({ text: '실제 자막', endingText: '실제 자막' });
  expect(b).toEqual(a);
  expect(await adapter.getTranscript(id)).toEqual(a);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('defers queued requests on 429 and respects Retry-After', async () => {
  const adapter = setup();
  const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 429, headers: { 'Retry-After': '3600' } }));
  const start = Date.now();
  const [a, b] = await Promise.all([adapter.getTranscript(id), adapter.getTranscript(other)]);
  expect(a.failure).toBe('rate_limited');
  expect(b.failure).toBe('cooldown');
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(adapter['transcriptRetryAt']).toBeGreaterThanOrEqual(start + 3600000);
});

it('records a bot challenge separately from HTTP 429', async () => {
  const adapter = setup();
  jest.spyOn(adapter as any, 'extractTranscriptWithYoutubeTranscript').mockRejectedValue(new Error('Sign in to confirm you’re not a bot'));
  expect((await adapter.getTranscript(other)).failure).toBe('login_required');
});

it('preserves a line repeated at the ending without duplicating adjacent rolling captions', async () => {
  const adapter = setup();
  const cue = '00:00:00.000 --> 00:00:02.000';
  const captions = ['다시 만나자', '다시 만나자', '시간이 흘렀다', '다시 만나자'];
  const vtt = 'WEBVTT\n\n' + captions.map(line => cue + '\n' + line).join('\n\n');
  jest.spyOn(global, 'fetch').mockResolvedValue(new Response(vtt));
  expect(await adapter.getTranscript(id)).toEqual({
    text: '다시 만나자 시간이 흘렀다',
    endingText: '다시 만나자 시간이 흘렀다 다시 만나자',
  });
});
