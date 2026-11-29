/* ============================================================
   CreditLens · script.js  (vanilla JS)
   Talks to FastAPI  POST /predict
   ============================================================ */

// ---------- API URL ----------
// • Served by FastAPI itself (Render)  -> same origin, relative URLs ("")
// • Opened as a file / Live Server      -> falls back to local backend
const LOCAL_API = "http://127.0.0.1:8000";
const isDevStatic =
  location.protocol === "file:" ||
  (["localhost", "127.0.0.1"].includes(location.hostname) && location.port && location.port !== "8000");
const API_BASE = isDevStatic ? LOCAL_API : "";
const PREDICT_URL = `${API_BASE}/predict`;
const TIMEOUT_MS = 70000; // Render free tier can take ~1 min to wake up

// ---------- field rules (mirror the Pydantic LoanApplication model) ----------
const RULES = {
  person_age:                 { label: "Age",                  snap: "Age",            type: "int",   min: 18, max: 100, unit: " yrs" },
  person_income:             { label: "Annual income",        snap: "Income",         type: "float", min: 1,            prefix: "$", fmt: true },
  person_home_ownership:     { label: "Home ownership",       snap: "Home",           map: { RENT: "Rent", MORTGAGE: "Mortgage", OWN: "Own", OTHER: "Other" } },
  person_emp_length:         { label: "Employment length",    snap: "Employment",     type: "float", min: 0, max: 60,  unit: " yrs" },
  loan_intent:               { label: "Loan purpose",         snap: "Purpose",        map: { EDUCATION: "Education", MEDICAL: "Medical", VENTURE: "Venture", PERSONAL: "Personal", DEBTCONSOLIDATION: "Debt consolidation", HOMEIMPROVEMENT: "Home improvement" } },
  loan_grade:                { label: "Loan grade",           snap: "Grade" },
  loan_amnt:                 { label: "Loan amount",          snap: "Loan amount",    type: "float", min: 1,            prefix: "$", fmt: true },
  loan_int_rate:             { label: "Interest rate",        snap: "Interest rate",  type: "float", min: 0, max: 40,  unit: "%" },
  cb_person_default_on_file: { label: "Previous default",     snap: "Prior default",  map: { Y: "Yes", N: "No" } },
  cb_person_cred_hist_length:{ label: "Credit history",       snap: "Credit history", type: "int",   min: 0, max: 60,  unit: " yrs" },
};
const FIELDS = Object.keys(RULES);

// ---------- helpers ----------
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const form = $("#loanForm");
const submitBtn = $("#submitBtn");
const panel = $("#resultPanel");
const isMobile = () => window.matchMedia("(max-width: 1020px)").matches;
const money = n => "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const store = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };

function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), 2900);
}

$("#year").textContent = new Date().getFullYear();

// ---------- theme ----------
$("#themeToggle").addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  store("cl-theme", next);
});

// ---------- reveal on scroll + cursor spotlight ----------
const io = "IntersectionObserver" in window
  ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.08 })
  : null;
$$(".reveal").forEach(el => (io ? io.observe(el) : el.classList.add("in")));

$$(".panel").forEach(p => p.addEventListener("pointermove", e => {
  const r = p.getBoundingClientRect();
  p.style.setProperty("--mx", e.clientX - r.left + "px");
  p.style.setProperty("--my", e.clientY - r.top + "px");
}));

// ---------- panel states ----------
const states = { idle: $("#stateIdle"), loading: $("#stateLoading"), result: $("#stateResult"), error: $("#stateError") };
const chipInfo = {
  idle:    ["Awaiting input", "",     "Live application summary"],
  loading: ["Processing",     "busy", "Model is scoring the application"],
  result:  ["Completed",      "ok",   "Default risk decision"],
  error:   ["Failed",         "bad",  "The request could not be completed"],
};
function showState(name) {
  Object.entries(states).forEach(([k, el]) => el.classList.toggle("active", k === name));
  panel.classList.toggle("has-result", name === "result");
  const [txt, cls, sub] = chipInfo[name];
  const chip = $("#statusChip");
  chip.textContent = txt; chip.className = "chip " + cls;
  $("#panelSub").textContent = sub;
}

// ---------- sliders <-> numbers ----------
function paintSlider(s) {
  const p = ((s.value - s.min) / (s.max - s.min)) * 100;
  s.style.setProperty("--p", p + "%");
}
$$("[data-slider]").forEach(slider => {
  const name = slider.dataset.slider;
  const num = $(`input[type="number"][name="${name}"]`);
  slider.addEventListener("input", () => { num.value = slider.value; clearError(name); refresh(); });
  num.addEventListener("input", () => {
    if (num.value !== "") slider.value = Math.min(Math.max(+num.value, +slider.min), +slider.max);
    paintSlider(slider);
  });
  paintSlider(slider);
});

// ---------- validation ----------
const getEl = n => form.elements[n];
const wrapOf = n => { const e = getEl(n); return (e instanceof RadioNodeList ? e[0] : e).closest(".field"); };
const val = n => String(getEl(n).value ?? "").trim();

function setError(n, msg) { wrapOf(n).classList.add("invalid"); $(`.error[data-for="${n}"]`).textContent = msg; }
function clearError(n) { wrapOf(n).classList.remove("invalid"); $(`.error[data-for="${n}"]`).textContent = ""; }

function validateAll() {
  const data = {};
  let first = null;
  FIELDS.forEach(n => {
    clearError(n);
    const r = RULES[n], raw = val(n);
    let err = "";
    if (raw === "") err = "This field is required";
    else if (r.type) {
      const x = Number(raw);
      if (Number.isNaN(x)) err = "Enter a valid number";
      else if (r.type === "int" && !Number.isInteger(x)) err = "Whole numbers only";
      else if (r.min !== undefined && x < r.min) err = r.min === 1 && r.type === "float" ? "Must be greater than 0" : `Must be at least ${r.min}`;
      else if (r.max !== undefined && x > r.max) err = `Must be at most ${r.max}`;
      else data[n] = x;
    } else data[n] = raw;
    if (err) { setError(n, err); first = first || n; }
  });
  if (first) { wrapOf(first).scrollIntoView({ behavior: "smooth", block: "center" }); return null; }
  // derived feature, exactly what the model expects (ratio, 2 decimals)
  data.loan_percent_income = Math.round((data.loan_amnt / data.person_income) * 100) / 100;
  return data;
}

form.addEventListener("input", e => { if (e.target.name && RULES[e.target.name]) clearError(e.target.name); refresh(); });
form.addEventListener("change", refresh);

// ---------- live summary + LTI ----------
$("#summary").innerHTML = FIELDS.map(n => `<div><dt>${RULES[n].snap}</dt><dd class="none" data-snap="${n}">—</dd></div>`).join("");

function display(n, raw) {
  const r = RULES[n];
  if (r.map) return r.map[raw] || raw;
  if (n === "loan_grade") return "Grade " + raw;
  if (r.fmt) return money(raw);
  return raw + (r.unit || "");
}

function refresh() {
  let filled = 0;
  FIELDS.forEach(n => {
    const v = val(n), dd = $(`[data-snap="${n}"]`);
    if (v !== "") { filled++; dd.textContent = display(n, v); dd.classList.remove("none"); }
    else { dd.textContent = "—"; dd.classList.add("none"); }
  });
  $("#completeBar").style.width = (filled / FIELDS.length) * 100 + "%";
  $("#completeText").textContent = `${filled} of ${FIELDS.length} fields`;

  const inc = parseFloat(val("person_income")), amt = parseFloat(val("loan_amnt"));
  $("#incomeHelp").innerHTML = inc > 0 ? money(inc) + " per year" : "&nbsp;";
  const bar = $("#ltiBar"), out = $("#ltiValue");
  if (inc > 0 && amt > 0) {
    const lti = amt / inc;
    out.textContent = (lti * 100).toFixed(1) + "%  ·  " + lti.toFixed(2);
    bar.style.width = Math.min(lti / 0.6, 1) * 100 + "%";
    bar.style.background = lti <= 0.2 ? "var(--ok)" : lti <= 0.35 ? "var(--warn)" : "var(--bad)";
  } else { out.textContent = "—"; bar.style.width = "0%"; }
}

// ---------- API ----------
async function predict(payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(PREDICT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let detail = "";
      try {
        const j = await res.json();
        if (Array.isArray(j.detail)) detail = j.detail.map(d => `• ${(d.loc || []).slice(1).join(".")}: ${d.msg}`).join("\n");
        else if (j.detail) detail = String(j.detail);
      } catch (_) {}
      const e = new Error(detail || `Server responded with status ${res.status}`);
      e.status = res.status; throw e;
    }
    return await res.json();
  } finally { clearTimeout(timer); }
}

// ---------- result rendering ----------
const ICON_OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const ICON_BAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6v7M12 17.5v.01"/></svg>';
const C = 2 * Math.PI * 90;
let last = null;

function signals(d) {
  const t = (cls, label, value, note) => ({ cls, label, value, note });
  const s = [];
  const lti = d.loan_percent_income;
  s.push(lti <= 0.2 ? t("ok", "Loan-to-income", Math.round(lti * 100) + "%", "Comfortable") : lti <= 0.35 ? t("warn", "Loan-to-income", Math.round(lti * 100) + "%", "Elevated") : t("bad", "Loan-to-income", Math.round(lti * 100) + "%", "Heavy burden"));
  const gi = "ABCDEFG".indexOf(d.loan_grade);
  s.push(gi <= 1 ? t("ok", "Loan grade", d.loan_grade, "Strong") : gi <= 3 ? t("warn", "Loan grade", d.loan_grade, "Average") : t("bad", "Loan grade", d.loan_grade, "Weak"));
  s.push(d.loan_int_rate <= 10 ? t("ok", "Interest rate", d.loan_int_rate + "%", "Low") : d.loan_int_rate <= 15 ? t("warn", "Interest rate", d.loan_int_rate + "%", "Moderate") : t("bad", "Interest rate", d.loan_int_rate + "%", "High"));
  s.push(d.cb_person_default_on_file === "N" ? t("ok", "Prior default", "None", "Clean record") : t("bad", "Prior default", "Yes", "On file"));
  s.push(d.cb_person_cred_hist_length >= 5 ? t("ok", "Credit history", d.cb_person_cred_hist_length + " yrs", "Established") : d.cb_person_cred_hist_length >= 2 ? t("warn", "Credit history", d.cb_person_cred_hist_length + " yrs", "Developing") : t("bad", "Credit history", d.cb_person_cred_hist_length + " yrs", "Thin file"));
  s.push(d.person_emp_length >= 3 ? t("ok", "Employment", d.person_emp_length + " yrs", "Stable") : d.person_emp_length >= 1 ? t("warn", "Employment", d.person_emp_length + " yrs", "Short") : t("bad", "Employment", d.person_emp_length + " yrs", "Very short"));
  return s;
}

function countUp(el, to, ms = 1500) {
  const t0 = performance.now();
  (function tick(now) {
    const k = Math.min((now - t0) / ms, 1);
    el.textContent = (to * (1 - Math.pow(1 - k, 3))).toFixed(1);
    if (k < 1) requestAnimationFrame(tick);
  })(t0);
}

function showResult(res, payload) {
  const prob = Number(res.default_probability);
  const thr = Number(res.threshold);
  const high = Number(res.default_prediction) === 1;
  const label = res.Result || res.result || (high ? "High Risk" : "Low Risk");
  if ([prob, thr].some(Number.isNaN)) throw new Error("Unexpected response from server.");
  last = { prob, thr, high, label, payload };

  const color = high ? "#ef4444" : "#22c55e";
  panel.style.setProperty("--rc", color);
  panel.style.setProperty("--glow", color + "44");

  $("#vText").textContent = label;
  $("#vIcon").innerHTML = high ? ICON_BAD : ICON_OK;
  const diff = Math.abs(prob - thr) * 100;
  $("#vNote").textContent = high
    ? `Estimated default probability is ${diff.toFixed(1)} points above the decision threshold of ${(thr * 100).toFixed(1)}%.`
    : `Estimated default probability is ${diff.toFixed(1)} points below the decision threshold of ${(thr * 100).toFixed(1)}%.`;
  $("#sProb").textContent = (prob * 100).toFixed(1) + "%";
  $("#sThr").textContent = (thr * 100).toFixed(1) + "%";
  $("#sMargin").textContent = (prob >= thr ? "+" : "−") + diff.toFixed(1) + " pts";

  $("#signals").innerHTML = signals(payload).map((s, i) => `
    <li style="--sc:var(--${s.cls});animation-delay:${0.35 + i * 0.08}s">
      <b>${s.label}<em>${s.note}</em></b><span>${s.value}</span>
    </li>`).join("");

  const bar = $("#gBar"), tick = $("#thrTick"), verdict = $("#verdict");
  bar.style.transition = "none"; bar.style.strokeDashoffset = C;
  tick.style.transition = "none"; tick.style.transform = "rotate(0deg)";
  verdict.classList.remove("pop");
  $("#pctValue").textContent = "0.0";

  showState("result");

  requestAnimationFrame(() => requestAnimationFrame(() => {
    bar.style.transition = ""; tick.style.transition = "";
    bar.style.strokeDashoffset = C * (1 - Math.min(Math.max(prob, 0), 1));
    tick.style.transform = `rotate(${Math.min(Math.max(thr, 0), 1) * 360}deg)`;
    countUp($("#pctValue"), prob * 100);
    setTimeout(() => verdict.classList.add("pop"), 900);
  }));

  if (isMobile()) panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function showError(err) {
  let title = "Something went wrong", text = err.message || "Unknown error";
  if (err.name === "AbortError") { title = "Request timed out"; text = "The server took too long to respond. If it was sleeping, try again in a few seconds."; }
  else if (err instanceof TypeError) { title = "Can't reach the API"; text = API_BASE ? `Make sure the FastAPI backend is running at\n${API_BASE}` : "The server is unreachable right now. Please try again shortly."; }
  else if (err.status === 422) title = "Invalid input";
  else if (err.status >= 500) { title = "Server error"; text = "The model service returned an error.\n" + text; }
  $("#errorTitle").textContent = title; $("#errorText").textContent = text;
  showState("error");
}

// ---------- run ----------
let busy = false, lastPayload = null;

async function run(payload) {
  if (busy) return;
  busy = true; lastPayload = payload;
  submitBtn.classList.add("loading");
  $(".btn-label", submitBtn).textContent = "Scoring…";
  showState("loading");
  if (isMobile()) panel.scrollIntoView({ behavior: "smooth", block: "start" });

  const steps = $$("#loadSteps li");
  steps.forEach(li => li.classList.remove("active", "done"));
  let i = 0; steps[0].classList.add("active");
  const stepTimer = setInterval(() => {
    if (i < steps.length - 1) { steps[i].classList.replace("active", "done"); steps[++i].classList.add("active"); }
  }, 600);
  $("#loaderNote").textContent = "Please wait a moment…";
  const wakeTimer = setTimeout(() => ($("#loaderNote").textContent = "Server is waking up (free hosting) · this can take up to a minute"), 5000);

  try {
    const [res] = await Promise.all([predict(payload), new Promise(r => setTimeout(r, 1900))]);
    steps.forEach(li => { li.classList.remove("active"); li.classList.add("done"); });
    await new Promise(r => setTimeout(r, 250));
    showResult(res, payload);
  } catch (err) {
    console.error(err); showError(err);
  } finally {
    clearInterval(stepTimer); clearTimeout(wakeTimer);
    busy = false; submitBtn.classList.remove("loading");
    $(".btn-label", submitBtn).textContent = "Assess default risk";
  }
}

form.addEventListener("submit", e => {
  e.preventDefault();
  const payload = validateAll();
  if (payload) run(payload);
});

$("#retryBtn").addEventListener("click", () => (lastPayload ? run(lastPayload) : showState("idle")));
$("#editBtn").addEventListener("click", () => { showState("idle"); form.scrollIntoView({ behavior: "smooth", block: "start" }); });
$("#newBtn").addEventListener("click", () => { resetForm(); form.scrollIntoView({ behavior: "smooth", block: "start" }); });

function resetForm() {
  form.reset();
  $$("[data-slider]").forEach(s => { s.value = s.min; paintSlider(s); });
  FIELDS.forEach(clearError);
  refresh(); showState("idle");
}
$("#resetBtn").addEventListener("click", resetForm);

// ---------- sample data ----------
$("#sampleBtn").addEventListener("click", () => {
  const sample = {
    person_age: 27, person_income: 58000, person_home_ownership: "RENT", person_emp_length: 4,
    loan_intent: "PERSONAL", loan_grade: "B", loan_amnt: 10000, loan_int_rate: 11.5,
    cb_person_default_on_file: "N", cb_person_cred_hist_length: 5,
  };
  Object.entries(sample).forEach(([k, v]) => {
    const el = getEl(k);
    if (el instanceof RadioNodeList) el.value = v; else el.value = v;
    const sl = $(`[data-slider="${k}"]`);
    if (sl) { sl.value = v; paintSlider(sl); }
    clearError(k);
  });
  refresh(); toast("Sample application loaded");
});

// ---------- copy ----------
$("#copyBtn").addEventListener("click", async () => {
  if (!last) return;
  const { prob, thr, label, payload: d } = last;
  const txt =
`CreditLens · Loan default risk
Decision: ${label}
Default probability: ${(prob * 100).toFixed(1)}% (threshold ${(thr * 100).toFixed(1)}%)
Applicant: ${d.person_age} yrs, income ${money(d.person_income)}, ${d.person_home_ownership}, employed ${d.person_emp_length} yrs
Loan: ${money(d.loan_amnt)} for ${d.loan_intent}, grade ${d.loan_grade}, ${d.loan_int_rate}% (LTI ${d.loan_percent_income})
Credit: default on file ${d.cb_person_default_on_file}, history ${d.cb_person_cred_hist_length} yrs`;
  try { await navigator.clipboard.writeText(txt); toast("Summary copied"); }
  catch (_) {
    const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("Summary copied"); } catch (__) { toast("Copy failed"); }
    ta.remove();
  }
});

// ---------- API status ----------
async function checkApi() {
  const box = $("#apiStatus"), txt = $("#apiStatusText");
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(`${API_BASE}/openapi.json`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error();
    box.className = "api-pill online"; txt.textContent = "API online";
  } catch {
    box.className = "api-pill offline"; txt.textContent = "API offline";
  }
}
checkApi();
setInterval(checkApi, 20000);

refresh();
