// ===== Utility =====
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

function todayISO() {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

function formatDateUA(iso) {
  if (!iso) return "";
  const [y, m, day] = iso.split("-");
  return `${day}.${m}.${y}`;
}

function formatDateTimeUA(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("uk-UA", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

function showToast(msg, ms = 2500) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), ms);
}

// ===== Mode detection =====
const IS_EDIT = new URLSearchParams(location.search).has("edit");

// ===== Storage (editor only) =====
const STORAGE_KEY = "tram_schedules_v1";

function loadAll() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
  catch { return {}; }
}
function saveAll(data) { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function getDayData(date) { return loadAll()[date] || null; }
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
  direction: "forward",
  stopFilter: "",
  changes: ""
};

// Published data (loaded from published.json for public view)
let published = null; // { date, updatedAt, routes: { "1": { runs: [], changes: "" }, ... } }

// ===== Build merged trips from selected runs =====
function buildMergedTrips(routeId, runIds, direction) {
  const route = ROUTES[routeId];
  if (!route) return [];
  const trips = [];
  runIds.forEach(runId => {
    const runData = route.runs[runId];
    if (!runData) return;
    (runData[direction] || []).forEach(row => {
      const firstTime = row.find(t => t != null);
      if (!firstTime) return;
      trips.push({ runId, times: row, sortKey: firstTime });
    });
  });
  trips.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  return trips;
}

function renderTable(headEl, bodyEl, routeId, runIds, direction, stopFilter) {
  const route = ROUTES[routeId];
  if (!route) {
    headEl.innerHTML = "";
    bodyEl.innerHTML = "";
    return;
  }
  const stops = direction === "forward" ? route.stopsForward : route.stopsBackward;
  const trips = buildMergedTrips(routeId, runIds, direction);

  headEl.innerHTML = "";
  const trh = document.createElement("tr");
  const thRun = document.createElement("th");
  thRun.textContent = "Вип.";
  trh.appendChild(thRun);
  stops.forEach(s => {
    const th = document.createElement("th");
    th.textContent = s;
    trh.appendChild(th);
  });
  headEl.appendChild(trh);

  bodyEl.innerHTML = "";
  trips.forEach(trip => {
    if (stopFilter) {
      const idx = stops.indexOf(stopFilter);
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
    bodyEl.appendChild(tr);
  });
  return stops;
}

function copyText(routeId, runIds, direction, date, changes) {
  const route = ROUTES[routeId];
  if (!route) return;
  const stops = direction === "forward" ? route.stopsForward : route.stopsBackward;
  const trips = buildMergedTrips(routeId, runIds, direction);
  let text = `${route.name}\n${formatDateUA(date)}\n`;
  text += `${stops[0]} → ${stops[stops.length - 1]}\n`;
  text += "—".repeat(40) + "\n";
  text += "Вип. | " + stops.join(" | ") + "\n";
  text += "—".repeat(40) + "\n";
  trips.forEach(trip => {
    const times = trip.times.map(t => t == null ? "—" : t).join(" | ");
    text += ` №${trip.runId}  | ${times}\n`;
  });
  if (changes && changes.trim()) text += "\nЗміни: " + changes.trim() + "\n";
  navigator.clipboard.writeText(text).then(() => showToast("Скопійовано")).catch(() => {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast("Скопійовано");
  });
}

// ===================== PUBLIC MODE =====================
async function initPublic() {
  $("#editor-view").style.display = "none";
  $("#public-view").style.display = "block";
  $("#header-subtitle").textContent = "Офіційний розклад руху";

  try {
    const res = await fetch("published.json?t=" + Date.now());
    if (!res.ok) throw new Error("no file");
    published = await res.json();
  } catch {
    published = null;
  }

  if (!published || !published.routes) {
    $("#pub-empty").style.display = "block";
    $(".card.print-keep").style.display = "none";
    return;
  }

  $("#pub-date").textContent = formatDateUA(published.date);
  if (published.updatedAt) {
    $("#pub-updated").textContent = "Оновлено: " + formatDateTimeUA(published.updatedAt);
  }

  // Route tabs from published routes
  const routeTabs = $("#route-tabs");
  routeTabs.innerHTML = "";
  const routeIds = Object.keys(published.routes).map(Number).sort((a, b) => a - b);
  if (routeIds.length === 0) {
    $("#pub-empty").style.display = "block";
    return;
  }
  state.route = routeIds[0];
  state.selectedRuns = published.routes[state.route].runs || [];
  state.changes = published.routes[state.route].changes || "";
  state.date = published.date;

  routeIds.forEach(id => {
    const btn = document.createElement("button");
    btn.className = "route-tab" + (id === state.route ? " active" : "");
    btn.textContent = ROUTES[id]?.name || `Маршрут №${id}`;
    btn.dataset.route = id;
    routeTabs.appendChild(btn);
  });

  routeTabs.addEventListener("click", e => {
    const btn = e.target.closest(".route-tab");
    if (!btn) return;
    $$(".route-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.route = Number(btn.dataset.route);
    state.selectedRuns = published.routes[state.route].runs || [];
    state.changes = published.routes[state.route].changes || "";
    state.stopFilter = "";
    renderPublicSchedule();
  });

  // Direction tabs
  $$("#public-view .tab").forEach(tab => {
    tab.addEventListener("click", () => {
      $$("#public-view .tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      state.direction = tab.dataset.dir;
      state.stopFilter = "";
      renderPublicSchedule();
    });
  });

  $("#stop-filter").addEventListener("change", () => {
    state.stopFilter = $("#stop-filter").value;
    renderPublicSchedule();
  });

  $("#btn-print").addEventListener("click", () => window.print());
  $("#btn-copy").addEventListener("click", () => {
    copyText(state.route, state.selectedRuns, state.direction, state.date, state.changes);
  });

  renderPublicSchedule();
}

function renderPublicSchedule() {
  const stops = renderTable(
    $("#schedule-head"),
    $("#schedule-body"),
    state.route,
    state.selectedRuns,
    state.direction,
    state.stopFilter
  );

  const route = ROUTES[state.route];
  if (!route) return;
  const dirStops = state.direction === "forward" ? route.stopsForward : route.stopsBackward;
  const dirLabel = `${dirStops[0]} → ${dirStops[dirStops.length - 1]}`;
  $("#schedule-title").textContent = `${route.name} · ${dirLabel}`;
  $("#print-header").innerHTML = `<h2>${route.name}</h2><p>${formatDateUA(state.date)} · ${dirLabel}</p>`;

  if (state.changes.trim()) {
    $("#changes-box").classList.add("visible");
    $("#changes-text").textContent = state.changes;
  } else {
    $("#changes-box").classList.remove("visible");
  }

  // Update stop filter
  const sel = $("#stop-filter");
  const cur = sel.value;
  sel.innerHTML = `<option value="">Усі зупинки</option>`;
  (stops || []).forEach(s => {
    const opt = document.createElement("option");
    opt.value = s;
    opt.textContent = s;
    sel.appendChild(opt);
  });
  if ((stops || []).includes(cur)) sel.value = cur;
  else { sel.value = ""; state.stopFilter = ""; }
}

// ===================== EDITOR MODE =====================
function initEditor() {
  $("#public-view").style.display = "none";
  $("#editor-view").style.display = "block";
  $("#header-subtitle").textContent = "Режим редагування";

  // URL hints
  const base = location.origin + location.pathname;
  $("#public-url-hint").textContent = base;
  $("#edit-url-hint").textContent = base + "?edit=1";

  // Populate routes
  const routeSelect = $("#route");
  routeSelect.innerHTML = "";
  Object.keys(ROUTES).forEach(id => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = ROUTES[id].name;
    routeSelect.appendChild(opt);
  });

  $("#date").value = state.date;
  routeSelect.value = state.route;

  loadDayIntoForm(state.date);
  renderEditorSchedule();
  renderSavedList();
  bindEditorEvents();
}

function renderRuns() {
  const route = ROUTES[state.route];
  const container = $("#runs");
  container.innerHTML = "";
  const runIds = Object.keys(route.runs).map(Number).sort((a, b) => a - b);
  const valid = state.selectedRuns.filter(r => route.runs[r]);
  state.selectedRuns = valid.length ? valid : [...runIds];

  runIds.forEach(id => {
    const label = document.createElement("label");
    label.className = "run-check" + (state.selectedRuns.includes(id) ? " active" : "");
    label.innerHTML = `<input type="checkbox" value="${id}" ${state.selectedRuns.includes(id) ? "checked" : ""}> №${id}`;
    container.appendChild(label);
  });
}

function loadDayIntoForm(date) {
  const data = getDayData(date);
  if (data) {
    state.route = data.route || 1;
    state.selectedRuns = data.runs || [];
    state.changes = data.changes || "";
    $("#route").value = state.route;
    $("#changes").value = state.changes;
  } else {
    state.changes = "";
    $("#changes").value = "";
    state.selectedRuns = Object.keys(ROUTES[state.route].runs).map(Number);
  }
  renderRuns();
}

function renderEditorSchedule() {
  renderTable(
    $("#schedule-head-edit"),
    $("#schedule-body-edit"),
    state.route,
    state.selectedRuns,
    state.direction,
    ""
  );
  if (state.changes.trim()) {
    $("#changes-box-edit").classList.add("visible");
    $("#changes-text-edit").textContent = state.changes;
  } else {
    $("#changes-box-edit").classList.remove("visible");
  }
}

function renderSavedList() {
  const all = loadAll();
  const dates = Object.keys(all).sort().reverse();
  const list = $("#saved-list");
  list.innerHTML = "";
  if (!dates.length) {
    list.innerHTML = `<li class="empty-state">Ще немає збережених розкладів</li>`;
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
      </div>`;
    list.appendChild(li);
  });
}

function bindEditorEvents() {
  $("#date").addEventListener("change", () => {
    state.date = $("#date").value;
    loadDayIntoForm(state.date);
    renderEditorSchedule();
  });

  $("#route").addEventListener("change", () => {
    state.route = Number($("#route").value);
    state.selectedRuns = [];
    renderRuns();
    renderEditorSchedule();
  });

  $("#runs").addEventListener("change", e => {
    if (e.target.type !== "checkbox") return;
    const id = Number(e.target.value);
    if (e.target.checked) {
      if (!state.selectedRuns.includes(id)) state.selectedRuns.push(id);
    } else {
      state.selectedRuns = state.selectedRuns.filter(r => r !== id);
    }
    state.selectedRuns.sort((a, b) => a - b);
    e.target.closest(".run-check").classList.toggle("active", e.target.checked);
    renderEditorSchedule();
  });

  $("#changes").addEventListener("input", () => {
    state.changes = $("#changes").value;
    renderEditorSchedule();
  });

  $$("#editor-view .tab").forEach(tab => {
    tab.addEventListener("click", () => {
      $$("#editor-view .tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      state.direction = tab.dataset.dir;
      renderEditorSchedule();
    });
  });

  $("#btn-save").addEventListener("click", () => {
    if (!state.selectedRuns.length) {
      showToast("Оберіть хоча б один випуск");
      return;
    }
    saveDayData(state.date, {
      route: state.route,
      runs: [...state.selectedRuns],
      changes: state.changes.trim()
    });
    renderSavedList();
    showToast("Збережено локально ✓");
  });

  // PUBLISH — download published.json
  $("#btn-publish").addEventListener("click", () => {
    if (!state.selectedRuns.length) {
      showToast("Оберіть хоча б один випуск");
      return;
    }
    // Build published object: can include multiple routes from localStorage for the same date
    const all = loadAll();
    const dayData = all[state.date] || {};
    // Ensure current selection is included
    const routesPayload = {};
    // Collect all routes saved for this date + current
    // For simplicity: publish current route selection, and merge any other routes saved under same date structure
    // Better: store per-date multi-route in a richer structure. For now publish what's selected + any other days' routes for same date if stored as multi.
    // Simple approach: publish object with date and routes map. Current route from form. Other routes from local if user saved them with same date under multi-key.
    // We'll use structure: published = { date, updatedAt, routes: { "1": {runs, changes}, "2": {...} } }
    // To support multi-route publish: load all local entries for this date... but currently storage is one entry per date.
    // Upgrade: allow publishing current + keep previously published other routes for same date if present in published.json

    const payload = {
      date: state.date,
      updatedAt: new Date().toISOString(),
      routes: {
        [state.route]: {
          runs: [...state.selectedRuns],
          changes: state.changes.trim()
        }
      }
    };

    // Merge previously published routes for same date (so you can publish route 1, then route 2 without wiping)
    // Try to read existing published from a previous download isn't possible; instead merge from localStorage multi-route if we store richer.
    // Also try fetch current published.json to merge
    fetch("published.json?t=" + Date.now())
      .then(r => r.ok ? r.json() : null)
      .catch(() => null)
      .then(existing => {
        if (existing && existing.date === state.date && existing.routes) {
          payload.routes = { ...existing.routes, ...payload.routes };
        }
        downloadPublished(payload);
      });
  });

  function downloadPublished(payload) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "published.json";
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("Завантажено published.json — залийте його в репозиторій");
  }

  $("#btn-print-edit").addEventListener("click", () => window.print());
  $("#btn-copy-edit").addEventListener("click", () => {
    copyText(state.route, state.selectedRuns, state.direction, state.date, state.changes);
  });

  $("#btn-export").addEventListener("click", () => {
    const data = loadAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tram-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("Експортовано");
  });

  $("#btn-import").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const imported = JSON.parse(ev.target.result);
        if (typeof imported !== "object" || Array.isArray(imported)) throw new Error();
        saveAll({ ...loadAll(), ...imported });
        renderSavedList();
        showToast("Імпортовано ✓");
      } catch {
        showToast("Помилка імпорту");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  $("#saved-list").addEventListener("click", e => {
    const loadBtn = e.target.closest("[data-load]");
    const delBtn = e.target.closest("[data-del]");
    if (loadBtn) {
      const date = loadBtn.dataset.load;
      state.date = date;
      $("#date").value = date;
      loadDayIntoForm(date);
      renderEditorSchedule();
      showToast("Відкрито " + formatDateUA(date));
    }
    if (delBtn) {
      const date = delBtn.dataset.del;
      if (confirm(`Видалити ${formatDateUA(date)}?`)) {
        deleteDayData(date);
        renderSavedList();
        showToast("Видалено");
      }
    }
  });
}

// ===== Start =====
document.addEventListener("DOMContentLoaded", () => {
  if (IS_EDIT) initEditor();
  else initPublic();
});
