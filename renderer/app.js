'use strict';

(function initApp() {
  const DIFFICULTY_LABELS = {
    1: '简单',
    2: '较易',
    3: '适中',
    4: '较难',
    5: '困难',
  };

  const COMPLETION_LABELS = {
    1: '失败',
    2: '部分完成',
    3: '完成',
  };

  const COMPLETION_CLASSES = {
    1: 'is-fail',
    2: 'is-partial',
    3: 'is-done',
  };

  const appState = {
    data: { models: [], harnesses: [], records: [], standings: [] },
    currentView: 'leaderboard',
    modalOpen: false,
    modelMode: 'select', // 'select' | 'new'
    harnessMode: 'select', // 'select' | 'new'
    selectedModelId: '',
    selectedHarnessId: '',
    difficulty: 3,
    hoverDifficulty: 0,
    completion: 0,
    submitting: false,
    highlightedNodeId: '',
    editingRecordId: '',
  };

  const els = {
    viewTitle: document.getElementById('view-title'),
    headerMeta: document.getElementById('header-meta'),
    btnToggleView: document.getElementById('btn-toggle-view'),
    btnOpenEntry: document.getElementById('btn-open-entry'),
    pageError: document.getElementById('page-error'),

    viewLeaderboard: document.getElementById('view-leaderboard'),
    boardHead: document.getElementById('board-head'),
    boardBody: document.getElementById('board-body'),
    boardEmpty: document.getElementById('board-empty'),

    viewHistory: document.getElementById('view-history'),
    historyHead: document.getElementById('history-head'),
    historyBody: document.getElementById('history-body'),
    historyEmpty: document.getElementById('history-empty'),

    modalBackdrop: document.getElementById('entry-modal-backdrop'),
    modalDialog: document.getElementById('entry-modal'),
    modalTitle: document.getElementById('modal-title'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    btnCancelModal: document.getElementById('btn-cancel-modal'),
    btnSubmitModal: document.getElementById('btn-submit-modal'),
    entryForm: document.getElementById('entry-form'),

    tabSelectModel: document.getElementById('tab-select-model'),
    tabNewModel: document.getElementById('tab-new-model'),
    panelSelectModel: document.getElementById('panel-select-model'),
    panelNewModel: document.getElementById('panel-new-model'),
    newModelInput: document.getElementById('new-model-input'),

    tabSelectHarness: document.getElementById('tab-select-harness'),
    tabNewHarness: document.getElementById('tab-new-harness'),
    panelSelectHarness: document.getElementById('panel-select-harness'),
    panelNewHarness: document.getElementById('panel-new-harness'),
    newHarnessInput: document.getElementById('new-harness-input'),

    starGroup: document.getElementById('star-group'),
    difficultyCaption: document.getElementById('difficulty-caption'),
    completionGroup: document.getElementById('completion-group'),
    noteInput: document.getElementById('note-input'),
    modalError: document.getElementById('modal-error'),
  };

  let highlightTimer = null;
  let lastFocusedBeforeModal = null;

  // 排行榜节点键：排位单位是 (模型, Harness) 组合，行的复用、位移动画与
  // 提交后的高亮都以该组合为键，而非单一模型。
  function nodeKey(modelId, harnessId) {
    return `${modelId}::${harnessId}`;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function extractErrorMessage(err) {
    if (!err) return '操作失败，请重试';
    const raw = typeof err === 'string' ? err : err.message || String(err);
    return raw.replace(/^Error invoking remote method '[^']+':\s*/i, '').replace(/^Error:\s*/i, '').trim() || '操作失败，请重试';
  }

  function showPageError(msg) {
    if (!msg) {
      els.pageError.hidden = true;
      els.pageError.textContent = '';
      return;
    }
    els.pageError.textContent = msg;
    els.pageError.hidden = false;
  }

  function showModalError(msg) {
    if (!msg) {
      els.modalError.hidden = true;
      els.modalError.textContent = '';
      return;
    }
    els.modalError.textContent = msg;
    els.modalError.hidden = false;
  }

  function formatTimestamp(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    return `${month}-${day} ${hour}:${minute}`;
  }

  function buildStarSvg(filled) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (!filled) {
      svg.classList.add('h-star-empty');
    }
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute(
      'd',
      'M12 2.8L14.78 8.43L21 9.33L16.5 13.71L17.56 19.9L12 16.98L6.44 19.9L7.5 13.71L3 9.33L9.22 8.43L12 2.8Z'
    );
    path.setAttribute('fill', 'currentColor');
    svg.appendChild(path);
    return svg;
  }

  function updateHeaderMeta() {
    const modelCount = appState.data.models.length;
    const recordCount = appState.data.records.length;
    if (appState.currentView === 'leaderboard') {
      els.viewTitle.textContent = '排行榜';
      els.headerMeta.textContent = modelCount > 0 ? `${modelCount} 个模型 · ${recordCount} 条记录` : '';
      els.btnToggleView.textContent = '历史记录';
      els.btnToggleView.classList.remove('is-active');
    } else {
      els.viewTitle.textContent = '历史记录';
      els.headerMeta.textContent = recordCount > 0 ? `共 ${recordCount} 条记录` : '';
      els.btnToggleView.textContent = '排行榜';
      els.btnToggleView.classList.add('is-active');
    }
  }

  function renderLeaderboard() {
    const { models, harnesses, standings } = appState.data;
    const modelMap = new Map(models.map((m) => [m.id, m]));
    const harnessMap = new Map(harnesses.map((h) => [h.id, h]));
    const hasRows = standings.length > 0;

    els.boardHead.hidden = !hasRows;
    els.boardEmpty.hidden = hasRows;

    if (!hasRows) {
      els.boardBody.innerHTML = '';
      return;
    }

    // 记录旧行坐标用于 FLIP 位移动画
    const prevTopMap = new Map();
    const existingRows = els.boardBody.querySelectorAll('.board-row[data-node-id]');
    existingRows.forEach((row) => {
      prevTopMap.set(row.dataset.nodeId, row.getBoundingClientRect().top);
    });

    const rowMap = new Map();
    existingRows.forEach((row) => {
      rowMap.set(row.dataset.nodeId, row);
    });

    const fragment = document.createDocumentFragment();
    const newRowIds = new Set();

    standings.forEach((entry, index) => {
      const model = modelMap.get(entry.modelId);
      const modelName = model ? model.name : '未知模型';
      const harness = harnessMap.get(entry.harnessId);
      const harnessName = harness ? harness.name : '未知 Harness';
      const key = nodeKey(entry.modelId, entry.harnessId);
      const rank = index + 1;
      const roundedScore = Math.round(entry.score);
      const played = entry.played;
      const roundedDelta = Math.round(entry.lastDelta || 0);

      let row = rowMap.get(key);
      if (!row) {
        newRowIds.add(key);
        row = document.createElement('div');
        row.className = 'board-row';
        row.setAttribute('role', 'row');
        row.dataset.nodeId = key;

        const rankCell = document.createElement('span');
        rankCell.className = 'col-rank';
        const rankBadge = document.createElement('span');
        rankBadge.className = 'rank-badge';
        rankCell.appendChild(rankBadge);

        const modelCell = document.createElement('span');
        modelCell.className = 'col-model';
        const nameEl = document.createElement('span');
        nameEl.className = 'model-name';
        modelCell.appendChild(nameEl);

        const harnessCell = document.createElement('span');
        harnessCell.className = 'col-harness';
        const harnessEl = document.createElement('span');
        harnessEl.className = 'harness-name';
        harnessCell.appendChild(harnessEl);

        const scoreCell = document.createElement('span');
        scoreCell.className = 'col-score';
        const scoreEl = document.createElement('span');
        scoreEl.className = 'score-value';
        scoreCell.appendChild(scoreEl);

        const playedCell = document.createElement('span');
        playedCell.className = 'col-played';
        const playedEl = document.createElement('span');
        playedEl.className = 'played-value';
        playedCell.appendChild(playedEl);

        const deltaCell = document.createElement('span');
        deltaCell.className = 'col-delta';

        row.append(rankCell, modelCell, harnessCell, scoreCell, playedCell, deltaCell);
      }

      const rankBadge = row.querySelector('.rank-badge');
      rankBadge.textContent = String(rank);
      rankBadge.className = 'rank-badge' + (rank <= 3 ? ` is-top-${rank}` : '');

      const nameEl = row.querySelector('.model-name');
      nameEl.textContent = modelName;
      nameEl.title = modelName;

      const harnessEl = row.querySelector('.harness-name');
      harnessEl.textContent = harnessName;
      harnessEl.title = harnessName;

      row.querySelector('.score-value').textContent = String(roundedScore);
      row.querySelector('.played-value').textContent = String(played);

      const deltaCell = row.querySelector('.col-delta');
      deltaCell.innerHTML = '';
      if (played === 0 || !entry.lastDelta) {
        const dash = document.createElement('span');
        dash.className = 'delta-empty';
        dash.textContent = '—';
        deltaCell.appendChild(dash);
      } else {
        const pill = document.createElement('span');
        const isUp = entry.lastDelta > 0;
        const sign = isUp ? '+' : '-';
        const absVal = Math.abs(roundedDelta);
        pill.className = 'delta-pill ' + (isUp ? 'is-up' : 'is-down');
        pill.textContent = `${sign}${absVal}`;
        deltaCell.appendChild(pill);
      }

      fragment.appendChild(row);
    });

    els.boardBody.innerHTML = '';
    els.boardBody.appendChild(fragment);

    // FLIP 位移动画与新行入场
    if (!prefersReducedMotion() && prevTopMap.size > 0) {
      const updatedRows = els.boardBody.querySelectorAll('.board-row[data-node-id]');
      updatedRows.forEach((row) => {
        const id = row.dataset.nodeId;
        if (newRowIds.has(id)) {
          row.classList.add('is-row-enter');
          row.addEventListener(
            'animationend',
            () => row.classList.remove('is-row-enter'),
            { once: true }
          );
          return;
        }
        const oldTop = prevTopMap.get(id);
        if (oldTop === undefined) return;
        const newTop = row.getBoundingClientRect().top;
        const dy = oldTop - newTop;
        if (Math.abs(dy) < 1) return;

        row.style.transition = 'none';
        row.style.transform = `translateY(${dy}px)`;
        void row.offsetHeight;
        row.style.transition = 'transform var(--duration-move) var(--ease-out), background-color var(--duration-fast) var(--ease-standard)';
        row.style.transform = 'translateY(0)';
        row.addEventListener(
          'transitionend',
          (evt) => {
            if (evt.propertyName === 'transform') {
              row.style.transition = '';
              row.style.transform = '';
            }
          },
          { once: true }
        );
      });
    }

    if (appState.highlightedNodeId) {
      const targetRow = els.boardBody.querySelector(
        `.board-row[data-node-id="${CSS.escape(appState.highlightedNodeId)}"]`
      );
      if (targetRow) {
        targetRow.classList.remove('is-highlighted');
        void targetRow.offsetWidth;
        targetRow.classList.add('is-highlighted');
      }
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => {
        appState.highlightedNodeId = '';
        if (targetRow) targetRow.classList.remove('is-highlighted');
      }, 1150);
    }
  }

  function renderHistory() {
    const { models, harnesses, records } = appState.data;
    const modelMap = new Map(models.map((m) => [m.id, m.name]));
    const harnessMap = new Map(harnesses.map((h) => [h.id, h.name]));
    const hasRows = records.length > 0;

    els.historyHead.hidden = !hasRows;
    els.historyEmpty.hidden = hasRows;
    els.historyBody.innerHTML = '';

    if (!hasRows) return;

    const fragment = document.createDocumentFragment();
    const sorted = [...records].reverse();

    for (const rec of sorted) {
      const row = document.createElement('div');
      row.className = 'history-row';
      row.dataset.recordId = rec.id;

      const timeCell = document.createElement('span');
      timeCell.className = 'hcol-time';
      timeCell.textContent = formatTimestamp(rec.createdAt);

      const modelCell = document.createElement('span');
      modelCell.className = 'hcol-model';
      const name = modelMap.get(rec.modelId) || '未知模型';
      modelCell.textContent = name;
      modelCell.title = name;

      const harnessCell = document.createElement('span');
      harnessCell.className = 'hcol-harness';
      const harnessName = harnessMap.get(rec.harnessId) || '未知 Harness';
      harnessCell.textContent = harnessName;
      harnessCell.title = harnessName;

      const diffCell = document.createElement('span');
      diffCell.className = 'hcol-diff';
      diffCell.setAttribute('aria-label', `${rec.difficulty} 星`);
      for (let i = 1; i <= 5; i += 1) {
        diffCell.appendChild(buildStarSvg(i <= rec.difficulty));
      }

      const compCell = document.createElement('span');
      compCell.className = 'hcol-comp';
      const compTag = document.createElement('span');
      compTag.className = `comp-tag ${COMPLETION_CLASSES[rec.completion] || ''}`;
      compTag.textContent = COMPLETION_LABELS[rec.completion] || '—';
      compCell.appendChild(compTag);

      const noteCell = document.createElement('span');
      const noteText = typeof rec.note === 'string' ? rec.note.trim() : '';
      noteCell.className = 'hcol-note' + (noteText ? '' : ' is-empty');
      noteCell.textContent = noteText || '—';
      if (noteText) {
        noteCell.title = noteText;
      }

      const actionCell = document.createElement('span');
      actionCell.className = 'hcol-action';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-edit';
      editBtn.textContent = '编辑';
      editBtn.dataset.action = 'edit-record';
      editBtn.dataset.recordId = rec.id;
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-delete';
      delBtn.textContent = '删除';
      delBtn.dataset.action = 'delete-record';
      delBtn.dataset.recordId = rec.id;
      actionCell.append(editBtn, delBtn);

      row.append(timeCell, modelCell, harnessCell, diffCell, compCell, noteCell, actionCell);
      fragment.appendChild(row);
    }

    els.historyBody.appendChild(fragment);
  }

  function renderAll() {
    updateHeaderMeta();
    renderLeaderboard();
    renderHistory();
  }

  function switchView(targetView) {
    if (appState.currentView === targetView) return;
    const fromPanel = appState.currentView === 'leaderboard' ? els.viewLeaderboard : els.viewHistory;
    const toPanel = targetView === 'leaderboard' ? els.viewLeaderboard : els.viewHistory;
    appState.currentView = targetView;
    updateHeaderMeta();

    if (prefersReducedMotion()) {
      fromPanel.hidden = true;
      fromPanel.classList.remove('is-leaving');
      toPanel.hidden = false;
      return;
    }

    fromPanel.classList.add('is-leaving');
    setTimeout(() => {
      fromPanel.hidden = true;
      fromPanel.classList.remove('is-leaving');
      toPanel.hidden = false;
      toPanel.classList.add('is-entering');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          toPanel.classList.remove('is-entering');
        });
      });
    }, 150);
  }

  /* 自定义下拉菜单（模型与 Harness 共用同一组件逻辑） */
  // 每个录入字段一个实例，各持开关与键盘焦点状态；行为与单字段版一致：
  // 打开时高亮当前已选项（无则首项），Enter/点击选中后收起并把焦点还给触发按钮。
  function createSelectField(config) {
    const state = { open: false, focusIndex: -1 };

    function options() {
      return Array.from(config.menu.querySelectorAll('.select-option'));
    }

    function render() {
      const items = config.getItems();
      config.menu.innerHTML = '';

      if (items.length === 0) {
        config.trigger.disabled = true;
        config.hintEl.hidden = false;
        config.valueEl.textContent = config.emptyText;
        config.valueEl.classList.add('is-placeholder');
        return;
      }

      config.trigger.disabled = false;
      config.hintEl.hidden = true;

      const selected = items.find((e) => e.id === config.getSelectedId());
      if (selected) {
        config.valueEl.textContent = selected.name;
        config.valueEl.classList.remove('is-placeholder');
      } else {
        config.valueEl.textContent = config.placeholder;
        config.valueEl.classList.add('is-placeholder');
      }

      const fragment = document.createDocumentFragment();
      for (const item of items) {
        const li = document.createElement('li');
        li.className = 'select-option' + (item.id === config.getSelectedId() ? ' is-selected' : '');
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', item.id === config.getSelectedId() ? 'true' : 'false');
        li.tabIndex = -1;
        li.dataset.itemId = item.id;
        li.textContent = item.name;
        fragment.appendChild(li);
      }
      config.menu.appendChild(fragment);
    }

    // 键盘高亮与选中态分离：is-focused 表示键盘/悬停焦点，aria-selected 仍只表示已选中项。
    function setFocusIndex(index) {
      state.focusIndex = index;
      const opts = options();
      opts.forEach((li, i) => {
        li.classList.toggle('is-focused', i === index);
      });
      if (index >= 0 && opts[index]) {
        opts[index].scrollIntoView({ block: 'nearest' });
      }
    }

    function moveFocus(delta) {
      const count = options().length;
      if (count === 0) return;
      let next = state.focusIndex + delta;
      if (next < 0) next = 0;
      if (next > count - 1) next = count - 1;
      setFocusIndex(next);
    }

    function pickOption(id) {
      config.onPick(id);
      render();
      setOpen(false);
      showModalError('');
      config.trigger.focus();
    }

    function commitFocus() {
      const opts = options();
      const target = state.focusIndex >= 0 ? opts[state.focusIndex] : null;
      if (!target) return;
      pickOption(target.dataset.itemId || '');
    }

    function isOpen() {
      return state.open;
    }

    function setOpen(open) {
      if (open && config.trigger.disabled) return;
      state.open = open;
      config.menu.hidden = !open;
      config.trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        // 打开时把高亮放到当前已选项，无选中则落到首项，与原生下拉一致。
        const opts = options();
        let initIndex = opts.findIndex((li) => li.classList.contains('is-selected'));
        if (initIndex === -1) initIndex = 0;
        setFocusIndex(opts.length > 0 ? initIndex : -1);
      } else {
        setFocusIndex(-1);
      }
    }

    function handleKeydown(event) {
      if (!state.open) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        moveFocus(event.key === 'ArrowDown' ? 1 : -1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        commitFocus();
      }
    }

    function contains(target) {
      return config.wrapper.contains(target);
    }

    function focusTrigger() {
      config.trigger.focus();
    }

    return {
      render,
      isOpen,
      setOpen,
      pickOption,
      handleKeydown,
      contains,
      focusTrigger,
      triggerEl: config.trigger,
      menuEl: config.menu,
    };
  }

  const selectFields = {
    model: createSelectField({
      trigger: document.getElementById('model-select-trigger'),
      menu: document.getElementById('model-select-menu'),
      wrapper: document.getElementById('model-select-wrapper'),
      valueEl: document.getElementById('model-select-value'),
      hintEl: document.getElementById('no-models-hint'),
      getItems: () => appState.data.models,
      getSelectedId: () => appState.selectedModelId,
      onPick: (id) => { appState.selectedModelId = id; },
      placeholder: '请选择模型',
      emptyText: '暂无模型',
    }),
    harness: createSelectField({
      trigger: document.getElementById('harness-select-trigger'),
      menu: document.getElementById('harness-select-menu'),
      wrapper: document.getElementById('harness-select-wrapper'),
      valueEl: document.getElementById('harness-select-value'),
      hintEl: document.getElementById('no-harnesses-hint'),
      getItems: () => appState.data.harnesses,
      getSelectedId: () => appState.selectedHarnessId,
      onPick: (id) => { appState.selectedHarnessId = id; },
      placeholder: '请选择 Harness',
      emptyText: '暂无 Harness',
    }),
  };

  // 分段切换（选择 / 新建）：模型与 Harness 两个录入字段共用同一交互。
  function setEntityMode(kind, mode) {
    if (kind === 'model') appState.modelMode = mode;
    else appState.harnessMode = mode;
    selectFields[kind].setOpen(false);
    const isSelect = mode === 'select';
    const tabSelect = kind === 'model' ? els.tabSelectModel : els.tabSelectHarness;
    const tabNew = kind === 'model' ? els.tabNewModel : els.tabNewHarness;
    const panelSelect = kind === 'model' ? els.panelSelectModel : els.panelSelectHarness;
    const panelNew = kind === 'model' ? els.panelNewModel : els.panelNewHarness;

    tabSelect.classList.toggle('is-active', isSelect);
    tabSelect.setAttribute('aria-selected', isSelect ? 'true' : 'false');
    tabNew.classList.toggle('is-active', !isSelect);
    tabNew.setAttribute('aria-selected', !isSelect ? 'true' : 'false');
    panelSelect.hidden = !isSelect;
    panelNew.hidden = isSelect;

    if (!isSelect) {
      const input = kind === 'model' ? els.newModelInput : els.newHarnessInput;
      requestAnimationFrame(() => input.focus());
    }
  }

  function renderDifficultyStars() {
    const activeVal = appState.hoverDifficulty || appState.difficulty;
    const isPreviewing = appState.hoverDifficulty > 0 && appState.hoverDifficulty !== appState.difficulty;
    const buttons = els.starGroup.querySelectorAll('.star-btn');

    buttons.forEach((btn) => {
      const val = Number(btn.dataset.value);
      btn.classList.toggle('is-filled', val <= appState.difficulty);
      btn.classList.toggle('is-preview', isPreviewing && val <= appState.hoverDifficulty && val > appState.difficulty);
      btn.setAttribute('aria-checked', val === appState.difficulty ? 'true' : 'false');
    });

    els.difficultyCaption.textContent = `${activeVal} 星 · ${DIFFICULTY_LABELS[activeVal] || ''}`;
  }

  function renderCompletionButtons() {
    const buttons = els.completionGroup.querySelectorAll('.comp-btn');
    buttons.forEach((btn) => {
      const val = Number(btn.dataset.value);
      const selected = val === appState.completion;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
    });
  }

  // 打开弹窗时按字段重置：有可选条目默认「选择」并保留仍有效的选中项，
  // 否则清空选中并切到「新建」。模型与 Harness 互不影响。
  function resetEntityField(kind) {
    const items = kind === 'model' ? appState.data.models : appState.data.harnesses;
    const hasItems = items.length > 0;
    if (hasItems) {
      const selectedId = kind === 'model' ? appState.selectedModelId : appState.selectedHarnessId;
      const validSelection = items.some((e) => e.id === selectedId);
      if (!validSelection) {
        if (kind === 'model') appState.selectedModelId = '';
        else appState.selectedHarnessId = '';
      }
      setEntityMode(kind, 'select');
    } else {
      if (kind === 'model') appState.selectedModelId = '';
      else appState.selectedHarnessId = '';
      setEntityMode(kind, 'new');
    }
  }

  // record 为空时按新建录入重置；携带记录时进入编辑模式，回填该条当前值。
  // 模型/Harness 一律以「选已有」回填，实体已缺失（幽灵引用）时退化为待选。
  function resetModalForm(record) {
    showModalError('');
    appState.difficulty = 3;
    appState.hoverDifficulty = 0;
    appState.completion = 0;
    appState.editingRecordId = '';
    els.newModelInput.value = '';
    els.newHarnessInput.value = '';
    els.noteInput.value = '';

    if (record) {
      appState.editingRecordId = record.id;
      const hasModel = appState.data.models.some((m) => m.id === record.modelId);
      const hasHarness = appState.data.harnesses.some((h) => h.id === record.harnessId);
      appState.selectedModelId = hasModel ? record.modelId : '';
      appState.selectedHarnessId = hasHarness ? record.harnessId : '';
      appState.difficulty = record.difficulty;
      appState.completion = record.completion;
      els.noteInput.value = typeof record.note === 'string' ? record.note : '';
    }

    resetEntityField('model');
    resetEntityField('harness');

    selectFields.model.render();
    selectFields.harness.render();
    renderDifficultyStars();
    renderCompletionButtons();
  }

  function openEntryModal(record) {
    lastFocusedBeforeModal = document.activeElement;
    resetModalForm(record);
    els.modalTitle.textContent = record ? '编辑记录' : '录入结果';
    appState.modalOpen = true;
    els.modalBackdrop.classList.add('is-open');
    els.modalBackdrop.setAttribute('aria-hidden', 'false');

    // 焦点落位：is-open 使 backdrop 的 visibility 自 hidden 向 visible 过渡，
    // 该离散过渡在 progress=0（样式首次生效瞬间）计算值仍为 hidden，处于此
    // 子树的控件 focus() 会静默失效（旧实现的单帧 rAF 恰好落在这个瞬间，
    // 焦点滞留背景按钮）。此处先强制一次样式重算锚定过渡起点，再延后约
    // 30ms 聚焦：过渡按时间轴推进到 progress>0，visibility 已翻转为
    // visible，focus() 即可落位。不用 rAF：窗口被遮挡或页面节流时渲染帧
    // 停摆，rAF 回调可能长期不执行；setTimeout 走事件循环，不依赖渲染帧。
    void els.modalBackdrop.offsetWidth;
    setTimeout(() => {
      if (!appState.modalOpen) return;
      // 过渡无新帧采样时元素样式停留在旧值，聚焦前再强制重算一次。
      void els.modalBackdrop.offsetWidth;
      if (appState.modelMode === 'new') {
        els.newModelInput.focus();
      } else {
        selectFields.model.focusTrigger();
      }
    }, 30);
  }

  function closeEntryModal() {
    if (!appState.modalOpen) return;
    selectFields.model.setOpen(false);
    selectFields.harness.setOpen(false);
    appState.modalOpen = false;
    els.modalBackdrop.classList.remove('is-open');
    els.modalBackdrop.setAttribute('aria-hidden', 'true');
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
      lastFocusedBeforeModal.focus();
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    if (appState.submitting) return;
    showModalError('');

    const payload = {
      difficulty: appState.difficulty,
      completion: appState.completion,
    };

    if (appState.modelMode === 'select') {
      if (!appState.selectedModelId) {
        showModalError('请选择模型，或切换至「新建模型」。');
        return;
      }
      payload.modelId = appState.selectedModelId;
    } else {
      const newName = els.newModelInput.value.trim();
      if (!newName) {
        showModalError('请输入新模型名称。');
        els.newModelInput.focus();
        return;
      }
      payload.newModelName = newName;
    }

    if (appState.harnessMode === 'select') {
      if (!appState.selectedHarnessId) {
        showModalError('请选择 Harness，或切换至「新建 Harness」。');
        return;
      }
      payload.harnessId = appState.selectedHarnessId;
    } else {
      const newHarnessName = els.newHarnessInput.value.trim();
      if (!newHarnessName) {
        showModalError('请输入新 Harness 名称。');
        els.newHarnessInput.focus();
        return;
      }
      payload.newHarnessName = newHarnessName;
    }

    if (!payload.completion) {
      showModalError('请选择完成水平。');
      return;
    }

    const note = els.noteInput.value.trim();
    if (note) {
      payload.note = note;
    }

    const prevRecordIds = new Set(appState.data.records.map((r) => r.id));
    const editingId = appState.editingRecordId;

    appState.submitting = true;
    els.btnSubmitModal.disabled = true;
    els.btnSubmitModal.textContent = '提交中…';

    try {
      const nextState = editingId
        ? await window.api.updateRecord(editingId, payload)
        : await window.api.addRecord(payload);
      appState.data = nextState;

      // 识别本次落定记录对应的节点（模型 + Harness）以执行高亮渐隐，
      // 并让两字段下次默认选中刚用过的条目。
      const settledRecord = editingId
        ? nextState.records.find((r) => r.id === editingId)
        : nextState.records.find((r) => !prevRecordIds.has(r.id));
      if (settledRecord) {
        appState.highlightedNodeId = nodeKey(settledRecord.modelId, settledRecord.harnessId);
        appState.selectedModelId = settledRecord.modelId;
        appState.selectedHarnessId = settledRecord.harnessId;
      }

      closeEntryModal();
      if (appState.currentView !== 'leaderboard') {
        switchView('leaderboard');
      }
      renderAll();
      if (editingId) {
        // 编辑入口在历史行：原焦点按钮已随重渲染替换，焦点落位到头部
        // 「历史记录」切换钮，避免键盘焦点滞留 body。
        els.btnToggleView.focus();
      }
    } catch (err) {
      showModalError(extractErrorMessage(err));
    } finally {
      appState.submitting = false;
      els.btnSubmitModal.disabled = false;
      els.btnSubmitModal.textContent = '确认';
    }
  }

  function handleEditRecord(recordId) {
    if (!recordId) return;
    showPageError('');
    const record = appState.data.records.find((r) => r.id === recordId);
    if (!record) return;
    openEntryModal(record);
  }

  async function handleDeleteRecord(recordId, triggerBtn) {
    if (!recordId) return;
    showPageError('');
    triggerBtn.disabled = true;

    try {
      const nextState = await window.api.deleteRecord(recordId);
      appState.data = nextState;
      appState.highlightedNodeId = '';
      renderAll();
    } catch (err) {
      showPageError(extractErrorMessage(err));
      triggerBtn.disabled = false;
    }
  }

  function bindSelectField(kind) {
    const field = selectFields[kind];

    field.triggerEl.addEventListener('click', () => {
      field.setOpen(!field.isOpen());
    });

    field.menuEl.addEventListener('click', (event) => {
      const option = event.target.closest('.select-option');
      if (!option) return;
      // 点击选项等价于键盘 Enter：选中、收起、清错、焦点回到触发按钮。
      field.pickOption(option.dataset.itemId || '');
    });

    field.menuEl.addEventListener('keydown', (event) => field.handleKeydown(event));

    field.triggerEl.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        if (!field.isOpen()) {
          event.preventDefault();
          field.setOpen(true);
          return;
        }
      }
      field.handleKeydown(event);
    });
  }

  function bindEvents() {
    els.btnOpenEntry.addEventListener('click', openEntryModal);

    els.btnToggleView.addEventListener('click', () => {
      switchView(appState.currentView === 'leaderboard' ? 'history' : 'leaderboard');
    });

    els.btnCloseModal.addEventListener('click', closeEntryModal);
    els.btnCancelModal.addEventListener('click', closeEntryModal);

    els.modalBackdrop.addEventListener('click', (event) => {
      if (event.target === els.modalBackdrop) {
        closeEntryModal();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        // 先收起展开的下拉（任意字段），均未展开时才关闭弹窗。
        for (const field of [selectFields.model, selectFields.harness]) {
          if (field.isOpen()) {
            field.setOpen(false);
            field.focusTrigger();
            return;
          }
        }
        if (appState.modalOpen) {
          closeEntryModal();
        }
      }
    });

    document.addEventListener('click', (event) => {
      for (const field of [selectFields.model, selectFields.harness]) {
        if (field.isOpen() && !field.contains(event.target)) {
          field.setOpen(false);
        }
      }
    });

    els.tabSelectModel.addEventListener('click', () => setEntityMode('model', 'select'));
    els.tabNewModel.addEventListener('click', () => setEntityMode('model', 'new'));
    els.tabSelectHarness.addEventListener('click', () => setEntityMode('harness', 'select'));
    els.tabNewHarness.addEventListener('click', () => setEntityMode('harness', 'new'));

    bindSelectField('model');
    bindSelectField('harness');

    els.starGroup.addEventListener('click', (event) => {
      const btn = event.target.closest('.star-btn');
      if (!btn) return;
      appState.difficulty = Number(btn.dataset.value);
      renderDifficultyStars();
    });

    els.starGroup.addEventListener('mouseover', (event) => {
      const btn = event.target.closest('.star-btn');
      if (!btn) return;
      appState.hoverDifficulty = Number(btn.dataset.value);
      renderDifficultyStars();
    });

    els.starGroup.addEventListener('mouseleave', () => {
      if (appState.hoverDifficulty !== 0) {
        appState.hoverDifficulty = 0;
        renderDifficultyStars();
      }
    });

    els.completionGroup.addEventListener('click', (event) => {
      const btn = event.target.closest('.comp-btn');
      if (!btn) return;
      appState.completion = Number(btn.dataset.value);
      renderCompletionButtons();
      showModalError('');
    });

    els.entryForm.addEventListener('submit', handleFormSubmit);

    els.historyBody.addEventListener('click', (event) => {
      const editBtn = event.target.closest('[data-action="edit-record"]');
      if (editBtn) {
        handleEditRecord(editBtn.dataset.recordId);
        return;
      }
      const delBtn = event.target.closest('[data-action="delete-record"]');
      if (!delBtn) return;
      handleDeleteRecord(delBtn.dataset.recordId, delBtn);
    });
  }

  async function bootstrap() {
    bindEvents();
    try {
      if (!window.api || typeof window.api.getState !== 'function') {
        throw new Error('数据服务尚未就绪，请重启应用后重试');
      }
      appState.data = await window.api.getState();
      renderAll();
    } catch (err) {
      showPageError(extractErrorMessage(err));
    }
  }

  bootstrap();
})();
