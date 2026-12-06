(function (root) {
  "use strict";

  const Core =
    typeof module !== "undefined" && module.exports
      ? require("../src/core.js")
      : root.TimeTrackerCore;

  const results = [];

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || "Assertion failed");
    }
  }

  function assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error(
        (message ? message + ": " : "") +
          "expected " +
          JSON.stringify(expected) +
          ", got " +
          JSON.stringify(actual)
      );
    }
  }

  function test(name, fn) {
    try {
      fn();
      results.push({ name: name, pass: true });
    } catch (err) {
      results.push({ name: name, pass: false, error: err.message });
    }
  }

  // 1. Domain extraction & exclusions
  test("extractDomain keeps subdomains separate and strips www.", function () {
    assertEqual(Core.extractDomain("https://www.youtube.com/watch?v=1"), "youtube.com");
    assertEqual(Core.extractDomain("https://music.youtube.com/"), "music.youtube.com");
    assertEqual(Core.extractDomain("https://mail.google.com/mail/u/0/"), "mail.google.com");
    assertEqual(Core.extractDomain("https://docs.google.com/document/d/1"), "docs.google.com");
    assertEqual(Core.extractDomain("http://GITHUB.COM/user/repo"), "github.com");
  });

  test("extractDomain excludes about:, moz-extension:, file:, and invalid URLs", function () {
    assertEqual(Core.extractDomain("about:debugging#/runtime/this-firefox"), null);
    assertEqual(Core.extractDomain("about:blank"), null);
    assertEqual(Core.extractDomain("moz-extension://abc-123/popup.html"), null);
    assertEqual(Core.extractDomain("file:///C:/Users/test/index.html"), null);
    assertEqual(Core.extractDomain("javascript:void(0)"), null);
    assertEqual(Core.extractDomain(""), null);
    assertEqual(Core.extractDomain(null), null);
  });

  // 2. Interval splitting across hour & midnight boundaries
  test("recordInterval splits across midnight and hour boundaries accurately", function () {
    const data = Core.createEmptyData();
    // 2026-12-05 23:45:00 -> 2026-12-06 01:15:00 (90 minutes = 5400 seconds)
    const start = new Date(2026, 11, 5, 23, 45, 0).getTime();
    const end = new Date(2026, 11, 6, 1, 15, 0).getTime();

    const recorded = Core.recordInterval(data, "github.com", start, end);
    assertEqual(recorded, 5400, "total recorded seconds");
    assertEqual(data.hourly["2026-12-05T23"]["github.com"], 900, "23:00 bucket");
    assertEqual(data.hourly["2026-12-06T00"]["github.com"], 3600, "00:00 bucket");
    assertEqual(data.hourly["2026-12-06T01"]["github.com"], 900, "01:00 bucket");
    assertEqual(data.daily["2026-12-05"]["github.com"], 900, "Dec 5 daily");
    assertEqual(data.daily["2026-12-06"]["github.com"], 4500, "Dec 6 daily");
  });

  test("recordInterval ignores invalid or sub-second intervals", function () {
    const data = Core.createEmptyData();
    const t = new Date(2026, 11, 6, 12, 0, 0).getTime();
    assertEqual(Core.recordInterval(data, "example.com", t, t), 0);
    assertEqual(Core.recordInterval(data, "example.com", t, t + 500), 0);
    assertEqual(Core.recordInterval(data, "example.com", t + 1000, t), 0);
    assertEqual(Object.keys(data.daily).length, 0);
  });

  // 3. Pruning stale buckets
  test("pruneData drops stale hourly (>48h) and daily (>366d) buckets", function () {
    const now = new Date(2026, 11, 6, 17, 0, 0).getTime();
    const data = {
      version: 1,
      hourly: {
        "2026-12-04T10": { "old.com": 120 },
        "2026-12-06T16": { "fresh.com": 300 },
        "2026-12-06T15": {}
      },
      daily: {
        "2025-11-01": { "ancient.com": 500 },
        "2026-12-06": { "fresh.com": 300 }
      }
    };

    const changed = Core.pruneData(data, now);
    assert(changed === true, "pruneData should report changes");
    assert(!data.hourly["2026-12-04T10"], "old hourly removed");
    assert(!data.hourly["2026-12-06T15"], "empty hourly removed");
    assertEqual(data.hourly["2026-12-06T16"]["fresh.com"], 300, "fresh hourly kept");
    assert(!data.daily["2025-11-01"], "old daily removed");
    assertEqual(data.daily["2026-12-06"]["fresh.com"], 300, "fresh daily kept");
  });

  // 4. Range aggregation (24h, 1w, 1m, 1y)
  test("aggregateRange computes 24h, 1w, 1m, 1y totals and timeline buckets", function () {
    const now = new Date(2026, 11, 6, 17, 30, 0).getTime();
    const data = Core.createEmptyData();

    // 2 hours ago (inside 24h, 1w, 1m, 1y)
    Core.recordInterval(
      data,
      "github.com",
      new Date(2026, 11, 6, 15, 0, 0).getTime(),
      new Date(2026, 11, 6, 16, 0, 0).getTime()
    );
    // 3 days ago (inside 1w, 1m, 1y; outside 24h)
    Core.recordInterval(
      data,
      "mail.google.com",
      new Date(2026, 11, 3, 10, 0, 0).getTime(),
      new Date(2026, 11, 3, 10, 30, 0).getTime()
    );
    // 20 days ago (inside 1m, 1y; outside 1w)
    Core.recordInterval(
      data,
      "docs.google.com",
      new Date(2026, 10, 16, 9, 0, 0).getTime(),
      new Date(2026, 10, 16, 9, 10, 0).getTime()
    );
    // 100 days ago (inside 1y only)
    Core.recordInterval(
      data,
      "developer.mozilla.org",
      new Date(2026, 7, 28, 14, 0, 0).getTime(),
      new Date(2026, 7, 28, 14, 5, 0).getTime()
    );

    const r24 = Core.aggregateRange(data, "24h", now);
    assertEqual(r24.totalSeconds, 3600, "24h total");
    assertEqual(r24.timeline.length, 24, "24h timeline buckets");
    assertEqual(r24.sites.length, 1);

    const r1w = Core.aggregateRange(data, "1w", now);
    assertEqual(r1w.totalSeconds, 5400, "1w total");
    assertEqual(r1w.timeline.length, 7, "1w timeline buckets");
    assertEqual(r1w.sites.length, 2);

    const r1m = Core.aggregateRange(data, "1m", now);
    assertEqual(r1m.totalSeconds, 6000, "1m total");
    assertEqual(r1m.timeline.length, 30, "1m timeline buckets");
    assertEqual(r1m.sites.length, 3);

    const r1y = Core.aggregateRange(data, "1y", now);
    assertEqual(r1y.totalSeconds, 6300, "1y total");
    assertEqual(r1y.timeline.length, 12, "1y timeline buckets");
    assertEqual(r1y.sites.length, 4);
  });

  // 5. Formatting & Exports
  test("formatDuration formats hms, compact, and short styles", function () {
    assertEqual(Core.formatDuration(3665, "hms"), "01:01:05");
    assertEqual(Core.formatDuration(3665, "compact"), "1h 01m");
    assertEqual(Core.formatDuration(125, "compact"), "2m 05s");
    assertEqual(Core.formatDuration(45, "compact"), "45s");
    assertEqual(Core.formatDuration(5400, "short"), "1.5h");
  });

  test("exportToCSV and exportToJSON generate valid range & all-history outputs", function () {
    const now = new Date(2026, 11, 6, 17, 0, 0).getTime();
    const data = Core.createEmptyData();
    Core.recordInterval(
      data,
      "github.com",
      new Date(2026, 11, 6, 16, 0, 0).getTime(),
      new Date(2026, 11, 6, 16, 30, 0).getTime()
    );

    const csvRange = Core.exportToCSV(data, "24h", "range", now);
    assert(csvRange.indexOf("rank,domain,seconds,formatted_time,percentage") === 0, "csv range header");
    assert(csvRange.indexOf("1,github.com,1800,00:30:00,100.00%") !== -1, "csv range row");

    const csvAll = Core.exportToCSV(data, "24h", "all", now);
    assert(csvAll.indexOf("date,domain,seconds,formatted_time") === 0, "csv all header");
    assert(csvAll.indexOf("2026-12-06,github.com,1800,00:30:00") !== -1, "csv all row");

    const jsonRange = JSON.parse(Core.exportToJSON(data, "24h", "range", now));
    assertEqual(jsonRange.range, "24h");
    assertEqual(jsonRange.totalSeconds, 1800);
    assertEqual(jsonRange.sites[0].domain, "github.com");

    const jsonAll = JSON.parse(Core.exportToJSON(data, "24h", "all", now));
    assertEqual(jsonAll.scope, "all");
    assertEqual(jsonAll.daily["2026-12-06"]["github.com"], 1800);

    // Formula neutralization in CSV
    assertEqual(Core.escapeCSVField("=SUM(A1)"), "'=SUM(A1)");
  });

  root.TimeTrackerTestResults = results;

  if (typeof module !== "undefined" && module.exports) {
    const failed = results.filter(function (r) {
      return !r.pass;
    });
    results.forEach(function (r) {
      console.log((r.pass ? "PASS" : "FAIL") + " - " + r.name + (r.error ? ": " + r.error : ""));
    });
    if (failed.length > 0) {
      process.exit(1);
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
