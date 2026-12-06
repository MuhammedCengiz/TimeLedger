(function (root) {
  "use strict";

  const Core = root.TimeTrackerCore;
  const SVG_NS = "http://www.w3.org/2000/svg";

  // Retro-modern high-contrast palette readable in both light and dark modes
  const PALETTE = [
    "#2a9d8f", // Retro Teal
    "#e08e45", // Warm Ochre
    "#3a6ea5", // Vintage Cobalt
    "#c8553d", // Terracotta
    "#6a994e", // Sage Green
    "#8e6c88", // Dusty Plum
    "#d4a33b", // Mustard Gold
    "#7f8c8d"  // Neutral Slate ("Other")
  ];

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        el.setAttribute(k, String(attrs[k]));
      }
    }
    return el;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function renderEmptyState(container, rangeLabel) {
    clearNode(container);
    const wrap = document.createElement("div");
    wrap.className = "empty-state";

    const icon = document.createElement("div");
    icon.className = "empty-icon";
    icon.textContent = "00:00";

    const title = document.createElement("div");
    title.className = "empty-title";
    title.textContent = "No activity recorded (" + rangeLabel + ")";

    const sub = document.createElement("div");
    sub.className = "empty-sub";
    sub.textContent =
      "Visit any http or https website in a regular window to start tracking.";

    wrap.appendChild(icon);
    wrap.appendChild(title);
    wrap.appendChild(sub);
    container.appendChild(wrap);
  }

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad)
    };
  }

  function describeDonutArc(cx, cy, outerR, innerR, startAngle, endAngle) {
    const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
    const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
    const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
    const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;

    return [
      "M", outerStart.x.toFixed(2), outerStart.y.toFixed(2),
      "A", outerR, outerR, 0, largeArc, 1, outerEnd.x.toFixed(2), outerEnd.y.toFixed(2),
      "L", innerEnd.x.toFixed(2), innerEnd.y.toFixed(2),
      "A", innerR, innerR, 0, largeArc, 0, innerStart.x.toFixed(2), innerStart.y.toFixed(2),
      "Z"
    ].join(" ");
  }

  /**
   * Renders the SVG Donut/Pie chart alongside an interactive top-sites legend.
   */
  function renderPieView(container, agg, rangeLabel) {
    if (!agg.sites.length || agg.totalSeconds <= 0) {
      renderEmptyState(container, rangeLabel);
      return;
    }

    clearNode(container);

    // Group into top 7 + Other if there are more than 8 entries
    const MAX_SLICES = 7;
    const slices = [];
    if (agg.sites.length <= MAX_SLICES + 1) {
      agg.sites.forEach(function (s, idx) {
        slices.push({
          domain: s.domain,
          seconds: s.seconds,
          percent: s.percent,
          color: PALETTE[idx % PALETTE.length]
        });
      });
    } else {
      let otherSec = 0;
      agg.sites.forEach(function (s, idx) {
        if (idx < MAX_SLICES) {
          slices.push({
            domain: s.domain,
            seconds: s.seconds,
            percent: s.percent,
            color: PALETTE[idx % (PALETTE.length - 1)]
          });
        } else {
          otherSec += s.seconds;
        }
      });
      if (otherSec > 0) {
        slices.push({
          domain: "Other (" + (agg.sites.length - MAX_SLICES) + ")",
          seconds: otherSec,
          percent: (otherSec / agg.totalSeconds) * 100,
          color: PALETTE[PALETTE.length - 1]
        });
      }
    }

    const layout = document.createElement("div");
    layout.className = "pie-layout";

    const stage = document.createElement("div");
    stage.className = "pie-stage";

    const svg = svgEl("svg", {
      class: "pie-svg",
      viewBox: "0 0 164 164",
      role: "img",
      "aria-label": "Website usage pie chart"
    });

    const cx = 82;
    const cy = 82;
    const outerR = 74;
    const innerR = 44;

    // Subtle outer retro border ring
    svg.appendChild(
      svgEl("circle", {
        cx: cx,
        cy: cy,
        r: outerR + 1,
        fill: "none",
        stroke: "var(--border-outer)",
        "stroke-width": 1
      })
    );

    const sliceNodes = [];
    let currentAngle = 0;

    slices.forEach(function (slice, idx) {
      const sweep = (slice.seconds / agg.totalSeconds) * 360;
      let node;

      if (slices.length === 1 || sweep >= 359.9) {
        // Full 360 donut ring rendered as two halves
        const d =
          describeDonutArc(cx, cy, outerR, innerR, 0, 180) +
          " " +
          describeDonutArc(cx, cy, outerR, innerR, 180, 360);
        node = svgEl("path", {
          d: d,
          fill: slice.color,
          class: "pie-slice"
        });
      } else {
        const endAngle = currentAngle + sweep;
        const drawEnd = Math.min(360, Math.max(currentAngle + 0.6, endAngle));
        node = svgEl("path", {
          d: describeDonutArc(cx, cy, outerR, innerR, currentAngle, drawEnd),
          fill: slice.color,
          stroke: "var(--bg-well)",
          "stroke-width": 1.2,
          class: "pie-slice"
        });
        currentAngle = endAngle;
      }

      const titleEl = svgEl("title");
      titleEl.textContent =
        slice.domain +
        ": " +
        Core.formatDuration(slice.seconds, "compact") +
        " (" +
        slice.percent.toFixed(1) +
        "%)";
      node.appendChild(titleEl);

      svg.appendChild(node);
      sliceNodes.push(node);
    });

    // Inner ring hairline
    svg.appendChild(
      svgEl("circle", {
        cx: cx,
        cy: cy,
        r: innerR,
        fill: "var(--bg-well)",
        stroke: "var(--hairline)",
        "stroke-width": 1
      })
    );

    // Center dynamic readout
    const centerLabel = svgEl("text", {
      x: cx,
      y: cy - 11,
      "text-anchor": "middle",
      class: "pie-center-label"
    });
    const centerValue = svgEl("text", {
      x: cx,
      y: cy + 6,
      "text-anchor": "middle",
      class: "pie-center-value"
    });
    const centerSub = svgEl("text", {
      x: cx,
      y: cy + 20,
      "text-anchor": "middle",
      class: "pie-center-sub"
    });

    svg.appendChild(centerLabel);
    svg.appendChild(centerValue);
    svg.appendChild(centerSub);
    stage.appendChild(svg);

    // Legend
    const legend = document.createElement("ul");
    legend.className = "pie-legend";
    const legendNodes = [];

    function resetCenter() {
      centerLabel.textContent = "TOTAL";
      centerValue.textContent = Core.formatDuration(agg.totalSeconds, "short");
      centerSub.textContent = agg.sites.length + (agg.sites.length === 1 ? " site" : " sites");
    }

    function setHighlight(activeIdx) {
      sliceNodes.forEach(function (el, i) {
        if (activeIdx === -1) {
          el.classList.remove("is-highlighted", "is-dimmed");
        } else if (i === activeIdx) {
          el.classList.add("is-highlighted");
          el.classList.remove("is-dimmed");
        } else {
          el.classList.remove("is-highlighted");
          el.classList.add("is-dimmed");
        }
      });

      legendNodes.forEach(function (el, i) {
        el.classList.toggle("is-highlighted", i === activeIdx);
      });

      if (activeIdx === -1) {
        resetCenter();
      } else {
        const s = slices[activeIdx];
        const shortName =
          s.domain.length > 13 ? s.domain.slice(0, 12) + "…" : s.domain;
        centerLabel.textContent = shortName;
        centerValue.textContent = s.percent.toFixed(1) + "%";
        centerSub.textContent = Core.formatDuration(s.seconds, "compact");
      }
    }

    slices.forEach(function (slice, idx) {
      const li = document.createElement("li");
      li.className = "legend-item";
      li.title =
        slice.domain +
        " — " +
        Core.formatDuration(slice.seconds, "hms") +
        " (" +
        slice.percent.toFixed(1) +
        "%)";

      const swatch = document.createElement("span");
      swatch.className = "legend-swatch";
      swatch.style.backgroundColor = slice.color;

      const domainEl = document.createElement("span");
      domainEl.className = "legend-domain truncate";
      domainEl.textContent = slice.domain;

      const metaEl = document.createElement("span");
      metaEl.className = "legend-meta mono";
      metaEl.textContent = Core.formatDuration(slice.seconds, "short");

      li.appendChild(swatch);
      li.appendChild(domainEl);
      li.appendChild(metaEl);

      li.addEventListener("mouseenter", function () {
        setHighlight(idx);
      });
      li.addEventListener("mouseleave", function () {
        setHighlight(-1);
      });

      sliceNodes[idx].addEventListener("mouseenter", function () {
        setHighlight(idx);
      });
      sliceNodes[idx].addEventListener("mouseleave", function () {
        setHighlight(-1);
      });

      legend.appendChild(li);
      legendNodes.push(li);
    });

    resetCenter();
    layout.appendChild(stage);
    layout.appendChild(legend);
    container.appendChild(layout);
  }

  /**
   * Renders a sortable, filterable retro data table.
   */
  function renderTableView(container, agg, rangeLabel, tableState, onStateChange) {
    if (!agg.sites.length || agg.totalSeconds <= 0) {
      renderEmptyState(container, rangeLabel);
      return;
    }

    clearNode(container);

    const controls = document.createElement("div");
    controls.className = "table-controls";

    const filterInput = document.createElement("input");
    filterInput.type = "search";
    filterInput.className = "retro-input";
    filterInput.placeholder = "Filter sites (e.g. github, mail)...";
    filterInput.value = tableState.filter || "";
    filterInput.setAttribute("aria-label", "Filter sites");

    const countSpan = document.createElement("span");
    countSpan.className = "table-count mono";

    controls.appendChild(filterInput);
    controls.appendChild(countSpan);

    const scroll = document.createElement("div");
    scroll.className = "table-scroll";

    const table = document.createElement("table");
    table.className = "data-table";

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    const columns = [
      { key: "domain", label: "Site", cls: "col-site" },
      { key: "seconds", label: "Time", cls: "col-time col-num" },
      { key: "percent", label: "Share", cls: "col-share col-num" }
    ];

    const headerCells = {};

    columns.forEach(function (col) {
      const th = document.createElement("th");
      th.className = col.cls;
      th.addEventListener("click", function () {
        if (tableState.sortBy === col.key) {
          tableState.sortDir = tableState.sortDir === "desc" ? "asc" : "desc";
        } else {
          tableState.sortBy = col.key;
          tableState.sortDir = col.key === "domain" ? "asc" : "desc";
        }
        updateRows();
        if (onStateChange) onStateChange();
      });
      headerRow.appendChild(th);
      headerCells[col.key] = th;
    });

    thead.appendChild(headerRow);
    const tbody = document.createElement("tbody");
    table.appendChild(thead);
    table.appendChild(tbody);
    scroll.appendChild(table);

    function updateHeaderLabels() {
      columns.forEach(function (col) {
        const indicator =
          tableState.sortBy === col.key
            ? tableState.sortDir === "asc"
              ? " ▲"
              : " ▼"
            : "";
        headerCells[col.key].textContent = col.label + indicator;
      });
    }

    function updateRows() {
      updateHeaderLabels();
      clearNode(tbody);

      const query = (tableState.filter || "").trim().toLowerCase();
      const filtered = query
        ? agg.sites.filter(function (s) {
            return s.domain.toLowerCase().includes(query);
          })
        : agg.sites.slice();

      const dir = tableState.sortDir === "asc" ? 1 : -1;
      filtered.sort(function (a, b) {
        if (tableState.sortBy === "domain") {
          return a.domain.localeCompare(b.domain) * dir;
        }
        const diff = a.seconds - b.seconds;
        if (diff !== 0) return diff * dir;
        return a.domain.localeCompare(b.domain);
      });

      countSpan.textContent = filtered.length + "/" + agg.sites.length;

      if (!filtered.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 3;
        td.style.textAlign = "center";
        td.style.color = "var(--fg-muted)";
        td.style.padding = "16px 6px";
        td.textContent = 'No sites match "' + tableState.filter + '"';
        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
      }

      filtered.forEach(function (site) {
        const tr = document.createElement("tr");

        const tdSite = document.createElement("td");
        tdSite.className = "truncate";
        tdSite.textContent = site.domain;
        tdSite.title = site.domain;

        const tdTime = document.createElement("td");
        tdTime.className = "col-num mono";
        tdTime.textContent = Core.formatDuration(site.seconds, "compact");
        tdTime.title = Core.formatDuration(site.seconds, "hms");

        const tdShare = document.createElement("td");
        tdShare.className = "col-num";

        const shareWrap = document.createElement("div");
        shareWrap.className = "share-cell";

        const track = document.createElement("div");
        track.className = "share-track";

        const fill = document.createElement("div");
        fill.className = "share-fill";
        fill.style.width = Math.max(site.percent > 0 ? 2 : 0, Math.min(100, site.percent)).toFixed(1) + "%";
        track.appendChild(fill);

        const pct = document.createElement("span");
        pct.className = "share-pct mono";
        pct.textContent =
          site.percent < 0.1 && site.percent > 0
            ? "<0.1%"
            : site.percent.toFixed(1) + "%";

        shareWrap.appendChild(track);
        shareWrap.appendChild(pct);
        tdShare.appendChild(shareWrap);

        tr.appendChild(tdSite);
        tr.appendChild(tdTime);
        tr.appendChild(tdShare);
        tbody.appendChild(tr);
      });
    }

    filterInput.addEventListener("input", function () {
      tableState.filter = filterInput.value;
      updateRows();
    });

    container.appendChild(controls);
    container.appendChild(scroll);
    updateRows();
  }

  /**
   * Renders a pure SVG activity bar chart (24 hours / 7 days / 30 days / 12 months).
   */
  function renderBarsView(container, agg, rangeLabel) {
    if (!agg.timeline.length || agg.totalSeconds <= 0) {
      renderEmptyState(container, rangeLabel);
      return;
    }

    clearNode(container);

    const wrap = document.createElement("div");
    wrap.className = "bars-wrap";

    let maxSec = 0;
    let peakItem = agg.timeline[0];
    agg.timeline.forEach(function (item) {
      if (item.seconds > maxSec) {
        maxSec = item.seconds;
        peakItem = item;
      }
    });

    const readout = document.createElement("div");
    readout.className = "bars-readout";

    const readoutLabel = document.createElement("span");
    readoutLabel.className = "bars-readout-label";

    const readoutVal = document.createElement("span");
    readoutVal.className = "bars-readout-val mono";

    function showDefaultReadout() {
      readoutLabel.textContent = "Peak: " + peakItem.fullLabel;
      readoutVal.textContent = Core.formatDuration(peakItem.seconds, "compact");
    }

    showDefaultReadout();
    readout.appendChild(readoutLabel);
    readout.appendChild(readoutVal);

    const W = 396;
    const H = 196;
    const padL = 38;
    const padR = 8;
    const padT = 12;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const svg = svgEl("svg", {
      class: "bars-svg",
      viewBox: "0 0 " + W + " " + H,
      role: "img",
      "aria-label": "Activity timeline bar chart"
    });

    // Horizontal dashed gridlines (0%, 50%, 100%)
    const levels = [0, 0.5, 1];
    levels.forEach(function (lvl) {
      const y = padT + plotH * (1 - lvl);
      svg.appendChild(
        svgEl("line", {
          x1: padL,
          y1: y.toFixed(1),
          x2: W - padR,
          y2: y.toFixed(1),
          class: lvl === 0 ? "axis-line" : "grid-line"
        })
      );
      const label = svgEl("text", {
        x: padL - 5,
        y: (y + 3).toFixed(1),
        "text-anchor": "end",
        class: "axis-text"
      });
      label.textContent =
        lvl === 0 ? "0" : Core.formatDuration(Math.round(maxSec * lvl), "short");
      svg.appendChild(label);
    });

    // Y axis line
    svg.appendChild(
      svgEl("line", {
        x1: padL,
        y1: padT,
        x2: padL,
        y2: padT + plotH,
        class: "axis-line"
      })
    );

    const n = agg.timeline.length;
    const step = plotW / n;
    const barW = Math.max(3, Math.min(26, step * 0.68));
    const labelEvery = n <= 12 ? 1 : n <= 24 ? 4 : 5;

    agg.timeline.forEach(function (bucket, idx) {
      const xCenter = padL + idx * step + step / 2;
      const barX = xCenter - barW / 2;
      const ratio = maxSec > 0 ? bucket.seconds / maxSec : 0;
      const barH = bucket.seconds > 0 ? Math.max(2, ratio * plotH) : 0;
      const barY = padT + plotH - barH;

      const rect = svgEl("rect", {
        x: barX.toFixed(1),
        y: barY.toFixed(1),
        width: barW.toFixed(1),
        height: barH.toFixed(1),
        class: "bar-rect"
      });

      // Invisible full-height hit target for effortless hover even on short bars
      const hit = svgEl("rect", {
        x: (padL + idx * step).toFixed(1),
        y: padT,
        width: step.toFixed(1),
        height: plotH,
        class: "bar-hit"
      });

      const titleEl = svgEl("title");
      titleEl.textContent =
        bucket.fullLabel + ": " + Core.formatDuration(bucket.seconds, "compact");
      hit.appendChild(titleEl);

      hit.addEventListener("mouseenter", function () {
        rect.classList.add("is-highlighted");
        readoutLabel.textContent = bucket.fullLabel;
        readoutVal.textContent = Core.formatDuration(bucket.seconds, "compact");
      });
      hit.addEventListener("mouseleave", function () {
        rect.classList.remove("is-highlighted");
        showDefaultReadout();
      });

      svg.appendChild(rect);
      svg.appendChild(hit);

      if (idx % labelEvery === 0 || idx === n - 1) {
        const tick = svgEl("text", {
          x: xCenter.toFixed(1),
          y: H - 7,
          "text-anchor": "middle",
          class: "axis-text"
        });
        tick.textContent = bucket.label;
        svg.appendChild(tick);
      }
    });

    wrap.appendChild(readout);
    wrap.appendChild(svg);
    container.appendChild(wrap);
  }

  root.TimeTrackerCharts = {
    renderPieView: renderPieView,
    renderTableView: renderTableView,
    renderBarsView: renderBarsView
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
