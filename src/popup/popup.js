(function () {
  "use strict";

  const api = typeof browser !== "undefined" ? browser : chrome;
  const Core = globalThis.TimeTrackerCore;
  const Charts = globalThis.TimeTrackerCharts;

  const RANGE_LABELS = {
    "24h": "Last 24 hours",
    "1w": "Last 7 days",
    "1m": "Last 30 days",
    "1y": "Last 365 days"
  };

  const RANGE_SHORT = {
    "24h": "Last 24h",
    "1w": "Last 1w",
    "1m": "Last 1m",
    "1y": "Last 1y"
  };

  const state = {
    data: Core.createEmptyData(),
    activeSession: null,
    range: "24h",
    view: "pie",
    theme: "light",
    table: {
      sortBy: "seconds",
      sortDir: "desc",
      filter: ""
    }
  };

  // DOM References
  const htmlEl = document.documentElement;
  const statTotalEl = document.getElementById("stat-total");
  const statSitesEl = document.getElementById("stat-sites");
  const statTopEl = document.getElementById("stat-top");
  const viewportEl = document.getElementById("viewport");
  const statusLedEl = document.getElementById("status-led");
  const statusTextEl = document.getElementById("status-text");
  const statusRangeEl = document.getElementById("status-range");

  const themeToggleBtn = document.getElementById("theme-toggle");
  const themeIconEl = document.getElementById("theme-icon");
  const themeLabelEl = document.getElementById("theme-label");

  const exportOpenBtn = document.getElementById("export-open-btn");
  const exportModalEl = document.getElementById("export-modal");
  const exportCloseBtn = document.getElementById("export-close-btn");
  const exportCancelBtn = document.getElementById("export-cancel-btn");
  const exportCsvBtn = document.getElementById("export-csv-btn");
  const exportJsonBtn = document.getElementById("export-json-btn");
  const exportScopeRangeLabel = document.getElementById("export-scope-range-label");
  const toastEl = document.getElementById("toast");

  const rangeButtons = Array.from(document.querySelectorAll(".tab-btn"));
  const viewButtons = Array.from(document.querySelectorAll(".view-btn"));

  let toastTimer = null;

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2400);
  }

  function applyTheme(theme) {
    state.theme = theme === "dark" ? "dark" : "light";
    htmlEl.setAttribute("data-theme", state.theme);
    if (state.theme === "dark") {
      themeIconEl.textContent = "☀";
      themeLabelEl.textContent = "Light";
    } else {
      themeIconEl.textContent = "☾";
      themeLabelEl.textContent = "Dark";
    }
  }

  async function loadPreferences() {
    const prefersDark =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;

    if (!api || !api.storage || !api.storage.local) {
      applyTheme(prefersDark ? "dark" : "light");
      return;
    }

    try {
      const res = await api.storage.local.get(Core.PREFS_KEY);
      const prefs = res[Core.PREFS_KEY] || {};
      applyTheme(prefs.theme || (prefersDark ? "dark" : "light"));
      if (prefs.range && RANGE_LABELS[prefs.range]) {
        state.range = prefs.range;
      }
      if (prefs.view && ["pie", "table", "bars"].includes(prefs.view)) {
        state.view = prefs.view;
      }
    } catch (_) {
      applyTheme(prefersDark ? "dark" : "light");
    }
  }

  async function savePreferences() {
    if (!api || !api.storage || !api.storage.local) return;
    try {
      await api.storage.local.set({
        [Core.PREFS_KEY]: {
          theme: state.theme,
          range: state.range,
          view: state.view
        }
      });
    } catch (_) {
      // Ignore storage write errors
    }
  }

  function updateControlStates() {
    rangeButtons.forEach(function (btn) {
      const active = btn.dataset.range === state.range;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    viewButtons.forEach(function (btn) {
      const active = btn.dataset.view === state.view;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function render() {
    updateControlStates();

    const agg = Core.aggregateRange(state.data, state.range, Date.now());
    const rangeLabel = RANGE_LABELS[state.range];

    statTotalEl.textContent = Core.formatDuration(agg.totalSeconds, "hms");
    statSitesEl.textContent = String(agg.sites.length);

    if (agg.sites.length > 0) {
      statTopEl.textContent = agg.sites[0].domain;
      statTopEl.title =
        agg.sites[0].domain +
        " (" +
        Core.formatDuration(agg.sites[0].seconds, "compact") +
        ")";
    } else {
      statTopEl.textContent = "—";
      statTopEl.title = "No tracked sites";
    }

    statusRangeEl.textContent = RANGE_SHORT[state.range];

    if (state.activeSession && state.activeSession.domain) {
      statusLedEl.classList.add("is-on");
      statusTextEl.textContent = "Tracking: " + state.activeSession.domain;
      statusTextEl.title = "Tracking: " + state.activeSession.domain;
    } else {
      statusLedEl.classList.remove("is-on");
      statusTextEl.textContent = "Standby (excluded page)";
      statusTextEl.title = "Private windows and browser/local pages are not tracked";
    }

    if (state.view === "pie") {
      Charts.renderPieView(viewportEl, agg, rangeLabel);
    } else if (state.view === "table") {
      Charts.renderTableView(viewportEl, agg, rangeLabel, state.table);
    } else {
      Charts.renderBarsView(viewportEl, agg, rangeLabel);
    }
  }

  function openExportModal() {
    exportScopeRangeLabel.textContent =
      "Selected range (" +
      RANGE_LABELS[state.range] +
      " — " +
      state.range.toUpperCase() +
      ")";
    exportModalEl.hidden = false;
    exportCsvBtn.focus();
  }

  function closeExportModal() {
    exportModalEl.hidden = true;
  }

  function getSelectedExportScope() {
    const checked = document.querySelector('input[name="export-scope"]:checked');
    return checked && checked.value === "all" ? "all" : "range";
  }

  function triggerDownload(content, mimeType, filename) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 10000);
  }

  function performExport(format) {
    const now = Date.now();
    const scope = getSelectedExportScope();
    const dateStamp = Core.toLocalDateKey(new Date(now));
    const scopeSlug = scope === "all" ? "all" : state.range;
    const filename =
      "timetracker-" + scopeSlug + "-" + dateStamp + "." + format;

    if (format === "csv") {
      const csv = Core.exportToCSV(state.data, state.range, scope, now);
      triggerDownload(csv, "text/csv;charset=utf-8", filename);
    } else {
      const json = Core.exportToJSON(state.data, state.range, scope, now);
      triggerDownload(json, "application/json;charset=utf-8", filename);
    }

    closeExportModal();
    showToast("Exported " + filename);
  }

  async function loadLatestData() {
    if (!api || !api.runtime || !api.runtime.sendMessage) {
      return;
    }
    try {
      const response = await api.runtime.sendMessage({
        type: "SYNC_AND_GET_DATA"
      });
      if (response && response.data) {
        state.data = Core.normalizeData(response.data);
        state.activeSession = response.activeSession || null;
        return;
      }
    } catch (_) {
      // Fallback to direct storage read if background script is unavailable
    }

    try {
      const localRes = await api.storage.local.get(Core.STORAGE_KEY);
      state.data = Core.normalizeData(localRes[Core.STORAGE_KEY]);
      const sessRes = await api.storage.session.get(Core.SESSION_KEY);
      state.activeSession = sessRes[Core.SESSION_KEY] || null;
    } catch (_) {
      state.data = Core.createEmptyData();
      state.activeSession = null;
    }
  }

  // --- Wire Event Listeners ---

  rangeButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.range = btn.dataset.range;
      savePreferences();
      render();
    });
  });

  viewButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.view = btn.dataset.view;
      savePreferences();
      render();
    });
  });

  themeToggleBtn.addEventListener("click", function () {
    applyTheme(state.theme === "dark" ? "light" : "dark");
    savePreferences();
  });

  exportOpenBtn.addEventListener("click", openExportModal);
  exportCloseBtn.addEventListener("click", closeExportModal);
  exportCancelBtn.addEventListener("click", closeExportModal);

  exportModalEl.addEventListener("click", function (e) {
    if (e.target === exportModalEl) {
      closeExportModal();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !exportModalEl.hidden) {
      closeExportModal();
    }
  });

  exportCsvBtn.addEventListener("click", function () {
    performExport("csv");
  });

  exportJsonBtn.addEventListener("click", function () {
    performExport("json");
  });

  // Boot
  (async function init() {
    await loadPreferences();
    await loadLatestData();
    render();
  })();
})();
