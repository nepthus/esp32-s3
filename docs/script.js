// ============ ТОХИРГОО ============
// Apps Script "Web app" URL (/exec-ээр төгсөнө)
const API_URL = "PASTE_YOUR_APPS_SCRIPT_URL_HERE";
const REFRESH_MS = 15000;               // хуудас хэдэн мс тутамд шинэчлэгдэх
const OFFLINE_AFTER_MS = 3 * 60 * 1000; // сүүлийн өгөгдөл үүнээс хуучин бол "Offline"
// ==================================

const $ = (id) => document.getElementById(id);
let rows = [];

const fmt = (v, d = 1) => (v === null || v === undefined || v === "" || !isFinite(v)) ? "--" : Number(v).toFixed(d);

// ---------- Chart ----------
const charts = {};

function drawChart(id, series) {
  const canvas = $(id);
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const c = canvas.getContext("2d");
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  const w = rect.width, h = rect.height;
  const pad = { l: 6, r: 6, t: 10, b: 10 };
  const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
  c.clearRect(0, 0, w, h);

  c.strokeStyle = "rgba(160,200,255,.14)";
  c.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const y = pad.t + (ch * i) / 5;
    c.beginPath(); c.moveTo(pad.l, y); c.lineTo(w - pad.r, y); c.stroke();
  }

  const n = rows.length;
  const xAt = (i) => pad.l + (n < 2 ? cw : (cw * i) / (n - 1));
  const pts = {};

  for (const s of series) {
    const vals = rows.map((r) => (r[s.key] === null || r[s.key] === undefined ? NaN : Number(r[s.key])));
    const ok = vals.filter(Number.isFinite);
    if (!ok.length) continue;
    let min = Math.min(...ok), max = Math.max(...ok);
    if (min === max) { min -= 1; max += 1; }
    const p = (max - min) * 0.15; min -= p; max += p;

    c.strokeStyle = s.color; c.lineWidth = 2.5; c.lineJoin = "round"; c.lineCap = "round";
    c.beginPath();
    let started = false;
    pts[s.key] = [];
    vals.forEach((v, i) => {
      if (!Number.isFinite(v)) { started = false; return; }
      const x = xAt(i), y = pad.t + ch - ((v - min) / (max - min)) * ch;
      pts[s.key].push({ x, y });
      if (!started) { c.moveTo(x, y); started = true; } else c.lineTo(x, y);
    });
    c.stroke();
  }
  charts[id] = { series, pad, cw, w, h, n };
}

function wireTooltip(id, tipId, series) {
  const canvas = $(id), tip = $(tipId), base = tip.textContent;
  const show = (clientX) => {
    const ch = charts[id];
    if (!ch || !ch.n) return;
    const x = clientX - canvas.getBoundingClientRect().left;
    const i = Math.max(0, Math.min(ch.n - 1, Math.round(((x - ch.pad.l) / ch.cw) * (ch.n - 1))));
    const r = rows[i];
    const time = new Date(r.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    tip.textContent = time + " · " + series.map((s) => s.name + " " + fmt(r[s.key], s.d)).join(" · ");
  };
  canvas.addEventListener("mousemove", (e) => show(e.clientX));
  canvas.addEventListener("touchmove", (e) => show(e.touches[0].clientX), { passive: true });
  const reset = () => (tip.textContent = base);
  canvas.addEventListener("mouseleave", reset);
  canvas.addEventListener("touchend", reset);
}

const S1 = [{ key: "temp", name: "T", color: "#4ee3d2", d: 1 }, { key: "humidity", name: "H", color: "#9db8ff", d: 1 }];
const S2 = [{ key: "sound", name: "Sound", color: "#6df0a8", d: 0 }];
const S3 = [{ key: "gas", name: "Gas", color: "#ffc26b", d: 0 }];

function redraw() {
  drawChart("chart1", S1);
  drawChart("chart2", S2);
  drawChart("chart3", S3);
}

// ---------- Data ----------
async function refresh() {
  try {
    const r = await fetch(API_URL + "?action=read&_=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    rows = d.rows || [];
    const last = rows[rows.length - 1];

    if (last) {
      $("temp").textContent = fmt(last.temp);
      $("humidity").textContent = fmt(last.humidity);
      $("sound").textContent = fmt(last.sound, 0);
      $("gas").textContent = fmt(last.gas, 0);
      $("gasCard").classList.toggle("alert", !!last.gasAlert);
    }
    const age = last ? (d.now || Date.now()) - last.t : Infinity;
    const online = age < OFFLINE_AFTER_MS;
    $("status").classList.toggle("online", online);
    $("statusText").textContent = online ? "Connected" : "Device offline";
    $("updated").textContent = last
      ? "Last reading " + new Date(last.t).toLocaleTimeString()
      : "No data yet";
    redraw();
  } catch (e) {
    $("status").classList.remove("online");
    $("statusText").textContent = "Disconnected";
    $("updated").textContent = "Waiting for connection";
  }
}

// ---------- Message to OLED ----------
async function sendMessage() {
  const pin = $("pin").value.trim();
  const msg = $("msg").value.trim();
  const hint = $("hint"), btn = $("sendBtn");
  const set = (t, cls) => { hint.textContent = t; hint.className = "hint " + (cls || ""); };
  if (!pin || !msg) return set("PIN болон текстээ оруулна уу.", "err");

  btn.disabled = true;
  try {
    const url = API_URL + "?action=send&pin=" + encodeURIComponent(pin) + "&msg=" + encodeURIComponent(msg);
    const r = await fetch(url, { cache: "no-store" });
    const d = await r.json();
    if (d.ok) {
      try { localStorage.setItem("pin", pin); } catch (e) {}
      $("msg").value = "";
      set("Илгээгдлээ. OLED дэлгэц дээр ойролцоогоор 20 секундын дотор гарна.", "ok");
    } else if (d.error === "pin") {
      set("PIN буруу байна.", "err");
    } else {
      set("Алдаа гарлаа. Дахин оролдоно уу.", "err");
    }
  } catch (e) {
    set("Сервертэй холбогдож чадсангүй.", "err");
  }
  btn.disabled = false;
}

// ---------- Init ----------
try { $("pin").value = localStorage.getItem("pin") || ""; } catch (e) {}
$("sendBtn").addEventListener("click", sendMessage);
$("msg").addEventListener("keydown", (e) => { if (e.key === "Enter") sendMessage(); });
wireTooltip("chart1", "tip1", S1);
wireTooltip("chart2", "tip2", S2);
wireTooltip("chart3", "tip3", S3);
window.addEventListener("resize", redraw);
refresh();
setInterval(refresh, REFRESH_MS);
