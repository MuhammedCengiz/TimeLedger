(function () {
  "use strict";

  const api = typeof browser !== "undefined" ? browser : chrome;
  const Core = globalThis.TimeTrackerCore;

  const ALARM_CHECKPOINT = "tt_checkpoint";
  const ALARM_PRUNE = "tt_prune";

  // Serialized async queue to eliminate storage read-modify-write races
  let queue = Promise.resolve();
  function enqueue(task) {
    const next = queue.then(task, task);
    queue = next.catch(function () {});
    return next;
  }

  async function loadSession() {
    const result = await api.storage.session.get(Core.SESSION_KEY);
    return result[Core.SESSION_KEY] || null;
  }

  async function saveSession(session) {
    if (session) {
      await api.storage.session.set({ [Core.SESSION_KEY]: session });
    } else {
      await api.storage.session.remove(Core.SESSION_KEY);
    }
  }

  async function loadData() {
    const result = await api.storage.local.get(Core.STORAGE_KEY);
    return Core.normalizeData(result[Core.STORAGE_KEY]);
  }

  async function saveData(data) {
    await api.storage.local.set({ [Core.STORAGE_KEY]: data });
  }

  /**
   * Commits elapsed whole seconds of the active session into storage.local.
   * If keepActive is true, advances startTime by the flushed seconds so sub-second
   * remainders are never lost across periodic checkpoints or popup syncs.
   */
  async function flushActiveSession(nowMs, keepActive) {
    const session = await loadSession();
    if (!session || !session.domain || !Number.isFinite(session.startTime)) {
      return { session: null, data: null };
    }

    const elapsedMs = nowMs - session.startTime;
    const wholeSeconds = Math.floor(elapsedMs / 1000);
    let data = null;

    if (wholeSeconds > 0) {
      data = await loadData();
      const effectiveEnd = session.startTime + wholeSeconds * 1000;
      Core.recordInterval(data, session.domain, session.startTime, effectiveEnd);
      await saveData(data);

      if (keepActive) {
        const updated = {
          domain: session.domain,
          startTime: effectiveEnd,
          tabId: session.tabId,
          windowId: session.windowId
        };
        await saveSession(updated);
        return { session: updated, data: data };
      }
    }

    if (!keepActive) {
      await saveSession(null);
      return { session: null, data: data };
    }

    return { session: session, data: data };
  }

  function buildSessionFromTab(tab, nowMs) {
    if (!tab || tab.incognito) {
      return null;
    }
    const domain = Core.extractDomain(tab.url);
    if (!domain) {
      return null;
    }
    return {
      domain: domain,
      startTime: nowMs,
      tabId: tab.id,
      windowId: tab.windowId
    };
  }

  async function transitionToTab(tab, nowMs) {
    const current = await loadSession();
    const next = buildSessionFromTab(tab, nowMs);

    // Same domain & same tab already being tracked: nothing to flush or rewrite
    if (
      current &&
      next &&
      current.domain === next.domain &&
      current.tabId === next.tabId &&
      current.windowId === next.windowId
    ) {
      return;
    }

    if (current) {
      await flushActiveSession(nowMs, false);
    }

    if (next) {
      await saveSession(next);
    }
  }

  async function syncFromActiveWindow(nowMs) {
    try {
      const win = await api.windows.getLastFocused({ populate: false });
      if (!win || !win.focused || win.incognito) {
        await flushActiveSession(nowMs, false);
        return;
      }
      const tabs = await api.tabs.query({ active: true, windowId: win.id });
      await transitionToTab(tabs[0] || null, nowMs);
    } catch (_) {
      await flushActiveSession(nowMs, false);
    }
  }

  async function ensureAlarms() {
    const existingCheckpoint = await api.alarms.get(ALARM_CHECKPOINT);
    if (!existingCheckpoint) {
      api.alarms.create(ALARM_CHECKPOINT, { periodInMinutes: 5 });
    }
    const existingPrune = await api.alarms.get(ALARM_PRUNE);
    if (!existingPrune) {
      api.alarms.create(ALARM_PRUNE, { periodInMinutes: 720 });
    }
  }

  async function runPrune(nowMs) {
    const data = await loadData();
    if (Core.pruneData(data, nowMs)) {
      await saveData(data);
    }
  }

  // --- Event Listeners (100% event-driven, zero polling) ---

  api.tabs.onActivated.addListener(function (activeInfo) {
    const now = Date.now();
    enqueue(async function () {
      try {
        const win = await api.windows.get(activeInfo.windowId);
        if (!win || !win.focused || win.incognito) {
          return;
        }
        const tab = await api.tabs.get(activeInfo.tabId);
        await transitionToTab(tab, now);
      } catch (_) {
        // Tab or window closed before query completed
      }
    });
  });

  api.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
    // Only react when URL changes on an active tab
    if (!changeInfo.url || !tab || !tab.active) {
      return;
    }
    const now = Date.now();
    enqueue(async function () {
      try {
        const win = await api.windows.get(tab.windowId);
        if (!win || !win.focused || win.incognito) {
          return;
        }
        await transitionToTab(tab, now);
      } catch (_) {
        // Ignore transient tab/window errors
      }
    });
  });

  api.tabs.onRemoved.addListener(function (tabId) {
    const now = Date.now();
    enqueue(async function () {
      const current = await loadSession();
      if (current && current.tabId === tabId) {
        await flushActiveSession(now, false);
      }
    });
  });

  api.windows.onFocusChanged.addListener(function (windowId) {
    const now = Date.now();
    enqueue(async function () {
      if (windowId === api.windows.WINDOW_ID_NONE) {
        // Browser lost OS focus: flush and pause so background/minimized windows
        // don't distort browsing time. (Note: no idle timeout while focused.)
        await flushActiveSession(now, false);
        return;
      }
      try {
        const win = await api.windows.get(windowId);
        if (!win || win.incognito) {
          await flushActiveSession(now, false);
          return;
        }
        const tabs = await api.tabs.query({ active: true, windowId: windowId });
        await transitionToTab(tabs[0] || null, now);
      } catch (_) {
        await flushActiveSession(now, false);
      }
    });
  });

  api.windows.onRemoved.addListener(function (windowId) {
    const now = Date.now();
    enqueue(async function () {
      const current = await loadSession();
      if (current && current.windowId === windowId) {
        await flushActiveSession(now, false);
      }
    });
  });

  api.alarms.onAlarm.addListener(function (alarm) {
    const now = Date.now();
    if (alarm.name === ALARM_CHECKPOINT) {
      enqueue(async function () {
        await flushActiveSession(now, true);
      });
    } else if (alarm.name === ALARM_PRUNE) {
      enqueue(async function () {
        await runPrune(now);
      });
    }
  });

  api.runtime.onInstalled.addListener(function () {
    const now = Date.now();
    enqueue(async function () {
      await ensureAlarms();
      await runPrune(now);
      await syncFromActiveWindow(now);
    });
  });

  api.runtime.onStartup.addListener(function () {
    const now = Date.now();
    enqueue(async function () {
      await ensureAlarms();
      await runPrune(now);
      await syncFromActiveWindow(now);
    });
  });

  api.runtime.onMessage.addListener(function (message) {
    if (!message || message.type !== "SYNC_AND_GET_DATA") {
      return undefined;
    }
    const now = Date.now();
    return enqueue(async function () {
      await ensureAlarms();
      const flushed = await flushActiveSession(now, true);
      let session = flushed.session;
      // If no session yet (e.g. first popup open right after temporary load), sync now
      if (!session) {
        await syncFromActiveWindow(now);
        session = await loadSession();
      }
      const data = flushed.data || (await loadData());
      return {
        data: data,
        activeSession: session,
        now: now
      };
    });
  });
})();
