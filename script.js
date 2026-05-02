/**
 * QuestLog — The To-Do RPG
 * script.js — Main game logic
 *
 * Sections:
 *  1. Constants & Config
 *  2. State Management
 *  3. XP / Level System
 *  4. Badge System
 *  5. Streak System
 *  6. Task CRUD
 *  7. Render / UI
 *  8. Modal
 *  9. Particles & Effects
 * 10. Sound
 * 11. Drag and Drop
 * 12. Theme Toggle
 * 13. Event Listeners
 * 14. Init
 */

'use strict';

/* ════════════════════════════════════════════════
   1. CONSTANTS & CONFIG
   ════════════════════════════════════════════════ */

const XP_PER_DIFF = { easy: 10, medium: 25, hard: 50 };

// Points needed to reach each level (cumulative from 0)
const LEVEL_THRESHOLDS = [
  0, 100, 250, 500, 850, 1300, 1900, 2700, 3700, 5000, 7000
];

const MAX_LEVEL = LEVEL_THRESHOLDS.length - 1;

// Avatar sprites that change as player levels up
const AVATARS = ['🧙','🧙‍♂️','⚔️🧙','🦸','🦸‍♂️','🧝','🧝‍♂️','🏰','👑','🐉','🌟'];

// Badge definitions
const BADGE_DEFS = [
  { id: 'first_quest',   icon: '🗡', name: 'First Quest',    desc: 'Complete your first task',      check: s => s.totalCompleted >= 1 },
  { id: 'five_quests',   icon: '⚔', name: 'Veteran',         desc: 'Complete 5 tasks',              check: s => s.totalCompleted >= 5 },
  { id: 'ten_quests',    icon: '🛡', name: 'Shield Bearer',   desc: 'Complete 10 tasks',             check: s => s.totalCompleted >= 10 },
  { id: 'twenty_five',   icon: '👑', name: 'Champion',        desc: 'Complete 25 tasks',             check: s => s.totalCompleted >= 25 },
  { id: 'fifty_tasks',   icon: '🐉', name: 'Dragon Slayer',   desc: 'Complete 50 tasks',             check: s => s.totalCompleted >= 50 },
  { id: 'streak_3',      icon: '🔥', name: 'On Fire',         desc: '3-day streak',                  check: s => s.streak >= 3 },
  { id: 'streak_7',      icon: '⚡', name: 'Storm Rider',     desc: '7-day streak',                  check: s => s.streak >= 7 },
  { id: 'hard_task',     icon: '💎', name: 'Diamond Hands',   desc: 'Complete a Hard quest',         check: s => s.hardCompleted >= 1 },
  { id: 'hard_five',     icon: '🌋', name: 'Volcano Heart',   desc: 'Complete 5 Hard quests',        check: s => s.hardCompleted >= 5 },
  { id: 'level5',        icon: '🌙', name: 'Moon Walker',     desc: 'Reach Level 5',                 check: s => s.level >= 5 },
  { id: 'level10',       icon: '🌟', name: 'Legend',          desc: 'Reach Level 10',                check: s => s.level >= 10 },
  { id: 'speed_demon',   icon: '⏱', name: 'Speed Demon',      desc: 'Complete a timed quest in time',check: s => s.timedCompleted >= 1 },
];

/* ════════════════════════════════════════════════
   2. STATE MANAGEMENT
   ════════════════════════════════════════════════ */

/** Load state from localStorage with defaults */
function loadState() {
  try {
    const raw = localStorage.getItem('questlog_state');
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore parse errors */ }

  return {
    tasks: [],
    xp: 0,
    level: 1,
    totalCompleted: 0,
    hardCompleted: 0,
    timedCompleted: 0,
    badges: [],
    streak: 0,
    lastActiveDate: null,
    theme: 'dark',
  };
}

/** Persist state to localStorage */
function saveState() {
  localStorage.setItem('questlog_state', JSON.stringify(state));
}

// Global state object
let state = loadState();

// Edit mode tracking
let editingTaskId = null;
let selectedDiff  = 'easy';
let currentFilter = 'all';

// Active timers: taskId → { remaining, interval }
const activeTimers = {};

/* ════════════════════════════════════════════════
   3. XP / LEVEL SYSTEM
   ════════════════════════════════════════════════ */

/** Award XP and handle level-ups */
function awardXP(amount) {
  state.xp += amount;

  // Check for level-up
  const newLevel = calcLevel(state.xp);
  if (newLevel > state.level) {
    const oldLevel = state.level;
    state.level = newLevel;
    saveState();
    updateSidebarUI();
    showLevelUp(newLevel);
    playSound('levelup');
  } else {
    saveState();
    updateSidebarUI();
  }
}

/** Determine level from total XP */
function calcLevel(xp) {
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= LEVEL_THRESHOLDS[i]) return Math.min(i + 1, MAX_LEVEL);
  }
  return 1;
}

/** XP needed for current level start */
function xpForLevel(lvl) {
  return LEVEL_THRESHOLDS[Math.max(0, lvl - 1)] || 0;
}

/** XP needed for next level */
function xpForNextLevel(lvl) {
  if (lvl >= MAX_LEVEL) return LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1];
  return LEVEL_THRESHOLDS[lvl] || 9999;
}

/* ════════════════════════════════════════════════
   4. BADGE SYSTEM
   ════════════════════════════════════════════════ */

/** Check all badges and award newly earned ones */
function checkBadges() {
  BADGE_DEFS.forEach(badge => {
    if (!state.badges.includes(badge.id) && badge.check(state)) {
      state.badges.push(badge.id);
      saveState();
      showBadgeToast(badge);
      renderBadges();
    }
  });
}

/** Show floating badge achievement toast */
function showBadgeToast(badge) {
  const toast = document.getElementById('badge-toast');
  document.getElementById('badge-toast-icon').textContent  = badge.icon;
  document.getElementById('badge-toast-name').textContent  = badge.name;

  toast.classList.remove('hidden', 'hiding');
  playSound('badge');

  // Auto-dismiss after 3.5 s
  setTimeout(() => {
    toast.classList.add('hiding');
    setTimeout(() => toast.classList.add('hidden'), 350);
  }, 3500);
}

/* ════════════════════════════════════════════════
   5. STREAK SYSTEM
   ════════════════════════════════════════════════ */

/** Update daily streak based on today's date */
function updateStreak() {
  const today     = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();

  if (state.lastActiveDate === today) {
    return; // Already active today
  } else if (state.lastActiveDate === yesterday) {
    state.streak++;   // Continued streak
  } else if (state.lastActiveDate !== null) {
    state.streak = 1; // Streak broken — reset
  } else {
    state.streak = 1; // First time ever
  }

  state.lastActiveDate = today;
  saveState();
  updateSidebarUI();
  checkBadges();
}

/* ════════════════════════════════════════════════
   6. TASK CRUD
   ════════════════════════════════════════════════ */

/** Create a new task object */
function createTask(title, desc, diff, timerMins) {
  return {
    id:         Date.now().toString(36) + Math.random().toString(36).slice(2),
    title:      title.trim(),
    desc:       desc.trim(),
    diff:       diff,
    timerMins:  timerMins ? parseInt(timerMins) : null,
    completed:  false,
    createdAt:  Date.now(),
  };
}

/** Add a task to state */
function addTask(title, desc, diff, timerMins) {
  const task = createTask(title, desc, diff, timerMins);
  state.tasks.unshift(task); // Newest at top
  saveState();
  renderTasks();
  updateSidebarUI();
}

/** Update an existing task */
function updateTask(id, title, desc, diff, timerMins) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;

  // If timer changes, stop any existing timer
  if (activeTimers[id]) {
    clearInterval(activeTimers[id].interval);
    delete activeTimers[id];
  }

  task.title     = title.trim();
  task.desc      = desc.trim();
  task.diff      = diff;
  task.timerMins = timerMins ? parseInt(timerMins) : null;

  saveState();
  renderTasks();
}

/** Mark task as complete and award XP */
function completeTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task || task.completed) return;

  task.completed = true;
  state.totalCompleted++;
  if (task.diff === 'hard') state.hardCompleted++;

  // If task had a running timer and completed in time
  if (task.timerMins && activeTimers[id] && activeTimers[id].remaining > 0) {
    state.timedCompleted++;
    clearInterval(activeTimers[id].interval);
    delete activeTimers[id];
  }

  updateStreak();
  const pts = XP_PER_DIFF[task.diff] || 10;
  awardXP(pts);

  saveState();
  renderTasks();
  checkBadges();
  updateSidebarUI();

  // Visual feedback
  const card = document.querySelector(`.quest-card[data-id="${id}"]`);
  if (card) {
    card.classList.add('completing');
    spawnParticles(card);
    playSound('complete');
    setTimeout(() => card.classList.remove('completing'), 700);
  }
}

/** Uncomplete a task (remove XP) */
function uncompleteTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task || !task.completed) return;

  task.completed = false;
  state.totalCompleted = Math.max(0, state.totalCompleted - 1);
  if (task.diff === 'hard') state.hardCompleted = Math.max(0, state.hardCompleted - 1);

  // Deduct XP (don't go below 0)
  const pts = XP_PER_DIFF[task.diff] || 10;
  state.xp = Math.max(0, state.xp - pts);
  state.level = calcLevel(state.xp);

  saveState();
  renderTasks();
  updateSidebarUI();
}

/** Delete a task */
function deleteTask(id) {
  // Stop timer if running
  if (activeTimers[id]) {
    clearInterval(activeTimers[id].interval);
    delete activeTimers[id];
  }

  const task = state.tasks.find(t => t.id === id);
  if (task && task.completed) {
    // Deduct XP for deleting completed tasks
    state.totalCompleted = Math.max(0, state.totalCompleted - 1);
    if (task.diff === 'hard') state.hardCompleted = Math.max(0, state.hardCompleted - 1);
    state.xp = Math.max(0, state.xp - (XP_PER_DIFF[task.diff] || 10));
    state.level = calcLevel(state.xp);
  }

  state.tasks = state.tasks.filter(t => t.id !== id);
  saveState();
  renderTasks();
  updateSidebarUI();
}

/* ════════════════════════════════════════════════
   7. RENDER / UI
   ════════════════════════════════════════════════ */

/** Re-render the task list based on current filter */
function renderTasks() {
  const list       = document.getElementById('quest-list');
  const emptyState = document.getElementById('empty-state');

  // Filter tasks
  let tasks = state.tasks;
  if (currentFilter === 'pending')   tasks = tasks.filter(t => !t.completed);
  if (currentFilter === 'completed') tasks = tasks.filter(t =>  t.completed);

  list.innerHTML = '';

  if (tasks.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');

  tasks.forEach(task => {
    const card = buildTaskCard(task);
    list.appendChild(card);

    // Restore running timers
    if (task.timerMins && !task.completed && activeTimers[task.id]) {
      updateTimerDisplay(task.id, activeTimers[task.id].remaining);
    }
  });

  // Re-attach drag-and-drop
  initDragDrop();
}

/** Build a single task card DOM element */
function buildTaskCard(task) {
  const card = document.createElement('div');
  card.className = 'quest-card' + (task.completed ? ' completed' : '');
  card.dataset.id   = task.id;
  card.dataset.diff = task.diff;
  card.draggable = true;

  const pts      = XP_PER_DIFF[task.diff] || 10;
  const diffLabel = task.diff.charAt(0).toUpperCase() + task.diff.slice(1);

  // Check button
  const check = document.createElement('div');
  check.className = 'quest-check' + (task.completed ? ' checked' : '');
  check.innerHTML = task.completed ? '✓' : '';
  check.title = task.completed ? 'Mark incomplete' : 'Complete quest';
  check.addEventListener('click', () => {
    if (task.completed) uncompleteTask(task.id);
    else                completeTask(task.id);
  });

  // Body
  const body = document.createElement('div');
  body.className = 'quest-body';

  const title = document.createElement('div');
  title.className = 'quest-title';
  title.textContent = task.title;

  body.appendChild(title);

  if (task.desc) {
    const desc = document.createElement('div');
    desc.className = 'quest-desc';
    desc.textContent = task.desc;
    body.appendChild(desc);
  }

  // Meta row
  const meta = document.createElement('div');
  meta.className = 'quest-meta';

  const diffBadge = document.createElement('span');
  diffBadge.className = `diff-badge ${task.diff}`;
  diffBadge.textContent = diffLabel;

  const xpBadge = document.createElement('span');
  xpBadge.className = 'xp-badge';
  xpBadge.textContent = `+${pts} XP`;

  meta.appendChild(diffBadge);
  meta.appendChild(xpBadge);

  // Timer
  if (task.timerMins && !task.completed) {
    const timerEl = document.createElement('span');
    timerEl.className = 'quest-timer';
    timerEl.dataset.taskId = task.id;

    const existing = activeTimers[task.id];
    if (existing) {
      timerEl.textContent = formatTime(existing.remaining);
      timerEl.classList.add('running');
    } else {
      timerEl.textContent = `⏱ ${task.timerMins}:00`;
    }

    timerEl.title = 'Click to start/stop timer';
    timerEl.addEventListener('click', () => toggleTimer(task.id, task.timerMins, timerEl));
    meta.appendChild(timerEl);
  }

  body.appendChild(meta);

  // Actions
  const actions = document.createElement('div');
  actions.className = 'quest-actions';

  const editBtn = document.createElement('button');
  editBtn.className = 'quest-action-btn';
  editBtn.innerHTML = '✏️';
  editBtn.title = 'Edit quest';
  editBtn.addEventListener('click', () => openEditModal(task));

  const delBtn = document.createElement('button');
  delBtn.className = 'quest-action-btn delete-btn';
  delBtn.innerHTML = '🗑';
  delBtn.title = 'Delete quest';
  delBtn.addEventListener('click', () => {
    card.style.transition = 'all 0.3s ease';
    card.style.opacity = '0';
    card.style.transform = 'translateX(40px)';
    setTimeout(() => deleteTask(task.id), 300);
  });

  actions.appendChild(editBtn);
  actions.appendChild(delBtn);

  card.appendChild(check);
  card.appendChild(body);
  card.appendChild(actions);

  return card;
}

/** Update sidebar stats, XP bar, avatar */
function updateSidebarUI() {
  const lvl      = state.level;
  const xp       = state.xp;
  const lvlStart = xpForLevel(lvl);
  const lvlEnd   = xpForNextLevel(lvl);
  const progress = lvl >= MAX_LEVEL ? 100
                 : Math.round(((xp - lvlStart) / (lvlEnd - lvlStart)) * 100);

  document.getElementById('level-display').textContent   = lvl;
  document.getElementById('xp-text').textContent         = lvl >= MAX_LEVEL
    ? `MAX (${xp} total)` : `${xp - lvlStart} / ${lvlEnd - lvlStart}`;
  document.getElementById('xp-bar-fill').style.width     = `${Math.min(100, progress)}%`;
  document.getElementById('stat-total').textContent      = state.tasks.length;
  document.getElementById('stat-done').textContent       = state.totalCompleted;
  document.getElementById('stat-streak').textContent     = state.streak;
  document.getElementById('stat-points').textContent     = state.xp;
  document.getElementById('avatar-sprite').textContent   = AVATARS[Math.min(lvl - 1, AVATARS.length - 1)];
}

/** Render badges panel */
function renderBadges() {
  const grid = document.getElementById('badges-grid');
  grid.innerHTML = '';

  BADGE_DEFS.forEach(badge => {
    const item = document.createElement('div');
    item.className = 'badge-item' + (state.badges.includes(badge.id) ? ' earned' : '');
    item.innerHTML = `
      ${badge.icon}
      <div class="badge-tooltip">${badge.name}</div>
    `;
    grid.appendChild(item);
  });
}

/** Show level-up overlay */
function showLevelUp(newLevel) {
  const overlay = document.getElementById('levelup-overlay');
  document.getElementById('levelup-msg').textContent = `You reached Level ${newLevel}!`;
  overlay.classList.remove('hidden');
  spawnLevelUpParticles();
}

/* ════════════════════════════════════════════════
   8. MODAL
   ════════════════════════════════════════════════ */

function openAddModal() {
  editingTaskId = null;
  selectedDiff  = 'easy';

  document.getElementById('modal-title').textContent     = 'New Quest';
  document.getElementById('modal-save').textContent      = 'Add Quest';
  document.getElementById('task-title-input').value      = '';
  document.getElementById('task-desc-input').value       = '';
  document.getElementById('task-timer-input').value      = '';

  // Reset difficulty buttons
  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.diff === 'easy');
  });

  document.getElementById('modal-overlay').classList.remove('hidden');
  setTimeout(() => document.getElementById('task-title-input').focus(), 50);
}

function openEditModal(task) {
  editingTaskId = task.id;
  selectedDiff  = task.diff;

  document.getElementById('modal-title').textContent     = 'Edit Quest';
  document.getElementById('modal-save').textContent      = 'Save Changes';
  document.getElementById('task-title-input').value      = task.title;
  document.getElementById('task-desc-input').value       = task.desc;
  document.getElementById('task-timer-input').value      = task.timerMins || '';

  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.diff === task.diff);
  });

  document.getElementById('modal-overlay').classList.remove('hidden');
  setTimeout(() => document.getElementById('task-title-input').focus(), 50);
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
  editingTaskId = null;
}

function saveModal() {
  const title = document.getElementById('task-title-input').value.trim();
  if (!title) {
    document.getElementById('task-title-input').focus();
    document.getElementById('task-title-input').style.borderColor = 'var(--red)';
    setTimeout(() => {
      document.getElementById('task-title-input').style.borderColor = '';
    }, 800);
    return;
  }

  const desc      = document.getElementById('task-desc-input').value;
  const timerMins = document.getElementById('task-timer-input').value;

  if (editingTaskId) {
    updateTask(editingTaskId, title, desc, selectedDiff, timerMins);
  } else {
    addTask(title, desc, selectedDiff, timerMins);
  }

  closeModal();
  playSound('add');
}

/* ════════════════════════════════════════════════
   9. PARTICLES & EFFECTS
   ════════════════════════════════════════════════ */

const canvas  = document.getElementById('particle-canvas');
const ctx     = canvas.getContext('2d');
let particles = [];

function resizeCanvas() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

/** Spawn particles from a card element */
function spawnParticles(el) {
  const rect   = el.getBoundingClientRect();
  const cx     = rect.left + rect.width  / 2;
  const cy     = rect.top  + rect.height / 2;
  const colors = ['#7c6ff7','#b36ff7','#4cde8a','#f5c542','#f56262','#ffffff'];

  for (let i = 0; i < 28; i++) {
    const angle = (Math.PI * 2 / 28) * i + (Math.random() - 0.5) * 0.4;
    const speed = 2.5 + Math.random() * 4;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.5,
      size:  4 + Math.random() * 6,
      alpha: 1,
      color: colors[Math.floor(Math.random() * colors.length)],
      gravity: 0.12,
      type: Math.random() > 0.5 ? 'circle' : 'star',
    });
  }
}

/** Extra burst for level-up */
function spawnLevelUpParticles() {
  const cx = window.innerWidth  / 2;
  const cy = window.innerHeight / 2;
  const colors = ['#f5c542','#ffd700','#fff','#b36ff7','#7c6ff7'];

  for (let i = 0; i < 80; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 8;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 3,
      size:  5 + Math.random() * 8,
      alpha: 1,
      color: colors[Math.floor(Math.random() * colors.length)],
      gravity: 0.2,
      type: 'star',
    });
  }
}

/** Animation loop */
function animateParticles() {
  requestAnimationFrame(animateParticles);

  if (particles.length === 0) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  particles = particles.filter(p => p.alpha > 0.02);

  particles.forEach(p => {
    p.x     += p.vx;
    p.y     += p.vy;
    p.vy    += p.gravity;
    p.vx    *= 0.98;
    p.alpha -= 0.018;
    p.size  *= 0.97;

    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle   = p.color;

    if (p.type === 'star') {
      drawStar(ctx, p.x, p.y, p.size);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  });
}

function drawStar(ctx, x, y, size) {
  const spikes = 4;
  const outer  = size / 2;
  const inner  = outer * 0.4;
  let rot      = (Math.PI / spikes) - Math.PI / 2;

  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r   = i % 2 === 0 ? outer : inner;
    const ang = rot + (i * Math.PI / spikes);
    if (i === 0) ctx.moveTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r);
    else         ctx.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r);
  }
  ctx.closePath();
  ctx.fill();
}

animateParticles();

/* ════════════════════════════════════════════════
   10. SOUND EFFECTS
   ════════════════════════════════════════════════ */

/** Generate quick Web Audio tones — no external files needed */
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { return null; }
  }
  return audioCtx;
}

function playSound(type) {
  const ctx = getAudioCtx();
  if (!ctx) return;

  const sequences = {
    complete: [{ f: 523, d: 0.08 }, { f: 659, d: 0.08 }, { f: 784, d: 0.12 }],
    add:      [{ f: 440, d: 0.06 }, { f: 523, d: 0.08 }],
    levelup:  [{ f: 523, d: 0.1 }, { f: 659, d: 0.1 }, { f: 784, d: 0.1 }, { f: 1047, d: 0.2 }],
    badge:    [{ f: 880, d: 0.08 }, { f: 1047, d: 0.12 }],
  };

  const seq = sequences[type];
  if (!seq) return;

  let t = ctx.currentTime;
  seq.forEach(({ f, d }) => {
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(f, t);
    osc.type = 'square';
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + d);
    osc.start(t);
    osc.stop(t + d);
    t += d * 0.9;
  });
}

/* ════════════════════════════════════════════════
   TIMER LOGIC
   ════════════════════════════════════════════════ */

function formatTime(secs) {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `⏱ ${m}:${s}`;
}

function toggleTimer(taskId, timerMins, timerEl) {
  if (activeTimers[taskId]) {
    // Stop timer
    clearInterval(activeTimers[taskId].interval);
    delete activeTimers[taskId];
    timerEl.classList.remove('running');
    timerEl.textContent = `⏱ ${timerMins}:00`;
    return;
  }

  // Start timer
  const totalSecs = timerMins * 60;
  activeTimers[taskId] = { remaining: totalSecs, interval: null };

  timerEl.classList.add('running');

  activeTimers[taskId].interval = setInterval(() => {
    activeTimers[taskId].remaining--;
    updateTimerDisplay(taskId, activeTimers[taskId].remaining);

    if (activeTimers[taskId].remaining <= 0) {
      clearInterval(activeTimers[taskId].interval);
      timerEl.classList.remove('running');
      timerEl.classList.add('expired');
      timerEl.textContent = '⏱ TIME UP!';
      playSound('complete');
    }
  }, 1000);
}

function updateTimerDisplay(taskId, remaining) {
  const el = document.querySelector(`.quest-timer[data-task-id="${taskId}"]`);
  if (el) el.textContent = formatTime(remaining);
}

/* ════════════════════════════════════════════════
   11. DRAG AND DROP
   ════════════════════════════════════════════════ */

function initDragDrop() {
  const cards = document.querySelectorAll('.quest-card');
  let dragSrc = null;

  cards.forEach(card => {
    card.addEventListener('dragstart', e => {
      dragSrc = card;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', card.dataset.id);
    });

    card.addEventListener('dragend', () => {
      card.classList.remove('dragging', 'drag-over');
      document.querySelectorAll('.quest-card').forEach(c => c.classList.remove('drag-over'));
    });

    card.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (card !== dragSrc) card.classList.add('drag-over');
    });

    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));

    card.addEventListener('drop', e => {
      e.preventDefault();
      if (dragSrc === card) return;

      const srcId  = e.dataTransfer.getData('text/plain');
      const destId = card.dataset.id;

      // Reorder in state
      const srcIdx  = state.tasks.findIndex(t => t.id === srcId);
      const destIdx = state.tasks.findIndex(t => t.id === destId);

      if (srcIdx < 0 || destIdx < 0) return;

      const [moved] = state.tasks.splice(srcIdx, 1);
      state.tasks.splice(destIdx, 0, moved);

      saveState();
      renderTasks();
    });
  });
}

/* ════════════════════════════════════════════════
   12. THEME TOGGLE
   ════════════════════════════════════════════════ */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-icon').textContent = theme === 'dark' ? '☀' : '🌙';
  state.theme = theme;
  saveState();
}

/* ════════════════════════════════════════════════
   13. EVENT LISTENERS
   ════════════════════════════════════════════════ */

// Open modal
document.getElementById('open-modal-btn').addEventListener('click', openAddModal);

// Close modal
document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal-cancel').addEventListener('click', closeModal);
document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('modal-overlay')) closeModal();
});

// Save modal (keyboard shortcut)
document.getElementById('modal-save').addEventListener('click', saveModal);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if (e.key === 'Enter' && !e.shiftKey &&
      !document.getElementById('modal-overlay').classList.contains('hidden')) {
    saveModal();
  }
});

// Difficulty picker in modal
document.getElementById('difficulty-picker').addEventListener('click', e => {
  const btn = e.target.closest('.diff-btn');
  if (!btn) return;
  selectedDiff = btn.dataset.diff;
  document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b === btn));
});

// Filter tabs
document.querySelectorAll('.filter-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    currentFilter = tab.dataset.filter;
    document.querySelectorAll('.filter-tab').forEach(t => t.classList.toggle('active', t === tab));
    renderTasks();
  });
});

// Level-up dismiss
document.getElementById('levelup-dismiss').addEventListener('click', () => {
  document.getElementById('levelup-overlay').classList.add('hidden');
});

// Theme toggle
document.getElementById('theme-toggle').addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

/* ════════════════════════════════════════════════
   14. INIT
   ════════════════════════════════════════════════ */

function init() {
  // Apply saved theme
  applyTheme(state.theme || 'dark');

  // Check/update streak on load
  updateStreak();

  // Render UI
  renderTasks();
  renderBadges();
  updateSidebarUI();
  checkBadges();

  console.log('%c⚔ QuestLog loaded! %cGood luck, adventurer.',
    'color:#7c6ff7; font-family: monospace; font-weight:bold; font-size:14px;',
    'color:#8891b8; font-family: monospace; font-size:13px;'
  );
}

init();
