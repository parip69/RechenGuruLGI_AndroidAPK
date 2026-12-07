/* Tile-local settings; profiles, ordinary controls and special generators stay shared. */
(function () {
  'use strict';
  const B = window.MatheBuilder;
  const $ = id => document.getElementById(id);
  const families = [
    {id:'sum', title:'Plus & Minus', modes:['plus','minus','mix'], labels:['Nur Plus','Nur Minus','Gemischt']},
    {id:'product', title:'Mal & Geteilt', modes:['mal','geteilt','mixMD','mixedMal'], labels:['Nur Mal','Nur Geteilt','Gemischt','Besondere Malaufgaben']},
    {id:'chain', title:'Rechenketten', modes:['chain','mixALL'], labels:['Rechenketten','Alle Rechenarten']},
    {id:'square', title:'Quadratzahlen', modes:['squareMal','squareDiv'], labels:['Mal','Geteilt']},
    {id:'pyramid', title:'Zahlenpyramiden', modes:['pyramide'], labels:['Plus-Pyramide']},
    {id:'grapes', title:'Rechentrauben', modes:['traube'], labels:['Minus-Traube']},
    {id:'double', title:'Verdoppeln', modes:['double'], labels:['Verdoppeln'], small:true},
    {id:'half', title:'Halbieren', modes:['half'], labels:['Halbieren'], small:true},
    {id:'errors', title:'Fehler üben', modes:['fehler'], labels:['Fehler üben'], small:true}
  ];
  const supported = new Set(['plus','minus','mix','mal','geteilt','mixMD','mixALL','chain','squareMal','squareDiv']);
  const CUSTOM_PRESETS_KEY = 'mathCustomPresets_v1';
  const mode = () => $('viewSelect').value;
  const family = () => families.find(f => f.modes.includes(mode())) || families[0];
  let selected = null, draft = null, dialog, anchor, restoring = false;
  let templatesOpen = false, templateTab = null, customStatusNote = '';
  const recentKeys = new Map();

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, action, active = false) {
    const b = el('button', text); b.type = 'button';
    b.setAttribute('aria-pressed', String(active)); b.onclick = e => {e.stopPropagation();action();}; return b;
  }
  function snapshot() {
    return Object.fromEntries(getAllControlsInArea().filter(e => e.id !== 'positionConfig').map(e => [e.id,e.type === 'checkbox' ? e.checked : e.value]));
  }
  function config() {
    const base = B.fromLegacy(mode(), snapshot(), activeGrade);
    const raw = $('positionConfig').value;
    if (!raw) return base;
    let saved;
    try { saved = JSON.parse(raw); } catch (_) { throw Error('Die gespeicherten Kästchen sind beschädigt. Bitte die Einstellungen dieser Aufgabenart zurücksetzen.'); }
    if(!saved || saved.schema!==1 || !Array.isArray(saved.numbers) || !Array.isArray(saved.operators) ||
       saved.numbers.some(n=>!n || typeof n.id!=='string') ||
       saved.operators.some(o=>!o || typeof o.id!=='string' || !Array.isArray(o.allowed)))
      throw Error('Die gespeicherten Kästchen haben ein ungültiges Format. Bitte die Einstellungen dieser Aufgabenart zurücksetzen.');
    // Only position-specific properties override the current common controls.
    const c = {...base, ...saved};
    const overwriteKeys = ['max','intermediateMax','difficulty','rows','requireAllRows','profile','taskCount','legacy','format','square'];
    if (['plus','minus'].includes(mode())) overwriteKeys.push('carry');
    for (const key of overwriteKeys) c[key] = base[key];
    c.family = mode(); c.grade = String(activeGrade);
    if (mode() === 'chain') { c.pattern = $('chainPattern').value; c.lengthMode = $('chainLength').value === 'mixed' ? 'mixed' : 'fixed'; }
    return c;
  }
  function usesCustom(m) { return supported.has(m) && !!$('positionConfig')?.value; }
  function generate(m) {
    const c = config();
    const diff = getDifficulty();
    const effectiveDifficulty = diff === 'mixed' ? getAdaptiveDifficulty(m, diff) : diff;
    let task = B.generate(c, { effectiveDifficulty });
    const seen = recentKeys.get(m) || [];
    for (let retry = 0; retry < 6 && seen.includes(task.key); retry++) {
      task = B.generate(c, { effectiveDifficulty });
    }
    seen.push(task.key);
    if (seen.length > 8) seen.shift();
    recentKeys.set(m, seen);
    return task;
  }
  function quietKeyboard() {
    clearTimeout(window._autoNextTimeout); window._autoNextTimeout = null;
    if (document.activeElement?.matches('input,textarea')) document.activeElement.blur();
    if (typeof mgHideKeypad === 'function') mgHideKeypad();
  }
  function pick(m, open) {
    quietKeyboard(); closeViewSelectPopup();
    selected = null; customStatusNote = '';
    $('viewSelect').value = m; wechselAnsicht(false);
    appStorage.setItem('mathTileLast:' + family().id, m);
    if (open) openSettings(); else { closeSettings(false); scrollToTasks(); focusFirstTaskInput(true); }
  }
  function last(f) {
    if (f.modes.includes(mode())) return mode();
    const saved = appStorage.getItem('mathTileLast:' + f.id);
    return f.modes.includes(saved) ? saved : f.modes[0];
  }
  function tileSummary(f, m, s) {
    const max = Math.max(5,Math.min(B.MAX_LIMIT || 10000,Number(s.maxWert) || getDefaultMaxForMode(m)));
    let c = null;
    try { if (s.positionConfig) c = JSON.parse(s.positionConfig); } catch (_) {}
    if(c && (!Array.isArray(c.numbers)||!Array.isArray(c.operators)||c.operators.some(o=>!Array.isArray(o?.allowed))))c=null;
    const ops = c?.operators?.flatMap(o=>o.allowed || []);
    let selection = f.labels[f.modes.indexOf(m)];
    if (ops?.length) {
      const unique=[...new Set(ops)];
      selection=unique.length===1?({plus:'Nur Plus',minus:'Nur Minus',mal:'Nur Mal',geteilt:'Nur Geteilt'}[unique[0]]||selection):'Gemischt';
    }
    let query = s.taskFormat === 'faktor' ? 'Zahl gesucht' : s.taskFormat === 'operator' ? 'Zeichen gesucht' :
      s.taskFormat === 'wahrfalsch' ? 'Richtig / Falsch' : s.taskFormat === 'compare' ? 'Vergleichen' : 'Ergebnis gesucht';
    if(c && !['wahrfalsch','compare'].includes(s.taskFormat)) {
      const ns=(c.numbers || []).flatMap((n,i)=>n?.query?[(i+1)+'. Zahl']:[]);
      const operators=(c.operators || []).filter(o=>o.query).length;
      if(c.resultQuery)ns.push('Ergebnis'); if(operators)ns.push('Zeichen');
      query=ns.length===1?ns[0]+' gesucht':ns.length===2?ns.join(' / '):ns.length>2?'Lücken gemischt':'Lücke auswählen';
    }
    let detail=selection;
    if(m==='mixedMal'){detail='Malaufgaben A–F';query='Lücken gemischt';}
    if(m==='fehler'){detail='Gespeicherte Fehler';query='Fehler wiederholen';}
    if(f.id==='sum')detail+=' · '+(c?.numbers?.length || (Number(s.operandCount)===3?3:2))+' Zahlen';
    if(f.id==='chain') {
      const count=c?.numbers?.length || (s.chainLength==='mixed'?10:Number(s.chainLength)||4);
      detail=(s.chainLength==='mixed'?'2–'+count:count)+' Zahlen · '+(ops?.length?selection.toLowerCase():m==='mixALL'?'alle Zeichen':'Rechenketten');
    }
    if(['product','square'].includes(f.id)) {
      let rows;
      try { rows=JSON.parse(s.rowTrain || '"mixed"'); } catch (_) { rows=String(s.rowTrain || 'mixed').split(','); }
      rows=Array.isArray(rows)?rows:[rows];
      const numeric=rows.map(Number).filter(n=>n>=1&&n<=10);
      if(!rows.includes('mixed') && numeric.length)detail+=' · '+(numeric.length===1?numeric[0]+'er-Reihe':numeric.length<=3?'Reihen '+numeric.join(','):numeric.length+' Reihen');
      else if(f.id==='product' && c?.table===false)detail+=' · eigene Bereiche';
      else if(f.id==='product' && m!=='mixedMal')detail+=' · alle Reihen';
    }
    let limits='Bis '+max;
    if(c?.resultRule==='fixed')limits+=' · Ergebnis '+c.resultValue;
    else if(c?.resultRule==='range')limits+=' · Ergebnis '+c.resultMin+'–'+c.resultMax;
    else if(c?.resultRule==='max' && String(c.resultValue)!==String(max))limits+=' · Ergebnis bis '+c.resultValue;
    if(!['pyramid','grapes'].includes(f.id))limits+=' · '+query;
    return [detail,limits];
  }
  function renderTiles() {
    const list = $('viewSelectPopupList'); list.replaceChildren();
    let extras = false;
    for (const f of families) {
      if (f.small && !extras) { list.append(el('div','Weitere Übungen','selectPopupGroup')); extras = true; }
      const m = last(f), s = m===mode()?{...snapshot(),positionConfig:$('positionConfig').value}:loadModeSettings(m) || {};
      const tile = el('div', null, 'position-tile' + (f.modes.includes(mode()) ? ' selected' : '') + (f.small ? ' small' : ''));
      tile.dataset.family = f.id;
      const select = button('', () => pick(m, false),f.modes.includes(mode())); select.className = 'position-tile-pick';
      const [detail,limits]=tileSummary(f,m,s);
      select.append(el('strong',f.title),el('span',detail,'position-tile-detail'),el('span',limits,'position-tile-limits'));
      const gear = button('⚙', () => pick(m, true)); gear.className = 'position-tile-gear';
      gear.setAttribute('aria-label', 'Einstellungen: ' + f.title);
      gear.setAttribute('aria-haspopup','dialog');gear.setAttribute('aria-controls','tileSettingsDialog');
      tile.append(select, gear); list.append(tile);
    }
  }
  function openSettings() {
    quietKeyboard();
    if (!dialog.open) { anchor.after(dialog); dialog.querySelector('.position-dialog-body').append($('settingsDetails')); $('settingsDetails').open = true; refresh(); dialog.showModal(); syncNativeSettingsDialog(); }
  }
  function syncNativeSettingsDialog() {
    const bridge = typeof getAndroidBridge === 'function' ? getAndroidBridge() : null;
    if (typeof bridge?.setSettingsDialogOpen === 'function') bridge.setSettingsDialogOpen(dialog.open);
  }
  function finish(practice) {
    if (practice && supported.has(mode())) {
      try { B.generate(config()); } catch(e) { message(e.message); return; }
    }
    saveModeSettings(mode());
    dialog.close(); syncNativeSettingsDialog(); restoring = true;
    $('settingsDetails').open = false; anchor.after($('settingsDetails')); restoring = false;
    if (practice) { initGame(true); focusFirstTaskInput(true); }
  }
  function message(text) {
    const target = $('positionMessage'); if (!target) return;
    target.textContent = text || ''; target.hidden = !text;
    $('positionPractice').disabled = !!text;
  }
  function syncQuickMaxButtons() {
    const current = String($('maxWert')?.value || '');
    document.querySelectorAll('.position-quick-max button').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.dataset.max === current ? 'true' : 'false');
    });
  }
  function ensureMaxAtLeast(targetMax) {
    const elMax = $('maxWert');
    if (!elMax) return;
    const cur = Number(elMax.value || 0);
    if (cur >= targetMax) return;
    const next = targetMax <= 100 ? 100 : targetMax <= 1000 ? 1000 : 10000;
    elMax.value = String(next);
    if (draft) { draft.max = next; draft.intermediateMax = next; }
    if (typeof updateViewSelectLabels === 'function') updateViewSelectLabels();
    syncQuickMaxButtons();
  }
  function commit(redraw = true) {
    $('positionConfig').value = JSON.stringify(draft);
    try { appStorage.setItem(modeSettingsKey(mode()), JSON.stringify({...snapshot(), positionConfig:$('positionConfig').value})); }
    catch (_) { message('Die Einstellungen konnten nicht gespeichert werden. Bitte Speicherplatz prüfen.'); return; }
    if (redraw) refresh();
    else {
      const c = config(), errors = B.validate(c);
      for (const n of c.numbers) {
        const b = Array.from(document.querySelectorAll('.position-slot')).find(e=>e.dataset.slot===n.id)?.querySelector('.position-box');
        if(b)b.textContent=B.describeSlot ? B.describeSlot(n) : (n.kind==='fixed'?String(n.value):n.min+'–'+n.max);
      }
      showErrors(errors);
    }
  }
  function setGap(slot, checked) {
    if (slot === 'result') draft.resultQuery = checked; else slot.query = checked;
    $('taskFormat').value = 'positions'; draft.format = 'gap'; commit();
  }
  function checkbox(label, checked, action, disabled = false) {
    const wrap = el('label', null, 'position-check'), c = document.createElement('input');
    c.type = 'checkbox'; c.checked = checked; c.disabled = disabled; c.dataset.mgGlobal = '1';
    c.onclick = e => e.stopPropagation();
    c.onchange = () => action(c.checked); wrap.append(c, document.createTextNode(label)); return wrap;
  }
  function numberInput(label, value, action) {
    const wrap = el('label',label), input = document.createElement('input');
    input.type = 'number'; input.inputMode = 'numeric'; input.min = '0'; input.max = String(B.MAX_LIMIT || 10000); input.value = value ?? '';
    input.dataset.mgGlobal = '1'; input.setAttribute('aria-label', label);
    input.oninput = () => { action(input.value === '' ? null : Number(input.value)); commit(false); };
    input.onchange = () => commit(false); wrap.append(input); return wrap;
  }
  function resize(count, preserveMixed = false) {
    const maxCount = ['plus','minus','mix'].includes(mode()) ? 4 : 10;
    count = Math.max(2, Math.min(maxCount, count));
    const allowed = draft.operators.at(-1)?.allowed || ['plus'];
    while (draft.numbers.length < count) {
      draft.numbers.push(B.numberSlot('n' + cryptoId(),0, Math.min(9,draft.max)));
      draft.operators.push({id:'o'+cryptoId(),allowed:allowed.slice(),query:false});
    }
    draft.numbers.length = count; draft.operators.length = count-1;
    if (mode() === 'chain' && !preserveMixed) $('chainLength').value = String(count);
    if (['plus','minus','mix'].includes(mode()) && $('operandCount')) {
      $('operandCount').value = count === 3 ? '3' : '2';
      if (typeof updateOperandDigitsVisibility === 'function') updateOperandDigitsVisibility();
    }
    selected = null; commit();
  }
  const cryptoId = () => Math.random().toString(36).slice(2,10);

  function loadCustomPresets() {
    try {
      const raw = appStorage.getItem(CUSTOM_PRESETS_KEY);
      const list = JSON.parse(raw || '[]');
      return Array.isArray(list) ? list.filter(x => x && typeof x.id === 'string' && typeof x.mode === 'string') : [];
    } catch (_) { return []; }
  }
  function saveCustomPresets(list) {
    appStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(list.slice(0, 24)));
  }
  function saveCurrentAsCustomPreset(rawName) {
    const cur = config();
    const errs = B.validate(cur);
    if (errs.length) { message(errs[0].message); return; }
    const cleanName = String(rawName || '').trim().slice(0, 40) ||
      (family().title + ' · bis ' + cur.max + ' (' + B.label(cur) + ')');
    const snap = snapshot();
    const entry = {
      id: 'cp_' + Date.now().toString(36) + '_' + cryptoId().slice(0, 4),
      name: cleanName,
      mode: mode(),
      maxWert: snap.maxWert,
      rowTrain: snap.rowTrain,
      mulProfile: snap.mulProfile,
      difficulty: snap.difficulty,
      taskFormat: snap.taskFormat,
      operandCount: snap.operandCount,
      chainLength: snap.chainLength,
      chainOps: snap.chainOps,
      chainPattern: snap.chainPattern,
      positionConfig: JSON.stringify(cur),
      savedAt: Date.now()
    };
    const list = loadCustomPresets();
    list.unshift(entry);
    saveCustomPresets(list);
    customStatusNote = 'Vorlage „' + cleanName + '“ gespeichert.';
    refresh();
  }
  function applySavedCustomPreset(entry) {
    if (!entry) return;
    let parsed;
    try { parsed = JSON.parse(entry.positionConfig); } catch (_) { message('Gespeicherte Vorlage ist ungültig.'); return; }
    restoring = true;
    if (mode() !== entry.mode) { $('viewSelect').value = entry.mode; wechselAnsicht(false); }
    if (entry.maxWert && $('maxWert')) $('maxWert').value = entry.maxWert;
    if (entry.mulProfile && $('mulProfile')) $('mulProfile').value = entry.mulProfile;
    if (entry.rowTrain && $('rowTrain')) {
      $('rowTrain').value = entry.rowTrain;
      if (typeof syncRowChipsFromValue === 'function') syncRowChipsFromValue(entry.rowTrain);
    }
    if (entry.difficulty && $('difficulty')) {
      const ok = [...$('difficulty').options].some(o => o.value === entry.difficulty);
      if (ok) $('difficulty').value = entry.difficulty;
    }
    if (entry.taskFormat && $('taskFormat')) $('taskFormat').value = entry.taskFormat;
    if (entry.operandCount && $('operandCount')) {
      $('operandCount').value = entry.operandCount;
      if (typeof updateOperandDigitsVisibility === 'function') updateOperandDigitsVisibility();
    }
    if (entry.mode === 'chain') {
      if (entry.chainLength && $('chainLength')) $('chainLength').value = entry.chainLength;
      if (entry.chainPattern && $('chainPattern')) $('chainPattern').value = entry.chainPattern;
      if (entry.chainOps && $('chainOps')) {
        $('chainOps').value = entry.chainOps;
        if (typeof syncChainOps === 'function') syncChainOps();
      }
    }
    $('positionConfig').value = JSON.stringify(parsed);
    restoring = false;
    saveModeSettings(entry.mode);
    updateViewSelectLabels(); updateControlsVisibility(); updateSettingsSummary();
    selected = null; templatesOpen = false;
    customStatusNote = 'Vorlage „' + entry.name + '“ geladen.';
    refresh();
  }
  function applyTemplate(id) {
    const built = B.buildTemplate(id);
    restoring = true;
    if (mode() !== built.mode) { $('viewSelect').value = built.mode; wechselAnsicht(false); }
    $('maxWert').value = built.maxWert;
    if ($('mulProfile')) $('mulProfile').value = built.mulProfile;
    if ($('rowTrain')) {
      $('rowTrain').value = built.rowTrain;
      if (typeof syncRowChipsFromValue === 'function') syncRowChipsFromValue(built.rowTrain);
    }
    if ($('difficulty')) {
      const ok = [...$('difficulty').options].some(o => o.value === built.difficulty);
      $('difficulty').value = ok ? built.difficulty : 'standard';
    }
    if ($('taskFormat')) $('taskFormat').value = built.taskFormat;
    if (built.template.operandCount && $('operandCount')) {
      $('operandCount').value = built.template.operandCount;
      if (typeof updateOperandDigitsVisibility === 'function') updateOperandDigitsVisibility();
    }
    if (built.mode === 'chain') {
      if (built.template.chainLength && $('chainLength')) $('chainLength').value = built.template.chainLength;
      if (built.template.chainPattern && $('chainPattern')) $('chainPattern').value = built.template.chainPattern;
      if (built.template.chainOps && $('chainOps')) {
        $('chainOps').value = built.template.chainOps;
        if (typeof syncChainOps === 'function') syncChainOps();
      }
    }
    $('positionConfig').value = JSON.stringify(built.config);
    restoring = false;
    saveModeSettings(built.mode);
    updateViewSelectLabels(); updateControlsVisibility(); updateSettingsSummary();
    selected = null; templatesOpen = false;
    customStatusNote = 'Vorlage „' + built.template.title + '“ geladen.';
    refresh();
  }
  function renderTemplatesSection(host) {
    if (!Array.isArray(B.TEMPLATES)) return;
    if (!templateTab) templateTab = ['1','2','3','4'].includes(String(activeGrade)) ? String(activeGrade) : '3';
    const box = document.createElement('details');
    box.id = 'positionTemplates'; box.className = 'position-templates';
    box.open = templatesOpen;
    box.addEventListener('toggle', () => { templatesOpen = box.open; });
    const sum = el('summary', '⚡ Schnellvorlagen & Eigene Vorlagen');
    box.append(sum);
    const body = el('div', null, 'position-templates-body');
    const tabs = el('div', null, 'position-template-tabs');
    for (const [id, label] of [['3','Kl. 3'],['4','Kl. 4'],['1','Kl. 1'],['2','Kl. 2'],['custom','Eigene']]) {
      tabs.append(button(label, () => { templateTab = id; templatesOpen = true; refresh(); }, templateTab === id));
    }
    body.append(tabs);
    if (templateTab === 'custom') {
      const saveRow = el('div', null, 'position-custom-save');
      const nameInput = document.createElement('input');
      nameInput.type = 'text'; nameInput.id = 'customPresetName';
      nameInput.maxLength = 40; nameInput.dataset.mgGlobal = '1';
      nameInput.placeholder = 'Name der Vorlage (optional)';
      nameInput.setAttribute('aria-label', 'Name der Vorlage');
      nameInput.onclick = e => e.stopPropagation();
      const saveBtn = button('Speichern', () => saveCurrentAsCustomPreset(nameInput.value));
      saveBtn.className = 'position-custom-save-btn';
      saveRow.append(nameInput, saveBtn);
      body.append(saveRow);
      const list = loadCustomPresets();
      if (!list.length) {
        body.append(el('p', 'Noch keine eigenen Vorlagen gespeichert. Konfiguriere unten deine Aufgaben und tippe auf „Speichern“.', 'position-summary'));
      } else {
        const grid = el('div', null, 'position-template-grid');
        list.forEach(entry => {
          const item = el('div', null, 'position-custom-item');
          const loadBtn = button('', () => applySavedCustomPreset(entry));
          loadBtn.className = 'position-template-card';
          loadBtn.append(el('strong', entry.name), el('span', (entry.mode || '') + ' · bis ' + (entry.maxWert || '?')));
          const delBtn = button('✕', () => {
            saveCustomPresets(loadCustomPresets().filter(x => x.id !== entry.id));
            customStatusNote = 'Vorlage gelöscht.';
            refresh();
          });
          delBtn.className = 'position-custom-del';
          delBtn.setAttribute('aria-label', 'Vorlage ' + entry.name + ' löschen');
          item.append(loadBtn, delBtn);
          grid.append(item);
        });
        body.append(grid);
      }
    } else {
      const f = family();
      const all = B.TEMPLATES.filter(t => t.grade === templateTab);
      const matching = all.filter(t => t.family === f.id);
      const others = all.filter(t => t.family !== f.id);
      const addCards = (items) => {
        const grid = el('div', null, 'position-template-grid');
        items.forEach(t => {
          const card = button('', () => applyTemplate(t.id));
          card.className = 'position-template-card';
          card.append(el('strong', t.title), el('span', t.subtitle));
          grid.append(card);
        });
        body.append(grid);
      };
      if (matching.length) addCards(matching);
      if (others.length) {
        if (matching.length) body.append(el('small', 'Weitere aus Klasse ' + templateTab, 'position-templates-sub'));
        addCards(others);
      }
    }
    box.append(body);
    host.append(box);
  }
  function copySlotSettings(src, target, hasDivBefore) {
    target.kind = src.kind === 'rows' ? 'range' : src.kind;
    if (target.kind === 'fixed') {
      target.value = src.value;
      target.min = src.value;
      target.max = src.value;
    } else {
      target.min = src.min;
      target.max = src.max;
    }
    target.allowZero = hasDivBefore ? false : src.allowZero;
    if (src.allowOne === false) target.allowOne = false; else delete target.allowOne;
    if (src.step && src.step > 1) target.step = src.step; else delete target.step;
    if (src.parity && src.parity !== 'any') target.parity = src.parity; else delete target.parity;
  }
  function copyToFamilySiblings() {
    const cur = config();
    const errs = B.validate(cur);
    if (errs.length) { message(errs[0].message); return; }
    const f = family();
    const siblings = f.modes.filter(m => m !== mode() && supported.has(m));
    if (!siblings.length) return;
    const snap = snapshot();
    siblings.forEach(sib => {
      const sibBase = B.fromLegacy(sib, snap, activeGrade);
      const next = B.clone(cur);
      next.family = sib;
      next.table = sibBase.table;
      next.square = sibBase.square;
      next.operators = sibBase.operators.slice(0, next.numbers.length - 1);
      while (next.operators.length < next.numbers.length - 1) {
        next.operators.push({ id: 'o' + cryptoId(), allowed: sibBase.operators[0].allowed.slice(), query: false });
      }
      if (sib === 'mixALL') next.operators.forEach(o => { o.allowed = Object.keys(B.symbols); });
      if (sib === 'chain') next.operators.forEach(o => { if (!o.allowed.length) o.allowed = ['plus']; });
      next.numbers.forEach((n, i) => {
        if (i > 0 && next.operators[i - 1]?.allowed?.includes('geteilt')) n.allowZero = false;
      });
      if (['plus', 'minus'].includes(sib)) {
        next.carry = cur.carry;
      }
      const sibSnap = { ...snap };
      if (sib === 'plus') {
        sibSnap.difficulty = cur.carry === 'with' ? 'carry' : cur.carry === 'without' ? 'noCarry' : 'standard';
      } else if (sib === 'minus') {
        sibSnap.difficulty = cur.carry === 'with' ? 'borrow' : cur.carry === 'without' ? 'noBorrow' : 'standard';
      }
      if (['plus', 'minus', 'mix'].includes(sib)) {
        sibSnap.operandCount = next.numbers.length === 3 ? '3' : '2';
      }
      sibSnap.positionConfig = JSON.stringify(next);
      appStorage.setItem(modeSettingsKey(sib, activeGrade), JSON.stringify(sibSnap));
    });
    customStatusNote = 'Einstellungen auf alle ' + siblings.length + ' weiteren Aufgabenarten in „' + f.title + '“ übertragen.';
    refresh();
  }

  function renderEditor() {
    const host = $('positionEditor'); host.replaceChildren();
    if (!supported.has(mode())) { host.hidden = true; return; } host.hidden = false;
    renderTemplatesSection(host);
    try { draft = config(); } catch(e) { host.append(el('p', e.message)); message(e.message); return; }
    if (customStatusNote) host.append(el('p', customStatusNote, 'position-note'));
    host.append(el('h3','Aufbau der Aufgabe'));
    if (mode() === 'chain' || ['plus','minus','mix'].includes(mode())) {
      const maxCount = mode() === 'chain' ? 10 : 4;
      const count = el('div',null,'position-count'); count.append(el('span','Zahlen pro Aufgabe'));
      const minus = button('−',() => resize(draft.numbers.length-1)); minus.disabled = draft.numbers.length <= 2; minus.setAttribute('aria-label','Eine Zahl weniger');
      const plus = button('+',() => resize(draft.numbers.length+1)); plus.disabled = draft.numbers.length >= maxCount; plus.setAttribute('aria-label','Eine Zahl mehr');
      count.append(minus,el('strong',String(draft.numbers.length)),plus); host.append(count);
    }
    if (['mal','geteilt','mixMD'].includes(mode())) {
      const row = el('div',null,'position-buttons');
      row.append(button('Einmaleinsreihen',()=>{draft.table=true;commit();},draft.table),button('Eigene Bereiche',()=>{draft.table=false;commit();},!draft.table)); host.append(row);
    }
    const equation = el('div',null,'position-equation');
    const gapEnabled = draft.format === 'gap';
    const box = (key, title, text, slot) => {
      const group = el('div',null,'position-slot'); group.dataset.slot = key;
      group.append(el('small',title));
      const b = button(text,()=>{selected=selected===key?null:key;refresh();}, selected === key); b.className = 'position-box'; b.setAttribute('aria-label',title+' einstellen'); group.append(b);
      if (slot) group.append(checkbox('Lücke',slot === 'result' ? draft.resultQuery : slot.query, checked=>setGap(slot,checked),!gapEnabled));
      return group;
    };
    draft.numbers.forEach((n,i) => {
      const part = el('div',null,'position-term');
      if (i) {
        const o = draft.operators[i-1];
        const operator = box(o.id,'Zeichen '+i,o.allowed.map(op=>B.symbols[op]).join(' '), null);
        if (o.query) operator.append(el('small','Lücke')); part.append(operator);
      }
      const boxText = B.describeSlot ? B.describeSlot(n) : (n.kind === 'fixed' ? String(n.value) : n.kind === 'rows' ? 'Reihen' : n.min+'–'+n.max);
      part.append(box(n.id,(i+1)+'. Zahl',boxText,n));
      equation.append(part);
    });
    const resBase = draft.resultRule === 'fixed' ? String(draft.resultValue)
      : draft.resultRule === 'range' ? (draft.resultMin + '–' + draft.resultMax)
      : draft.resultRule === 'max' ? 'bis '+draft.resultValue : 'Ergebnis';
    const resLabel = draft.resultStep && draft.resultStep > 1 ? resBase + ' · ' + draft.resultStep + 'er' : resBase;
    const resultPart = el('div',null,'position-term'); resultPart.append(el('span','=','position-equals'),box('result','Ergebnis',resLabel,'result')); equation.append(resultPart); host.append(equation);
    const gaps = draft.numbers.flatMap((n,i)=>n.query?[(i+1)+'. Zahl']:[]);
    if(draft.resultQuery) gaps.push('Ergebnis'); if(draft.operators.some(o=>o.query)) gaps.push('Rechenzeichen');
    host.append(el('p',gapEnabled ? 'Lücke: '+(gaps.join(' oder ') || 'Bitte mindestens eine wählen') : 'Abfrage: '+(draft.format === 'compare' ? 'Vergleichen' : 'Richtig oder falsch'),'position-summary'));

    // Compact rules bar (Zehnerübergang + triviale Aufgaben vermeiden)
    const rules = el('div', null, 'position-rules');
    const hasAddSub = draft.operators.some(o => o.allowed.some(op => op === 'plus' || op === 'minus'));
    if (hasAddSub) {
      const carryRow = el('div', null, 'position-rule-row');
      carryRow.append(el('span', 'Übergang:'));
      for (const [val, lbl] of [['any','Egal'],['without','Ohne'],['with','Mit']]) {
        carryRow.append(button(lbl, () => {
          draft.carry = val;
          if (mode() === 'plus' && $('difficulty')) $('difficulty').value = val === 'with' ? 'carry' : val === 'without' ? 'noCarry' : 'standard';
          if (mode() === 'minus' && $('difficulty')) $('difficulty').value = val === 'with' ? 'borrow' : val === 'without' ? 'noBorrow' : 'standard';
          commit();
        }, (draft.carry || 'any') === val));
      }
      rules.append(carryRow);
    }
    rules.append(checkbox('Einfache ×0/×1/÷1/+0 vermeiden', !!draft.avoidTrivial, v => {
      if (v) draft.avoidTrivial = true; else delete draft.avoidTrivial;
      commit();
    }));
    host.append(rules);

    // Compact multi-config helper actions
    const actions = el('div', null, 'position-actions');
    if (draft.numbers.length === 2 && !draft.table) {
      actions.append(button('1. ↔ 2. Zahl', () => {
        const a = B.clone(draft.numbers[0]), b = B.clone(draft.numbers[1]);
        const id0 = draft.numbers[0].id, id1 = draft.numbers[1].id, q0 = draft.numbers[0].query, q1 = draft.numbers[1].query;
        draft.numbers[0] = { ...b, id: id0, query: q0 };
        draft.numbers[1] = { ...a, id: id1, query: q1 };
        if (draft.operators[0]?.allowed?.includes('geteilt')) draft.numbers[1].allowZero = false;
        customStatusNote = '1. und 2. Zahl getauscht.';
        commit();
      }));
    }
    if (draft.numbers.length >= 2 && !draft.table) {
      actions.append(button('1. Zahl auf alle', () => {
        const src = draft.numbers[0];
        for (let i = 1; i < draft.numbers.length; i++) {
          const hasDiv = draft.operators[i - 1]?.allowed?.includes('geteilt');
          copySlotSettings(src, draft.numbers[i], hasDiv);
        }
        customStatusNote = 'Einstellungen der 1. Zahl für alle Kästchen übernommen.';
        commit();
      }));
    }
    if (family().modes.filter(m => m !== mode() && supported.has(m)).length > 0) {
      actions.append(button('Auf Gruppe kopieren', copyToFamilySiblings));
    }
    if (actions.children.length) host.append(actions);

    if (selected) renderSlot(host);
    const previewButton = button('5 Beispielaufgaben', () => {
      const list = el('div',null,'position-examples');
      try {
        const samples = [];
        const seenExpr = new Set();
        for (let k = 0; k < 20 && samples.length < 5; k++) {
          const t = B.generate(config());
          if (!seenExpr.has(t.expression) || k >= 15) {
            seenExpr.add(t.expression);
            samples.push(t);
          }
        }
        samples.forEach(t=>list.append(el('p',t.expression)));
        message('');
      }
      catch(e) { list.textContent = e.message; message(e.message); }
      $('positionExamples')?.remove(); list.id='positionExamples'; host.append(list);
    }); host.append(previewButton);
    showErrors(B.validate(draft));
    applyVisibility();
    syncQuickMaxButtons();
  }
  function showErrors(errors) {
    message([...new Set(errors.map(e=>e.message))].join(' '));
    document.querySelectorAll('.position-slot').forEach(slot=>{
      const invalid=errors.some(e=>e.field===slot.dataset.slot || (slot.dataset.slot==='result'&&e.field==='query'));
      slot.querySelector('button').setAttribute('aria-invalid',String(invalid));
    });
  }
  function renderSlot(host) {
    const panel = el('section',null,'position-detail');
    if (selected === 'result') {
      panel.append(el('h4','Ergebnis einstellen'));
      const choices = [['auto','Aus der Rechnung berechnen'],['max','Höchstens'],['fixed','Genau'],['range','Bereich (Von–Bis)']];
      const ruleBtns = el('div', null, 'position-buttons');
      choices.forEach(([value,label])=>ruleBtns.append(button(label,()=>{
        draft.resultRule=value;
        if (value === 'range') { draft.resultMin ??= 0; draft.resultMax ??= draft.max; }
        else draft.resultValue??=draft.max;
        commit();
      },(draft.resultRule||'auto')===value)));
      panel.append(ruleBtns);
      if (draft.resultRule === 'range') {
        const inputs = el('div', null, 'position-inputs');
        inputs.append(
          numberInput('Von', draft.resultMin ?? 0, v => draft.resultMin = v),
          numberInput('Bis', draft.resultMax ?? draft.max, v => draft.resultMax = v)
        );
        panel.append(inputs);
      } else if (draft.resultRule && draft.resultRule !== 'auto') {
        panel.append(numberInput('Ergebnis',draft.resultValue,v=>draft.resultValue=v));
      }
      const stepGroup = el('div', null, 'position-detail-group');
      stepGroup.append(el('small', 'Ergebnis-Schrittweite'));
      const stepRow = el('div', null, 'position-buttons');
      for (const [step, lbl] of [[1,'Egal'],[10,'Glatte 10er'],[100,'Glatte 100er']]) {
        stepRow.append(button(lbl, () => {
          if (step === 1) delete draft.resultStep; else draft.resultStep = step;
          commit();
        }, (draft.resultStep || 1) === step));
      }
      stepGroup.append(stepRow);
      panel.append(stepGroup);
    } else {
      const i = draft.numbers.findIndex(n=>n.id===selected), n = draft.numbers[i];
      if (n) {
        panel.append(el('h4',(i+1)+'. Zahl einstellen'));
        const choices=el('div',null,'position-buttons');
        for(const [min,max] of [[0,9],[1,9],[10,99]]) choices.append(button(min+'–'+max,()=>{
          Object.assign(n,{kind:'range',min,max,allowZero:min===0});
          delete n.step; delete n.parity; delete n.allowOne;
          commit();
        },n.kind==='range'&&n.min===min&&n.max===max&&!n.step&&!n.parity));
        choices.append(button('Feste Zahl',()=>{n.kind='fixed';n.value=n.min;commit();},n.kind==='fixed'));
        choices.append(button('Eigener Bereich',()=>{n.kind='range';commit();},n.kind==='range'));
        if(['chain','mixALL'].includes(mode()))choices.append(button('Aus Reihen',()=>{n.kind='rows';n.min=1;n.max=10;n.allowZero=false;commit();},n.kind==='rows'));
        panel.append(choices);

        const quick34 = el('div', null, 'position-buttons position-quick-ranges');
        const presets34 = [
          ['2–9', {min:2,max:9,step:1,allowZero:false}],
          ['100–999', {min:100,max:999,step:1,allowZero:false}],
          ['10er (10–90)', {min:10,max:90,step:10,allowZero:false}],
          ['10er (10–990)', {min:10,max:990,step:10,allowZero:false}],
          ['100er (100–900)', {min:100,max:900,step:100,allowZero:false}]
        ];
        presets34.forEach(([lbl, spec]) => {
          quick34.append(button(lbl, () => {
            ensureMaxAtLeast(spec.max);
            Object.assign(n, { kind: 'range', min: spec.min, max: spec.max, allowZero: spec.allowZero });
            if (spec.step > 1) n.step = spec.step; else delete n.step;
            delete n.parity; delete n.allowOne;
            commit();
          }, n.kind === 'range' && n.min === spec.min && n.max === spec.max && (n.step || 1) === spec.step));
        });
        panel.append(quick34);

        const inputs=el('div',null,'position-inputs');
        if(n.kind==='fixed')inputs.append(numberInput('Zahl',n.value,v=>n.value=v));
        else inputs.append(numberInput('Von',n.min,v=>{n.min=v;n.allowZero=v===0;}),numberInput('Bis',n.max,v=>n.max=v));
        panel.append(inputs);

        const checks = el('div', null, 'position-checks-row');
        checks.append(
          checkbox('Null erlauben', n.allowZero, v=>{n.allowZero=v;commit();}),
          checkbox('Eins erlauben', n.allowOne !== false, v=>{if (v) delete n.allowOne; else n.allowOne = false; commit();})
        );
        panel.append(checks);

        if (n.kind !== 'fixed') {
          const stepGroup = el('div', null, 'position-detail-group');
          stepGroup.append(el('small', 'Schrittweite'));
          const stepRow = el('div', null, 'position-buttons');
          for (const step of [1, 5, 10, 50, 100]) {
            stepRow.append(button(step === 1 ? '1er (alle)' : step + 'er', () => {
              if (step === 1) delete n.step; else n.step = step;
              commit();
            }, (n.step || 1) === step));
          }
          stepGroup.append(stepRow);
          panel.append(stepGroup);

          const parityGroup = el('div', null, 'position-detail-group');
          parityGroup.append(el('small', 'Zahlenart'));
          const parityRow = el('div', null, 'position-buttons');
          for (const [val, lbl] of [['any','Alle'],['even','Gerade'],['odd','Ungerade']]) {
            parityRow.append(button(lbl, () => {
              if (val === 'any') delete n.parity; else n.parity = val;
              commit();
            }, (n.parity || 'any') === val));
          }
          parityGroup.append(parityRow);
          panel.append(parityGroup);
        }

        if(mode()==='chain'&&draft.numbers.length>2)panel.append(button('Dieses Rechenglied entfernen',()=>{
          draft.numbers.splice(i,1); draft.operators.splice(i===0?0:i-1,1); if($('chainLength').value!=='mixed')$('chainLength').value=String(draft.numbers.length);selected=null;commit();
        }));
        if(mode()==='chain'&&draft.numbers.length<10)panel.append(button('Rechenglied dahinter einfügen',()=>{
          draft.numbers.splice(i+1,0,B.numberSlot('n'+cryptoId(),1,9));draft.operators.splice(i,0,{id:'o'+cryptoId(),allowed:['plus'],query:false});if($('chainLength').value!=='mixed')$('chainLength').value=String(draft.numbers.length);commit();
        }));
      } else {
        const o=draft.operators.find(o=>o.id===selected); if(!o)return;
        panel.append(el('h4','Erlaubte Rechenzeichen'));
        const options=el('div',null,'position-buttons');
        const allowed=['chain','mixALL'].includes(mode())?Object.keys(B.symbols):B.fromLegacy(mode(),snapshot(),activeGrade).operators.flatMap(o=>o.allowed);
        for(const [op,symbol] of Object.entries(B.symbols).filter(([op])=>allowed.includes(op)))options.append(button(symbol,()=>{
          if(o.allowed.includes(op)){if(o.allowed.length===1)return;o.allowed=o.allowed.filter(x=>x!==op);}else o.allowed.push(op);
          commit();
        },o.allowed.includes(op)));
        panel.append(options,checkbox('Dieses Zeichen darf fehlen',!!o.query,v=>{o.query=v;$('taskFormat').value='positions';commit();}));
        if(new Set(allowed).size===1)panel.append(el('small','Für mehrere Rechenarten oben die gemischte Aufgabenart wählen.'));
        if(draft.table)panel.append(el('small','Reihentraining verwendet Mal und Geteilt. Für Plus/Minus bitte „Eigene Bereiche“ wählen.'));
      }
    }
    host.append(panel);
  }
  function applyVisibility() {
    const custom = supported.has(mode());
    for(const id of ['onesOnlyGroup','operandCountGroup']) if(custom) $(id).style.display='none';
    if(mode()==='chain') { $('chainGroup').style.display=''; $('chainGroup').querySelector('.chain-options').hidden=true; $('chainGroup').querySelector('label').hidden=true; }
    if(['mal','geteilt','mixMD'].includes(mode())) {
      $('rowGroup').style.display=draft?.table?'':'none'; $('mulProfileGroup').style.display=draft?.table?'':'none';
    }
    if(['chain','mixALL'].includes(mode()) && usesCustom(mode())){
      const rows=draft.numbers.some(n=>n.kind==='rows');
      $('rowGroup').style.display=rows?'':'none';$('mulProfileGroup').style.display=rows?'':'none';
    }
  }
  function refresh() {
    if (!$('tileFamilyOptions')) return;
    const f=family(); appStorage.setItem('mathTileLast:'+f.id,mode());
    if($('positionDialogTitle'))$('positionDialogTitle').textContent=f.title;
    if($('positionLegacyOptions'))$('positionLegacyOptions').open=!supported.has(mode());
    const host=$('tileFamilyOptions');host.replaceChildren();
    f.modes.forEach((m,i)=>host.append(button(f.labels[i],()=>pick(m,true),m===mode())));
    message(''); renderEditor();
  }
  function init() {
    anchor = document.createComment('original exercise selector'); $('settingsDetails').before(anchor);
    dialog = document.createElement('dialog');dialog.id='tileSettingsDialog';dialog.setAttribute('aria-labelledby','positionDialogTitle');
    dialog.innerHTML='<header><h2 id="positionDialogTitle"></h2><button type="button" aria-label="Einstellungen schließen" data-close>×</button></header><div class="position-dialog-body"></div><footer><p id="positionMessage" role="alert" hidden></p><button type="button" id="positionPractice">Üben</button></footer>';
    $('grundschulePanel').append(dialog);
    const maxInput = $('maxWert');
    if (maxInput && !$('positionQuickMax')) {
      const quickMax = el('div', null, 'position-quick-max');
      quickMax.id = 'positionQuickMax';
      for (const v of [20, 100, 200, 1000, 10000]) {
        const b = button(String(v), () => {
          maxInput.value = String(v);
          maxInput.dispatchEvent(new Event('change', { bubbles: true }));
          refresh();
        }, maxInput.value === String(v));
        b.dataset.max = String(v);
        quickMax.append(b);
      }
      maxInput.after(quickMax);
    }
    const more=document.createElement('details');more.id='positionLegacyOptions';
    more.innerHTML='<summary>Weitere Einstellungen</summary><div class="position-legacy-body"></div>';
    const keep=new Set(['positionConfig','tileFamilyOptions','positionEditor','maxValueGroup','rowGroup']);
    for(const child of Array.from($('controlsArea').children))if(!keep.has(child.id))more.lastElementChild.append(child);
    $('controlsArea').append(more);
    dialog.querySelector('[data-close]').onclick=()=>finish(false);$('positionPractice').onclick=()=>finish(true);
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
    dialog.addEventListener('close',syncNativeSettingsDialog);
    const originalClose=window.closeSettings; window.closeSettings=function(focus=true){if(dialog.open){finish(focus);return;}originalClose(focus);};
    const originalApply=window.applyModeSettings;window.applyModeSettings=function(m){originalApply(m);if(!restoring)refresh();};
    window.renderViewSelectPopup=renderTiles;
    const originalOpen=window.openViewSelectPopup;window.openViewSelectPopup=function(e){quietKeyboard();originalOpen(e);};
    // Existing listeners captured the original function before this module loaded.
    $('viewSelectOverlay').addEventListener('click',quietKeyboard,true);
    const summary=$('settingsDetails').querySelector('summary');
    summary.addEventListener('click',e=>{if(!dialog.open){e.preventDefault();if(!e.target.closest('#viewSelectOverlay'))openViewSelectPopup(e);}});
    summary.addEventListener('keydown',e=>{if(!dialog.open&&['Enter',' '].includes(e.key)&&e.target===summary){e.preventDefault();openViewSelectPopup(e);}});
    const option = document.createElement('option');option.value='positions';option.textContent='Lücken aus den Kästchen';$('taskFormat').append(option);
    $('controlsArea').addEventListener('change',e=>{
      if(e.target.closest('#positionEditor'))return;
      if(!supported.has(mode()))return;
      if(e.target.id==='taskFormat'&&usesCustom(mode())) {
        draft=config();const f=e.target.value;
        if(['standard','faktor','operator'].includes(f)){
          draft.resultQuery=f==='standard';draft.numbers.forEach(n=>n.query=f==='faktor');draft.operators.forEach(o=>o.query=f==='operator');commit();
        }
      } else if(e.target.id==='chainLength'&&usesCustom(mode())){draft=config();resize(e.target.value==='mixed'?10:Number(e.target.value),e.target.value==='mixed');}
      else if(e.target.tagName!=='INPUT') refresh();
      else {
        syncQuickMaxButtons();
        const errors=B.validate(config());message(errors.map(x=>x.message).join(' '));
      }
    });
    document.addEventListener('click',e=>{if(e.target.closest('.row-chip'))setTimeout(refresh,0);});
    const reset=window.resetSelectedModeSettings;window.resetSelectedModeSettings=function(){reset();refresh();};
    refresh();
  }
  window.MathePositions={usesCustom,generate,config,refresh,openSettings,families,applyTemplate};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
