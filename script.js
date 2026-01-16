/* =================================
   CONFIGURATION
================================= */

let MODES = {
    pomodoro: 25 * 60,
    short: 5 * 60,
    long: 15 * 60
};

// Load saved settings
const savedSettings = localStorage.getItem("pulseSettings");
if (savedSettings) {
    try {
        const parsed = JSON.parse(savedSettings);
        if (parsed.modes) {
            Object.assign(MODES, parsed.modes);
            if (parsed.dailyGoal) DAILY_GOAL_MINUTES = parsed.dailyGoal;
        } else {
            // Backward compatibility: old format was just the MODES object
            Object.assign(MODES, parsed);
        }
    } catch (e) {
        console.error("Failed to parse settings", e);
    }
}

let DAILY_GOAL_MINUTES = 120; // default = 2 hours

/* =================================
   STATE
================================= */

let currentMode = "pomodoro";
let totalSeconds = MODES[currentMode];
let secondsLeft = totalSeconds;
let running = false;
let interval = null;

let streak = 0;
let totalFocusSeconds = 0; // Accumulated focus time in seconds

/* =================================
   ELEMENTS
================================= */

const timeEl = document.getElementById("time");
const startBtn = document.getElementById("startBtn");
const statusEl = document.getElementById("status");

// Ribbon Elements
const streakEl = document.getElementById("streak");
const tasksCompletedEl = document.getElementById("tasksCompleted");
const focusTimeEl = document.getElementById("focusTime");
const goalFillEl = document.getElementById("goalFill");
const goalDisplayEl = document.getElementById("goalDisplay");
const setGoalBtn = document.getElementById("setGoalBtn");

const taskList = document.getElementById("taskList");
const taskInput = document.getElementById("taskInput");

// Settings Modal
const settingsBtn = document.getElementById("settingsBtn");
const settingsModal = document.getElementById("settingsModal");
const closeSettings = document.getElementById("closeSettings");
const stepBtns = document.querySelectorAll(".step-btn");
const prefInputs = {
    pomodoro: document.getElementById("pref-pomodoro"),
    short: document.getElementById("pref-short"),
    long: document.getElementById("pref-long"),
    goal: document.getElementById("pref-goal")
};

// Full Screen
const fullscreenBtn = document.getElementById("fullscreenBtn");

/* =================================
   TIMER ENGINE
================================= */

function formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
}

function updateDisplay() {
    timeEl.textContent = formatTime(secondsLeft);
}

function updateLiveStats() {
    const mins = Math.floor(totalFocusSeconds / 60);
    const hours = Math.round(totalFocusSeconds / 3600);

    if (focusTimeEl) {
        focusTimeEl.textContent = `${mins}m ${hours}h`;
    }

    if (goalDisplayEl) {
        goalDisplayEl.textContent = `${mins}m / ${DAILY_GOAL_MINUTES}m`;
    }

    if (goalFillEl) {
        const percent = Math.min((mins / DAILY_GOAL_MINUTES) * 100, 100);
        goalFillEl.style.width = `${percent}%`;
    }
}

function startTimer() {
    if (running) return;

    running = true;
    startBtn.textContent = "PAUSE";
    statusEl.textContent = "FOCUS";

    interval = setInterval(() => {
        if (secondsLeft <= 0) {
            completeSession();
            return;
        }

        secondsLeft--;

        if (currentMode === 'pomodoro') {
            totalFocusSeconds++;
            updateLiveStats();

            // Sync with active task (independent decrement)
            if (activeTask && activeTask.remainingMinutes !== null && activeTask.remainingMinutes > 0) {
                activeTask.remainingMinutes -= 1 / 60;
                if (activeTask.remainingMinutes < 0) activeTask.remainingMinutes = 0;
                updateTaskRowTime(activeTask);
            }
        }

        updateDisplay();
    }, 1000);
}

function pauseTimer() {
    running = false;
    startBtn.textContent = "START";
    statusEl.textContent = "PAUSED";
    clearInterval(interval);
}

function resetTimer() {
    pauseTimer();
    secondsLeft = totalSeconds;
    statusEl.textContent = "READY";
    updateDisplay();
}

function completeSession() {
    pauseTimer();

    if (currentMode === 'pomodoro') {
        streak++;
        if (streakEl) streakEl.textContent = streak;
    }

    // Task stays active, NO auto-complete
    statusEl.textContent = "COMPLETE";
    setTimeout(resetTimer, 1200);
}

/* =================================
   TASK SYSTEM
================================= */

const currentTaskDisplay = document.getElementById("currentTaskDisplay");
let activeTask = null; // Current active task object

function updateTaskCount() {
    const count = document.querySelectorAll("#taskList .completed").length;
    if (tasksCompletedEl) {
        tasksCompletedEl.textContent = count;
    }
}

function formatTaskTime(mins) {
    if (mins === null) return "UNSPECIFIED";
    if (mins <= 0) return "0m";
    const m = Math.floor(mins);
    const s = Math.floor((mins - m) * 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

function updateTaskRowTime(task) {
    if (task.timeEl) {
        task.timeEl.textContent = formatTaskTime(task.remainingMinutes);
        if (task.remainingMinutes === null) {
            task.timeEl.style.opacity = "0.5";
            task.timeEl.style.cursor = "pointer";
        } else {
            task.timeEl.style.opacity = "1";
            task.timeEl.style.cursor = "default";
        }
    }
}

function adjustTaskTime(task, delta) {
    if (task.remainingMinutes === null) {
        if (delta > 0) {
            task.remainingMinutes = delta;
        } else {
            return;
        }
    } else {
        task.remainingMinutes += delta;
        if (task.remainingMinutes <= 0) task.remainingMinutes = null;
    }

    updateTaskRowTime(task);
}

function setTaskActive(task, active) {
    if (active) {
        // Deactivate others
        if (activeTask && activeTask !== task) {
            setTaskActive(activeTask, false);
        }

        activeTask = task;
        task.li.classList.add("active-task");
        task.startBtn.textContent = "REMOVE";
        if (currentTaskDisplay) currentTaskDisplay.textContent = task.name;

        // Note: Pomodoro timer is NOT modified and does NOT start automatically.
        // It remains independent as per requirements.

    } else {
        if (activeTask === task) {
            activeTask = null;
            // No auto-pause for global timer? User said "Pomodoro timer remains independent".
            // If I stop the task, should global timer stop? Probably not if it's independent.
            // But usually "Stop task" means "Stop focus". 
            // I'll leave it running if the user wants independence.
        }
        task.li.classList.remove("active-task");
        task.startBtn.textContent = "ADD";
        if (currentTaskDisplay && activeTask === null) currentTaskDisplay.textContent = "";
    }
}

function toggleTaskComplete(task) {
    task.completed = !task.completed;
    if (task.completed) {
        task.li.classList.add("completed");
        if (activeTask === task) setTaskActive(task, false);
    } else {
        task.li.classList.remove("completed");
    }
    updateTaskCount();
}

function createTask(name) {
    // Parse Time from Name
    let taskName = name;
    let taskMinutes = null;

    const parts = name.trim().split(" ");
    if (parts.length > 1) {
        let totalParsed = 0;
        let matchFound = false;

        // Iterate backwards, consuming parts if they look like time
        // Stop if a part doesn't look like time, OR if we only have 1 part left (must be name)
        while (parts.length > 1) {
            const lastPart = parts[parts.length - 1].toLowerCase();
            const timeMatch = lastPart.match(/^(\d+(\.\d+)?)(h|m)?$/);

            if (timeMatch) {
                const val = parseFloat(timeMatch[1]);
                const unit = timeMatch[3];

                if (!isNaN(val) && val > 0) {
                    if (unit === 'h') {
                        totalParsed += val * 60;
                    } else {
                        totalParsed += val;
                    }
                    parts.pop();
                    matchFound = true;
                } else {
                    break;
                }
            } else {
                break;
            }
        }

        if (matchFound && totalParsed > 0) {
            taskMinutes = totalParsed;
            taskName = parts.join(" ");
        }
    }

    const task = {
        name: taskName,
        remainingMinutes: taskMinutes,
        completed: false
    };

    const li = document.createElement("li");
    task.li = li;

    // NAME (Click to toggle completion)
    const nameSpan = document.createElement("span");
    nameSpan.className = "task-name";
    nameSpan.textContent = taskName;
    nameSpan.addEventListener("click", () => toggleTaskComplete(task));

    const controls = document.createElement("div");
    controls.className = "task-controls";

    // TIME
    const timeSpan = document.createElement("span");
    timeSpan.className = "task-time";
    timeSpan.textContent = formatTaskTime(task.remainingMinutes);
    task.timeEl = timeSpan;
    timeSpan.addEventListener("click", () => adjustTaskTime(task, 0));

    // PLUS BTN
    const plusBtn = document.createElement("button");
    plusBtn.className = "task-btn icon-btn";
    plusBtn.textContent = "+";
    plusBtn.addEventListener("click", () => adjustTaskTime(task, 5));

    // MINUS BTN
    const minusBtn = document.createElement("button");
    minusBtn.className = "task-btn icon-btn";
    minusBtn.textContent = "−";
    minusBtn.addEventListener("click", () => adjustTaskTime(task, -5));

    // START BTN
    const startBtn = document.createElement("button");
    startBtn.className = "task-btn action-btn"; // Add a specific class for text buttons
    startBtn.textContent = "ADD";
    task.startBtn = startBtn;

    startBtn.addEventListener("click", () => {
        const isActive = task.li.classList.contains("active-task");
        setTaskActive(task, !isActive);
    });

    // REMOVE BTN
    const removeBtn = document.createElement("button");
    removeBtn.className = "task-btn remove-btn";
    removeBtn.textContent = "×";
    removeBtn.title = "Remove Task";
    removeBtn.addEventListener("click", () => {
        if (activeTask === task) setTaskActive(task, false);
        li.remove();
        updateTaskCount();
    });

    controls.appendChild(timeSpan);
    controls.appendChild(plusBtn);
    controls.appendChild(minusBtn);
    controls.appendChild(startBtn);
    controls.appendChild(removeBtn);

    li.appendChild(nameSpan);
    li.appendChild(controls);

    taskList.appendChild(li);
}

/* =================================
   EVENT LISTENERS
================================= */

if (taskInput) {
    const handleAdd = () => {
        const name = taskInput.value.trim();
        if (!name) return;
        createTask(name);
        taskInput.value = "";
    };

    taskInput.addEventListener("keydown", e => {
        if (e.key === "Enter") handleAdd();
    });

    const addBtn = document.getElementById("addTaskBtn");
    if (addBtn) {
        addBtn.addEventListener("click", handleAdd);
    }
}

if (startBtn) {
    startBtn.addEventListener("click", () => {
        running ? pauseTimer() : startTimer();
    });
}

document.querySelectorAll(".top-nav span").forEach(tab => {
    tab.addEventListener("click", () => {
        document.querySelectorAll(".top-nav span").forEach(t => t.classList.remove("active"));
        tab.classList.add("active");
        const label = tab.textContent.toLowerCase();
        currentMode = label.includes("short") ? "short" : label.includes("long") ? "long" : "pomodoro";

        // Independence: Don't pause task if mode changes? 
        // Or keep sync? User says "Pomodoro timer remains independent".
        // I'll keep the active task if it exists.

        totalSeconds = MODES[currentMode];
        resetTimer();
    });
});

const goalInputContainer = document.getElementById("goalInputContainer");
const goalInput = document.getElementById("goalInput");
const goalMsg = document.getElementById("goalMsg");

if (setGoalBtn && goalInputContainer && goalInput) {
    setGoalBtn.addEventListener("click", () => {
        setGoalBtn.style.display = "none";
        goalInputContainer.style.display = "flex";
        goalInput.value = "";
        goalInput.focus();
        if (goalMsg) {
            goalMsg.classList.remove("visible");
            goalMsg.textContent = "";
        }
    });

    goalInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            validateAndSetGoal();
        } else if (e.key === "Escape") {
            resetGoalInput();
        } else {
            if (goalMsg) goalMsg.classList.remove("visible");
        }
    });

    goalInput.addEventListener("blur", () => {
        // Optional: delay to allow click on something else? 
        // For now, if we click away, we just reset.
        // But if user clicks "Enter" it triggers blur too? No.
        resetGoalInput();
    });
}

function resetGoalInput() {
    if (goalInputContainer) goalInputContainer.style.display = "none";
    if (setGoalBtn) setGoalBtn.style.display = "flex"; // flex to match original
}

function validateAndSetGoal() {
    const raw = goalInput.value.trim().toLowerCase();
    if (!raw) {
        resetGoalInput();
        return;
    }

    // Parsing strategy:
    // 1. match all valid tokens [number][optional space][optional unit]
    // 2. remove them from string. If anything remains (other than whitespace), it's invalid.

    // Regex: 
    // (\d+(\.\d+)?)   -> Number (group 1)
    // \s*             -> Optional space
    // (h|m)?          -> Optional unit (group 3)

    const tokenRegex = /(\d+(?:\.\d+)?)\s*(h|m)?/gi;

    // Check for garbage by removing valid tokens
    const garbageCheck = raw.replace(tokenRegex, "").trim();
    if (garbageCheck.length > 0) {
        showGoalError("Invalid format (e.g. 2h 30m)");
        return;
    }

    let totalMins = 0;
    let match;
    // Reset regex index needed? matchAll or exec in loop
    // matchAll is cleaner
    const matches = [...raw.matchAll(tokenRegex)];

    if (matches.length === 0) {
        showGoalError("Invalid format");
        return;
    }

    for (const m of matches) {
        const val = parseFloat(m[1]);
        const unit = m[2]; // group 2 (h|m) because group 1 is (\d+(?:\.\d+)?)

        if (unit === 'h') {
            totalMins += val * 60;
        } else {
            // 'm' or undefined (default to minutes)
            totalMins += val;
        }
    }

    if (totalMins <= 0) {
        showGoalError("Goal must be > 0");
        return;
    }

    DAILY_GOAL_MINUTES = Math.round(totalMins);
    updateLiveStats();
    resetGoalInput();
}

function showGoalError(msg) {
    if (goalMsg) {
        goalMsg.textContent = msg;
        goalMsg.classList.add("visible");
    }
    // Shake animation? 
    goalInput.classList.add("shake");
    setTimeout(() => goalInput.classList.remove("shake"), 300);
}

document.addEventListener("keydown", e => {
    if (e.code === "Space") {
        if (document.activeElement === taskInput || document.activeElement === goalInput) return;
        e.preventDefault();
        startBtn.click();
    }
});

/* =================================
   SETTINGS LOGIC
================================= */

function updateSettingsUI() {
    if (prefInputs.pomodoro) prefInputs.pomodoro.value = MODES.pomodoro / 60;
    if (prefInputs.short) prefInputs.short.value = MODES.short / 60;
    if (prefInputs.long) prefInputs.long.value = MODES.long / 60;
    if (prefInputs.goal) prefInputs.goal.value = DAILY_GOAL_MINUTES;
}

function saveSettings() {
    localStorage.setItem("pulseSettings", JSON.stringify({
        modes: MODES,
        dailyGoal: DAILY_GOAL_MINUTES
    }));
}

function handleSettingChange(mode, newValue) {
    if (isNaN(newValue) || newValue < 1) return;

    if (mode === 'goal') {
        DAILY_GOAL_MINUTES = Math.round(newValue);
        updateLiveStats();
    } else {
        MODES[mode] = Math.round(newValue) * 60;
        // If we're in the modified mode and NOT running, update the timer display
        if (currentMode === mode && !running) {
            totalSeconds = MODES[mode];
            resetTimer();
        }
    }
    saveSettings();
}

if (settingsBtn && settingsModal && closeSettings) {
    settingsBtn.addEventListener("click", () => {
        updateSettingsUI();
        settingsModal.classList.add("active");
    });

    closeSettings.addEventListener("click", () => {
        settingsModal.classList.remove("active");
    });

    settingsModal.addEventListener("click", (e) => {
        if (e.target === settingsModal) {
            settingsModal.classList.remove("active");
        }
    });

    // Close on Escape
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && settingsModal.classList.contains("active")) {
            settingsModal.classList.remove("active");
        }
    });
}

stepBtns.forEach(btn => {
    btn.addEventListener("click", () => {
        const mode = btn.dataset.mode;
        const delta = parseInt(btn.dataset.delta);
        const input = prefInputs[mode];
        const newVal = parseInt(input.value) + delta;
        if (newVal >= 1) {
            input.value = newVal;
            handleSettingChange(mode, newVal);
        }
    });
});

Object.keys(prefInputs).forEach(mode => {
    prefInputs[mode].addEventListener("change", () => {
        const newVal = parseInt(prefInputs[mode].value);
        if (newVal >= 1) {
            handleSettingChange(mode, newVal);
        } else {
            // Revert to current setting
            prefInputs[mode].value = MODES[mode] / 60;
        }
    });
});

/* =================================
   FULLSCREEN LOGIC
================================= */

function toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(err => {
            console.error(`Error attempting to enable full-screen mode: ${err.message}`);
        });
    } else {
        if (document.exitFullscreen) {
            document.exitFullscreen();
        }
    }
}

// Sync CSS class with native fullscreen state
document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) {
        document.body.classList.add('fullscreen-active');
    } else {
        document.body.classList.remove('fullscreen-active');
    }
});

if (fullscreenBtn) {
    fullscreenBtn.addEventListener("click", toggleFullscreen);
}

/* =================================
   INIT
================================= */

updateSettingsUI(); // Ensure inputs match loaded MODES
updateDisplay();
updateLiveStats();
