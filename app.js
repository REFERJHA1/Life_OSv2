import { completePersonalTask, completeWorkTask, getLifeOSData, saveHabit, saveJournal } from "./services/common.js";
import { renderStreakBadge } from "./pages/streak.js";

const DATE_KEY = "lifeos_selected_date";
const HABIT_MAP = {
  habitStudy: "Study",
  habitReading: "Reading",
  habitWorkout: "Workout",
  habitPlanning: "Planning"
};

let habitsInitialized_ = false;

function currentDateText_() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function resetWorkingDateOnMainRefresh_() {
  try {
    const navEntries = typeof performance.getEntriesByType === "function"
      ? performance.getEntriesByType("navigation")
      : [];
    const navType = navEntries.length ? navEntries[0].type : "";
    if (navType !== "reload") {
      return;
    }

    const today = currentDateText_();
    localStorage.setItem(DATE_KEY, today);
    window.dispatchEvent(new CustomEvent("lifeos:date-change", {
      detail: { date: today }
    }));
  } catch (error) {
  }
}

async function loadDashboard() {
  try {
    const workingDate = getWorkingDate_();
    const lifeData = await getLifeOSData(workingDate);
    const data = lifeData.dashboard || {};
    const todayTasks = (lifeData.todayTasks || {});
    const todayDate = String(todayTasks.date || currentDateText_());

    document.getElementById("dailyScore").innerText = `${data.score ?? "--"} / 10`;
    document.getElementById("moodToday").innerText = `${data.moodToday ?? "--"} / 10`;
    document.getElementById("habitScore").innerText = `${data.habitsDone ?? 0} / 4`;
    applyScoreColor(Number(data.score || 0));
    renderTopFeedback(data);

    renderTaskList("workTaskList", todayTasks.workTasks || [], async (task) => {
      await completeWorkTask({ date: todayDate, task });
      await loadDashboard();
    });
    renderTaskList("personalTaskList", todayTasks.personalTasks || [], async (task) => {
      await completePersonalTask({ date: todayDate, task });
      await loadDashboard();
    });

    const weekly = (data.weeklyScores || []).join(" | ");
    if (weekly) {
      document.getElementById("weeklySeries").innerText = weekly;
    }

    syncHabitToggles_(data.habits || {});
    ensureHabitBindings_();
  } catch (error) {
    renderTopFeedback({ motivation: `Could not load dashboard: ${error.message}` });
    renderTaskList("workTaskList", []);
    renderTaskList("personalTaskList", []);
    document.getElementById("weeklySeries").innerText = "--";
  }
}

function renderTaskList(listId, items, onDone) {
  const list = document.getElementById(listId);
  list.innerHTML = "";

  if (!items.length) {
    const li = document.createElement("li");
    li.className = "task-empty";
    li.innerText = "No tasks";
    list.appendChild(li);
    return;
  }

  items.forEach((item) => {
    const li = document.createElement("li");
    li.className = "task-item task-item-pending";
    const row = document.createElement("div");
    row.className = "task-row";

    const content = document.createElement("div");
    content.className = "task-content";

    const title = document.createElement("p");
    title.className = "task-title";
    title.textContent = item;

    const meta = document.createElement("p");
    meta.className = "task-meta";

    const state = document.createElement("span");
    state.className = "task-pill pending";
    state.textContent = "Pending";
    meta.appendChild(state);

    content.appendChild(title);
    content.appendChild(meta);

    row.appendChild(content);

    if (typeof onDone === "function") {
      const doneBtn = document.createElement("button");
      doneBtn.type = "button";
      doneBtn.className = "task-done-btn";
      doneBtn.textContent = "Done";
      doneBtn.addEventListener("click", async () => {
        doneBtn.disabled = true;
        doneBtn.textContent = "...";
        try {
          await onDone(item);
        } finally {
          doneBtn.disabled = false;
          doneBtn.textContent = "Done";
        }
      });
      row.appendChild(doneBtn);
    }

    li.appendChild(row);
    list.appendChild(li);
  });
}

function ensureHabitBindings_() {
  if (habitsInitialized_) {
    return;
  }

  Object.entries(HABIT_MAP).forEach(([id, key]) => {
    const checkbox = document.getElementById(id);
    if (!checkbox) return;

    checkbox.addEventListener("change", async () => {
      const previousChecked = !checkbox.checked;
      setHabitVisual(checkbox);
      renderHabitProgress_();
      setHabitStatus_("Saving habit...", false);

      try {
        await saveHabit({ date: getWorkingDate_(), habit: key, value: checkbox.checked ? 1 : 0 });
        setHabitStatus_(checkbox.checked ? `${key} marked done.` : `${key} unchecked.`, false);
      } catch (error) {
        checkbox.checked = previousChecked;
        setHabitVisual(checkbox);
        renderHabitProgress_();
        setHabitStatus_("Failed to save habit. Please try again.", true);
      }
    });
  });

  const allDoneBtn = document.getElementById("habitAllDoneBtn");
  if (allDoneBtn) {
    allDoneBtn.addEventListener("click", async () => {
      await applyBulkHabitState_(1);
    });
  }

  const resetBtn = document.getElementById("habitResetBtn");
  if (resetBtn) {
    resetBtn.addEventListener("click", async () => {
      await applyBulkHabitState_(0);
    });
  }

  habitsInitialized_ = true;
}

function syncHabitToggles_(habits) {
  Object.entries(HABIT_MAP).forEach(([id, key]) => {
    const checkbox = document.getElementById(id);
    if (!checkbox) return;

    checkbox.checked = Boolean(habits[key]);
    setHabitVisual(checkbox);
  });

  renderHabitProgress_();
}

async function applyBulkHabitState_(nextValue) {
  const entries = Object.entries(HABIT_MAP);
  if (!entries.length) return;

  setHabitStatus_(nextValue === 1 ? "Marking all habits done..." : "Resetting habits...", false);

  let failed = 0;
  for (let i = 0; i < entries.length; i++) {
    const [id, key] = entries[i];
    const checkbox = document.getElementById(id);
    if (!checkbox) continue;

    checkbox.checked = nextValue === 1;
    setHabitVisual(checkbox);

    try {
      await saveHabit({ date: getWorkingDate_(), habit: key, value: nextValue });
    } catch (error) {
      failed += 1;
    }
  }

  renderHabitProgress_();
  if (failed > 0) {
    setHabitStatus_("Some habits failed to update. Please retry.", true);
  } else {
    setHabitStatus_(nextValue === 1 ? "All habits marked done." : "Habits reset.", false);
  }
}

function setHabitStatus_(text, isError) {
  const statusEl = document.getElementById("habitTrackerStatus");
  if (!statusEl) return;

  statusEl.textContent = String(text || "");
  statusEl.classList.toggle("error", Boolean(isError));
}

function renderHabitProgress_() {
  const doneCount = getHabitDoneCount(HABIT_MAP);
  const total = Object.keys(HABIT_MAP).length;
  const percent = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const scoreEl = document.getElementById("habitScore");
  if (scoreEl) {
    scoreEl.innerText = `${doneCount} / ${total}`;
  }

  const progressBar = document.getElementById("habitProgressBar");
  if (progressBar) {
    progressBar.style.width = `${percent}%`;
  }

  const progressText = document.getElementById("habitProgressText");
  if (progressText) {
    progressText.textContent = `Habit completion: ${percent}%`;
  }
}

function bindJournalForm() {
  const form = document.getElementById("journalForm");
  const button = form.querySelector("button[type='submit']");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    button.textContent = "Saving...";

    const payload = {
      date: getWorkingDate_(),
      good: document.getElementById("journalGood").value,
      problem: document.getElementById("journalProblem").value,
      improvement: document.getElementById("journalImprovement").value,
      mood: Number(document.getElementById("journalMood").value),
      remark: document.getElementById("journalRemark").value
    };

    try {
      await saveJournal(payload);
      form.reset();
      button.textContent = "✓ Saved";
      setTimeout(() => {
        button.textContent = "Save Journal";
      }, 900);
    } catch (error) {
      button.textContent = "Save Journal";
    } finally {
      button.disabled = false;
    }
  });
}

function bindStartCheckin() {
  const button = document.getElementById("startCheckinBtn");
  button.addEventListener("click", () => {
    const habitSection = document.getElementById("habitTracker");
    habitSection.scrollIntoView({ behavior: "smooth", block: "start" });

    setTimeout(() => {
      document.getElementById("journalGood").focus();
    }, 450);
  });
}

function applyScoreColor(score) {
  const scoreEl = document.getElementById("dailyScore");
  scoreEl.classList.remove("score-low", "score-mid", "score-good", "score-great");

  if (score <= 3) {
    scoreEl.classList.add("score-low");
    return;
  }

  if (score <= 6) {
    scoreEl.classList.add("score-mid");
    return;
  }

  if (score <= 8) {
    scoreEl.classList.add("score-good");
    return;
  }

  scoreEl.classList.add("score-great");
}

function renderTopFeedback(data) {
  const motivationEl = document.getElementById("motivationText");
  const rewardEl = document.getElementById("rewardText");
  const reminderEl = document.getElementById("reminderText");

  motivationEl.textContent = data.motivation || "Keep going.";

  if (data.reward) {
    rewardEl.hidden = false;
    rewardEl.textContent = data.reward;
  } else {
    rewardEl.hidden = true;
    rewardEl.textContent = "";
  }

  if (data.reminder) {
    reminderEl.hidden = false;
    reminderEl.textContent = data.reminder;
  } else {
    reminderEl.hidden = true;
    reminderEl.textContent = "";
  }
}

function setHabitVisual(checkbox) {
  const label = checkbox.closest("label");
  if (!label) return;
  label.classList.toggle("active", checkbox.checked);
}

function getHabitDoneCount(map) {
  return Object.keys(map).reduce((sum, id) => {
    const checkbox = document.getElementById(id);
    return sum + (checkbox.checked ? 1 : 0);
  }, 0);
}

function getWorkingDate_() {
  try {
    const value = localStorage.getItem(DATE_KEY);
    if (value && String(value).trim()) {
      return String(value).trim();
    }
  } catch (error) {
  }

  return currentDateText_();
}

window.addEventListener("lifeos:date-change", () => {
  loadDashboard();
  renderStreakBadge();
});

bindJournalForm();
bindStartCheckin();
ensureHabitBindings_();
resetWorkingDateOnMainRefresh_();
loadDashboard();
renderStreakBadge();
