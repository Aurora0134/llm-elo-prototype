'use strict';

// 类 Elo 排位引擎，纯函数：不读写外部状态、不改输入、同输入必得同输出。
//
// 结算语义：
// - 排位节点为「模型 + Harness」组合：同一模型在不同 Harness 下分别计分。
// - 一条记录只结算被记录的节点，其余节点不动分。
// - 对手强度 = 其他所有节点当前分的均值（无其他节点时取 INIT）+ 难度偏移。
// - 期望分 E = 1 / (1 + 10^((opp - R) / 400))，实际分 S = (completion - 1) / 2。
// - 结算后 R += K * (S - E)，排位由记录按数组顺序全量重放得出。
//
// 输入契约：
// - models / harnesses: [{id, name, createdAt}]，id 各自唯一。
// - records: [{id, modelId, harnessId, difficulty(1-5), completion(1-3), note?, createdAt}]，
//   重放顺序为数组顺序。
// - 节点集合只含记录中实际出现、且 modelId 与 harnessId 均能解析的组合：无记录的
//   组合不出榜，模型与 Harness 不做笛卡尔积展开。
//
// 防御行为（数据层应保证不触发）：
// - modelId 或 harnessId 无法解析的记录被忽略：不结算、不计数，也不计入对手均值。
// - difficulty 不在 1-5 时按偏移 0 处理；completion 按公式原样计算。
//
// 输出：standings 数组，元素 {modelId, harnessId, score, played, lastDelta}；
// lastDelta 为该节点最近一条记录引起的分差。
// 排序：分降序，并列按 played 降序、模型名升序、Harness 名升序（名称按码元序，
// 保证跨环境一致）。

const INIT = 1500;
const K = 32;
// 难度偏移：难度越高，对手强度越大。
const DIFFICULTY_OFFSETS = { 1: -240, 2: -120, 3: 0, 4: 120, 5: 240 };

// 节点内部键：以 id 中不会出现的码元做分隔，避免拼接歧义；仅在本文件内使用。
function nodeKey(modelId, harnessId) {
  return `${modelId}\u0000${harnessId}`;
}

function averageScoreOfOthers(keys, key, score) {
  let sum = 0;
  let count = 0;
  for (const other of keys) {
    if (other === key) continue;
    sum += score.get(other);
    count += 1;
  }
  // 无其他节点时取初始分。
  return count === 0 ? INIT : sum / count;
}

function computeStandings(models, harnesses, records) {
  if (!Array.isArray(models) || !Array.isArray(harnesses) || !Array.isArray(records)) {
    throw new TypeError('模型列表、Harness 列表与记录列表必须为数组');
  }

  const modelIds = new Set(models.map((m) => m.id));
  const harnessIds = new Set(harnesses.map((h) => h.id));

  // 先按记录首次出现顺序登记节点集合，使重放与对手遍历顺序确定。
  const keys = [];
  const nodeOf = new Map(); // key -> {modelId, harnessId}
  for (const record of records) {
    if (!modelIds.has(record.modelId) || !harnessIds.has(record.harnessId)) continue;
    const key = nodeKey(record.modelId, record.harnessId);
    if (!nodeOf.has(key)) {
      nodeOf.set(key, { modelId: record.modelId, harnessId: record.harnessId });
      keys.push(key);
    }
  }

  const score = new Map();
  const played = new Map();
  const lastDelta = new Map();
  for (const key of keys) {
    score.set(key, INIT);
    played.set(key, 0);
    lastDelta.set(key, 0);
  }

  for (const record of records) {
    const key = nodeKey(record.modelId, record.harnessId);
    const current = score.get(key);
    if (current === undefined) continue;
    const offset = DIFFICULTY_OFFSETS[record.difficulty] ?? 0;
    const opponent = averageScoreOfOthers(keys, key, score) + offset;
    const expected = 1 / (1 + 10 ** ((opponent - current) / 400));
    const actual = (record.completion - 1) / 2;
    const delta = K * (actual - expected);
    score.set(key, current + delta);
    played.set(key, played.get(key) + 1);
    lastDelta.set(key, delta);
  }

  const modelName = new Map(models.map((m) => [m.id, m.name]));
  const harnessName = new Map(harnesses.map((h) => [h.id, h.name]));
  const standings = keys.map((key) => {
    const node = nodeOf.get(key);
    return {
      modelId: node.modelId,
      harnessId: node.harnessId,
      score: score.get(key),
      played: played.get(key),
      lastDelta: lastDelta.get(key),
    };
  });
  standings.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    if (a.played !== b.played) return b.played - a.played;
    const leftModel = modelName.get(a.modelId);
    const rightModel = modelName.get(b.modelId);
    if (leftModel !== rightModel) {
      return leftModel < rightModel ? -1 : 1;
    }
    const leftHarness = harnessName.get(a.harnessId);
    const rightHarness = harnessName.get(b.harnessId);
    if (leftHarness === rightHarness) return 0;
    return leftHarness < rightHarness ? -1 : 1;
  });
  return standings;
}

module.exports = { computeStandings, INIT, K, DIFFICULTY_OFFSETS };
