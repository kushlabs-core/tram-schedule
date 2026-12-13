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

function showToast(msg, ms = 2800) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), ms);
}

// ===== Mode =====
const IS_EDIT = new URLSearchParams(location.search).has("edit");

// ===== Storage: one entry per date, with ALL routes =====
const STORAGE_KEY = "tram_schedules_v2";

function loadAll() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
  catch { return {}; }
}
function saveAll(data) { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }

function getDayPackage(date) {
  const all = loadAll();
  if (!all[date]) all[date] = { routes: {} };
  if (!all[date].routes) all[date].routes = {};
  return all[date];
}

function saveCurrentRouteToDay() {
  const all = loadAll();
  if (!all[state.date]) all[state.date] = { routes: {} };
  if (!all[state.date].routes) all[state.date].routes = {};
  all[state.date].routes[String(state.route)] = {
    runs: [...state.selectedRuns],
    changes: (state.changes || "").trim()
  };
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
  changes: ""
};

let published = null;

// ===== Build schedule =====
function buildMergedTrips(routeId, runIds, direction) {
  const route = ROUTES[routeId];
  if (!route) return [];
  const trips = [];
  (runIds || []).forEach(runId => {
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

function renderTable(headEl, bodyEl, routeId, runIds, direction) {
  const route = ROUTES[routeId];
  if (!route) {
    headEl.innerHTML = "";
    bodyEl.innerHTML = "";
    return [];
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

// ===================== GALLERY =====================
function initGallery() {
  const grid = $("#gallery-grid");
  const empty = $("#gallery-empty");
  if (!grid) return;

  const items = typeof GALLERY !== "undefined" ? GALLERY : [];
  if (!items.length) {
    empty.style.display = "block";
    return;
  }

  empty.style.display = "none";
  grid.innerHTML = "";

  items.forEach(item => {
    const card = document.createElement("article");
    card.className = "photo-card";
    card.innerHTML = `
      <div class="photo-thumb">
        <img src="${item.image}" alt="Трамвай №${item.number || ""}" loading="lazy">
        ${item.number ? `<span class="photo-badge">№${item.number}</span>` : ""}
      </div>
      <div class="photo-meta">
        <div><strong>Марка вагону:</strong> ${item.model || "—"}</div>
        <div><strong>Бортовий номер:</strong> ${item.number || "—"}</div>
        <div><strong>Маршрут:</strong> ${item.route || "—"}</div>
        <div><strong>Дата і час:</strong> ${item.datetime || "—"}</div>
        <div><strong>Випуск:</strong> ${item.run || "—"}</div>
        <div><strong>Зупинка:</strong> ${item.stop || "—"}</div>
      </div>
    `;

    card.querySelector(".photo-thumb").addEventListener("click", () => {
      openLightbox(item);
    });

    grid.appendChild(card);
  });

  const lb = $("#lightbox");
  const lbClose = $("#lightbox-close");
  if (lbClose) lbClose.addEventListener("click", () => lb.style.display = "none");
  if (lb) {
    lb.addEventListener("click", e => {
      if (e.target === lb) lb.style.display = "none";
    });
  }
}

function openLightbox(item) {
  const lb = $("#lightbox");
  const img = $("#lightbox-img");
  const cap = $("#lightbox-caption");
  if (!lb || !img || !cap) return;
  img.src = item.image;
  cap.innerHTML = `
    <strong>№${item.number || "—"}</strong> · ${item.route || "—"} · Випуск ${item.run || "—"}<br>
    ${item.stop || "—"} · ${item.datetime || "—"}
  `;
  lb.style.display = "flex";
}

// ===================== PUBLIC MODE =====================
async function initPublic() {
  $("#editor-view").style.display = "none";
  $("#public-view").style.display = "block";
  $("#header-subtitle").textContent = "Не офіційний розклад руху";

  // Main top tabs: Розклад / Галерея
  $$(".main-nav .nav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      $$(".main-nav .nav-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.section;
      $("#schedule-section").style.display = target === "schedule-section" ? "block" : "none";
      $("#gallery-section").style.display = target === "gallery-section" ? "block" : "none";
    });
  });

  initGallery();

  try {
    const res = await fetch("published.json?t=" + Date.now());
    if (!res.ok) throw new Error("no file");
    published = await res.json();
  } catch {
    published = null;
  }

  if (!published || !published.routes || !Object.keys(published.routes).length) {
    $("#pub-empty").style.display = "block";
    const card = $("#schedule-section .card.print-keep");
    if (card) card.style.display = "none";
    return;
  }

  $("#pub-date").textContent = formatDateUA(published.date);
  if (published.updatedAt) {
    $("#pub-updated").textContent = "Оновлено: " + formatDateTimeUA(published.updatedAt);
  }

  const routeTabs = $("#route-tabs");
  routeTabs.innerHTML = "";
  const routeIds = Object.keys(published.routes).map(Number).sort((a, b) => a - b);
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
    renderPublicSchedule();
  });

  $$("#public-view .tab").forEach(tab => {
    tab.addEventListener("click", () => {
      $$("#public-view .tab").forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      state.direction = tab.dataset.dir;
      renderPublicSchedule();
    });
  });

  $("#btn-print").addEventListener("click", () => window.print());
  $("#btn-copy").addEventListener("click", () => {
    copyText(state.route, state.selectedRuns, state.direction, state.date, state.changes);
  });

  renderPublicSchedule();
}

function renderPublicSchedule() {
  renderTable(
    $("#schedule-head"),
    $("#schedule-body"),
    state.route,
    state.selectedRuns,
    state.direction
  );

  const route = ROUTES[state.route];
  if (!route) return;
  const dirStops = state.direction === "forward" ? route.stopsForward : route.stopsBackward;
  const dirLabel = `${dirStops[0]} → ${dirStops[dirStops.length - 1]}`;
  $("#schedule-title").textContent = `${route.name} · ${dirLabel}`;
  $("#print-header").innerHTML = `<h2>${route.name}</h2><p>${formatDateUA(state.date)} · ${dirLabel}</p>`;

  if (state.changes && state.changes.trim()) {
    $("#changes-box").classList.add("visible");
    $("#changes-text").textContent = state.changes;
  } else {
    $("#changes-box").classList.remove("visible");
  }
}

// ===================== EDITOR MODE =====================
function initEditor() {
  $("#public-view").style.display = "none";
  $("#editor-view").style.display = "block";
  $("#header-subtitle").textContent = "Режим редагування";

  const base = location.origin + location.pathname;
  const pubHint = $("#public-url-hint");
  const editHint = $("#edit-url-hint");
  if (pubHint) pubHint.textContent = base;
  if (editHint) editHint.textContent = base + "?edit=1";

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

  loadPublishedIntoEditor().then(() => {
    loadDayIntoForm(state.date);
    renderEditorSchedule();
    renderSavedList();
    updatePublishSummary();
  });

  bindEditorEvents();
}

async function loadPublishedIntoEditor() {
  try {
    const res = await fetch("published.json?t=" + Date.now());
    if (!res.ok) return;
    const pub = await res.json();
    if (!pub || !pub.routes) return;
    const all = loadAll();
    const date = pub.date || state.date;
    if (!all[date] || !all[date].routes || !Object.keys(all[date].routes).length) {
      all[date] = { routes: {} };
      Object.keys(pub.routes).forEach(rid => {
        all[date].routes[rid] = {
          runs: pub.routes[rid].runs || [],
          changes: pub.routes[rid].changes || ""
        };
      });
      saveAll(all);
    }
    if (state.date === date) {
      const pkg = getDayPackage(state.date);
      Object.keys(pub.routes).forEach(rid => {
        if (!pkg.routes[rid]) {
          pkg.routes[rid] = {
            runs: pub.routes[rid].runs || [],
            changes: pub.routes[rid].changes || ""
          };
        }
      });
      const all2 = loadAll();
      all2[state.date] = pkg;
      saveAll(all2);
    }
  } catch { /* ignore */ }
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
  const pkg = getDayPackage(date);
  const routeKey = String(state.route);
  if (pkg.routes[routeKey]) {
    state.selectedRuns = pkg.routes[routeKey].runs || [];
    state.changes = pkg.routes[routeKey].changes || "";
  } else {
    state.selectedRuns = Object.keys(ROUTES[state.route].runs).map(Number);
    state.changes = "";
  }
  $("#route").value = state.route;
  $("#changes").value = state.changes;
  renderRuns();
}

function renderEditorSchedule() {
  renderTable(
    $("#schedule-head-edit"),
    $("#schedule-body-edit"),
    state.route,
    state.selectedRuns,
    state.direction
  );
  if (state.changes && state.changes.trim()) {
    $("#changes-box-edit").classList.add("visible");
    $("#changes-text-edit").textContent = state.changes;
  } else {
    $("#changes-box-edit").classList.remove("visible");
  }
  updatePublishSummary();
}

function updatePublishSummary() {
  const el = $("#publish-summary");
  if (!el) return;
  saveCurrentRouteToDay();
  const pkg = getDayPackage(state.date);
  const ids = Object.keys(pkg.routes).map(Number).sort((a, b) => a - b);
  if (!ids.length) {
    el.textContent = "Поки немає жодного маршруту для публікації.";
    return;
  }
  const parts = ids.map(id => {
    const r = pkg.routes[String(id)];
    const runs = (r.runs || []).map(n => "№" + n).join(", ");
    const ch = r.changes ? " (+зміни)" : "";
    return `${ROUTES[id]?.name || "№" + id}: ${runs || "—"}${ch}`;
  });
  el.innerHTML = `<strong>У файл потраплять усі маршрути на ${formatDateUA(state.date)}:</strong><br>` +
    parts.map(p => "• " + p).join("<br>");
}

function renderSavedList() {
  const all = loadAll();
  const dates = Object.keys(all).sort().reverse();
  const list = $("#saved-list");
  if (!list) return;
  list.innerHTML = "";
  if (!dates.length) {
    list.innerHTML = `<li class="empty-state">Ще немає збережених днів</li>`;
    return;
  }
  dates.forEach(date => {
    const pkg = all[date];
    const routeIds = Object.keys(pkg.routes || {}).map(Number).sort((a, b) => a - b);
    const meta = routeIds.map(id => ROUTES[id]?.name || "№" + id).join(", ") || "—";
    const li = document.createElement("li");
    li.className = "saved-item";
    li.innerHTML = `
      <div class="info">
        <div class="date">${formatDateUA(date)}</div>
        <div class="meta">${meta}</div>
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
    saveCurrentRouteToDay();
    state.date = $("#date").value;
    loadDayIntoForm(state.date);
    renderEditorSchedule();
    renderSavedList();
  });

  $("#route").addEventListener("change", () => {
    saveCurrentRouteToDay();
    state.route = Number($("#route").value);
    loadDayIntoForm(state.date);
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
    saveCurrentRouteToDay();
    renderEditorSchedule();
  });

  $("#changes").addEventListener("input", () => {
    state.changes = $("#changes").value;
    saveCurrentRouteToDay();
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

  $("#btn-publish").addEventListener("click", () => {
    saveCurrentRouteToDay();
    const pkg = getDayPackage(state.date);
    const routeKeys = Object.keys(pkg.routes || {});
    if (!routeKeys.length) {
      showToast("Немає жодного маршруту для публікації");
      return;
    }
    const hasAnyRuns = routeKeys.some(k => (pkg.routes[k].runs || []).length > 0);
    if (!hasAnyRuns) {
      showToast("Оберіть випуски хоча б на одному маршруті");
      return;
    }

    const payload = {
      date: state.date,
      updatedAt: new Date().toISOString(),
      routes: {}
    };
    routeKeys.forEach(k => {
      payload.routes[k] = {
        runs: pkg.routes[k].runs || [],
        changes: pkg.routes[k].changes || ""
      };
    });

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "published.json";
    a.click();
    URL.revokeObjectURL(a.href);

    const names = routeKeys.map(k => ROUTES[k]?.name || k).join(", ");
    showToast("Завантажено published.json (" + names + "). Залийте його в GitHub.");
  });

  $("#btn-print-edit").addEventListener("click", () => window.print());
  $("#btn-copy-edit").addEventListener("click", () => {
    copyText(state.route, state.selectedRuns, state.direction, state.date, state.changes);
  });

  const btnExport = $("#btn-export");
  if (btnExport) {
    btnExport.addEventListener("click", () => {
      saveCurrentRouteToDay();
      const data = loadAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `tram-backup-${todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast("Експортовано");
    });
  }

  const btnImport = $("#btn-import");
  if (btnImport) {
    btnImport.addEventListener("click", () => $("#import-file").click());
  }
  const importFile = $("#import-file");
  if (importFile) {
    importFile.addEventListener("change", e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const imported = JSON.parse(ev.target.result);
          if (typeof imported !== "object" || Array.isArray(imported)) throw new Error();
          saveAll({ ...loadAll(), ...imported });
          loadDayIntoForm(state.date);
          renderEditorSchedule();
          renderSavedList();
          showToast("Імпортовано ✓");
        } catch {
          showToast("Помилка імпорту");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });
  }

  const savedList = $("#saved-list");
  if (savedList) {
    savedList.addEventListener("click", e => {
      const loadBtn = e.target.closest("[data-load]");
      const delBtn = e.target.closest("[data-del]");
      if (loadBtn) {
        saveCurrentRouteToDay();
        const date = loadBtn.dataset.load;
        state.date = date;
        $("#date").value = date;
        const pkg = getDayPackage(date);
        const ids = Object.keys(pkg.routes || {}).map(Number).sort((a, b) => a - b);
        if (ids.length) state.route = ids[0];
        loadDayIntoForm(date);
        renderEditorSchedule();
        showToast("Відкрито " + formatDateUA(date));
      }
      if (delBtn) {
        const date = delBtn.dataset.del;
        if (confirm(`Видалити дані за ${formatDateUA(date)}?`)) {
          deleteDayData(date);
          renderSavedList();
          showToast("Видалено");
        }
      }
    });
  }
}

// ===== Start =====
document.addEventListener("DOMContentLoaded", () => {
  if (IS_EDIT) initEditor();
  else initPublic();
});
