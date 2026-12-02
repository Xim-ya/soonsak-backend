import { EndingDetectionService } from './ending-detection.service';

const video = { title: '결말포함', description: '스포일러 주의', channelId: 'new',
  keywords: ['영화리뷰'], duration: 1000 };

it('uses narration to distinguish a withheld ending from a supported resolution', () => {
  const service = new EndingDetectionService();
  // Frozen embeddings of the two narration excerpts below.
  const [question, resolution] = [
    [
      0.0777, 0.0893, -0.1415, 0.0346, 0.0404, 0.0122, -0.0524, 0.0501,
      -0.0027, -0.1448, 0.0524, 0.0552, 0.0302, 0.0757, -0.0604, -0.0425,
      -0.0535, 0.1106, -0.085, -0.0049, -0.016, 0.0338, 0.0531, -0.067,
      -0.0541, -0.0807, -0.1052, -0.0548, 0.0929, -0.026, 0.0782, -0.0825,
      -0.0161, 0.0192, -0.1084, 0.1541, 0.0428, 0.0839, -0.1647, -0.1122,
      0.0895, 0.028, -0.0186, 0.0959, -0.0168, 0.1188, -0.0904, -0.0002,
      -0.1015, 0.0488, 0.0721, 0.0343, 0.0623, 0.1503, -0.0742, 0.0709,
      -0.0582, 0.1129, -0.0527, 0.0588, -0.0152, -0.0264, 0.0302, 0.1185,
      0.022, 0.0853, -0.0323, 0.1613, -0.0105, 0.0934, -0.0238, 0.0921,
      0.241, 0.0298, 0.0027, -0.0737, -0.1006, -0.0308, -0.016, 0.059,
      0.0233, -0.111, -0.0271, 0.0241, -0.053, -0.0906, -0.234, 0.1,
      -0.0098, -0.1013, -0.039, 0.1735, -0.0017, -0.0703, 0.1151, -0.1137,
      -0.0005, -0.1346, -0.1345, 0.1731, 0.1094, -0.1805, 0.1019, -0.1104,
      0.0381, 0.051, -0.1248, 0.1025, -0.2078, 0.0167, 0.0581, 0.0084,
      -0.079, 0.0518, 0.1315, -0.1392, 0.0667, -0.0133, -0.0423, -0.0344,
      -0.0152, 0.051, 0.0676, -0.1732, 0.0069, -0.0843, -0.1393, -0.0046,
    ],
    [
      0.0578, 0.1711, -0.1394, 0.0188, -0.1095, 0.0309, -0.1099, 0.0993,
      -0.0437, -0.1454, 0.1219, -0.1554, -0.0069, 0.0388, -0.0091, 0.0354,
      0.0326, 0.076, 0.0072, 0.0255, -0.0654, 0.071, 0.0453, -0.0942,
      0.0831, -0.0435, 0.0426, 0.0592, 0.1148, -0.0556, -0.0861, -0.0945,
      0.0638, -0.0676, -0.0175, 0.1089, 0.1158, -0.0564, 0.0463, 0.0152,
      0.0812, 0.0284, 0.0403, -0.0641, 0.0824, 0.0935, -0.0154, 0.1785,
      0.1743, -0.0237, -0.0296, 0.132, -0.0408, 0.1245, -0.052, 0.0032,
      0.1171, -0.0361, 0.0003, 0.1092, 0.1315, 0.067, 0.0549, -0.0233,
      0.0753, -0.0923, -0.0569, 0.0675, 0.064, -0.1218, 0.0006, -0.061,
      -0.1102, 0.1473, 0.0356, 0.1671, -0.0833, -0.1152, -0.0673, 0.0707,
      0.1108, 0.1287, -0.0337, 0.1083, 0.0599, -0.0755, -0.0796, 0.1498,
      -0.0933, 0.162, -0.01, 0.1387, -0.0841, 0.0146, 0.074, -0.0551,
      -0.0421, -0.0411, 0.0895, 0.0044, -0.0589, -0.0044, 0.0032, -0.1241,
      0.0593, -0.0131, -0.1222, 0.0235, -0.0822, 0.108, -0.0418, -0.0692,
      -0.1356, -0.0687, -0.1639, 0.0592, -0.0468, -0.05, 0.0055, 0.1075,
      0.129, 0.0078, 0.0016, -0.0821, 0.0584, 0.2422, 0.0889, 0.161,
    ]
  ];
  expect(service.decide(video, 'movie', '과연 탈출할 수 있을까요? 본편에서 직접 확인하세요.', 1, question)).toBe(false);
  expect(service.decide(video, 'movie', '몇 년 후 가족과 재회하며 영화는 끝납니다.', 99, resolution)).toBe(true);
  expect(() => service.decide(video, 'movie', '', 99, [])).toThrow('Invalid ending narration embedding');
});

it('arbitrates only an explicit disagreement with the title-extraction assessment', () => {
  const service = new EndingDetectionService();
  const weights = { intercept: 3, coefficients: {}, tailEmbedding: [0] };
  Object.assign(service, { calibration: {
    ...weights, threshold: 0, disagreement: { ...weights, intercept: -1 },
  } });
  const extraction = { confidence: 90, extractedTitle: '작품', mediaTypeHint: 'movie', reasoning: '제목 명시' };
  const decide = (direct?: boolean) => service.decide(video, 'movie', '', 90, [1], { ...extraction, direct });
  expect(decide()).toBe(true);
  expect(decide(true)).toBe(true);
  expect(decide(false)).toBe(false);
});

it('uses recap scope only when the initial disagreement is still unresolved', () => {
  const service = new EndingDetectionService();
  const base = { intercept: 3, coefficients: {}, tailEmbedding: [0] };
  Object.assign(service, { calibration: {
    ...base, threshold: 0, disagreement: base,
    scopeDisagreement: { ...base, coefficients: { tailwithheld: -4 } },
  } });
  const source = { direct: false, confidence: 90, extractedTitle: '작품', mediaTypeHint: 'movie', reasoning: '제목' };
  expect(service.decide(video, 'movie', '결말은 공개하지 않습니다.', 90, [0], source)).toBe(false);
  expect(service.decide(video, 'movie', '인물들이 다시 만났습니다.', 90, [0], source)).toBe(true);
  expect(service.decide(video, 'movie', '결말은 공개하지 않습니다.', 90, [0], { ...source, direct: true })).toBe(true);
});

it('requires stronger supporting scores when ending assessments disagree', () => {
  const service = new EndingDetectionService();
  const check = (margin: number, probability: number, direct: boolean) => {
    const weights = { intercept: margin, coefficients: {}, tailEmbedding: [0] };
    Object.assign(service, { calibration: { ...weights, threshold: 0, disagreement: weights } });
    return service.decide(video, 'movie', '', probability, [0], {
      direct, confidence: 90, extractedTitle: '작품', mediaTypeHint: 'movie', reasoning: '',
    });
  };
  expect(check(0.5, 65, true)).toBe(true);
  expect(check(-0.5, 40, true)).toBeNull();
  expect(check(-0.5, 39, true)).toBe(false);
  expect(check(0.5, 60, false)).toBeNull();
  expect(check(0.5, 61, false)).toBe(true);
  expect(check(1, 65, false)).toBe(true);
  expect(check(0, 50, true)).toBeNull();
});
