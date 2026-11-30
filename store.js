'use strict';

// 本地状态存取：数据目录下的 state.json，内容 { models, records }。
//
// 设计约定：
// - 不依赖 electron：数据目录由创建方注入（主进程传 app.getPath('userData')，
//   单测传临时目录），因此可在纯 Node 环境下测试。
// - 排位分不落盘：standings 由主进程每次用 engine/elo.js 从 { models, records } 重算。
// - 录入校验在本层完成，失败抛 Error（中文、面向用户），由 IPC 层转为 reject。
// - 原子写：先写同目录临时文件，再 rename 覆盖 state.json，避免半截文件。
// - 所有操作经内部队列串行执行，避免并发读写交错。

const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const STATE_FILENAME = 'state.json';

// 备注按字符（Unicode 码点）计数，上限 200。
const NOTE_MAX_CHARS = 200;

const MSG_STATE_UNREADABLE = '本地数据无法读取，文件可能已损坏';
const MSG_STATE_UNWRITABLE = '本地数据无法保存，请检查磁盘后重试';
const MSG_INPUT_INVALID = '录入信息格式不正确，请检查后重试';
const MSG_BOTH_PROVIDED = '不能同时选择已有模型和新建模型，请只提供其中一项';
const MSG_NEITHER_PROVIDED = '请选择已有模型，或填写新模型名称';
const MSG_MODEL_NOT_FOUND = '所选模型不存在，请刷新后重试';
const MSG_MODEL_NAME_INVALID = '模型名称格式不正确';
const MSG_MODEL_NAME_EMPTY = '模型名称不能为空';
const MSG_MODEL_NAME_DUPLICATE = '已存在同名模型，请换一个名称';
const MSG_DIFFICULTY_INVALID = '难度取值须为 1 到 5 的整数';
const MSG_COMPLETION_INVALID = '完成度取值须为 1 到 3 的整数';
const MSG_NOTE_INVALID = '备注格式不正确';
const MSG_NOTE_TOO_LONG = `备注不能超过 ${NOTE_MAX_CHARS} 字`;

function isProvided(value) {
  // null 与 undefined 均视为未提供。
  return value !== undefined && value !== null;
}

function countChars(text) {
  // 按码点计数：一个 emoji 等组合字符序列中的码点算一个“字”。
  return Array.from(text).length;
}

function isNoteAbsent(value) {
  // 无 note 字段的记录在落盘与返回时都不携带该键。
  return value === undefined || value === null;
}

// 录入输入的归一化：校验并整理出 { model, modelId, difficulty, completion, note }。
// model 为 null 表示选择已有模型；否则为待创建的新模型（不含记录信息）。
// 抛出的 Error 均为面向用户的中文文案。
function normalizeAddRecordInput(state, input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error(MSG_INPUT_INVALID);
  }

  const hasModelId = isProvided(input.modelId);
  const hasNewModelName = isProvided(input.newModelName);
  if (hasModelId && hasNewModelName) {
    throw new Error(MSG_BOTH_PROVIDED);
  }
  if (!hasModelId && !hasNewModelName) {
    throw new Error(MSG_NEITHER_PROVIDED);
  }

  let model = null;
  let modelId;
  if (hasModelId) {
    if (typeof input.modelId !== 'string') {
      throw new Error(MSG_MODEL_NOT_FOUND);
    }
    const existing = state.models.find((m) => m.id === input.modelId);
    if (!existing) {
      throw new Error(MSG_MODEL_NOT_FOUND);
    }
    modelId = existing.id;
  } else {
    if (typeof input.newModelName !== 'string') {
      throw new Error(MSG_MODEL_NAME_INVALID);
    }
    const name = input.newModelName.trim();
    if (name === '') {
      throw new Error(MSG_MODEL_NAME_EMPTY);
    }
    const lower = name.toLowerCase();
    const clash = state.models.some((m) => m.name.toLowerCase() === lower);
    if (clash) {
      throw new Error(MSG_MODEL_NAME_DUPLICATE);
    }
    model = { id: crypto.randomUUID(), name, createdAt: new Date().toISOString() };
    modelId = model.id;
  }

  const { difficulty, completion } = input;
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
    throw new Error(MSG_DIFFICULTY_INVALID);
  }
  if (!Number.isInteger(completion) || completion < 1 || completion > 3) {
    throw new Error(MSG_COMPLETION_INVALID);
  }

  let note;
  if (!isNoteAbsent(input.note)) {
    if (typeof input.note !== 'string') {
      throw new Error(MSG_NOTE_INVALID);
    }
    note = input.note.trim();
    if (countChars(note) > NOTE_MAX_CHARS) {
      throw new Error(MSG_NOTE_TOO_LONG);
    }
    if (note === '') {
      note = undefined;
    }
  }

  return { model, modelId, difficulty, completion, note };
}

function createStore(dataDir) {
  const statePath = path.join(dataDir, STATE_FILENAME);

  // 读盘：无文件视为首次运行，返回空状态；文件损坏时报可读错误。
  // 底层读写错误统一包装为中文文案，原始错误挂在 cause 上仅供排查，
  // 不随 IPC 传给界面。
  async function readStateFile() {
    let text;
    try {
      text = await fsp.readFile(statePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') {
        return { models: [], records: [] };
      }
      throw new Error(MSG_STATE_UNREADABLE, { cause: err });
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw new Error(MSG_STATE_UNREADABLE, { cause: err });
    }
    const shaped = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      && Array.isArray(parsed.models) && Array.isArray(parsed.records);
    if (!shaped) {
      throw new Error(MSG_STATE_UNREADABLE);
    }
    return { models: parsed.models, records: parsed.records };
  }

  // 原子写：临时文件 + rename 覆盖。
  async function writeStateFile(state) {
    const tmpPath = path.join(dataDir, `${STATE_FILENAME}.${crypto.randomUUID()}.tmp`);
    try {
      await fsp.mkdir(dataDir, { recursive: true });
      await fsp.writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
      await fsp.rename(tmpPath, statePath);
    } catch (err) {
      await fsp.rm(tmpPath, { force: true }).catch(() => {});
      throw new Error(MSG_STATE_UNWRITABLE, { cause: err });
    }
  }

  async function mutateAddRecord(input) {
    const state = await readStateFile();
    const normalized = normalizeAddRecordInput(state, input);
    const { model, modelId, difficulty, completion, note } = normalized;
    const record = {
      id: crypto.randomUUID(),
      modelId,
      difficulty,
      completion,
      createdAt: new Date().toISOString(),
    };
    if (note !== undefined) {
      record.note = note;
    }
    const models = model === null ? state.models : state.models.concat([model]);
    const next = { models, records: state.records.concat([record]) };
    await writeStateFile(next);
    return next;
  }

  async function mutateDeleteRecord(recordId) {
    const state = await readStateFile();
    // 幂等：删除不存在的记录不报错，返回当前状态。
    if (typeof recordId !== 'string') {
      return state;
    }
    const records = state.records.filter((r) => r.id !== recordId);
    if (records.length === state.records.length) {
      return state;
    }
    const next = { models: state.models, records };
    await writeStateFile(next);
    return next;
  }

  // 操作串行化：后到的操作等前一个落定（含失败）后再执行，读写不交错。
  let queue = Promise.resolve();
  function serialized(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  return {
    // 返回 { models, records }（不含 standings，排位分不落盘）。
    load: () => serialized(readStateFile),
    addRecord: (input) => serialized(() => mutateAddRecord(input)),
    deleteRecord: (recordId) => serialized(() => mutateDeleteRecord(recordId)),
  };
}

module.exports = { createStore };
