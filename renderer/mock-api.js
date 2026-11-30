'use strict';

(function installMockApi() {
  if (typeof window.api !== 'undefined') {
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
    records: [
      {
        id: 'r-1',
        modelId: 'm-1',
        difficulty: 4,
        completion: 3,
        note: '跨模块重构并补齐边界处理',
        createdAt: '2026-11-21T10:20:00.000Z',
      },
      {
        id: 'r-2',
        modelId: 'm-2',
        difficulty: 5,
        completion: 3,
        note: '复杂并发竞态问题一次性定位并修复',
        createdAt: '2026-11-21T15:40:00.000Z',
      },
      {
        id: 'r-3',
        modelId: 'm-3',
        difficulty: 3,
        completion: 3,
        createdAt: '2026-11-22T09:12:00.000Z',
      },
      {
        id: 'r-4',
        modelId: 'm-4',
        difficulty: 4,
        completion: 2,
        note: '主逻辑正确，遗漏一处异常分支',
        createdAt: '2026-11-23T13:05:00.000Z',
      },
      {
        id: 'r-5',
        modelId: 'm-5',
        difficulty: 2,
        completion: 3,
        createdAt: '2026-11-24T08:45:00.000Z',
      },
      {
        id: 'r-6',
        modelId: 'm-1',
        difficulty: 5,
        completion: 3,
        note: '长上下文规范梳理与脚本生成',
        createdAt: '2026-11-25T11:10:00.000Z',
      },
      {
        id: 'r-7',
        modelId: 'm-3',
        difficulty: 4,
        completion: 2,
        note: '单元测试部分用例需人工修正',
        createdAt: '2026-11-26T16:30:00.000Z',
      },
      {
        id: 'r-8',
        modelId: 'm-2',
        difficulty: 3,
        completion: 2,
        createdAt: '2026-11-27T10:15:00.000Z',
      },
      {
        id: 'r-9',
        modelId: 'm-4',
        difficulty: 5,
        completion: 1,
        note: '大型迁移脚本引入回归问题',
        createdAt: '2026-11-28T14:50:00.000Z',
      },
      {
        id: 'r-10',
        modelId: 'm-5',
        difficulty: 3,
        completion: 1,
        note: '理解上下文偏差，输出未达要求',
        createdAt: '2026-11-28T18:20:00.000Z',
      },
      {
        id: 'r-11',
        modelId: 'm-1',
        difficulty: 1,
        completion: 3,
        createdAt: '2026-11-29T09:30:00.000Z',
      },
      {
        id: 'r-12',
        modelId: 'm-2',
        difficulty: 4,
        completion: 3,
        note: '代码审阅覆盖全面，表达清晰',
        createdAt: '2026-11-29T17:10:00.000Z',
      },
    ],
  };

  let nextModelSeq = 7;
  let nextRecordSeq = 13;

  function computeStandings() {
    const score = new Map();
    const played = new Map();
    const lastDelta = new Map();

    for (const model of state.models) {
      score.set(model.id, INIT_SCORE);
      played.set(model.id, 0);
      lastDelta.set(model.id, 0);
    }

    for (const record of state.records) {
      const current = score.get(record.modelId);
      if (current === undefined) continue;
      let sum = 0;
      let count = 0;
      for (const other of state.models) {
        if (other.id === record.modelId) continue;
        sum += score.get(other.id);
        count += 1;
      }
      const opponent = (count === 0 ? INIT_SCORE : sum / count) + (DIFFICULTY_OFFSETS[record.difficulty] || 0);
      const expected = 1 / (1 + Math.pow(10, (opponent - current) / 400));
      const actual = (record.completion - 1) / 2;
      const delta = K * (actual - expected);

      score.set(record.modelId, current + delta);
      played.set(record.modelId, played.get(record.modelId) + 1);
      lastDelta.set(record.modelId, delta);
    }

    const nameMap = new Map(state.models.map((m) => [m.id, m.name]));
    const standings = state.models.map((model) => ({
      modelId: model.id,
      score: score.get(model.id),
      played: played.get(model.id),
      lastDelta: lastDelta.get(model.id),
    }));

    standings.sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      if (a.played !== b.played) return b.played - a.played;
      const left = nameMap.get(a.modelId);
      const right = nameMap.get(b.modelId);
      if (left === right) return 0;
      return left < right ? -1 : 1;
    });

    return standings;
  }

  function snapshot() {
    return {
      models: state.models.map((m) => ({ ...m })),
      records: state.records.map((r) => ({ ...r })),
      standings: computeStandings(),
    };
  }

  window.api = {
    async getState() {
      return snapshot();
    },

    async addRecord(input) {
      if (!input || typeof input !== 'object') {
        throw new Error('提交内容格式不正确');
      }
      const hasModelId = typeof input.modelId === 'string' && input.modelId.trim() !== '';
      const hasNewName = typeof input.newModelName === 'string' && input.newModelName.trim() !== '';
      if (hasModelId === hasNewName) {
        throw new Error('请选择已有模型或输入新模型名称');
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

      let targetModelId = '';
      if (hasNewName) {
        const cleanName = input.newModelName.trim();
        const duplicate = state.models.some(
          (m) => m.name.toLowerCase() === cleanName.toLowerCase()
        );
        if (duplicate) {
          throw new Error('该模型名称已存在，请直接选择或更换名称');
        }
        const created = {
          id: 'm-' + nextModelSeq++,
          name: cleanName,
          createdAt: new Date().toISOString(),
        };
        state.models.push(created);
        targetModelId = created.id;
      } else {
        const existing = state.models.find((m) => m.id === input.modelId);
        if (!existing) {
          throw new Error('所选模型不存在');
        }
        targetModelId = existing.id;
      }

      const noteText = typeof input.note === 'string' ? input.note.trim() : '';
      const record = {
        id: 'r-' + nextRecordSeq++,
        modelId: targetModelId,
        difficulty,
        completion,
        createdAt: new Date().toISOString(),
      };
      if (noteText) {
        record.note = noteText;
      }
      state.records.push(record);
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
