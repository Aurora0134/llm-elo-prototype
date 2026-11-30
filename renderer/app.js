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
    data: { models: [], records: [], standings: [] },
    currentView: 'leaderboard',
    modalOpen: false,
    modelMode: 'select', // 'select' | 'new'
    selectedModelId: '',
    difficulty: 3,
    hoverDifficulty: 0,
    completion: 0,
    submitting: false,
    selectMenuOpen: false,
    selectFocusIndex: -1,
    highlightedModelId: '',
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
    btnCloseModal: document.getElementById('btn-close-modal'),
    btnCancelModal: document.getElementById('btn-cancel-modal'),
    btnSubmitModal: document.getElementById('btn-submit-modal'),
    entryForm: document.getElementById('entry-form'),

    tabSelectModel: document.getElementById('tab-select-model'),
    tabNewModel: document.getElementById('tab-new-model'),
    panelSelectModel: document.getElementById('panel-select-model'),
    panelNewModel: document.getElementById('panel-new-model'),

    modelSelectWrapper: document.getElementById('model-select-wrapper'),
    modelSelectTrigger: document.getElementById('model-select-trigger'),
    modelSelectValue: document.getElementById('model-select-value'),
    modelSelectMenu: document.getElementById('model-select-menu'),
    noModelsHint: document.getElementById('no-models-hint'),
    newModelInput: document.getElementById('new-model-input'),

    starGroup: document.getElementById('star-group'),
    difficultyCaption: document.getElementById('difficulty-caption'),
    completionGroup: document.getElementById('completion-group'),
    noteInput: document.getElementById('note-input'),
    modalError: document.getElementById('modal-error'),
  };

  let highlightTimer = null;
  let lastFocusedBeforeModal = null;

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
    const { models, standings } = appState.data;
    const modelMap = new Map(models.map((m) => [m.id, m]));
    const hasRows = standings.length > 0;

    els.boardHead.hidden = !hasRows;
    els.boardEmpty.hidden = hasRows;

    if (!hasRows) {
      els.boardBody.innerHTML = '';
      return;
    }

    // 记录旧行坐标用于 FLIP 位移动画
    const prevTopMap = new Map();
    const existingRows = els.boardBody.querySelectorAll('.board-row[data-model-id]');
    existingRows.forEach((row) => {
      prevTopMap.set(row.dataset.modelId, row.getBoundingClientRect().top);
    });

    const rowMap = new Map();
    existingRows.forEach((row) => {
      rowMap.set(row.dataset.modelId, row);
    });

    const fragment = document.createDocumentFragment();
    const newRowIds = new Set();

    standings.forEach((entry, index) => {
      const model = modelMap.get(entry.modelId);
      const modelName = model ? model.name : '未知模型';
      const rank = index + 1;
      const roundedScore = Math.round(entry.score);
      const played = entry.played;
      const roundedDelta = Math.round(entry.lastDelta || 0);

      let row = rowMap.get(entry.modelId);
      if (!row) {
        newRowIds.add(entry.modelId);
        row = document.createElement('div');
        row.className = 'board-row';
        row.setAttribute('role', 'row');
        row.dataset.modelId = entry.modelId;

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

        row.append(rankCell, modelCell, scoreCell, playedCell, deltaCell);
      }

      const rankBadge = row.querySelector('.rank-badge');
      rankBadge.textContent = String(rank);
      rankBadge.className = 'rank-badge' + (rank <= 3 ? ` is-top-${rank}` : '');

      const nameEl = row.querySelector('.model-name');
      nameEl.textContent = modelName;
      nameEl.title = modelName;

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
      const updatedRows = els.boardBody.querySelectorAll('.board-row[data-model-id]');
      updatedRows.forEach((row) => {
        const id = row.dataset.modelId;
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

    if (appState.highlightedModelId) {
      const targetRow = els.boardBody.querySelector(`.board-row[data-model-id="${CSS.escape(appState.highlightedModelId)}"]`);
      if (targetRow) {
        targetRow.classList.remove('is-highlighted');
        void targetRow.offsetWidth;
        targetRow.classList.add('is-highlighted');
      }
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => {
        appState.highlightedModelId = '';
        if (targetRow) targetRow.classList.remove('is-highlighted');
      }, 1150);
    }
  }

  function renderHistory() {
    const { models, records } = appState.data;
    const modelMap = new Map(models.map((m) => [m.id, m.name]));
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
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-delete';
      delBtn.textContent = '删除';
      delBtn.dataset.action = 'delete-record';
      delBtn.dataset.recordId = rec.id;
      actionCell.appendChild(delBtn);

      row.append(timeCell, modelCell, diffCell, compCell, noteCell, actionCell);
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

  /* 自定义下拉菜单 */
  function renderModelSelectMenu() {
    const models = appState.data.models;
    els.modelSelectMenu.innerHTML = '';

    if (models.length === 0) {
      els.modelSelectTrigger.disabled = true;
      els.noModelsHint.hidden = false;
      els.modelSelectValue.textContent = '暂无模型';
      els.modelSelectValue.classList.add('is-placeholder');
      return;
    }

    els.modelSelectTrigger.disabled = false;
    els.noModelsHint.hidden = true;

    const selected = models.find((m) => m.id === appState.selectedModelId);
    if (selected) {
      els.modelSelectValue.textContent = selected.name;
      els.modelSelectValue.classList.remove('is-placeholder');
    } else {
      els.modelSelectValue.textContent = '请选择模型';
      els.modelSelectValue.classList.add('is-placeholder');
    }

    const fragment = document.createDocumentFragment();
    for (const model of models) {
      const li = document.createElement('li');
      li.className = 'select-option' + (model.id === appState.selectedModelId ? ' is-selected' : '');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', model.id === appState.selectedModelId ? 'true' : 'false');
      li.tabIndex = -1;
      li.dataset.modelId = model.id;
      li.textContent = model.name;
      fragment.appendChild(li);
    }
    els.modelSelectMenu.appendChild(fragment);
  }

  function getMenuOptions() {
    return Array.from(els.modelSelectMenu.querySelectorAll('.select-option'));
  }

  // 键盘高亮与选中态分离：is-focused 表示键盘/悬停焦点，aria-selected 仍只表示已选中项。
  function setSelectFocusIndex(index) {
    appState.selectFocusIndex = index;
    const options = getMenuOptions();
    options.forEach((li, i) => {
      li.classList.toggle('is-focused', i === index);
    });
    if (index >= 0 && options[index]) {
      options[index].scrollIntoView({ block: 'nearest' });
    }
  }

  function moveSelectFocus(delta) {
    const count = getMenuOptions().length;
    if (count === 0) return;
    let next = appState.selectFocusIndex + delta;
    if (next < 0) next = 0;
    if (next > count - 1) next = count - 1;
    setSelectFocusIndex(next);
  }

  function commitSelectFocus() {
    const options = getMenuOptions();
    const target = appState.selectFocusIndex >= 0 ? options[appState.selectFocusIndex] : null;
    if (!target) return;
    selectModelById(target.dataset.modelId || '');
  }

  function selectModelById(modelId) {
    appState.selectedModelId = modelId;
    renderModelSelectMenu();
    setSelectMenuOpen(false);
    showModalError('');
    els.modelSelectTrigger.focus();
  }

  function handleSelectMenuKeydown(event) {
    if (!appState.selectMenuOpen) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveSelectFocus(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      commitSelectFocus();
    }
  }

  function setSelectMenuOpen(open) {
    if (open && els.modelSelectTrigger.disabled) return;
    appState.selectMenuOpen = open;
    els.modelSelectMenu.hidden = !open;
    els.modelSelectTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      // 打开时把高亮放到当前已选项，无选中则落到首项，与原生下拉一致。
      const options = getMenuOptions();
      let initIndex = options.findIndex((li) => li.classList.contains('is-selected'));
      if (initIndex === -1) initIndex = 0;
      setSelectFocusIndex(options.length > 0 ? initIndex : -1);
    } else {
      setSelectFocusIndex(-1);
    }
  }

  function setModelMode(mode) {
    appState.modelMode = mode;
    setSelectMenuOpen(false);
    const isSelect = mode === 'select';
    els.tabSelectModel.classList.toggle('is-active', isSelect);
    els.tabSelectModel.setAttribute('aria-selected', isSelect ? 'true' : 'false');
    els.tabNewModel.classList.toggle('is-active', !isSelect);
    els.tabNewModel.setAttribute('aria-selected', !isSelect ? 'true' : 'false');
    els.panelSelectModel.hidden = !isSelect;
    els.panelNewModel.hidden = isSelect;

    if (!isSelect) {
      requestAnimationFrame(() => els.newModelInput.focus());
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

  function resetModalForm() {
    showModalError('');
    appState.difficulty = 3;
    appState.hoverDifficulty = 0;
    appState.completion = 0;
    els.newModelInput.value = '';
    els.noteInput.value = '';

    const hasModels = appState.data.models.length > 0;
    if (hasModels) {
      const validSelection = appState.data.models.some((m) => m.id === appState.selectedModelId);
      if (!validSelection) {
        appState.selectedModelId = '';
      }
      setModelMode('select');
    } else {
      appState.selectedModelId = '';
      setModelMode('new');
    }

    renderModelSelectMenu();
    renderDifficultyStars();
    renderCompletionButtons();
  }

  function openEntryModal() {
    lastFocusedBeforeModal = document.activeElement;
    resetModalForm();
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
        els.modelSelectTrigger.focus();
      }
    }, 30);
  }

  function closeEntryModal() {
    if (!appState.modalOpen) return;
    setSelectMenuOpen(false);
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

    if (!payload.completion) {
      showModalError('请选择完成水平。');
      return;
    }

    const note = els.noteInput.value.trim();
    if (note) {
      payload.note = note;
    }

    const prevRecordIds = new Set(appState.data.records.map((r) => r.id));

    appState.submitting = true;
    els.btnSubmitModal.disabled = true;
    els.btnSubmitModal.textContent = '提交中…';

    try {
      const nextState = await window.api.addRecord(payload);
      appState.data = nextState;

      // 识别刚录入记录对应的模型以执行高亮渐隐
      const addedRecord = nextState.records.find((r) => !prevRecordIds.has(r.id));
      if (addedRecord) {
        appState.highlightedModelId = addedRecord.modelId;
        appState.selectedModelId = addedRecord.modelId;
      }

      closeEntryModal();
      if (appState.currentView !== 'leaderboard') {
        switchView('leaderboard');
      }
      renderAll();
    } catch (err) {
      showModalError(extractErrorMessage(err));
    } finally {
      appState.submitting = false;
      els.btnSubmitModal.disabled = false;
      els.btnSubmitModal.textContent = '确认';
    }
  }

  async function handleDeleteRecord(recordId, triggerBtn) {
    if (!recordId) return;
    showPageError('');
    triggerBtn.disabled = true;

    try {
      const nextState = await window.api.deleteRecord(recordId);
      appState.data = nextState;
      appState.highlightedModelId = '';
      renderAll();
    } catch (err) {
      showPageError(extractErrorMessage(err));
      triggerBtn.disabled = false;
    }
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
        if (appState.selectMenuOpen) {
          setSelectMenuOpen(false);
          els.modelSelectTrigger.focus();
          return;
        }
        if (appState.modalOpen) {
          closeEntryModal();
        }
      }
    });

    document.addEventListener('click', (event) => {
      if (appState.selectMenuOpen && !els.modelSelectWrapper.contains(event.target)) {
        setSelectMenuOpen(false);
      }
    });

    els.tabSelectModel.addEventListener('click', () => setModelMode('select'));
    els.tabNewModel.addEventListener('click', () => setModelMode('new'));

    els.modelSelectTrigger.addEventListener('click', () => {
      setSelectMenuOpen(!appState.selectMenuOpen);
    });

    els.modelSelectMenu.addEventListener('click', (event) => {
      const option = event.target.closest('.select-option');
      if (!option) return;
      selectModelById(option.dataset.modelId || '');
    });

    els.modelSelectMenu.addEventListener('keydown', handleSelectMenuKeydown);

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
      const btn = event.target.closest('[data-action="delete-record"]');
      if (!btn) return;
      handleDeleteRecord(btn.dataset.recordId, btn);
    });

    els.modelSelectTrigger.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        if (!appState.selectMenuOpen) {
          event.preventDefault();
          setSelectMenuOpen(true);
          return;
        }
      }
      handleSelectMenuKeydown(event);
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
