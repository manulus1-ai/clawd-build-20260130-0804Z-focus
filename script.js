/* Focus Grove — simple habit tracker with a tiny 14-day heat strip.
   No backend, no build step. Data stays in localStorage.

   Data model:
     state = { version: 1, habits: [{id,name,color,goal,createdAt,checks:{[dateKey]:true}}] }
*/

const $ = (sel, root=document) => root.querySelector(sel);

const STORAGE_KEY = 'focusGrove.v1';

const ui = {
  todayLabel: $('#todayLabel'),
  todayStats: $('#todayStats'),
  addBtn: $('#addBtn'),
  addForm: $('#addForm'),
  cancelAdd: $('#cancelAdd'),
  nameInput: $('#nameInput'),
  colorInput: $('#colorInput'),
  goalSelect: $('#goalSelect'),
  habitList: $('#habitList'),
  empty: $('#empty'),
  weekValue: $('#weekValue'),
  weekHint: $('#weekHint'),
  streakValue: $('#streakValue'),
  streakHint: $('#streakHint'),
  microcopy: $('#microcopy'),
  exportBtn: $('#exportBtn'),
  importInput: $('#importInput'),
  confirmDialog: $('#confirmDialog'),
};

function dateKey(d = new Date()){
  const z = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  return z.toISOString().slice(0,10);
}

function addDays(key, delta){
  const d = new Date(key+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+delta);
  return d.toISOString().slice(0,10);
}

function startOfWeekKey(d=new Date()){
  // Monday-start week
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = tmp.getUTCDay(); // 0 Sun .. 6 Sat
  const diff = (day === 0 ? -6 : 1 - day);
  tmp.setUTCDate(tmp.getUTCDate()+diff);
  return tmp.toISOString().slice(0,10);
}

function humanToday(){
  const d = new Date();
  return d.toLocaleDateString(undefined, { weekday:'short', month:'short', day:'numeric' });
}

function uid(){
  return Math.random().toString(16).slice(2) + '-' + Date.now().toString(16);
}

function load(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return { version: 1, habits: [] };
    const parsed = JSON.parse(raw);
    if(!parsed || !Array.isArray(parsed.habits)) return { version: 1, habits: [] };
    return parsed;
  }catch{
    return { version: 1, habits: [] };
  }
}

function save(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = load();

function shouldCountForDate(habit, key){
  const d = new Date(key+'T00:00:00Z');
  const dow = d.getUTCDay(); // 0 Sun..6 Sat
  if(habit.goal === 'daily') return true;
  if(habit.goal === 'weekday') return dow >= 1 && dow <= 5;
  if(habit.goal === 'weekly') return true;
  return true;
}

function weeklyBucketKey(key){
  const d = new Date(key+'T00:00:00Z');
  return startOfWeekKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())));
}

function isDoneOn(habit, key){
  if(!habit.checks) habit.checks = {};
  if(habit.goal === 'weekly'){
    const wk = weeklyBucketKey(key);
    for(let i=0;i<7;i++){
      const k = addDays(wk, i);
      if(habit.checks[k]) return true;
    }
    return false;
  }
  return !!habit.checks[key];
}

function toggleDone(habit, key){
  if(!habit.checks) habit.checks = {};
  if(habit.goal === 'weekly'){
    // Toggle week: clear all checks in the week, or add this date.
    const wk = weeklyBucketKey(key);
    let any = false;
    for(let i=0;i<7;i++) if(habit.checks[addDays(wk,i)]) any = true;
    if(any){
      for(let i=0;i<7;i++) delete habit.checks[addDays(wk,i)];
    }else{
      habit.checks[key] = true;
    }
  }else{
    if(habit.checks[key]) delete habit.checks[key];
    else habit.checks[key] = true;
  }
}

function computeBestStreak(habit){
  if(habit.goal === 'weekly') return 0;

  // Evaluate over last 365 days.
  const end = dateKey(new Date());
  const start = addDays(end, -365);

  let best = 0;
  let cur = 0;

  for(let k=start; k<=end; k=addDays(k,1)){
    if(!shouldCountForDate(habit,k)) continue;

    const done = !!habit.checks?.[k];
    if(done){
      cur += 1;
      best = Math.max(best, cur);
    }else{
      cur = 0;
    }
  }

  return best;
}

function totalChecksThisWeek(){
  const wk = startOfWeekKey();
  let total = 0;
  for(const h of state.habits){
    for(let i=0;i<7;i++){
      const k = addDays(wk, i);
      if(isDoneOn(h,k) && shouldCountForDate(h,k)) total += 1;
    }
  }
  return total;
}

function reorder(id, delta){
  const idx = state.habits.findIndex(h => h.id === id);
  if(idx === -1) return;
  const next = idx + delta;
  if(next < 0 || next >= state.habits.length) return;
  const [item] = state.habits.splice(idx, 1);
  state.habits.splice(next, 0, item);
  save();
  render();
}

function render(){
  ui.todayLabel.textContent = humanToday();

  ui.habitList.innerHTML = '';
  ui.empty.hidden = state.habits.length !== 0;

  const today = dateKey();

  let doneToday = 0;
  let eligibleToday = 0;

  state.habits.forEach((habit, index) => {
    const eligible = shouldCountForDate(habit, today);
    if(eligible) eligibleToday++;
    if(eligible && isDoneOn(habit, today)) doneToday++;

    const li = document.createElement('li');
    li.className = 'habit';
    li.dataset.id = habit.id;

    const check = document.createElement('button');
    check.className = 'habit__check';
    check.type = 'button';
    check.dataset.done = String(isDoneOn(habit, today));
    check.setAttribute('aria-label', isDoneOn(habit, today) ? `Mark “${habit.name}” as not done today` : `Mark “${habit.name}” as done today`);
    check.innerHTML = isDoneOn(habit, today) ? '✓' : '';
    check.addEventListener('click', () => {
      toggleDone(habit, today);
      save();
      render();
    });

    const main = document.createElement('div');

    const name = document.createElement('div');
    name.className = 'habit__name';
    name.textContent = habit.name;
    name.tabIndex = 0;
    name.title = 'Click to rename';
    name.addEventListener('click', () => beginRename(name, habit));
    name.addEventListener('keydown', (e) => {
      if(e.key === 'Enter' || e.key === 'F2'){
        e.preventDefault();
        beginRename(name, habit);
      }
    });

    const meta = document.createElement('div');
    meta.className = 'habit__meta';

    const streak = computeBestStreak(habit);
    const goalLabel = habit.goal === 'daily' ? 'Daily' : habit.goal === 'weekday' ? 'Weekdays' : 'Weekly';
    meta.textContent = habit.goal === 'weekly'
      ? `${goalLabel} • done once per week`
      : `${goalLabel} • best streak ${streak} day${streak===1?'':'s'}`;

    main.append(name, meta);

    const right = document.createElement('div');
    right.className = 'habit__right';

    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.innerHTML = `<span class="dot" style="background:${habit.color}"></span><span>${goalLabel}</span>`;

    const up = document.createElement('button');
    up.className = 'iconbtn';
    up.type = 'button';
    up.title = 'Move up';
    up.setAttribute('aria-label', `Move “${habit.name}” up`);
    up.textContent = '↑';
    up.disabled = index === 0;
    up.addEventListener('click', () => reorder(habit.id, -1));

    const down = document.createElement('button');
    down.className = 'iconbtn';
    down.type = 'button';
    down.title = 'Move down';
    down.setAttribute('aria-label', `Move “${habit.name}” down`);
    down.textContent = '↓';
    down.disabled = index === state.habits.length - 1;
    down.addEventListener('click', () => reorder(habit.id, +1));

    const del = document.createElement('button');
    del.className = 'iconbtn';
    del.type = 'button';
    del.title = 'Delete habit';
    del.setAttribute('aria-label', `Delete habit “${habit.name}”`);
    del.textContent = '🗑';
    del.addEventListener('click', async () => {
      const ok = await confirmDelete(habit.name);
      if(!ok) return;
      state.habits = state.habits.filter(h => h.id !== habit.id);
      save();
      render();
    });

    right.append(badge, up, down, del);

    li.append(check, main, right);

    // 14-day heat strip (click to backfill)
    const heat = document.createElement('div');
    heat.className = 'heat';
    heat.setAttribute('aria-label', `Last 14 days for ${habit.name}. Click a square to toggle.`);

    for(let i=13;i>=0;i--){
      const k = addDays(today, -i);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';

      const eligibleCell = shouldCountForDate(habit, k);
      const on = eligibleCell && isDoneOn(habit, k);
      cell.dataset.on = String(on);
      cell.disabled = !eligibleCell;
      cell.title = eligibleCell
        ? `${k}${on ? ' ✓' : ''} (click to toggle)`
        : `${k} (not scheduled)`;

      cell.style.background = on ? `color-mix(in oklab, ${habit.color}, transparent 62%)` : '';
      cell.addEventListener('click', () => {
        toggleDone(habit, k);
        save();
        render();
      });

      heat.append(cell);
    }

    const wrap = document.createElement('div');
    wrap.style.gridColumn = '1 / -1';
    wrap.append(heat);
    li.append(wrap);

    ui.habitList.append(li);
  });

  ui.todayStats.textContent = eligibleToday === 0
    ? 'No eligible habits today.'
    : `${doneToday}/${eligibleToday} checked today`;

  // Insights
  const week = totalChecksThisWeek();
  ui.weekValue.textContent = String(week);
  ui.weekHint.textContent = week === 0
    ? 'No checks yet. Start tiny: one checkbox counts.'
    : 'Checks across all habits since Monday.';

  let best = 0;
  for(const h of state.habits){
    best = Math.max(best, computeBestStreak(h));
  }
  ui.streakValue.textContent = best ? String(best) : '—';
  ui.streakHint.textContent = best
    ? 'Longest consecutive run on a single habit.'
    : 'Streaks appear once you have a few days logged.';

  ui.microcopy.textContent = microLine(doneToday, eligibleToday, state.habits.length);
}

function microLine(doneToday, eligibleToday, habitCount){
  if(habitCount === 0) return 'Add a habit. Then keep it embarrassingly easy for the first week.';
  if(eligibleToday === 0) return 'Today can be a rest day — your grove still counts.';
  if(doneToday === 0) return 'Momentum starts at 1. Pick the easiest box.';
  if(doneToday < eligibleToday) return 'Nice. One more checkbox is a win.';
  return 'All checked. Quit while you’re ahead.';
}

function beginRename(el, habit){
  const input = document.createElement('input');
  input.type = 'text';
  input.value = habit.name;
  input.maxLength = 40;
  input.style.width = '100%';

  el.replaceWith(input);
  input.focus();
  input.select();

  const commit = () => {
    const next = input.value.trim();
    habit.name = next || habit.name;
    save();
    render();
  };

  input.addEventListener('blur', commit, { once: true });
  input.addEventListener('keydown', (e) => {
    if(e.key === 'Enter'){
      e.preventDefault();
      input.blur();
    }
    if(e.key === 'Escape'){
      e.preventDefault();
      render();
    }
  });
}

async function confirmDelete(name){
  $('#confirmTitle').textContent = 'Delete habit?';
  $('#confirmText').textContent = `Delete “${name}” and its history? This can’t be undone.`;
  ui.confirmDialog.showModal();
  const res = await new Promise(resolve => {
    ui.confirmDialog.addEventListener('close', () => resolve(ui.confirmDialog.returnValue), { once: true });
  });
  return res === 'delete';
}

function openAdd(){
  ui.addForm.hidden = false;
  ui.addBtn.disabled = true;
  ui.nameInput.value = '';
  ui.goalSelect.value = 'daily';
  ui.colorInput.value = '#7c5cff';
  ui.nameInput.focus();
}

function closeAdd(){
  ui.addForm.hidden = true;
  ui.addBtn.disabled = false;
  ui.addBtn.focus();
}

ui.addBtn.addEventListener('click', () => {
  if(ui.addForm.hidden) openAdd();
  else closeAdd();
});

ui.cancelAdd.addEventListener('click', closeAdd);

ui.addForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = ui.nameInput.value.trim();
  if(!name){
    ui.nameInput.focus();
    ui.nameInput.setAttribute('aria-invalid','true');
    ui.nameInput.placeholder = 'Give it a name (tiny is fine)';
    return;
  }
  ui.nameInput.removeAttribute('aria-invalid');

  state.habits.unshift({
    id: uid(),
    name,
    color: ui.colorInput.value,
    goal: ui.goalSelect.value,
    createdAt: new Date().toISOString(),
    checks: {},
  });
  save();
  closeAdd();
  render();
});

ui.exportBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `focus-grove-export-${dateKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

ui.importInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if(!file) return;
  try{
    const text = await file.text();
    const parsed = JSON.parse(text);
    if(!parsed || !Array.isArray(parsed.habits)) throw new Error('Invalid file');

    state = {
      version: 1,
      habits: parsed.habits.map(h => ({
        id: String(h.id || uid()),
        name: String(h.name || 'Untitled').slice(0,40),
        color: String(h.color || '#7c5cff'),
        goal: ['daily','weekday','weekly'].includes(h.goal) ? h.goal : 'daily',
        createdAt: h.createdAt || new Date().toISOString(),
        checks: h.checks && typeof h.checks === 'object' ? h.checks : {},
      }))
    };
    save();
    render();
  }catch{
    alert('Could not import that file. It should be a Focus Grove export JSON.');
  }finally{
    ui.importInput.value = '';
  }
});

function seedIfEmpty(){
  if(state.habits.length) return;
  state.habits = [
    { id: uid(), name: 'Drink water', color:'#22c55e', goal:'daily', createdAt: new Date().toISOString(), checks:{} },
    { id: uid(), name: '10 min reading', color:'#7c5cff', goal:'weekday', createdAt: new Date().toISOString(), checks:{} },
    { id: uid(), name: 'Plan the week', color:'#ff4d6d', goal:'weekly', createdAt: new Date().toISOString(), checks:{} },
  ];
  save();
}

seedIfEmpty();
render();

// Keyboard shortcut: N to add
window.addEventListener('keydown', (e) => {
  if(e.target && ['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) return;
  if(e.key.toLowerCase() === 'n'){
    e.preventDefault();
    if(ui.addForm.hidden) openAdd();
  }
});
