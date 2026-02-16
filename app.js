// Simple state machine for the Ramadan game

const GameState = {
  START: "START",
  SETUP: "SETUP",
  LETTER: "LETTER",
  CATEGORY: "CATEGORY",
  TEAM_TURN: "TEAM_TURN",
  TIMER: "TIMER",
};

let currentState = GameState.START;

const STORAGE_KEY = "ramadan_green_hat_game_v1";

const ARABIC_LETTERS = [
  "أ",
  "ب",
  "ت",
  "ث",
  "ج",
  "ح",
  "خ",
  "د",
  "ذ",
  "ر",
  "ز",
  "س",
  "ش",
  "ص",
  "ض",
  "ط",
  "ظ",
  "ع",
  "غ",
  "ف",
  "ق",
  "ك",
  "ل",
  "م",
  "ن",
  "ه",
  "و",
  "ي",
];

const DEFAULT_CATEGORIES = [
  "أكلة رمضانية",
  "بلد / دولة",
  "اسم ولد",
  "اسم بنت",
  "حيوان",
  "مدينة",
  "شيء في البيت",
  "مهنة",
  "كلمة تنتهي بالحرف المختار",
  "شيء يبدأ وينتهي بالحرف المختار",
  "طبق شعبي",
];

let state = {
  teamRedName: "الفريق الأحمر",
  teamBlueName: "الفريق الأزرق",
  teamRedScore: 0,
  teamBlueScore: 0,
  usedLetters: [],
  currentLetter: null,
  currentCategory: null,
  currentTeam: null, // "red" | "blue"
  categories: DEFAULT_CATEGORIES.slice(),
  soundEnabled: true,
};

// Simple sound manager using Web Audio API
let audioCtx = null;

function ensureAudioContext() {
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext || null;
    if (!AudioContextClass) return null;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playTone(frequency, durationMs = 220, type = "sine", gainValue = 0.2) {
  if (!state.soundEnabled) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.value = gainValue;

  osc.connect(gain);
  gain.connect(ctx.destination);

  const now = ctx.currentTime;
  osc.start(now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationMs / 1000);
  osc.stop(now + durationMs / 1000);
}

const Sound = {
  click() {
    playTone(420, 90, "triangle", 0.18);
  },
  select() {
    playTone(650, 120, "sine", 0.22);
  },
  good() {
    playTone(440, 120, "sine", 0.22);
    setTimeout(() => playTone(660, 180, "triangle", 0.25), 90);
  },
  bad() {
    playTone(220, 200, "sawtooth", 0.18);
  },
  tick() {
    playTone(1150, 40, "square", 0.12);
  },
  finalBeep() {
    playTone(180, 260, "square", 0.3);
  },
};

// Timer variables
let timerInterval = null;
let timerRemaining = 0;
let timerDuration = 10;
const FULL_DASH_ARRAY = 264; // 2πr ~ 2 * π * 42

// DOM helpers
const $ = (id) => document.getElementById(id);

const screens = {
  [GameState.START]: $("screen-start"),
  [GameState.SETUP]: $("screen-setup"),
  [GameState.LETTER]: $("screen-letter"),
  [GameState.CATEGORY]: $("screen-category"),
  [GameState.TEAM_TURN]: $("screen-team-turn"),
  [GameState.TIMER]: $("screen-timer"),
};

// Load & Save
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    state = {
      ...state,
      ...data,
    };
    // Ensure categories field exists
    if (!Array.isArray(state.categories) || state.categories.length === 0) {
      state.categories = DEFAULT_CATEGORIES.slice();
    }
  } catch (e) {
    console.warn("Failed to load game state:", e);
  }
}

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Failed to save game state:", e);
  }
}

// UI
function setScreen(nextState) {
  currentState = nextState;
  Object.values(screens).forEach((el) => {
    if (!el) return;
    el.classList.add("hidden");
  });
  const active = screens[nextState];
  if (active) {
    active.classList.remove("hidden");
    active.classList.add("animate-screenIn");
    setTimeout(() => {
      active.classList.remove("animate-screenIn");
    }, 450);
  }
}

function updateScoreboardUI() {
  // Header
  $("team-red-name-header").textContent = state.teamRedName;
  $("team-blue-name-header").textContent = state.teamBlueName;
  $("team-red-score").textContent = state.teamRedScore;
  $("team-blue-score").textContent = state.teamBlueScore;

  // Setup
  const redNameInput = $("team-red-name-input");
  const blueNameInput = $("team-blue-name-input");
  if (redNameInput) redNameInput.value = state.teamRedName;
  if (blueNameInput) blueNameInput.value = state.teamBlueName;
  $("team-red-score-setup").textContent = state.teamRedScore;
  $("team-blue-score-setup").textContent = state.teamBlueScore;

  // Team turn
  $("team-red-name-turn").textContent = state.teamRedName;
  $("team-blue-name-turn").textContent = state.teamBlueName;

  // Sound toggle UI
  const soundLabel = $("sound-label");
  const soundIndicator = $("sound-indicator");
  if (soundLabel && soundIndicator) {
    soundLabel.textContent = state.soundEnabled ? "الصوت: يعمل" : "الصوت: مكتوم";
    soundIndicator.className =
      "inline-block h-1.5 w-1.5 rounded-full " +
      (state.soundEnabled
        ? "bg-emerald-400"
        : "bg-slate-500 border border-slate-300/70");
  }
}

function renderLetters() {
  const grid = $("letters-grid");
  if (!grid) return;
  grid.innerHTML = "";

  ARABIC_LETTERS.forEach((letter) => {
    const used = state.usedLetters.includes(letter);
    const btn = document.createElement("button");
    btn.textContent = letter;
    btn.type = "button";
    btn.className =
      "flex items-center justify-center rounded-2xl border px-2 py-2 sm:px-0 text-xl sm:text-2xl font-display font-semibold transition " +
      (used
        ? "border-ramadanPrimary/30 bg-slate-900/70 text-ramadanPrimary/80 ring-1 ring-ramadanPrimary/40"
        : "border-ramadanPrimary/60 bg-slate-900/60 hover:bg-ramadanPrimary/20 hover:scale-105");
    btn.addEventListener("click", () => {
      Sound.select();
      state.currentLetter = letter;
      if (!state.usedLetters.includes(letter)) {
        state.usedLetters.push(letter);
      }
      saveToStorage();
      goToCategorySelection();
    });
    grid.appendChild(btn);
  });
}

function renderCategories() {
  const list = $("categories-list");
  if (!list) return;
  list.innerHTML = "";

  state.categories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-right hover:bg-ramadanPrimary/15 hover:border-ramadanPrimary/60 hover:scale-[1.02] active:scale-95 transition";
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      Sound.select();
      state.currentCategory = cat;
      saveToStorage();
      goToTeamTurn();
    });
    list.appendChild(btn);
  });
}

function renderCategoriesManageList() {
  const container = $("categories-manage-list");
  if (!container) return;
  container.innerHTML = "";

  if (!state.categories.length) {
    const empty = document.createElement("p");
    empty.className = "text-slate-400 text-[11px]";
    empty.textContent = "لا توجد فئات حالياً. أضِف فئة جديدة من الأعلى.";
    container.appendChild(empty);
    return;
  }

  state.categories.forEach((cat, index) => {
    const row = document.createElement("div");
    row.className =
      "flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-1.5 border border-white/10";

    const nameSpan = document.createElement("span");
    nameSpan.className = "truncate";
    nameSpan.textContent = cat;

    const actions = document.createElement("div");
    actions.className = "flex items-center gap-1 flex-shrink-0";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className =
      "rounded-lg bg-emerald-500/15 text-emerald-300 px-2 py-1 hover:bg-emerald-500/30 transition";
    editBtn.textContent = "تعديل";
    editBtn.addEventListener("click", () => {
      const next = window.prompt("عدّل اسم الفئة:", cat);
      if (!next) return;
      const trimmed = next.trim();
      if (!trimmed) return;
      state.categories[index] = trimmed;
      saveToStorage();
      renderCategories();
      renderCategoriesManageList();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className =
      "rounded-lg bg-red-500/15 text-red-300 px-2 py-1 hover:bg-red-500/30 transition";
    deleteBtn.textContent = "حذف";
    deleteBtn.addEventListener("click", () => {
      const ok = window.confirm("هل تريد حذف هذه الفئة؟");
      if (!ok) return;
      state.categories.splice(index, 1);
      saveToStorage();
      renderCategories();
      renderCategoriesManageList();
    });

    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);

    row.appendChild(nameSpan);
    row.appendChild(actions);

    container.appendChild(row);
  });
}

// Navigation helpers
function goToSetup() {
  setScreen(GameState.SETUP);
}

function goToLetterSelection() {
  setScreen(GameState.LETTER);
  renderLetters();
}

function goToCategorySelection() {
  $("chosen-letter-display").textContent = state.currentLetter || "";
  setScreen(GameState.CATEGORY);
  renderCategories();
  renderCategoriesManageList();
}

function goToTeamTurn() {
  $("turn-letter").textContent = state.currentLetter || "";
  $("turn-category").textContent = state.currentCategory || "";
  setScreen(GameState.TEAM_TURN);
}

function goToTimer() {
  setScreen(GameState.TIMER);
  $("current-team-name").textContent =
    state.currentTeam === "red" ? state.teamRedName : state.teamBlueName;
  $("timer-letter").textContent = state.currentLetter || "";
  $("timer-category").textContent = state.currentCategory || "";
  resetTimerUI();
}

// Timer logic
function resetTimerUI() {
  const durationInput = $("timer-duration-input");
  const value = durationInput ? parseInt(durationInput.value, 10) : NaN;
  timerDuration = !isNaN(value) && value > 0 ? value : 10;
  timerRemaining = timerDuration;
  $("timer-number").textContent = timerRemaining;
  const circle = $("timer-circle");
  circle.style.strokeDasharray = `${FULL_DASH_ARRAY}`;
  circle.style.strokeDashoffset = "0";
  $("timer-result-actions").classList.add("hidden");
  $("start-timer-btn").disabled = false;
  $("start-timer-btn").classList.remove("opacity-60", "cursor-not-allowed");
}

function startTimer() {
  if (timerInterval) clearInterval(timerInterval);
  const durationInput = $("timer-duration-input");
  const value = durationInput ? parseInt(durationInput.value, 10) : NaN;
  timerDuration = !isNaN(value) && value > 0 ? value : 10;
  timerRemaining = timerDuration;
  $("timer-number").textContent = timerRemaining;

  $("timer-result-actions").classList.add("hidden");
  $("start-timer-btn").disabled = true;
  $("start-timer-btn").classList.add("opacity-60", "cursor-not-allowed");

  const circle = $("timer-circle");

  const updateCircle = () => {
    const ratio = timerRemaining / timerDuration;
    const offset = FULL_DASH_ARRAY * (1 - ratio);
    circle.style.strokeDashoffset = `${offset}`;
  };

  updateCircle();

  timerInterval = setInterval(() => {
    timerRemaining -= 1;
    if (timerRemaining <= 0) {
      timerRemaining = 0;
      $("timer-number").textContent = "0";
      updateCircle();
      clearInterval(timerInterval);
      timerInterval = null;
      onTimerFinished();
      Sound.finalBeep();
      return;
    }
    $("timer-number").textContent = timerRemaining;
    Sound.tick();
    updateCircle();
  }, 1000);
}

function onTimerFinished() {
  // Show actions (correct / wrong)
  $("timer-result-actions").classList.remove("hidden");
  // Small vibration if supported
  if (navigator.vibrate) {
    navigator.vibrate(150);
  }
}

// Score handling
function addPointToCurrentTeam() {
  if (state.currentTeam === "red") {
    state.teamRedScore += 1;
  } else if (state.currentTeam === "blue") {
    state.teamBlueScore += 1;
  }
  saveToStorage();
  updateScoreboardUI();
  celebrate();
  Sound.good();
  // After scoring, go back to letter selection for a new round
  goToLetterSelection();
}

function celebrate() {
  if (window.confetti) {
    window.confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
    });
  }
}

function resetGame() {
  if (
    !window.confirm(
      "هل أنت متأكد من إعادة ضبط اللعبة بالكامل؟ سيتم مسح النقاط والحروف المستخدمة."
    )
  ) {
    return;
  }

  state.teamRedScore = 0;
  state.teamBlueScore = 0;
  state.usedLetters = [];
  state.currentLetter = null;
  state.currentCategory = null;
  state.currentTeam = null;
  saveToStorage();
  updateScoreboardUI();
  renderLetters();
}

// Event bindings
function bindEvents() {
  $("start-game-btn")?.addEventListener("click", () => {
    Sound.click();
    goToSetup();
  });

  $("to-letter-screen-btn")?.addEventListener("click", () => {
    // Save names from inputs
    const redName = $("team-red-name-input").value.trim();
    const blueName = $("team-blue-name-input").value.trim();
    if (redName) state.teamRedName = redName;
    if (blueName) state.teamBlueName = blueName;
    saveToStorage();
    updateScoreboardUI();
    goToLetterSelection();
  });

  $("back-to-setup-btn")?.addEventListener("click", () => {
    Sound.click();
    goToSetup();
  });

  $("back-to-letter-btn")?.addEventListener("click", () => {
    Sound.click();
    goToLetterSelection();
  });

  $("back-to-category-btn")?.addEventListener("click", () => {
    Sound.click();
    goToCategorySelection();
  });

  $("choose-red-team-btn")?.addEventListener("click", () => {
    state.currentTeam = "red";
    goToTimer();
  });

  $("choose-blue-team-btn")?.addEventListener("click", () => {
    state.currentTeam = "blue";
    goToTimer();
  });

  $("timer-duration-input")?.addEventListener("input", () => {
    resetTimerUI();
  });

  $("start-timer-btn")?.addEventListener("click", () => {
    Sound.select();
    startTimer();
  });

  $("correct-answer-btn")?.addEventListener("click", () => {
    addPointToCurrentTeam();
  });

  $("wrong-answer-btn")?.addEventListener("click", () => {
    // Just go back to letter selection without changing score
    Sound.bad();
    goToLetterSelection();
  });

  $("reset-game-btn")?.addEventListener("click", () => {
    resetGame();
  });

  $("add-category-btn")?.addEventListener("click", () => {
    const input = $("new-category-input");
    if (!input) return;
    const value = input.value.trim();
    if (!value) return;
    state.categories.push(value);
    input.value = "";
    saveToStorage();
    renderCategories();
    renderCategoriesManageList();
  });

  $("sound-toggle-btn")?.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    saveToStorage();
    updateScoreboardUI();
    if (state.soundEnabled) {
      Sound.click();
    }
  });
}

// Init
function init() {
  loadFromStorage();
  updateScoreboardUI();
  renderLetters();
  bindEvents();
  setScreen(GameState.START);
}

document.addEventListener("DOMContentLoaded", init);

