/* Rota Viewer - plain JS, no dependencies */

const el = (id) => document.getElementById(id);

const SHIFT_ALIASES = {
  // Map simple codes to friendly times (case-insensitive)
  in: "09:00–17:15"
};

const state = {
  rawText: "",
  table: null,       // 2D array of strings
  names: [],
  headerRowIndex: -1,
  firstDateCol: -1,
  dateMeta: [],      // [{col, label, date: Date|null}]
  shiftsByName: {},  // name -> array by col index
  parsed: null       // parsed result for selected name
};

function setStatus(msg, kind=""){
  const s = el("status");
  s.className = "status " + (kind || "");
  s.textContent = msg || "";
}

function displayShiftText(cell, working){
  const t = norm(cell);
  if(t && SHIFT_ALIASES[t]) return SHIFT_ALIASES[t];
  return String(cell || "").trim() || (working ? "IN" : "OFF");
}

function pad2(n){ return String(n).padStart(2, "0"); }

function formatDate(d){
  const days = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  return `${days[d.getDay()]} ${pad2(d.getDate())}/${pad2(d.getMonth()+1)}`;
}

function monthName(i){
  return ["January","February","March","April","May","June","July","August","September","October","November","December"][i];
}

function buildMonthYearControls(){
  const m = el("monthSelect");
  m.innerHTML = "";
  for(let i=0;i<12;i++){
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = monthName(i);
    m.appendChild(opt);
  }
  const now = new Date();
  m.value = String(now.getMonth());
  el("yearInput").value = String(now.getFullYear());
}

function detectDelimiter(text){
  // Auto-detect delimiter (comma vs semicolon vs tab)
  const lines = text.split(/\r?\n/).slice(0, 10).filter(l => l.trim().length);
  const candidates = [',',';','\t'];
  let best = {delim: ',', score: -1};
  for(const d of candidates){
    let score = 0;
    for(const line of lines){
      score += (line.split(d).length - 1);
    }
    if(score > best.score){ best = {delim: d, score}; }
  }
  return best.delim;
}

function parseCSV(text){
  // Robust-enough CSV parser: handles quotes, commas/semicolons/tabs, CRLF.
  const delim = detectDelimiter(text);
  const rows = [];
  let row = [];
  let cur = "";
  let inQuotes = false;

  for(let i=0; i<text.length; i++){
    const c = text[i];

    if(inQuotes){
      if(c === '"'){
        const next = text[i+1];
        if(next === '"'){ // escaped quote
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += c;
      }
      continue;
    }

    if(c === '"'){ inQuotes = true; continue; }
    if(c === delim){
      row.push(cur);
      cur = "";
      continue;
    }
    if(c === '\n'){
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
      continue;
    }
    if(c === '\r'){
      // ignore
      continue;
    }
    cur += c;
  }
  // last cell
  row.push(cur);
  rows.push(row);

  // Trim trailing empty columns across all rows
  let maxCols = 0;
  for(const r of rows) maxCols = Math.max(maxCols, r.length);
  for(const r of rows){
    while(r.length < maxCols) r.push("");
  }
  return rows;
}

function norm(s){
  return String(s || "").trim().toLowerCase();
}

function isLikelyDateHeaderCell(s){
  // Accept actual ISO dates, UK dates, or "Mon 2" / "2" / "02"
  const t = String(s || "").trim();
  if(!t) return false;
  if(/^\d{4}-\d{2}-\d{2}$/.test(t)) return true;
  if(/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(t)) return true;
  if(/^(mon|tue|wed|thu|fri|sat|sun)\s*\d{1,2}$/i.test(t)) return true;
  if(/^\d{1,2}$/.test(t)) return true;
  return false;
}

function findHeaderRow(table){
  // Find the row with the most date-like cells, assuming first column is names.
  let best = {idx:-1, score:0, firstDateCol:-1};
  for(let r=0; r<table.length; r++){
    const row = table[r];
    let score = 0;
    let first = -1;
    for(let c=0; c<row.length; c++){
      if(isLikelyDateHeaderCell(row[c])){
        score++;
        if(first === -1) first = c;
      }
    }
    if(score > best.score && score >= 10){ // needs enough days to look like a month
      best = {idx:r, score, firstDateCol:first};
    }
  }
  return best;
}

function parseDateFromHeaderCell(cell, monthIndex, year){
  const t = String(cell || "").trim();
  if(!t) return null;

  // ISO YYYY-MM-DD
  if(/^\d{4}-\d{2}-\d{2}$/.test(t)){
    const d = new Date(t + "T00:00:00");
    return isNaN(d.getTime()) ? null : d;
  }

  // UK dd/mm(/yyyy)
  const m1 = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if(m1){
    const dd = Number(m1[1]);
    const mm = Number(m1[2]) - 1;
    const yy = m1[3] ? Number(m1[3].length === 2 ? ("20"+m1[3]) : m1[3]) : year;
    const d = new Date(yy, mm, dd);
    return isNaN(d.getTime()) ? null : d;
  }

  // "Mon 2"
  const m2 = t.match(/^(mon|tue|wed|thu|fri|sat|sun)\s*(\d{1,2})$/i);
  if(m2){
    const dd = Number(m2[2]);
    const d = new Date(year, monthIndex, dd);
    return isNaN(d.getTime()) ? null : d;
  }

  // "2"
  const m3 = t.match(/^\d{1,2}$/);
  if(m3){
    const dd = Number(t);
    const d = new Date(year, monthIndex, dd);
    return isNaN(d.getTime()) ? null : d;
  }

  return null;
}

function looksLikeNameCell(s){
  const t = String(s||"").trim();
  if(!t) return false;
  // reject obvious headers
  const bad = ["date","events","mon","tue","wed","thu","fri","sat","sun"];
  if(bad.includes(norm(t))) return false;
  // reject purely numeric / time ranges
  if(/^\d+$/.test(t)) return false;
  if(/\d/.test(t) && t.length < 5) return false;
  return true;
}

function collectNames(table, headerRowIdx){
  const names = [];
  for(let r=headerRowIdx+1; r<table.length; r++){
    const cell = table[r][0];
    if(looksLikeNameCell(cell)) names.push(String(cell).trim());
  }
  // de-dupe while preserving order
  const seen = new Set();
  const out = [];
  for(const n of names){
    const k = norm(n);
    if(!seen.has(k)){
      seen.add(k);
      out.push(n);
    }
  }
  return out;
}

function buildDateMeta(table, headerRowIdx, firstDateCol, monthIndex, year){
  const header = table[headerRowIdx];
  const meta = [];
  for(let c=firstDateCol; c<header.length; c++){
    const label = String(header[c] || "").trim();
    if(!label) continue;
    if(!isLikelyDateHeaderCell(label)) continue;
    meta.push({
      col: c,
      label,
      date: parseDateFromHeaderCell(label, monthIndex, year)
    });
  }
  // Sort by date where possible, but keep original order if no dates
  const hasDates = meta.some(m => m.date);
  if(hasDates){
    meta.sort((a,b)=>{
      const ta = a.date ? a.date.getTime() : Number.POSITIVE_INFINITY;
      const tb = b.date ? b.date.getTime() : Number.POSITIVE_INFINITY;
      return ta - tb;
    });
  }
  return meta;
}

function buildShiftsByName(table, headerRowIdx){
  const out = {};
  for(let r=headerRowIdx+1; r<table.length; r++){
    const name = String(table[r][0] || "").trim();
    if(!looksLikeNameCell(name)) continue;
    out[name] = table[r].slice(); // full row
  }
  return out;
}

function splitCodes(input){
  return String(input||"")
    .split(",")
    .map(s => norm(s))
    .filter(Boolean);
}

function cellIsOff(cell, offCodes){
  const t = norm(cell);
  if(!t) return true; // blank means not working, treat as off
  return offCodes.includes(t);
}

function cellIsIgnored(cell, ignoreCodes){
  const t = norm(cell);
  if(!t) return false;
  return ignoreCodes.includes(t);
}

function cellMeansWorking(cell, offCodes, ignoreCodes){
  const t = norm(cell);
  if(!t) return false;
  if(offCodes.includes(t)) return false;
  if(ignoreCodes.includes(t)) return false;
  // If it contains "off" as part of something, still treat as off
  if(t === "off") return false;
  return true;
}

function buildParsedFor(name){
  const monthIndex = Number(el("monthSelect").value);
  const year = Number(el("yearInput").value);
  const offCodes = splitCodes(el("offCodes").value);
  const ignoreCodes = splitCodes(el("ignoreCodes").value);

  const row = state.shiftsByName[name];
  if(!row) throw new Error("Could not find that name in the first column.");

  const days = state.dateMeta.map(dm => {
    const myCell = row[dm.col] ?? "";
    const myOff = cellIsOff(myCell, offCodes);
    const myWorking = cellMeansWorking(myCell, offCodes, ignoreCodes);
    const with = [];
    const withWorkingCells = [];

    for(const other of state.names){
      if(other === name) continue;
      const otherRow = state.shiftsByName[other];
      if(!otherRow) continue;
      const otherCell = otherRow[dm.col] ?? "";
      if(cellMeansWorking(otherCell, offCodes, ignoreCodes)){
        with.push(other);
        withWorkingCells.push({name: other, cell: String(otherCell).trim()});
      }
    }

    return {
      col: dm.col,
      label: dm.label,
      date: dm.date || parseDateFromHeaderCell(dm.label, monthIndex, year),
      myCell: String(myCell).trim(),
      myWorking,
      myOff,
      with,
      withWorkingCells
    };
  });

  // total shifts: count working days
  const workDays = days.filter(d => d.myWorking).length;
  const offDays = days.filter(d => d.myOff && !d.myWorking).length;

  // next shift = first working day >= today
  const today = new Date();
  today.setHours(0,0,0,0);
  const dated = days.filter(d => d.date && !isNaN(d.date.getTime()));
  dated.sort((a,b)=>a.date.getTime()-b.date.getTime());
  const next = dated.find(d => d.myWorking && d.date.getTime() >= today.getTime()) || null;

  return { name, monthIndex, year, offCodes, ignoreCodes, days, workDays, offDays, next };
}

function renderSummary(parsed){
  const root = el("summary");
  const monthLabel = `${monthName(parsed.monthIndex)} ${parsed.year}`;
  const nextText = parsed.next ? `${formatDate(parsed.next.date)} — ${parsed.next.myCell || "IN"}`
                               : "None found";
  root.innerHTML = "";
  const pills = [
    { big: monthLabel, small: "Selected month" },
    { big: String(parsed.workDays), small: "Days you work" },
    { big: String(parsed.offDays), small: "Days off / blank" },
    { big: nextText, small: "Next shift" },
  ];
  for(const p of pills){
    const div = document.createElement("div");
    div.className = "pill";
    div.innerHTML = `<div class="big">${escapeHtml(p.big)}</div><div class="small">${escapeHtml(p.small)}</div>`;
    root.appendChild(div);
  }
}

function escapeHtml(s){
  return String(s)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

function renderCalendar(parsed){
  const cal = el("calendar");
  cal.innerHTML = "";

  // Build a calendar grid using actual dates if present. If not, just show in header order.
  const days = parsed.days.slice();
  const filter = el("filterSelect").value;

  let filtered = days;
  if(filter === "in") filtered = days.filter(d => d.myWorking);
  if(filter === "off") filtered = days.filter(d => !d.myWorking);

  // If we have real dates for most cells, render a month grid.
  const haveDates = days.filter(d => d.date && !isNaN(d.date.getTime())).length >= Math.min(14, days.length);
  if(haveDates){
    const monthStart = new Date(parsed.year, parsed.monthIndex, 1);
    const monthEnd = new Date(parsed.year, parsed.monthIndex + 1, 0);
    const firstDow = monthStart.getDay(); // 0 Sun
    const totalCells = firstDow + monthEnd.getDate();
    const gridCells = Math.ceil(totalCells / 7) * 7;

    // Map date->day data
    const map = new Map();
    for(const d of days){
      if(d.date && !isNaN(d.date.getTime())){
        const key = d.date.toDateString();
        map.set(key, d);
      }
    }

    for(let i=0;i<gridCells;i++){
      const dayNum = i - firstDow + 1;
      const cellDate = new Date(parsed.year, parsed.monthIndex, dayNum);
      const inMonth = dayNum >= 1 && dayNum <= monthEnd.getDate();
      const dKey = cellDate.toDateString();
      const dData = map.get(dKey) || null;

      // Apply filter: if inMonth and has dData but filtered excludes it, blank it.
      let show = true;
      if(inMonth && dData){
        if(filter === "in") show = dData.myWorking;
        if(filter === "off") show = !dData.myWorking;
      }
      if(!inMonth) show = false;

      const div = document.createElement("div");
      div.className = "day";
      if(!show){
        div.style.opacity = inMonth ? "0.18" : "0.10";
      }
      const shiftText = dData ? displayShiftText(dData.myCell, dData.myWorking) : "";
      const badgeClass = dData ? (dData.myWorking ? "in" : "off") : "";
      const withText = dData && dData.myWorking
        ? `<div class="with"><strong>With:</strong> ${escapeHtml(dData.with.join(", ") || "—")}</div>`
        : `<div class="with">${inMonth ? "—" : ""}</div>`;

      div.innerHTML = `
        <div class="top">
          <div class="date">${inMonth ? dayNum : ""}</div>
          ${dData ? `<div class="badge ${badgeClass}">${dData.myWorking ? "WORK" : "OFF"}</div>` : `<div class="badge">—</div>`}
        </div>
        <div class="shift">${escapeHtml(shiftText)}</div>
        ${withText}
      `;
      cal.appendChild(div);
    }
    return;
  }

  // Fallback: just render header order in a simple grid
  for(const d of filtered){
    const div = document.createElement("div");
    div.className = "day";
    const shiftText = displayShiftText(d.myCell, d.myWorking);
    div.innerHTML = `
      <div class="top">
        <div class="date">${escapeHtml(d.label)}</div>
        <div class="badge ${d.myWorking ? "in":"off"}">${d.myWorking ? "WORK":"OFF"}</div>
      </div>
      <div class="shift">${escapeHtml(shiftText)}</div>
      <div class="with"><strong>With:</strong> ${escapeHtml(d.with.join(", ") || "—")}</div>
    `;
    cal.appendChild(div);
  }
}

function renderDayList(parsed){
  const root = el("dayList");
  root.innerHTML = "";

  const q = norm(el("searchInput").value);

  const items = parsed.days
    .slice()
    .sort((a,b)=>{
      const ta = a.date ? a.date.getTime() : 0;
      const tb = b.date ? b.date.getTime() : 0;
      return ta - tb;
    })
    .filter(d=>{
      if(!q) return true;
      const text = [
        d.label,
        d.date ? formatDate(d.date) : "",
        d.myCell,
        d.myWorking ? "work" : "off",
        d.with.join(" "),
        d.withWorkingCells.map(x => `${x.name} ${x.cell}`).join(" ")
      ].join(" ").toLowerCase();
      return text.includes(q);
    });

  for(const d of items){
    const dateLabel = d.date ? formatDate(d.date) : d.label;
    const who = d.with.join(", ");
    const peopleWithCells = d.withWorkingCells
      .map(x => `${x.name}${x.cell ? ` (${x.cell})` : ""}`)
      .join(", ");

    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div>
        <div class="line1">${escapeHtml(dateLabel)}</div>
        <div class="date">${escapeHtml(d.myWorking ? "Working" : "Off")}</div>
      </div>
      <div>
        <div class="line1">${escapeHtml(displayShiftText(d.myCell, d.myWorking))}</div>
        <div class="line2">${d.myWorking
          ? `<strong>With:</strong> ${escapeHtml(peopleWithCells || "—")}`
          : `<span>—</span>`}
        </div>
      </div>
    `;
    root.appendChild(div);
  }
}

function renderAll(){
  const parsed = state.parsed;
  renderSummary(parsed);
  renderCalendar(parsed);
  renderDayList(parsed);
}

function exportSummaryCSV(parsed){
  const headers = ["date_label","date_iso","your_shift","working","with_names"];
  const lines = [headers.join(",")];
  for(const d of parsed.days){
    const iso = d.date && !isNaN(d.date.getTime())
      ? `${d.date.getFullYear()}-${pad2(d.date.getMonth()+1)}-${pad2(d.date.getDate())}`
      : "";
    const row = [
      csvEscape(d.date ? formatDate(d.date) : d.label),
      csvEscape(iso),
      csvEscape(d.myCell),
      csvEscape(d.myWorking ? "yes" : "no"),
      csvEscape(d.with.join("; "))
    ];
    lines.push(row.join(","));
  }
  const blob = new Blob([lines.join("\n")], {type:"text/csv;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `rota-summary-${parsed.year}-${pad2(parsed.monthIndex+1)}-${parsed.name}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function csvEscape(s){
  const t = String(s ?? "");
  if(/[",\n\r]/.test(t)){
    return '"' + t.replaceAll('"','""') + '"';
  }
  return t;
}

function scrollToNextShift(parsed){
  if(!parsed.next) return;
  // highlight in day list by searching for that date label
  const label = parsed.next.date ? formatDate(parsed.next.date) : parsed.next.label;
  el("searchInput").value = label;
  renderDayList(parsed);
  el("dayList").scrollIntoView({behavior:"smooth", block:"start"});
}

// Wire up UI
buildMonthYearControls();

el("fileInput").addEventListener("change", async (e)=>{
  const file = e.target.files && e.target.files[0];
  if(!file){
    setStatus("");
    return;
  }
  const text = await file.text();
  state.rawText = text;
  setStatus("Loaded file. Click “Parse rota”.", "good");
  el("parseBtn").disabled = false;
});

el("parseBtn").addEventListener("click", ()=>{
  try{
    const monthIndex = Number(el("monthSelect").value);
    const year = Number(el("yearInput").value);

    state.table = parseCSV(state.rawText);

    const hdr = findHeaderRow(state.table);
    if(hdr.idx === -1){
      throw new Error("Could not find a header row with dates. Try exporting only the rota grid area to CSV.");
    }
    state.headerRowIndex = hdr.idx;
    state.firstDateCol = hdr.firstDateCol;

    state.names = collectNames(state.table, state.headerRowIndex);
    if(state.names.length === 0){
      throw new Error("Could not find staff names in the first column below the header row.");
    }

    // Build date meta based on selected month/year
    state.dateMeta = buildDateMeta(state.table, state.headerRowIndex, state.firstDateCol, monthIndex, year);
    if(state.dateMeta.length < 10){
      throw new Error("Found too few date columns. The CSV may include extra header rows or the rota isn't in a simple grid.");
    }

    state.shiftsByName = buildShiftsByName(state.table, state.headerRowIndex);

    // Populate name dropdown
    const sel = el("nameSelect");
    sel.innerHTML = "";
    for(const n of state.names){
      const opt = document.createElement("option");
      opt.value = n;
      opt.textContent = n;
      sel.appendChild(opt);
    }
    sel.disabled = false;

    // Auto-select Steve if present
    const steve = state.names.find(n => norm(n) === "steve");
    if(steve) sel.value = steve;

    setStatus("Parsed structure. Pick your name (if needed), then results will render.", "good");

    // Build parsed results immediately
    state.parsed = buildParsedFor(sel.value);
    el("results").classList.remove("hidden");
    renderAll();
  } catch(err){
    console.error(err);
    setStatus(String(err.message || err), "bad");
    el("results").classList.add("hidden");
  }
});

el("nameSelect").addEventListener("change", ()=>{
  try{
    state.parsed = buildParsedFor(el("nameSelect").value);
    renderAll();
  } catch(err){
    setStatus(String(err.message || err), "bad");
  }
});

el("monthSelect").addEventListener("change", ()=>{
  if(!state.rawText) return;
  // Recompute dates + rerender if already parsed
  if(state.headerRowIndex !== -1 && state.table){
    try{
      const monthIndex = Number(el("monthSelect").value);
      const year = Number(el("yearInput").value);
      state.dateMeta = buildDateMeta(state.table, state.headerRowIndex, state.firstDateCol, monthIndex, year);
      state.parsed = buildParsedFor(el("nameSelect").value);
      renderAll();
    } catch(_){}
  }
});

el("yearInput").addEventListener("change", ()=>{
  if(!state.rawText) return;
  if(state.headerRowIndex !== -1 && state.table){
    try{
      const monthIndex = Number(el("monthSelect").value);
      const year = Number(el("yearInput").value);
      state.dateMeta = buildDateMeta(state.table, state.headerRowIndex, state.firstDateCol, monthIndex, year);
      state.parsed = buildParsedFor(el("nameSelect").value);
      renderAll();
    } catch(_){}
  }
});

el("offCodes").addEventListener("input", ()=>{ if(state.parsed){ state.parsed = buildParsedFor(el("nameSelect").value); renderAll(); } });
el("ignoreCodes").addEventListener("input", ()=>{ if(state.parsed){ state.parsed = buildParsedFor(el("nameSelect").value); renderAll(); } });

el("filterSelect").addEventListener("change", ()=>{ if(state.parsed) renderCalendar(state.parsed); });
el("searchInput").addEventListener("input", ()=>{ if(state.parsed) renderDayList(state.parsed); });

el("todayBtn").addEventListener("click", ()=>{ if(state.parsed) scrollToNextShift(state.parsed); });
el("exportBtn").addEventListener("click", ()=>{ if(state.parsed) exportSummaryCSV(state.parsed); });
