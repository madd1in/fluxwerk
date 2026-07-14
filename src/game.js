import { LEVELS, PARTS, WORLD, inventoryFor } from './levels.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const FIXED_STEP = 1 / 120;
const STORAGE_KEY = 'fluxwerk-progress-v1';
const CAMPAIGN_COUNT = LEVELS.filter((level) => level.kind === 'campaign').length;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleWrap = (angle) => ((angle + 180) % 360 + 360) % 360 - 180;
const snap = (value, grid = 4) => Math.round(value / grid) * grid;
const deepCopy = (value) => JSON.parse(JSON.stringify(value));

function formatTime(seconds) {
  const safe = Math.max(0, seconds || 0);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

function rgba(hex, alpha) {
  const value = hex.replace('#', '');
  const normalized = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  const number = Number.parseInt(normalized, 16);
  return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
}

function linePointDistance(point, segment) {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const lengthSquared = dx * dx + dy * dy || 1;
  const t = clamp(((point.x - segment.x1) * dx + (point.y - segment.y1) * dy) / lengthSquared, 0, 1);
  const x = segment.x1 + dx * t;
  const y = segment.y1 + dy * t;
  return { distance: Math.hypot(point.x - x, point.y - y), x, y, t };
}

function partSegment(part) {
  const definition = PARTS[part.type];
  const half = definition.length / 2;
  const angle = part.angle * DEG;
  const dx = Math.cos(angle) * half;
  const dy = Math.sin(angle) * half;
  return {
    x1: part.x - dx,
    y1: part.y - dy,
    x2: part.x + dx,
    y2: part.y + dy,
    thickness: definition.thickness,
    kind: part.type,
    source: part
  };
}

class SoundLab {
  constructor() {
    this.context = null;
    this.master = null;
    this.muted = false;
    this.ambienceStarted = false;
  }

  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      return this.context;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.22;
    this.master.connect(this.context.destination);
    this.startAmbience();
    return this.context;
  }

  startAmbience() {
    if (!this.context || this.ambienceStarted) return;
    this.ambienceStarted = true;
    const bed = this.context.createGain();
    bed.gain.value = 0.028;
    bed.connect(this.master);

    const low = this.context.createOscillator();
    const high = this.context.createOscillator();
    const lfo = this.context.createOscillator();
    const lfoGain = this.context.createGain();
    low.type = 'sine';
    high.type = 'triangle';
    low.frequency.value = 43.65;
    high.frequency.value = 65.41;
    lfo.frequency.value = 0.11;
    lfoGain.gain.value = 0.006;
    lfo.connect(lfoGain).connect(bed.gain);
    low.connect(bed);
    high.connect(bed);
    low.start();
    high.start();
    lfo.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.22, this.context.currentTime, 0.03);
    }
  }

  tone(frequency, duration = 0.08, options = {}) {
    const context = this.ensure();
    if (!context || this.muted) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + (options.delay || 0);
    const volume = options.volume || 0.12;
    oscillator.type = options.type || 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    if (options.to) oscillator.frequency.exponentialRampToValueAtTime(options.to, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  click() {
    this.tone(340, 0.055, { type: 'square', volume: 0.035, to: 440 });
  }

  place() {
    this.tone(210, 0.08, { type: 'triangle', volume: 0.08, to: 290 });
    this.tone(520, 0.05, { delay: 0.035, volume: 0.045 });
  }

  launch() {
    this.tone(90, 0.25, { type: 'sawtooth', volume: 0.065, to: 280 });
    this.tone(430, 0.12, { delay: 0.08, volume: 0.055, to: 610 });
  }

  spring() {
    this.tone(190, 0.16, { type: 'square', volume: 0.06, to: 720 });
  }

  bumper() {
    this.tone(150, 0.09, { type: 'sine', volume: 0.12, to: 380 });
  }

  relay() {
    this.tone(480, 0.08, { type: 'square', volume: 0.05 });
    this.tone(720, 0.13, { delay: 0.07, volume: 0.07 });
  }

  fail() {
    this.tone(180, 0.32, { type: 'sawtooth', volume: 0.055, to: 65 });
  }

  success() {
    [392, 523.25, 659.25, 783.99].forEach((frequency, index) => {
      this.tone(frequency, 0.32, { delay: index * 0.085, volume: 0.08, type: index % 2 ? 'triangle' : 'sine' });
    });
  }
}

class FluxwerkGame {
  constructor() {
    this.canvas = document.querySelector('#gameCanvas');
    this.context = this.canvas.getContext('2d');
    this.dom = this.collectDom();
    this.sound = new SoundLab();
    this.progress = this.loadProgress();
    this.sound.setMuted(this.progress.muted);
    this.levelIndex = 0;
    this.level = LEVELS[0];
    this.mode = 'build';
    this.speed = 1;
    this.placements = [];
    this.history = [];
    this.selectedId = null;
    this.activeTool = null;
    this.toolAngles = Object.fromEntries(Object.keys(PARTS).map((key) => [key, PARTS[key].defaultAngle]));
    this.pointer = { x: -1000, y: -1000, inside: false };
    this.drag = null;
    this.hintGhost = null;
    this.hintIndex = 0;
    this.ball = null;
    this.runTime = 0;
    this.switchState = new Map();
    this.gateProgress = new Map();
    this.particles = [];
    this.lastFrame = performance.now();
    this.accumulator = 0;
    this.ambientTime = 0;
    this.frameCount = 0;
    this.toastTimer = null;
    this.stageMessageTimer = null;
    this.completeDialogTimer = null;
    this.idCounter = 1;
    this.lastPhysicsEvent = 'idle';
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.qaParams = new URLSearchParams(window.location.search);
    this.qaMode = this.qaParams.get('qa') === '1';

    this.bindEvents();
    this.buildLevelRail();
    this.loadLevel(0, { announce: false });
    this.updateAudioButton();
    requestAnimationFrame((time) => this.frame(time));
    if (!this.qaMode) requestAnimationFrame(() => this.openWelcome());
  }

  collectDom() {
    const ids = [
      'brandButton', 'levelRail', 'helpButton', 'audioButton', 'audioIcon', 'missionNumber', 'missionTitle',
      'missionSubtitle', 'missionBrief', 'parValue', 'timeParValue', 'bestValue', 'hintButton', 'phaseBadge',
      'timerValue', 'usedValue', 'canvasFrame', 'stageMessage', 'coachmark', 'coachStep', 'coachText',
      'undoButton', 'clearButton', 'runButton', 'resetButton', 'speedButton', 'speedLabel', 'partsList',
      'inventoryTotal', 'selectionPanel', 'selectionIcon', 'selectionName', 'selectionHint', 'rotateLeftButton',
      'rotateRightButton', 'deleteButton', 'statusText', 'saveStatus', 'welcomeDialog', 'startGameButton',
      'continueButton', 'completeDialog', 'completeTitle', 'completeStars', 'completeTime', 'completeParts',
      'completeScore', 'completeCopy', 'nextLevelButton', 'replayButton', 'helpDialog', 'toast', 'srStatus',
      'boardDescription'
    ];
    return Object.fromEntries(ids.map((id) => [id, document.querySelector(`#${id}`)]));
  }

  loadProgress() {
    const fallback = { unlocked: 1, levels: {}, muted: false, seenIntro: false, lastLevel: 0 };
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!parsed || typeof parsed !== 'object') return fallback;
      return {
        ...fallback,
        ...parsed,
        levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
        unlocked: clamp(Number(parsed.unlocked) || 1, 1, LEVELS.length)
      };
    } catch {
      return fallback;
    }
  }

  saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
      this.dom.saveStatus.textContent = 'Fortschritt lokal gespeichert';
    } catch {
      this.dom.saveStatus.textContent = 'Speichern nicht verfügbar';
    }
  }

  bindEvents() {
    this.canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    this.canvas.addEventListener('pointermove', (event) => this.onPointerMove(event));
    this.canvas.addEventListener('pointerup', (event) => this.onPointerUp(event));
    this.canvas.addEventListener('pointercancel', (event) => this.onPointerUp(event));
    this.canvas.addEventListener('pointerleave', () => {
      this.pointer.inside = false;
      if (!this.drag) this.canvas.classList.remove('dragging');
    });
    this.canvas.addEventListener('wheel', (event) => {
      if (this.mode !== 'build') return;
      event.preventDefault();
      this.rotateSelection(event.deltaY > 0 ? 15 : -15);
    }, { passive: false });

    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('resize', () => this.fitCanvas());

    this.dom.runButton.addEventListener('click', () => this.toggleRun());
    this.dom.resetButton.addEventListener('click', () => this.resetSimulation());
    this.dom.undoButton.addEventListener('click', () => this.undo());
    this.dom.clearButton.addEventListener('click', () => this.clearPlacements());
    this.dom.rotateLeftButton.addEventListener('click', () => this.rotateSelection(-15));
    this.dom.rotateRightButton.addEventListener('click', () => this.rotateSelection(15));
    this.dom.deleteButton.addEventListener('click', () => this.deleteSelection());
    this.dom.speedButton.addEventListener('click', () => this.cycleSpeed());
    this.dom.hintButton.addEventListener('click', () => this.showHint());
    this.dom.helpButton.addEventListener('click', () => this.openDialog(this.dom.helpDialog));
    this.dom.audioButton.addEventListener('click', () => this.toggleAudio());
    this.dom.brandButton.addEventListener('click', () => this.openWelcome());

    this.dom.startGameButton.addEventListener('click', () => {
      this.sound.ensure();
      this.progress.seenIntro = true;
      this.progress.lastLevel = 0;
      this.saveProgress();
      this.closeDialog(this.dom.welcomeDialog);
      this.loadLevel(0);
    });
    this.dom.continueButton.addEventListener('click', () => {
      this.sound.ensure();
      this.closeDialog(this.dom.welcomeDialog);
      this.loadLevel(clamp(this.progress.lastLevel || this.progress.unlocked - 1, 0, this.progress.unlocked - 1));
    });
    this.dom.nextLevelButton.addEventListener('click', () => this.nextLevel());
    this.dom.replayButton.addEventListener('click', () => {
      this.closeDialog(this.dom.completeDialog);
      this.loadLevel(this.levelIndex);
    });
  }

  fitCanvas() {
    const frame = this.dom.canvasFrame;
    if (!frame) return;
    const column = frame.parentElement;
    const maxWidth = column.clientWidth;
    const availableHeight = Math.max(280, column.clientHeight - 126);
    const width = Math.min(maxWidth, availableHeight * (WORLD.width / WORLD.height));
    const displayWidth = Math.max(260, width);
    frame.style.width = `${displayWidth}px`;
    frame.style.height = `${displayWidth * (WORLD.height / WORLD.width)}px`;
    frame.style.justifySelf = 'center';
  }

  openWelcome() {
    this.cancelCompletionPresentation();
    const hasProgress = Object.keys(this.progress.levels).length > 0 || this.progress.unlocked > 1;
    this.dom.continueButton.hidden = !hasProgress;
    this.openDialog(this.dom.welcomeDialog);
  }

  openDialog(dialog) {
    if (!dialog || dialog.open) return;
    try {
      dialog.showModal();
    } catch {
      dialog.setAttribute('open', '');
    }
  }

  closeDialog(dialog) {
    if (!dialog || !dialog.open) return;
    try {
      dialog.close();
    } catch {
      dialog.removeAttribute('open');
    }
  }

  cancelCompletionPresentation() {
    if (this.completeDialogTimer) clearTimeout(this.completeDialogTimer);
    this.completeDialogTimer = null;
  }

  buildLevelRail() {
    this.dom.levelRail.replaceChildren();
    LEVELS.forEach((level, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `level-dot${level.kind === 'sandbox' ? ' sandbox' : ''}`;
      button.dataset.index = String(index);
      button.textContent = level.kind === 'sandbox' ? '∞' : String(level.number).padStart(2, '0');
      button.title = level.name;
      button.addEventListener('click', () => this.loadLevel(index));
      this.dom.levelRail.append(button);
    });
    this.updateLevelRail();
  }

  updateLevelRail() {
    [...this.dom.levelRail.children].forEach((button, index) => {
      const level = LEVELS[index];
      const record = this.progress.levels[level.id];
      const unlocked = index < this.progress.unlocked;
      button.disabled = !unlocked;
      button.classList.toggle('active', index === this.levelIndex);
      button.classList.toggle('complete', Boolean(record));
      button.setAttribute('aria-current', index === this.levelIndex ? 'step' : 'false');
      button.setAttribute('aria-label', `${level.name}${record ? `, ${record.stars} Sterne` : ''}${unlocked ? '' : ', gesperrt'}`);
    });
  }

  loadLevel(index, options = {}) {
    if (index >= this.progress.unlocked && !options.force) {
      this.toast('Dieser Auftrag ist noch gesperrt.', 'warning');
      return;
    }
    this.cancelCompletionPresentation();
    this.levelIndex = clamp(index, 0, LEVELS.length - 1);
    this.level = LEVELS[this.levelIndex];
    this.progress.lastLevel = this.levelIndex;
    this.saveProgress();
    this.mode = 'build';
    this.placements = [];
    this.history = [];
    this.selectedId = null;
    this.activeTool = null;
    this.hintGhost = null;
    this.hintIndex = 0;
    this.runTime = 0;
    this.ball = this.createBall(true);
    this.switchState = new Map(this.level.switches.map((item) => [item.channel, false]));
    this.gateProgress = new Map(this.level.gates.map((item) => [item.id, 0]));
    this.particles = [];
    this.accumulator = 0;
    this.idCounter = 1;
    this.updateMissionUI();
    this.renderPartsList();
    this.updateLevelRail();
    this.updateUI();
    this.fitCanvas();
    if (options.announce !== false) {
      this.announce(`Auftrag ${this.level.name} geladen.`);
      this.showStageMessage(this.level.subtitle);
    }
  }

  createBall(preview = false) {
    const spawn = this.level.spawn;
    return {
      x: spawn.x,
      y: spawn.y,
      vx: preview ? 0 : spawn.vx || 0,
      vy: preview ? 0 : spawn.vy || 0,
      radius: 14,
      metal: Boolean(spawn.metal),
      preview,
      trail: [],
      trailClock: 0,
      cooldowns: {},
      stillTime: 0
    };
  }

  updateMissionUI() {
    const level = this.level;
    const record = this.progress.levels[level.id];
    this.dom.missionNumber.textContent = level.kind === 'sandbox' ? '∞' : String(level.number).padStart(2, '0');
    this.dom.missionTitle.textContent = level.name;
    this.dom.missionSubtitle.textContent = level.subtitle;
    this.dom.missionBrief.textContent = level.brief;
    this.dom.parValue.textContent = level.par ?? 'frei';
    this.dom.timeParValue.textContent = level.timePar ? `${level.timePar} s` : 'frei';
    this.dom.bestValue.textContent = record ? `${record.stars}★ · ${record.score}` : '—';
    this.dom.hintButton.disabled = level.hint.length === 0;
  }

  inventoryRemaining() {
    const inventory = inventoryFor(this.level);
    for (const placement of this.placements) inventory[placement.type] -= 1;
    return inventory;
  }

  renderPartsList() {
    const remaining = this.inventoryRemaining();
    this.dom.partsList.replaceChildren();
    for (const [type, definition] of Object.entries(PARTS)) {
      const total = this.level.inventory[type] || 0;
      if (!total) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'part-button';
      button.dataset.part = type;
      button.style.setProperty('--part-color', definition.color);
      button.innerHTML = `
        <span class="part-icon" aria-hidden="true">${definition.icon}</span>
        <span class="part-copy"><strong>${definition.name}</strong><small>${definition.short}</small></span>
        <span class="part-count" aria-label="${remaining[type]} verfügbar">${remaining[type]}</span>
      `;
      button.disabled = remaining[type] <= 0 || this.mode !== 'build';
      button.classList.toggle('active', this.activeTool === type);
      button.setAttribute('aria-pressed', String(this.activeTool === type));
      button.addEventListener('click', () => this.selectTool(type));
      this.dom.partsList.append(button);
    }
    const total = Object.values(remaining).reduce((sum, value) => sum + Math.max(0, value), 0);
    this.dom.inventoryTotal.textContent = `${total} verfügbar`;
  }

  refreshPartsList() {
    const remaining = this.inventoryRemaining();
    [...this.dom.partsList.querySelectorAll('.part-button')].forEach((button) => {
      const type = button.dataset.part;
      const count = Math.max(0, remaining[type]);
      button.querySelector('.part-count').textContent = count;
      button.querySelector('.part-count').setAttribute('aria-label', `${count} verfügbar`);
      button.disabled = count <= 0 || this.mode !== 'build';
      button.classList.toggle('active', this.activeTool === type);
      button.setAttribute('aria-pressed', String(this.activeTool === type));
    });
    const total = Object.values(remaining).reduce((sum, value) => sum + Math.max(0, value), 0);
    this.dom.inventoryTotal.textContent = `${total} verfügbar`;
  }

  selectTool(type) {
    if (this.mode !== 'build') return;
    const remaining = this.inventoryRemaining();
    if (!remaining[type]) {
      this.toast(`${PARTS[type].name}: kein Exemplar mehr verfügbar.`, 'warning');
      return;
    }
    this.sound.click();
    this.activeTool = this.activeTool === type ? null : type;
    this.selectedId = null;
    this.hintGhost = null;
    if (this.activeTool && !this.pointer.inside) this.pointer = { x: WORLD.width / 2, y: WORLD.height / 2, inside: true };
    this.refreshPartsList();
    this.updateSelectionUI();
    this.updateCoach();
    if (this.activeTool) this.announce(`${PARTS[type].name} gewählt. Pfeiltasten bewegen, Enter platziert, Q und E drehen.`);
    this.canvas.focus({ preventScroll: true });
  }

  pointerPosition(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (WORLD.width / rect.width),
      y: (event.clientY - rect.top) * (WORLD.height / rect.height)
    };
  }

  onPointerDown(event) {
    const point = this.pointerPosition(event);
    this.pointer = { ...point, inside: true };
    if (this.mode !== 'build') return;
    this.sound.ensure();
    this.canvas.setPointerCapture?.(event.pointerId);

    if (this.activeTool) {
      this.placeActiveTool(point);
      return;
    }

    const hit = this.hitTest(point);
    if (hit && !hit.locked) {
      this.selectedId = hit.id;
      this.drag = {
        pointerId: event.pointerId,
        id: hit.id,
        offsetX: point.x - hit.x,
        offsetY: point.y - hit.y,
        before: deepCopy(this.placements),
        origin: { x: hit.x, y: hit.y },
        moved: false
      };
      this.canvas.classList.add('dragging');
      this.updateSelectionUI();
    } else {
      this.selectedId = null;
      this.updateSelectionUI();
    }
  }

  onPointerMove(event) {
    const point = this.pointerPosition(event);
    this.pointer = { ...point, inside: true };
    if (!this.drag || this.mode !== 'build') return;
    const placement = this.placements.find((item) => item.id === this.drag.id);
    if (!placement) return;
    placement.x = snap(point.x - this.drag.offsetX);
    placement.y = snap(point.y - this.drag.offsetY);
    this.drag.moved = this.drag.moved || distance(placement, this.drag.origin) > 2;
  }

  onPointerUp(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const placement = this.placements.find((item) => item.id === this.drag.id);
    if (placement && this.drag.moved) {
      if (this.validPlacement(placement)) {
        this.pushHistory(this.drag.before);
        this.sound.place();
      } else {
        this.placements = this.drag.before;
        this.toast('Dort kollidiert das Teil mit einer Sperrzone.', 'warning');
      }
    }
    this.drag = null;
    this.canvas.classList.remove('dragging');
    this.refreshPartsList();
    this.updateUI();
  }

  placeActiveTool(point) {
    const type = this.activeTool;
    const remaining = this.inventoryRemaining();
    if (!type || remaining[type] <= 0) return;
    const placement = {
      id: `part-${this.idCounter++}`,
      type,
      x: snap(point.x),
      y: snap(point.y),
      angle: this.toolAngles[type]
    };
    if (!this.validPlacement(placement)) {
      this.sound.tone(100, 0.08, { type: 'square', volume: 0.025, to: 80 });
      this.showStageMessage('Sperrzone – hier kann kein Teil montiert werden.', 'error');
      return;
    }
    this.pushHistory();
    this.placements.push(placement);
    this.selectedId = placement.id;
    this.sound.place();
    this.spawnParticles(placement.x, placement.y, PARTS[type].color, 9, 90);
    if (remaining[type] <= 1) this.activeTool = null;
    this.refreshPartsList();
    this.updateSelectionUI();
    this.updateCoach();
  }

  validPlacement(part) {
    const definition = PARTS[part.type];
    const extent = definition.length ? definition.length / 2 + 10 : definition.radius + 12;
    if (part.x < 24 || part.x > WORLD.width - 24 || part.y < 30 || part.y > WORLD.height - 28) return false;
    if (definition.length) {
      const segment = partSegment(part);
      if ([segment.x1, segment.x2].some((x) => x < 18 || x > WORLD.width - 18)) return false;
      if ([segment.y1, segment.y2].some((y) => y < 18 || y > WORLD.height - 18)) return false;
    }
    if (distance(part, this.level.spawn) < Math.min(28, extent * 0.35)) return false;
    if (distance(part, this.level.goal) < this.level.goal.radius + Math.min(16, extent * 0.2)) return false;
    if (this.level.hazards.some((area) => part.x > area.x - 5 && part.x < area.x + area.w + 5 && part.y > area.y - 5 && part.y < area.y + area.h + 5)) return false;
    if (this.level.gates.some((gate) => part.x > gate.x - 28 && part.x < gate.x + gate.width + 28 && part.y > gate.y - 18 && part.y < gate.y + gate.height + 18)) return false;
    const others = this.placements.filter((item) => item.id !== part.id);
    if (others.some((item) => distance(part, item) < (part.type === 'plank' || item.type === 'plank' ? 22 : 42))) return false;
    return true;
  }

  hitTest(point) {
    for (let index = this.placements.length - 1; index >= 0; index -= 1) {
      const part = this.placements[index];
      const definition = PARTS[part.type];
      if (definition.length) {
        if (linePointDistance(point, partSegment(part)).distance <= Math.max(18, definition.thickness + 8)) return part;
      } else if (distance(point, part) <= definition.radius + 10) {
        return part;
      }
    }
    return null;
  }

  pushHistory(snapshot = null) {
    this.history.push(snapshot || deepCopy(this.placements));
    if (this.history.length > 30) this.history.shift();
  }

  undo() {
    if (this.mode !== 'build' || !this.history.length) return;
    this.placements = this.history.pop();
    this.selectedId = null;
    this.activeTool = null;
    this.sound.click();
    this.refreshPartsList();
    this.updateUI();
  }

  clearPlacements() {
    if (this.mode !== 'build' || !this.placements.length) return;
    this.pushHistory();
    this.placements = [];
    this.selectedId = null;
    this.activeTool = null;
    this.hintGhost = null;
    this.sound.click();
    this.refreshPartsList();
    this.updateUI();
  }

  deleteSelection() {
    if (this.mode !== 'build' || !this.selectedId) return;
    const index = this.placements.findIndex((item) => item.id === this.selectedId);
    if (index < 0) return;
    this.pushHistory();
    this.placements.splice(index, 1);
    this.selectedId = null;
    this.sound.click();
    this.refreshPartsList();
    this.updateUI();
  }

  rotateSelection(delta) {
    if (this.mode !== 'build') return;
    if (this.selectedId) {
      const selected = this.placements.find((item) => item.id === this.selectedId);
      if (!selected) return;
      const candidate = { ...selected, angle: angleWrap(selected.angle + delta) };
      if (!this.validPlacement(candidate)) {
        this.showStageMessage('Drehung blockiert – das Teil würde eine Sperrzone schneiden.', 'error');
        return;
      }
      this.pushHistory();
      selected.angle = candidate.angle;
      this.toolAngles[selected.type] = selected.angle;
      this.sound.click();
    } else if (this.activeTool) {
      this.toolAngles[this.activeTool] = angleWrap(this.toolAngles[this.activeTool] + delta);
      this.sound.click();
    }
    this.updateSelectionUI();
  }

  onKeyDown(event) {
    const dialogOpen = Boolean(document.querySelector('dialog[open]'));
    if (dialogOpen) return;
    const interactive = event.target?.closest?.('button, a, input, select, textarea, summary, [contenteditable="true"]');
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      this.undo();
      return;
    }

    const arrowDeltas = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    };
    if (event.target === this.canvas && arrowDeltas[event.key] && this.mode === 'build') {
      event.preventDefault();
      const step = event.shiftKey ? 32 : 8;
      const [dx, dy] = arrowDeltas[event.key];
      if (this.selectedId) {
        const selected = this.placements.find((item) => item.id === this.selectedId);
        if (selected) {
          const candidate = { ...selected, x: snap(selected.x + dx * step), y: snap(selected.y + dy * step) };
          if (this.validPlacement(candidate)) {
            this.pushHistory();
            Object.assign(selected, candidate);
            this.announce(`${PARTS[selected.type].name} bei X ${selected.x}, Y ${selected.y}.`);
            this.updateUI();
          } else {
            this.showStageMessage('Bewegung blockiert – Sperrzone erreicht.', 'error');
          }
        }
      } else {
        if (!this.pointer.inside) this.pointer = { x: WORLD.width / 2, y: WORLD.height / 2, inside: true };
        this.pointer.x = clamp(snap(this.pointer.x + dx * step), 24, WORLD.width - 24);
        this.pointer.y = clamp(snap(this.pointer.y + dy * step), 24, WORLD.height - 24);
        this.announce(`Montageposition X ${this.pointer.x}, Y ${this.pointer.y}.`);
      }
      return;
    }
    if (event.target === this.canvas && event.key === 'Enter' && this.mode === 'build' && this.activeTool) {
      event.preventDefault();
      this.placeActiveTool(this.pointer);
      return;
    }
    if (event.key === ' ' && !interactive && (event.target === document.body || event.target === this.canvas)) {
      event.preventDefault();
      this.toggleRun();
    } else if (event.key.toLowerCase() === 'q') {
      this.rotateSelection(-15);
    } else if (event.key.toLowerCase() === 'e') {
      this.rotateSelection(15);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (event.target === document.body || event.target === this.canvas) {
        event.preventDefault();
        this.deleteSelection();
      }
    } else if (event.key === 'Escape') {
      this.activeTool = null;
      this.selectedId = null;
      this.refreshPartsList();
      this.updateSelectionUI();
    }
  }

  toggleRun() {
    this.sound.ensure();
    if (this.mode === 'build') this.startSimulation();
    else if (this.mode === 'running') this.pauseSimulation();
    else if (this.mode === 'paused') this.resumeSimulation();
    else if (this.mode === 'failed') {
      this.resetSimulation();
      this.startSimulation();
    }
  }

  startSimulation() {
    this.cancelCompletionPresentation();
    this.mode = 'running';
    this.runTime = 0;
    this.ball = this.createBall(false);
    this.lastPhysicsEvent = 'spawn';
    this.switchState = new Map(this.level.switches.map((item) => [item.channel, false]));
    this.gateProgress = new Map(this.level.gates.map((item) => [item.id, 0]));
    this.activeTool = null;
    this.selectedId = null;
    this.hintGhost = null;
    this.accumulator = 0;
    this.sound.launch();
    this.spawnParticles(this.ball.x, this.ball.y, '#43e6d0', 16, 130);
    this.showStageMessage('Maschine läuft – jetzt entscheidet die Physik.');
    this.updateUI();
    this.updateCoach();
  }

  pauseSimulation() {
    this.mode = 'paused';
    this.sound.click();
    this.showStageMessage('Simulation pausiert.');
    this.updateUI();
  }

  resumeSimulation() {
    this.mode = 'running';
    this.sound.click();
    this.updateUI();
  }

  resetSimulation() {
    this.cancelCompletionPresentation();
    this.mode = 'build';
    this.runTime = 0;
    this.ball = this.createBall(true);
    this.switchState = new Map(this.level.switches.map((item) => [item.channel, false]));
    this.gateProgress = new Map(this.level.gates.map((item) => [item.id, 0]));
    this.accumulator = 0;
    this.sound.click();
    this.showStageMessage('Kern zurückgesetzt – dein Bauplan bleibt erhalten.');
    this.updateUI();
    this.updateCoach();
  }

  cycleSpeed() {
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 0.5 : 1;
    this.sound.click();
    this.dom.speedLabel.textContent = `${this.speed}×`;
    this.toast(`Simulationstempo: ${this.speed}×`);
  }

  showHint() {
    if (!this.level.hint.length) {
      this.toast('Im freien Labor gibt es keine Vorgaben.');
      return;
    }
    const hint = this.level.hint[this.hintIndex % this.level.hint.length];
    this.hintIndex += 1;
    this.hintGhost = { ...hint, started: this.ambientTime };
    const definition = PARTS[hint.type];
    this.toast(`Montageidee ${((this.hintIndex - 1) % this.level.hint.length) + 1}/${this.level.hint.length}: ${definition.name}`, 'warning');
    this.showStageMessage('Die pulsierende Kontur markiert eine mögliche Position.');
    this.sound.tone(660, 0.13, { type: 'sine', volume: 0.055, to: 880 });
  }

  toggleAudio() {
    this.progress.muted = !this.progress.muted;
    this.sound.ensure();
    this.sound.setMuted(this.progress.muted);
    this.saveProgress();
    this.updateAudioButton();
    if (!this.progress.muted) this.sound.click();
  }

  updateAudioButton() {
    const muted = this.progress.muted;
    this.dom.audioIcon.textContent = muted ? '×' : '♪';
    this.dom.audioButton.setAttribute('aria-label', muted ? 'Ton einschalten' : 'Ton ausschalten');
    this.dom.audioButton.title = muted ? 'Ton einschalten' : 'Ton ausschalten';
  }

  frame(time) {
    const rawDelta = Math.min(0.05, Math.max(0, (time - this.lastFrame) / 1000));
    this.lastFrame = time;
    if (!this.reducedMotion) this.ambientTime += rawDelta;
    this.updateParticles(rawDelta);

    if (this.mode === 'running') {
      this.accumulator += rawDelta * this.speed;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < 16) {
        this.stepPhysics(FIXED_STEP);
        this.accumulator -= FIXED_STEP;
        steps += 1;
      }
    }

    if (!this.qaMode || this.mode !== 'running' || this.frameCount % 8 === 0) this.render();
    this.frameCount += 1;
    if (this.frameCount % 4 === 0) this.updateDynamicUI();
    requestAnimationFrame((next) => this.frame(next));
  }

  stepPhysics(dt) {
    if (!this.ball || this.ball.preview) return;
    const ball = this.ball;
    this.runTime += dt;
    Object.keys(ball.cooldowns).forEach((key) => {
      ball.cooldowns[key] = Math.max(0, ball.cooldowns[key] - dt);
    });

    let ax = 0;
    let ay = 690;
    const allParts = [...this.level.fixed, ...this.placements];

    for (const part of allParts) {
      if (part.type === 'fan') {
        const angle = part.angle * DEG;
        const dx = ball.x - part.x;
        const dy = ball.y - part.y;
        const dirX = Math.cos(angle);
        const dirY = Math.sin(angle);
        const forward = dx * dirX + dy * dirY;
        const lateral = Math.abs(dx * -dirY + dy * dirX);
        const range = 245;
        if (forward > -25 && forward < range && lateral < 46 + Math.max(0, forward) * 0.27) {
          const strength = 1040 * (1 - Math.max(0, forward) / range * 0.48);
          ax += dirX * strength;
          ay += dirY * strength;
          if (Math.random() < 0.055) this.spawnParticles(ball.x, ball.y, PARTS.fan.color, 1, 35, { x: dirX, y: dirY });
        }
      } else if (part.type === 'magnet' && ball.metal) {
        const dx = part.x - ball.x;
        const dy = part.y - ball.y;
        const range = 235;
        const dist = Math.hypot(dx, dy);
        if (dist > 52 && dist < range) {
          const strength = 1320 * Math.pow(1 - dist / range, 0.72);
          ax += (dx / dist) * strength;
          ay += (dy / dist) * strength;
          if (Math.random() < 0.045) this.spawnParticles(ball.x, ball.y, PARTS.magnet.color, 1, 24, { x: dx / dist, y: dy / dist });
        } else if (dist <= 52) {
          const key = `magnet-${part.id || `${part.x}-${part.y}`}`;
          if (!ball.cooldowns[key]) {
            const angle = part.angle * DEG;
            ball.vx += Math.cos(angle) * 520;
            ball.vy += Math.sin(angle) * 520;
            ball.cooldowns[key] = 0.7;
            this.lastPhysicsEvent = `magnet@${this.runTime.toFixed(2)}`;
            this.spawnParticles(ball.x, ball.y, PARTS.magnet.color, 15, 150, { x: Math.cos(angle), y: Math.sin(angle) });
          }
        }
      }
    }

    ball.vx += ax * dt;
    ball.vy += ay * dt;
    const drag = Math.pow(0.9991, dt * 120);
    ball.vx *= drag;
    ball.vy *= drag;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 1080) {
      ball.vx = (ball.vx / speed) * 1080;
      ball.vy = (ball.vy / speed) * 1080;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    const surfaces = [
      ...this.level.terrain.map((item) => ({ ...item, thickness: item.thickness || 10, kind: item.kind || 'terrain' })),
      ...this.placements.filter((part) => part.type === 'plank' || part.type === 'spring').map(partSegment)
    ];

    for (const plate of this.level.switches) {
      surfaces.push({
        x1: plate.x - plate.width / 2,
        y1: plate.y,
        x2: plate.x + plate.width / 2,
        y2: plate.y,
        thickness: 11,
        kind: 'switch',
        source: plate
      });
    }

    for (const gate of this.level.gates) {
      const progress = this.gateProgress.get(gate.id) || 0;
      const offset = progress * (gate.height + 28);
      if (progress < 0.96) {
        surfaces.push({
          x1: gate.x + gate.width / 2,
          y1: gate.y - offset,
          x2: gate.x + gate.width / 2,
          y2: gate.y + gate.height - offset,
          thickness: gate.width,
          kind: 'gate',
          source: gate
        });
      }
    }

    for (let iteration = 0; iteration < 2; iteration += 1) {
      for (const surface of surfaces) this.collideSegment(ball, surface, dt);
      for (const part of allParts) {
        if (part.type === 'bumper') this.collideBumper(ball, part);
      }
    }

    for (const plate of this.level.switches) {
      if (this.switchState.get(plate.channel)) continue;
      if (Math.abs(ball.x - plate.x) < plate.width / 2 + ball.radius && Math.abs(ball.y - plate.y) < ball.radius + 18) {
        this.switchState.set(plate.channel, true);
        this.lastPhysicsEvent = `relay:${plate.channel}@${this.runTime.toFixed(2)}`;
        this.sound.relay();
        this.spawnParticles(plate.x, plate.y, this.level.accent, 24, 160);
        this.showStageMessage('Relais aktiviert – das Tor öffnet sich!');
      }
    }

    for (const gate of this.level.gates) {
      const active = this.switchState.get(gate.channel);
      const current = this.gateProgress.get(gate.id) || 0;
      const target = active ? 1 : 0;
      this.gateProgress.set(gate.id, clamp(current + Math.sign(target - current) * dt * 2.35, 0, 1));
    }

    ball.trailClock += dt;
    if (ball.trailClock > 0.028) {
      ball.trailClock = 0;
      ball.trail.push({ x: ball.x, y: ball.y, life: 1 });
      if (ball.trail.length > 24) ball.trail.shift();
    }
    ball.trail.forEach((point) => { point.life -= dt * 1.8; });
    ball.trail = ball.trail.filter((point) => point.life > 0);

    if (Math.hypot(ball.vx, ball.vy) < 7) ball.stillTime += dt;
    else ball.stillTime = 0;
    if (ball.stillTime > 4 && Math.floor(ball.stillTime * 10) === 40) {
      this.showStageMessage('Der Kern ruht. Passe deine Maschine an oder setze den Versuch zurück.');
    }

    if (this.level.hazards.some((area) => this.ballHitsHazard(ball, area))) {
      this.failSimulation('Der Fluxkern ist in die Entladungszone gefallen.');
      return;
    }
    if (ball.y > WORLD.height + 55 || ball.x < -70 || ball.x > WORLD.width + 70 || ball.y < -130) {
      this.failSimulation('Der Fluxkern hat das Versuchsfeld verlassen.');
      return;
    }

    const goalDistance = Math.hypot(ball.x - this.level.goal.x, ball.y - this.level.goal.y);
    if (goalDistance < this.level.goal.radius - 1) this.completeLevel();
  }

  collideSegment(ball, surface, dt) {
    const closest = linePointDistance(ball, surface);
    const desired = ball.radius + (surface.thickness || 8) / 2;
    if (closest.distance >= desired) return false;
    const sx = surface.x2 - surface.x1;
    const sy = surface.y2 - surface.y1;
    const length = Math.hypot(sx, sy) || 1;
    let nx;
    let ny;
    if (closest.distance > 0.001) {
      nx = (ball.x - closest.x) / closest.distance;
      ny = (ball.y - closest.y) / closest.distance;
    } else {
      nx = -sy / length;
      ny = sx / length;
      if (ny > 0) { nx *= -1; ny *= -1; }
    }

    const correction = desired - closest.distance + 0.12;
    ball.x += nx * correction;
    ball.y += ny * correction;
    const normalVelocity = ball.vx * nx + ball.vy * ny;
    if (normalVelocity < 0) {
      let restitution = 0.15;
      if (surface.kind === 'spring') restitution = 0.34;
      else if (surface.kind === 'gate') restitution = 0.25;
      ball.vx -= (1 + restitution) * normalVelocity * nx;
      ball.vy -= (1 + restitution) * normalVelocity * ny;
      const tangentX = -ny;
      const tangentY = nx;
      const tangentVelocity = ball.vx * tangentX + ball.vy * tangentY;
      const friction = surface.kind === 'terrain' || surface.kind === 'plank' ? 0.006 : 0.002;
      ball.vx -= tangentVelocity * tangentX * friction;
      ball.vy -= tangentVelocity * tangentY * friction;
    }

    if (surface.kind === 'conveyor') {
      const tangentX = sx / length;
      const tangentY = sy / length;
      ball.vx += tangentX * (surface.speed || 100) * dt * 3;
      ball.vy += tangentY * (surface.speed || 100) * dt * 3;
    }

    if (surface.kind === 'spring' && surface.source) {
      const key = surface.source.id || `${surface.source.x}-${surface.source.y}`;
      if (!ball.cooldowns[key]) {
        const angle = surface.source.angle * DEG;
        const direction = { x: Math.sin(angle), y: -Math.cos(angle) };
        const impulse = 930;
        ball.vx = ball.vx * 0.12 + direction.x * impulse;
        ball.vy = ball.vy * 0.12 + direction.y * impulse;
        ball.x += direction.x * 8;
        ball.y += direction.y * 8;
        ball.cooldowns[key] = 0.36;
        this.lastPhysicsEvent = `spring@${this.runTime.toFixed(2)}`;
        this.sound.spring();
        this.spawnParticles(ball.x, ball.y, PARTS.spring.color, 17, 190, direction);
      }
    }
    return true;
  }

  collideRoundBody(ball, part, radius, restitution) {
    const dx = ball.x - part.x;
    const dy = ball.y - part.y;
    const dist = Math.hypot(dx, dy);
    const desired = radius + ball.radius;
    if (dist >= desired) return false;
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : -1;
    ball.x = part.x + nx * desired;
    ball.y = part.y + ny * desired;
    const velocity = ball.vx * nx + ball.vy * ny;
    if (velocity < 0) {
      ball.vx -= (1 + restitution) * velocity * nx;
      ball.vy -= (1 + restitution) * velocity * ny;
    }
    return true;
  }

  collideBumper(ball, part) {
    const radius = PARTS.bumper.radius;
    const dx = ball.x - part.x;
    const dy = ball.y - part.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= radius + ball.radius) return false;
    const key = part.id || `${part.x}-${part.y}`;
    if (!ball.cooldowns[key]) {
      const angle = part.angle * DEG;
      const direction = { x: Math.cos(angle), y: Math.sin(angle) };
      ball.x = part.x + direction.x * (radius + ball.radius + 5);
      ball.y = part.y + direction.y * (radius + ball.radius + 5);
      ball.vx = direction.x * 825;
      ball.vy = direction.y * 825;
      ball.cooldowns[key] = 0.34;
      this.lastPhysicsEvent = `bumper@${this.runTime.toFixed(2)}`;
      this.sound.bumper();
      this.spawnParticles(ball.x, ball.y, PARTS.bumper.color, 20, 210, direction);
    }
    return true;
  }

  ballHitsHazard(ball, area) {
    const nearestX = clamp(ball.x, area.x, area.x + area.w);
    const nearestY = clamp(ball.y, area.y, area.y + area.h);
    return Math.hypot(ball.x - nearestX, ball.y - nearestY) < ball.radius * 0.72;
  }

  failSimulation(message) {
    if (this.mode !== 'running') return;
    this.mode = 'failed';
    this.lastPhysicsEvent = `failed:${this.lastPhysicsEvent}@${this.runTime.toFixed(2)}`;
    this.sound.fail();
    this.spawnParticles(this.ball.x, this.ball.y, '#ff6b68', 30, 230);
    this.showStageMessage(`${message} Neuer Versuch?`, 'error', 5000);
    this.announce(message);
    this.updateUI();
  }

  completeLevel() {
    if (this.mode !== 'running') return;
    this.mode = 'complete';
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.x = this.level.goal.x;
    this.ball.y = this.level.goal.y;
    this.sound.success();
    this.spawnParticles(this.ball.x, this.ball.y, '#ffbf52', 54, 280);

    const used = this.placements.length;
    const isCampaign = this.level.kind === 'campaign';
    const stars = isCampaign ? 1 + Number(used <= this.level.par) + Number(this.runTime <= this.level.timePar) : 0;
    const score = isCampaign
      ? Math.round(1000 + stars * 400 + Math.max(0, this.level.par - used) * 130 + Math.max(0, this.level.timePar - this.runTime) * 35)
      : 0;

    if (isCampaign) {
      const previous = this.progress.levels[this.level.id];
      if (!previous || score > previous.score) {
        this.progress.levels[this.level.id] = {
          stars,
          score,
          time: Number(this.runTime.toFixed(2)),
          parts: used
        };
      } else if (stars > previous.stars) {
        previous.stars = stars;
      }
      this.progress.unlocked = Math.max(this.progress.unlocked, Math.min(LEVELS.length, this.levelIndex + 2));
      this.saveProgress();
      this.updateLevelRail();
      this.updateMissionUI();
    }

    this.cancelCompletionPresentation();
    this.completeDialogTimer = setTimeout(() => {
      this.completeDialogTimer = null;
      if (this.mode === 'complete') this.showCompleteDialog({ stars, score, used });
    }, this.reducedMotion ? 40 : 650);
    this.announce(isCampaign ? `Auftrag erfüllt. ${stars} Sterne.` : 'Experiment geglückt.');
    this.updateUI();
  }

  showCompleteDialog(result) {
    const sandbox = this.level.kind === 'sandbox';
    this.dom.completeTitle.textContent = sandbox ? 'Experiment geglückt!' : 'Auftrag erfüllt!';
    this.dom.completeStars.replaceChildren();
    for (let index = 0; index < 3; index += 1) {
      const star = document.createElement('span');
      star.textContent = '★';
      star.classList.toggle('earned', index < result.stars);
      this.dom.completeStars.append(star);
    }
    this.dom.completeStars.hidden = sandbox;
    this.dom.completeTime.textContent = formatTime(this.runTime);
    this.dom.completeParts.textContent = sandbox ? String(result.used) : `${result.used} / ${this.level.par}`;
    this.dom.completeScore.textContent = sandbox ? 'FREI' : result.score.toLocaleString('de-DE');
    const allCampaignDone = this.levelIndex === CAMPAIGN_COUNT - 1;
    this.dom.completeCopy.textContent = sandbox
      ? 'Die Zielbuchse reagiert – jetzt bau ruhig weiter.'
      : result.stars === 3
        ? 'Perfekt austariert. Dieses Werk läuft auf Laborstandard.'
        : 'Stabil gelöst. Für weitere Sterne kannst du Teile oder Zeit sparen.';
    this.dom.nextLevelButton.firstChild.textContent = sandbox ? 'WEITERBAUEN ' : allCampaignDone ? 'FREIES LABOR ' : 'NÄCHSTER AUFTRAG ';
    this.openDialog(this.dom.completeDialog);
  }

  nextLevel() {
    this.closeDialog(this.dom.completeDialog);
    if (this.level.kind === 'sandbox') {
      this.resetSimulation();
      return;
    }
    this.loadLevel(Math.min(this.levelIndex + 1, LEVELS.length - 1));
  }

  spawnParticles(x, y, color, count, speed = 100, bias = null) {
    const capped = this.reducedMotion ? Math.min(4, count) : count;
    for (let index = 0; index < capped; index += 1) {
      const angle = Math.random() * TAU;
      const magnitude = speed * (0.25 + Math.random() * 0.75);
      const biasStrength = bias ? speed * 0.42 : 0;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * magnitude + (bias?.x || 0) * biasStrength,
        vy: Math.sin(angle) * magnitude + (bias?.y || 0) * biasStrength,
        life: 0.35 + Math.random() * 0.55,
        maxLife: 0.9,
        size: 1.2 + Math.random() * 2.8,
        color
      });
    }
    if (this.particles.length > 220) this.particles.splice(0, this.particles.length - 220);
  }

  updateParticles(dt) {
    for (const particle of this.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.pow(0.975, dt * 60);
      particle.vy = particle.vy * Math.pow(0.975, dt * 60) + 42 * dt;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
  }

  updateUI() {
    this.updateDynamicUI();
    this.refreshPartsList();
    this.updateSelectionUI();
    this.updateCoach();
    const building = this.mode === 'build';
    this.dom.undoButton.disabled = !building || !this.history.length;
    this.dom.clearButton.disabled = !building || !this.placements.length;
    this.dom.resetButton.disabled = this.mode === 'complete' || (building && this.runTime === 0);
    this.canvas.classList.toggle('running', !building);
  }

  updateDynamicUI() {
    this.dom.timerValue.textContent = formatTime(this.runTime);
    this.dom.usedValue.textContent = String(this.placements.length);
    const modeLabels = {
      build: ['BAUPHASE', 'Labor bereit'],
      running: ['SIMULATION', 'Maschine läuft'],
      paused: ['PAUSIERT', 'Simulation pausiert'],
      failed: ['KERN VERLOREN', 'Neuer Versuch bereit'],
      complete: ['STABIL', 'Reaktion erfolgreich']
    };
    const [phase, status] = modeLabels[this.mode];
    this.dom.phaseBadge.lastChild.textContent = ` ${phase}`;
    this.dom.phaseBadge.classList.toggle('running', this.mode === 'running');
    this.dom.statusText.textContent = status;
    const buttonConfig = {
      build: ['▶', 'MASCHINE STARTEN', 'Leertaste'],
      running: ['Ⅱ', 'PAUSIEREN', 'Leertaste'],
      paused: ['▶', 'WEITERLAUFEN', 'Leertaste'],
      failed: ['↺', 'NEUER VERSUCH', 'Bauplan bleibt'],
      complete: ['✓', 'REAKTION STABIL', 'Geschafft']
    }[this.mode];
    const [symbol, label, sublabel] = buttonConfig;
    this.dom.runButton.querySelector('.run-symbol').textContent = symbol;
    this.dom.runButton.querySelector('strong').textContent = label;
    this.dom.runButton.querySelector('small').textContent = sublabel;
    this.dom.runButton.classList.toggle('running', this.mode === 'running' || this.mode === 'paused');
    this.dom.runButton.disabled = this.mode === 'complete';
    this.dom.speedLabel.textContent = `${this.speed}×`;
    document.documentElement.dataset.gameMode = this.mode;
    document.documentElement.dataset.levelId = this.level.id;
    document.documentElement.dataset.runTime = this.runTime.toFixed(2);
    document.documentElement.dataset.ball = this.ball
      ? `${this.ball.x.toFixed(1)},${this.ball.y.toFixed(1)},${this.ball.vx.toFixed(1)},${this.ball.vy.toFixed(1)}`
      : '';
    document.documentElement.dataset.switches = [...this.switchState.entries()]
      .map(([channel, active]) => `${channel}:${active ? 1 : 0}`)
      .join(',');
    document.documentElement.dataset.lastEvent = this.lastPhysicsEvent;
    const placements = this.placements.length
      ? this.placements.map((part) => `${PARTS[part.type].name} bei X ${Math.round(part.x)}, Y ${Math.round(part.y)}, Winkel ${Math.round(part.angle)} Grad`).join('; ')
      : 'Noch keine eigenen Bauteile.';
    this.dom.boardDescription.textContent = `${this.level.name}. Zielbuchse bei X ${this.level.goal.x}, Y ${this.level.goal.y}. ${placements}`;
    this.canvas.setAttribute('aria-label', `${this.level.name}, ${this.mode === 'build' ? 'Bauphase' : 'Simulation'}. ${this.activeTool ? `${PARTS[this.activeTool].name} gewählt. Pfeiltasten bewegen, Enter platziert.` : 'Wähle ein Bauteil aus dem Magazin.'}`);
  }

  updateSelectionUI() {
    const selected = this.placements.find((item) => item.id === this.selectedId);
    const type = selected?.type || this.activeTool;
    if (type) {
      const definition = PARTS[type];
      const angle = selected?.angle ?? this.toolAngles[type];
      this.dom.selectionIcon.textContent = definition.icon;
      this.dom.selectionIcon.style.color = definition.color;
      this.dom.selectionName.textContent = selected ? definition.name : `${definition.name} platzieren`;
      this.dom.selectionHint.textContent = `${Math.round(angle)}° · ${selected ? 'Ziehen zum Verschieben' : 'Klick ins Spielfeld'}`;
    } else {
      this.dom.selectionIcon.textContent = '⌁';
      this.dom.selectionIcon.style.color = '';
      this.dom.selectionName.textContent = 'Kein Teil gewählt';
      this.dom.selectionHint.textContent = 'Wähle ein Teil aus dem Magazin.';
    }
    const canRotate = this.mode === 'build' && Boolean(type);
    this.dom.rotateLeftButton.disabled = !canRotate;
    this.dom.rotateRightButton.disabled = !canRotate;
    this.dom.deleteButton.disabled = this.mode !== 'build' || !selected;
  }

  updateCoach() {
    if (this.levelIndex !== 0 || this.progress.levels[this.level.id] || this.mode === 'complete') {
      this.dom.coachmark.hidden = true;
      return;
    }
    let index = 0;
    if (this.activeTool || this.placements.length) index = 1;
    if (this.placements.length >= 3) index = 2;
    if (this.mode !== 'build') {
      this.dom.coachmark.hidden = true;
      return;
    }
    this.dom.coachStep.textContent = String(index + 1);
    this.dom.coachText.textContent = this.level.coach[index];
    this.dom.coachmark.hidden = false;
  }

  showStageMessage(message, type = '', duration = 2500) {
    clearTimeout(this.stageMessageTimer);
    this.dom.stageMessage.textContent = message;
    this.dom.stageMessage.className = `stage-message visible${type ? ` ${type}` : ''}`;
    this.stageMessageTimer = setTimeout(() => this.dom.stageMessage.classList.remove('visible'), duration);
  }

  toast(message, type = '') {
    clearTimeout(this.toastTimer);
    this.dom.toast.textContent = message;
    this.dom.toast.className = `toast visible${type ? ` ${type}` : ''}`;
    this.toastTimer = setTimeout(() => this.dom.toast.classList.remove('visible'), 2700);
  }

  announce(message) {
    this.dom.srStatus.textContent = '';
    requestAnimationFrame(() => { this.dom.srStatus.textContent = message; });
  }

  render() {
    const ctx = this.context;
    ctx.clearRect(0, 0, WORLD.width, WORLD.height);
    this.drawBackground(ctx);
    this.drawHazards(ctx);
    this.drawForceFields(ctx);
    this.drawTerrain(ctx);
    this.drawSwitchesAndGates(ctx);
    this.drawGoal(ctx);
    this.drawSpawn(ctx);
    for (const part of this.level.fixed) this.drawPart(ctx, part, { fixed: true });
    for (const part of this.placements) this.drawPart(ctx, part, { selected: part.id === this.selectedId });
    if (this.mode === 'build' && this.activeTool && this.pointer.inside) this.drawPlacementGhost(ctx);
    if (this.hintGhost) this.drawHint(ctx);
    this.drawBall(ctx);
    this.drawParticles(ctx);
    this.drawVignette(ctx);
  }

  drawBackground(ctx) {
    const gradient = ctx.createLinearGradient(0, 0, WORLD.width, WORLD.height);
    gradient.addColorStop(0, '#0c2029');
    gradient.addColorStop(0.58, '#081820');
    gradient.addColorStop(1, '#061118');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    const glow = ctx.createRadialGradient(480, 260, 20, 480, 280, 560);
    glow.addColorStop(0, rgba(this.level.accent, 0.075));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    ctx.save();
    for (let x = 0; x <= WORLD.width; x += 20) {
      const major = x % 100 === 0;
      ctx.strokeStyle = major ? 'rgba(116, 171, 175, 0.095)' : 'rgba(116, 171, 175, 0.036)';
      ctx.lineWidth = major ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, WORLD.height);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD.height; y += 20) {
      const major = y % 100 === 0;
      ctx.strokeStyle = major ? 'rgba(116, 171, 175, 0.095)' : 'rgba(116, 171, 175, 0.036)';
      ctx.lineWidth = major ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(WORLD.width, y + 0.5);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.strokeStyle = 'rgba(111, 162, 164, 0.22)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-15, 65);
    ctx.lineTo(70, 65);
    ctx.quadraticCurveTo(92, 65, 92, 87);
    ctx.lineTo(92, 100);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(850, 0);
    ctx.lineTo(850, 54);
    ctx.quadraticCurveTo(850, 74, 870, 74);
    ctx.lineTo(975, 74);
    ctx.stroke();
    for (let index = 0; index < 14; index += 1) {
      const x = (index * 173 + this.levelIndex * 67) % WORLD.width;
      const y = 34 + ((index * 97 + this.levelIndex * 41) % 470);
      ctx.fillStyle = index % 3 ? 'rgba(96, 180, 178, 0.22)' : rgba(this.level.accent, 0.3);
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(158, 199, 198, 0.3)';
    ctx.font = '700 9px "Cascadia Mono", monospace';
    ctx.fillText(`SEKTOR ${String(this.level.number).padStart(2, '0')}  //  ${this.level.id.toUpperCase()}`, 24, 28);
    ctx.textAlign = 'right';
    ctx.fillText('FLUXFELD  960×600', WORLD.width - 24, 28);
    ctx.textAlign = 'left';
  }

  drawHazards(ctx) {
    for (const area of this.level.hazards) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(area.x, area.y, area.w, area.h);
      ctx.clip();
      const gradient = ctx.createLinearGradient(0, area.y, 0, area.y + area.h);
      gradient.addColorStop(0, 'rgba(255, 92, 74, 0.65)');
      gradient.addColorStop(0.3, 'rgba(177, 48, 55, 0.33)');
      gradient.addColorStop(1, 'rgba(52, 12, 23, 0.28)');
      ctx.fillStyle = gradient;
      ctx.fillRect(area.x, area.y, area.w, area.h);
      ctx.strokeStyle = 'rgba(255, 137, 94, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = area.x - 15; x <= area.x + area.w + 15; x += 8) {
        const y = area.y + Math.sin(x * 0.05 + this.ambientTime * 3.2) * 3;
        if (x === area.x - 15) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  drawTerrain(ctx) {
    for (const segment of this.level.terrain) {
      const angle = Math.atan2(segment.y2 - segment.y1, segment.x2 - segment.x1);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(1, 8, 12, 0.7)';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(segment.x1, segment.y1 + 5);
      ctx.lineTo(segment.x2, segment.y2 + 5);
      ctx.stroke();
      ctx.strokeStyle = segment.kind === 'conveyor' ? '#3e6969' : '#6d6150';
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(segment.x1, segment.y1);
      ctx.lineTo(segment.x2, segment.y2);
      ctx.stroke();
      ctx.strokeStyle = segment.kind === 'conveyor' ? '#68b6b0' : '#b59a6d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(segment.x1, segment.y1 - 2);
      ctx.lineTo(segment.x2, segment.y2 - 2);
      ctx.stroke();
      if (segment.kind === 'conveyor') {
        const length = Math.hypot(segment.x2 - segment.x1, segment.y2 - segment.y1);
        ctx.translate(segment.x1, segment.y1);
        ctx.rotate(angle);
        ctx.fillStyle = 'rgba(130, 239, 224, 0.7)';
        for (let x = 20; x < length - 8; x += 32) {
          const offset = (this.ambientTime * (segment.speed || 100) * 0.35) % 32;
          ctx.beginPath();
          ctx.moveTo((x + offset) % length, -5);
          ctx.lineTo((x + offset + 8) % length, 0);
          ctx.lineTo((x + offset) % length, 5);
          ctx.fill();
        }
      }
      ctx.restore();
      for (const endpoint of [{ x: segment.x1, y: segment.y1 }, { x: segment.x2, y: segment.y2 }]) {
        ctx.fillStyle = '#17262a';
        ctx.beginPath();
        ctx.arc(endpoint.x, endpoint.y, 5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#d3b77f';
        ctx.beginPath();
        ctx.arc(endpoint.x - 1, endpoint.y - 1, 1.6, 0, TAU);
        ctx.fill();
      }
    }
  }

  drawSwitchesAndGates(ctx) {
    for (const plate of this.level.switches) {
      const active = this.switchState.get(plate.channel);
      ctx.save();
      ctx.translate(plate.x, plate.y);
      ctx.shadowBlur = active ? 18 : 6;
      ctx.shadowColor = active ? this.level.accent : '#ffb84d';
      ctx.fillStyle = active ? rgba(this.level.accent, 0.9) : '#5c4c37';
      ctx.fillRect(-plate.width / 2, -6, plate.width, 12);
      ctx.fillStyle = active ? '#d9fff8' : '#ffca6d';
      ctx.fillRect(-plate.width / 2 + 8, -9, plate.width - 16, 4);
      ctx.restore();
      ctx.fillStyle = active ? rgba(this.level.accent, 0.85) : 'rgba(255, 190, 91, 0.68)';
      ctx.font = '700 8px "Cascadia Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(active ? 'RELAIS AKTIV' : 'RELAIS', plate.x, plate.y - 16);
      ctx.textAlign = 'left';
    }

    for (const gate of this.level.gates) {
      const progress = this.gateProgress.get(gate.id) || 0;
      const offset = progress * (gate.height + 28);
      const top = gate.y - offset;
      ctx.save();
      ctx.strokeStyle = 'rgba(112, 154, 156, 0.36)';
      ctx.lineWidth = 3;
      ctx.strokeRect(gate.x - 5, gate.y - 24, gate.width + 10, gate.height + 48);
      ctx.shadowBlur = 18;
      ctx.shadowColor = rgba(this.level.accent, 0.45);
      const gradient = ctx.createLinearGradient(gate.x, top, gate.x + gate.width, top);
      gradient.addColorStop(0, '#23363a');
      gradient.addColorStop(0.5, '#9bc2be');
      gradient.addColorStop(1, '#263a3e');
      ctx.fillStyle = gradient;
      ctx.fillRect(gate.x, top, gate.width, gate.height);
      ctx.fillStyle = rgba(this.level.accent, 0.9);
      for (let y = top + 12; y < top + gate.height; y += 25) ctx.fillRect(gate.x + 4, y, gate.width - 8, 3);
      ctx.restore();
    }
  }

  drawGoal(ctx) {
    const goal = this.level.goal;
    const pulse = 0.5 + Math.sin(this.ambientTime * 3.1) * 0.5;
    ctx.save();
    ctx.translate(goal.x, goal.y);
    ctx.shadowColor = '#ffbd55';
    ctx.shadowBlur = 18 + pulse * 8;
    ctx.strokeStyle = 'rgba(255, 190, 86, 0.25)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, goal.radius + 8, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 6;
    ctx.strokeStyle = '#ffc965';
    ctx.lineWidth = 4;
    ctx.setLineDash([13, 8]);
    ctx.lineDashOffset = -this.ambientTime * 22;
    ctx.beginPath();
    ctx.arc(0, 0, goal.radius, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 231, 166, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, goal.radius - 9, 0, TAU);
    ctx.stroke();
    for (let index = 0; index < 4; index += 1) {
      const angle = this.ambientTime * 0.7 + index * Math.PI / 2;
      ctx.fillStyle = index % 2 ? '#fff0bc' : '#ff9f43';
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * (goal.radius + 8), Math.sin(angle) * (goal.radius + 8), 3, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 211, 122, 0.75)';
    ctx.font = '700 8px "Cascadia Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ZIELBUCHSE', goal.x, goal.y - goal.radius - 17);
    ctx.textAlign = 'left';
  }

  drawSpawn(ctx) {
    const spawn = this.level.spawn;
    ctx.save();
    ctx.translate(spawn.x, spawn.y);
    ctx.strokeStyle = 'rgba(67, 230, 208, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = this.ambientTime * 7;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, TAU);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(100, 211, 201, 0.62)';
    ctx.font = '700 8px "Cascadia Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('START', spawn.x, spawn.y - 36);
    ctx.textAlign = 'left';
  }

  drawForceFields(ctx) {
    const allParts = [...this.level.fixed, ...this.placements];
    for (const part of allParts) {
      if (part.type === 'fan') {
        const angle = part.angle * DEG;
        const range = 245;
        const near = 34;
        const far = 112;
        ctx.save();
        ctx.translate(part.x, part.y);
        ctx.rotate(angle);
        const gradient = ctx.createLinearGradient(0, 0, range, 0);
        gradient.addColorStop(0, rgba(PARTS.fan.color, this.mode === 'build' ? 0.12 : 0.17));
        gradient.addColorStop(1, 'rgba(103, 233, 240, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(8, -near);
        ctx.lineTo(range, -far);
        ctx.lineTo(range, far);
        ctx.lineTo(8, near);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = rgba(PARTS.fan.color, 0.22);
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 9]);
        ctx.lineDashOffset = -this.ambientTime * (this.mode === 'running' ? 38 : 12);
        for (let y = -18; y <= 18; y += 18) {
          ctx.beginPath();
          ctx.moveTo(28, y);
          ctx.lineTo(range - 10, y * 2.9);
          ctx.stroke();
        }
        ctx.restore();
      } else if (part.type === 'magnet') {
        ctx.save();
        ctx.translate(part.x, part.y);
        ctx.strokeStyle = rgba(PARTS.magnet.color, this.mode === 'build' ? 0.24 : 0.3);
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 8]);
        ctx.lineDashOffset = this.ambientTime * 18;
        [88, 142, 205].forEach((radius) => {
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, TAU);
          ctx.stroke();
        });
        ctx.restore();
      }
    }
  }

  drawPart(ctx, part, options = {}) {
    const definition = PARTS[part.type];
    const color = definition.color;
    const selected = options.selected && this.mode === 'build';
    ctx.save();
    ctx.translate(part.x, part.y);
    ctx.rotate(part.angle * DEG);
    if (selected) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
    }

    if (part.type === 'plank') {
      const half = definition.length / 2;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0, 5, 8, 0.6)';
      ctx.lineWidth = definition.thickness + 9;
      ctx.beginPath(); ctx.moveTo(-half, 5); ctx.lineTo(half, 5); ctx.stroke();
      const gradient = ctx.createLinearGradient(0, -8, 0, 8);
      gradient.addColorStop(0, '#ffe09a');
      gradient.addColorStop(0.28, color);
      gradient.addColorStop(1, '#805421');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = definition.thickness;
      ctx.beginPath(); ctx.moveTo(-half, 0); ctx.lineTo(half, 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.48)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-half + 7, -3); ctx.lineTo(half - 7, -3); ctx.stroke();
      [-half + 10, half - 10].forEach((x) => {
        ctx.fillStyle = '#1c2929';
        ctx.beginPath(); ctx.arc(x, 0, 4.1, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffe3a4';
        ctx.beginPath(); ctx.arc(x - 1, -1, 1.2, 0, TAU); ctx.fill();
      });
    } else if (part.type === 'spring') {
      const half = definition.length / 2;
      ctx.fillStyle = '#2e3437';
      ctx.fillRect(-half, -7, definition.length, 17);
      ctx.fillStyle = color;
      ctx.fillRect(-half, -9, definition.length, 8);
      ctx.fillStyle = '#ffd1c9';
      ctx.fillRect(-half + 6, -8, definition.length - 12, 2);
      ctx.strokeStyle = '#9d493f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = -half + 7; x <= half - 7; x += 7) {
        const y = x % 14 === 0 ? 10 : 18;
        if (x === -half + 7) ctx.moveTo(x, 10); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -39);
      ctx.lineTo(-8, -24);
      ctx.lineTo(8, -24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rgba(color, 0.65);
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, -34); ctx.stroke();
    } else if (part.type === 'fan') {
      ctx.fillStyle = '#12262c';
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, definition.radius, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.save();
      ctx.rotate(this.ambientTime * (this.mode === 'running' ? 10 : 2.2));
      for (let index = 0; index < 4; index += 1) {
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = index % 2 ? '#b8fbff' : color;
        ctx.beginPath();
        ctx.moveTo(3, 0);
        ctx.quadraticCurveTo(18, -7, 18, -17);
        ctx.quadraticCurveTo(5, -14, 0, -4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#d9ffff';
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(37, 0); ctx.lineTo(28, -6); ctx.lineTo(28, 6); ctx.closePath(); ctx.fill();
    } else if (part.type === 'magnet') {
      ctx.lineCap = 'square';
      ctx.strokeStyle = '#493879';
      ctx.lineWidth = 17;
      ctx.beginPath(); ctx.arc(0, 0, 22, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-22, 19); ctx.moveTo(22, 0); ctx.lineTo(22, 19); ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 11;
      ctx.beginPath(); ctx.arc(0, 0, 22, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-22, 19); ctx.moveTo(22, 0); ctx.lineTo(22, 19); ctx.stroke();
      ctx.fillStyle = '#ff716d'; ctx.fillRect(-29, 14, 14, 10);
      ctx.fillStyle = '#68ddea'; ctx.fillRect(15, 14, 14, 10);
      ctx.fillStyle = '#fff';
      ctx.font = '800 8px sans-serif';
      ctx.fillText('N', -26, 22); ctx.fillText('S', 18, 22);
      ctx.strokeStyle = rgba(color, 0.68);
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(45, 0); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e9ddff';
      ctx.beginPath(); ctx.moveTo(48, 0); ctx.lineTo(39, -6); ctx.lineTo(39, 6); ctx.closePath(); ctx.fill();
    } else if (part.type === 'bumper') {
      const pulse = 0.5 + Math.sin(this.ambientTime * 5 + part.x) * 0.5;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8 + pulse * 9;
      ctx.fillStyle = '#112a25';
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, definition.radius, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = rgba(color, 0.48);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.stroke();
      for (let index = 0; index < 8; index += 1) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = index % 2 ? '#1d4b3e' : '#b4ffb2';
        ctx.fillRect(24, -2, 8, 4);
      }
      ctx.fillStyle = '#e6ffe3';
      ctx.beginPath();
      ctx.moveTo(44, 0); ctx.lineTo(31, -8); ctx.lineTo(31, 8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba(color, 0.62);
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(42, 0); ctx.stroke();
    }

    if (options.fixed || part.locked) {
      ctx.rotate(-part.angle * DEG);
      ctx.fillStyle = 'rgba(226, 241, 237, 0.7)';
      ctx.font = '700 8px "Cascadia Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('FIX', 0, definition.radius ? definition.radius + 18 : 28);
    }
    ctx.restore();

    if (selected) this.drawSelection(ctx, part);
  }

  drawSelection(ctx, part) {
    const definition = PARTS[part.type];
    const width = definition.length || definition.radius * 2;
    const height = definition.length ? 44 : definition.radius * 2 + 18;
    ctx.save();
    ctx.translate(part.x, part.y);
    ctx.rotate(part.angle * DEG);
    ctx.strokeStyle = rgba(definition.color, 0.8);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(-width / 2 - 9, -height / 2 - 9, width + 18, height + 18);
    ctx.setLineDash([]);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => {
      ctx.fillStyle = '#dffff9';
      ctx.fillRect(x * (width / 2 + 9) - 3, y * (height / 2 + 9) - 3, 6, 6);
    });
    ctx.restore();
  }

  drawPlacementGhost(ctx) {
    const type = this.activeTool;
    const ghost = {
      type,
      x: snap(this.pointer.x),
      y: snap(this.pointer.y),
      angle: this.toolAngles[type]
    };
    const valid = this.validPlacement(ghost);
    ctx.save();
    ctx.globalAlpha = valid ? 0.58 : 0.32;
    if (!valid) ctx.filter = 'sepia(1) saturate(4) hue-rotate(310deg)';
    this.drawPart(ctx, ghost);
    ctx.restore();
    ctx.fillStyle = valid ? 'rgba(108, 255, 229, 0.8)' : 'rgba(255, 112, 105, 0.85)';
    ctx.font = '700 9px "Cascadia Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(valid ? 'KLICK ZUM MONTIEREN' : 'SPERRZONE', ghost.x, ghost.y + 58);
    ctx.textAlign = 'left';
  }

  drawHint(ctx) {
    const hint = this.hintGhost;
    const definition = PARTS[hint.type];
    const pulse = 0.35 + (Math.sin((this.ambientTime - hint.started) * 4.5) + 1) * 0.22;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.translate(hint.x, hint.y);
    ctx.rotate(hint.angle * DEG);
    ctx.strokeStyle = '#cffff6';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 7]);
    ctx.lineDashOffset = -this.ambientTime * 20;
    if (definition.length) {
      ctx.strokeRect(-definition.length / 2 - 8, -18, definition.length + 16, 36);
    } else {
      ctx.beginPath(); ctx.arc(0, 0, definition.radius + 11, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(definition.radius + 34, 0); ctx.stroke();
    }
    ctx.restore();
  }

  drawBall(ctx) {
    const ball = this.ball;
    if (!ball) return;
    ctx.save();
    for (let index = 0; index < ball.trail.length; index += 1) {
      const point = ball.trail[index];
      const alpha = (index / Math.max(1, ball.trail.length)) * point.life * 0.34;
      ctx.fillStyle = rgba(ball.metal ? '#b7d8ff' : '#43e6d0', alpha);
      ctx.beginPath();
      ctx.arc(point.x, point.y, ball.radius * (0.25 + index / Math.max(1, ball.trail.length) * 0.45), 0, TAU);
      ctx.fill();
    }

    ctx.translate(ball.x, ball.y);
    const pulse = 1 + Math.sin(this.ambientTime * 5.2) * 0.05;
    ctx.scale(pulse, pulse);
    ctx.shadowColor = ball.metal ? '#8cbfff' : '#3cf4dc';
    ctx.shadowBlur = 24;
    const gradient = ctx.createRadialGradient(-5, -6, 2, 0, 0, ball.radius + 2);
    if (ball.metal) {
      gradient.addColorStop(0, '#f5fbff');
      gradient.addColorStop(0.28, '#a9ccef');
      gradient.addColorStop(0.68, '#4d718e');
      gradient.addColorStop(1, '#1d3443');
    } else {
      gradient.addColorStop(0, '#effffb');
      gradient.addColorStop(0.25, '#7af5df');
      gradient.addColorStop(0.68, '#1da4a0');
      gradient.addColorStop(1, '#09505c');
    }
    ctx.fillStyle = gradient;
    ctx.beginPath(); ctx.arc(0, 0, ball.radius, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = ball.metal ? 'rgba(225,245,255,0.7)' : 'rgba(225,255,249,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, ball.radius - 1, 0, TAU); ctx.stroke();
    if (ball.metal) {
      ctx.strokeStyle = 'rgba(18,51,70,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 7, -0.8, 2.4); ctx.stroke();
      ctx.fillStyle = '#dcefff';
      ctx.beginPath(); ctx.arc(5, -5, 2, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath(); ctx.arc(-5, -6, 3.2, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  drawParticles(ctx) {
    ctx.save();
    for (const particle of this.particles) {
      const alpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color;
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * alpha, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawVignette(ctx) {
    const gradient = ctx.createRadialGradient(WORLD.width / 2, WORLD.height / 2, 190, WORLD.width / 2, WORLD.height / 2, 590);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.75, 'rgba(0,0,0,0.08)');
    gradient.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  }

  installDebugHook() {
    window.__fluxwerk = {
      snapshot: () => ({
        levelIndex: this.levelIndex,
        levelId: this.level.id,
        mode: this.mode,
        runTime: Number(this.runTime.toFixed(3)),
        placements: deepCopy(this.placements),
        ball: this.ball ? { x: this.ball.x, y: this.ball.y, vx: this.ball.vx, vy: this.ball.vy, metal: this.ball.metal } : null,
        switches: Object.fromEntries(this.switchState),
        unlocked: this.progress.unlocked
      }),
      loadLevel: (index) => this.loadLevel(index, { force: true }),
      loadHintSolution: () => {
        this.mode = 'build';
        this.placements = this.level.hint.map((hint) => ({ ...hint, id: `debug-${this.idCounter++}` }));
        this.selectedId = null;
        this.activeTool = null;
        this.history = [];
        this.refreshPartsList();
        this.updateUI();
        return deepCopy(this.placements);
      },
      start: () => this.startSimulation(),
      reset: () => this.resetSimulation(),
      complete: () => this.completeLevel(),
      clearProgress: () => {
        localStorage.removeItem(STORAGE_KEY);
        this.progress = { unlocked: 1, levels: {}, muted: false, seenIntro: false, lastLevel: 0 };
        this.loadLevel(0, { force: true });
      }
    };
  }

  runQaScenario() {
    if (!this.qaMode) return;
    const requested = Number(this.qaParams.get('level') || 0);
    this.progress.unlocked = LEVELS.length;
    this.speed = 8;
    this.loadLevel(clamp(requested, 0, LEVELS.length - 1), { force: true, announce: false });
    if (this.qaParams.get('solution') === '1') {
      this.placements = this.level.hint.map((hint) => ({ ...hint, id: `qa-${this.idCounter++}` }));
      this.refreshPartsList();
      this.updateUI();
    }
    if (this.qaParams.get('start') === '1') this.startSimulation();
  }
}

const game = new FluxwerkGame();
game.installDebugHook();
game.runQaScenario();

export { game };
