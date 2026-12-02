import { nonRecapReason } from '@/domain/services/mapping-review';
import { narratesAdaptationFinale } from '@/domain/services/ending-narration-patterns';
import { dubRoleNames, matchDatedRecap, matchDubCredits } from './match-story-evidence';
import type { IAIAnalyzerPort, IContentSearchPort, YouTubeVideoInfo } from '@/application/ports';

describe('editorial scope and edition evidence', () => {
  it('keeps a normal review when another release is mentioned', () => {
    expect(nonRecapReason('≪마블 울버린≫ 공식 예고편 떡밥 총정리', '첫 트레일러가 공개되었습니다.')).toBeTruthy();
    expect(nonRecapReason('≪마블 울버린≫ 본편 리뷰', '첫 트레일러가 공개되었던 시절을 떠올립니다.')).toBeNull();
    expect(nonRecapReason('개봉 소식', '오래전 개봉을 앞두고 본 예고편을 떠올리며 본편 이야기를 시작합니다.')).toBeNull();
    expect(nonRecapReason('영화 감상법', '작품의 처음부터 마지막까지 이야기합니다.')).toBeNull();
    expect(nonRecapReason('신작', '개봉을 앞두고 있습니다. 오늘은 소식을 알아봅니다. 프로모 아트를 공개했습니다.')).toBeTruthy();
  });
  it('requires the narrated adaptation ending before the switch to the original', () => {
    const shift='원작이 완결되기 전에 방영했습니다. 애니 결말 이후의 내용은 원작에서 이어집니다.';
    expect(narratesAdaptationFinale(shift)).toBe(false);
    expect(narratesAdaptationFinale('주인공이 돌아오며 이야기는 끝을 맞이합니다. '+shift)).toBe(true);
    expect(narratesAdaptationFinale(shift+' 원작은 끝을 맞이합니다.')).toBe(false);
  });
  it('requires separate exact narrative evidence for a dated title', async () => {
    const hit={id:4,title:'동명',releaseDate:'2010-04-03',posterPath:'/p',overview:'항구의 고아가 보석을 찾아 떠난다'};
    const search={searchMovies: async()=>[hit],searchTV:async()=>[]} as unknown as IContentSearchPort;
    const video={title:'3분 요약 - 동명 (2011)',transcript:'항구에서 자란 아이가 보석을 찾아간다'} as YouTubeVideoInfo;
    const ai={identifyStory:async()=>({key:'movie/4',evidence:[{source:'항구에서',catalog:'항구의 고아가'},
      {source:'존재하지 않는 인물',catalog:'보석을 찾아'}]})} as unknown as IAIAnalyzerPort;
    expect(await matchDatedRecap(ai,search,video)).toBeNull();
  });
  it('matches independent full role names even when the catalog reverses their order', async () => {
    const roles=['타나카 하루', '하야시 미오', '야마토 유키'];
    const aliases: Record<string,string[]> = {
      '타나카 하루':['Tanaka Haru'], '하야시 미오':['Hayashi Mio'], '야마토 유키':['Yamato Yuki'],
    };
    const ai={transliterateWorkTitle:async (role:string)=>aliases[role],
      suggestStoryTitles:async()=>['후보']} as unknown as IAIAnalyzerPort;
    const hit={id:1,name:'후보',posterPath:'/poster'};
    const characters = ['Haru Tanaka (voice)','Mio Hayashi (voice)'];
    const search={searchTV:async()=>[hit],getDetails:async()=>({characters})} as unknown as IContentSearchPort;
    const video={description:'총 12화 더빙 배역'} as YouTubeVideoInfo;
    expect((await matchDubCredits(ai,search,video,roles))?.data.id).toBe(1);
    characters[1]='Mio Tanaka (voice)';
    expect(await matchDubCredits(ai,search,video,roles)).toBeNull();
  });
  it('does not treat a soundtrack listing as character credits', async () => {
    const ai={} as IAIAnalyzerPort;
    expect(await matchDubCredits(ai,{} as IContentSearchPort,{description:'사용음악\nTrack: Waltz'} as YouTubeVideoInfo,dubRoleNames('사용음악\nTrack: Waltz'))).toBeNull();
  });
});
