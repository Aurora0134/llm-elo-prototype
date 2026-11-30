'use strict';

// 类 Elo 排位引擎，纯函数：不读写外部状态、不改输入、同输入必得同输出。
//
// 结算语义：
// - 一条记录只结算被记录的模型，其余模型不动分。
// - 对手强度 = 其他所有模型当前分的均值（无其他模型时取 INIT）+ 难度偏移。
// - 期望分 E = 1 / (1 + 10^((opp - R) / 400))，实际分 S = (completion - 1) / 2。
// - 结算后 R += K * (S - E)，排位由记录按数组顺序全量重放得出。
//
// 输入契约：
// - models: [{id, name, createdAt}]，id 唯一。
// - records: [{id, modelId, difficulty(1-5), completion(1-3), note?, createdAt}]，
//   重放顺序为数组顺序。
//
// 防御行为（数据层应保证不触发）：
// - modelId 不在 models 中的记录被忽略：不结算、不计数，也不计入对手均值。
// - difficulty 不在 1-5 时按偏移 0 处理；completion 按公式原样计算。
//
// 输出：standings 数组，元素 {modelId, score, played, lastDelta}；
// lastDelta 为该模型最近一条记录引起的分差，无记录为 0。
// 排序：分降序，并列按 played 降序、名称升序（名称按码元序，保证跨环境一致）。

const INIT = 1500;
const K = 32;
// 难度偏移：难度越高，对手强度越大。
const DIFFICULTY_OFFSETS = { 1: -240, 2: -120, 3: 0, 4: 120, 5: 240 };

function averageScoreOfOthers(models, modelId, score) {
  let sum = 0;
  let count = 0;
  for (const model of models) {
    if (model.id === modelId) continue;
    sum += score.get(model.id);
    count += 1;
  }
  // 无其他模型时取初始分。
  return count === 0 ? INIT : sum / count;
}

function computeStandings(models, records) {
  if (!Array.isArray(models) || !Array.isArray(records)) {
    throw new TypeError('models 与 records 必须为数组');
  }

  const score = new Map();
  const played = new Map();
  const lastDelta = new Map();
  for (const model of models) {
    score.set(model.id, INIT);
    played.set(model.id, 0);
    lastDelta.set(model.id, 0);
  }

  for (const record of records) {
    const current = score.get(record.modelId);
    if (current === undefined) continue;
    const offset = DIFFICULTY_OFFSETS[record.difficulty] ?? 0;
    const opponent = averageScoreOfOthers(models, record.modelId, score) + offset;
    const expected = 1 / (1 + 10 ** ((opponent - current) / 400));
    const actual = (record.completion - 1) / 2;
    const delta = K * (actual - expected);
    score.set(record.modelId, current + delta);
    played.set(record.modelId, played.get(record.modelId) + 1);
    lastDelta.set(record.modelId, delta);
  }

  const name = new Map(models.map((model) => [model.id, model.name]));
  const standings = models.map((model) => ({
    modelId: model.id,
    score: score.get(model.id),
    played: played.get(model.id),
    lastDelta: lastDelta.get(model.id),
  }));
  standings.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    if (a.played !== b.played) return b.played - a.played;
    const left = name.get(a.modelId);
    const right = name.get(b.modelId);
    if (left === right) return 0;
    return left < right ? -1 : 1;
  });
  return standings;
}

module.exports = { computeStandings, INIT, K, DIFFICULTY_OFFSETS };
