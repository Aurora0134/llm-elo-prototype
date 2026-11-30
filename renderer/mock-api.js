'use strict';

(function installMockApi() {
  if (typeof window.api !== 'undefined') {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get('mock') !== '1') {
    return;
  }

  const INIT_SCORE = 1500;
  const K = 32;
  const DIFFICULTY_OFFSETS = { 1: -240, 2: -120, 3: 0, 4: 120, 5: 240 };

  const state = {
    models: [
      { id: 'm-1', name: 'DeepSeek-V3.2', createdAt: '2026-11-20T09:00:00.000Z' },
      { id: 'm-2', name: 'Claude-Sonnet-4.5', createdAt: '2026-11-20T09:05:00.000Z' },
      { id: 'm-3', name: 'Qwen-3-Coder', createdAt: '2026-11-21T10:15:00.000Z' },
      { id: 'm-4', name: 'Gemini-2.5-Pro', createdAt: '2026-11-22T14:20:00.000Z' },
      { id: 'm-5', name: 'GPT-4.1', createdAt: '2026-11-23T11:30:00.000Z' },
      { id: 'm-6', name: 'Llama-4-Scout', createdAt: '2026-11-25T16:00:00.000Z' },
    ],
    harnesses: [
      { id: 'h-1', name: 'Deepseek Harness', createdAt: '2026-11-20T08:50:00.000Z' },
      { id: 'h-2', name: 'Claude Code', createdAt: '2026-11-22T09:40:00.000Z' },
      { id: 'h-3', name: 'Codex CLI', createdAt: '2026-11-25T15:20:00.000Z' },
    ],
    records: [
      {
        id: 'r-1',
        modelId: 'm-1',
        harnessId: 'h-1',
        difficulty: 4,
        completion: 3,
        note: '跨模块重构并补齐边界处理',
        createdAt: '2026-11-21T10:20:00.000Z',
      },
      {
        id: 'r-2',
        modelId: 'm-2',
        harnessId: 'h-1',
        difficulty: 5,
        completion: 3,
        note: '复杂并发竞态问题一次性定位并修复',
        createdAt: '2026-11-21T15:40:00.000Z',
      },
      {
        id: 'r-3',
        modelId: 'm-3',
        harnessId: 'h-1',
        difficulty: 3,
        completion: 3,
        createdAt: '2026-11-22T09:12:00.000Z',
      },
      {
        id: 'r-4',
        modelId: 'm-4',
        harnessId: 'h-1',
        difficulty: 4,
        completion: 2,
        note: '主逻辑正确，遗漏一处异常分支',
        createdAt: '2026-11-23T13:05:00.000Z',
      },
      {
        id: 'r-5',
        modelId: 'm-5',
        harnessId: 'h-1',
        difficulty: 2,
        completion: 3,
        createdAt: '2026-11-24T08:45:00.000Z',
      },
      {
        id: 'r-6',
        modelId: 'm-1',
        harnessId: 'h-2',
        difficulty: 5,
        completion: 3,
        note: '长上下文规范梳理与脚本生成',
        createdAt: '2026-11-25T11:10:00.000Z',
      },
      {
        id: 'r-7',
        modelId: 'm-3',
        harnessId: 'h-1',
        difficulty: 4,
        completion: 2,
        note: '单元测试部分用例需人工修正',
        createdAt: '2026-11-26T16:30:00.000Z',
      },
      {
        id: 'r-8',
        modelId: 'm-2',
        harnessId: 'h-1',
        difficulty: 3,
        completion: 2,
        createdAt: '2026-11-27T10:15:00.000Z',
      },
      {
        id: 'r-9',
        modelId: 'm-4',
        harnessId: 'h-1',
        difficulty: 5,
        completion: 1,
        note: '大型迁移脚本引入回归问题',
        createdAt: '2026-11-28T14:50:00.000Z',
      },
      {
        id: 'r-10',
        modelId: 'm-5',
        harnessId: 'h-1',
        difficulty: 3,
        completion: 1,
        note: '理解上下文偏差，输出未达要求',
        createdAt: '2026-11-28T18:20:00.000Z',
      },
      {
        id: 'r-11',
        modelId: 'm-1',
        harnessId: 'h-1',
        difficulty: 1,
        completion: 3,
        createdAt: '2026-11-29T09:30:00.000Z',
      },
      {
        id: 'r-12',
        modelId: 'm-2',
        harnessId: 'h-2',
        difficulty: 4,
        completion: 3,
        note: '代码审阅覆盖全面，表达清晰',
        createdAt: '2026-11-29T17:10:00.000Z',
      },
    ],
  };

  let nextModelSeq = 7;
  let nextHarnessSeq = 4;
  let nextRecordSeq = 13;

  // 与真实实现（engine/elo.js）对齐：排位节点为 (模型, Harness) 组合，
  // 只结算被记录的节点，对手强度为其余全部节点均值加难度偏移。
  function computeStandings() {
    const modelIds = new Set(state.models.map((m) => m.id));
    const harnessIds = new Set(state.harnesses.map((h) => h.id));

    const keys = [];
    const nodeOf = new Map();
    for (const record of state.records) {
      if (!modelIds.has(record.modelId) || !harnessIds.has(record.harnessId)) continue;
      const key = record.modelId + '::' + record.harnessId;
      if (!nodeOf.has(key)) {
        nodeOf.set(key, { modelId: record.modelId, harnessId: record.harnessId });
        keys.push(key);
      }
    }

    const score = new Map();
    const played = new Map();
    const lastDelta = new Map();
    for (const key of keys) {
      score.set(key, INIT_SCORE);
      played.set(key, 0);
      lastDelta.set(key, 0);
    }

    for (const record of state.records) {
      const key = record.modelId + '::' + record.harnessId;
      const current = score.get(key);
      if (current === undefined) continue;
      let sum = 0;
      let count = 0;
      for (const other of keys) {
        if (other === key) continue;
        sum += score.get(other);
        count += 1;
      }
      const opponent = (count === 0 ? INIT_SCORE : sum / count) + (DIFFICULTY_OFFSETS[record.difficulty] || 0);
      const expected = 1 / (1 + Math.pow(10, (opponent - current) / 400));
      const actual = (record.completion - 1) / 2;
      const delta = K * (actual - expected);

      score.set(key, current + delta);
      played.set(key, played.get(key) + 1);
      lastDelta.set(key, delta);
    }

    const modelNameMap = new Map(state.models.map((m) => [m.id, m.name]));
    const harnessNameMap = new Map(state.harnesses.map((h) => [h.id, h.name]));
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
      const leftModel = modelNameMap.get(a.modelId);
      const rightModel = modelNameMap.get(b.modelId);
      if (leftModel !== rightModel) {
        return leftModel < rightModel ? -1 : 1;
      }
      const leftHarness = harnessNameMap.get(a.harnessId);
      const rightHarness = harnessNameMap.get(b.harnessId);
      if (leftHarness === rightHarness) return 0;
      return leftHarness < rightHarness ? -1 : 1;
    });

    return standings;
  }

  function snapshot() {
    return {
      models: state.models.map((m) => ({ ...m })),
      harnesses: state.harnesses.map((h) => ({ ...h })),
      records: state.records.map((r) => ({ ...r })),
      standings: computeStandings(),
    };
  }

  // 与真实实现（store.js）对齐：录入/编辑共用同一套校验与「选已有/新建」
  // 解析；先完成全部校验，再由调用方落定，任何一步失败都不改动模拟状态。
  function normalizeInput(input) {
    if (!input || typeof input !== 'object') {
      throw new Error('提交内容格式不正确');
    }
    const hasModelId = typeof input.modelId === 'string' && input.modelId.trim() !== '';
    const hasNewModelName = typeof input.newModelName === 'string' && input.newModelName.trim() !== '';
    if (hasModelId === hasNewModelName) {
      throw new Error('请选择已有模型或输入新模型名称');
    }

    // 与真实实现（store.js）对齐：模型与 Harness 均为「选已有/新建」二选一。
    const hasHarnessId = typeof input.harnessId === 'string' && input.harnessId.trim() !== '';
    const hasNewHarnessName = typeof input.newHarnessName === 'string' && input.newHarnessName.trim() !== '';
    if (hasHarnessId === hasNewHarnessName) {
      throw new Error('请选择已有 Harness 或输入新 Harness 名称');
    }

    // 与真实实现（store.js）对齐：难度/完成度必须为严格整数，不做字符串等隐式转换。
    const difficulty = input.difficulty;
    if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
      throw new Error('任务难度必须在 1 到 5 之间');
    }

    const completion = input.completion;
    if (!Number.isInteger(completion) || completion < 1 || completion > 3) {
      throw new Error('完成水平选择无效');
    }

    let model = null;
    let modelId = '';
    if (hasNewModelName) {
      const cleanName = input.newModelName.trim();
      const duplicate = state.models.some(
        (m) => m.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (duplicate) {
        throw new Error('该模型名称已存在，请直接选择或更换名称');
      }
      model = {
        id: 'm-' + nextModelSeq++,
        name: cleanName,
        createdAt: new Date().toISOString(),
      };
      modelId = model.id;
    } else {
      const existing = state.models.find((m) => m.id === input.modelId);
      if (!existing) {
        throw new Error('所选模型不存在');
      }
      modelId = existing.id;
    }

    let harness = null;
    let harnessId = '';
    if (hasNewHarnessName) {
      const cleanHarnessName = input.newHarnessName.trim();
      const harnessDuplicate = state.harnesses.some(
        (h) => h.name.toLowerCase() === cleanHarnessName.toLowerCase()
      );
      if (harnessDuplicate) {
        throw new Error('该 Harness 名称已存在，请直接选择或更换名称');
      }
      harness = {
        id: 'h-' + nextHarnessSeq++,
        name: cleanHarnessName,
        createdAt: new Date().toISOString(),
      };
      harnessId = harness.id;
    } else {
      const existingHarness = state.harnesses.find((h) => h.id === input.harnessId);
      if (!existingHarness) {
        throw new Error('所选 Harness 不存在');
      }
      harnessId = existingHarness.id;
    }

    const noteText = typeof input.note === 'string' ? input.note.trim() : '';
    return { model, modelId, harness, harnessId, difficulty, completion, noteText };
  }

  window.api = {
    async getState() {
      return snapshot();
    },

    async addRecord(input) {
      const normalized = normalizeInput(input);
      if (normalized.model) state.models.push(normalized.model);
      if (normalized.harness) state.harnesses.push(normalized.harness);
      const record = {
        id: 'r-' + nextRecordSeq++,
        modelId: normalized.modelId,
        harnessId: normalized.harnessId,
        difficulty: normalized.difficulty,
        completion: normalized.completion,
        createdAt: new Date().toISOString(),
      };
      if (normalized.noteText) {
        record.note = normalized.noteText;
      }
      state.records.push(record);
      return snapshot();
    },

    async updateRecord(recordId, input) {
      // 与真实实现（store.js）对齐：仅原位改写既有记录，id 与 createdAt 不变。
      const target = typeof recordId === 'string'
        ? state.records.find((r) => r.id === recordId)
        : null;
      if (!target) {
        throw new Error('记录不存在或已被删除，请刷新后重试');
      }
      const normalized = normalizeInput(input);
      if (normalized.model) state.models.push(normalized.model);
      if (normalized.harness) state.harnesses.push(normalized.harness);
      target.modelId = normalized.modelId;
      target.harnessId = normalized.harnessId;
      target.difficulty = normalized.difficulty;
      target.completion = normalized.completion;
      if (normalized.noteText) {
        target.note = normalized.noteText;
      } else {
        delete target.note;
      }
      return snapshot();
    },

    async deleteRecord(recordId) {
      // 与真实实现（store.js）对齐：删除不存在的记录幂等返回当前状态，不报错。
      if (typeof recordId === 'string') {
        const idx = state.records.findIndex((r) => r.id === recordId);
        if (idx !== -1) {
          state.records.splice(idx, 1);
        }
      }
      return snapshot();
    },
  };
})();
