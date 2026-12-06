(function (root) {
  "use strict";

  const STORAGE_KEY = "tt_data_v1";
  const SESSION_KEY = "tt_active_session_v1";
  const PREFS_KEY = "tt_prefs_v1";
  const MAX_HOURLY_HOURS = 48;
  const MAX_DAILY_DAYS = 366;

  const SHORT_MONTHS = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];
  const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function toLocalDateKey(date) {
    return (
      date.getFullYear() +
      "-" +
      pad2(date.getMonth() + 1) +
      "-" +
      pad2(date.getDate())
    );
  }

  function toLocalHourKey(date) {
    return toLocalDateKey(date) + "T" + pad2(date.getHours());
  }

  function toLocalMonthKey(date) {
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1);
  }

  /**
   * Extracts a normalized hostname from http/https URLs.
   * Subdomains (e.g. mail.google.com, docs.google.com) are preserved separately;
   * only a leading "www." prefix is stripped when another dot remains.
   * Non-http(s) URLs (about:, moz-extension:, file:, etc.) return null.
   */
  function extractDomain(urlString) {
    if (!urlString || typeof urlString !== "string") {
      return null;
    }
    let parsed;
    try {
      parsed = new URL(urlString);
    } catch (_) {
      return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    let host = (parsed.hostname || "").toLowerCase();
    if (!host) {
      return null;
    }
    if (host.startsWith("www.")) {
      const stripped = host.slice(4);
      if (stripped.includes(".")) {
        host = stripped;
      }
    }
    return host;
  }

  function createEmptyData() {
    return {
      version: 1,
      daily: {},
      hourly: {}
    };
  }

  function normalizeData(raw) {
    if (!raw || typeof raw !== "object") {
      return createEmptyData();
    }
    return {
      version: 1,
      daily: raw.daily && typeof raw.daily === "object" ? raw.daily : {},
      hourly: raw.hourly && typeof raw.hourly === "object" ? raw.hourly : {}
    };
  }

  /**
   * Splits an interval [startMs, endMs] across local hour boundaries and adds
   * integer seconds to both hourly and daily buckets with zero drift.
   * Returns total whole seconds recorded.
   */
  function recordInterval(data, domain, startMs, endMs) {
    if (
      !data ||
      !domain ||
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs) ||
      endMs <= startMs
    ) {
      return 0;
    }

    const totalMs = endMs - startMs;
    const targetSeconds = Math.floor(totalMs / 1000);
    if (targetSeconds <= 0) {
      return 0;
    }

    if (!data.hourly) data.hourly = {};
    if (!data.daily) data.daily = {};

    let cursor = startMs;
    const effectiveEnd = startMs + targetSeconds * 1000;
    let carryMs = 0;
    let recordedTotal = 0;

    while (cursor < effectiveEnd) {
      const d = new Date(cursor);
      let nextBoundary = new Date(
        d.getFullYear(),
        d.getMonth(),
        d.getDate(),
        d.getHours() + 1,
        0,
        0,
        0
      ).getTime();

      if (nextBoundary <= cursor) {
        nextBoundary = cursor + 3600000;
      }

      const sliceEnd = Math.min(effectiveEnd, nextBoundary);
      const sliceMs = sliceEnd - cursor + carryMs;
      const sliceSec = Math.floor(sliceMs / 1000);
      carryMs = sliceMs - sliceSec * 1000;

      if (sliceSec > 0) {
        const hourKey = toLocalHourKey(d);
        const dateKey = toLocalDateKey(d);

        if (!data.hourly[hourKey]) data.hourly[hourKey] = {};
        data.hourly[hourKey][domain] =
          (data.hourly[hourKey][domain] || 0) + sliceSec;

        if (!data.daily[dateKey]) data.daily[dateKey] = {};
        data.daily[dateKey][domain] =
          (data.daily[dateKey][domain] || 0) + sliceSec;

        recordedTotal += sliceSec;
      }

      cursor = sliceEnd;
    }

    return recordedTotal;
  }

  /**
   * Drops hourly buckets older than MAX_HOURLY_HOURS and daily buckets older
   * than MAX_DAILY_DAYS. Returns true if anything was pruned.
   */
  function pruneData(data, nowMs) {
    if (!data) return false;
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    let changed = false;

    const hourCutoffDate = new Date(now - MAX_HOURLY_HOURS * 3600 * 1000);
    const hourCutoffKey = toLocalHourKey(hourCutoffDate);

    if (data.hourly) {
      for (const key of Object.keys(data.hourly)) {
        const bucket = data.hourly[key];
        if (key < hourCutoffKey || !bucket || Object.keys(bucket).length === 0) {
          delete data.hourly[key];
          changed = true;
        }
      }
    }

    const nowDate = new Date(now);
    const dayCutoffDate = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() - MAX_DAILY_DAYS
    );
    const dayCutoffKey = toLocalDateKey(dayCutoffDate);

    if (data.daily) {
      for (const key of Object.keys(data.daily)) {
        const bucket = data.daily[key];
        if (key < dayCutoffKey || !bucket || Object.keys(bucket).length === 0) {
          delete data.daily[key];
          changed = true;
        }
      }
    }

    return changed;
  }

  function mergeBucketIntoTotals(totals, bucket) {
    if (!bucket) return 0;
    let bucketSum = 0;
    for (const domain of Object.keys(bucket)) {
      const sec = bucket[domain];
      if (sec > 0) {
        totals[domain] = (totals[domain] || 0) + sec;
        bucketSum += sec;
      }
    }
    return bucketSum;
  }

  /**
   * Aggregates tracked usage for "24h", "1w", "1m", or "1y".
   * Returns { range, totalSeconds, sites, timeline }.
   */
  function aggregateRange(rawData, rangeKey, nowMs) {
    const data = normalizeData(rawData);
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const nowDate = new Date(now);
    const totals = {};
    const timeline = [];
    let totalSeconds = 0;

    if (rangeKey === "24h") {
      // Last 24 local hours ending at the current hour
      const currentHourStart = new Date(
        nowDate.getFullYear(),
        nowDate.getMonth(),
        nowDate.getDate(),
        nowDate.getHours(),
        0,
        0,
        0
      );
      for (let i = 23; i >= 0; i--) {
        const d = new Date(currentHourStart.getTime() - i * 3600 * 1000);
        const key = toLocalHourKey(d);
        const bucketSec = mergeBucketIntoTotals(totals, data.hourly[key]);
        totalSeconds += bucketSec;
        const hh = pad2(d.getHours());
        timeline.push({
          key,
          label: hh,
          fullLabel: SHORT_MONTHS[d.getMonth()] + " " + d.getDate() + ", " + hh + ":00",
          seconds: bucketSec
        });
      }
    } else if (rangeKey === "1w" || rangeKey === "1m") {
      const numDays = rangeKey === "1w" ? 7 : 30;
      for (let i = numDays - 1; i >= 0; i--) {
        const d = new Date(
          nowDate.getFullYear(),
          nowDate.getMonth(),
          nowDate.getDate() - i
        );
        const key = toLocalDateKey(d);
        const bucketSec = mergeBucketIntoTotals(totals, data.daily[key]);
        totalSeconds += bucketSec;
        const label =
          rangeKey === "1w"
            ? SHORT_DAYS[d.getDay()]
            : String(d.getDate());
        timeline.push({
          key,
          label,
          fullLabel:
            SHORT_DAYS[d.getDay()] +
            ", " +
            SHORT_MONTHS[d.getMonth()] +
            " " +
            d.getDate(),
          seconds: bucketSec
        });
      }
    } else {
      // "1y": Last 365 days, timeline rolled up by the last 12 calendar months
      const monthSums = {};
      for (let i = 364; i >= 0; i--) {
        const d = new Date(
          nowDate.getFullYear(),
          nowDate.getMonth(),
          nowDate.getDate() - i
        );
        const key = toLocalDateKey(d);
        const bucketSec = mergeBucketIntoTotals(totals, data.daily[key]);
        totalSeconds += bucketSec;
        const mKey = toLocalMonthKey(d);
        monthSums[mKey] = (monthSums[mKey] || 0) + bucketSec;
      }

      for (let m = 11; m >= 0; m--) {
        const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - m, 1);
        const mKey = toLocalMonthKey(d);
        timeline.push({
          key: mKey,
          label: SHORT_MONTHS[d.getMonth()],
          fullLabel: SHORT_MONTHS[d.getMonth()] + " " + d.getFullYear(),
          seconds: monthSums[mKey] || 0
        });
      }
    }

    const sites = Object.keys(totals)
      .map(function (domain) {
        const seconds = totals[domain];
        return {
          domain: domain,
          seconds: seconds,
          percent: totalSeconds > 0 ? (seconds / totalSeconds) * 100 : 0
        };
      })
      .sort(function (a, b) {
        if (b.seconds !== a.seconds) return b.seconds - a.seconds;
        return a.domain.localeCompare(b.domain);
      });

    return {
      range: rangeKey,
      totalSeconds: totalSeconds,
      sites: sites,
      timeline: timeline
    };
  }

  function formatDuration(seconds, style) {
    const s = Math.max(0, Math.floor(seconds || 0));
    const hours = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;

    if (style === "hms") {
      return pad2(hours) + ":" + pad2(mins) + ":" + pad2(secs);
    }

    if (style === "short") {
      if (hours >= 10) return hours + "h";
      if (hours > 0) return (s / 3600).toFixed(1).replace(/\.0$/, "") + "h";
      if (mins > 0) return mins + "m";
      return secs + "s";
    }

    // default "compact"
    if (hours > 0) {
      return hours + "h " + pad2(mins) + "m";
    }
    if (mins > 0) {
      return mins + "m " + pad2(secs) + "s";
    }
    return secs + "s";
  }

  function escapeCSVField(value) {
    let str = String(value == null ? "" : value);
    // Neutralize formula injection in spreadsheet apps
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function exportToCSV(rawData, rangeKey, scope, nowMs) {
    const data = normalizeData(rawData);
    const lines = [];

    if (scope === "all") {
      lines.push("date,domain,seconds,formatted_time");
      const dates = Object.keys(data.daily).sort().reverse();
      for (const dateKey of dates) {
        const bucket = data.daily[dateKey];
        const domains = Object.keys(bucket).sort(function (a, b) {
          return (bucket[b] || 0) - (bucket[a] || 0) || a.localeCompare(b);
        });
        for (const domain of domains) {
          const sec = bucket[domain];
          if (sec > 0) {
            lines.push(
              [
                escapeCSVField(dateKey),
                escapeCSVField(domain),
                escapeCSVField(sec),
                escapeCSVField(formatDuration(sec, "hms"))
              ].join(",")
            );
          }
        }
      }
    } else {
      const agg = aggregateRange(data, rangeKey, nowMs);
      lines.push("rank,domain,seconds,formatted_time,percentage");
      agg.sites.forEach(function (site, idx) {
        lines.push(
          [
            escapeCSVField(idx + 1),
            escapeCSVField(site.domain),
            escapeCSVField(site.seconds),
            escapeCSVField(formatDuration(site.seconds, "hms")),
            escapeCSVField(site.percent.toFixed(2) + "%")
          ].join(",")
        );
      });
    }

    return lines.join("\r\n") + "\r\n";
  }

  function exportToJSON(rawData, rangeKey, scope, nowMs) {
    const data = normalizeData(rawData);
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();

    if (scope === "all") {
      return JSON.stringify(
        {
          exportedAt: new Date(now).toISOString(),
          scope: "all",
          version: data.version,
          daily: data.daily,
          hourly: data.hourly
        },
        null,
        2
      );
    }

    const agg = aggregateRange(data, rangeKey, now);
    return JSON.stringify(
      {
        exportedAt: new Date(now).toISOString(),
        scope: "range",
        range: agg.range,
        totalSeconds: agg.totalSeconds,
        totalFormatted: formatDuration(agg.totalSeconds, "hms"),
        siteCount: agg.sites.length,
        sites: agg.sites.map(function (s) {
          return {
            domain: s.domain,
            seconds: s.seconds,
            formatted: formatDuration(s.seconds, "hms"),
            percent: Number(s.percent.toFixed(2))
          };
        }),
        timeline: agg.timeline
      },
      null,
      2
    );
  }

  const TimeTrackerCore = {
    STORAGE_KEY: STORAGE_KEY,
    SESSION_KEY: SESSION_KEY,
    PREFS_KEY: PREFS_KEY,
    MAX_HOURLY_HOURS: MAX_HOURLY_HOURS,
    MAX_DAILY_DAYS: MAX_DAILY_DAYS,
    toLocalDateKey: toLocalDateKey,
    toLocalHourKey: toLocalHourKey,
    toLocalMonthKey: toLocalMonthKey,
    extractDomain: extractDomain,
    createEmptyData: createEmptyData,
    normalizeData: normalizeData,
    recordInterval: recordInterval,
    pruneData: pruneData,
    aggregateRange: aggregateRange,
    formatDuration: formatDuration,
    escapeCSVField: escapeCSVField,
    exportToCSV: exportToCSV,
    exportToJSON: exportToJSON
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = TimeTrackerCore;
  }
  root.TimeTrackerCore = TimeTrackerCore;
})(typeof globalThis !== "undefined" ? globalThis : this);
