import { addWorkTask, completeWorkTask, editWorkTask, getLifeOSData, rescheduleWorkTask } from "../services/common.js";
import { renderStreakBadge } from "./streak.js";

const DATE_KEY = "lifeos_selected_date";

const form = document.getElementById("workTaskForm");
const messageEl = document.getElementById("workMessage");
const todayList = document.getElementById("workTodayList");
const feedbackList = document.getElementById("workFeedbackList");
const allList = document.getElementById("workAllList");
const doneList = document.getElementById("workDoneList");
const dateInput = document.getElementById("workDate");
const pendingCountEl = document.getElementById("workPendingCount");
const feedbackCountEl = document.getElementById("workFeedbackCount");
const otherCountEl = document.getElementById("workOtherCount");
const archiveCountEl = document.getElementById("workArchiveCount");
const rangeToggleBtn = document.getElementById("workRangeToggleBtn");
const rangeForm = document.getElementById("workRangeForm");
const rangeStartInput = document.getElementById("workRangeStart");
const rangeEndInput = document.getElementById("workRangeEnd");
const formSubmitBtn = form.querySelector("button[type='submit']");

let activeEditTask_ = null;

dateInput.value = getLocalDateOffset_(1);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = getWorkFormPayload_();

  if (!activeEditTask_) {
    setMessage("Saving task...", false);
    try {
      await addWorkTask(payload);
      form.reset();
      dateInput.value = getLocalDateOffset_(1);
      setMessage("Task added successfully.", false);
      await loadWorkSections();
    } catch (error) {
      setMessage(`Failed to save task: ${error.message}`, true);
    }
    return;
  }

  setMessage("Updating task...", false);
  try {
    await editWorkTask({
      oldDate: activeEditTask_.date,
      oldTask: activeEditTask_.task,
      newDate: payload.date,
      newTask: payload.task,
      priority: payload.priority,
      status: payload.status,
      notes: payload.notes,
      remark: payload.remark
    });
    clearWorkEditMode_();
    form.reset();
    dateInput.value = getLocalDateOffset_(1);
    setMessage("Task updated successfully.", false);
    await loadWorkSections();
  } catch (error) {
    setMessage(`Failed to update task: ${error.message}`, true);
  }
});

if (rangeStartInput) {
  rangeStartInput.value = getLocalDateOffset_(0);
}

if (rangeEndInput) {
  rangeEndInput.value = getLocalDateOffset_(6);
}

if (rangeToggleBtn && rangeForm) {
  rangeToggleBtn.addEventListener("click", () => {
    const nextState = rangeForm.hidden;
    setRangePanelVisible_(nextState);
    if (nextState) {
      document.getElementById("workTask").focus();
    }
  });
}

if (rangeForm) {
  rangeForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const task = String(document.getElementById("workTask").value || "").trim();
    const priority = document.getElementById("workPriority").value;
    const status = document.getElementById("workStatus").value;
    const notes = String(document.getElementById("workNotes").value || "").trim();
    const remark = String(document.getElementById("workRemark").value || "").trim();
    const startDate = String(rangeStartInput.value || "").trim();
    const endDate = String(rangeEndInput.value || "").trim();

    if (!task || !startDate || !endDate) {
      setMessage("Task and date range are required.", true);
      return;
    }

    if (startDate > endDate) {
      setMessage("Range end date must be after start date.", true);
      return;
    }

    setMessage("Creating tasks for selected date range...", false);

    let added = 0;
    let skipped = 0;
    let failed = 0;

    for (const dateText of iterateDateRange_(startDate, endDate)) {
      try {
        await addWorkTask({
          date: dateText,
          task,
          priority,
          status,
          notes,
          remark
        });
        added += 1;
      } catch (error) {
        if (/duplicate/i.test(String(error && error.message || ""))) {
          skipped += 1;
        } else {
          failed += 1;
        }
      }
    }

    setMessage(`Range plan complete. Added: ${added}, Skipped: ${skipped}, Failed: ${failed}.`, failed > 0);
    await loadWorkSections();
  });
}

document.addEventListener("keydown", (event) => {
  const isCtrlEnter = (event.ctrlKey || event.metaKey) && event.key === "Enter";
  if (isCtrlEnter) {
    event.preventDefault();
    form.requestSubmit();
    return;
  }

  if (event.altKey && String(event.key).toLowerCase() === "r") {
    if (rangeToggleBtn) {
      event.preventDefault();
      rangeToggleBtn.click();
    }
  }
});

async function loadWorkSections() {
  setLoadingState_([todayList, feedbackList, allList, doneList], "Loading work tasks...");

  try {
    const data = await getLifeOSData(getWorkingDate_());
    const tasks = data.workTasks || [];
    const today = getWorkingDate_();
    const pendingToday = tasks.filter((item) => {
      return normalizeStatus_(item.status) === "pending" && String(item.date || "") <= today;
    }).sort((a, b) => compareWorkPending_(a, b, today));
    const feedbackPending = tasks.filter((item) => normalizeStatus_(item.status) === "feedback pending");
    const otherTasks = tasks.filter((item) => normalizeStatus_(item.status) === "other");
    const doneTasks = tasks.filter((item) => isDoneStatusValue_(item.status) && item.date === today);

    updateCount_(pendingCountEl, pendingToday.length);
    updateCount_(feedbackCountEl, feedbackPending.length);
    updateCount_(otherCountEl, otherTasks.length);
    updateCount_(archiveCountEl, doneTasks.length);

    renderPendingListWithLimit_(todayList, pendingToday, "No pending work tasks for today or earlier dates.", (item) => {
      return createWorkTaskRow_(item, true, today);
    });

    renderList_(feedbackList, feedbackPending, "No feedback pending work tasks.", (item) => {
      return createWorkTaskRow_(item, true, today);
    });

    renderList_(allList, otherTasks, "No other work tasks.", (item) => {
      return createWorkTaskRow_(item, true, today);
    });

    renderList_(doneList, doneTasks, "No completed work tasks.", (item) => {
      return createWorkTaskRow_(item, false, today);
    });
  } catch (error) {
    [todayList, feedbackList, allList, doneList].forEach((list) => {
      list.innerHTML = "";
      const li = document.createElement("li");
      li.className = "task-empty";
      li.textContent = "Could not load work tasks.";
      list.appendChild(li);
    });
    setMessage(`Failed to load all tasks: ${error.message}`, true);
  }
}

function setLoadingState_(lists, text) {
  lists.forEach((list) => {
    list.innerHTML = "";
    const li = document.createElement("li");
    li.className = "task-empty";
    li.textContent = text;
    list.appendChild(li);
  });
}

function updateCount_(element, value) {
  if (!element) return;
  element.textContent = String(value);
}

function setMessage(text, isError) {
  messageEl.textContent = text;
  messageEl.classList.toggle("error", isError);
}

function getWorkFormPayload_() {
  return {
    date: document.getElementById("workDate").value,
    task: document.getElementById("workTask").value.trim(),
    priority: document.getElementById("workPriority").value,
    status: document.getElementById("workStatus").value,
    notes: document.getElementById("workNotes").value.trim(),
    remark: document.getElementById("workRemark").value.trim()
  };
}

function setWorkEditMode_(item) {
  activeEditTask_ = {
    date: item.date,
    task: item.task
  };

  document.getElementById("workDate").value = item.date || "";
  document.getElementById("workTask").value = item.task || "";
  document.getElementById("workPriority").value = item.priority || "Medium";
  document.getElementById("workStatus").value = item.status || "Pending";
  document.getElementById("workNotes").value = item.notes || "";
  document.getElementById("workRemark").value = item.remark || "";

  if (formSubmitBtn) {
    formSubmitBtn.textContent = "Update Task";
  }

  form.scrollIntoView({ behavior: "smooth", block: "center" });
  document.getElementById("workTask").focus();
  setMessage("Edit mode active. Update fields and save.", false);
}

function clearWorkEditMode_() {
  activeEditTask_ = null;
  if (formSubmitBtn) {
    formSubmitBtn.textContent = "Add Task";
  }
}

function getLocalDateOffset_(daysAhead) {
  const value = new Date();
  value.setDate(value.getDate() + Number(daysAhead || 0));

  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getLocalDateOffsetFrom_(baseDateText, daysAhead) {
  const safeBase = String(baseDateText || "").trim() || getLocalDateOffset_(0);
  const value = new Date(`${safeBase}T00:00:00`);
  value.setDate(value.getDate() + Number(daysAhead || 0));

  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function setRangePanelVisible_(isVisible) {
  if (!rangeForm || !rangeToggleBtn) return;
  rangeForm.hidden = !isVisible;
  rangeToggleBtn.textContent = isVisible ? "Hide Date Range" : "+ Plan Date Range";
}

function* iterateDateRange_(startDate, endDate) {
  const cursor = new Date(`${startDate}T00:00:00`);
  const last = new Date(`${endDate}T00:00:00`);
  while (cursor <= last) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, "0");
    const day = String(cursor.getDate()).padStart(2, "0");
    yield `${year}-${month}-${day}`;
    cursor.setDate(cursor.getDate() + 1);
  }
}

function getWorkingDate_() {
  try {
    const value = localStorage.getItem(DATE_KEY);
    if (value && String(value).trim()) {
      return String(value).trim();
    }
  } catch (error) {
  }

  return getLocalDateOffset_(0);
}

function normalizeStatus_(status) {
  return String(status || "").trim().toLowerCase();
}

function isDoneStatusValue_(status) {
  const value = normalizeStatus_(status);
  return value === "done" || value === "completed" || value === "complete";
}

function formatWorkTaskText_(item) {
  const notes = String(item.notes || "").trim();
  const remark = String(item.remark || "").trim();
  const extras = [
    notes ? `Notes: ${notes}` : "",
    remark ? `Remark: ${remark}` : ""
  ].filter(Boolean).join(" | ");

  return `${item.date} | ${item.task} | ${item.status} | ${item.priority}${extras ? ` | ${extras}` : ""}`;
}

function createWorkTaskRow_(item, includeDoneButton, workingDate) {
  const li = document.createElement("li");
  li.className = "task-item";

  const status = normalizeStatus_(item.status);
  const isDone = isDoneStatusValue_(item.status);
  const isRollover = !isDone && isRolloverTask_(item.date, workingDate);

  if (isDone) {
    li.classList.add("task-item-done");
  } else if (status === "pending") {
    li.classList.add("task-item-pending");
  } else if (status === "feedback pending") {
    li.classList.add("task-item-feedback");
  } else {
    li.classList.add("task-item-other");
  }

  if (isRollover) {
    li.classList.add("task-item-rollover");
  }

  const row = document.createElement("div");
  row.className = "task-row";

  const content = document.createElement("div");
  content.className = "task-content";

  const title = document.createElement("p");
  title.className = "task-title";
  title.textContent = item.task || "Untitled task";

  const meta = document.createElement("p");
  meta.className = "task-meta";
  appendPill_(meta, item.date || "--");
  appendPill_(meta, item.priority || "Medium");
  appendPill_(meta, item.status || "Pending", isDone ? "done" : "pending");
  if (isRollover) {
    appendPill_(meta, "Rollover", "rollover");
  }

  const notes = String(item.notes || "").trim();
  const remark = String(item.remark || "").trim();
  if (notes) {
    appendPill_(meta, `Notes: ${notes}`);
  }
  if (remark) {
    appendPill_(meta, `Remark: ${remark}`);
  }

  content.appendChild(title);
  content.appendChild(meta);

  row.appendChild(content);

  if (includeDoneButton && !isDone) {
    const actions = document.createElement("div");
    actions.className = "task-actions";

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "task-done-btn task-complete-btn";
    doneBtn.textContent = "Done";
    doneBtn.setAttribute("aria-label", "Mark task as done");
    doneBtn.title = "Mark as done";
    doneBtn.addEventListener("click", async () => {
      doneBtn.disabled = true;
      doneBtn.textContent = "...";
      try {
        await completeWorkTask({ date: item.date, task: item.task });
        await loadWorkSections();
      } catch (error) {
        setMessage(`Failed to complete task: ${error.message}`, true);
      } finally {
        doneBtn.disabled = false;
        doneBtn.textContent = "Done";
      }
    });

    actions.appendChild(doneBtn);

    if (status === "pending") {
      const rescheduleBtn = document.createElement("button");
      rescheduleBtn.type = "button";
      rescheduleBtn.className = "task-done-btn task-reschedule-btn";
      rescheduleBtn.textContent = "Tomorrow";
      rescheduleBtn.setAttribute("aria-label", "Move task to tomorrow");
      rescheduleBtn.title = "Move to tomorrow";
      rescheduleBtn.addEventListener("click", async () => {
        const targetDate = getLocalDateOffsetFrom_(item.date, 1);
        rescheduleBtn.disabled = true;
        rescheduleBtn.textContent = "...";
        doneBtn.disabled = true;
        try {
          await rescheduleWorkTask({
            task: item.task,
            fromDate: item.date,
            toDate: targetDate
          });
          setMessage(`Moved to ${targetDate}.`, false);
          await loadWorkSections();
        } catch (error) {
          setMessage(`Failed to reschedule task: ${error.message}`, true);
        } finally {
          rescheduleBtn.disabled = false;
          rescheduleBtn.textContent = "Tomorrow";
          doneBtn.disabled = false;
        }
      });
      actions.appendChild(rescheduleBtn);

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "task-done-btn task-edit-btn";
      editBtn.textContent = "Edit";
      editBtn.setAttribute("aria-label", "Edit task");
      editBtn.title = "Edit task";
      editBtn.addEventListener("click", () => {
        setWorkEditMode_(item);
      });
      actions.appendChild(editBtn);
    }

    row.appendChild(actions);
  }

  li.appendChild(row);
  return li;
}

function appendPill_(parent, text, toneClass) {
  if (!text) return;
  const pill = document.createElement("span");
  pill.className = "task-pill";
  if (toneClass) {
    pill.classList.add(toneClass);
  }
  pill.textContent = text;
  parent.appendChild(pill);
}

function isRolloverTask_(taskDate, workingDate) {
  const dateText = String(taskDate || "").trim();
  const compareText = String(workingDate || "").trim();
  if (!dateText || !compareText) return false;
  return dateText < compareText;
}

function renderList_(listElement, items, emptyText, renderItem) {
  listElement.innerHTML = "";

  if (!items.length) {
    const li = document.createElement("li");
    li.className = "task-empty";
    li.textContent = emptyText;
    listElement.appendChild(li);
    return;
  }

  items.forEach((item) => {
    listElement.appendChild(renderItem(item));
  });
}

function renderPendingListWithLimit_(listElement, items, emptyText, renderItem) {
  renderList_(listElement, items, emptyText, renderItem);

  listElement.classList.add("list-scroll-default");
}

function compareWorkPending_(a, b, today) {
  const aDate = String(a.date || "");
  const bDate = String(b.date || "");
  const aToday = aDate === today;
  const bToday = bDate === today;

  if (aToday !== bToday) {
    return aToday ? -1 : 1;
  }

  if (aDate !== bDate) {
    return aDate > bDate ? -1 : 1;
  }

  const priorityRank = {
    high: 0,
    medium: 1,
    low: 2
  };

  const aPriority = priorityRank[String(a.priority || "").toLowerCase()] ?? 3;
  const bPriority = priorityRank[String(b.priority || "").toLowerCase()] ?? 3;
  if (aPriority !== bPriority) {
    return aPriority - bPriority;
  }

  return String(a.task || "").localeCompare(String(b.task || ""));
}

loadWorkSections();
renderStreakBadge();

window.addEventListener("lifeos:date-change", () => {
  loadWorkSections();
  renderStreakBadge();
});
