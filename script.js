const STORAGE_KEY = "nurox_mvp_state_v1";

let state = {
  sessions: [], // {id, date, mood, intention, eveningReflection?}
  trades: [], // {id,label,result,oads,lesson,alpha}
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      state = JSON.parse(raw);
    }
  } catch (e) {
    console.error("Failed to load state", e);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/* UTILITIES */

function uid() {
  return Date.now().toString(36) + Math.random().toString(16).slice(2);
}

function formatDate(d) {
  return new Date(d).toLocaleString();
}

/**
 * Emotional Alpha Score
 * Alpha = (Clarity × Calmness × Confidence) ÷ (TimePressure + Distraction + Fear + 1)
 */
function computeEmotionalAlpha(inputs) {
  const { clarity, calmness, confidence, timePressure, distraction, fear } =
    inputs;
  const num =
    (clarity || 0) * (calmness || 0) * (confidence || 0);
  const denom = (timePressure || 0) + (distraction || 0) + (fear || 0) + 1;
  return +(num / denom).toFixed(2);
}

/**
 * Outcome-Agnostic Discipline Score
 * ratio of rules followed (0–100)
 */
function computeOADS(checkedCount, total) {
  if (total === 0) return 0;
  return Math.round((checkedCount / total) * 100);
}

/**
 * Cognitive Drift Score (CDS)
 * CDS = (DeltaMood + ImpulseActions + FocusLossTime) ÷ TradeHeldTime
 * We'll approximate FocusLossTime from minutes in trade (simple).
 */
function computeCDS({ moodEntry, moodCurrent, impulses, minutes }) {
  const deltaMood = Math.abs(moodCurrent - moodEntry);
  const focusLossTime = Math.max(0, minutes - 15); // after 15min, focus usually decays
  const tradeHeldTime = Math.max(minutes, 1);
  const cds =
    (deltaMood + impulses + focusLossTime) / tradeHeldTime;
  return +cds.toFixed(2);
}

function cdsInterpretation(cds) {
  if (cds < 0.2) return { label: "Stable – in the zone.", level: "low" };
  if (cds < 0.6)
    return { label: "Mild drift – stay aware, stay patient.", level: "medium" };
  return {
    label:
      "High emotional risk – consider pausing or reducing size.",
    level: "high",
  };
}

/* DOM HELPERS */

function $(sel) {
  return document.querySelector(sel);
}

function $all(sel) {
  return Array.from(document.querySelectorAll(sel));
}

/* NAVIGATION */

function initNav() {
  const buttons = $all(".nav-btn");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      $all(".view").forEach((v) => v.classList.remove("active"));
      $(`#view-${view}`).classList.add("active");
    });
  });
}

/* MORNING VIEW */

const zenNames = [
  "Zen Trader",
  "Calm Operator",
  "Neural Sniper",
  "Process Monk",
  "Delta Samurai",
];

function randomZenName() {
  return zenNames[Math.floor(Math.random() * zenNames.length)];
}

function initMorning() {
  const greetingEl = $("#greeting");
  greetingEl.textContent = `Welcome, ${randomZenName()}`;

  const slider = $("#mood-slider");
  const moodVal = $("#mood-value");
  slider.addEventListener("input", () => {
    moodVal.textContent = slider.value;
  });

  const form = $("#intention-form");
  const status = $("#intention-status");
  const aiBox = $("#ai-morning-support");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const mood = Number(slider.value);
    const intention = $("#intention-text").value.trim();

    if (!intention) {
      status.textContent = "Write at least one clear sentence of intention.";
      return;
    }

    const session = {
      id: uid(),
      date: Date.now(),
      mood,
      intention,
    };
    state.sessions.unshift(session);
    saveState();
    renderDashboard();

    // Lock door effect (simple text for MVP)
    status.textContent =
      "Intention locked. This will mirror back to you tonight.";
    $("#intention-text").value = "";

    if (mood < 5) {
      const prompt = buildMorningAISupport(mood, intention);
      aiBox.innerHTML = prompt;
      aiBox.classList.remove("hidden");
    } else {
      aiBox.classList.add("hidden");
      aiBox.innerHTML = "";
    }
  });
}

function buildMorningAISupport(mood, intention) {
  return `
    <p>Your mood is below neutral (<strong>${mood}/10</strong>), but you still chose this intention:</p>
    <p><em>“${intention}”</em></p>
    <p>That gap between how you feel and what you promised is where most traders self-sabotage.</p>
    <p>For today only:</p>
    <ul>
      <li>Trade <strong>slower</strong> than usual.</li>
      <li>Cut your size by <strong>50%</strong>.</li>
      <li>Take a <strong>60-second breath</strong> before any order.</li>
    </ul>
    <p>You’re not weak – you’re honest. That’s an edge.</p>
  `;
}

/* SHADOW PLAY & LIVE TRADE */

function initShadow() {
  const form = $("#shadow-form");
  const status = $("#shadow-status");
  const aiBox = $("#ai-shadow-support");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const pair = $("#shadow-pair").value.trim();
    const setup = $("#shadow-setup").value.trim();
    const feeling = $("#shadow-feeling").value.trim();
    const pressure = $("#shadow-pressure").value.trim();
    const reminder = $("#shadow-reminder").value.trim();

    if (!pair || !setup) {
      status.textContent = "At minimum, define the pair and the setup name.";
      return;
    }

    // Save as a draft "shadow" object attached to latest session
    const shadow = {
      id: uid(),
      pair,
      setup,
      feeling,
      pressure,
      reminder,
      createdAt: Date.now(),
    };

    // Attach to most recent session or create one if none
    if (state.sessions.length === 0) {
      state.sessions.unshift({
        id: uid(),
        date: Date.now(),
        mood: null,
        intention: "(Shadow-only session)",
        shadowPlays: [shadow],
      });
    } else {
      const latest = state.sessions[0];
      latest.shadowPlays = latest.shadowPlays || [];
      latest.shadowPlays.push(shadow);
    }

    saveState();
    status.textContent = "Shadow Play saved for this session.";
    renderDashboard();

    // Build AI support based on feeling/pressure
    aiBox.innerHTML = buildShadowAISupport(feeling, pressure, reminder);
    aiBox.classList.remove("hidden");

    form.reset();
  });
}

function buildShadowAISupport(feeling, pressure, reminder) {
  const moodLine = feeling
    ? `<li>You wrote: <em>“${feeling}”</em></li>`
    : "";
  const pressureLine = pressure
    ? `<li>External pressure detected – this often shows up as over-sizing or forcing trades.</li>`
    : "";
  const reminderLine = reminder
    ? `<li>Pin this reminder above all else today: <em>“${reminder}”</em></li>`
    : "";

  return `
    <p>Before you even press buy/sell, Nurox sees the invisible load you're carrying:</p>
    <ul>
      ${moodLine}
      ${pressureLine}
      ${reminderLine || "<li>Write one reminder that your future self will respect.</li>"}
    </ul>
    <p>Treat this setup as an experiment in <strong>emotional neutrality</strong>, not financial outcome.</p>
  `;
}

function initLiveTrade() {
  const btn = $("#update-cds-btn");
  const cdsFill = $("#cds-fill");
  const cdsStatus = $("#cds-status");

  btn.addEventListener("click", () => {
    const label = $("#live-trade-id").value.trim() || "Unnamed trade";
    const moodEntry = Number($("#live-mood-entry").value || 7);
    const moodCurrent = Number($("#live-mood-current").value || moodEntry);
    const impulses = Number($("#live-impulses").value || 0);
    const minutes = Number($("#live-minutes").value || 1);

    const cds = computeCDS({
      moodEntry,
      moodCurrent,
      impulses,
      minutes,
    });

    const interp = cdsInterpretation(cds);

    // map cds (0–1+) to 0–100%
    const pct = Math.max(0, Math.min(100, cds * 100));
    cdsFill.style.width = `${pct}%`;
    cdsStatus.textContent = `${label}: ${interp.label} (CDS ${cds})`;

    // Soft nudges only, no hard blocking
    if (interp.level === "high") {
      cdsStatus.textContent +=
        " – Suggestion: tap Quick Reset before touching anything.";
    }
  });

  // Panic button
  $("#panic-btn").addEventListener("click", () => {
    $("#panic-overlay").classList.remove("hidden");
  });
  $("#panic-close").addEventListener("click", () => {
    $("#panic-overlay").classList.add("hidden");
  });
}

/* POST-TRADE + BIBLE */

function initPostTrade() {
  const form = $("#posttrade-form");
  const status = $("#posttrade-status");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const label = $("#post-trade-label").value.trim();
    const result = $("#post-trade-result").value;
    const lesson = $("#post-trade-lesson").value.trim();

    if (!label) {
      status.textContent = "Give this trade a label so you can revisit it later.";
      return;
    }

    const rules = $all(".chk-rule");
    const checked = rules.filter((r) => r.checked).length;
    const oads = computeOADS(checked, rules.length);

    // For MVP: compute a simple Emotional Alpha using neutral inputs
    const alpha = computeEmotionalAlpha({
      clarity: checked, // more rules followed → more clarity
      calmness: 10 - Math.max(0, checked - 2), // rough proxy
      confidence: 5 + checked,
      timePressure: result === "win" ? 2 : 5,
      distraction: 3,
      fear: result === "loss" ? 6 : 2,
    });

    const trade = {
      id: uid(),
      label,
      result,
      oads,
      alpha,
      lesson,
      createdAt: Date.now(),
    };

    state.trades.unshift(trade);
    saveState();
    renderDashboard();
    renderBible();

    status.textContent = `Trade logged. Discipline score: ${oads}%. Emotional Alpha: ${alpha}.`;
    form.reset();
  });
}

/* DASHBOARD RENDERING */

function renderDashboard() {
  const trades = state.trades;
  const sessions = state.sessions;

  $("#kpi-trades").textContent = trades.length.toString();

  if (trades.length === 0) {
    $("#kpi-alpha").textContent = "–";
    $("#kpi-oads").textContent = "–";
  } else {
    const avgAlpha =
      trades.reduce((sum, t) => sum + (t.alpha || 0), 0) /
      trades.length;
    const avgOads =
      trades.reduce((sum, t) => sum + (t.oads || 0), 0) /
      trades.length;
    $("#kpi-alpha").textContent = avgAlpha.toFixed(2);
    $("#kpi-oads").textContent = `${Math.round(avgOads)}%`;
  }

  // Patterns
  const patternList = $("#pattern-list");
  patternList.innerHTML = "";
  if (trades.length === 0) {
    patternList.innerHTML =
      "<li>Nurox needs a few trades before it can show your patterns.</li>";
  } else {
    const wins = trades.filter((t) => t.result === "win").length;
    const losses = trades.filter((t) => t.result === "loss").length;
    const be = trades.filter((t) => t.result === "breakeven").length;

    const highDiscWins = trades.filter(
      (t) => t.result === "win" && t.oads >= 70
    ).length;
    const lowDiscWins = trades.filter(
      (t) => t.result === "win" && t.oads < 50
    ).length;

    patternList.innerHTML = `
      <li>Wins: ${wins} • Losses: ${losses} • Breakeven: ${be}</li>
      <li>High-discipline wins (OADS ≥ 70%): ${highDiscWins}</li>
      <li>“Lucky” wins (OADS &lt; 50%): ${lowDiscWins}</li>
      <li>Nurox advice: aim for high-discipline wins and treat lucky wins as warnings, not confirmation.</li>
    `;
  }

  // Recent sessions
  const sessionList = $("#session-list");
  sessionList.innerHTML = "";
  if (sessions.length === 0) {
    sessionList.innerHTML =
      "<div class='session-item'>No sessions yet. Start with the <strong>Start of Day</strong> tab.</div>";
  } else {
    sessions.slice(0, 5).forEach((s) => {
      const div = document.createElement("div");
      div.className = "session-item";
      div.innerHTML = `
        <div class="session-meta">
          <span>${new Date(s.date).toLocaleDateString()}</span>
          <span>Mood: ${s.mood ?? "–"}</span>
        </div>
        <div>${s.intention}</div>
      `;
      sessionList.appendChild(div);
    });
  }

  renderBible();
}

function renderBible() {
  const bibleList = $("#bible-list");
  bibleList.innerHTML = "";
  if (state.trades.length === 0) {
    bibleList.innerHTML =
      "<li>Every lesson you log here becomes your future edge.</li>";
    return;
  }

  state.trades
    .filter((t) => t.lesson && t.lesson.trim().length > 0)
    .slice(0, 5)
    .forEach((t) => {
      const li = document.createElement("li");
      li.innerHTML = `
        <strong>${t.label}</strong> – <span style="color:#b3b3b3">${t.result.toUpperCase()}</span><br/>
        ${t.lesson}
      `;
      bibleList.appendChild(li);
    });
}

/* INIT */

document.addEventListener("DOMContentLoaded", () => {
  loadState();
  initNav();
  initMorning();
  initShadow();
  initLiveTrade();
  initPostTrade();
  renderDashboard();
});
