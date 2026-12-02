import { endingFeatures, EndingInput, recapScopeFeatures } from './ending-features';
import { endingCalibration } from './ending-calibration';
import { Injectable } from '@nestjs/common';

export interface EndingSignals {
  direct?: boolean;
  confidence: number;
  extractedTitle: string | null;
  mediaTypeHint: string | null;
  reasoning: string;
  secondary?: boolean;
}

interface EndingWeights {
  intercept: number;
  coefficients: Record<string, number>;
  tailEmbedding: number[];
}

@Injectable()
export class EndingDetectionService {
  readonly calibration: EndingWeights & { threshold: number; disagreement: EndingWeights; scopeDisagreement?: EndingWeights } = endingCalibration;

  decide(video: EndingInput, type: string, tail: string, probability: number, embedding: number[], extraction?: EndingSignals, opening = ''): boolean | null {
    const weights = this.calibration.tailEmbedding;
    if (embedding.length !== weights.length || !embedding.every(Number.isFinite)) {
      throw new Error('Invalid ending narration embedding');
    }
    const features = endingFeatures(video, type, tail, probability);
    const baseMargin = this.score(this.calibration, features, embedding) - this.calibration.threshold;
    const decision = baseMargin >= 0;
    const qualify = (margin: number): boolean | null => {
      const verdict = margin >= 0;
      if (!Number.isFinite(margin) || !Number.isFinite(baseMargin) ||
          !Number.isFinite(probability) || probability < 0 || probability > 100) return null;
      const conflicting = extraction?.direct !== undefined && extraction.direct !== verdict;
      const uncertainNarration = probability >= 40 && probability <= 60;
      if (margin === 0 || (conflicting && uncertainNarration && Math.abs(margin) < 1)) return null;
      return verdict;
    };
    if (extraction?.direct === undefined || extraction.direct === decision) return qualify(baseMargin);
    const confidence = extraction.confidence / 100;
    const signals: Record<string, number> = {
      ...features,
      direct: Number(extraction.direct),
      interaction: Number(extraction.direct) * features.evidence,
      directConfidence: confidence,
      directPresent: Number(Boolean(extraction.extractedTitle)),
      typeAgrees: Number(Boolean(type) && extraction.mediaTypeHint === type),
      directTrust: extraction.direct ? confidence : -confidence,
      wasInTranscript: Number(extraction.reasoning.includes('자막')),
      wasInTitle: Number(extraction.reasoning.includes('제목')),
      wasInDescription: Number(extraction.reasoning.includes('설명')),
    };
    if (extraction.secondary !== undefined) signals.extraPhase = extraction.secondary ? 1 : -1;
    const reviewMargin = this.score(this.calibration.disagreement, signals, embedding);
    const reviewed = reviewMargin >= 0;
    const scopeModel = this.calibration.scopeDisagreement;
    if (reviewed === extraction.direct || !scopeModel) return qualify(reviewMargin);
    const scopeSignals = { ...signals, ...recapScopeFeatures(video, opening, tail) };
    return qualify(this.score(scopeModel, scopeSignals, embedding));
  }

  private score(model: EndingWeights, features: Record<string, number>, embedding: number[]): number {
    let score = model.intercept;
    for (const [name, value] of Object.entries(features)) score += value * (model.coefficients[name] || 0);
    for (let i = 0; i < embedding.length; i++) score += embedding[i] * model.tailEmbedding[i];
    return score;
  }
}
