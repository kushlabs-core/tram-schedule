// ===== Utility =====
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

function todayISO() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

function formatDateUA(iso) {
  if (!iso) return "";
  const [y, m, day] = iso.split("-");
  return `${day}.${m}.${y}`;
}

function showToast(msg, ms = 2200) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), ms);
}

// ===== Storage =====
const STORAGE_KEY = "tram_schedules_v1";

function loadAll() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveAll(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function getDayData(date) {
  const all = loadAll();
  return all[date] || null;
}

function saveDayData(date, payload) {
  const all = loadAll();
  all[date] = payload;
  saveAll(all);
}

function deleteDayData(date) {
  const all = loadAll();
  delete all[date];
  saveAll(all);
}

// ===== State =====
let state = {
  date: todayISO(),
  route: 1,
  selectedRuns: [],
  direction: "forward", // forward | backward
  stopFilter: "",
  changes: ""
};

// ===== DOM refs =====
const dateInput = $("#date");
const routeSelect = $("#route");
const runsContainer = $("#runs");
const changesInput = $("#changes");
const scheduleBody = $("#schedule-body");
const scheduleHead = $("#schedule-head");
const scheduleTitle = $("#schedule-title");
const changesBox = $("#changes-box");
const changesText = $("#changes-text");
const savedList = $("#saved-list");
const stopFilterSelect = $("#stop-filter");
const printHeader = $("#print-header");

// ===== Init =====
function init() {
  dateInput.value = state.date;
  populateRoutes();
  renderRuns();
  loadDayIntoForm(state.date);
  renderSchedule();
  renderSavedList();
  bindEvents();
}

function populateRoutes() {
  routeSelect.innerHTML = "";
  Object.keys(ROUTES).forEach(id => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = ROUTES[id].name;
    routeSelect.appendChild(opt);
  });
  routeSelect.value = state.route;
}

function renderRuns() {
  const route = ROUTES[state.route];
  runsContainer.innerHTML = "";
  const runIds = Object.keys(route.runs).map(Number).sort((a, b) => a - b);

  // Keep previously selected if still valid, otherwise select all
  const validSelected = state.selectedRuns.filter(r => route.runs[r]);
  if (validSelected.length === 0) {
    state.selectedRuns = [...runIds];
  } else {
    state.selectedRuns = validSelected;
  }

  runIds.forEach(id => {
    const label = document.createElement("label");
    label.className = "run-check" + (state.selectedRuns.includes(id) ? " active" : "");
    label.innerHTML = `<input type="checkbox" value="${id}" ${state.selectedRuns.includes(id) ? "checked" : ""}> №${id}`;
    runsContainer.appendChild(label);
  });
}

function loadDayIntoForm(date) {
  const data = getDayData(date);
  if (data) {
    state.route = data.route || 1;
    state.selectedRuns = data.runs || [];
    state.changes = data.changes || "";
    routeSelect.value = state.route;
    changesInput.value = state.changes;
    renderRuns();
  } else {
    state.changes = "";
    changesInput.value = "";
    // default: all runs of current route
    const route = ROUTES[state.route];
    state.selectedRuns = Object.keys(route.runs).map(Number);
    renderRuns();
  }
}

// ===== Build merged schedule =====
function buildMergedTrips(direction) {
  const route = ROUTES[state.route];
  const trips = [];

  state.selectedRuns.forEach(runId => {
    const runData = route.runs[runId];
    if (!runData) return;
    const times = runData[direction] || [];
    times.forEach(row => {
      // Find first non-null time for sorting
      const firstTime = row.find(t => t != null);
      if (!firstTime) return;
      trips.push({
        runId,
        times: row,
        sortKey: firstTime
      });
    });
  });

  trips.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  return trips;
}

function renderSchedule() {
  const route = ROUTES[state.route];
  const dir = state.direction;
  const stops = dir === "forward" ? route.stopsForward : route.stopsBackward;
  const trips = buildMergedTrips(dir);

  // Header
  scheduleHead.innerHTML = "";
  const trh = document.createElement("tr");
  const thRun = document.createElement("th");
  thRun.textContent = "Вип.";
  trh.appendChild(thRun);
  stops.forEach(s => {
    const th = document.createElement("th");
    th.textContent = s;
    trh.appendChild(th);
  });
  scheduleHead.appendChild(trh);

  // Body
  scheduleBody.innerHTML = "";
  const filter = state.stopFilter;

  trips.forEach(trip => {
    // Optional stop filter: only show trip if it has time at that stop
    if (filter !== "") {
      const idx = stops.indexOf(filter);
      if (idx === -1 || trip.times[idx] == null) return;
    }

    const tr = document.createElement("tr");
    const tdRun = document.createElement("td");
    tdRun.innerHTML = `<span class="run-badge">${trip.runId}</span>`;
    tr.appendChild(tdRun);

    trip.times.forEach(t => {
      const td = document.createElement("td");
      if (t == null) {
        td.textContent = "—";
        td.className = "empty";
      } else {
        td.textContent = t;
      }
      tr.appendChild(td);
    });
    scheduleBody.appendChild(tr);
  });

  // Title
  const dirLabel = dir === "forward"
    ? `${stops[0]} → ${stops[stops.length - 1]}`
    : `${stops[0]} → ${stops[stops.length - 1]}`;
  scheduleTitle.textContent = `${route.name} · ${formatDateUA(state.date)} · ${dirLabel}`;

  // Print header
  printHeader.innerHTML = `<h2>${route.name}</h2><p>${formatDateUA(state.date)} · ${dirLabel}</p>`;

  // Changes box
  if (state.changes.trim()) {
    changesBox.classList.add("visible");
    changesText.textContent = state.changes;
  } else {
    changesBox.classList.remove("visible");
  }

  // Update stop filter options
  updateStopFilter(stops);
}

function updateStopFilter(stops) {
  const current = stopFilterSelect.value;
  stopFilterSelect.innerHTML = `<option value="">Усі зупинки</option>`;
  stops.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s;
    opt.textContent = s;
    stopFilterSelect.appendChild(opt);
  });
  if (stops.includes(current)) stopFilterSelect.value = current;
  else {
    stopFilterSelect.value = "";
    state.stopFilter = "";
  }
}

// ===== Saved list =====
function renderSavedList() {
  const all = loadAll();
  const dates = Object.keys(all).sort().reverse();
  savedList.innerHTML = "";

  if (dates.length === 0) {
    savedList.innerHTML = `<li class="empty-state">Ще немає збережених розкладів</li>`;
    return;
  }

  dates.forEach(date => {
    const d = all[date];
    const li = document.createElement("li");
    li.className = "saved-item";
    const routeName = ROUTES[d.route]?.name || `Маршрут ${d.route}`;
    const runsStr = (d.runs || []).map(r => "№" + r).join(", ");
    li.innerHTML = `
      <div class="info">
        <div class="date">${formatDateUA(date)}</div>
        <div class="meta">${routeName} · ${runsStr || "—"}</div>
      </div>
      <div class="btn-group" style="margin:0">
        <button class="btn btn-secondary btn-sm" data-load="${date}">Відкрити</button>
        <button class="btn btn-danger btn-sm" data-del="${date}">✕</button>
      </div>
    `;
    savedList.appendChild(li);
  });
}

// ===== Events =====
function bindEvents() {
  dateInput.addEventListener("change", () => {
    state.date = dateInput.value;
    loadDayIntoForm(state.date);
    renderSchedule();
  });

  routeSelect.addEventListener("change", () => {
    state.route = Number(routeSelect.value);
    state.selectedRuns = [];
    renderRuns();
    state.stopFilter = "";
    renderSchedule();
  });

  runsContainer.addEventListener("change", e => {
    if (e.target.type !== "checkbox") return;
    const id = Number(e.target.value);
    if (e.target.checked) {
      if (!state.selectedRuns.includes(id)) state.selectedRuns.push(id);
    } else {
      state.selectedRuns = state.selectedRuns.filter(r => r !== id);
    }
    state.selectedRuns.sort((a, b) => a - b);
    // Update visual
    e.target.closest(".run-check").classList.toggle("active", e.target.checked);
    renderSchedule();
  });

  changesInput.addEventListener("input", () => {
    state.changes = changesInput.value;
    if (state.changes.trim()) {
      changesBox.classList.add("visible");
      changesText.textContent = state.changes;
    } else {
      changesBox.classList.remove("visible");
    }
  });

  $$(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      $$(".tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      state.direction = tab.dataset.dir;
      state.stopFilter = "";
      renderSchedule();
    });
  });

  stopFilterSelect.addEventListener("change", () => {
    state.stopFilter = stopFilterSelect.value;
    renderSchedule();
  });

  $("#btn-save").addEventListener("click", () => {
    if (state.selectedRuns.length === 0) {
      showToast("Оберіть хоча б один випуск");
      return;
    }
    saveDayData(state.date, {
      route: state.route,
      runs: [...state.selectedRuns],
      changes: state.changes.trim()
    });
    renderSavedList();
    showToast("Розклад збережено ✓");
  });

  $("#btn-print").addEventListener("click", () => window.print());

  $("#btn-copy").addEventListener("click", copyScheduleText);

  $("#btn-export").addEventListener("click", () => {
    const data = loadAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tram-schedules-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("JSON експортовано");
  });

  $("#btn-import").addEventListener("click", () => $("#import-file").click());

  $("#import-file").addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const imported = JSON.parse(ev.target.result);
        if (typeof imported !== "object" || Array.isArray(imported)) throw new Error("Невірний формат");
        const current = loadAll();
        const merged = { ...current, ...imported };
        saveAll(merged);
        renderSavedList();
        showToast("Дані імпортовано ✓");
      } catch {
        showToast("Помилка імпорту JSON");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  savedList.addEventListener("click", e => {
    const loadBtn = e.target.closest("[data-load]");
    const delBtn = e.target.closest("[data-del]");
    if (loadBtn) {
      const date = loadBtn.dataset.load;
      state.date = date;
      dateInput.value = date;
      loadDayIntoForm(date);
      renderSchedule();
      showToast(`Відкрито ${formatDateUA(date)}`);
    }
    if (delBtn) {
      const date = delBtn.dataset.del;
      if (confirm(`Видалити розклад за ${formatDateUA(date)}?`)) {
        deleteDayData(date);
        renderSavedList();
        showToast("Видалено");
      }
    }
  });
}

function copyScheduleText() {
  const route = ROUTES[state.route];
  const dir = state.direction;
  const stops = dir === "forward" ? route.stopsForward : route.stopsBackward;
  const trips = buildMergedTrips(dir);

  let text = `${route.name}\n${formatDateUA(state.date)}\n`;
  text += dir === "forward"
    ? `${stops[0]} → ${stops[stops.length - 1]}\n`
    : `${stops[0]} → ${stops[stops.length - 1]}\n`;
  text += "—".repeat(40) + "\n";
  text += "Вип. | " + stops.join(" | ") + "\n";
  text += "—".repeat(40) + "\n";

  trips.forEach(trip => {
    if (state.stopFilter) {
      const idx = stops.indexOf(state.stopFilter);
      if (idx === -1 || trip.times[idx] == null) return;
    }
    const times = trip.times.map(t => t == null ? "—" : t).join(" | ");
    text += ` №${trip.runId}  | ${times}\n`;
  });

  if (state.changes.trim()) {
    text += "\nЗміни: " + state.changes.trim() + "\n";
  }

  navigator.clipboard.writeText(text).then(() => {
    showToast("Скопійовано в буфер обміну");
  }).catch(() => {
    // fallback
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast("Скопійовано");
  });
}

// Start
document.addEventListener("DOMContentLoaded", init);
