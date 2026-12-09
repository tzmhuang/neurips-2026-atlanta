(() => {
  "use strict";

  const D = window.NEURIPS_ATLANTA;
  if (!D) {
    document.body.innerHTML = "<p style='padding:24px'>Failed to load data.js</p>";
    return;
  }

  // ---- Storage keys ----
  const KEY_EVENTS = "neurips2026_atl_saved_events_v1";
  const KEY_POSTERS = "neurips2026_atl_saved_posters_v1";
  const KEY_THEME = "neurips2026_atl_theme_v1";

  // Also migrate any starred Dec 9 posters from earlier single-day version
  const LEGACY_POSTERS_KEY = "neurips2026_atlanta_dec9_saved_v1";

  function loadSet(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch (_) {
      return new Set();
    }
  }

  function saveSet(key, set) {
    try {
      localStorage.setItem(key, JSON.stringify([...set]));
    } catch (_) {}
  }

  const savedEvents = loadSet(KEY_EVENTS);
  const savedPosters = loadSet(KEY_POSTERS);
  if (savedPosters.size === 0) {
    const legacy = loadSet(LEGACY_POSTERS_KEY);
    if (legacy.size > 0) {
      legacy.forEach((id) => savedPosters.add(id));
      saveSet(KEY_POSTERS, savedPosters);
    }
  }

  // ---- Pre-index search haystacks ----
  const dayById = {};
  D.days.forEach((day) => { dayById[day.id] = day; });

  D.events.forEach((e) => {
    const talkText = (e.talks || []).map((t) => `${t.t} ${t.au} ${t.in}`).join(" ");
    e._hay = `${e.title} ${e.badge} ${e.kind} ${e.room} ${e.speakers || ""} ${e.day} ${talkText}`.toLowerCase();
  });

  D.posters.forEach((p) => {
    const sm = D.sessions[p.s];
    p._hay = `${p.t} ${p.b} #${p.b} ${p.au} ${p.in} ${D.cats[p.c]} ${p.sub} ${p.a} session ${p.s} ${sm.dayShort}`.toLowerCase();
  });

  // ---- Determine default day (EST) ----
  function getTodayEst() {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      return parts;
    } catch (_) {
      return "2026-12-09";
    }
  }

  function getNowMinutesEst() {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
      }).formatToParts(new Date());
      const h = Number(parts.find((p) => p.type === "hour").value);
      const m = Number(parts.find((p) => p.type === "minute").value);
      return (h % 24) * 60 + m;
    } catch (_) {
      return -1;
    }
  }

  const todayEst = getTodayEst();
  const defaultDay = dayById[todayEst] ? todayEst : "2026-12-09";

  // ---- App State ----
  const state = {
    tab: "calendar",         // "calendar" | "posters" | "plan" | "venue"
    query: "",
    day: defaultDay,         // "2026-12-09".."2026-12-13" | "all"
    calMode: "timeline",     // "timeline" | "agenda"
    eventKind: "all",        // "all" | "invited" | "oral" | "tutorial" | "poster_session" | "workshop" | "competition" | "affinity" | "social"
    showBreaks: false,

    posterSession: "all",    // "all" | 1..6
    posterCat: -1,           // -1 | 0..11
    posterAward: "all",      // "all" | "featured" | "oral" | "spotlight"
    posterSort: "board",     // "board" | "award" | "category" | "title"
    posterLimit: 50,
    catsOpen: window.innerWidth >= 640,
    mapOpen: false,
  };

  const $ = (id) => document.getElementById(id);

  // ---- Utilities ----
  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtTime(hhmm) {
    if (!hhmm) return "";
    const [hStr, mStr] = hhmm.split(":");
    const h = Number(hStr);
    const m = Number(mStr);
    const ap = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m === 0 ? `${h12} ${ap}` : `${h12}:${mStr} ${ap}`;
  }

  function fmtRange(s, e) {
    return `${fmtTime(s)} – ${fmtTime(e)}`;
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add("hidden"), 2400);
  }

  function kindColorVar(kind) {
    return `var(--c-${kind}, var(--primary))`;
  }

  function kindBgVar(kind) {
    return `var(--c-${kind}-bg, var(--primary-soft))`;
  }

  function getTokens() {
    return state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  }

  function matchesTokens(hay, tokens) {
    if (!tokens.length) return true;
    for (let i = 0; i < tokens.length; i++) {
      if (!hay.includes(tokens[i])) return false;
    }
    return true;
  }

  // ---- Theme ----
  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(KEY_THEME); } catch (_) {}
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    $("themeBtn").textContent = theme === "dark" ? "☀️" : "🌙";
    try { localStorage.setItem(KEY_THEME, theme); } catch (_) {}
  }

  $("themeBtn").addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  // ---- Toggle Save ----
  function toggleEventSave(evId, silent) {
    if (savedEvents.has(evId)) {
      savedEvents.delete(evId);
      if (!silent) showToast("Removed from My Plan");
    } else {
      savedEvents.add(evId);
      if (!silent) showToast("Saved to My Plan ★");
    }
    saveSet(KEY_EVENTS, savedEvents);
    updatePlanBadges();
  }

  function togglePosterSave(posterId, silent) {
    if (savedPosters.has(posterId)) {
      savedPosters.delete(posterId);
      if (!silent) showToast("Removed from Walking Route");
    } else {
      savedPosters.add(posterId);
      if (!silent) showToast("Added to Hall C1 Route ★");
    }
    saveSet(KEY_POSTERS, savedPosters);
    updatePlanBadges();
  }

  function updatePlanBadges() {
    const total = savedEvents.size + savedPosters.size;
    $("desktopPlanCount").textContent = total;
    const mb = $("mobilePlanBadge");
    mb.textContent = total;
    mb.classList.toggle("hidden", total === 0);
  }

  // ---- ICS Calendar Export ----
  function icsEscape(str) {
    return String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function toIcsLocal(dayStr, hhmm) {
    return dayStr.replace(/-/g, "") + "T" + hhmm.replace(":", "") + "00";
  }

  function downloadIcs(eventsList, filename) {
    if (!eventsList.length) {
      showToast("No events to export");
      return;
    }
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//NeurIPS 2026 Atlanta Guide//EN",
      "CALSCALE:GREGORIAN",
      "X-WR-CALNAME:NeurIPS 2026 Atlanta",
      "X-WR-TIMEZONE:America/New_York",
    ];
    const stamp = "20261208T230000Z";
    eventsList.forEach((e) => {
      const descParts = [];
      if (e.speakers) descParts.push(`Speakers/Organizers: ${e.speakers}`);
      if (e.talks && e.talks.length) {
        descParts.push("Talks:");
        e.talks.forEach((t) => descParts.push(`- ${fmtTime(t.start)}: ${t.t} (${t.au})`));
      }
      if (e.url) descParts.push(`Official page: ${e.url}`);
      lines.push(
        "BEGIN:VEVENT",
        `UID:${e.id}@neurips2026-atlanta`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=America/New_York:${toIcsLocal(e.day, e.start)}`,
        `DTEND;TZID=America/New_York:${toIcsLocal(e.day, e.end)}`,
        `SUMMARY:${icsEscape(`[${e.badge}] ${e.title}`)}`,
        `LOCATION:${icsEscape(`GWCC Building C — ${e.room}`)}`,
        `DESCRIPTION:${icsEscape(descParts.join("\n"))}`,
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "neurips-2026-atlanta.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Downloaded ${eventsList.length} event${eventsList.length === 1 ? "" : "s"} (.ics)`);
  }

  // ---- Tab Switching ----
  function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll(".tab-view").forEach((sec) => sec.classList.add("hidden"));
    $(`view-${tab}`).classList.remove("hidden");
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    renderCurrent();
  }

  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchTab(btn.dataset.tab);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  function jumpToPosterSession(sessionNum) {
    state.posterSession = sessionNum;
    state.posterCat = -1;
    state.posterAward = "all";
    state.posterLimit = 50;
    $("awardFilter").value = "all";
    closeModal();
    switchTab("posters");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---- Cross-tab Search Banner ----
  function renderCrossBanner() {
    const tokens = getTokens();
    const banner = $("crossBanner");
    if (!tokens.length) {
      banner.classList.add("hidden");
      return;
    }

    const evCount = D.events.filter((e) => e.kind !== "break" && matchesTokens(e._hay, tokens)).length;
    const poCount = D.posters.filter((p) => matchesTokens(p._hay, tokens)).length;

    if (state.tab === "calendar" && poCount > 0) {
      $("crossBannerText").innerHTML = `Found <strong>${poCount}</strong> matching poster${poCount === 1 ? "" : "s"} across Sessions 1–6`;
      $("crossBannerBtn").textContent = "View Posters →";
      $("crossBannerBtn").onclick = () => {
        state.posterSession = "all";
        state.posterLimit = 50;
        switchTab("posters");
      };
      banner.classList.remove("hidden");
    } else if (state.tab === "posters" && evCount > 0) {
      $("crossBannerText").innerHTML = `Found <strong>${evCount}</strong> matching schedule event${evCount === 1 ? "" : "s"} (talks, workshops, tutorials…)`;
      $("crossBannerBtn").textContent = "View Events →";
      $("crossBannerBtn").onclick = () => {
        state.day = "all";
        state.calMode = "agenda";
        switchTab("calendar");
      };
      banner.classList.remove("hidden");
    } else if ((state.tab === "plan" || state.tab === "venue") && (evCount > 0 || poCount > 0)) {
      $("crossBannerText").innerHTML = `Search matches: <strong>${evCount}</strong> events · <strong>${poCount}</strong> posters`;
      $("crossBannerBtn").textContent = poCount >= evCount ? "Posters →" : "Events →";
      $("crossBannerBtn").onclick = () => {
        if (poCount >= evCount) {
          state.posterSession = "all";
          switchTab("posters");
        } else {
          state.day = "all";
          state.calMode = "agenda";
          switchTab("calendar");
        }
      };
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
  }

  // ---- EVENT FILTERING ----
  const EVENT_KINDS = [
    { id: "all", label: "All Events" },
    { id: "invited", label: "Invited Talks" },
    { id: "oral", label: "Orals" },
    { id: "tutorial", label: "Tutorials" },
    { id: "poster_session", label: "Poster Sessions" },
    { id: "workshop", label: "Workshops" },
    { id: "competition", label: "Competitions" },
    { id: "affinity", label: "Affinity" },
    { id: "social", label: "Social & Receptions" },
  ];

  function getFilteredEvents(dayFilter) {
    const tokens = getTokens();
    return D.events.filter((e) => {
      if (dayFilter !== "all" && e.day !== dayFilter) return false;
      if (!state.showBreaks && e.kind === "break") return false;
      if (state.eventKind !== "all" && e.kind !== state.eventKind) return false;
      return matchesTokens(e._hay, tokens);
    });
  }

  // ---- CALENDAR / SCHEDULE RENDERING ----
  function renderCalendar() {
    const tokens = getTokens();

    // Day strip
    const dayCounts = {};
    D.days.forEach((d) => {
      dayCounts[d.id] = D.events.filter((e) =>
        e.day === d.id &&
        (state.showBreaks || e.kind !== "break") &&
        (state.eventKind === "all" || e.kind === state.eventKind) &&
        matchesTokens(e._hay, tokens)
      ).length;
    });
    const allDaysTotal = Object.values(dayCounts).reduce((a, b) => a + b, 0);

    const dayBtns = D.days.map((d) => `
      <button type="button" class="day-btn ${state.day === d.id ? "active" : ""}" data-day="${d.id}">
        <span class="day-name">${esc(d.short)}</span>
        <span class="day-sub">${dayCounts[d.id]} event${dayCounts[d.id] === 1 ? "" : "s"}</span>
      </button>
    `);
    dayBtns.push(`
      <button type="button" class="day-btn ${state.day === "all" ? "active" : ""}" data-day="all">
        <span class="day-name">All 5 Days</span>
        <span class="day-sub">${allDaysTotal} total</span>
      </button>
    `);
    $("dayStrip").innerHTML = dayBtns.join("");
    $("dayStrip").querySelectorAll(".day-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.day = btn.dataset.day;
        if (state.day === "all") state.calMode = "agenda";
        renderCalendar();
      });
    });

    // Update mode toggle buttons
    const effectiveMode = state.day === "all" ? "agenda" : state.calMode;
    document.querySelectorAll("[data-calmode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.calmode === effectiveMode);
    });
    $("showBreaksToggle").checked = state.showBreaks;

    // Event kind strip (with dynamic counts for current day & query)
    const baseDayEvents = D.events.filter((e) =>
      (state.day === "all" || e.day === state.day) &&
      e.kind !== "break" &&
      matchesTokens(e._hay, tokens)
    );
    const kindCounts = {};
    baseDayEvents.forEach((e) => { kindCounts[e.kind] = (kindCounts[e.kind] || 0) + 1; });

    $("eventKindStrip").innerHTML = EVENT_KINDS.map((k) => {
      const cnt = k.id === "all" ? baseDayEvents.length : (kindCounts[k.id] || 0);
      if (k.id !== "all" && cnt === 0 && state.eventKind !== k.id) return "";
      return `
        <button type="button" class="pill ${state.eventKind === k.id ? "active" : ""}" data-kind="${k.id}">
          ${esc(k.label)} <span class="count mono">${cnt}</span>
        </button>
      `;
    }).join("");
    $("eventKindStrip").querySelectorAll("[data-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.eventKind = state.eventKind === btn.dataset.kind && btn.dataset.kind !== "all" ? "all" : btn.dataset.kind;
        renderCalendar();
      });
    });

    const list = getFilteredEvents(state.day);
    $("calSummary").textContent = `${list.length} event${list.length === 1 ? "" : "s"}`;

    if (effectiveMode === "timeline") {
      $("timelineContainer").classList.remove("hidden");
      $("agendaContainer").classList.add("hidden");
      renderTimelineView(list);
    } else {
      $("timelineContainer").classList.add("hidden");
      $("agendaContainer").classList.remove("hidden");
      renderAgendaView(list);
    }
  }

  function packColumns(items) {
    // Greedy interval column packing with connected cluster widths
    const sorted = [...items].sort((a, b) => a.sm - b.sm || b.em - a.em);
    const clusters = [];
    let curCluster = [];
    let clusterEnd = -1;

    sorted.forEach((item) => {
      if (!curCluster.length || item.sm < clusterEnd) {
        curCluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.em);
      } else {
        clusters.push(curCluster);
        curCluster = [item];
        clusterEnd = item.em;
      }
    });
    if (curCluster.length) clusters.push(curCluster);

    const placed = [];
    clusters.forEach((cluster) => {
      const colEnds = [];
      const temp = [];
      cluster.forEach((item) => {
        let col = colEnds.findIndex((end) => end <= item.sm);
        if (col === -1) {
          col = colEnds.length;
          colEnds.push(item.em);
        } else {
          colEnds[col] = item.em;
        }
        temp.push({ item, col });
      });
      const totalCols = colEnds.length;
      temp.forEach((t) => placed.push({ item: t.item, col: t.col, totalCols }));
    });
    return placed;
  }

  function renderTimelineView(list) {
    const container = $("timelineContainer");
    const dayObj = dayById[state.day];
    if (!list.length) {
      container.innerHTML = `
        <div class="empty-box">
          <h3>No matching events on ${esc(dayObj.label)}</h3>
          <p>Try switching to <strong>All 5 Days</strong> or clearing your filter/search.</p>
        </div>
      `;
      return;
    }

    // Group >=3 simultaneous same-kind events (e.g., 13 Sat/Sun Workshops, 3 Wed Tutorials) so cards stay wide and readable on phones
    const sameSlotGroups = {};
    const regular = [];
    list.forEach((e) => {
      if (e.kind === "workshop" || e.kind === "tutorial") {
        const key = `${e.kind}|${e.sm}-${e.em}`;
        (sameSlotGroups[key] = sameSlotGroups[key] || []).push(e);
      } else {
        regular.push(e);
      }
    });

    const timelineItems = [...regular];
    Object.values(sameSlotGroups).forEach((grp) => {
      if (grp.length >= 3) {
        const kind = grp[0].kind;
        timelineItems.push({
          _isCluster: true,
          clusterKind: kind,
          clusterLabel: kind === "workshop"
            ? `${grp.length} Parallel Full-Day Workshops`
            : `${grp.length} Parallel Tutorials`,
          id: `cluster_${kind}_${grp[0].sm}`,
          sm: grp[0].sm,
          em: grp[0].em,
          start: grp[0].start,
          end: grp[0].end,
          items: grp,
        });
      } else {
        grp.forEach((w) => timelineItems.push(w));
      }
    });

    const minM = Math.min(...timelineItems.map((x) => x.sm));
    const maxM = Math.max(...timelineItems.map((x) => x.em));
    const startHour = Math.max(7, Math.floor(minM / 60));
    const endHour = Math.min(22, Math.ceil(maxM / 60));
    const pxPerHour = 84;
    const totalHeight = Math.max(460, (endHour - startHour) * pxPerHour);

    // Axis & grid lines
    let axisHtml = "";
    let gridLinesHtml = "";
    for (let h = startHour; h <= endHour; h++) {
      const top = (h - startHour) * pxPerHour;
      const ap = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 === 0 ? 12 : h % 12;
      axisHtml += `<div class="axis-hour mono" style="top:${top}px">${h12} ${ap}</div>`;
      gridLinesHtml += `<div class="grid-hour-line" style="top:${top}px"></div>`;
      if (h < endHour) {
        gridLinesHtml += `<div class="grid-half-line" style="top:${top + pxPerHour / 2}px"></div>`;
      }
    }

    // Current time line if viewing today
    let nowHtml = "";
    if (state.day === todayEst) {
      const nowM = getNowMinutesEst();
      if (nowM >= startHour * 60 && nowM <= endHour * 60) {
        const nowTop = ((nowM - startHour * 60) / 60) * pxPerHour;
        nowHtml = `<div class="now-line" style="top:${nowTop}px"></div>`;
      }
    }

    const placed = packColumns(timelineItems);
    const maxCols = placed.reduce((acc, p) => Math.max(acc, p.totalCols), 1);
    const minGridWidth = maxCols >= 3 ? maxCols * 165 : (maxCols === 2 && placed.some((p) => p.item._isCluster) ? 460 : 0);
    const swipeHint = minGridWidth > 340 ? " · Swipe sideways for parallel tracks" : "";

    const blocksHtml = placed.map(({ item, col, totalCols }) => {
      const top = ((item.sm - startHour * 60) / 60) * pxPerHour + 2;
      const rawH = ((item.em - item.sm) / 60) * pxPerHour - 4;
      const height = Math.max(38, rawH);

      // Give cluster lane wider share when paired with 1 side column (like Sat Competitions)
      let leftPct, widthPct;
      if (totalCols === 2 && placed.some((p) => p.item._isCluster && p.totalCols === 2 && p.item.sm < item.em && p.item.em > item.sm)) {
        if (item._isCluster) {
          leftPct = col === 0 ? 0.8 : 30.5;
          widthPct = 68.5;
        } else {
          leftPct = col === 0 ? 0.8 : 70.2;
          widthPct = 28.8;
        }
      } else {
        const gap = 0.8;
        widthPct = (100 - gap * (totalCols + 1)) / totalCols;
        leftPct = gap + col * (widthPct + gap);
      }

      if (item._isCluster) {
        const ck = item.clusterKind;
        const cards = item.items.map((w) => {
          const isSaved = savedEvents.has(w.id);
          return `
            <div class="ws-mini-card ${isSaved ? "is-saved" : ""}" data-open-event="${w.id}" style="background:${kindBgVar(ck)};">
              <div style="min-width:0;flex:1;">
                <div class="ws-mini-room mono" style="color:${kindColorVar(ck)};">${esc(w.room)}</div>
                <div class="ws-mini-title">${esc(w.title)}</div>
              </div>
              <button type="button" class="star-btn ${isSaved ? "saved" : ""}" data-star-event="${w.id}" style="width:28px;height:28px;font-size:13px;" title="Save event">
                ${isSaved ? "★" : "☆"}
              </button>
            </div>
          `;
        }).join("");

        return `
          <div class="ws-cluster" style="top:${top}px;height:${height}px;left:${leftPct}%;width:${widthPct}%;border-left-color:${kindColorVar(ck)};border-color:color-mix(in srgb, ${kindColorVar(ck)} 35%, transparent);border-left-width:3.5px;">
            <div class="ws-cluster-head">
              <span class="kind-badge kind-${ck}">${esc(item.clusterLabel)}</span>
              <span class="mono" style="font-size:11px;color:var(--text-muted);">${fmtRange(item.start, item.end)}</span>
            </div>
            <div class="ws-cluster-grid">${cards}</div>
          </div>
        `;
      }

      const isSaved = savedEvents.has(item.id);
      const compact = height < 56;
      return `
        <div class="cal-block ${isSaved ? "is-saved" : ""}" data-open-event="${item.id}"
          style="top:${top}px;height:${height}px;left:${leftPct}%;width:${widthPct}%;background:${kindBgVar(item.kind)};border-left-color:${kindColorVar(item.kind)};border-color:color-mix(in srgb, ${kindColorVar(item.kind)} 26%, transparent);border-left-width:3.5px;">
          <div class="cal-block-head" style="color:${kindColorVar(item.kind)}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(item.badge)}${isSaved ? " ★" : ""}</span>
            <span class="mono" style="flex-shrink:0;opacity:.85;">${esc(item.room)}</span>
          </div>
          <div class="cal-block-title" style="${compact ? "-webkit-line-clamp:1;" : ""}">${esc(item.title)}</div>
          ${!compact ? `<div class="cal-block-meta mono">${fmtRange(item.start, item.end)}${item.posterCount ? ` · ${item.posterCount} posters` : ""}${item.talks ? ` · ${item.talks.length} talks` : ""}</div>` : ""}
        </div>
      `;
    }).join("");

    container.innerHTML = `
      <div class="timeline-shell">
        <div class="timeline-day-header">
          <h2>${esc(dayObj.label)} · ${esc(dayObj.tag)}</h2>
          <span>Tap any block for details${swipeHint}</span>
        </div>
        <div class="timeline-canvas" style="height:${totalHeight + 24}px;padding-top:12px;">
          <div class="timeline-axis">${axisHtml}</div>
          <div class="timeline-grid" style="${minGridWidth ? `min-width:${minGridWidth}px;` : ""}">${gridLinesHtml}${nowHtml}${blocksHtml}</div>
        </div>
      </div>
    `;

    wireEventInteractions(container);
  }

  function renderEventCardHtml(e, showDayPrefix, conflict) {
    const isSaved = savedEvents.has(e.id);
    const dayLbl = showDayPrefix && dayById[e.day] ? `${dayById[e.day].short} · ` : "";

    let extraHtml = "";
    if (e.posterSession) {
      extraHtml = `
        <div class="event-inline-cta">
          <button type="button" class="btn-primary-sm" data-jump-session="${e.posterSession}">
            Browse ${e.posterCount} Posters in Session ${e.posterSession} →
          </button>
        </div>
      `;
    } else if (e.talks && e.talks.length) {
      extraHtml = `
        <div class="oral-mini-list">
          ${e.talks.map((t) => `
            <div class="oral-mini-item">
              <span class="oral-mini-time mono">${fmtTime(t.start)}</span>
              <span>${esc(t.t)}</span>
            </div>
          `).join("")}
        </div>
      `;
    }

    return `
      <article class="event-card" data-open-event="${e.id}" style="border-left-color:${kindColorVar(e.kind)};">
        <div class="event-card-top">
          <div style="min-width:0;flex:1;">
            <div class="event-meta-row">
              <span class="kind-badge kind-${e.kind}">${esc(e.badge)}</span>
              <span class="room-chip mono">${esc(e.room)}</span>
              <span class="time-chip mono">${esc(dayLbl)}${fmtRange(e.start, e.end)}</span>
              ${conflict ? `<span class="conflict-pill">⚠ Overlaps</span>` : ""}
            </div>
            <h3 class="event-title">${esc(e.title)}</h3>
            ${e.speakers ? `<p class="event-speakers">${esc(e.speakers)}</p>` : ""}
            ${extraHtml}
          </div>
          <button type="button" class="star-btn ${isSaved ? "saved" : ""}" data-star-event="${e.id}" title="${isSaved ? "Remove from My Plan" : "Save to My Plan"}">
            ${isSaved ? "★" : "☆"}
          </button>
        </div>
      </article>
    `;
  }

  function renderAgendaView(list) {
    const container = $("agendaContainer");
    if (!list.length) {
      container.innerHTML = `
        <div class="empty-box">
          <h3>No matching events</h3>
          <p>Try clearing your search or switching event filters.</p>
        </div>
      `;
      return;
    }

    // Group by Day + Start Time
    const groups = [];
    const map = {};
    list.forEach((e) => {
      const key = `${e.day}|${e.start}`;
      if (!map[key]) {
        map[key] = { day: e.day, start: e.start, items: [] };
        groups.push(map[key]);
      }
      map[key].items.push(e);
    });

    container.innerHTML = groups.map((g) => {
      const dayLabel = state.day === "all" && dayById[g.day] ? `${dayById[g.day].label} · ` : "";
      return `
        <div class="agenda-group">
          <div class="agenda-time-header">
            <span class="mono">${esc(dayLabel)}${fmtTime(g.start)} EST</span>
            <span>${g.items.length} item${g.items.length === 1 ? "" : "s"}</span>
          </div>
          <div class="event-cards">
            ${g.items.map((e) => renderEventCardHtml(e, false, false)).join("")}
          </div>
        </div>
      `;
    }).join("");

    wireEventInteractions(container);
  }

  function wireEventInteractions(root) {
    root.querySelectorAll("[data-star-event]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        toggleEventSave(btn.dataset.starEvent);
        renderCurrent();
      });
    });
    root.querySelectorAll("[data-jump-session]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        jumpToPosterSession(Number(btn.dataset.jumpSession));
      });
    });
    root.querySelectorAll("[data-open-event]").forEach((el) => {
      el.addEventListener("click", () => {
        openEventModal(el.dataset.openEvent);
      });
    });
  }

  // ---- EVENT DETAIL MODAL ----
  let activeModalEventId = null;

  function openEventModal(evId) {
    const e = D.events.find((x) => x.id === evId);
    if (!e) return;
    activeModalEventId = evId;

    const dayObj = dayById[e.day];
    const isSaved = savedEvents.has(e.id);

    $("modalBadges").innerHTML = `
      <span class="kind-badge kind-${e.kind}">${esc(e.badge)}</span>
      <span class="room-chip mono">${esc(e.room)}</span>
      <span class="time-chip mono">${esc(dayObj ? dayObj.label : e.day)} · ${fmtRange(e.start, e.end)} EST</span>
    `;
    $("modalTitle").textContent = e.title;

    let bodyHtml = "";
    if (e.speakers) {
      bodyHtml += `
        <div>
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-faint);margin-bottom:3px;">Speakers / Organizers</div>
          <div style="font-size:13.5px;color:var(--text);">${esc(e.speakers)}</div>
        </div>
      `;
    }

    if (e.talks && e.talks.length) {
      bodyHtml += `
        <div>
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-faint);margin-bottom:6px;">Scheduled Oral Talks (${e.talks.length})</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${e.talks.map((t) => `
              <div class="oral-detail-card">
                <div class="mono" style="font-size:11.5px;font-weight:700;color:var(--c-oral);margin-bottom:3px;">${fmtRange(t.start, t.end)} EST</div>
                <div style="font-size:13.5px;font-weight:650;margin-bottom:3px;">${esc(t.t)}</div>
                <div style="font-size:12px;color:var(--text-muted);margin-bottom:5px;">${esc(t.au)}${t.in ? ` · ${esc(t.in)}` : ""}</div>
                <div style="display:flex;gap:12px;font-size:12px;font-weight:600;">
                  <a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">NeurIPS Page ↗</a>
                  ${t.or ? `<a href="https://openreview.net/forum?id=${encodeURIComponent(t.or)}" target="_blank" rel="noopener noreferrer">OpenReview ↗</a>` : ""}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    if (e.posterSession) {
      const sPosters = D.posters.filter((p) => p.s === e.posterSession);
      const orals = sPosters.filter((p) => p.a === "oral").length;
      const spots = sPosters.filter((p) => p.a === "spotlight").length;
      const catCounts = {};
      sPosters.forEach((p) => { catCounts[p.c] = (catCounts[p.c] || 0) + 1; });
      const topCats = Object.entries(catCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);

      bodyHtml += `
        <div style="padding:11px 12px;border-radius:10px;background:var(--bg);border:1px solid var(--border-subtle);">
          <div style="font-size:13px;font-weight:650;margin-bottom:4px;">${sPosters.length} Posters in Hall C1 (${orals} Orals · ${spots} Spotlights)</div>
          <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">
            ${topCats.map(([ci, cnt]) => `<span class="room-chip">${esc(D.cats[ci])} (${cnt})</span>`).join("")}
          </div>
        </div>
      `;
    }

    bodyHtml += `
      <div class="modal-actions">
        ${e.posterSession ? `<button type="button" class="btn-primary-sm" id="modalJumpPosters">📌 Browse ${e.posterCount} Posters →</button>` : ""}
        <button type="button" class="${isSaved ? "btn-secondary-sm" : "btn-primary-sm"}" id="modalStarBtn">
          ${isSaved ? "★ Saved in My Plan" : "☆ Save to My Plan"}
        </button>
        <button type="button" class="btn-secondary-sm" id="modalIcsBtn">📅 Add to Calendar (.ics)</button>
        <a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer" class="btn-secondary-sm" style="text-decoration:none;">NeurIPS Official ↗</a>
        ${e.or ? `<a href="${esc(e.or)}" target="_blank" rel="noopener noreferrer" class="btn-secondary-sm" style="text-decoration:none;">OpenReview ↗</a>` : ""}
      </div>
    `;

    $("modalBody").innerHTML = bodyHtml;
    $("detailModal").classList.remove("hidden");

    const jumpBtn = $("modalJumpPosters");
    if (jumpBtn) jumpBtn.addEventListener("click", () => jumpToPosterSession(e.posterSession));
    $("modalStarBtn").addEventListener("click", () => {
      toggleEventSave(e.id);
      openEventModal(e.id);
      renderCurrent();
    });
    $("modalIcsBtn").addEventListener("click", () => {
      const slug = e.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
      downloadIcs([e], `neurips2026-${slug}.ics`);
    });
  }

  function closeModal() {
    $("detailModal").classList.add("hidden");
    activeModalEventId = null;
  }

  $("closeModalBtn").addEventListener("click", closeModal);
  $("detailModal").addEventListener("click", (ev) => {
    if (ev.target === $("detailModal")) closeModal();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && activeModalEventId) closeModal();
  });

  // ---- POSTERS RENDERING (ALL 1,778) ----
  function awardRank(a) {
    return a === "oral" ? 0 : a === "spotlight" ? 1 : 2;
  }

  function renderPosters() {
    const tokens = getTokens();

    // Session pills with dynamic counts matching query + award
    const sessionMatches = {};
    let allSessMatch = 0;
    D.posters.forEach((p) => {
      if (state.posterAward === "featured" && p.a === "poster") return;
      if (state.posterAward === "oral" && p.a !== "oral") return;
      if (state.posterAward === "spotlight" && p.a !== "spotlight") return;
      if (!matchesTokens(p._hay, tokens)) return;
      sessionMatches[p.s] = (sessionMatches[p.s] || 0) + 1;
      allSessMatch++;
    });

    const sPills = [
      `<button type="button" class="pill ${state.posterSession === "all" ? "active" : ""}" data-psess="all">All Sessions <span class="count mono">${allSessMatch}</span></button>`
    ];
    for (let s = 1; s <= 6; s++) {
      const m = D.sessions[s];
      const cnt = sessionMatches[s] || 0;
      sPills.push(
        `<button type="button" class="pill ${state.posterSession === s ? "active" : ""}" data-psess="${s}">${esc(m.short)} <span class="count mono">${cnt}</span></button>`
      );
    }
    $("sessionStrip").innerHTML = sPills.join("");
    $("sessionStrip").querySelectorAll("[data-psess]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.posterSession = btn.dataset.psess === "all" ? "all" : Number(btn.dataset.psess);
        state.posterLimit = 50;
        renderPosters();
      });
    });

    // Filter before category for dynamic category counts
    const preCat = D.posters.filter((p) => {
      if (state.posterSession !== "all" && p.s !== state.posterSession) return false;
      if (state.posterAward === "featured" && p.a === "poster") return false;
      if (state.posterAward === "oral" && p.a !== "oral") return false;
      if (state.posterAward === "spotlight" && p.a !== "spotlight") return false;
      return matchesTokens(p._hay, tokens);
    });

    // Category drawer visibility
    $("catDrawer").classList.toggle("hidden", !state.catsOpen);
    $("toggleCatsBtn").textContent = state.posterCat >= 0
      ? `Topics (1 active)`
      : (state.catsOpen ? "Hide Topics" : "Topics (12)");
    $("posterMapDrawer").classList.toggle("hidden", !state.mapOpen);

    // Render category chips
    const catCounts = new Array(D.cats.length).fill(0);
    preCat.forEach((p) => { catCounts[p.c]++; });
    const chips = [
      `<button type="button" class="cat-chip ${state.posterCat === -1 ? "active" : ""}" data-pcat="-1">All Topics <span class="mono" style="opacity:.75;">${preCat.length}</span></button>`
    ];
    D.cats.forEach((name, idx) => {
      const cnt = catCounts[idx];
      const act = state.posterCat === idx;
      chips.push(
        `<button type="button" class="cat-chip ${act ? "active" : ""} ${cnt === 0 && !act ? "dim" : ""}" data-pcat="${idx}">${esc(name)} <span class="mono" style="opacity:.75;">${cnt}</span></button>`
      );
    });
    $("catChips").innerHTML = chips.join("");
    $("catChips").querySelectorAll("[data-pcat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.pcat);
        state.posterCat = state.posterCat === val ? -1 : val;
        state.posterLimit = 50;
        renderPosters();
      });
    });

    const hasFilters = state.posterCat !== -1 || state.posterAward !== "all" || state.posterSession !== "all";
    $("resetPosterFiltersBtn").classList.toggle("hidden", !hasFilters);

    // Final filtered & sorted list
    let list = state.posterCat === -1 ? preCat : preCat.filter((p) => p.c === state.posterCat);
    list = [...list].sort((a, b) => {
      if (state.posterSort === "board") return a.s - b.s || a.bn - b.bn || a.t.localeCompare(b.t);
      if (state.posterSort === "award") return awardRank(a.a) - awardRank(b.a) || a.s - b.s || a.bn - b.bn;
      if (state.posterSort === "category") return a.c - b.c || awardRank(a.a) - awardRank(b.a) || a.s - b.s || a.bn - b.bn;
      return a.t.localeCompare(b.t);
    });

    const oralCnt = list.filter((p) => p.a === "oral").length;
    const spotCnt = list.filter((p) => p.a === "spotlight").length;
    const extra = [];
    if (oralCnt) extra.push(`${oralCnt} oral${oralCnt > 1 ? "s" : ""}`);
    if (spotCnt) extra.push(`${spotCnt} spotlight${spotCnt > 1 ? "s" : ""}`);
    $("posterSummary").textContent = `Showing ${Math.min(list.length, state.posterLimit)} of ${list.length} poster${list.length === 1 ? "" : "s"}` + (extra.length ? ` (${extra.join(", ")})` : "");
    $("posterSessionHint").textContent = state.posterSession === "all"
      ? "Hall C1 · Dec 9–11"
      : `${D.sessions[state.posterSession].dayShort} · ${D.sessions[state.posterSession].time}`;

    const container = $("posterList");
    const loadWrap = $("posterLoadMore");
    if (!list.length) {
      container.innerHTML = `
        <div class="empty-box">
          <h3>No matching posters</h3>
          <p>Try switching to <strong>All Sessions</strong>, clearing topic filters, or broadening your search.</p>
        </div>
      `;
      loadWrap.classList.add("hidden");
      return;
    }

    const slice = list.slice(0, state.posterLimit);
    container.innerHTML = slice.map((p) => renderPosterCardHtml(p)).join("");
    wirePosterStars(container);

    const remaining = list.length - slice.length;
    if (remaining > 0) {
      loadWrap.classList.remove("hidden");
      loadWrap.innerHTML = `
        <button type="button" id="loadMore50" class="btn-primary-sm">Load 50 More (${remaining} left)</button>
        ${remaining <= 350 ? `<button type="button" id="loadAllBtn" class="btn-secondary-sm">Show All ${list.length}</button>` : ""}
      `;
      $("loadMore50").addEventListener("click", () => {
        state.posterLimit += 50;
        renderPosters();
      });
      const la = $("loadAllBtn");
      if (la) la.addEventListener("click", () => {
        state.posterLimit = list.length;
        renderPosters();
      });
    } else {
      loadWrap.classList.add("hidden");
    }
  }

  function renderPosterCardHtml(p) {
    const isSaved = savedPosters.has(p.id);
    const sm = D.sessions[p.s];
    const awardBadge = p.a === "oral"
      ? `<span class="award-badge award-oral">ORAL</span>`
      : p.a === "spotlight"
      ? `<span class="award-badge award-spotlight">SPOTLIGHT</span>`
      : "";
    const neuripsUrl = `https://neurips.cc/virtual/2026/poster/${p.id}`;
    const orLink = p.or
      ? `<a href="https://openreview.net/forum?id=${encodeURIComponent(p.or)}" target="_blank" rel="noopener noreferrer">OpenReview ↗</a>`
      : "";

    return `
      <article class="poster-card">
        <div style="min-width:0;flex:1;">
          <div class="event-meta-row">
            <span class="board-badge mono">#${esc(p.b || "TBA")}</span>
            <span class="room-chip">${esc(sm.short)}</span>
            ${awardBadge}
            <span style="font-size:11.5px;color:var(--text-muted);">${esc(D.cats[p.c])}${p.sub ? " · " + esc(p.sub) : ""}</span>
          </div>
          <h3 class="poster-title">
            <a href="${neuripsUrl}" target="_blank" rel="noopener noreferrer">${esc(p.t)}</a>
          </h3>
          <div class="poster-authors">
            ${esc(p.au)}${p.in ? ` · <span style="opacity:.85;">${esc(p.in)}</span>` : ""}
          </div>
          <div class="poster-links">
            <a href="${neuripsUrl}" target="_blank" rel="noopener noreferrer">NeurIPS Page ↗</a>
            ${orLink}
          </div>
        </div>
        <button type="button" class="star-btn ${isSaved ? "saved" : ""}" data-star-poster="${p.id}" title="${isSaved ? "Remove from Walking Route" : "Add to Hall C1 Walking Route"}">
          ${isSaved ? "★" : "☆"}
        </button>
      </article>
    `;
  }

  function wirePosterStars(root) {
    root.querySelectorAll("[data-star-poster]").forEach((btn) => {
      btn.addEventListener("click", () => {
        togglePosterSave(Number(btn.dataset.starPoster));
        renderCurrent();
      });
    });
  }

  // ---- MY PLAN RENDERING ----
  function renderPlan() {
    const myEvs = D.events
      .filter((e) => savedEvents.has(e.id))
      .sort((a, b) => a.day.localeCompare(b.day) || a.sm - b.sm || a.em - b.em);

    // Detect overlaps among starred events
    const conflictIds = new Set();
    for (let i = 0; i < myEvs.length; i++) {
      for (let j = i + 1; j < myEvs.length; j++) {
        if (myEvs[i].day === myEvs[j].day && myEvs[i].sm < myEvs[j].em && myEvs[j].sm < myEvs[i].em) {
          conflictIds.add(myEvs[i].id);
          conflictIds.add(myEvs[j].id);
        }
      }
    }

    const evSec = $("planEventsSection");
    if (!myEvs.length) {
      evSec.innerHTML = `
        <h3 style="margin:0 0 8px;font-size:14.5px;">Starred Schedule Events (0)</h3>
        <div class="empty-box">
          <h3>No saved talks, tutorials, or workshops yet</h3>
          <p>Tap ☆ on any event in the Calendar tab to build your personal schedule and export it to Apple/Google Calendar.</p>
        </div>
      `;
    } else {
      evSec.innerHTML = `
        <h3 style="margin:0 0 10px;font-size:14.5px;">Starred Schedule Events (${myEvs.length})</h3>
        <div class="event-cards">
          ${myEvs.map((e) => renderEventCardHtml(e, true, conflictIds.has(e.id))).join("")}
        </div>
      `;
      wireEventInteractions(evSec);
    }

    const myPosters = D.posters
      .filter((p) => savedPosters.has(p.id))
      .sort((a, b) => a.s - b.s || a.bn - b.bn);

    const poSec = $("planPostersSection");
    if (!myPosters.length) {
      poSec.innerHTML = `
        <h3 style="margin:0 0 8px;font-size:14.5px;">Hall C1 Poster Walking Route (0)</h3>
        <div class="empty-box">
          <h3>Your walking route is empty</h3>
          <p>Star posters in the Posters tab — they will automatically group by Session 1–6 and sort in Hall C1 board order (#A200 → #A1325).</p>
        </div>
      `;
    } else {
      let html = `<h3 style="margin:0 0 10px;font-size:14.5px;">Hall C1 Poster Walking Route (${myPosters.length})</h3>`;
      for (let s = 1; s <= 6; s++) {
        const sub = myPosters.filter((p) => p.s === s);
        if (!sub.length) continue;
        const sm = D.sessions[s];
        html += `
          <div class="agenda-group">
            <div class="agenda-time-header">
              <span>Session ${s} · ${esc(sm.dayShort)} (${esc(sm.time)})</span>
              <span class="mono">${sub.length} poster${sub.length === 1 ? "" : "s"}</span>
            </div>
            <div class="poster-list">${sub.map((p) => renderPosterCardHtml(p)).join("")}</div>
          </div>
        `;
      }
      poSec.innerHTML = html;
      wirePosterStars(poSec);
    }
  }

  // ---- VENUE & INFO RENDERING ----
  function renderVenue() {
    const L = D.logistics;
    const mapsQuery = encodeURIComponent(L.address);
    $("venueContent").innerHTML = `
      <div class="card">
        <h2 style="margin:0 0 4px;font-size:16.5px;">${esc(L.venue)}</h2>
        <p style="margin:0 0 10px;font-size:13px;color:var(--text-muted);">${esc(L.address)} · Local time: ${esc(L.timezone)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <a href="https://maps.google.com/?q=${mapsQuery}" target="_blank" rel="noopener noreferrer" class="btn-primary-sm" style="text-decoration:none;">📍 Google Maps ↗</a>
          <a href="https://maps.apple.com/?q=${mapsQuery}" target="_blank" rel="noopener noreferrer" class="btn-secondary-sm" style="text-decoration:none;">🗺️ Apple Maps ↗</a>
          <a href="https://neurips.cc/virtual/2026/loc/atlanta/index.html" target="_blank" rel="noopener noreferrer" class="btn-secondary-sm" style="text-decoration:none;">Official Atlanta Hub ↗</a>
          <a href="https://neurips.cc/Conferences/2026/Schedule" target="_blank" rel="noopener noreferrer" class="btn-secondary-sm" style="text-decoration:none;">Official NeurIPS Schedule ↗</a>
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 4px;font-size:15px;">Opening Hours at a Glance (EST)</h3>
        <p style="margin:0 0 10px;font-size:12px;color:var(--text-muted);">Swipe sideways on mobile. Vertical divider separates Main Conference (Wed–Fri) from Workshops (Sat–Sun).</p>
        <div class="table-scroll">
          <table class="hours-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Location</th>
                <th>Tue 8</th>
                <th>Wed 9</th>
                <th>Thu 10</th>
                <th>Fri 11</th>
                <th class="wk-sep">Sat 12</th>
                <th>Sun 13</th>
              </tr>
            </thead>
            <tbody>
              ${L.hours.map((h) => `
                <tr>
                  <td><strong>${esc(h.service)}</strong></td>
                  <td style="color:var(--text-muted);">${esc(h.location)}</td>
                  <td class="mono">${esc(h.tue)}</td>
                  <td class="mono">${esc(h.wed)}</td>
                  <td class="mono">${esc(h.thu)}</td>
                  <td class="mono">${esc(h.fri)}</td>
                  <td class="mono wk-sep">${esc(h.sat)}</td>
                  <td class="mono">${esc(h.sun)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
        <p style="margin:8px 0 0;font-size:11.5px;color:var(--text-faint);">*Wed Dec 9 Exhibit Hall hours (1:00–8:30 PM) include the Welcome Reception (7:30–8:30 PM) in Hall C2.</p>
      </div>

      <div class="card">
        <h3 style="margin:0 0 4px;font-size:15px;">Hall C1 Poster Board Floor Plan</h3>
        <p style="margin:0 0 10px;font-size:12px;color:var(--text-muted);">All 6 Atlanta Poster Sessions (1,778 posters) share this row-by-topic layout in Hall C1:</p>
        <div class="row-map-grid">
          ${L.rows.map((r) => `
            <div class="row-map-item">
              <strong class="mono">${esc(r.range)}</strong><br />
              <span style="color:var(--text-muted);">${esc(r.desc)}</span>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 10px;font-size:15px;">Rooms, Care &amp; On-Site Info</h3>
        <div style="display:flex;flex-direction:column;gap:9px;">
          ${L.roomsAndCare.map((x) => `
            <div style="padding-bottom:8px;border-bottom:1px solid var(--border-subtle);">
              <div style="font-size:13px;font-weight:700;">${esc(x.label)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);">${esc(x.detail)}</div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  // ---- MASTER RENDER ----
  function renderCurrent() {
    renderCrossBanner();
    if (state.tab === "calendar") renderCalendar();
    else if (state.tab === "posters") renderPosters();
    else if (state.tab === "plan") renderPlan();
    else if (state.tab === "venue") renderVenue();
  }

  // ---- Wire Static Controls ----
  let searchTimer = null;
  $("globalSearch").addEventListener("input", (e) => {
    state.query = e.target.value;
    $("clearSearchBtn").classList.toggle("hidden", !state.query);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.posterLimit = 50;
      renderCurrent();
    }, 90);
  });

  $("clearSearchBtn").addEventListener("click", () => {
    state.query = "";
    $("globalSearch").value = "";
    $("clearSearchBtn").classList.add("hidden");
    state.posterLimit = 50;
    renderCurrent();
  });

  document.querySelectorAll("[data-calmode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.calMode = btn.dataset.calmode;
      if (state.calMode === "timeline" && state.day === "all") {
        state.day = defaultDay;
      }
      renderCalendar();
    });
  });

  $("showBreaksToggle").addEventListener("change", (e) => {
    state.showBreaks = e.target.checked;
    renderCalendar();
  });

  $("awardFilter").addEventListener("change", (e) => {
    state.posterAward = e.target.value;
    state.posterLimit = 50;
    renderPosters();
  });

  $("posterSort").addEventListener("change", (e) => {
    state.posterSort = e.target.value;
    state.posterLimit = 50;
    renderPosters();
  });

  $("toggleCatsBtn").addEventListener("click", () => {
    state.catsOpen = !state.catsOpen;
    renderPosters();
  });

  $("toggleMapBtn").addEventListener("click", () => {
    state.mapOpen = !state.mapOpen;
    renderPosters();
  });

  $("resetPosterFiltersBtn").addEventListener("click", () => {
    state.posterSession = "all";
    state.posterCat = -1;
    state.posterAward = "all";
    state.posterLimit = 50;
    $("awardFilter").value = "all";
    renderPosters();
  });

  // Plan toolbar buttons
  $("exportIcsBtn").addEventListener("click", () => {
    const myEvs = D.events
      .filter((e) => savedEvents.has(e.id))
      .sort((a, b) => a.day.localeCompare(b.day) || a.sm - b.sm);
    downloadIcs(myEvs, "neurips-2026-atlanta-my-plan.ics");
  });

  $("copyPlanBtn").addEventListener("click", async () => {
    const myEvs = D.events.filter((e) => savedEvents.has(e.id)).sort((a, b) => a.day.localeCompare(b.day) || a.sm - b.sm);
    const myPosters = D.posters.filter((p) => savedPosters.has(p.id)).sort((a, b) => a.s - b.s || a.bn - b.bn);
    if (!myEvs.length && !myPosters.length) {
      showToast("Your plan is empty");
      return;
    }
    const lines = ["# My NeurIPS 2026 Atlanta Plan", ""];
    if (myEvs.length) {
      lines.push("## Schedule Events");
      myEvs.forEach((e) => {
        const dLbl = dayById[e.day] ? dayById[e.day].short : e.day;
        lines.push(`- **${dLbl} ${fmtRange(e.start, e.end)}** [${e.room}] (${e.badge}) ${e.title}`);
      });
      lines.push("");
    }
    if (myPosters.length) {
      lines.push("## Hall C1 Poster Walking Route");
      for (let s = 1; s <= 6; s++) {
        const sub = myPosters.filter((p) => p.s === s);
        if (!sub.length) continue;
        const sm = D.sessions[s];
        lines.push(`### Session ${s} — ${sm.dayShort} (${sm.time})`);
        sub.forEach((p) => {
          const tag = p.a !== "poster" ? ` [${p.a.toUpperCase()}]` : "";
          lines.push(`- **#${p.b}**${tag} ${p.t} — https://neurips.cc/virtual/2026/poster/${p.id}`);
        });
        lines.push("");
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast("Copied itinerary & walking route!");
    } catch (_) {
      showToast("Could not access clipboard");
    }
  });

  $("clearPlanBtn").addEventListener("click", () => {
    if (!savedEvents.size && !savedPosters.size) return;
    if (!confirm("Clear all starred events and posters from My Plan?")) return;
    savedEvents.clear();
    savedPosters.clear();
    saveSet(KEY_EVENTS, savedEvents);
    saveSet(KEY_POSTERS, savedPosters);
    updatePlanBadges();
    renderPlan();
    showToast("Cleared My Plan");
  });

  // Populate static Hall C1 Row Map in Posters drawer
  $("posterMapGrid").innerHTML = D.logistics.rows.map((r) => `
    <div class="row-map-item">
      <strong class="mono">${esc(r.range)}</strong>
      <span style="color:var(--text-muted);"> · ${esc(r.desc)}</span>
    </div>
  `).join("");

  // ---- Init ----
  initTheme();
  updatePlanBadges();
  renderCurrent();
})();
