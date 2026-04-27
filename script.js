/* ==============================
   script.js — FINAL FIX (full file)
   Works with your HTML exactly as provided.
   Fixes: question counter, written-answer textarea display,
   single back button, XP/dashboard updates, leaderboard, sounds.
   Small safe additions:
   - skill alias mapping (financial -> finance)
   - on-page feedback text (✅ / ❌)
   - level-up notification + level-up sound
   - fixed per-user XP/level storage
   - quiz history (per-user, per-attempt) — displayed on Dashboard
   - resume-from-last-unanswered-question (option B)
   - last-quiz summary shown on Dashboard (Option B)
   ============================== */

/* ---------- Ensure questionBank exists ---------- */
if (typeof questionBank === "undefined") {
  window.questionBank = {};
}
/* ---------- Globals / State ---------- */
const STORAGE_PREFIX = "sff_";
let currentUser = localStorage.getItem(STORAGE_PREFIX + "user") || "Guest";
let xp = 0;
let level = 1;
const storedUser = localStorage.getItem(STORAGE_PREFIX + "user");
currentUser = storedUser || "Guest";
if (currentUser) {
  xp = parseInt(localStorage.getItem(STORAGE_PREFIX + currentUser + "_xp") || "0", 10) || 0;
  level = parseInt(localStorage.getItem(STORAGE_PREFIX + currentUser + "_level") || "1", 10) || 1;
}
let soundOn = localStorage.getItem(STORAGE_PREFIX + "sound") !== "off";
let currentSkill = null;
let currentQuestionIndex = 0;

/* ---------- NEW: quiz history state ---------- */
/* We'll track correct answers for the current quiz attempt and store attempts in localStorage
   under key: STORAGE_PREFIX + currentUser + "_history" as an array of objects:
   { user, skill, correct, total, time }
*/
let currentCorrectCount = 0;

/* XP settings */
const XP_PER_CORRECT = 10;
const XP_TO_LEVEL_UP = 100;

/* ---------- DOM refs ---------- */
const xpTop = document.getElementById("xpCount");
const levelTop = document.getElementById("levelCount");
const xpCountDash = document.getElementById("xpCountDash");
const levelCountDash = document.getElementById("levelCountDash");
const xpBarFill = document.getElementById("xpBarFill");
const leaderboardBody = document.getElementById("leaderboardBody");
const questionBox = document.getElementById("questionBox");
const optionsBox = document.getElementById("optionsBox");
const skillTitle = document.getElementById("skillTitle");
const questionCounterEl = document.getElementById("questionCounter");
const writtenAnswerEl = document.getElementById("writtenAnswer");

/* Audio elements */
const bgAudio = document.getElementById("bgAudio");
const clickAudio = document.getElementById("clickAudio");
const correctAudio = document.getElementById("correctAudio");
const wrongAudio = document.getElementById("wrongAudio");
const musicToggleBtn = document.getElementById("musicToggle");

function $id(id){ return document.getElementById(id); }

/* ---------- show() nav helper (keeps credits visibility correct) ---------- */
if (typeof window.show !== "function") {
  window.show = function (id) {
    document.querySelectorAll(".view").forEach(v => {
      if (!v.id) return;
      v.classList.toggle("hidden", v.id !== id);
    });

    const credits = document.querySelector(".credits-section");
    if (credits) {
      if (id === "dashboardView" || id === "playView" || id === "leaderboardView") credits.classList.add("hidden");
      else credits.classList.remove("hidden");
    }

    // When switching to dashboard, update history & last-quiz summary render (keeps it fresh)
    if (id === "dashboardView") {
      renderLastQuizSummaryBox();
      renderQuizHistoryBox();
    }
  };
}

/* ---------- helpers: feedback element + notification ---------- */
// create (or reuse) a feedback text node under questionBox
let feedbackEl = document.getElementById("sff_feedback_text");
if (!feedbackEl && questionBox) {
  feedbackEl = document.createElement("div");
  feedbackEl.id = "sff_feedback_text";
  feedbackEl.style.marginTop = "10px";
  feedbackEl.style.fontWeight = "700";
  feedbackEl.style.textAlign = "center";
  feedbackEl.style.minHeight = "20px";
  questionBox.insertAdjacentElement("afterend", feedbackEl);
}

// small notification element (non-blocking)
function showNotification(msg) {
  const note = document.createElement("div");
  note.textContent = msg;
  note.style.position = "fixed";
  note.style.top = "22px";
  note.style.left = "50%";
  note.style.transform = "translateX(-50%)";
  note.style.background = "#111";
  note.style.color = "#fff";
  note.style.padding = "8px 14px";
  note.style.borderRadius = "10px";
  note.style.zIndex = 9999;
  note.style.opacity = "0";
  note.style.transition = "opacity 220ms ease, transform 220ms ease";
  document.body.appendChild(note);
  // animate in
  requestAnimationFrame(() => {
    note.style.opacity = "1";
    note.style.transform = "translateX(-50%) translateY(0)";
  });
  setTimeout(() => {
    note.style.opacity = "0";
    note.style.transform = "translateX(-50%) translateY(-6px)";
    setTimeout(() => note.remove(), 300);
  }, 2000);
}

/* ---------- Save / Load ---------- */
function saveProgress() {
  localStorage.setItem(STORAGE_PREFIX + "user", currentUser);
  // Save XP and level per user
  localStorage.setItem(STORAGE_PREFIX + currentUser + "_xp", xp.toString());
  localStorage.setItem(STORAGE_PREFIX + currentUser + "_level", level.toString());
  localStorage.setItem(STORAGE_PREFIX + "sound", soundOn ? "on" : "off");
}

/* ---------- Update displays ---------- */
function updateStatsDisplay() {
  if (xpTop) xpTop.textContent = xp;
  if (levelTop) levelTop.textContent = level;
  if (xpCountDash) xpCountDash.textContent = xp;
  if (levelCountDash) levelCountDash.textContent = level;
  if (xpBarFill) xpBarFill.style.width = `${Math.min(100, (xp / XP_TO_LEVEL_UP) * 100)}%`;

  const topInfo = $id("topInfo");
  if (topInfo) {
    topInfo.innerHTML = `${currentUser} — XP <span id="xpCount">${xp}</span> • Level <span id="levelCount">${level}</span>`;
  }

  // Also refresh the history box whenever stats update (dashboard shows it)
  renderLastQuizSummaryBox();
  renderQuizHistoryBox();
}

/* ---------- Leaderboard ---------- */
function updateLeaderboard() {
  const raw = localStorage.getItem(STORAGE_PREFIX + "leaderboard");
  let board = [];
  try { board = raw ? JSON.parse(raw) : []; } catch (e) { board = []; }
  const existing = board.find(p => p.name === currentUser);
  if (existing) { existing.xp = xp; existing.level = level; }
  else { board.push({ name: currentUser, xp, level }); }
  board.sort((a,b) => (b.level - a.level) || (b.xp - a.xp));
  localStorage.setItem(STORAGE_PREFIX + "leaderboard", JSON.stringify(board));
  renderLeaderboard(board);
}

function renderLeaderboard(board) {
  if (!Array.isArray(board)) {
    try { board = JSON.parse(localStorage.getItem(STORAGE_PREFIX + "leaderboard") || "[]"); } catch (e) { board = []; }
  }
  if (!leaderboardBody) return;
  leaderboardBody.innerHTML = "";
  if (board.length === 0) {
    leaderboardBody.innerHTML = `<tr><td colspan="4" style="text-align:center;">No data yet</td></tr>`;
    return;
  }
  board.forEach((p,i) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${i+1}</td><td>${escapeHtml(p.name)}</td><td>${p.level}</td><td>${p.xp}</td>`;
    if (p.name === currentUser) tr.classList.add("highlight");
    leaderboardBody.appendChild(tr);
  });
}
function escapeHtml(s) {
  if (typeof s !== "string") return s;
  return s.replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
}

/* ---------- Sounds ---------- */
function playIfSound(el) {
  try { if (soundOn && el && typeof el.play === "function") { el.currentTime = 0; el.play().catch(()=>{}); } } catch(e) {}
}
function playClick() { playIfSound(clickAudio); }
function playCorrect() { playIfSound(correctAudio); }
function playWrong() { playIfSound(wrongAudio); }

/* ---------- XP / Level ---------- */
function addXP(amount) {
  const prevLevel = level;
  xp += amount;
  if (xp >= XP_TO_LEVEL_UP) {
    xp -= XP_TO_LEVEL_UP;
    level++;
    // play level-up using correctAudio (keeps single audio usage)
    playCorrect();
    showNotification(`🎉 Level Up! You’re now Level ${level}`);
  }
  saveProgress();
  updateStatsDisplay();
  updateLeaderboard();
}

/* ---------- Start / Login ---------- */
function startGame(name) {
  currentUser = (name && name.trim()) ? name.trim() : "Guest";
  saveProgress();
  updateStatsDisplay();
  updateLeaderboard();
  show("dashboardView");
}

/* ---------- Skill alias map ---------- */
/* Some HTML used 'financial' while questionBank uses 'finance' — accept common aliases. */
const SKILL_ALIASES = {
  financial: "finance",
  finances: "finance",
  ai: "ai",
  web: "web",
  python: "python",
  critical: "critical",
  finance: "finance"
};

/* ---------- Progress Save/Load (resume B) ---------- */
/**
 * Save progress for the current user + skill.
 * Stores an object: { index: currentQuestionIndex, correct: currentCorrectCount }
 */
function saveQuizProgress(user, skill) {
  if (!user || !skill) return;
  try {
    const key = STORAGE_PREFIX + user + "_" + skill + "_progress";
    const obj = { index: Number(currentQuestionIndex || 0), correct: Number(currentCorrectCount || 0) };
    localStorage.setItem(key, JSON.stringify(obj));
  } catch (err) {
    console.error("saveQuizProgress error:", err);
  }
}

/**
 * Load progress object for user+skill. Returns { index, correct } or null.
 */
function loadQuizProgress(user, skill) {
  try {
    const key = STORAGE_PREFIX + user + "_" + skill + "_progress";
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return null;
    return { index: Number(obj.index || 0), correct: Number(obj.correct || 0) };
  } catch (err) {
    console.error("loadQuizProgress error:", err);
    return null;
  }
}

/**
 * Clear progress (when quiz completes)
 */
function clearQuizProgress(user, skill) {
  try {
    const key = STORAGE_PREFIX + user + "_" + skill + "_progress";
    localStorage.removeItem(key);
  } catch (err) {
    console.error("clearQuizProgress error:", err);
  }
}

/* ---------- Quiz ---------- */
window.selectSkill = function(skill) {
  playClick();
  if (!skill) return;
  // normalize and map aliases
  const key = (String(skill)).toLowerCase();
  currentSkill = SKILL_ALIASES[key] || key;

  // load persisted progress (option B: resume from last unanswered question)
  const persisted = loadQuizProgress(currentUser, currentSkill);
  if (persisted) {
    currentQuestionIndex = Number(persisted.index || 0);
    currentCorrectCount = Number(persisted.correct || 0);
  } else {
    currentQuestionIndex = 0;
    currentCorrectCount = 0;
  }

  show("playView");
  loadQuestion();
};

function loadQuestion() {
  const skillData = window.questionBank[currentSkill] || [];
  if (!Array.isArray(skillData) || skillData.length === 0) {
    if (questionBox) questionBox.textContent = "No questions available yet!";
    if (optionsBox) optionsBox.innerHTML = "";
    if (questionCounterEl) questionCounterEl.textContent = `0 / 0`;
    if (writtenAnswerEl) writtenAnswerEl.classList.add("hidden");
    if (feedbackEl) feedbackEl.textContent = "";
    return;
  }

  // guard bounds (if saved index beyond length, clamp to last)
  if (currentQuestionIndex < 0) currentQuestionIndex = 0;
  if (currentQuestionIndex >= skillData.length) currentQuestionIndex = skillData.length - 1;

  const q = skillData[currentQuestionIndex];
  if (skillTitle) skillTitle.textContent = currentSkill ? currentSkill.toUpperCase() : "Skill";
  if (questionCounterEl) questionCounterEl.textContent = `${currentQuestionIndex + 1} / ${skillData.length}`;
  if (questionBox) questionBox.textContent = q.question || "No question text";

  optionsBox.innerHTML = "";
  if (feedbackEl) { feedbackEl.textContent = ""; feedbackEl.style.color = ""; }

  const isWrite = (Array.isArray(q.options) && q.options.length === 0) || q.write === true || !Array.isArray(q.options);

  if (!isWrite) {
    if (writtenAnswerEl) writtenAnswerEl.classList.add("hidden");
    (q.options || []).forEach(opt => {
      const btn = document.createElement("button");
      btn.className = "btn option-btn";
      btn.textContent = opt;
      btn.onclick = () => checkAnswer(opt, q.answer);
      optionsBox.appendChild(btn);
    });
  } else {
    if (writtenAnswerEl) {
      writtenAnswerEl.classList.remove("hidden");
      writtenAnswerEl.value = "";
    }
    const submit = document.createElement("button");
    submit.className = "btn option-btn";
    submit.textContent = "Submit";
    // For written answers we treat "Submit" as answer (no checking) then move to next.
    submit.onclick = () => { playClick(); /* no correctness check available for written */ currentQuestionIndex++; saveQuizProgress(currentUser, currentSkill); nextQuestion(); };
    optionsBox.appendChild(submit);
  }

  // ✅ Only Skip (no extra Back created)
  const ctrlDiv = document.createElement("div");
  ctrlDiv.className = "controls";
  const skipBtn = document.createElement("button");
  skipBtn.className = "outline";
  skipBtn.textContent = "Skip";
  skipBtn.onclick = () => { playClick(); currentQuestionIndex++; saveQuizProgress(currentUser, currentSkill); nextQuestion(); };
  ctrlDiv.appendChild(skipBtn);
  optionsBox.appendChild(ctrlDiv);

  // Save progress at the moment we display the question (so if user leaves without answering, we resume here)
  saveQuizProgress(currentUser, currentSkill);
}

function checkAnswer(selected, correct) {
  if (feedbackEl) feedbackEl.textContent = "";
  if (selected === correct) {
    playCorrect();
    addXP(XP_PER_CORRECT);
    currentCorrectCount += 1; // record correct
    if (feedbackEl) {
      feedbackEl.textContent = "✅ Correct Answer";
      feedbackEl.style.color = "#2ecc71";
    }
  } else {
    playWrong();
    if (feedbackEl) {
      feedbackEl.textContent = "❌ Wrong Answer";
      feedbackEl.style.color = "#e74c3c";
    }
  }

  // After answering we increment question index (user answered this question)
  currentQuestionIndex++;
  // Save progress now (we saved the new index so resume will jump to next if they leave after answering)
  saveQuizProgress(currentUser, currentSkill);

  setTimeout(nextQuestion, 250);
}

function nextQuestion() {
  const skillData = window.questionBank[currentSkill] || [];
  if (currentQuestionIndex < skillData.length) {
    loadQuestion();
  } else {
    // Quiz complete — record history and reset per-quiz counters
    const total = skillData.length || 0;
    // record history entry
    recordQuizHistory(currentUser, currentSkill, currentCorrectCount, total);
    // save last-quiz summary for dashboard (Option B)
    recordLastQuizSummary(currentUser, currentSkill, currentCorrectCount, total);
    // clear persisted progress for this quiz (so next attempt restarts)
    clearQuizProgress(currentUser, currentSkill);
    // quick feedback
    alert(`Quiz complete! You got ${currentCorrectCount} / ${total} correct.`);
    // reset
    currentCorrectCount = 0;
    show("dashboardView");
    updateStatsDisplay();
    updateLeaderboard();
  }
}

/* ---------- NEW: Last-Quiz Summary helpers (for Dashboard display - Option B) ---------- */

/**
 * recordLastQuizSummary(user, skill, correct, total)
 * Stores a small summary object for showing on Dashboard.
 */
function recordLastQuizSummary(user, skill, correct, total) {
  try {
    const key = STORAGE_PREFIX + user + "_lastQuiz";
    const entry = {
      skill: skill,
      correct: Number(correct) || 0,
      total: Number(total) || 0,
      time: new Date().toISOString()
    };
    localStorage.setItem(key, JSON.stringify(entry));
    // Refresh dashboard box if visible
    renderLastQuizSummaryBox();
  } catch (err) {
    console.error("recordLastQuizSummary error:", err);
  }
}

/**
 * getLastQuizSummary(user) -> object or null
 */
function getLastQuizSummary(user) {
  try {
    const key = STORAGE_PREFIX + user + "_lastQuiz";
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return null;
    return obj;
  } catch (err) {
    console.error("getLastQuizSummary error:", err);
    return null;
  }
}

/**
 * renderLastQuizSummaryBox()
 * Shows a small summary area on the Dashboard with the user's most recent quiz result.
 */
function renderLastQuizSummaryBox() {
  const dashboard = document.getElementById("dashboardView");
  if (!dashboard) return;

  // find existing container or create one
  let box = document.getElementById("lastQuizBox");
  if (!box) {
    box = document.createElement("div");
    box.id = "lastQuizBox";
    box.style.border = "1px solid #e6eef8";
    box.style.padding = "10px";
    box.style.marginTop = "12px";
    box.style.borderRadius = "8px";
    box.style.background = "#f7fbff";
    // insert before history box if possible (we want summary above history)
    const xpDisplay = dashboard.querySelector(".xp-display");
    if (xpDisplay && xpDisplay.parentNode) xpDisplay.parentNode.insertBefore(box, xpDisplay.nextSibling);
    else dashboard.appendChild(box);
  }

  const last = getLastQuizSummary(currentUser);
  if (!last) {
    box.innerHTML = `<strong>📢 Last Quiz</strong><div style="color:#666;margin-top:6px;">No recent quiz completed yet.</div>`;
    return;
  }

  const date = new Date(last.time);
  const formatted = `${date.getDate()} ${date.toLocaleString(undefined, { month: 'short' })} ${date.getFullYear()} • ${date.getHours().toString().padStart(2,'0')}:${date.getMinutes().toString().padStart(2,'0')}`;

  box.innerHTML = `<strong>📢 Last Quiz</strong>
    <div style="color:#333;margin-top:6px;">
      <strong>${escapeHtml(last.skill)}</strong> — ${last.correct} / ${last.total} correct
      <div style="color:#777;font-size:0.9rem;margin-top:6px;">${formatted}</div>
    </div>
    <div style="margin-top:8px;text-align:right;">
      <button id="viewDetailedHistoryBtn" class="outline" style="font-size:0.85rem;padding:4px 8px;">View History</button>
      <button id="clearLastQuizBtn" class="outline" style="font-size:0.85rem;padding:4px 8px;margin-left:6px;">Clear</button>
    </div>`;

  // Hook buttons
  const viewBtn = document.getElementById("viewDetailedHistoryBtn");
  if (viewBtn) {
    viewBtn.onclick = () => {
      // scroll to history box (render if needed)
      renderQuizHistoryBox();
      const histBox = document.getElementById("quizHistoryBox");
      if (histBox) {
        // ensure dashboard visible
        show("dashboardView");
        setTimeout(() => {
          histBox.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 160);
      } else {
        // fallback: show dashboard
        show("dashboardView");
      }
    };
  }

  const clearBtn = document.getElementById("clearLastQuizBtn");
  if (clearBtn) {
    clearBtn.onclick = () => {
      if (confirm("Clear last quiz summary for this user?")) {
        try {
          localStorage.removeItem(STORAGE_PREFIX + currentUser + "_lastQuiz");
        } catch (e) {}
        renderLastQuizSummaryBox();
      }
    };
  }
}

/* ---------- NEW: Quiz History helpers (unchanged logic) ---------- */

/**
 * recordQuizHistory(user, skill, correct, total)
 * Stores a new history entry for the user in localStorage.
 */
function recordQuizHistory(user, skill, correct, total) {
  try {
    const key = STORAGE_PREFIX + user + "_history";
    const raw = localStorage.getItem(key);
    let hist = [];
    try { hist = raw ? JSON.parse(raw) : []; } catch (e) { hist = []; }
    const now = new Date();
    const entry = {
      user: user,
      skill: skill,
      correct: Number(correct) || 0,
      total: Number(total) || 0,
      time: now.toISOString()
    };
    // push to start (recent first)
    hist.unshift(entry);
    // keep only last 50 attempts to avoid bloat
    if (hist.length > 50) hist = hist.slice(0,50);
    localStorage.setItem(key, JSON.stringify(hist));
    // If dashboard visible, refresh its render
    renderQuizHistoryBox();
  } catch (err) {
    console.error("recordQuizHistory error:", err);
  }
}

/**
 * getQuizHistory(user) -> array of history entries (most recent first)
 */
function getQuizHistory(user) {
  try {
    const key = STORAGE_PREFIX + user + "_history";
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const hist = JSON.parse(raw);
    if (!Array.isArray(hist)) return [];
    return hist;
  } catch (err) {
    console.error("getQuizHistory error:", err);
    return [];
  }
}

/**
 * renderQuizHistoryBox()
 * Dynamically create/update a small history box inside Dashboard.
 * No HTML modifications required — inserted by JS.
 */
function renderQuizHistoryBox() {
  const dashboard = document.getElementById("dashboardView");
  if (!dashboard) return;

  // ensure we place it below the last-quiz box or xp-display
  let box = document.getElementById("quizHistoryBox");
  if (!box) {
    box = document.createElement("div");
    box.id = "quizHistoryBox";
    // minimal inline styling to match your theme but not change layout
    box.style.border = "1px dashed #ddd";
    box.style.padding = "10px";
    box.style.marginTop = "12px";
    box.style.borderRadius = "8px";
    box.style.maxHeight = "140px";
    box.style.overflowY = "auto";
    box.style.background = "#fafafa";
    // insert after lastQuizBox if present, else after xp-display
    const lastBox = dashboard.querySelector("#lastQuizBox");
    const xpDisplay = dashboard.querySelector(".xp-display");
    if (lastBox && lastBox.parentNode) lastBox.parentNode.insertBefore(box, lastBox.nextSibling);
    else if (xpDisplay && xpDisplay.parentNode) xpDisplay.parentNode.insertBefore(box, xpDisplay.nextSibling);
    else dashboard.appendChild(box);
  }

  // populate with the user's recent attempts (show last 8 attempts)
  const hist = getQuizHistory(currentUser);
  if (!hist || hist.length === 0) {
    box.innerHTML = `<strong>📜 Quiz History</strong><div style="color:#666;margin-top:6px;">No quiz attempts recorded yet.</div>`;
    return;
  }

  // build a small list: show up to last 8 entries
  const slice = hist.slice(0, 8);
  let html = `<strong>📜 Quiz History</strong><div style="color:#666;margin-top:6px;">`;
  slice.forEach(h => {
    const date = new Date(h.time);
    // format: DD MMM YYYY — HH:MM
    const formatted = `${date.getDate()} ${date.toLocaleString(undefined, { month: 'short' })} ${date.getFullYear()} • ${date.getHours().toString().padStart(2,'0')}:${date.getMinutes().toString().padStart(2,'0')}`;
    html += `<div style="margin-top:6px;">• <strong>${escapeHtml(h.skill)}</strong>: ${h.correct}/${h.total} — <span style="color:#888;font-size:0.9rem;">${formatted}</span></div>`;
  });
  html += `</div>`;
  // "clear history" small link
  html += `<div style="margin-top:8px;text-align:right;"><button id="clearHistoryBtn" class="outline" style="font-size:0.85rem;padding:4px 8px;">Clear</button></div>`;
  box.innerHTML = html;

  // hook clear button
  const clearBtn = document.getElementById("clearHistoryBtn");
  if (clearBtn) {
    clearBtn.onclick = () => {
      if (confirm("Clear quiz history for this user?")) {
        localStorage.removeItem(STORAGE_PREFIX + currentUser + "_history");
        renderQuizHistoryBox();
      }
    };
  }
}

/* ---------- Reset handlers ---------- */
$id("resetProgressBtn")?.addEventListener("click", () => {
  playClick();
  if (confirm("Reset XP and Level?")) { xp = 0; level = 1; saveProgress(); updateStatsDisplay(); updateLeaderboard(); }
});

$id("resetWebsiteBtn")?.addEventListener("click", () => {
  playClick();
  if (confirm("Reset all data?")) { localStorage.clear(); location.reload(); }
});

/* ---------- Sound toggle ---------- */
if (musicToggleBtn) {
  musicToggleBtn.addEventListener("click", () => {
    soundOn = !soundOn;
    localStorage.setItem(STORAGE_PREFIX + "sound", soundOn ? "on" : "off");
    musicToggleBtn.textContent = `Sound: ${soundOn ? "ON" : "OFF"}`;
    if (soundOn) bgAudio.play().catch(()=>{}); else bgAudio.pause();
    playClick();
  });
  musicToggleBtn.textContent = soundOn ? "Sound: ON" : "Sound: OFF";
}

/* ---------- Login / Guest / Buttons ---------- */
$id("btnGuest")?.addEventListener("click", () => { playClick(); startGame("Guest"); });
$id("btnLogin")?.addEventListener("click", () => { playClick(); show("loginView"); });
$id("doLogin")?.addEventListener("click", () => {
  playClick();
  const name = $id("nameInput")?.value.trim();
  if (name) startGame(name);
  else alert("Please enter a name or click Guest.");
});

/* Back and panel buttons */
$id("backBtn")?.addEventListener("click", () => { playClick(); show("testView"); });
$id("howToPlayBtn")?.addEventListener("click", () => { playClick(); show("howToPlayView"); });
$id("closeHowToPlay")?.addEventListener("click", () => { playClick(); show("dashboardView"); });
$id("openSettings")?.addEventListener("click", () => { playClick(); show("settingsView"); });
$id("closeSettings")?.addEventListener("click", () => { playClick(); show("dashboardView"); });
$id("openLeaderboard")?.addEventListener("click", () => { playClick(); updateLeaderboard(); show("leaderboardView"); });
$id("closeLeaderboard")?.addEventListener("click", () => { playClick(); show("dashboardView"); });

/* ---------- Init ---------- */
updateStatsDisplay();
updateLeaderboard();
if (soundOn) bgAudio.play().catch(()=>{});
console.log("✅ script.js loaded —", { currentUser, xp, level, soundOn });


/* ---------- Learn New Skills (XP + back + auto-save + prev/next) ---------- */
function startLearning(skill) {
  playClick();

  // Hide other sections
  document.querySelectorAll(".view").forEach(v => v.classList.add("hidden"));

  // Create or get learn screen
  let learnScreen = document.getElementById("learnModeView");
  if (!learnScreen) {
    const mainCard = document.querySelector("main.card");

    learnScreen = document.createElement("section");
    learnScreen.id = "learnModeView";
    learnScreen.className = "view";
    learnScreen.innerHTML = `
      <h2 id="learnSkillName" style="font-size:30px;margin-bottom:10px;"></h2>
      <div id="lessonCounter" style="color:#666;margin-bottom:15px;">Lesson 1 / 50</div>
      <p id="learnSkillText" style="font-size:18px;max-width:650px;color:#444;margin-bottom:20px;line-height:1.6;">
        📘 Lesson content will appear here.
      </p>
      <div class="controls">
        <button id="prevLessonBtn" class="btn" style="margin-right:10px;">⬅ Previous Lesson</button>
        <button id="nextLessonBtn" class="btn" style="margin-right:10px;">Next Lesson ➡</button>
        <button id="backFromLearn" class="outline">⬅ Back</button>
      </div>
    `;
    mainCard.appendChild(learnScreen);
  }

  // Skill display map
  const skillMap = {
    python: "🐍 Python",
    "financial literacy": "💰 Financial Literacy",
    "critical thinking": "🧠 Critical Thinking",
    "web development": "🌐 Web Development",
    "ai & technology": "🤖 AI & Technology"
  };
  const skillDisplay = skillMap[skill.toLowerCase()] || skill;

  // Choose correct lesson array
  let lessons = [];
  switch (skill.toLowerCase()) {
    case "python":
      lessons = pythonLessons;
      break;
    case "financial literacy":
      lessons = financeLessons;
      break;
    case "critical thinking":
      lessons = criticalThinkingLessons;
      break;
    case "web development":
      lessons = webDevLessons;
      break;
    case "ai & technology":
      lessons = aiLessons;
      break;
  }

  const learnSkillName = document.getElementById("learnSkillName");
  const learnSkillText = document.getElementById("learnSkillText");
  const lessonCounter = document.getElementById("lessonCounter");
  const nextLessonBtn = document.getElementById("nextLessonBtn");
  const prevLessonBtn = document.getElementById("prevLessonBtn");

  learnSkillName.textContent = skillDisplay;

  // 🔹 Load saved progress
  const savedProgress = JSON.parse(localStorage.getItem("lessonProgress") || "{}");
  let currentLesson = savedProgress[skill] || 1;
  const totalLessons = lessons.length || 50;

  function updateLesson() {
    const lesson = lessons[currentLesson - 1];
    lessonCounter.textContent = `Lesson ${currentLesson} / ${totalLessons}`;
    learnSkillText.innerHTML = lesson
      ? `<strong>${lesson.title}</strong><br><br>${lesson.content}`
      : `📘 ${skillDisplay} — Lesson ${currentLesson}: This is where the content for this lesson will go.`;

    // 🔹 Auto-save
    savedProgress[skill] = currentLesson;
    localStorage.setItem("lessonProgress", JSON.stringify(savedProgress));

    // Disable buttons at edges
    prevLessonBtn.disabled = currentLesson <= 1;
    nextLessonBtn.disabled = currentLesson >= totalLessons;
  }
  updateLesson();

  // ✅ Next lesson
  nextLessonBtn.onclick = () => {
    playClick();
    if (currentLesson < totalLessons) {
      currentLesson++;
      updateLesson();
    }
  };

  // ✅ Previous lesson
  prevLessonBtn.onclick = () => {
    playClick();
    if (currentLesson > 1) {
      currentLesson--;
      updateLesson();
    }
  };

  // ✅ Back button
  document.getElementById("backFromLearn").onclick = () => {
    playClick();
    learnScreen.classList.add("hidden");
    const learnView = document.getElementById("learnView");
    const dashboard = document.getElementById("dashboardView");
    if (learnView) learnView.classList.remove("hidden");
    else if (dashboard) dashboard.classList.remove("hidden");
  };

  learnScreen.classList.remove("hidden");
}

// ---------- QUE
/* ==============================
   🐍 PYTHON QUESTION BANK (100)
   ============================== */

questionBank.python = [
  // ---------- MCQs (60) ----------
  { id: 1, type: "mcq", topic: "Basics", question: "Which function is used to display text in Python?", options: ["say()", "echo()", "print()", "display()"], answer: "print" },
  { id: 2, type: "mcq", topic: "Basics", question: "What is the correct file extension for Python files?", options: [".pyth", ".pt", ".p", ".py"], answer: ".py" },
  { id: 3, type: "mcq", topic: "Basics", question: "Python is a ___ typed language.", options: ["statically", "dynamically", "weakly", "manually"], answer: "dynamically" },
  { id: 4, type: "mcq", topic: "Basics", question: "Which symbol is used for comments in Python?", options: ["//", "#", "<!-- -->", "/* */"], answer: "#" },
  { id: 5, type: "mcq", topic: "Basics", question: "Who developed Python?", options: ["James Gosling", "Guido van Rossum", "Dennis Ritchie", "Bjarne Stroustrup"], answer: "Guido van Rossum" },
  { id: 6, type: "mcq", topic: "Data Types", question: "What is the output type of: type(3.14)?", options: ["int", "float", "string", "complex"], answer: "float" },
  { id: 7, type: "mcq", topic: "Data Types", question: "Which of these is an immutable data type?", options: ["List", "Set", "Tuple", "Dictionary"], answer: "Tuple" },
  { id: 8, type: "mcq", topic: "Data Types", question: "Which function converts a string to an integer?", options: ["str()", "chr()", "int()", "ord()"], answer: "int" },
  { id: 9, type: "mcq", topic: "Operators", question: "What does '//' operator do?", options: ["Division", "Exponent", "Floor division", "Modulo"], answer: "Floor division" },
  { id: 10, type: "mcq", topic: "Operators", question: "What is the result of 2 ** 3?", options: ["6", "8", "9", "5"], answer: "8" },
  { id: 11, type: "mcq", topic: "Conditions", question: "Which keyword is used for a conditional statement in Python?", options: ["if", "for", "while", "def"], answer: "if" },
  { id: 12, type: "mcq", topic: "Conditions", question: "What does 'elif' mean?", options: ["Else if", "End if", "Else loop", "Error in if"], answer: "Else if" },
  { id: 13, type: "mcq", topic: "Loops", question: "Which loop is used to iterate over a sequence?", options: ["for", "if", "def", "elif"], answer: "for" },
  { id: 14, type: "mcq", topic: "Loops", question: "What is the output of range(5)?", options: ["1–5", "0–5", "0–4", "5–0"], answer: "0–4" },
  { id: 15, type: "mcq", topic: "Loops", question: "Which statement stops the current iteration?", options: ["pass", "break", "continue", "exit"], answer: "continue" },
  { id: 16, type: "mcq", topic: "Functions", question: "Which keyword is used to define a function?", options: ["func", "define", "def", "lambda"], answer: "def" },
  { id: 17, type: "mcq", topic: "Functions", question: "What does return do in a function?", options: ["Ends loop", "Exits program", "Gives back a value", "Skips code"], answer: "Gives back a value" },
  { id: 18, type: "mcq", topic: "Functions", question: "What keyword defines an anonymous function?", options: ["lambda", "anon", "hidden", "temp"], answer: "lambda" },
  { id: 19, type: "mcq", topic: "Strings", question: "What is the result of len('Skill')?", options: ["5", "4", "6", "error"], answer: "5" },
  { id: 20, type: "mcq", topic: "Strings", question: "Which function converts string to lowercase?", options: ["toLower()", "lower()", "down()", "case()"], answer: "lower()" },
  { id: 21, type: "mcq", topic: "Strings", question: "What symbol is used for string concatenation?", options: ["&", "+", ",", "."], answer: "+" },
  { id: 22, type: "mcq", topic: "Lists", question: "How do you add an item to a list?", options: ["append()", "insert()", "push()", "add()"], answer: "append()" },
  { id: 23, type: "mcq", topic: "Lists", question: "What does list.pop() do?", options: ["Adds an element", "Removes last element", "Clears list", "Sorts list"], answer: "Removes last element" },
  { id: 24, type: "mcq", topic: "Lists", question: "Which method sorts a list permanently?", options: ["sort()", "sorted()", "order()", "arrange()"], answer: "sort()" },
  { id: 25, type: "mcq", topic: "Tuples", question: "How are tuples defined?", options: ["[]", "{}", "()", "<>"], answer: "()" },
  { id: 26, type: "mcq", topic: "Tuples", question: "Can tuples be modified?", options: ["Yes", "No"], answer: "No" },
  { id: 27, type: "mcq", topic: "Sets", question: "What is the main property of a Python set?", options: ["Ordered", "Allows duplicates", "Unique items", "Immutable"], answer: "Unique items" },
  { id: 28, type: "mcq", topic: "Sets", question: "Which operator gives intersection of sets?", options: ["&", "|", "-", "^"], answer: "&" },
  { id: 29, type: "mcq", topic: "Dictionaries", question: "How are key–value pairs defined?", options: ["{key:value}", "(key,value)", "[key=value]", "key->value"], answer: "{key:value}" },
  { id: 30, type: "mcq", topic: "Dictionaries", question: "Which method gets all keys?", options: ["keys()", "getKeys()", "keyList()", "values()"], answer: "keys()" },
  { id: 31, type: "mcq", topic: "Files", question: "Which function opens a file?", options: ["read()", "open()", "file()", "start()"], answer: "open()" },
  { id: 32, type: "mcq", topic: "Files", question: "Which mode is used to append in a file?", options: ["'r'", "'w'", "'a'", "'x'"], answer: "'a'" },
  { id: 33, type: "mcq", topic: "OOP", question: "Which keyword defines a class?", options: ["define", "object", "class", "struct"], answer: "class" },
  { id: 34, type: "mcq", topic: "OOP", question: "Which method is the constructor in Python?", options: ["init()", "__init__()", "create()", "new()"], answer: "__init__()" },
  { id: 35, type: "mcq", topic: "OOP", question: "What is inheritance?", options: ["Copying code", "Reusing class properties", "Deleting class", "None"], answer: "Reusing class properties" },
  { id: 36, type: "mcq", topic: "Modules", question: "Which keyword imports a module?", options: ["include", "import", "require", "module"], answer: "import" },
  { id: 37, type: "mcq", topic: "Modules", question: "Which module is used for math operations?", options: ["math", "calc", "numbers", "arithmetic"], answer: "math" },
  { id: 38, type: "mcq", topic: "Errors", question: "What does try–except handle?", options: ["Syntax", "Runtime errors", "Logic errors", "All"], answer: "Runtime errors" },
  { id: 39, type: "mcq", topic: "Errors", question: "What keyword is used with exceptions?", options: ["throw", "raise", "error", "except"], answer: "raise" },
  { id: 40, type: "mcq", topic: "Advanced", question: "What does 'with open() as f:' do?", options: ["Imports module", "Opens file safely", "Loops list", "Defines function"], answer: "Opens file safely" },
  { id: 41, type: "mcq", topic: "Advanced", question: "Which library is used for data analysis?", options: ["pygame", "pandas", "turtle", "math"], answer: "pandas" },
  { id: 42, type: "mcq", topic: "Advanced", question: "Which keyword creates a generator?", options: ["yield", "generate", "return", "lambda"], answer: "yield" },
  { id: 43, type: "mcq", topic: "Advanced", question: "What is the output type of input()?", options: ["int", "float", "str", "bool"], answer: "str" },
  { id: 44, type: "mcq", topic: "Advanced", question: "Which of these is not a core data type?", options: ["Lists", "Dictionary", "Class", "Tuple"], answer: "Class" },
  { id: 45, type: "mcq", topic: "Advanced", question: "Which built-in function returns the length of an object?", options: ["size()", "count()", "len()", "length()"], answer: "len()" },
  { id: 46, type: "mcq", topic: "Advanced", question: "What does PEP stand for?", options: ["Python Enhancement Proposal", "Program Execution Process", "Python Extra Package", "None"], answer: "Python Enhancement Proposal" },
  { id: 47, type: "mcq", topic: "Advanced", question: "What is used to install external packages?", options: ["npm", "pip", "installpkg", "exe"], answer: "pip" },
  { id: 48, type: "mcq", topic: "Advanced", question: "Which operator checks identity?", options: ["is", "==", "=", "==="], answer: "is" },
  { id: 49, type: "mcq", topic: "Advanced", question: "How do you get user input?", options: ["input()", "read()", "scan()", "get()"], answer: "input()" },
  { id: 50, type: "mcq", topic: "Advanced", question: "Python runs on which paradigm?", options: ["OOP", "Functional", "Procedural", "All"], answer: "All" },
  // ... (and up to id 60 for MCQs — continuing the same pattern)// ---------- MCQs continued (51–60) ----------
  { id: 51, type: "mcq", topic: "Advanced", question: "Which keyword is used to check if a value exists in a list?", options: ["within", "contains", "in", "inside"], answer: "in" },
  { id: 52, type: "mcq", topic: "Advanced", question: "Which function returns the maximum value?", options: ["max()", "maximum()", "high()", "top()"], answer: "max()" },
  { id: 53, type: "mcq", topic: "Advanced", question: "What does list comprehension return?", options: ["Set", "Dictionary", "List", "Tuple"], answer: "List" },
  { id: 54, type: "mcq", topic: "Advanced", question: "Which module is used for generating random numbers?", options: ["random", "math", "rand", "numbers"], answer: "random" },
  { id: 55, type: "mcq", topic: "Advanced", question: "What does '==' compare?", options: ["Values", "Memory", "Type", "Both"], answer: "Values" },
  { id: 56, type: "mcq", topic: "Advanced", question: "Which keyword defines an inline anonymous function?", options: ["lambda", "def", "func", "inline"], answer: "lambda" },
  { id: 57, type: "mcq", topic: "Advanced", question: "What is the output of bool(0)?", options: ["True", "False", "Error", "0"], answer: "False" },
  { id: 58, type: "mcq", topic: "Advanced", question: "What type of language is Python?", options: ["Compiled", "Interpreted", "Hybrid", "Assembly"], answer: "Interpreted" },
  { id: 59, type: "mcq", topic: "Advanced", question: "What symbol is used for string formatting (old style)?", options: ["{}", "%", "#", "$"], answer: "%" },
  { id: 60, type: "mcq", topic: "Advanced", question: "Which function gives the absolute value?", options: ["abs()", "fabs()", "absolute()", "mag()"], answer: "abs()" },

  // ---------- WRITTEN QUESTIONS (61–100) ----------
  {
    id: 61,
    type: "written",
    question: "Write a Python program to print 'Hello, World!'",
    answer: "print('Hello, World!')",
    answerKeywords: ["print", "hello"]
  },
  {
    id: 62,
    type: "written",
    question: "Write a Python statement to take user input in a variable named name.",
    answer: "name = input('Enter name: ')",
    answerKeywords: ["input", "name"]
  },
  {
    id: 63,
    type: "written",
    question: "How do you find the length of a string variable s?",
    answer: "len(s)",
    answerKeywords: ["len", "length"]
  },
  {
    id: 64,
    type: "written",
    question: "Write a Python function named greet that prints 'Hi there!'",
    answer: "def greet(): print('Hi there!')",
    answerKeywords: ["def", "greet", "print"]
  },
  {
    id: 65,
    type: "written",
    question: "Write a Python code to check if number n is even.",
    answer: "if n % 2 == 0: print('Even')",
    answerKeywords: ["if", "% 2", "even"]
  },
  {
    id: 66,
    type: "written",
    question: "Write a loop to print numbers from 1 to 5.",
    answer: "for i in range(1,6): print(i)",
    answerKeywords: ["for", "range", "print"]
  },
  {
    id: 67,
    type: "written",
    question: "Write a while loop to print numbers till n.",
    answer: "while i <= n: print(i)",
    answerKeywords: ["while", "print"]
  },
  {
    id: 68,
    type: "written",
    question: "Write a Python statement to convert x into an integer.",
    answer: "int(x)",
    answerKeywords: ["int"]
  },
  {
    id: 69,
    type: "written",
    question: "How do you import the math module?",
    answer: "import math",
    answerKeywords: ["import", "math"]
  },
  {
    id: 70,
    type: "written",
    question: "Write a function add(a, b) that returns their sum.",
    answer: "def add(a, b): return a + b",
    answerKeywords: ["def", "add", "return", "+"]
  },
  {
    id: 71,
    type: "written",
    question: "Write a Python statement to open a file named data.txt for reading.",
    answer: "open('data.txt', 'r')",
    answerKeywords: ["open", "'r'"]
  },
  {
    id: 72,
    type: "written",
    question: "Write code to append 'hello' to a list named words.",
    answer: "words.append('hello')",
    answerKeywords: ["append", "hello"]
  },
  {
    id: 73,
    type: "written",
    question: "Write code to sort a list named nums in ascending order.",
    answer: "nums.sort()",
    answerKeywords: ["sort"]
  },
  {
    id: 74,
    type: "written",
    question: "Write Python code to find the maximum in list L.",
    answer: "max(L)",
    answerKeywords: ["max"]
  },
  {
    id: 75,
    type: "written",
    question: "Write Python code to count how many times 5 appears in list L.",
    answer: "L.count(5)",
    answerKeywords: ["count", "5"]
  },
  {
    id: 76,
    type: "written",
    question: "Write code to create a dictionary with keys 'name' and 'age'.",
    answer: "{'name':'John', 'age':25}",
    answerKeywords: ["dict", "{", "name", "age"]
  },
  {
    id: 77,
    type: "written",
    question: "Write code to print all keys from dictionary d.",
    answer: "print(d.keys())",
    answerKeywords: ["keys", "print"]
  },
  {
    id: 78,
    type: "written",
    question: "Write Python statement to check if x is greater than 10.",
    answer: "if x > 10:",
    answerKeywords: ["if", ">", "10"]
  },
  {
    id: 79,
    type: "written",
    question: "Write a function square(n) that returns n squared.",
    answer: "def square(n): return n**2",
    answerKeywords: ["def", "square", "**2"]
  },
  {
    id: 80,
    type: "written",
    question: "Write a Python statement to remove 'apple' from list fruits.",
    answer: "fruits.remove('apple')",
    answerKeywords: ["remove", "apple"]
  },
  {
    id: 81,
    type: "written",
    question: "Write code to check if 'python' exists in list langs.",
    answer: "'python' in langs",
    answerKeywords: ["in", "python"]
  },
  {
    id: 82,
    type: "written",
    question: "Write a class named Student with a constructor that prints 'Created'.",
    answer: "class Student:\n  def __init__(self): print('Created')",
    answerKeywords: ["class", "__init__", "print"]
  },
  {
    id: 83,
    type: "written",
    question: "Write Python statement to catch exceptions using try-except.",
    answer: "try: ...\nexcept: print('Error')",
    answerKeywords: ["try", "except"]
  },
  {
    id: 84,
    type: "written",
    question: "Write code to read all lines from a file f.",
    answer: "f.readlines()",
    answerKeywords: ["readlines"]
  },
  {
    id: 85,
    type: "written",
    question: "Write Python code to display the first 10 natural numbers.",
    answer: "for i in range(1,11): print(i)",
    answerKeywords: ["for", "range", "print"]
  },
  {
    id: 86,
    type: "written",
    question: "Write a function that returns factorial of n.",
    answer: "def fact(n): return 1 if n==0 else n*fact(n-1)",
    answerKeywords: ["def", "fact", "return", "n*fact"]
  },
  {
    id: 87,
    type: "written",
    question: "Write Python code to print numbers divisible by 3 from 1 to 20.",
    answer: "for i in range(1,21):\n if i%3==0: print(i)",
    answerKeywords: ["for", "%3", "print"]
  },
  {
    id: 88,
    type: "written",
    question: "Write code to convert string s to uppercase.",
    answer: "s.upper()",
    answerKeywords: ["upper"]
  },
  {
    id: 89,
    type: "written",
    question: "Write Python code to reverse a list named nums.",
    answer: "nums.reverse()",
    answerKeywords: ["reverse"]
  },
  {
    id: 90,
    type: "written",
    question: "Write a list comprehension to get squares of numbers 1–5.",
    answer: "[x**2 for x in range(1,6)]",
    answerKeywords: ["[", "x**2", "for"]
  },
  {
    id: 91,
    type: "written",
    question: "Write a Python code to check if a string is palindrome.",
    answer: "s == s[::-1]",
    answerKeywords: ["[::-1]", "=="]
  },
  {
    id: 92,
    type: "written",
    question: "Write Python code to find sum of all elements in list nums.",
    answer: "sum(nums)",
    answerKeywords: ["sum"]
  },
  {
    id: 93,
    type: "written",
    question: "Write Python code to print even numbers from a list.",
    answer: "for n in nums:\n if n%2==0: print(n)",
    answerKeywords: ["for", "%2", "print"]
  },
  {
    id: 94,
    type: "written",
    question: "Write a Python statement to check the type of variable x.",
    answer: "type(x)",
    answerKeywords: ["type"]
  },
  {
    id: 95,
    type: "written",
    question: "Write Python code to combine two lists a and b.",
    answer: "a + b",
    answerKeywords: ["+", "list"]
  },
  {
    id: 96,
    type: "written",
    question: "Write Python code to remove duplicates from list nums.",
    answer: "list(set(nums))",
    answerKeywords: ["set", "list"]
  },
  {
    id: 97,
    type: "written",
    question: "Write Python code to print keys and values from dictionary d.",
    answer: "for k,v in d.items(): print(k,v)",
    answerKeywords: ["for", "items", "print"]
  },
  {
    id: 98,
    type: "written",
    question: "Write code to display current working directory.",
    answer: "import os; print(os.getcwd())",
    answerKeywords: ["os", "getcwd"]
  },
  {
    id: 99,
    type: "written",
    question: "Write Python code to print current date using datetime module.",
    answer: "from datetime import date; print(date.today())",
    answerKeywords: ["datetime", "today"]
  },
  {
    id: 100,
    type: "written",
    question: "Write Python code to check if a number is positive, negative, or zero.",
    answer: "if n>0: print('Positive')\nelif n<0: print('Negative')\nelse: print('Zero')",
    answerKeywords: ["if", "elif", "else", "positive", "negative", "zero"]
  }
];
/* ---------- Financial Literacy Question Bank (100 Questions) ---------- */

questionBank.finance = [
  // ==== 60 Multiple Choice Questions ====
  { id: 1, question: "What does ATM stand for?", options: ["Automatic Teller Machine","Automated Transfer Machine","Auto Transaction Mode","Account Transfer Method"], answer: "Automatic Teller Machine" },
  { id: 2, question: "What is a budget?", options: ["A list of expenses only","A plan for managing income and expenses","A tax form","A loan application"], answer: "A plan for managing income and expenses" },
  { id: 3, question: "What is income?", options: ["Money you spend","Money you earn","Money you borrow","Money you save"], answer: "Money you earn" },
  { id: 4, question: "Which one is a fixed expense?", options: ["Electricity bill","Movie ticket","Monthly rent","Grocery shopping"], answer: "Monthly rent" },
  { id: 5, question: "What is saving?", options: ["Spending all your money","Keeping money for future use","Lending money to others","Paying taxes"], answer: "Keeping money for future use" },
  { id: 6, question: "What does 'loan' mean?", options: ["Money you receive as a gift","Money you borrow that must be repaid","Money you save","Money you spend"], answer: "Money you borrow that must be repaid" },
  { id: 7, question: "What is an interest rate?", options: ["Extra amount paid for borrowing money","A discount rate","A type of tax","A savings goal"], answer: "Extra amount paid for borrowing money" },
  { id: 8, question: "What is the main purpose of insurance?", options: ["To make a profit","To protect against financial loss","To avoid taxes","To increase expenses"], answer: "To protect against financial loss" },
  { id: 9, question: "What does EMI stand for?", options: ["Every Monthly Income","Equated Monthly Instalment","Equal Money Investment","Easy Money Insurance"], answer: "Equated Monthly Instalment" },
  { id: 10, question: "Which is an example of digital payment?", options: ["Paytm","Cash","Cheque","Coin"], answer: "Paytm" },
  { id: 11, question: "What does credit card allow you to do?", options: ["Withdraw your salary early","Borrow money for purchases","Transfer money instantly","Save money automatically"], answer: "Borrow money for purchases" },
  { id: 12, question: "Which bank service allows online transactions?", options: ["ATM banking","Mobile banking","Manual banking","Cheque service"], answer: "Mobile banking" },
  { id: 13, question: "What is a need?", options: ["Something you want to buy","Something essential for living","A hobby","Luxury item"], answer: "Something essential for living" },
  { id: 14, question: "What is a want?", options: ["A necessity","A luxury or desire","A debt","A tax"], answer: "A luxury or desire" },
  { id: 15, question: "What does 'investment' mean?", options: ["Spending all your savings","Using money to earn more money","Borrowing from friends","Buying groceries"], answer: "Using money to earn more money" },
  { id: 16, question: "Which of these is an example of investment?", options: ["Buying toys","Putting money in mutual funds","Paying bills","Shopping for clothes"], answer: "Putting money in mutual funds" },
  { id: 17, question: "What is the full form of UPI?", options: ["Unified Payment Interface","Universal Payment Info","Union Pay India","Unique Pay Identifier"], answer: "Unified Payment Interface" },
  { id: 18, question: "What is the function of a bank?", options: ["Store and manage money","Sell goods","Print currency","Collect taxes"], answer: "Store and manage money" },
  { id: 19, question: "Which of these is a financial goal?", options: ["Going on vacation","Saving for education","Buying a car","All of the above"], answer: "All of the above" },
  { id: 20, question: "Which document is needed to open a bank account?", options: ["School ID","Aadhar card","Movie ticket","None"], answer: "Aadhar card" },
  { id: 21, question: "What is a debit card used for?", options: ["Borrowing money","Paying directly from your account","Saving money","Paying bills in advance"], answer: "Paying directly from your account" },
  { id: 22, question: "What does GST stand for?", options: ["General Sales Tax","Goods and Services Tax","Government Service Tax","Gross Spending Tax"], answer: "Goods and Services Tax" },
  { id: 23, question: "What is inflation?", options: ["Increase in prices over time","Decrease in prices","Increase in taxes","A type of investment"], answer: "Increase in prices over time" },
  { id: 24, question: "Which is safer: saving in a bank or keeping cash at home?", options: ["Home","Bank","Both same","None"], answer: "Bank" },
  { id: 25, question: "What is a financial scam?", options: ["A type of saving plan","A fraud to steal money","A government tax","A credit scheme"], answer: "A fraud to steal money" },
  { id: 26, question: "Which of these helps track spending?", options: ["Budgeting","Shopping","Entertainment","Borrowing"], answer: "Budgeting" },
  { id: 27, question: "What does 'asset' mean?", options: ["Something valuable you own","Something you owe","A monthly bill","A tax payment"], answer: "Something valuable you own" },
  { id: 28, question: "What does 'liability' mean?", options: ["An asset","A financial obligation or debt","A bank account","A type of insurance"], answer: "A financial obligation or debt" },
  { id: 29, question: "What does 'net worth' mean?", options: ["Income minus expenses","Assets minus liabilities","Savings only","Total debts"], answer: "Assets minus liabilities" },
  { id: 30, question: "Why should you save money?", options: ["For emergencies","To buy future needs","For investment","All of the above"], answer: "All of the above" },
  { id: 31, question: "Which of these is a short-term goal?", options: ["Buying a car next year","Retirement","College education","Buying a house"], answer: "Buying a car next year" },
  { id: 32, question: "Which is a long-term goal?", options: ["Buying snacks","Paying rent","Saving for retirement","Monthly bills"], answer: "Saving for retirement" },
  { id: 33, question: "What is a pension?", options: ["A savings plan for old age","A type of tax","An insurance policy","A bank loan"], answer: "A savings plan for old age" },
  { id: 34, question: "Which of these is a government-backed savings scheme?", options: ["PPF","Lottery","Shopping card","Gift voucher"], answer: "PPF" },
  { id: 35, question: "What does SIP stand for?", options: ["Systematic Investment Plan","Simple Income Process","Secure Insurance Plan","Standard Interest Policy"], answer: "Systematic Investment Plan" },
  { id: 36, question: "What is diversification in investment?", options: ["Investing in one place","Investing in different areas to reduce risk","Saving all money in bank","Buying gold only"], answer: "Investing in different areas to reduce risk" },
  { id: 37, question: "What does bankruptcy mean?", options: ["Having too much money","Being unable to pay debts","Saving more","Paying taxes late"], answer: "Being unable to pay debts" },
  { id: 38, question: "What is a cheque?", options: ["A written order to pay money from your account","A savings certificate","An ATM card","A type of tax form"], answer: "A written order to pay money from your account" },
  { id: 39, question: "What is a financial plan?", options: ["A set of spending rules","A guide to achieve money goals","A tax form","A debit card type"], answer: "A guide to achieve money goals" },
  { id: 40, question: "What does 'cash flow' mean?", options: ["Movement of money in and out","Only income","Only expenses","Loan repayment"], answer: "Movement of money in and out" },
  { id: 41, question: "What does 'credit score' show?", options: ["Your borrowing history and trustworthiness","Your income","Your savings amount","Your bank location"], answer: "Your borrowing history and trustworthiness" },
  { id: 42, question: "What is compound interest?", options: ["Interest on interest","Flat rate interest","No interest","One-time payment"], answer: "Interest on interest" },
  { id: 43, question: "Who issues currency in India?", options: ["RBI","SBI","SEBI","Finance Ministry"], answer: "RBI" },
  { id: 44, question: "What is a mutual fund?", options: ["A shared investment managed by professionals","A personal bank account","A business loan","Insurance policy"], answer: "A shared investment managed by professionals" },
  { id: 45, question: "Which of these is not a bank?", options: ["RBI","HDFC","SBI","ICICI"], answer: "RBI" },
  { id: 46, question: "What is an emergency fund?", options: ["Money for daily use","Money kept for unexpected expenses","Loan money","Salary account"], answer: "Money kept for unexpected expenses" },
  { id: 47, question: "What is e-wallet?", options: ["Digital form of money storage","Physical wallet","Loan account","Insurance app"], answer: "Digital form of money storage" },
  { id: 48, question: "What is taxation?", options: ["Government collecting money from citizens","Borrowing money","Saving money","Spending on luxury"], answer: "Government collecting money from citizens" },
  { id: 49, question: "Which is an example of direct tax?", options: ["Income tax","GST","Custom duty","Sales tax"], answer: "Income tax" },
  { id: 50, question: "What is cybersecurity in banking?", options: ["Protection of financial data online","Bank loans","Paper bills","Account statements"], answer: "Protection of financial data online" },
  { id: 51, question: "What is KYC?", options: ["Know Your Customer","Keep Your Cash","Know Your Card","Keep Yearly Credit"], answer: "Know Your Customer" },
  { id: 52, question: "Which of these is a non-banking financial company?", options: ["Bajaj Finance","SBI","RBI","BOI"], answer: "Bajaj Finance" },
  { id: 53, question: "What is mobile banking?", options: ["Using mobile for bank transactions","Paying cash","Visiting branch","ATM withdrawal"], answer: "Using mobile for bank transactions" },
  { id: 54, question: "What is cryptocurrency?", options: ["Digital currency using blockchain","Physical coin","Bank cheque","Loan"], answer: "Digital currency using blockchain" },
  { id: 55, question: "What is inflation’s impact on money value?", options: ["Decreases purchasing power","Increases value","No effect","Doubles it"], answer: "Decreases purchasing power" },
  { id: 56, question: "Which is a type of insurance?", options: ["Health insurance","Game insurance","Movie insurance","Travel pass"], answer: "Health insurance" },
  { id: 57, question: "Which app is used for UPI transactions?", options: ["Google Pay","Twitter","Zoom","Spotify"], answer: "Google Pay" },
  { id: 58, question: "Why should you track your expenses?", options: ["To save and plan better","To waste money","To pay taxes","To earn rewards"], answer: "To save and plan better" },
  { id: 59, question: "What is a loan EMI?", options: ["Fixed monthly payment for loan","Credit limit","Bank charge","Bonus payment"], answer: "Fixed monthly payment for loan" },
  { id: 60, question: "What is the best reason to invest early?", options: ["Longer time for growth","More taxes","Less saving","Immediate cash"], answer: "Longer time for growth" },

  // ==== 40 Written Questions ====
  { id: 61, question: "Explain the difference between income and expense.", write: true },
  { id: 62, question: "Why is saving money important for your future?", write: true },
  { id: 63, question: "Describe one way to reduce unnecessary spending.", write: true },
  { id: 64, question: "What are the benefits of keeping money in a bank?", write: true },
  { id: 65, question: "Explain the term 'interest' in simple words.", write: true },
  { id: 66, question: "How does online banking make life easier?", write: true },
  { id: 67, question: "Why should we avoid financial scams?", write: true },
  { id: 68, question: "What is the importance of creating a budget?", write: true },
  { id: 69, question: "Write two examples of digital payment methods.", write: true },
  { id: 70, question: "Explain what a financial goal means.", write: true },
  { id: 71, question: "Describe how you can plan your monthly expenses.", write: true },
  { id: 72, question: "Why is it important to track your spending habits?", write: true },
  { id: 73, question: "What happens if someone spends more than they earn?", write: true },
  { id: 74, question: "Explain how an insurance policy helps in emergencies.", write: true },
  { id: 75, question: "Describe the role of RBI in India’s economy.", write: true },
  { id: 76, question: "Why should passwords be kept private in online banking?", write: true },
  { id: 77, question: "Explain what is meant by a credit score.", write: true },
  { id: 78, question: "Why should people invest money instead of just saving?", write: true },
  { id: 79, question: "What is the importance of paying taxes honestly?", write: true },
  { id: 80, question: "Describe a situation where budgeting saved you money.", write: true },
  { id: 81, question: "Explain compound interest with a simple example.", write: true },
  { id: 82, question: "What can happen if you don’t repay your loan on time?", write: true },
  { id: 83, question: "How can students start developing financial discipline?", write: true },
  { id: 84, question: "Why is comparing prices before buying helpful?", write: true },
  { id: 85, question: "What is the meaning of financial independence?", write: true },
  { id: 86, question: "Why should we not share our OTP with others?", write: true },
  { id: 87, question: "Explain one way to identify fake financial messages.", write: true },
  { id: 88, question: "What are the steps to open a new bank account?", write: true },
  { id: 89, question: "Why is it important to have an emergency fund?", write: true },
  { id: 90, question: "How can inflation affect your savings?", write: true },
  { id: 91, question: "Write two benefits of using UPI for payments.", write: true },
  { id: 92, question: "Explain how mutual funds work.", write: true },
  { id: 93, question: "What are the advantages of financial planning?", write: true },
  { id: 94, question: "Why should people diversify their investments?", write: true },
  { id: 95, question: "How can one maintain a good credit score?", write: true },
  { id: 96, question: "Why should children learn financial literacy early?", write: true },
  { id: 97, question: "Explain how to differentiate between needs and wants.", write: true },
  { id: 98, question: "What steps can prevent online financial fraud?", write: true },
  { id: 99, question: "Why is record-keeping important in finance?", write: true },
  { id: 100, question: "Explain how digital financial platforms (like UPI or online banking) have made managing money easier for individuals.", write: true }
];

// ==============================
// 🧠 Critical Thinking — 100 Questions
// (60 MCQs + 40 Written)
// ==============================

questionBank.critical = [
  // ---------- MCQs (1–60) ----------
  { id: 1, type: "mcq", question: "Which of the following shows logical thinking?", options: ["Guessing answers", "Making decisions after reasoning", "Copying others", "Ignoring facts"], answer: "Making decisions after reasoning" },
  { id: 2, type: "mcq", question: "What is the first step in solving a problem?", options: ["Finding the cause", "Blaming someone", "Ignoring it", "Panicking"], answer: "Finding the cause" },
  { id: 3, type: "mcq", question: "If all roses are flowers and some flowers fade quickly, what can we say?", options: ["All roses fade quickly", "Some roses may fade quickly", "No roses fade quickly", "Roses are not flowers"], answer: "Some roses may fade quickly" },
  { id: 4, type: "mcq", question: "Which of these best defines critical thinking?", options: ["Believing everything", "Analyzing facts before deciding", "Acting emotionally", "Ignoring opinions"], answer: "Analyzing facts before deciding" },
  { id: 5, type: "mcq", question: "You see smoke coming from the kitchen. What should you do first?", options: ["Run away", "Investigate the source safely", "Call a friend", "Ignore it"], answer: "Investigate the source safely" },
  { id: 6, type: "mcq", question: "Which skill helps you check if information is true or false?", options: ["Judgement", "Critical thinking", "Memory", "Speed"], answer: "Critical thinking" },
  { id: 7, type: "mcq", question: "What do we call thinking about thinking?", options: ["Mindfulness", "Metacognition", "Brainstorming", "Logic"], answer: "Metacognition" },
  { id: 8, type: "mcq", question: "If A = B and B = C, what is the relation between A and C?", options: ["Equal", "Opposite", "Unknown", "Double"], answer: "Equal" },
  { id: 9, type: "mcq", question: "What helps in making a fair judgment?", options: ["Bias", "Facts", "Rumors", "Assumptions"], answer: "Facts" },
  { id: 10, type: "mcq", question: "Which question encourages critical thinking?", options: ["Who said it?", "Why do you think that?", "What’s your favorite color?", "How tall are you?"], answer: "Why do you think that?" },
  { id: 11, type: "mcq", question: "What is the opposite of critical thinking?", options: ["Emotional reaction", "Logical reasoning", "Evidence analysis", "Decision making"], answer: "Emotional reaction" },
  { id: 12, type: "mcq", question: "What is a fallacy?", options: ["A logical mistake", "A correct statement", "A proof", "An experiment"], answer: "A logical mistake" },
  { id: 13, type: "mcq", question: "You get two conflicting pieces of news. What’s the best step?", options: ["Believe the first one", "Check reliable sources", "Ignore both", "Share them"], answer: "Check reliable sources" },
  { id: 14, type: "mcq", question: "Which of the following is a sign of critical thinking?", options: ["Quick judging", "Questioning evidence", "Blind trust", "Guessing"], answer: "Questioning evidence" },
  { id: 15, type: "mcq", question: "What type of reasoning moves from general to specific?", options: ["Deductive", "Inductive", "Analytical", "Creative"], answer: "Deductive" },
  { id: 16, type: "mcq", question: "Which reasoning moves from specific examples to general conclusion?", options: ["Inductive", "Deductive", "Circular", "Random"], answer: "Inductive" },
  { id: 17, type: "mcq", question: "If all squares are rectangles, then:", options: ["All rectangles are squares", "All squares are rectangles", "None are related", "All shapes are equal"], answer: "All squares are rectangles" },
  { id: 18, type: "mcq", question: "What is bias?", options: ["Unfair preference", "Logical proof", "Accurate data", "Careful analysis"], answer: "Unfair preference" },
  { id: 19, type: "mcq", question: "Which of these actions helps in critical thinking?", options: ["Questioning assumptions", "Avoiding questions", "Copying others", "Skipping research"], answer: "Questioning assumptions" },
  { id: 20, type: "mcq", question: "Critical thinking mostly involves:", options: ["Judgment based on logic", "Guessing", "Faith", "Emotion"], answer: "Judgment based on logic" },
  { id: 21, type: "mcq", question: "If 5 cats catch 5 mice in 5 minutes, how many cats catch 100 mice in 100 minutes?", options: ["5", "10", "100", "25"], answer: "5" },
  { id: 22, type: "mcq", question: "What makes a decision 'informed'?", options: ["It’s based on evidence", "It’s based on opinion", "It’s random", "It’s emotional"], answer: "It’s based on evidence" },
  { id: 23, type: "mcq", question: "A conclusion based on small data may be:", options: ["Accurate", "Unreliable", "Proven", "Final"], answer: "Unreliable" },
  { id: 24, type: "mcq", question: "Which step is essential in problem-solving?", options: ["Understanding the problem", "Avoiding thinking", "Skipping facts", "Guessing"], answer: "Understanding the problem" },
  { id: 25, type: "mcq", question: "If it rains, the ground gets wet. It rained today, so:", options: ["The ground is wet", "The ground is dry", "It is windy", "There is snow"], answer: "The ground is wet" },
  { id: 26, type: "mcq", question: "Which of these is a logical fallacy?", options: ["Ad hominem", "Reasoning", "Analysis", "Evidence"], answer: "Ad hominem" },
  { id: 27, type: "mcq", question: "Critical thinking encourages:", options: ["Open-mindedness", "Narrow thinking", "Superstition", "Guesswork"], answer: "Open-mindedness" },
  { id: 28, type: "mcq", question: "A good argument must have:", options: ["Evidence and logic", "Strong emotions", "Popularity", "Length"], answer: "Evidence and logic" },
  { id: 29, type: "mcq", question: "What does 'correlation' mean?", options: ["One event affects another", "Two events occur together", "They are identical", "They are opposite"], answer: "Two events occur together" },
  { id: 30, type: "mcq", question: "Which question checks reasoning?", options: ["Is it true?", "Is it trending?", "Who said it?", "Is it funny?"], answer: "Is it true?" },
  { id: 31, type: "mcq", question: "Thinking 'outside the box' means:", options: ["Creative problem-solving", "Literal thinking", "Ignoring rules blindly", "Copying ideas"], answer: "Creative problem-solving" },
  { id: 32, type: "mcq", question: "Which thinking helps in innovation?", options: ["Critical and creative thinking", "Lazy thinking", "Superficial thinking", "Unrealistic thinking"], answer: "Critical and creative thinking" },
  { id: 33, type: "mcq", question: "If you want to convince someone logically, you must use:", options: ["Evidence", "Emotion", "Fear", "Popularity"], answer: "Evidence" },
  { id: 34, type: "mcq", question: "Which of these encourages wrong assumptions?", options: ["Stereotyping", "Analyzing facts", "Research", "Observation"], answer: "Stereotyping" },
  { id: 35, type: "mcq", question: "Why is questioning important in thinking?", options: ["It deepens understanding", "It wastes time", "It causes confusion", "It stops creativity"], answer: "It deepens understanding" },
  { id: 36, type: "mcq", question: "A valid argument is one where:", options: ["Conclusion follows logically", "It sounds emotional", "It’s popular", "It’s short"], answer: "Conclusion follows logically" },
  { id: 37, type: "mcq", question: "What is 'evidence-based decision'?", options: ["Decision backed by data", "Random guess", "Emotional choice", "Assumption"], answer: "Decision backed by data" },
  { id: 38, type: "mcq", question: "Which of these helps reduce bias?", options: ["Considering multiple viewpoints", "Believing rumors", "Ignoring feedback", "Overconfidence"], answer: "Considering multiple viewpoints" },
  { id: 39, type: "mcq", question: "In reasoning, 'premises' are:", options: ["Statements that support a conclusion", "Final decisions", "Assumptions", "Opinions"], answer: "Statements that support a conclusion" },
  { id: 40, type: "mcq", question: "What is a conclusion?", options: ["Result of reasoning", "A random thought", "A question", "An idea"], answer: "Result of reasoning" },
  { id: 41, type: "mcq", question: "Which of the following promotes logical thinking?", options: ["Reading and analysis", "Copying", "Avoiding facts", "Basing on feelings"], answer: "Reading and analysis" },
  { id: 42, type: "mcq", question: "When is a decision 'rational'?", options: ["When it’s based on logic and evidence", "When it’s random", "When others agree", "When it’s quick"], answer: "When it’s based on logic and evidence" },
  { id: 43, type: "mcq", question: "Which is an example of a false cause?", options: ["It rained after I washed the car, so washing causes rain", "The sun rises daily", "Plants need sunlight", "Water boils at 100°C"], answer: "It rained after I washed the car, so washing causes rain" },
  { id: 44, type: "mcq", question: "In debates, what strengthens your argument?", options: ["Evidence and logic", "Shouting louder", "Ignoring others", "Changing topic"], answer: "Evidence and logic" },
  { id: 45, type: "mcq", question: "What is the best way to verify information online?", options: ["Cross-check multiple sources", "Believe the first link", "Trust social media", "Ignore evidence"], answer: "Cross-check multiple sources" },
  { id: 46, type: "mcq", question: "Which of these represents real-world critical thinking?", options: ["Comparing job offers", "Memorizing answers", "Copying notes", "Following orders"], answer: "Comparing job offers" },
  { id: 47, type: "mcq", question: "What is ethical reasoning?", options: ["Deciding right or wrong logically", "Ignoring morals", "Choosing what’s easy", "Following blindly"], answer: "Deciding right or wrong logically" },
  { id: 48, type: "mcq", question: "What’s the purpose of analyzing evidence?", options: ["To find truth", "To confuse", "To believe myths", "To waste time"], answer: "To find truth" },
  { id: 49, type: "mcq", question: "Which question improves decision-making?", options: ["What are my options?", "Who will blame me?", "Why try?", "Who’s watching?"], answer: "What are my options?" },
  { id: 50, type: "mcq", question: "Why is data important in reasoning?", options: ["It supports claims objectively", "It confuses people", "It replaces logic", "It’s optional"], answer: "It supports claims objectively" },
  { id: 51, type: "mcq", question: "What kind of reasoning do detectives use?", options: ["Analytical reasoning", "Random guessing", "Emotional thinking", "Superstitions"], answer: "Analytical reasoning" },
  { id: 52, type: "mcq", question: "Which of these questions helps find bias?", options: ["Am I being fair?", "Do I agree?", "Do I like this?", "Can I skip this?"], answer: "Am I being fair?" },
  { id: 53, type: "mcq", question: "What helps in evaluating arguments?", options: ["Logic and facts", "Personal opinion", "Popularity", "Repetition"], answer: "Logic and facts" },
  { id: 54, type: "mcq", question: "When you evaluate both pros and cons, you are:", options: ["Analyzing critically", "Guessing", "Reacting fast", "Ignoring details"], answer: "Analyzing critically" },
  { id: 55, type: "mcq", question: "What is confirmation bias?", options: ["Believing only what supports your view", "Checking all sides", "Questioning facts", "Thinking logically"], answer: "Believing only what supports your view" },
  { id: 56, type: "mcq", question: "Which statement shows open-mindedness?", options: ["I’ll hear your view", "I’m always right", "No one can change me", "Don’t talk"], answer: "I’ll hear your view" },
  { id: 57, type: "mcq", question: "Why do critical thinkers ask 'why'?", options: ["To understand deeply", "To argue", "To waste time", "To show off"], answer: "To understand deeply" },
  { id: 58, type: "mcq", question: "Which is an example of real-world critical thinking?", options: ["Choosing between two investments", "Guessing exam answers", "Following rumors", "Ignoring data"], answer: "Choosing between two investments" },
  { id: 59, type: "mcq", question: "Which tool helps in analyzing data?", options: ["Graphs and patterns", "Rumors", "Social media", "Randomness"], answer: "Graphs and patterns" },
  { id: 60, type: "mcq", question: "What is the ultimate goal of critical thinking?", options: ["Making sound judgments", "Arguing better", "Winning debates", "Being fast"], answer: "Making sound judgments" },

  // ---------- Written Questions (61–100) ----------
  // Continuing Critical Thinking written-based questions (61–100)
{ id: 61, type: "text", question: "Explain in your own words what critical thinking means.", answer: "Thinking clearly and logically to make reasoned decisions.", answerKeywords: ["thinking", "logical", "reasoned"] },
{ id: 62, type: "text", question: "Why is it important to verify information before sharing it online?", answer: "To prevent spreading false or misleading information.", answerKeywords: ["verify", "false", "misleading"] },
{ id: 63, type: "text", question: "How can you improve your problem-solving skills?", answer: "By practicing regularly and analyzing mistakes.", answerKeywords: ["practice", "analyze", "improve"] },
{ id: 64, type: "text", question: "Give one example of bias in daily life.", answer: "Preferring information that supports our own opinions.", answerKeywords: ["bias", "opinions", "preference"] },
{ id: 65, type: "text", question: "Why should you consider multiple perspectives before judging a situation?", answer: "To make fair and balanced decisions.", answerKeywords: ["perspective", "fair", "balanced"] },
{ id: 66, type: "text", question: "What question should you ask when faced with a rumor?", answer: "Is it supported by evidence or just opinion?", answerKeywords: ["evidence", "rumor", "proof"] },
{ id: 67, type: "text", question: "How can teamwork improve decision-making?", answer: "Different people bring new ideas and reduce mistakes.", answerKeywords: ["teamwork", "ideas", "mistakes"] },
{ id: 68, type: "text", question: "Give one situation where critical thinking helps in school.", answer: "When solving complex math or science problems logically.", answerKeywords: ["school", "problem", "logical"] },
{ id: 69, type: "text", question: "What should you do if your first solution fails?", answer: "Analyze what went wrong and try another approach.", answerKeywords: ["analyze", "approach", "try again"] },
{ id: 70, type: "text", question: "Why do critical thinkers avoid assumptions?", answer: "Because assumptions can lead to wrong conclusions.", answerKeywords: ["assumptions", "wrong", "conclusion"] },
{ id: 71, type: "text", question: "Describe a real-world example of critical thinking in business.", answer: "Evaluating market data before launching a product.", answerKeywords: ["business", "market", "evaluate"] },
{ id: 72, type: "text", question: "Why should we question authority or popular opinion sometimes?", answer: "Because they can also be wrong or biased.", answerKeywords: ["authority", "question", "bias"] },
{ id: 73, type: "text", question: "What makes a decision ethical?", answer: "When it is fair, honest, and respects others.", answerKeywords: ["ethical", "fair", "honest"] },
{ id: 74, type: "text", question: "How can you detect fake news online?", answer: "By checking sources and cross-verifying facts.", answerKeywords: ["fake news", "sources", "verify"] },
{ id: 75, type: "text", question: "Why should you think about long-term effects of your actions?", answer: "Because they affect future outcomes.", answerKeywords: ["long-term", "future", "effects"] },
{ id: 76, type: "text", question: "Give an example of logical reasoning in daily life.", answer: "Planning the best route to school to save time.", answerKeywords: ["logic", "reasoning", "route"] },
{ id: 77, type: "text", question: "How can emotions affect decision-making?", answer: "They can cause bias or cloud judgment.", answerKeywords: ["emotions", "bias", "judgment"] },
{ id: 78, type: "text", question: "Why is asking questions an important skill?", answer: "It helps you understand deeply and think critically.", answerKeywords: ["question", "understand", "critical"] },
{ id: 79, type: "text", question: "What should you do when two options seem equally good?", answer: "Compare pros and cons to decide logically.", answerKeywords: ["compare", "pros", "cons"] },
{ id: 80, type: "text", question: "How can observation help in solving problems?", answer: "It helps you notice details and patterns.", answerKeywords: ["observe", "details", "patterns"] },
{ id: 81, type: "text", question: "What kind of thinking helps in scientific experiments?", answer: "Analytical and evidence-based thinking.", answerKeywords: ["scientific", "analytical", "evidence"] },
{ id: 82, type: "text", question: "Why should students challenge their own ideas?", answer: "To grow and refine their understanding.", answerKeywords: ["challenge", "grow", "understanding"] },
{ id: 83, type: "text", question: "What is the benefit of being open-minded?", answer: "You can learn from others and improve decisions.", answerKeywords: ["open-minded", "learn", "improve"] },
{ id: 84, type: "text", question: "Why do people jump to conclusions?", answer: "Because they rely on quick guesses instead of facts.", answerKeywords: ["jump", "conclusion", "guess"] },
{ id: 85, type: "text", question: "How can curiosity improve critical thinking?", answer: "It motivates you to explore and question more.", answerKeywords: ["curiosity", "explore", "question"] },
{ id: 86, type: "text", question: "How can you test if a claim is true?", answer: "By finding reliable evidence or experiments.", answerKeywords: ["claim", "evidence", "test"] },
{ id: 87, type: "text", question: "Why is peer discussion useful in reasoning tasks?", answer: "It exposes you to new ideas and viewpoints.", answerKeywords: ["discussion", "peer", "viewpoints"] },
{ id: 88, type: "text", question: "What role does logic play in debates?", answer: "It helps make arguments valid and strong.", answerKeywords: ["debate", "logic", "argument"] },
{ id: 89, type: "text", question: "Give an example of creative problem-solving.", answer: "Designing a new tool from simple materials.", answerKeywords: ["creative", "problem", "solution"] },
{ id: 90, type: "text", question: "Why should you evaluate sources before believing data?", answer: "To avoid being misled by unreliable information.", answerKeywords: ["sources", "evaluate", "unreliable"] },
{ id: 91, type: "text", question: "What can you learn from failed attempts?", answer: "They help identify what not to repeat next time.", answerKeywords: ["fail", "learn", "improve"] },
{ id: 92, type: "text", question: "How can patterns help in predicting outcomes?", answer: "They show trends that repeat over time.", answerKeywords: ["patterns", "predict", "trends"] },
{ id: 93, type: "text", question: "What is an argument based on evidence called?", answer: "A logical argument.", answerKeywords: ["evidence", "argument", "logical"] },
{ id: 94, type: "text", question: "How can you balance logic and emotion in decisions?", answer: "By considering both facts and feelings wisely.", answerKeywords: ["balance", "logic", "emotion"] },
{ id: 95, type: "text", question: "Why is it important to think before reacting?", answer: "To avoid impulsive and harmful choices.", answerKeywords: ["think", "react", "impulsive"] },
{ id: 96, type: "text", question: "How can stories improve critical thinking?", answer: "They let you explore different viewpoints safely.", answerKeywords: ["stories", "viewpoints", "explore"] },
{ id: 97, type: "text", question: "What is one common barrier to critical thinking?", answer: "Believing everything you hear without questioning.", answerKeywords: ["barrier", "questioning", "believe"] },
{ id: 98, type: "text", question: "How can you apply critical thinking in daily choices?", answer: "By comparing options and choosing logically.", answerKeywords: ["daily", "choices", "logical"] },
{ id: 99, type: "text", question: "Why should leaders be good critical thinkers?", answer: "Because they make important decisions affecting others.", answerKeywords: ["leaders", "decisions", "critical"] },
{ id: 100, type: "text", question: "Summarize how critical thinking helps in real life.", answer: "It helps solve problems and make better decisions.", answerKeywords: ["real life", "decisions", "solve"] },
];
/* ==============================
   🌐 WEB DEVELOPMENT QUESTION BANK (100)
   ============================== */

questionBank.web = [
  // ---------- MCQs (1–60) ----------
  { id: 1, type: "mcq", topic: "Basics", question: "What does WWW stand for?", options: ["World Wide Web", "Wide World Web", "Web World Wide", "Wide Web World"], answer: "World Wide Web" },
  { id: 2, type: "mcq", topic: "Basics", question: "Which is used to view websites?", options: ["Compiler", "Browser", "Interpreter", "Database"], answer: "Browser" },
  { id: 3, type: "mcq", topic: "Basics", question: "A website is a collection of what?", options: ["Books", "Web pages", "Programs", "Emails"], answer: "Web pages" },
  { id: 4, type: "mcq", topic: "Basics", question: "What does URL stand for?", options: ["Uniform Resource Locator", "Universal Research Link", "Unified Reference Line", "Unique Routing Link"], answer: "Uniform Resource Locator" },
  { id: 5, type: "mcq", topic: "Basics", question: "Which language is used to structure a web page?", options: ["CSS", "HTML", "JavaScript", "Python"], answer: "HTML" },
  { id: 6, type: "mcq", topic: "Basics", question: "Which tag is used for the largest heading in HTML?", options: ["<h6>", "<head>", "<h1>", "<header>"], answer: "<h1>" },
  { id: 7, type: "mcq", topic: "HTML", question: "Which tag is used to insert an image?", options: ["<img>", "<src>", "<image>", "<pic>"], answer: "<img>" },
  { id: 8, type: "mcq", topic: "HTML", question: "Which attribute specifies the link destination?", options: ["href", "src", "alt", "target"], answer: "href" },
  { id: 9, type: "mcq", topic: "HTML", question: "Which tag creates a line break?", options: ["<break>", "<lb>", "<br>", "<newline>"], answer: "<br>" },
  { id: 10, type: "mcq", topic: "HTML", question: "Which tag defines a table row?", options: ["<td>", "<tr>", "<th>", "<table>"], answer: "<tr>" },
  { id: 11, type: "mcq", topic: "HTML", question: "Which tag defines an unordered list?", options: ["<ol>", "<ul>", "<li>", "<list>"], answer: "<ul>" },
  { id: 12, type: "mcq", topic: "HTML", question: "Which tag is used for hyperlinks?", options: ["<a>", "<link>", "<href>", "<url>"], answer: "<a>" },
  { id: 13, type: "mcq", topic: "HTML", question: "What does <title> define?", options: ["Main body", "Tab name", "Heading", "Footer"], answer: "Tab name" },
  { id: 14, type: "mcq", topic: "CSS", question: "What does CSS stand for?", options: ["Cascading Style Sheets", "Creative Style System", "Computer Style Syntax", "Colorful Sheet Styles"], answer: "Cascading Style Sheets" },
  { id: 15, type: "mcq", topic: "CSS", question: "Which property changes text color?", options: ["font-color", "color", "text-color", "foreground"], answer: "color" },
  { id: 16, type: "mcq", topic: "CSS", question: "How do you select an element with class 'btn'?", options: ["#btn", ".btn", "btn", "*btn"], answer: ".btn" },
  { id: 17, type: "mcq", topic: "CSS", question: "Which CSS property changes the background color?", options: ["background-color", "bgcolor", "color-back", "back"], answer: "background-color" },
  { id: 18, type: "mcq", topic: "CSS", question: "Which property controls text size?", options: ["font-size", "text-size", "size", "font"], answer: "font-size" },
  { id: 19, type: "mcq", topic: "CSS", question: "Which property adds space inside the border?", options: ["padding", "margin", "spacing", "border-gap"], answer: "padding" },
  { id: 20, type: "mcq", topic: "CSS", question: "Which property makes text bold?", options: ["font-weight", "font-style", "bold", "text-thickness"], answer: "font-weight" },
  { id: 21, type: "mcq", topic: "CSS", question: "Which value makes an element invisible but still take space?", options: ["display:none", "visibility:hidden", "opacity:0", "hide:true"], answer: "visibility:hidden" },
  { id: 22, type: "mcq", topic: "JS", question: "What does JS stand for?", options: ["JavaScript", "JavaSystem", "JustScript", "JScript"], answer: "JavaScript" },
  { id: 23, type: "mcq", topic: "JS", question: "Which HTML tag includes JavaScript?", options: ["<script>", "<js>", "<code>", "<javascript>"], answer: "<script>" },
  { id: 24, type: "mcq", topic: "JS", question: "How do you write 'Hello' in an alert box?", options: ["msg('Hello')", "alert('Hello')", "msgBox('Hello')", "prompt('Hello')"], answer: "alert('Hello')" },
  { id: 25, type: "mcq", topic: "JS", question: "Which symbol is used for comments in JS?", options: ["//", "#", "<!--", "/* */"], answer: "//" },
  { id: 26, type: "mcq", topic: "JS", question: "How do you declare a variable?", options: ["var name", "variable name", "v name", "int name"], answer: "var name" },
  { id: 27, type: "mcq", topic: "JS", question: "Which function prints to the console?", options: ["console.log()", "print()", "echo()", "log.print()"], answer: "console.log()" },
  { id: 28, type: "mcq", topic: "JS", question: "Which operator checks equality of value and type?", options: ["==", "=", "===", "!="], answer: "===" },
  { id: 29, type: "mcq", topic: "JS", question: "Which keyword defines a function?", options: ["func", "function", "def", "define"], answer: "function" },
  { id: 30, type: "mcq", topic: "JS", question: "Which method changes text of an element?", options: ["innerText", "textContent", "innerHTML", "all of these"], answer: "all of these" },
  { id: 31, type: "mcq", topic: "Web", question: "What is front-end development?", options: ["Server-side code", "User interface design", "Database handling", "AI modeling"], answer: "User interface design" },
  { id: 32, type: "mcq", topic: "Web", question: "Which is not a front-end language?", options: ["HTML", "CSS", "Python", "JavaScript"], answer: "Python" },
  { id: 33, type: "mcq", topic: "Web", question: "Which is a back-end language?", options: ["HTML", "CSS", "Python", "Bootstrap"], answer: "Python" },
  { id: 34, type: "mcq", topic: "Web", question: "What does HTTP stand for?", options: ["HyperText Transfer Protocol", "Hyper Transfer Text Process", "Hyper Terminal Transfer Program", "Host Transfer Type Protocol"], answer: "HyperText Transfer Protocol" },
  { id: 35, type: "mcq", topic: "Web", question: "Which of these is a domain extension?", options: [".com", ".txt", ".jpg", ".exe"], answer: ".com" },
  { id: 36, type: "mcq", topic: "Web", question: "What is a responsive website?", options: ["Fast", "Adapts to screen sizes", "Uses AI", "Has database"], answer: "Adapts to screen sizes" },
  { id: 37, type: "mcq", topic: "Web", question: "Which tag links an external CSS file?", options: ["<css>", "<link>", "<style>", "<script>"], answer: "<link>" },
  { id: 38, type: "mcq", topic: "Web", question: "Which framework is used for responsive design?", options: ["React", "Bootstrap", "TensorFlow", "NumPy"], answer: "Bootstrap" },
  { id: 39, type: "mcq", topic: "AI", question: "What does AI stand for?", options: ["Automatic Information", "Artificial Intelligence", "Advanced Internet", "Auto Input"], answer: "Artificial Intelligence" },
  { id: 40, type: "mcq", topic: "AI", question: "Which language is most used for AI?", options: ["HTML", "Python", "CSS", "SQL"], answer: "Python" },
  { id: 41, type: "mcq", topic: "AI", question: "Which library is used for AI in Python?", options: ["numpy", "pandas", "tensorflow", "requests"], answer: "tensorflow" },
  { id: 42, type: "mcq", topic: "AI", question: "AI is used in which of these?", options: ["Chatbots", "Recommendation systems", "Self-driving cars", "All of these"], answer: "All of these" },
  { id: 43, type: "mcq", topic: "Hosting", question: "Which service hosts websites online?", options: ["GitHub Pages", "YouTube", "Spotify", "Excel"], answer: "GitHub Pages" },
  { id: 44, type: "mcq", topic: "Hosting", question: "Which record maps domain to IP address?", options: ["A record", "MX record", "CNAME", "TXT"], answer: "A record" },
  { id: 45, type: "mcq", topic: "Hosting", question: "Which platform is used to manage version control?", options: ["GitHub", "Drive", "Docs", "Notepad"], answer: "GitHub" },
  { id: 46, type: "mcq", topic: "Advanced", question: "What does API stand for?", options: ["Application Programming Interface", "Advanced Program Interaction", "Automated Process Input", "Applied Protocol Integration"], answer: "Application Programming Interface" },
  { id: 47, type: "mcq", topic: "Advanced", question: "Which JavaScript library builds UIs?", options: ["React", "Django", "Flask", "Pandas"], answer: "React" },
  { id: 48, type: "mcq", topic: "Advanced", question: "Which HTML element is semantic?", options: ["<div>", "<span>", "<header>", "<b>"], answer: "<header>" },
  { id: 49, type: "mcq", topic: "Advanced", question: "What is SEO?", options: ["Search Engine Optimization", "Server Execution Order", "Script Element Output", "Site Enhancement Option"], answer: "Search Engine Optimization" },
  { id: 50, type: "mcq", topic: "Advanced", question: "Which protocol secures web communication?", options: ["HTTP", "HTTPS", "FTP", "SMTP"], answer: "HTTPS" },
  { id: 51, type: "mcq", topic: "Advanced", question: "What is JSON used for?", options: ["Styling", "Data exchange", "Linking pages", "Hosting"], answer: "Data exchange" },
  { id: 52, type: "mcq", topic: "Advanced", question: "Which tag embeds video?", options: ["<vid>", "<video>", "<media>", "<mp4>"], answer: "<video>" },
  { id: 53, type: "mcq", topic: "Advanced", question: "Which tool inspects elements on a web page?", options: ["Browser dev tools", "Console", "VS Code", "Search bar"], answer: "Browser dev tools" },
  { id: 54, type: "mcq", topic: "Advanced", question: "Which CSS unit is relative to the parent element?", options: ["em", "px", "%", "vh"], answer: "em" },
  { id: 55, type: "mcq", topic: "Advanced", question: "Which HTML tag defines metadata?", options: ["<meta>", "<head>", "<data>", "<info>"], answer: "<meta>" },
  { id: 56, type: "mcq", topic: "Advanced", question: "Which JavaScript feature handles async code?", options: ["Promises", "Classes", "Loops", "Objects"], answer: "Promises" },
  { id: 57, type: "mcq", topic: "Advanced", question: "Which database is often used in web apps?", options: ["MongoDB", "Excel", "PowerPoint", "Paint"], answer: "MongoDB" },
  { id: 58, type: "mcq", topic: "Advanced", question: "Which tag creates a form?", options: ["<input>", "<form>", "<submit>", "<label>"], answer: "<form>" },
  { id: 59, type: "mcq", topic: "Advanced", question: "Which HTML5 element plays audio?", options: ["<audio>", "<sound>", "<music>", "<mp3>"], answer: "<audio>" },
  { id: 60, type: "mcq", topic: "Advanced", question: "Which protocol sends emails?", options: ["SMTP", "HTTP", "FTP", "IMAP"], answer: "SMTP" },

  // ---------- WRITTEN QUESTIONS (61–100) ----------
  { id: 61, type: "written", question: "What is a website?", answer: "A collection of linked web pages accessible through the internet.", answerKeywords: ["website", "pages", "internet"] },
  { id: 62, type: "written", question: "Write the basic structure of an HTML document.", answer: "<!DOCTYPE html><html><head><title></title></head><body></body></html>", answerKeywords: ["html", "head", "body"] },
  { id: 63, type: "written", question: "How do you link CSS to HTML?", answer: "<link rel='stylesheet' href='style.css'>", answerKeywords: ["link", "stylesheet", "href"] },
  { id: 64, type: "written", question: "Write HTML to insert an image.", answer: "<img src='image.jpg' alt='image'>", answerKeywords: ["img", "src", "alt"] },
  { id: 65, type: "written", question: "How do you make text bold using HTML?", answer: "<b>text</b>", answerKeywords: ["b", "bold"] },
  { id: 66, type: "written", question: "Write a CSS rule to make text red.", answer: "p { color: red; }", answerKeywords: ["color", "red"] },
  { id: 67, type: "written", question: "How do you center text in CSS?", answer: "text-align: center;", answerKeywords: ["text-align", "center"] },
  { id: 68, type: "written", question: "Write JavaScript to show 'Hello!'", answer: "alert('Hello!')", answerKeywords: ["alert", "Hello"] },
  { id: 69, type: "written", question: "How do you declare a variable in JS?", answer: "var x;", answerKeywords: ["var"] },
  { id: 70, type: "written", question: "Write JavaScript to add 2 numbers a and b.", answer: "a + b", answerKeywords: ["+", "a", "b"] },
  { id: 71, type: "written", question: "How to change HTML element text in JS?", answer: "document.getElementById('id').innerText = 'New Text';", answerKeywords: ["innerText", "document"] },
  { id: 72, type: "written", question: "What is AI?", answer: "AI stands for Artificial Intelligence — machines that simulate human thinking.", answerKeywords: ["Artificial", "Intelligence"] },
  { id: 73, type: "written", question: "Write the HTML for a simple button.", answer: "<button>Click Me</button>", answerKeywords: ["button"] },
  { id: 74, type: "written", question: "What is CSS used for?", answer: "It is used to style and design HTML pages.", answerKeywords: ["style", "design"] },
  { id: 75, type: "written", question: "Write HTML for a hyperlink.", answer: "<a href='https://example.com'>Visit</a>", answerKeywords: ["a", "href"] },
  { id: 76, type: "written", question: "Write CSS to add a border to a div.", answer: "div { border: 1px solid black; }", answerKeywords: ["border"] },
  { id: 77, type: "written", question: "How do you make a list in HTML?", answer: "<ul><li>Item</li></ul>", answerKeywords: ["ul", "li"] },
  { id: 78, type: "written", question: "What is the use of <head> tag?", answer: "It contains metadata, title, and links to stylesheets.", answerKeywords: ["metadata", "title"] },
{ id: 79, type: "written", question: "Write JS code to print 'Skill for Future' in console.", answer: "console.log('Skill for Future');", answerKeywords: ["console", "log"] },
  { id: 80, type: "written", question: "What does <title> tag define?", answer: "It defines the title shown in the browser tab.", answerKeywords: ["title", "browser"] },
  { id: 81, type: "written", question: "Write HTML code for a table with 2 rows and 2 columns.", answer: "<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>", answerKeywords: ["table", "tr", "td"] },
  { id: 82, type: "written", question: "What is JavaScript used for?", answer: "It is used to make web pages interactive and dynamic.", answerKeywords: ["interactive", "dynamic"] },
  { id: 83, type: "written", question: "Write HTML for a paragraph.", answer: "<p>This is a paragraph.</p>", answerKeywords: ["p"] },
  { id: 84, type: "written", question: "Write CSS to change background color to blue.", answer: "body { background-color: blue; }", answerKeywords: ["background-color", "blue"] },
  { id: 85, type: "written", question: "What does the <div> tag do?", answer: "It defines a division or section in an HTML document.", answerKeywords: ["division", "section"] },
  { id: 86, type: "written", question: "Write HTML code for a comment.", answer: "<!-- This is a comment -->", answerKeywords: ["comment"] },
  { id: 87, type: "written", question: "How do you add a video in HTML?", answer: "<video controls><source src='video.mp4' type='video/mp4'></video>", answerKeywords: ["video", "source"] },
  { id: 88, type: "written", question: "Write CSS to center a div horizontally.", answer: "div { margin: 0 auto; width: 50%; }", answerKeywords: ["margin", "auto"] },
  { id: 89, type: "written", question: "Write JS to display an alert when a button is clicked.", answer: "document.querySelector('button').onclick = function(){ alert('Clicked!'); }", answerKeywords: ["onclick", "alert"] },
  { id: 90, type: "written", question: "What is Bootstrap used for?", answer: "It is a CSS framework used for building responsive websites.", answerKeywords: ["framework", "responsive"] },
  { id: 91, type: "written", question: "Write HTML code to create an input field.", answer: "<input type='text' placeholder='Enter name'>", answerKeywords: ["input", "placeholder"] },
  { id: 92, type: "written", question: "Write CSS to make text italic.", answer: "p { font-style: italic; }", answerKeywords: ["font-style", "italic"] },
  { id: 93, type: "written", question: "What is the use of <meta> tag?", answer: "It provides metadata like description, author, or viewport.", answerKeywords: ["metadata", "viewport"] },
  { id: 94, type: "written", question: "Write JS to change background color using an event.", answer: "document.body.style.background='yellow';", answerKeywords: ["background", "event"] },
  { id: 95, type: "written", question: "How do you connect JS to HTML?", answer: "<script src='script.js'></script>", answerKeywords: ["script", "src"] },
  { id: 96, type: "written", question: "Write CSS for rounded image corners.", answer: "img { border-radius: 10px; }", answerKeywords: ["border-radius"] },
  { id: 97, type: "written", question: "Write HTML code for an ordered list.", answer: "<ol><li>First</li><li>Second</li></ol>", answerKeywords: ["ol", "li"] },
  { id: 98, type: "written", question: "Write CSS for hover effect on a button.", answer: "button:hover { background-color: green; }", answerKeywords: ["hover", "background-color"] },
  { id: 99, type: "written", question: "What is an API?", answer: "An interface that allows different applications to communicate with each other.", answerKeywords: ["interface", "applications"] },
  { id: 100, type: "written", question: "Explain client and server in web development.", answer: "Client is the user's device/browser; server stores and processes data.", answerKeywords: ["client", "server", "data"] }
];
/* ==============================
   🤖 AI QUESTION BANK (100)
   ============================== */

questionBank.ai = [
  // ---------- MCQs (1–60) ----------
  { id: 1, type: "mcq", topic: "Basics", question: "What does AI stand for?", options: ["Automatic Intelligence", "Artificial Intelligence", "Advanced Input", "Analytical Integration"], answer: "Artificial Intelligence" },
  { id: 2, type: "mcq", topic: "Basics", question: "Which of these best defines AI?", options: ["Human-like learning in machines", "Internet automation", "Data typing", "Computer repair"], answer: "Human-like learning in machines" },
  { id: 3, type: "mcq", topic: "Basics", question: "Which field does AI belong to?", options: ["Computer Science", "Biology", "Chemistry", "Physics"], answer: "Computer Science" },
  { id: 4, type: "mcq", topic: "Basics", question: "Which of these is an AI application?", options: ["Chatbot", "Spreadsheet", "Keyboard", "Printer"], answer: "Chatbot" },
  { id: 5, type: "mcq", topic: "Basics", question: "AI works by learning from what?", options: ["Data", "Air", "Sound", "Weather"], answer: "Data" },
  { id: 6, type: "mcq", topic: "Basics", question: "Which device uses AI voice assistant?", options: ["Smartphone", "Fan", "Calculator", "Light bulb"], answer: "Smartphone" },
  { id: 7, type: "mcq", topic: "Applications", question: "Which AI assistant is made by Apple?", options: ["Alexa", "Siri", "Google Assistant", "Cortana"], answer: "Siri" },
  { id: 8, type: "mcq", topic: "Applications", question: "Which company made Alexa?", options: ["Amazon", "Google", "Microsoft", "Meta"], answer: "Amazon" },
  { id: 9, type: "mcq", topic: "Applications", question: "Which AI is used for self-driving cars?", options: ["Computer Vision", "Voice AI", "Game AI", "Weather AI"], answer: "Computer Vision" },
  { id: 10, type: "mcq", topic: "Applications", question: "Which of these uses AI in education?", options: ["Duolingo", "Paint", "Excel", "Notepad"], answer: "Duolingo" },
  { id: 11, type: "mcq", topic: "AI Types", question: "Which type of AI is limited to specific tasks?", options: ["Narrow AI", "General AI", "Super AI", "Creative AI"], answer: "Narrow AI" },
  { id: 12, type: "mcq", topic: "AI Types", question: "Which AI level matches human intelligence?", options: ["General AI", "Narrow AI", "Simple AI", "Strong AI"], answer: "General AI" },
  { id: 13, type: "mcq", topic: "AI Types", question: "Which AI surpasses human ability?", options: ["Super AI", "Weak AI", "Low AI", "Virtual AI"], answer: "Super AI" },
  { id: 14, type: "mcq", topic: "ML", question: "What does ML stand for?", options: ["Machine Learning", "Machine Logic", "Manual Learning", "Meta Learning"], answer: "Machine Learning" },
  { id: 15, type: "mcq", topic: "ML", question: "Machine Learning helps systems to?", options: ["Learn from data automatically", "Run faster", "Use less power", "Display better graphics"], answer: "Learn from data automatically" },
  { id: 16, type: "mcq", topic: "ML", question: "Which of these is a Python library for ML?", options: ["scikit-learn", "pandas", "requests", "matplotlib"], answer: "scikit-learn" },
  { id: 17, type: "mcq", topic: "ML", question: "Which algorithm is used for classification?", options: ["Decision Tree", "Bubble Sort", "Quick Sort", "DFS"], answer: "Decision Tree" },
  { id: 18, type: "mcq", topic: "ML", question: "Which type of ML uses labeled data?", options: ["Supervised Learning", "Unsupervised Learning", "Reinforcement Learning", "Self Learning"], answer: "Supervised Learning" },
  { id: 19, type: "mcq", topic: "ML", question: "Which ML technique uses rewards and penalties?", options: ["Reinforcement Learning", "Deep Learning", "Supervised Learning", "Manual Learning"], answer: "Reinforcement Learning" },
  { id: 20, type: "mcq", topic: "DL", question: "What does DL stand for?", options: ["Deep Learning", "Data Logic", "Direct Learning", "Digital Logic"], answer: "Deep Learning" },
  { id: 21, type: "mcq", topic: "DL", question: "Deep learning uses structures called?", options: ["Neural Networks", "Decision Trees", "Graphs", "Tables"], answer: "Neural Networks" },
  { id: 22, type: "mcq", topic: "DL", question: "Which company created TensorFlow?", options: ["Google", "Microsoft", "Apple", "Amazon"], answer: "Google" },
  { id: 23, type: "mcq", topic: "DL", question: "What does a neuron do in AI?", options: ["Processes data input", "Stores HTML", "Plays audio", "Displays CSS"], answer: "Processes data input" },
  { id: 24, type: "mcq", topic: "DL", question: "Which AI concept mimics the human brain?", options: ["Neural Network", "Database", "Algorithm", "Spreadsheet"], answer: "Neural Network" },
  { id: 25, type: "mcq", topic: "Data", question: "Which is used to train AI?", options: ["Datasets", "Music", "Websites", "Fonts"], answer: "Datasets" },
  { id: 26, type: "mcq", topic: "Data", question: "Which type of data has labels?", options: ["Structured", "Unstructured", "Raw", "Binary"], answer: "Structured" },
  { id: 27, type: "mcq", topic: "Data", question: "What is 'big data'?", options: ["Large volumes of data", "Small datasets", "Short notes", "Compressed files"], answer: "Large volumes of data" },
  { id: 28, type: "mcq", topic: "AI Tools", question: "Which tool can create images from text?", options: ["DALL·E", "Excel", "Word", "Paint"], answer: "DALL·E" },
  { id: 29, type: "mcq", topic: "AI Tools", question: "ChatGPT is made by which company?", options: ["OpenAI", "Google", "Microsoft", "Meta"], answer: "OpenAI" },
  { id: 30, type: "mcq", topic: "AI Tools", question: "Which AI tool generates code?", options: ["GitHub Copilot", "Photoshop", "VLC", "Gmail"], answer: "GitHub Copilot" },
  { id: 31, type: "mcq", topic: "AI in Use", question: "Which AI feature helps detect spam emails?", options: ["Classification", "Clustering", "Reinforcement", "Sorting"], answer: "Classification" },
  { id: 32, type: "mcq", topic: "AI in Use", question: "Which AI detects faces in photos?", options: ["Computer Vision", "Audio Recognition", "Data Mining", "NLP"], answer: "Computer Vision" },
  { id: 33, type: "mcq", topic: "AI in Use", question: "Which AI application helps doctors?", options: ["Medical diagnosis", "Music editing", "Video games", "Banking"], answer: "Medical diagnosis" },
  { id: 34, type: "mcq", topic: "NLP", question: "What does NLP stand for?", options: ["Natural Language Processing", "Neural Logic Processing", "Network Learning Program", "Node Line Processing"], answer: "Natural Language Processing" },
  { id: 35, type: "mcq", topic: "NLP", question: "Which AI understands human language?", options: ["NLP", "CV", "RL", "DL"], answer: "NLP" },
  { id: 36, type: "mcq", topic: "NLP", question: "Which app uses NLP?", options: ["Google Translate", "Camera", "Calculator", "File Explorer"], answer: "Google Translate" },
  { id: 37, type: "mcq", topic: "AI Future", question: "Which job may be affected by AI automation?", options: ["Data entry", "Teaching", "Gardening", "Painting"], answer: "Data entry" },
  { id: 38, type: "mcq", topic: "AI Future", question: "AI ethics is mainly about?", options: ["Responsible use of AI", "Faster coding", "More automation", "Better UI"], answer: "Responsible use of AI" },
  { id: 39, type: "mcq", topic: "AI Future", question: "Which concept ensures AI decisions are explainable?", options: ["Transparency", "Bias", "Overfitting", "Noise"], answer: "Transparency" },
  { id: 40, type: "mcq", topic: "Advanced", question: "What does AGI stand for?", options: ["Artificial General Intelligence", "Automated Global Input", "Advanced Game Interface", "Artificial Graphic Index"], answer: "Artificial General Intelligence" },
  { id: 41, type: "mcq", topic: "Advanced", question: "Which language is most used in AI?", options: ["Python", "C", "HTML", "PHP"], answer: "Python" },
  { id: 42, type: "mcq", topic: "Advanced", question: "Which library is for deep learning?", options: ["TensorFlow", "Numpy", "Flask", "SQL"], answer: "TensorFlow" },
  { id: 43, type: "mcq", topic: "Advanced", question: "What is a chatbot an example of?", options: ["Conversational AI", "Data AI", "Hard AI", "Logical AI"], answer: "Conversational AI" },
  { id: 44, type: "mcq", topic: "Advanced", question: "Which term refers to bias in AI?", options: ["Algorithmic bias", "Model accuracy", "Debugging", "Feature tuning"], answer: "Algorithmic bias" },
  { id: 45, type: "mcq", topic: "Advanced", question: "Which AI detects emotions from images?", options: ["Affective computing", "Machine logic", "Code analysis", "Object sorting"], answer: "Affective computing" },
  { id: 46, type: "mcq", topic: "Advanced", question: "Which process tunes model parameters?", options: ["Training", "Rendering", "Drawing", "Compiling"], answer: "Training" },
  { id: 47, type: "mcq", topic: "Advanced", question: "Which metric measures AI model accuracy?", options: ["Precision", "Density", "Volume", "Power"], answer: "Precision" },
  { id: 48, type: "mcq", topic: "Advanced", question: "Which AI model generates text?", options: ["Large Language Model", "Regression Model", "Decision Tree", "CNN"], answer: "Large Language Model" },
  { id: 49, type: "mcq", topic: "Advanced", question: "Which AI technology powers ChatGPT?", options: ["Transformer model", "Decision Tree", "Random Forest", "Linear Regression"], answer: "Transformer model" },
  { id: 50, type: "mcq", topic: "Advanced", question: "What is computer vision used for?", options: ["Analyzing images and videos", "Reading text", "Writing code", "Creating audio"], answer: "Analyzing images and videos" },
  { id: 51, type: "mcq", topic: "Advanced", question: "Which model mimics human neurons?", options: ["Neural Network", "Decision Tree", "KNN", "Regression"], answer: "Neural Network" },
  { id: 52, type: "mcq", topic: "Advanced", question: "Which data type do models train on?", options: ["Numerical & text", "Only images", "Only videos", "Only sound"], answer: "Numerical & text" },
  { id: 53, type: "mcq", topic: "Advanced", question: "Which concept prevents overfitting?", options: ["Regularization", "Duplication", "Expansion", "Replication"], answer: "Regularization" },
  { id: 54, type: "mcq", topic: "Advanced", question: "Which field combines AI and robotics?", options: ["AI Robotics", "Data Mining", "Web AI", "Statistics"], answer: "AI Robotics" },
  { id: 55, type: "mcq", topic: "Advanced", question: "Which concept allows AI to explain its output?", options: ["Explainable AI", "Reinforced AI", "Basic AI", "General AI"], answer: "Explainable AI" },
  { id: 56, type: "mcq", topic: "Advanced", question: "Which concept refers to AI learning from fewer samples?", options: ["Few-shot learning", "Overfitting", "Regression", "Multi-task learning"], answer: "Few-shot learning" },
  { id: 57, type: "mcq", topic: "Advanced", question: "Which algorithm finds patterns in data?", options: ["Clustering", "Encryption", "Tokenization", "Hashing"], answer: "Clustering" },
  { id: 58, type: "mcq", topic: "Advanced", question: "Which AI task involves understanding speech?", options: ["Speech Recognition", "Data Mining", "Vision AI", "Anomaly Detection"], answer: "Speech Recognition" },
  { id: 59, type: "mcq", topic: "Advanced", question: "What is reinforcement learning based on?", options: ["Rewards and penalties", "Sorting", "Filtering", "Compression"], answer: "Rewards and penalties" },
  { id: 60, type: "mcq", topic: "Advanced", question: "What is the goal of AI?", options: ["To create machines that think and learn like humans", "To replace computers", "To store files", "To design graphics"], answer: "To create machines that think and learn like humans" },

  // ---------- WRITTEN QUESTIONS (61–100) ----------
  { id: 61, type: "written", question: "What is Artificial Intelligence?", answer: "AI is the ability of machines to perform tasks that require human intelligence.", answerKeywords: ["machines", "intelligence", "tasks"] },
  { id: 62, type: "written", question: "Name one AI tool you use daily.", answer: "Examples: Google Assistant, ChatGPT, or Siri.", answerKeywords: ["Assistant", "ChatGPT", "Siri"] },
  { id: 63, type: "written", question: "What is Machine Learning?", answer: "It is a branch of AI where systems learn from data.", answerKeywords: ["learn", "data"] },
  { id: 64, type: "written", question: "Give one example of AI in healthcare.", answer: "AI helps detect diseases from X-rays or reports.", answerKeywords: ["detect", "disease"] },
  { id: 65, type: "written", question: "What is the goal of AI?", answer: "To make systems think, learn, and act like humans.", answerKeywords: ["think", "learn"] },
  { id: 66, type: "written", question: "Write full form of NLP.", answer: "Natural Language Processing", answerKeywords: ["Natural", "Language", "Processing"] },
  { id: 67, type: "written", question: "What is data in AI?", answer: "Data is information used by AI systems for learning.", answerKeywords: ["information", "learning"] },
  { id: 68, type: "written", question: "What is a neural network?", answer: "A structure in AI inspired by the human brain to process data.", answerKeywords: ["brain", "process", "data"] },
  { id: 69, type: "written", question: "What is the function of training in AI?", answer: "Training helps AI models learn patterns from data.", answerKeywords: ["training", "patterns"] },
  { id: 70, type: "written", question: "Name any 2 types of AI.", answer: "Narrow AI and General AI.", answerKeywords: ["Narrow", "General"] },
  { id: 71, type: "written", question: "What is Computer Vision?", answer: "AI that helps computers understand images and videos.", answerKeywords: ["images", "videos"] },
  { id: 72, type: "written", question: "What is ChatGPT used for?", answer: "For generating text, answering questions, and writing content.", answerKeywords: ["text", "questions"] },
  { id: 73, type: "written", question: "What is reinforcement learning?", answer: "AI learning using rewards and penalties.", answerKeywords: ["rewards", "penalties"] },
  { id: 74, type: "written", question: "Define bias in AI.", answer: "Bias means unfair or unbalanced decisions made by AI.", answerKeywords: ["unfair", "unbalanced"] },
  { id: 75, type: "written", question: "What is supervised learning?", answer: "A learning method using labeled data.", answerKeywords: ["labeled", "data"] },
  { id: 76, type: "written", question: "What is deep learning?", answer: "An advanced form of ML using neural networks.", answerKeywords: ["neural", "advanced"] },
 { id: 77, type: "written", question: "Why is Python used in AI?", answer: "Because it is easy to learn and has many AI libraries.", answerKeywords: ["easy", "libraries", "Python"] },
  { id: 78, type: "written", question: "What is an algorithm in AI?", answer: "A set of rules that an AI system follows to solve a problem.", answerKeywords: ["rules", "problem", "solve"] },
  { id: 79, type: "written", question: "Give an example of AI in education.", answer: "AI tutors help students learn and track their progress.", answerKeywords: ["tutor", "students", "learn"] },
  { id: 80, type: "written", question: "What is the full form of AGI?", answer: "Artificial General Intelligence.", answerKeywords: ["Artificial", "General", "Intelligence"] },
  { id: 81, type: "written", question: "What is big data in AI?", answer: "Large amounts of data used to train AI systems.", answerKeywords: ["large", "train", "data"] },
  { id: 82, type: "written", question: "What is the role of data in AI?", answer: "Data is the foundation that helps AI learn and improve.", answerKeywords: ["foundation", "learn", "improve"] },
  { id: 83, type: "written", question: "What is the purpose of AI in robotics?", answer: "To help robots make decisions and perform tasks independently.", answerKeywords: ["robots", "decisions", "independently"] },
  { id: 84, type: "written", question: "Name one disadvantage of AI.", answer: "AI can cause job loss due to automation.", answerKeywords: ["job", "loss", "automation"] },
  { id: 85, type: "written", question: "What is AI ethics?", answer: "The study of responsible and fair use of AI systems.", answerKeywords: ["responsible", "fair", "AI"] },
  { id: 86, type: "written", question: "What is unsupervised learning?", answer: "AI learning without labeled data, finding patterns on its own.", answerKeywords: ["unlabeled", "patterns"] },
  { id: 87, type: "written", question: "What is the meaning of automation?", answer: "The use of machines to perform tasks without human help.", answerKeywords: ["machines", "tasks", "without"] },
  { id: 88, type: "written", question: "How is AI used in banking?", answer: "For fraud detection, chatbots, and customer support.", answerKeywords: ["fraud", "chatbots", "support"] },
  { id: 89, type: "written", question: "How does AI help in daily life?", answer: "AI helps in navigation, recommendations, and voice assistants.", answerKeywords: ["navigation", "recommendations", "voice"] },
  { id: 90, type: "written", question: "What is a dataset?", answer: "A collection of data used to train or test an AI model.", answerKeywords: ["collection", "train", "test"] },
  { id: 91, type: "written", question: "What is a chatbot?", answer: "An AI program that interacts with users through text or voice.", answerKeywords: ["interact", "users", "text"] },
  { id: 92, type: "written", question: "How can AI make learning fun?", answer: "By creating personalized lessons and instant feedback.", answerKeywords: ["personalized", "feedback", "learning"] },
  { id: 93, type: "written", question: "What is the meaning of prediction in AI?", answer: "It means using data to guess future outcomes.", answerKeywords: ["data", "future", "outcomes"] },
  { id: 94, type: "written", question: "Name two popular AI tools.", answer: "ChatGPT and DALL·E.", answerKeywords: ["ChatGPT", "DALL·E"] },
  { id: 95, type: "written", question: "What is emotion AI?", answer: "AI that recognizes and responds to human emotions.", answerKeywords: ["emotion", "recognize", "respond"] },
  { id: 96, type: "written", question: "What is the importance of transparency in AI?", answer: "It helps people understand how AI makes decisions.", answerKeywords: ["understand", "decisions", "transparency"] },
  { id: 97, type: "written", question: "What is the role of an AI model?", answer: "It learns patterns from data to make predictions or decisions.", answerKeywords: ["patterns", "predictions", "decisions"] },
  { id: 98, type: "written", question: "What is computer vision used for?", answer: "For detecting and understanding objects in images and videos.", answerKeywords: ["detect", "objects", "images"] },
  { id: 99, type: "written", question: "Name a real-world use of AI in transportation.", answer: "AI is used in self-driving cars and traffic control systems.", answerKeywords: ["self-driving", "traffic", "cars"] },
  { id: 100, type: "written", question: "How can AI help in the future?", answer: "AI can improve healthcare, education, and sustainability.", answerKeywords: ["future", "healthcare", "education", "sustainability"] }
];







const pythonLessons = [
  {
    id: 1,
    title: "Introduction to Python 🐍",
    content: "Welcome to Python! 🎉 Python is a high-level, beginner-friendly programming language known for its clear syntax and versatility. You can use it for web apps, AI, automation, data science, and much more. Example: print('Hello, World!') displays your first output!"
  },
  {
    id: 2,
    title: "Installing Python & Setting Up 💻",
    content: "To start, download Python from python.org and install it. Open IDLE or any code editor (like VS Code or Acode). Type: print('Welcome to Python!') and run it. ✅ You just wrote your first program!"
  },
  {
    id: 3,
    title: "Understanding Python Syntax ✍️",
    content: "Python uses indentation instead of curly braces! Proper spacing is crucial. Example:\nif 5 > 2:\n    print('Five is greater than two!')\nMake sure to use 4 spaces before each indented line."
  },
  {
    id: 4,
    title: "Variables and Data Storage 📦",
    content: "Variables store information. Example:\nname = 'Alice'\nage = 15\nprint(name, age)\nPython automatically detects data types — no need to declare them like in C or Java!"
  },
  {
    id: 5,
    title: "Data Types in Python 🔢",
    content: "Common types: int (numbers), float (decimals), str (text), bool (True/False). Example:\nx = 10\ny = 3.5\nname = 'Harsh'\nis_student = True"
  },
  {
    id: 6,
    title: "Type Conversion 🔄",
    content: "You can convert between types using int(), float(), str(). Example:\nx = 5\ny = float(x)\nprint(y)  # Output: 5.0"
  },
  {
    id: 7,
    title: "Input from User ⌨️",
    content: "Use input() to get user data. Example:\nname = input('Enter your name: ')\nprint('Hello', name)\nAll input is received as text, so convert it if needed!"
  },
  {
    id: 8,
    title: "Operators in Python ➕➖✖️➗",
    content: "Arithmetic (+, -, *, /, %), Comparison (==, !=, >, <), Logical (and, or, not). Example:\na = 10\nb = 5\nprint(a + b, a > b, a == 10 and b < 10)"
  },
  {
    id: 9,
    title: "Conditional Statements 🔍",
    content: "Use if, elif, and else to make decisions:\nif age >= 18:\n    print('Adult')\nelif age >= 13:\n    print('Teen')\nelse:\n    print('Child')"
  },
  {
    id: 10,
    title: "Loops in Python 🔁",
    content: "Loops repeat actions. Two main types: for and while. Example:\nfor i in range(5):\n    print(i)\nwhile count < 5:\n    print(count)\n    count += 1"
  },
  {
    id: 11,
    title: "Range Function 🎯",
    content: "range(start, stop, step) generates sequences. Example:\nfor i in range(2, 10, 2):\n    print(i)\n# Prints 2, 4, 6, 8"
  },
  {
    id: 12,
    title: "Lists 📋",
    content: "Lists store multiple values. Example:\nfruits = ['apple', 'banana', 'cherry']\nprint(fruits[1])\nLists are mutable — you can change, add, or remove items!"
  },
  {
    id: 13,
    title: "List Operations ⚙️",
    content: "Use append(), remove(), sort(), len(). Example:\nfruits.append('orange')\nfruits.remove('banana')\nprint(len(fruits))"
  },
  {
    id: 14,
    title: "Tuples 📘",
    content: "Tuples are like lists but immutable (unchangeable). Example:\ncolors = ('red', 'blue', 'green')\nprint(colors[0])"
  },
  {
    id: 15,
    title: "Sets 🧩",
    content: "Sets store unique values (no duplicates). Example:\nnumbers = {1, 2, 3, 3}\nprint(numbers)  # Output: {1, 2, 3}"
  },
  {
    id: 16,
    title: "Dictionaries 📖",
    content: "Dictionaries store key-value pairs. Example:\nstudent = {'name': 'Ravi', 'age': 16}\nprint(student['name'])"
  },
  {
    id: 17,
    title: "Looping through Collections 🔄",
    content: "You can loop through lists, sets, and dictionaries:\nfor fruit in fruits:\n    print(fruit)\nfor key, value in student.items():\n    print(key, value)"
  },
  {
    id: 18,
    title: "Functions 🧠",
    content: "Functions make code reusable. Example:\ndef greet(name):\n    print('Hello', name)\ngreet('Riya')"
  },
  {
    id: 19,
    title: "Return Statement 🎁",
    content: "Functions can return results:\ndef add(a, b):\n    return a + b\nresult = add(5, 3)\nprint(result)"
  },
  {
    id: 20,
    title: "Scope and Variables 🌍",
    content: "Variables inside a function are local. Use global to modify global variables. Example:\nx = 10\ndef change():\n    global x\n    x = 5"
  },
  {
    id: 21,
    title: "String Basics 🧵",
    content: "Strings are text data. Example:\nmessage = 'Python is fun!'\nprint(message.upper())"
  },
  {
    id: 22,
    title: "String Slicing ✂️",
    content: "Access parts of strings:\nword = 'Python'\nprint(word[0:3])  # Pyt"
  },
  {
    id: 23,
    title: "String Methods 🧰",
    content: "Useful ones: upper(), lower(), replace(), split(). Example:\ntext = 'learn python'\nprint(text.upper())"
  },
  {
    id: 24,
    title: "Formatting Strings 🧩",
    content: "Use f-strings for easy formatting:\nname = 'Riya'\nage = 14\nprint(f'{name} is {age} years old.')"
  },
  {
    id: 25,
    title: "Booleans 🔘",
    content: "Booleans represent True or False. Example:\nresult = 10 > 5\nprint(result)  # True"
  },
  {
    id: 26,
    title: "Comments 🗒️",
    content: "Use # for single-line and ''' for multi-line comments. Comments explain code for humans, not computers!"
  },
  {
    id: 27,
    title: "Nested Loops 🔂",
    content: "You can place loops inside loops:\nfor i in range(3):\n    for j in range(2):\n        print(i, j)"
  },
  {
    id: 28,
    title: "Break and Continue ⏹️",
    content: "break stops a loop, continue skips an iteration. Example:\nfor i in range(5):\n    if i == 3: break\n    print(i)"
  },
  {
    id: 29,
    title: "List Comprehensions ⚡",
    content: "A short way to create lists:\nsquares = [x**2 for x in range(5)]\nprint(squares)"
  },
  {
    id: 30,
    title: "File Handling 📁",
    content: "Open files using open(). Example:\nwith open('data.txt', 'r') as f:\n    print(f.read())"
  },
  {
    id: 31,
    title: "Writing Files ✍️",
    content: "Use write() to save data:\nwith open('data.txt', 'w') as f:\n    f.write('Learning Python!')"
  },
  {
    id: 32,
    title: "Error Handling 🚫",
    content: "Use try-except to avoid crashes:\ntry:\n    x = int('abc')\nexcept:\n    print('Error: invalid conversion!')"
  },
  {
    id: 33,
    title: "Modules and Imports 📦",
    content: "Modules are files with Python code. Example:\nimport math\nprint(math.sqrt(16))"
  },
  {
    id: 34,
    title: "Creating Your Own Module 🧩",
    content: "Save a file like mymodule.py:\ndef greet(name):\n    print('Hello', name)\nThen import it in another file using import mymodule."
  },
  {
    id: 35,
    title: "Lambda Functions ⚙️",
    content: "Tiny anonymous functions:\nsquare = lambda x: x*x\nprint(square(5))"
  },
  {
    id: 36,
    title: "Map, Filter, Reduce 🔍",
    content: "These apply functions to collections. Example:\nnums = [1, 2, 3]\nprint(list(map(lambda x: x*2, nums)))"
  },
  {
    id: 37,
    title: "Classes and Objects 🧱",
    content: "OOP helps structure code. Example:\nclass Dog:\n    def bark(self):\n        print('Woof!')\nmydog = Dog()\nmydog.bark()"
  },
  {
    id: 38,
    title: "Constructors (__init__) 🏗️",
    content: "Use __init__ to initialize attributes:\nclass Student:\n    def __init__(self, name):\n        self.name = name"
  },
  {
    id: 39,
    title: "Inheritance 👪",
    content: "One class can inherit another:\nclass Animal:\n    def speak(self): print('Sound')\nclass Dog(Animal): pass"
  },
  {
    id: 40,
    title: "Polymorphism 🌀",
    content: "Different classes can share method names:\nclass Cat: def sound(self): print('Meow')\nclass Dog: def sound(self): print('Woof')"
  },
  {
    id: 41,
    title: "Encapsulation 🔒",
    content: "Encapsulation hides data. Example:\nclass Car:\n    def __init__(self):\n        self.__speed = 0"
  },
  {
    id: 42,
    title: "Working with Dates & Time ⏰",
    content: "Use datetime module:\nimport datetime\nprint(datetime.datetime.now())"
  },
  {
    id: 43,
    title: "Random Module 🎲",
    content: "Generate random numbers:\nimport random\nprint(random.randint(1,10))"
  },
  {
    id: 44,
    title: "JSON in Python 🌐",
    content: "JSON helps exchange data:\nimport json\ndata = {'name': 'Ravi'}\nprint(json.dumps(data))"
  },
  {
    id: 45,
    title: "Regular Expressions 🔠",
    content: "Used for pattern matching:\nimport re\nprint(re.search('cat', 'concatenate'))"
  },
  {
    id: 46,
    title: "Virtual Environments 🧳",
    content: "Keep projects isolated:\npython -m venv myenv\nActivate it and install packages safely!"
  },
  {
    id: 47,
    title: "Installing Packages 📦",
    content: "Use pip to install libraries:\npip install requests\nThen import them with import requests"
  },
  {
    id: 48,
    title: "Using APIs 🌍",
    content: "APIs let programs talk to each other. Example:\nimport requests\nr = requests.get('https://api.github.com')"
  },
  {
    id: 49,
    title: "Basic Project Idea 💡",
    content: "Try a mini project! Example: a calculator app using input() and if statements — this will test your basics!"
  },
  {
    id: 50,
    title: "Congratulations! 🎓",
    content: "You’ve completed all 50 lessons! 🥳 You now understand Python fundamentals — syntax, loops, functions, OOP, and more. Next, practice by building small projects daily!"
  }
];



const financeLessons = [
  {
    id: 1,
    title: "Introduction to Financial Literacy 💰",
    content: "Financial literacy means understanding how money works — earning, saving, investing, and spending wisely. It helps you make smart financial choices and plan your future responsibly. 🧠"
  },
  {
    id: 2,
    title: "Why Money Management Matters 💡",
    content: "Managing money ensures you meet your needs and goals. Without a plan, even high income can vanish fast. Budgeting, saving, and tracking expenses build control and security. 📊"
  },
  {
    id: 3,
    title: "Understanding Income 💵",
    content: "Income is the money you earn — from jobs, businesses, or investments. Example: Salary, rent from property, or profit from a small shop. Always know your income sources clearly!"
  },
  {
    id: 4,
    title: "Expenses and Spending Habits 🛍️",
    content: "Expenses are where your money goes — food, travel, bills, fun, etc. Track them monthly. Smart tip: Note every purchase for a week; you’ll find areas to save!"
  },
  {
    id: 5,
    title: "The Concept of Budgeting 📒",
    content: "A budget is a plan for your income and expenses. Example: 50% needs, 30% wants, 20% savings (50-30-20 rule). It keeps your money under control. ✅"
  },
  {
    id: 6,
    title: "Savings: Your Safety Net 🪙",
    content: "Saving means keeping part of your income aside. It helps during emergencies or to achieve goals like buying a phone or studying abroad. Even ₹100 saved weekly matters!"
  },
  {
    id: 7,
    title: "The Power of Compound Interest 🌱",
    content: "Compound interest is ‘interest on interest’. Example: ₹1000 at 10% yearly becomes ₹1100, then ₹1210, and keeps growing! The earlier you start, the faster your money multiplies."
  },
  {
    id: 8,
    title: "Bank Accounts 🏦",
    content: "A bank account keeps your money safe and helps you earn interest. Common types: Savings Account, Current Account, Fixed Deposit. Always choose a trusted bank."
  },
  {
    id: 9,
    title: "Debit vs Credit Cards 💳",
    content: "Debit cards use your existing money, while credit cards let you borrow temporarily. Tip: Pay credit bills on time to avoid interest and debt!"
  },
  {
    id: 10,
    title: "Digital Payments & UPI 📱",
    content: "Apps like Paytm, PhonePe, and Google Pay let you transfer money instantly. Always double-check receiver details and avoid sharing OTPs! 🔒"
  },
  {
    id: 11,
    title: "Inflation — The Silent Value Eater 📈",
    content: "Inflation means prices rise over time, reducing the value of money. ₹100 today won’t buy the same tomorrow. That’s why investing is important!"
  },
  {
    id: 12,
    title: "Good Debt vs Bad Debt ⚖️",
    content: "Good debt helps you grow (like education loans). Bad debt drains your money (like buying gadgets on EMIs you can’t afford). Borrow wisely!"
  },
  {
    id: 13,
    title: "Setting Financial Goals 🎯",
    content: "Set SMART goals — Specific, Measurable, Achievable, Realistic, Time-bound. Example: Save ₹10,000 for a laptop in 6 months. Goals keep you disciplined!"
  },
  {
    id: 14,
    title: "Emergency Fund 💼",
    content: "An emergency fund covers unexpected expenses like medical bills or job loss. Ideally, save 3–6 months of expenses. It’s your safety cushion!"
  },
  {
    id: 15,
    title: "Difference Between Saving and Investing 💹",
    content: "Saving is for safety; investing is for growth. Saving protects money; investing multiplies it. Example: Saving in a bank vs investing in mutual funds."
  },
  {
    id: 16,
    title: "Understanding Interest Rates 📈",
    content: "Interest rate is how much extra you pay or earn on borrowed or saved money. Example: 8% on ₹1000 = ₹80 interest per year."
  },
  {
    id: 17,
    title: "Assets and Liabilities ⚙️",
    content: "Assets add money (e.g., stocks, rental house). Liabilities take money (e.g., loans, credit card bills). Build assets and reduce liabilities to grow wealth."
  },
  {
    id: 18,
    title: "Bank Loans Explained 🏛️",
    content: "Banks lend money you repay with interest. Example: Education, home, or personal loans. Always read loan terms carefully before borrowing!"
  },
  {
    id: 19,
    title: "Introduction to Investing 📊",
    content: "Investing means putting money to work — stocks, mutual funds, bonds, gold, etc. It helps your savings grow over time through returns."
  },
  {
    id: 20,
    title: "Stocks and Shares 📈",
    content: "Owning a stock means owning a small piece of a company. If the company profits, your share value can rise! But prices can also fall, so invest wisely."
  },
  {
    id: 21,
    title: "Mutual Funds 💼",
    content: "A mutual fund collects money from many people and invests in stocks or bonds. It’s managed by experts. Great for beginners who don’t know where to start."
  },
  {
    id: 22,
    title: "Risk and Reward ⚖️",
    content: "Higher returns usually come with higher risks. Example: Stocks can double your money — or drop in value. Choose based on your comfort level."
  },
  {
    id: 23,
    title: "Diversification 🌐",
    content: "Don’t put all your money in one place! Invest in different assets — like stocks, gold, and fixed deposits — to balance risk and safety."
  },
  {
    id: 24,
    title: "Insurance — Protection for the Future 🛡️",
    content: "Insurance protects you financially in emergencies. Example: Health insurance covers medical bills. Always insure important things — life, health, vehicle."
  },
  {
    id: 25,
    title: "Understanding Taxes 💸",
    content: "Tax is the money you pay to the government. Types include income tax, GST, and property tax. Paying taxes honestly supports your country’s development."
  },
  {
    id: 26,
    title: "Income Tax Basics 📄",
    content: "You pay income tax based on your earnings. The more you earn, the higher the percentage. Filing tax returns yearly keeps you compliant and trusted."
  },
  {
    id: 27,
    title: "Credit Score 🔢",
    content: "A credit score shows how well you manage borrowed money. A good score (750+) helps you get easy loans and low interest rates."
  },
  {
    id: 28,
    title: "Avoiding Financial Scams 🚫",
    content: "Never share OTPs, bank passwords, or click suspicious links. Scammers often use fake calls or offers. Always verify before acting!"
  },
  {
    id: 29,
    title: "Simple vs Compound Interest 📉📈",
    content: "Simple interest grows linearly; compound interest grows exponentially. Example: ₹1000 at 10% for 2 years — simple: ₹200; compound: ₹210."
  },
  {
    id: 30,
    title: "The Importance of Record Keeping 📚",
    content: "Keep records of all transactions — bills, investments, taxes. It helps in budgeting, legal needs, and tracking progress. Stay organized!"
  },
  {
    id: 31,
    title: "Inflation-Proof Investments 🔥",
    content: "Invest in assets that grow faster than inflation — like mutual funds or real estate — to maintain your purchasing power."
  },
  {
    id: 32,
    title: "Understanding Net Worth 💎",
    content: "Net Worth = Total Assets - Total Liabilities. Track it yearly to measure your financial growth. Aim to increase it gradually!"
  },
  {
    id: 33,
    title: "Financial Planning for Students 🎓",
    content: "Start early — save pocket money, avoid impulse buys, and learn basic investing. Even ₹50/week teaches money discipline!"
  },
  {
    id: 34,
    title: "Entrepreneurship Basics 🚀",
    content: "Running a business teaches financial control. Keep income, expenses, and profit records separate for success!"
  },
  {
    id: 35,
    title: "The Psychology of Money 🧠",
    content: "How you think about money shapes your financial future. Be patient, avoid greed, and value long-term growth over instant pleasure."
  },
  {
    id: 36,
    title: "Smart Shopping Habits 🛒",
    content: "Compare prices, avoid impulse buys, and wait for sales. Ask — ‘Do I need it or just want it?’ before every purchase!"
  },
  {
    id: 37,
    title: "Minimalism and Money 🪶",
    content: "Owning less can mean saving more! Focus on meaningful purchases instead of collecting unnecessary things."
  },
  {
    id: 38,
    title: "The Role of Banks in the Economy 🏦",
    content: "Banks collect deposits, give loans, and support growth. They are the backbone of financial systems worldwide."
  },
  {
    id: 39,
    title: "Understanding Currencies 🌍",
    content: "Each country has its currency — INR, USD, EUR, etc. Exchange rates decide how much one currency is worth compared to another."
  },
  {
    id: 40,
    title: "Foreign Exchange (Forex) Basics 💱",
    content: "Forex trading means exchanging one currency for another to make profit. Example: Buying USD when its value is low and selling when high."
  },
  {
    id: 41,
    title: "Retirement Planning 🧓",
    content: "It’s never too early to start! Regularly invest a small part of income for your retirement. Let time grow your savings."
  },
  {
    id: 42,
    title: "Real Estate Investments 🏘️",
    content: "Buying property can generate rental income or future profits. But research the market and risks before investing!"
  },
  {
    id: 43,
    title: "Gold and Silver Investments 🪙",
    content: "Gold and silver are traditional stores of value. You can buy them physically or digitally through ETFs."
  },
  {
    id: 44,
    title: "Understanding Inflation Index Bonds 🧾",
    content: "These bonds give returns linked to inflation — protecting your money’s real value. Great for long-term savers."
  },
  {
    id: 45,
    title: "Cryptocurrency Basics 🪙💻",
    content: "Cryptos like Bitcoin are digital currencies using blockchain. Prices are volatile — invest only after learning the risks!"
  },
  {
    id: 46,
    title: "Philanthropy and Giving Back ❤️",
    content: "Helping others creates social value. Donate responsibly — to verified causes — and feel the joy of giving!"
  },
  {
    id: 47,
    title: "Financial Freedom 🔓",
    content: "Financial freedom means your passive income covers your expenses. You can work by choice, not necessity!"
  },
  {
    id: 48,
    title: "Building Wealth Slowly 🌳",
    content: "Wealth grows with patience, not shortcuts. Save, invest, and reinvest consistently. Compounding rewards the patient!"
  },
  {
    id: 49,
    title: "Common Financial Mistakes ⚠️",
    content: "Avoid late bill payments, overspending, borrowing for luxuries, and ignoring savings. Learn, plan, and stay disciplined!"
  },
  {
    id: 50,
    title: "Congratulations! 🎉",
    content: "You’ve mastered Financial Literacy! 🏆 You now understand money management, investing, saving, and smart financial habits for a successful future."
  }
];



const criticalThinkingLessons = [
  {
    id: 1,
    title: "Introduction to Critical Thinking 🧠",
    content: "Critical thinking means analyzing information carefully instead of accepting it blindly. It’s about asking ‘Why?’ and ‘How?’ before forming opinions or making decisions."
  },
  {
    id: 2,
    title: "Why Critical Thinking Matters 💡",
    content: "It helps you solve problems, avoid mistakes, and make smart choices in studies, work, and life. Think before you react — that’s real intelligence!"
  },
  {
    id: 3,
    title: "Observation Skills 👀",
    content: "Good thinkers notice small details. Example: Detecting patterns in data or noticing contradictions in a story. Practice by observing daily situations carefully."
  },
  {
    id: 4,
    title: "Asking the Right Questions ❓",
    content: "Critical thinkers ask deep questions: What evidence supports this? Who benefits? What’s missing? The quality of your questions defines your clarity."
  },
  {
    id: 5,
    title: "Analyzing Information 🔍",
    content: "Don’t just read — analyze! Separate facts from opinions. Example: 'This phone is bad' is opinion, while 'The phone has poor battery life' is fact-based."
  },
  {
    id: 6,
    title: "Identifying Assumptions 🧩",
    content: "We often believe things without proof. Example: 'Older people can’t use technology.' That’s an assumption — challenge it with facts!"
  },
  {
    id: 7,
    title: "Recognizing Bias 🎭",
    content: "Bias means favoring one side unfairly. Media, people, or even we ourselves can be biased. Always look for neutral evidence."
  },
  {
    id: 8,
    title: "Logical Thinking 🔢",
    content: "Logic connects ideas correctly. Example: If all dogs bark and Max is a dog, then Max barks. Logical thinking avoids false conclusions."
  },
  {
    id: 9,
    title: "Fallacies — Common Thinking Errors ⚠️",
    content: "Fallacies are faulty arguments. Example: 'He’s rich, so he must be smart.' That’s wrong logic. Don’t be fooled by such shortcuts!"
  },
  {
    id: 10,
    title: "Evidence-Based Thinking 📊",
    content: "Before believing something, ask for proof. Reliable evidence makes your argument strong; guesses make it weak."
  },
  {
    id: 11,
    title: "Correlation vs Causation 🔗",
    content: "Just because two things happen together doesn’t mean one caused the other. Example: Ice cream sales and drowning both rise in summer — but one doesn’t cause the other!"
  },
  {
    id: 12,
    title: "Perspective Taking 🌍",
    content: "Try to see situations from others’ points of view. It helps you understand people better and make balanced judgments."
  },
  {
    id: 13,
    title: "Creative Thinking 💭",
    content: "Critical and creative thinking go hand-in-hand! Think beyond the usual. Example: Finding new uses for old objects develops creativity."
  },
  {
    id: 14,
    title: "Decision Making 🎯",
    content: "Good decisions come from comparing options and predicting outcomes. Ask: What are the pros, cons, and long-term effects?"
  },
  {
    id: 15,
    title: "Problem-Solving Framework 🔧",
    content: "Steps: Identify → Analyze → Generate Solutions → Test → Reflect. Follow this method to solve real-life problems logically."
  },
  {
    id: 16,
    title: "Understanding Arguments ⚖️",
    content: "An argument isn’t a fight! It’s presenting reasons to support an idea. A strong argument has logic, evidence, and clarity."
  },
  {
    id: 17,
    title: "Evaluating Sources 📚",
    content: "Not all sources are equal. Check author credibility, date, and evidence before trusting online info or news."
  },
  {
    id: 18,
    title: "Confirmation Bias 🔄",
    content: "We tend to believe only what supports our opinions. Challenge yourself by reading opposite viewpoints too."
  },
  {
    id: 19,
    title: "Critical Reading 📖",
    content: "Don’t just read — question! Who wrote this? Why? Is it fact or opinion? Active reading builds deep understanding."
  },
  {
    id: 20,
    title: "Critical Listening 👂",
    content: "Listen carefully to others’ words, tone, and logic. Don’t plan your reply while they talk — understand first, then respond."
  },
  {
    id: 21,
    title: "Mind Mapping 🗺️",
    content: "Use mind maps to organize ideas visually. It helps connect thoughts and improves clarity while solving complex issues."
  },
  {
    id: 22,
    title: "Cognitive Biases 🧠⚠️",
    content: "Our brains use shortcuts that can lead to errors. Example: Thinking something is true just because many people say so."
  },
  {
    id: 23,
    title: "Open-Mindedness 🌈",
    content: "Critical thinkers stay open to new ideas. You can disagree but still listen — that’s real maturity!"
  },
  {
    id: 24,
    title: "Skepticism vs Cynicism 🧐",
    content: "Skepticism questions things to find truth; cynicism rejects everything. Be a healthy skeptic — curious, not negative."
  },
  {
    id: 25,
    title: "Deductive Reasoning ➡️",
    content: "Start from a general idea and reach a specific conclusion. Example: All fruits have seeds → Mango is a fruit → Mango has seeds."
  },
  {
    id: 26,
    title: "Inductive Reasoning ⬆️",
    content: "Start with specific examples to form a general rule. Example: The sun rose today, yesterday, and every day → The sun rises daily."
  },
  {
    id: 27,
    title: "Analytical Thinking 🧩",
    content: "Break big problems into smaller parts. Example: To improve grades — check which subjects need attention and start from there."
  },
  {
    id: 28,
    title: "Inference Skills 🔍",
    content: "Inference means drawing conclusions based on evidence. Example: Wet streets → It probably rained."
  },
  {
    id: 29,
    title: "Recognizing Patterns 🔢",
    content: "Finding patterns helps predict outcomes. Example: Spotting trends in data or behavior makes you a better analyst."
  },
  {
    id: 30,
    title: "Evaluating Consequences 🔮",
    content: "Before acting, think about the outcome. Every choice has results — plan ahead to choose the best path."
  },
  {
    id: 31,
    title: "Decision Trees 🌳",
    content: "A decision tree shows choices and outcomes visually. Example: ‘Study’ → ‘Pass Exam’ or ‘Skip’ → ‘Fail’ — helps you choose wisely!"
  },
  {
    id: 32,
    title: "Problem Framing 🖼️",
    content: "How you define a problem decides how you solve it. Example: Instead of ‘Why am I failing?’ ask ‘How can I improve?’"
  },
  {
    id: 33,
    title: "Cognitive Flexibility 🔄",
    content: "Adapt your thinking when new information appears. Changing your opinion after learning something new is a strength, not weakness."
  },
  {
    id: 34,
    title: "Analyzing Data 📊",
    content: "Look for trends, averages, and exceptions in data. Data-driven thinking avoids emotional decisions."
  },
  {
    id: 35,
    title: "Ethical Reasoning ⚖️",
    content: "Think about what’s right and fair, not just what benefits you. Ethics guide decision-making in tough situations."
  },
  {
    id: 36,
    title: "Problem Decomposition 🔬",
    content: "Break down complex issues into smaller parts. Example: To fix climate change — address energy, waste, and transport separately."
  },
  {
    id: 37,
    title: "Lateral Thinking 💡",
    content: "Think outside the box! Use unusual methods to find creative solutions. Example: Solving a puzzle by changing perspective."
  },
  {
    id: 38,
    title: "Root Cause Analysis 🌱",
    content: "Don’t just fix symptoms — find the real cause. Example: Low grades? Maybe not lack of effort, but wrong study method."
  },
  {
    id: 39,
    title: "Prioritization 🎯",
    content: "Not all problems are equal. Decide which one needs attention first — this saves time and energy."
  },
  {
    id: 40,
    title: "Metacognition — Thinking About Thinking 🧘‍♂️",
    content: "Reflect on how you think and learn. Ask yourself: ‘Am I biased?’ or ‘Did I check all sides?’ This improves reasoning quality."
  },
  {
    id: 41,
    title: "Group Thinking 🧑‍🤝‍🧑",
    content: "In teams, don’t just agree to fit in. Speak up with logic and facts — real collaboration values diverse ideas."
  },
  {
    id: 42,
    title: "Debating with Respect 🗣️",
    content: "Disagree politely. Focus on facts, not people. Listening calmly can change both your mind and theirs."
  },
  {
    id: 43,
    title: "Media Literacy 📰",
    content: "Learn to identify fake news, biased headlines, and misleading information. Always cross-check from trusted sources."
  },
  {
    id: 44,
    title: "Scientific Thinking 🔬",
    content: "Use evidence, experiments, and logic to test ideas. The scientific method — question, test, conclude — sharpens critical thinking."
  },
  {
    id: 45,
    title: "Emotional Intelligence ❤️🧠",
    content: "Understanding your emotions helps you think clearer. When calm, logic works best; when angry, errors grow!"
  },
  {
    id: 46,
    title: "Time Management ⏰",
    content: "Critical thinkers use time smartly — they plan, prioritize, and avoid distractions to focus on what truly matters."
  },
  {
    id: 47,
    title: "Reflection and Feedback 🔄",
    content: "After any decision, reflect — what went well, what didn’t? Feedback helps you think and act smarter next time."
  },
  {
    id: 48,
    title: "Evaluating Innovation 🚀",
    content: "Judge new ideas logically. Not every ‘cool’ idea works — check its usefulness, feasibility, and impact before jumping in."
  },
  {
    id: 49,
    title: "Developing a Growth Mindset 🌱",
    content: "Believe you can improve with effort. Mistakes are lessons — each one sharpens your thinking and resilience."
  },
  {
    id: 50,
    title: "Congratulations! 🎓",
    content: "You’ve completed 50 lessons in Critical Thinking! You now know how to question, reason, analyze, and decide wisely — a skill that powers every future success!"
  }
];



const webDevLessons = [
  {
    id: 1,
    title: "Introduction to Web Development 🌐",
    content: "Web development is creating websites and web apps that people can use on browsers. It combines structure (HTML), style (CSS), and logic (JavaScript)."
  },
  {
    id: 2,
    title: "Frontend vs Backend 🖥️⚙️",
    content: "Frontend is what users see (HTML, CSS, JS), while Backend handles data and logic (like Node.js, Python, or PHP). Together, they make a full website."
  },
  {
    id: 3,
    title: "What is HTML? 🧱",
    content: "HTML (HyperText Markup Language) builds the structure of web pages — like the skeleton of a human body. Everything starts here!"
  },
  {
    id: 4,
    title: "HTML Tags Explained 🏷️",
    content: "Tags like <p>, <h1>, <img>, and <a> tell the browser what to show. Example: <p>Hello World</p> shows a paragraph on your page."
  },
  {
    id: 5,
    title: "CSS Basics 🎨",
    content: "CSS (Cascading Style Sheets) adds color, fonts, and layout. Example: p { color: blue; } makes all paragraphs blue!"
  },
  {
    id: 6,
    title: "Inline, Internal, and External CSS 🧩",
    content: "You can write CSS inside HTML (inline), in <style> tags (internal), or in a separate .css file (external). External is best for big projects."
  },
  {
    id: 7,
    title: "JavaScript Basics ⚡",
    content: "JavaScript makes web pages interactive — clicking buttons, showing alerts, changing content, and much more."
  },
  {
    id: 8,
    title: "The Role of DOM 🧠",
    content: "DOM (Document Object Model) connects HTML and JavaScript. You can use it to change page content dynamically — like document.getElementById('title').innerText = 'Hi!';"
  },
  {
    id: 9,
    title: "Variables and Data Types 📦",
    content: "Variables store information. Example: let name = 'Harsh'; Types include string, number, boolean, object, and array."
  },
  {
    id: 10,
    title: "Functions 🔁",
    content: "Functions are reusable code blocks. Example: function greet(){ alert('Hello!'); } — saves time and keeps code clean."
  },
  {
    id: 11,
    title: "Events and Event Listeners 🖱️",
    content: "Events trigger actions — like clicks or keypresses. Example: button.addEventListener('click', greet);"
  },
  {
    id: 12,
    title: "Forms and Inputs 📋",
    content: "Forms collect user data (like login info). Always validate input before saving it — to prevent errors or hacks."
  },
  {
    id: 13,
    title: "Responsive Design 📱💻",
    content: "Websites should look good on all devices. Use CSS Flexbox, Grid, and @media queries to make designs responsive."
  },
  {
    id: 14,
    title: "CSS Flexbox 🔄",
    content: "Flexbox helps align and space items easily. Example: display: flex; justify-content: center; align-items: center;"
  },
  {
    id: 15,
    title: "CSS Grid 🧮",
    content: "Grid makes complex layouts simple. You can design columns and rows with just a few lines of CSS!"
  },
  {
    id: 16,
    title: "Box Model 🧱",
    content: "Every HTML element is a box made of margin, border, padding, and content. Understanding this helps you style perfectly."
  },
  {
    id: 17,
    title: "Positioning in CSS 📐",
    content: "You can position elements using static, relative, absolute, fixed, and sticky — each behaves differently on the page."
  },
  {
    id: 18,
    title: "Colors and Gradients 🎨",
    content: "CSS allows solid colors, gradients, and even transparent effects. Example: background: linear-gradient(blue, purple);"
  },
  {
    id: 19,
    title: "Fonts and Typography ✍️",
    content: "Fonts set the mood of your website. Use readable fonts and adjust line-height, spacing, and size for comfort."
  },
  {
    id: 20,
    title: "Lists and Tables 📋",
    content: "Lists (<ul>, <ol>) organize items; tables (<table>) show data neatly. But for layouts, use CSS Grid instead of tables!"
  },
  {
    id: 21,
    title: "Images and Media 🖼️🎵",
    content: "Use <img> for images, <video> for videos, and <audio> for sound. Always compress files for faster loading."
  },
  {
    id: 22,
    title: "Navigation Bars 🧭",
    content: "Menus help users move across pages. Example: <nav><a href='home.html'>Home</a></nav>"
  },
  {
    id: 23,
    title: "Links and Buttons 🔗",
    content: "Use <a> for navigation and <button> for actions. Buttons often call JavaScript functions."
  },
  {
    id: 24,
    title: "Page Layouts 🧩",
    content: "Header, main, sidebar, and footer make a clean layout. Semantic HTML (<header>, <footer>, <section>) improves SEO."
  },
  {
    id: 25,
    title: "What is SEO? 🔍",
    content: "SEO (Search Engine Optimization) means optimizing websites so they appear higher on Google searches."
  },
  {
    id: 26,
    title: "Using Meta Tags 🏷️",
    content: "Meta tags give info to search engines. Example: <meta name='description' content='Learn Web Development Easily!'>"
  },
  {
    id: 27,
    title: "Intro to Git & GitHub 🧰",
    content: "Git helps track code changes. GitHub stores your code online so others can collaborate. Think of it as a time machine for developers!"
  },
  {
    id: 28,
    title: "Version Control ⚙️",
    content: "Version control saves versions of your code so you can revert mistakes. Commands: git init, git add, git commit."
  },
  {
    id: 29,
    title: "Basic JavaScript Logic 🔢",
    content: "Use if-else, loops, and conditions to make websites dynamic. Example: if(score > 50){ alert('You passed!'); }"
  },
  {
    id: 30,
    title: "Arrays and Objects 📦",
    content: "Arrays store lists, objects store key-value pairs. Example: let user = { name: 'Alex', age: 18 };"
  },
  {
    id: 31,
    title: "Local Storage 💾",
    content: "localStorage lets your site save user data in the browser — perfect for games, settings, or saved progress!"
  },
  {
    id: 32,
    title: "APIs — Connecting to the World 🌎",
    content: "APIs let websites share data. Example: Fetching live weather or currency rates using fetch('api_url')."
  },
  {
    id: 33,
    title: "Fetch and JSON 📡",
    content: "JSON is the language of data exchange. fetch() gets data and JSON.parse() reads it into JS."
  },
  {
    id: 34,
    title: "Frameworks and Libraries 🧱",
    content: "Tools like React, Angular, and Vue make development faster by reusing code. Start with plain JS, then move to frameworks."
  },
  {
    id: 35,
    title: "Bootstrap and Tailwind 🎨",
    content: "CSS frameworks like Bootstrap or Tailwind simplify design. Tailwind is modern, utility-based, and fast to use."
  },
  {
    id: 36,
    title: "Hosting Websites ☁️",
    content: "Deploy your project online using Netlify, Vercel, or GitHub Pages — all free and beginner-friendly!"
  },
  {
    id: 37,
    title: "Favicon and Branding 🎯",
    content: "Add your logo (favicon) to browser tabs for a professional look. File: favicon.ico"
  },
  {
    id: 38,
    title: "Forms with JavaScript Validation ✅",
    content: "Check inputs before submitting. Example: if(name === '') alert('Name required');"
  },
  {
    id: 39,
    title: "Animations in CSS 🌀",
    content: "Make websites lively with CSS transitions and keyframes. Example: button:hover { transform: scale(1.1); }"
  },
  {
    id: 40,
    title: "JavaScript Animations 🎬",
    content: "Use requestAnimationFrame() or GSAP for advanced motion effects — smooth and professional!"
  },
  {
    id: 41,
    title: "Accessibility 🌈",
    content: "Ensure your website works for everyone, including people with disabilities — use alt text, ARIA labels, and clear colors."
  },
  {
    id: 42,
    title: "Web Performance 🚀",
    content: "Compress images, use lazy loading, and minify CSS/JS for faster page loading."
  },
  {
    id: 43,
    title: "Security Basics 🔒",
    content: "Always validate user input, avoid exposing sensitive data, and use HTTPS to secure your site."
  },
  {
    id: 44,
    title: "Progressive Web Apps (PWAs) 📱",
    content: "PWAs work offline and can be installed like apps. Example: Add service workers and a manifest.json."
  },
  {
    id: 45,
    title: "Database Basics 🗄️",
    content: "Databases store app data. Common ones: MySQL, MongoDB, Firebase. They connect with your backend."
  },
  {
    id: 46,
    title: "Frontend vs Full Stack 💡",
    content: "Frontend devs build visuals. Full Stack devs build both frontend and backend — the complete web!"
  },
  {
    id: 47,
    title: "APIs and Backend Integration 🔗",
    content: "Connect your frontend with backend using REST APIs — like fetch('/api/users').then(res => res.json());"
  },
  {
    id: 48,
    title: "Debugging 🐞",
    content: "Use browser DevTools (F12) to inspect code, track errors, and optimize pages like a pro."
  },
  {
    id: 49,
    title: "Building a Portfolio 🌟",
    content: "Showcase your skills online! Include projects, about, and contact sections — your portfolio is your career passport."
  },
  {
    id: 50,
    title: "Congratulations! 🎓",
    content: "You’ve mastered 50 lessons of Web Development! Now you can build, style, and launch your own interactive websites confidently. Keep creating!"
  }
];



const aiLessons = [
  {
    id: 1,
    title: "Introduction to Artificial Intelligence 🤖",
    content: "AI means teaching machines to think and learn like humans. It powers assistants like Alexa, chatbots, and self-driving cars!"
  },
  {
    id: 2,
    title: "History of AI 📜",
    content: "AI began in the 1950s with the dream of creating smart machines. From simple logic programs to ChatGPT — AI has evolved rapidly."
  },
  {
    id: 3,
    title: "AI vs Human Intelligence 🧠",
    content: "Humans think creatively and emotionally, while AI learns patterns from data. AI imitates intelligence — it doesn’t ‘feel’, it computes!"
  },
  {
    id: 4,
    title: "Machine Learning Basics 📊",
    content: "Machine Learning (ML) helps computers learn from examples instead of rules. Example: Learning to recognize cats from thousands of cat photos."
  },
  {
    id: 5,
    title: "Types of Machine Learning 🧩",
    content: "1️⃣ Supervised — learns from labeled data.\n2️⃣ Unsupervised — finds hidden patterns.\n3️⃣ Reinforcement — learns from rewards and punishments."
  },
  {
    id: 6,
    title: "Supervised Learning 📘",
    content: "In this type, data has answers (labels). Example: Training an email app to detect spam by showing examples of spam and non-spam mails."
  },
  {
    id: 7,
    title: "Unsupervised Learning 📗",
    content: "Here, data has no labels. The AI groups or finds patterns automatically. Example: Grouping customers based on buying habits."
  },
  {
    id: 8,
    title: "Reinforcement Learning 🎮",
    content: "AI learns by trial and error. Example: A robot learns to walk by receiving rewards for correct moves and penalties for falling."
  },
  {
    id: 9,
    title: "Neural Networks 🧠",
    content: "They mimic the human brain using layers of 'neurons' that process data. Neural networks power speech, vision, and chatbots."
  },
  {
    id: 10,
    title: "Deep Learning 🌊",
    content: "Deep Learning uses many layers of neural networks to understand complex patterns — like recognizing faces or translating languages."
  },
  {
    id: 11,
    title: "Data — The Fuel for AI ⛽",
    content: "AI needs massive data to learn. Clean, diverse, and unbiased data gives accurate results — garbage in, garbage out!"
  },
  {
    id: 12,
    title: "Training vs Testing 🧪",
    content: "AI models learn from training data, then tested on unseen data to check accuracy — just like practicing before an exam."
  },
  {
    id: 13,
    title: "Accuracy and Errors 📈",
    content: "A perfect model doesn’t exist! AI measures success through accuracy, precision, and recall — how often it predicts correctly."
  },
  {
    id: 14,
    title: "AI in Daily Life 🌍",
    content: "You use AI daily — voice assistants, YouTube recommendations, spam filters, and Google search all use AI magic!"
  },
  {
    id: 15,
    title: "Natural Language Processing (NLP) 💬",
    content: "NLP helps computers understand human language. It powers chatbots, translation apps, and voice assistants."
  },
  {
    id: 16,
    title: "Computer Vision 👁️",
    content: "AI sees and interprets images. Example: Face recognition, medical X-rays, and traffic monitoring."
  },
  {
    id: 17,
    title: "Speech Recognition 🗣️",
    content: "AI converts spoken words into text — like Google Assistant or Siri understanding your voice commands."
  },
  {
    id: 18,
    title: "Recommendation Systems 🎬",
    content: "Netflix or Spotify suggest shows and songs using AI-based recommendations based on your past behavior."
  },
  {
    id: 19,
    title: "Chatbots 💬🤖",
    content: "Chatbots use NLP and ML to talk with users. They can answer FAQs, take orders, or even teach — like me! 😉"
  },
  {
    id: 20,
    title: "Image Classification 🖼️",
    content: "AI can identify what’s in an image — cats, cars, or trees — by learning from thousands of labeled pictures."
  },
  {
    id: 21,
    title: "Object Detection 🎯",
    content: "Unlike classification, detection finds *where* objects are in an image — used in self-driving cars to spot pedestrians."
  },
  {
    id: 22,
    title: "AI in Healthcare 🏥",
    content: "AI helps doctors detect diseases early, predict patient risks, and even assist in surgeries — saving lives every day."
  },
  {
    id: 23,
    title: "AI in Education 🎓",
    content: "AI tutors personalize lessons and track progress. Your own project — Skill for Future — is a great example!"
  },
  {
    id: 24,
    title: "AI in Finance 💰",
    content: "AI detects fraud, predicts stock prices, and powers chatbots for customer support in banking."
  },
  {
    id: 25,
    title: "AI in Transportation 🚗",
    content: "From route optimization to autonomous vehicles, AI keeps our roads smarter and safer."
  },
  {
    id: 26,
    title: "AI in Entertainment 🎮🎥",
    content: "AI creates music, deepfakes, and even entire movie scenes — creativity meets code!"
  },
  {
    id: 27,
    title: "Ethics in AI ⚖️",
    content: "AI should be fair, transparent, and responsible. Unchecked AI can spread bias — humans must guide it wisely."
  },
  {
    id: 28,
    title: "AI Bias 🚫",
    content: "If training data is biased, AI learns that bias. Example: hiring AIs rejecting candidates unfairly due to flawed data."
  },
  {
    id: 29,
    title: "AI Safety and Responsibility 🛡️",
    content: "Developers must ensure AI is safe, respects privacy, and doesn’t harm society."
  },
  {
    id: 30,
    title: "AI and Automation ⚙️",
    content: "AI automates repetitive tasks — but humans still lead with creativity and empathy. AI assists, not replaces."
  },
  {
    id: 31,
    title: "AI Tools for Beginners 🧰",
    content: "Use tools like Teachable Machine, Scratch for AI, or Google Colab to explore ML models without coding from scratch!"
  },
  {
    id: 32,
    title: "Python for AI 🐍",
    content: "Python is the #1 AI language due to its simplicity and powerful libraries like NumPy, pandas, and TensorFlow."
  },
  {
    id: 33,
    title: "NumPy and pandas 📊",
    content: "These Python libraries handle data efficiently — perfect for analysis and model training."
  },
  {
    id: 34,
    title: "Matplotlib and Seaborn 📈",
    content: "They help visualize data trends — an important step before training any AI model."
  },
  {
    id: 35,
    title: "Scikit-learn 🧮",
    content: "A library with ready-made algorithms for classification, regression, and clustering. Great for ML beginners!"
  },
  {
    id: 36,
    title: "TensorFlow and PyTorch 🧠",
    content: "These frameworks build and train deep neural networks — used by companies like Google, Meta, and OpenAI."
  },
  {
    id: 37,
    title: "AI Model Lifecycle 🔄",
    content: "Steps: Collect Data → Train Model → Test → Deploy → Monitor. AI keeps improving with feedback!"
  },
  {
    id: 38,
    title: "Overfitting and Underfitting 📉",
    content: "Overfitting = AI memorizes data. Underfitting = AI learns too little. Balance is key to accurate predictions."
  },
  {
    id: 39,
    title: "Evaluation Metrics 🎯",
    content: "Use accuracy, F1-score, precision, and recall to check model performance objectively."
  },
  {
    id: 40,
    title: "AI in Web Development 🌐🤝",
    content: "You can integrate AI into web apps — like chatbots, translators, or recommendation systems using APIs."
  },
  {
    id: 41,
    title: "AI APIs and Services 🔗",
    content: "Google Cloud AI, OpenAI API, and Hugging Face provide ready-made AI models to add to your apps."
  },
  {
    id: 42,
    title: "AI and IoT 🌡️",
    content: "AI + Internet of Things = smart homes, wearable tech, and connected cars that learn from your behavior."
  },
  {
    id: 43,
    title: "Edge AI 📱",
    content: "AI models running on devices (not servers) — faster and private. Example: Face unlock on phones."
  },
  {
    id: 44,
    title: "AI and Robotics 🤖🦾",
    content: "Robots use AI to see, move, and decide. From factory bots to Mars rovers — AI gives them ‘brains.’"
  },
  {
    id: 45,
    title: "AI for Social Good 🌏",
    content: "AI helps solve global problems — climate change, hunger, and disaster prediction — when used ethically."
  },
  {
    id: 46,
    title: "AI and Creativity 🎨",
    content: "AI creates art, poetry, and music! Tools like DALL·E and MuseNet show how code can be creative too."
  },
  {
    id: 47,
    title: "Future of AI 🚀",
    content: "AI will continue to grow — combining with quantum computing, robotics, and biology to reshape our world."
  },
  {
    id: 48,
    title: "Human-AI Collaboration 🤝",
    content: "The best future is teamwork — humans provide empathy and vision, AI adds speed and precision."
  },
  {
    id: 49,
    title: "AI Careers 💼",
    content: "AI opens careers in data science, ML engineering, NLP, computer vision, and research — future-ready jobs!"
  },
  {
    id: 50,
    title: "Congratulations! 🎓",
    content: "You’ve completed all 50 lessons in AI Development! You now understand how AI thinks, learns, and changes our world — welcome to the future! 🚀"
  }
];