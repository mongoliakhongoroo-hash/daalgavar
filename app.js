// daalgavar.com — main app (no build step needed)
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY, LOGIN_DOMAIN } from "./config.js";

const configured = !SUPABASE_URL.includes("YOUR-") && !SUPABASE_ANON_KEY.includes("YOUR-");
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const app = document.getElementById("app");
let me = null;           // my profile row
let leaveHook = null;    // called before leaving a page (autosave)

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const go = (hash) => { location.hash = hash; };
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rid = () => Math.random().toString(16).slice(2, 8);
const loading = () => { app.innerHTML = `<div class="spinner">Ачаалж байна…</div>`; };
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
function fmtTime(sec) { sec = sec || 0; const m = Math.floor(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} ц ${m % 60} мин` : `${m} мин`; }
function fmtDate(d) { if (!d) return "—"; const x = new Date(d); return x.toLocaleDateString("mn-MN") + " " + x.toLocaleTimeString("mn-MN", { hour: "2-digit", minute: "2-digit" }); }

const ERR = {
  bad_code: "Ангийн код буруу байна.", username_taken: "Энэ нэвтрэх нэр бүртгэлтэй байна.",
  bad_username: "Нэвтрэх нэр 3–30 латин жижиг үсэг, тоо, _ эсвэл . байна.",
  no_attempts: "Оролдлогын тоо дууссан.", already_graded: "Багш дүгнэсэн тул өөрчлөх боломжгүй.",
  forbidden: "Танд энэ үйлдлийг хийх эрх алга.", too_large: "Хариулт хэт том байна (зургаа хялбарчил).",
  "Invalid login credentials": "Нэвтрэх нэр эсвэл нууц үг буруу байна.",
};
function errText(e) { const m = e?.message || String(e); for (const k in ERR) if (m.includes(k)) return ERR[k]; return "Алдаа гарлаа: " + m; }

const BLOOM = { remember: "Санах", understand: "Ойлгох", apply: "Хэрэглэх", analyze: "Задлан шинжлэх", evaluate: "Үнэлэх", create: "Бүтээх" };
const TYPE = { mc: "Нэг сонголт", multi: "Олон сонголт", fill: "Нөхөх", tf: "Үнэн / худал", order: "Дараалал", match: "Холбох", code: "Код бичих", draw: "Зурах", open: "Чөлөөт хариулт" };
function chapterName(grade, section) {
  const n = parseInt(String(section).split(".")[0], 10);
  if (!n) return "Багшийн нэмэлт даалгавар";
  if (grade === 9) return n === 1 ? "I бүлэг. МХХТ-ийн үндсэн ойлголт" : "II бүлэг. Мэдээлэл боловсруулах технологи";
  if (n === 1) return "I бүлэг. Мэдээллийн технологийн үндсэн ойлголт";
  if (n === 2) return "II бүлэг. Мэдээлэл боловсруулах технологийн хэрэглээ";
  return `${n}-р бүлэг`;
}
function secCmp(a, b) {
  const pa = String(a.section).split(".").map(Number), pb = String(b.section).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = isNaN(pa[i]) ? 999 : (pa[i] ?? -1), y = isNaN(pb[i]) ? 999 : (pb[i] ?? -1);
    if (x !== y) return x - y;
  }
  return String(a.code || a.created_at).localeCompare(String(b.code || b.created_at));
}
const isDone = (s) => s && ["submitted", "needs_review", "graded"].includes(s.status);
const maxAttempts = (t) => t.data?.max_attempts || (["mc", "tf"].includes(t.type) ? 2 : 3);
function statusTag(t, s) {
  if (!s) return `<span class="tag">Эхлээгүй</span>`;
  if (s.status === "draft") return `<span class="tag warn">Хийж байгаа</span>`;
  if (s.status === "needs_review") return `<span class="tag warn">Багш шалгана</span>`;
  const cls = s.is_correct ? "ok" : (Number(s.score) > 0 ? "warn" : "bad");
  return `<span class="tag ${cls}">${s.score ?? 0}/${t.points} оноо</span>`;
}
function bar(pct, small) { return `<div class="progress ${small ? "small" : ""}"><span style="width:${Math.round(pct)}%"></span></div>`; }

// ---------------------------------------------------------------- auth
async function loadMe() {
  me = null;
  if (!sb) return;
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;
  const { data } = await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
  me = data;
}
function renderNav() {
  const nav = $("#topnav"), sbtn = $("#studentBtn");
  if (me) {
    sbtn.style.display = "none";
    nav.innerHTML = `<span class="who">${esc(me.full_name)} · ${me.role === "student" ? `${esc(me.grade)}-р анги` : "Багш"}</span>
      <a class="link" href="#/${me.role === "student" ? "student" : "teacher"}">Миний самбар</a>
      <button class="link" id="logoutBtn">Гарах</button>`;
    $("#logoutBtn").onclick = async () => { await sb.auth.signOut(); me = null; renderNav(); go("#/"); };
  } else {
    sbtn.style.display = "";
    nav.innerHTML = `<a href="#/login/teacher" class="link">Багш нэвтрэх</a>`;
  }
}
const toEmail = (u) => `${u.trim().toLowerCase()}@${LOGIN_DOMAIN}`;

// ---------------------------------------------------------------- router
const routes = [
  [/^\/?$/, viewHome],
  [/^\/login\/(student|teacher)$/, viewLogin],
  [/^\/signup\/student$/, viewSignupStudent],
  [/^\/signup\/teacher$/, viewSignupTeacher],
  [/^\/student$/, viewStudent, "student"],
  [/^\/task\/([\w-]+)$/, viewTask, "student"],
  [/^\/teacher$/, viewTeacher, "teacher"],
  [/^\/teacher\/class\/([\w-]+)$/, viewClass, "teacher"],
  [/^\/teacher\/class\/([\w-]+)\/student\/([\w-]+)$/, viewStudentDetail, "teacher"],
  [/^\/teacher\/task\/new$/, viewTaskEditor, "teacher"],
  [/^\/teacher\/task\/([\w-]+)\/edit$/, viewTaskEditor, "teacher"],
  [/^\/teacher\/library$/, viewLibrary, "teacher"],
  [/^\/teacher\/preview\/([\w-]+)$/, viewPreview, "teacher"],
];
async function route() {
  if (leaveHook) { try { await leaveHook(); } catch {} leaveHook = null; }
  window.scrollTo(0, 0);
  if (!sb) return viewSetup();
  const path = location.hash.replace(/^#/, "") || "/";
  for (const [re, fn, role] of routes) {
    const m = path.match(re);
    if (!m) continue;
    if (role) {
      if (!me) return go(`#/login/${role}`);
      const ok = role === "teacher" ? ["teacher", "admin"].includes(me.role) : me.role === "student";
      if (!ok) return go(me.role === "student" ? "#/student" : "#/teacher");
    }
    loading();
    try { await fn(...m.slice(1)); } catch (e) { console.error(e); app.innerHTML = `<div class="notice bad">${esc(errText(e))}</div>`; }
    return;
  }
  go("#/");
}

function viewSetup() {
  app.innerHTML = `<div class="card narrow"><h2>Тохиргоо дутуу байна</h2>
  <p><code>config.js</code> файлд Supabase-ийн <b>Project URL</b> болон <b>anon public key</b>-ээ оруулна уу. README файлын 2-р алхмыг үзнэ үү.</p></div>`;
}

// ---------------------------------------------------------------- public pages
async function viewHome() {
  if (me) return go(me.role === "student" ? "#/student" : "#/teacher");
  app.innerHTML = `
  <section class="hero">
    <h1>Мэдээлэлзүйн даалгаврын сан</h1>
    <p>1–12-р ангийн мэдээллийн технологийн хичээлийн даалгаврууд. Сурах бичгийн сэдэв бүрээр — сонгох, нөхөх, холбох, дараалуулах, зурах, код бичих даалгавар.</p>
  </section>
  <div class="grid2">
    <div class="card"><h2>Сурагч</h2>
      <p class="muted">Багшаасаа ангийн код аваад бүртгүүлээрэй. Даалгавраа хийж, ахицаа хараарай. Бүх зүйл автоматаар хадгалагдана.</p>
      <div class="actions"><a class="btn btn-student" href="#/login/student">Нэвтрэх</a><a class="btn btn-ghost" href="#/signup/student">Бүртгүүлэх</a></div></div>
    <div class="card"><h2>Багш</h2>
      <p class="muted">Анги үүсгэж код өгнө. Сурагчдын ахиц, хариултыг харж, шинэ даалгавар зохионо.</p>
      <div class="actions"><a class="btn" href="#/login/teacher">Нэвтрэх</a><a class="btn btn-ghost" href="#/signup/teacher">Бүртгүүлэх</a></div></div>
  </div>
  <div class="card"><h3>Даалгаврын төрөл — Блумын түвшнээр</h3>
    <p class="muted">Санах → Ойлгох → Хэрэглэх → Задлан шинжлэх → Үнэлэх → Бүтээх. Даалгаврууд олон янзын хэлбэртэй тул таамаглаж биш, сурч байж хийнэ.</p></div>`;
}

async function viewLogin(role) {
  if (me) return go(me.role === "student" ? "#/student" : "#/teacher");
  const isS = role === "student";
  app.innerHTML = `<div class="card narrow">
    <h2>${isS ? "Сурагч нэвтрэх" : "Багш нэвтрэх"}</h2>
    <form id="f"><label>Нэвтрэх нэр</label><input type="text" name="u" autocomplete="username" required autocapitalize="none">
    <label>Нууц үг</label><input type="password" name="p" autocomplete="current-password" required>
    <div id="msg"></div>
    <div class="actions"><button class="btn ${isS ? "btn-student" : ""}">Нэвтрэх</button>
    <a href="#/signup/${role}">Бүртгэл үүсгэх</a></div></form>
    <p class="hint">Нууц үгээ мартсан бол ${isS ? "багшдаа" : "сайтын админд"} хандана уу.</p></div>`;
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; f.querySelector("button").disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(f.u.value), password: f.p.value });
    if (error) { $("#msg").innerHTML = `<div class="notice bad">${esc(errText(error))}</div>`; f.querySelector("button").disabled = false; return; }
    await loadMe(); renderNav(); go(me?.role === "student" ? "#/student" : "#/teacher");
  };
}

function usernameOk(u) { return /^[a-z0-9_.]{3,30}$/.test(u); }

async function viewSignupStudent() {
  app.innerHTML = `<div class="card narrow"><h2>Сурагчийн бүртгэл</h2>
    <form id="f1"><label>Ангийн код (багшаасаа ав)</label>
    <input type="text" name="code" maxlength="6" placeholder="Жишээ: K7M2QX" required style="text-transform:uppercase;letter-spacing:2px">
    <div id="m1"></div><div class="actions"><button class="btn btn-student">Шалгах</button></div></form>
    <div id="step2"></div></div>`;
  $("#f1").onsubmit = async (e) => {
    e.preventDefault(); const code = e.target.code.value.trim().toUpperCase();
    const { data, error } = await sb.rpc("lookup_class", { p_code: code });
    if (error || !data?.length) { $("#m1").innerHTML = `<div class="notice bad">Ангийн код олдсонгүй. Багшаасаа дахин асуугаарай.</div>`; return; }
    const c = data[0];
    $("#m1").innerHTML = "";
    $("#step2").innerHTML = `<div class="notice ok"><b>${esc(c.school)}</b><br>${esc(c.city)}, ${esc(c.district)}<br>
      ${esc(c.grade)}-р анги · ${esc(c.class_name)} · Багш: ${esc(c.teacher)}</div>
      <form id="f2"><label>Овог, нэр</label><input type="text" name="name" required placeholder="Бат-Эрдэнэ Номин">
      <label>Нэвтрэх нэр</label><input type="text" name="u" required autocapitalize="none" placeholder="nomin.b">
      <div class="hint">Латин жижиг үсэг, тоо, цэг, доогуур зураас (3–30 тэмдэгт).</div>
      <div class="row"><div><label>Нууц үг</label><input type="password" name="p" minlength="6" required></div>
      <div><label>Нууц үг давтах</label><input type="password" name="p2" minlength="6" required></div></div>
      <div id="m2"></div><div class="actions"><button class="btn btn-student">Бүртгүүлэх</button></div></form>`;
    $("#f2").onsubmit = (ev) => doSignup(ev, { role: "student", join_code: code });
  };
}

async function viewSignupTeacher() {
  app.innerHTML = `<div class="card narrow"><h2>Багшийн бүртгэл</h2>
    <form id="f2"><label>Овог, нэр</label><input type="text" name="name" required>
    <label>Сургуулийн нэр</label><input type="text" name="school" required placeholder="Жишээ: 23-р сургууль">
    <div class="row"><div><label>Аймаг / хот</label><input type="text" name="city" required placeholder="Улаанбаатар"></div>
    <div><label>Сум / дүүрэг</label><input type="text" name="district" required placeholder="Баянзүрх"></div></div>
    <label>Нэвтрэх нэр</label><input type="text" name="u" required autocapitalize="none">
    <div class="hint">Латин жижиг үсэг, тоо, цэг, доогуур зураас (3–30 тэмдэгт).</div>
    <div class="row"><div><label>Нууц үг</label><input type="password" name="p" minlength="8" required></div>
    <div><label>Нууц үг давтах</label><input type="password" name="p2" minlength="8" required></div></div>
    <div id="m2"></div><div class="actions"><button class="btn">Бүртгүүлэх</button></div>
    <p class="hint">Багшийн бүртгэлийг сайтын админ баталгаажуулсны дараа анги үүсгэх боломжтой болно.</p></form></div>`;
  $("#f2").onsubmit = (ev) => doSignup(ev, { role: "teacher" });
}

async function doSignup(ev, extra) {
  ev.preventDefault(); const f = ev.target, msg = $("#m2", f.parentElement) || $("#m2");
  const u = f.u.value.trim().toLowerCase();
  const fail = (t) => { msg.innerHTML = `<div class="notice bad">${esc(t)}</div>`; f.querySelector("button").disabled = false; };
  f.querySelector("button").disabled = true;
  if (!usernameOk(u)) return fail(ERR.bad_username);
  if (f.p.value !== f.p2.value) return fail("Нууц үг таарахгүй байна.");
  const { data: free } = await sb.rpc("username_available", { p_username: u });
  if (free === false) return fail(ERR.username_taken);
  const meta = { ...extra, full_name: f.name.value.trim(), username: u };
  if (extra.role === "teacher") Object.assign(meta, { school: f.school.value, city: f.city.value, district: f.district.value });
  const { data, error } = await sb.auth.signUp({ email: toEmail(u), password: f.p.value, options: { data: meta } });
  if (error) return fail(errText(error));
  if (!data.session) return fail("Бүртгэл үүссэн ч нэвтрэх боломжгүй байна. Админ: Supabase → Authentication → Sign In / Providers → Email → «Confirm email»-ийг унтраана уу.");
  await loadMe(); renderNav();
  toast("Амжилттай бүртгэгдлээ!");
  go(me?.role === "student" ? "#/student" : "#/teacher");
}

// ---------------------------------------------------------------- student
async function loadStudentData() {
  const [{ data: tasks, error: e1 }, { data: subs, error: e2 }] = await Promise.all([
    sb.from("tasks").select("id,code,grade,section,section_title,title,bloom,type,points,created_by,created_at"),
    sb.from("submissions").select("task_id,status,score,is_correct,attempts,time_spent,updated_at").eq("student_id", me.id),
  ]);
  if (e1 || e2) throw (e1 || e2);
  tasks.sort(secCmp);
  const subMap = Object.fromEntries(subs.map((s) => [s.task_id, s]));
  return { tasks, subMap };
}

function progressSidebar(tasks, subMap) {
  const done = tasks.filter((t) => isDone(subMap[t.id])).length;
  const pct = tasks.length ? (done / tasks.length) * 100 : 0;
  const score = tasks.reduce((a, t) => a + Number(subMap[t.id]?.score || 0), 0);
  const maxScore = tasks.reduce((a, t) => a + t.points, 0);
  const chapters = {};
  for (const t of tasks) {
    const k = chapterName(t.grade, t.section);
    chapters[k] ??= { total: 0, done: 0 };
    chapters[k].total++; if (isDone(subMap[t.id])) chapters[k].done++;
  }
  return `<div class="card"><div class="muted">Миний ахиц</div>
    <div class="big-pct">${Math.round(pct)}%</div>${bar(pct)}
    <p class="muted" style="margin-top:8px">${done} / ${tasks.length} даалгавар · ${score} / ${maxScore} оноо</p>
    ${Object.entries(chapters).map(([k, v]) => `<div class="chap"><div class="chap-title"><span>${esc(k)}</span><span>${v.done}/${v.total}</span></div>${bar((v.done / v.total) * 100, true)}</div>`).join("")}
    </div>
    <div class="card"><div class="muted">${esc(me.school || "")}</div><div>${esc(me.city || "")}, ${esc(me.district || "")}</div><div><b>${esc(me.grade)}-р анги</b></div></div>`;
}

async function viewStudent() {
  const { tasks, subMap } = await loadStudentData();
  const bySection = [];
  for (const t of tasks) {
    const key = `${t.section}|${t.section_title || ""}`;
    let g = bySection.find((x) => x.key === key);
    if (!g) bySection.push(g = { key, section: t.section, title: t.section_title, grade: t.grade, items: [] });
    g.items.push(t);
  }
  let lastChap = "";
  const list = bySection.map((g) => {
    const chap = chapterName(g.grade, g.section);
    const head = chap !== lastChap ? `<h2 style="margin-top:22px">${esc(chap)}</h2>` : ""; lastChap = chap;
    return head + `<div class="section-block"><h3>${esc(g.section)} ${esc(g.title || "")}</h3>
      ${g.items.map((t) => `<a class="task-row" href="#/task/${t.id}"><span><span class="num">Даалгавар ${esc(t.section)}</span>${esc(t.title)}
        <br><span class="tag">${TYPE[t.type]}</span><span class="tag">${BLOOM[t.bloom]}</span></span>${statusTag(t, subMap[t.id])}</a>`).join("")}</div>`;
  }).join("");
  app.innerHTML = `<div class="layout"><aside class="sidebar">${progressSidebar(tasks, subMap)}</aside>
    <section><h1>Сайн байна уу, ${esc(me.full_name.split(" ").slice(-1)[0])}!</h1>
    ${tasks.length ? list : `<div class="notice">Одоогоор даалгавар алга байна.</div>`}</section></div>`;
}

async function viewTask(id) {
  const [{ data: t, error }, { data: s }] = await Promise.all([
    sb.from("tasks").select("*").eq("id", id).maybeSingle(),
    sb.from("submissions").select("*").eq("student_id", me.id).eq("task_id", id).maybeSingle(),
  ]);
  if (error) throw error;
  if (!t) { app.innerHTML = `<div class="notice bad">Даалгавар олдсонгүй.</div>`; return; }

  let sub = s;
  const canEdit = () => !sub || (sub.status !== "graded" && !sub.is_correct && (sub.attempts || 0) < maxAttempts(t));
  const startTime = Date.now(), baseTime = sub?.time_spent || 0;
  const elapsed = () => baseTime + Math.round((Date.now() - startTime) / 1000);

  app.innerHTML = `<p><a href="#/student">← Бүх даалгавар</a></p>
    <div class="card"><div class="muted">${esc(t.section)} ${esc(t.section_title || "")}</div>
      <h1>Даалгавар ${esc(t.section)}. ${esc(t.title)}</h1>
      <div style="margin-bottom:12px"><span class="tag">${TYPE[t.type]}</span><span class="tag">${BLOOM[t.bloom]}</span><span class="tag">${t.points} оноо</span>
      <span class="tag">Оролдлого: ${maxAttempts(t)}</span></div>
      <div class="prompt">${esc(t.prompt)}</div></div>
    <div class="card"><div id="body"></div>
      <div class="actions"><button class="btn btn-student" id="submitBtn">Илгээх</button><span class="muted" id="saveState"></span></div>
      <div id="result" class="result"></div></div>`;

  const widget = renderTaskBody(t, sub?.answer, $("#body"), { readonly: !canEdit(), onChange: () => scheduleSave() });
  let timer = null, dirty = false;
  const scheduleSave = () => { dirty = true; $("#saveState").textContent = "…"; clearTimeout(timer); timer = setTimeout(saveNow, 1500); };
  const saveNow = async () => {
    if (!dirty || !canEdit()) return; dirty = false;
    const { error } = await sb.rpc("save_draft", { p_task: t.id, p_answer: await widget.get(false), p_time: elapsed() });
    $("#saveState") && ($("#saveState").textContent = error ? "Хадгалж чадсангүй" : "Хадгалагдсан ✓");
  };
  leaveHook = async () => { clearTimeout(timer); await saveNow(); };
  const timeSaver = setInterval(() => { if (!document.hidden && $("#saveState")) { dirty = true; saveNow(); } else clearInterval(timeSaver); }, 60000);

  const showResult = (r) => {
    const el = $("#result");
    if (!sub) return;
    if (sub.status === "needs_review") el.innerHTML = `<div class="notice warn">Хариулт илгээгдлээ. Багш шалгаж оноо өгнө.</div>`;
    else if (sub.status === "graded") el.innerHTML = `<div class="notice ${sub.is_correct ? "ok" : "warn"}">Багш дүгнэсэн: <b>${sub.score}/${t.points}</b> оноо.${sub.teacher_comment ? `<br>Багшийн тайлбар: ${esc(sub.teacher_comment)}` : ""}</div>`;
    else if (sub.status === "submitted") {
      const left = maxAttempts(t) - (sub.attempts || 0);
      el.innerHTML = sub.is_correct ? `<div class="notice ok">Зөв! ${sub.score}/${t.points} оноо.</div>`
        : `<div class="notice ${Number(sub.score) > 0 ? "warn" : "bad"}">${Number(sub.score) > 0 ? "Хэсэгчлэн зөв" : "Буруу"}: ${sub.score}/${t.points} оноо. ${left > 0 ? `Дахин ${left} удаа оролдох боломжтой — сурах бичгээ дахин уншаад засаарай.` : "Оролдлого дууссан."}</div>`;
    }
    $("#submitBtn").disabled = !canEdit();
    $("#submitBtn").style.display = canEdit() ? "" : "none";
  };
  showResult();

  $("#submitBtn").onclick = async () => {
    const btn = $("#submitBtn"); btn.disabled = true; btn.textContent = "Илгээж байна…";
    try {
      const ans = await widget.get(true);
      if (ans === null) { btn.disabled = false; btn.textContent = "Илгээх"; return; }
      clearTimeout(timer); dirty = false;
      const { data, error } = await sb.rpc("submit_answer", { p_task: t.id, p_answer: ans, p_time: elapsed() });
      if (error) throw error;
      const { data: s2 } = await sb.from("submissions").select("*").eq("student_id", me.id).eq("task_id", t.id).maybeSingle();
      sub = s2; widget.setReadonly(!canEdit());
    } catch (e) { $("#result").innerHTML = `<div class="notice bad">${esc(errText(e))}</div>`; }
    btn.textContent = "Илгээх"; showResult();
  };
}

// ---------------------------------------------------------------- task widgets
// renderTaskBody returns { get(final) -> answer jsonb | null, setReadonly(bool) }
function renderTaskBody(t, saved, root, { readonly = false, onChange = () => {} } = {}) {
  const d = t.data || {};
  saved = saved || {};
  const lock = (ro) => $$("input,select,textarea,button", root).forEach((x) => { if (!x.dataset.keep) x.disabled = ro; });
  const need = (cond, msg) => { if (!cond) { toast(msg); return false; } return true; };
  let api;

  if (t.type === "mc" || t.type === "multi") {
    const multi = t.type === "multi";
    const chosen = new Set(multi ? (saved.choices || []) : [saved.choice].filter(Boolean));
    root.innerHTML = (multi ? `<p class="muted">Бүх зөв хариултыг сонго.</p>` : "") +
      shuffle(d.options || []).map((o) => `<label class="opt"><input type="${multi ? "checkbox" : "radio"}" name="opt" value="${esc(o.id)}" ${chosen.has(o.id) ? "checked" : ""}><span>${esc(o.text)}</span></label>`).join("");
    root.addEventListener("change", onChange);
    api = { get(final) {
      const v = $$("input[name=opt]:checked", root).map((x) => x.value);
      if (final && !need(v.length, "Хариултаа сонгоно уу.")) return null;
      return multi ? { choices: v } : { choice: v[0] || null };
    } };
  }
  else if (t.type === "fill") {
    const n = d.blanks || 1, vals = saved.blanks || [];
    root.innerHTML = Array.from({ length: n }, (_, i) => `<div class="blank-row"><b>${i + 1})</b><input type="text" data-i="${i}" value="${esc(vals[i] || "")}" placeholder="Хариулт ${i + 1}"></div>`).join("");
    root.addEventListener("input", onChange);
    api = { get(final) {
      const v = $$("input", root).map((x) => x.value.trim());
      if (final && !need(v.every(Boolean), "Бүх хоосон зайг бөглөнө үү.")) return null;
      return { blanks: v };
    } };
  }
  else if (t.type === "tf") {
    const vals = saved.values || [];
    root.innerHTML = (d.statements || []).map((st, i) => `<div class="tf-row"><span>${i + 1}. ${esc(st)}</span>
      <span class="seg" data-i="${i}"><button type="button" data-v="true" class="${vals[i] === true ? "on" : ""}">Үнэн</button><button type="button" data-v="false" class="${vals[i] === false ? "on" : ""}">Худал</button></span></div>`).join("")
      + (d.ask_reason ? `<label>Тайлбар (заавал биш, багш харна)</label><textarea id="reason">${esc(saved.reason || "")}</textarea>` : "");
    root.addEventListener("click", (e) => {
      const b = e.target.closest(".seg button"); if (!b || b.disabled) return;
      $$("button", b.parentElement).forEach((x) => x.classList.remove("on")); b.classList.add("on"); onChange();
    });
    root.addEventListener("input", onChange);
    api = { get(final) {
      const v = $$(".seg", root).map((s) => { const on = $("button.on", s); return on ? on.dataset.v === "true" : null; });
      if (final && !need(v.every((x) => x !== null), "Өгүүлбэр бүрт хариулна уу.")) return null;
      return { values: v, reason: $("#reason", root)?.value || "" };
    } };
  }
  else if (t.type === "order") {
    const byId = Object.fromEntries((d.items || []).map((x) => [x.id, x]));
    let order = (saved.order || []).filter((id) => byId[id]);
    if (order.length !== (d.items || []).length) order = (d.items || []).map((x) => x.id);
    const draw = () => {
      root.innerHTML = `<p class="muted">Чирж эсвэл ↑ ↓ товчоор зөв дараалалд оруул.</p><ol class="order-list">${order.map((id, i) => `
        <li class="order-item" draggable="${!readonly}" data-id="${id}"><span class="n">${i + 1}</span><span class="txt">${esc(byId[id].text)}</span>
        <button type="button" data-mv="-1" aria-label="Дээш">↑</button><button type="button" data-mv="1" aria-label="Доош">↓</button></li>`).join("")}</ol>`;
      lock(readonly);
    };
    draw();
    let dragId = null;
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-mv]"); if (!b || b.disabled) return;
      const id = b.closest("li").dataset.id, i = order.indexOf(id), j = i + Number(b.dataset.mv);
      if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]]; draw(); onChange();
    });
    root.addEventListener("dragstart", (e) => { const li = e.target.closest("li"); if (!li || readonly) return; dragId = li.dataset.id; li.classList.add("dragging"); });
    root.addEventListener("dragover", (e) => e.preventDefault());
    root.addEventListener("drop", (e) => {
      e.preventDefault(); const li = e.target.closest("li"); if (!li || !dragId || readonly) return;
      const from = order.indexOf(dragId), to = order.indexOf(li.dataset.id);
      order.splice(from, 1); order.splice(to, 0, dragId); dragId = null; draw(); onChange();
    });
    api = { get() { return { order: [...order] }; } };
  }
  else if (t.type === "match") {
    const pairs = saved.pairs || {};
    const rights = d.right || [];
    root.innerHTML = (d.left || []).map((l) => `<div class="match-row"><span>${esc(l.text)}</span>
      <select data-l="${esc(l.id)}"><option value="">— сонго —</option>${rights.map((r) => `<option value="${esc(r.id)}" ${pairs[l.id] === r.id ? "selected" : ""}>${esc(r.text)}</option>`).join("")}</select></div>`).join("");
    root.addEventListener("change", onChange);
    api = { get(final) {
      const p = {}; $$("select", root).forEach((s) => { if (s.value) p[s.dataset.l] = s.value; });
      if (final && !need(Object.keys(p).length === (d.left || []).length, "Бүх мөрийг холбоно уу.")) return null;
      return { pairs: p };
    } };
  }
  else if (t.type === "code") {
    root.innerHTML = `<label>Python код</label><textarea class="code-area" spellcheck="false">${esc(saved.code ?? d.starter ?? "")}</textarea>
      <div class="actions"><button type="button" class="btn btn-ghost" id="runBtn" data-keep="1">▶ Ажиллуулж шалгах</button>
      <span class="muted">${(d.tests || []).length} жишээ оролтоор шалгана.</span></div>
      <label>Үр дүн</label><div class="code-out" id="out">${esc((saved.outputs || []).map((o, i) => `Жишээ ${i + 1}: ${o}`).join("\n")) || "—"}</div>`;
    const ta = $("textarea", root);
    ta.addEventListener("keydown", (e) => { if (e.key === "Tab") { e.preventDefault(); const p = ta.selectionStart; ta.value = ta.value.slice(0, p) + "    " + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = p + 4; } });
    ta.addEventListener("input", onChange);
    let outputs = saved.outputs || [];
    const runAll = async () => {
      const out = $("#out", root); out.textContent = "Python ачаалж байна… (анх удаа 10–20 секунд)";
      outputs = [];
      for (const tc of d.tests || []) outputs.push(await runPython(ta.value, tc.input));
      out.textContent = (d.tests || []).map((tc, i) => `Жишээ ${i + 1} — оролт: ${tc.input.replace(/\n/g, ", ")}\n→ ${outputs[i]}`).join("\n\n");
    };
    $("#runBtn", root).onclick = async () => { await runAll(); onChange(); };
    api = { async get(final) { if (final) await runAll(); return { code: ta.value, outputs }; } };
  }
  else if (t.type === "draw") {
    const pad = drawingPad(root, { grid: !!d.grid, image: saved.image, readonly, onChange });
    api = { get(final) { return { image: pad.toImage() }; }, setReadonly: pad.setReadonly };
  }
  else {
    root.innerHTML = `<label>Хариулт</label><textarea style="min-height:160px">${esc(saved.text || "")}</textarea>`;
    root.addEventListener("input", onChange);
    api = { get(final) {
      const v = $("textarea", root).value.trim();
      if (final && !need(v.length >= 10, "Хариултаа бичнэ үү.")) return null;
      return { text: v };
    } };
  }
  const baseSet = api.setReadonly;
  api.setReadonly = (ro) => { readonly = ro; lock(ro); baseSet?.(ro); };
  lock(readonly);
  return api;
}

// ---------------------------------------------------------------- Python (Pyodide, runs in the browser)
let pyodideP = null;
function getPython() {
  if (!pyodideP) pyodideP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js";
    s.onload = async () => { try { res(await window.loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/" })); } catch (e) { rej(e); } };
    s.onerror = () => rej(new Error("Python ачаалж чадсангүй (интернэт холболтоо шалгана уу)"));
    document.head.appendChild(s);
  });
  return pyodideP;
}
async function runPython(code, input) {
  let py;
  try { py = await getPython(); } catch (e) { return "Алдаа: " + e.message; }
  const lines = String(input ?? "").split("\n");
  let out = "";
  py.setStdout({ batched: (s) => { out += s + "\n"; } });
  py.setStderr({ batched: (s) => { out += s + "\n"; } });
  py.setStdin({ stdin: () => (lines.length ? lines.shift() : null) });
  try { await py.runPythonAsync(code, { globals: py.toPy({}) }); }
  catch (e) { out += "Алдаа: " + String(e.message || e).trim().split("\n").slice(-1)[0]; }
  return out.trim();
}

// ---------------------------------------------------------------- drawing pad
function drawingPad(root, { grid, image, readonly, onChange }) {
  const W = 900, H = 560;
  const colors = ["#1f2933", "#b23b3b", "#e08a1e", "#e3c623", "#2f7d4f", "#1d6fb8", "#7a3fa8", "#8a5a33", "#ffffff"];
  root.innerHTML = `<div class="draw-tools">
    ${[["pen", "✏️ Үзэг"], ["line", "／ Шугам"], ["rect", "▭ Тэгш өнцөгт"], ["circle", "◯ Тойрог"], ["fillrect", "■ Будсан"], ["text", "T Бичвэр"], ["eraser", "⌫ Баллуур"]]
      .map(([k, l]) => `<button type="button" data-tool="${k}">${l}</button>`).join("")}
    <select id="size" style="width:auto"><option value="2">Нарийн</option><option value="5" selected>Дунд</option><option value="10">Бүдүүн</option></select>
    <button type="button" id="undo">↶ Буцаах</button><button type="button" id="clear">Цэвэрлэх</button></div>
    <div class="draw-tools">${colors.map((c) => `<button type="button" class="swatch" data-color="${c}" style="background:${c}" aria-label="өнгө"></button>`).join("")}
    <input type="text" id="txt" placeholder="Бичих үг (T хэрэгсэл)" style="max-width:240px"></div>
    <div class="canvas-wrap"><canvas class="drawing" width="${W}" height="${H}"></canvas><canvas class="drawing top" width="${W}" height="${H}"></canvas></div>
    <p class="hint">Хулгана эсвэл хуруугаараа зурна. Зураг автоматаар хадгалагдана.</p>`;
  const [bg, cv] = $$("canvas", root), bctx = bg.getContext("2d"), ctx = cv.getContext("2d");
  bctx.fillStyle = "#fff"; bctx.fillRect(0, 0, W, H);
  if (grid) {
    bctx.strokeStyle = "#e3e8ee"; bctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 20) { bctx.beginPath(); bctx.moveTo(x + .5, 0); bctx.lineTo(x + .5, H); bctx.stroke(); }
    for (let y = 0; y <= H; y += 20) { bctx.beginPath(); bctx.moveTo(0, y + .5); bctx.lineTo(W, y + .5); bctx.stroke(); }
  }
  if (image) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, W, H); img.src = image; }
  let tool = "pen", color = colors[0], drawing = false, sx = 0, sy = 0, snap = null;
  const hist = [];
  const setOn = () => { $$("[data-tool]", root).forEach((b) => b.classList.toggle("on", b.dataset.tool === tool)); $$(".swatch", root).forEach((b) => b.classList.toggle("on", b.dataset.color === color)); };
  setOn();
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || readonly) return;
    if (b.dataset.tool) { tool = b.dataset.tool; setOn(); }
    if (b.dataset.color) { color = b.dataset.color; setOn(); }
    if (b.id === "undo" && hist.length) { ctx.putImageData(hist.pop(), 0, 0); onChange(); }
    if (b.id === "clear") { push(); ctx.clearRect(0, 0, W, H); onChange(); }
  });
  const push = () => { hist.push(ctx.getImageData(0, 0, W, H)); if (hist.length > 25) hist.shift(); };
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  const style = () => { const s = Number($("#size", root).value); ctx.lineWidth = s; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = color; ctx.fillStyle = color; return s; };
  cv.addEventListener("pointerdown", (e) => {
    if (readonly) return;
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    [sx, sy] = pos(e); push(); style();
    if (tool === "text") {
      const txt = $("#txt", root).value.trim(); if (!txt) { hist.pop(); toast("Эхлээд бичих үгээ оруулна уу."); return; }
      ctx.globalCompositeOperation = "source-over";
      ctx.font = `${12 + Number($("#size", root).value) * 3}px "PT Sans", Arial`; ctx.fillText(txt, sx, sy); onChange(); return;
    }
    drawing = true; snap = ctx.getImageData(0, 0, W, H);
    ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    if (tool === "eraser") ctx.lineWidth *= 3;
    ctx.beginPath(); ctx.moveTo(sx, sy);
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const [x, y] = pos(e);
    if (tool === "pen" || tool === "eraser") { ctx.lineTo(x, y); ctx.stroke(); return; }
    ctx.putImageData(snap, 0, 0); style(); ctx.beginPath();
    if (tool === "line") { ctx.moveTo(sx, sy); ctx.lineTo(x, y); ctx.stroke(); }
    if (tool === "rect") ctx.strokeRect(sx, sy, x - sx, y - sy);
    if (tool === "fillrect") ctx.fillRect(sx, sy, x - sx, y - sy);
    if (tool === "circle") { ctx.ellipse((sx + x) / 2, (sy + y) / 2, Math.abs(x - sx) / 2, Math.abs(y - sy) / 2, 0, 0, Math.PI * 2); ctx.stroke(); }
  });
  const end = () => { if (!drawing) return; drawing = false; ctx.globalCompositeOperation = "source-over"; onChange(); };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  return {
    toImage() {
      const o = document.createElement("canvas"); o.width = W; o.height = H;
      const c = o.getContext("2d"); c.drawImage(bg, 0, 0); c.drawImage(cv, 0, 0);
      return o.toDataURL("image/jpeg", 0.75);
    },
    setReadonly(ro) { readonly = ro; },
  };
}

// ---------------------------------------------------------------- answer summary (for teachers)
function answerSummary(t, a, key) {
  if (!a) return `<span class="muted">Хариулаагүй</span>`;
  const d = t.data || {}, opt = (id) => (d.options || []).find((o) => o.id === id)?.text ?? "?";
  const mark = (ok) => (ok === undefined ? "" : ok ? ` <span class="tag ok">✓</span>` : ` <span class="tag bad">✗</span>`);
  switch (t.type) {
    case "mc": return esc(opt(a.choice)) + (key ? mark(a.choice === key.correct) : "");
    case "multi": return (a.choices || []).map(opt).map(esc).join("; ") || "—";
    case "fill": return (a.blanks || []).map((b, i) => `${i + 1}) ${esc(b)}${key ? mark((key.blanks?.[i] || []).some((x) => x.trim().toLowerCase() === String(b).trim().toLowerCase())) : ""}`).join("<br>");
    case "tf": return (d.statements || []).map((s, i) => `${i + 1}. ${a.values?.[i] === true ? "Үнэн" : a.values?.[i] === false ? "Худал" : "—"}${key ? mark(a.values?.[i] === key.values?.[i]) : ""}`).join("<br>") + (a.reason ? `<br><i>Тайлбар:</i> ${esc(a.reason)}` : "");
    case "order": { const by = Object.fromEntries((d.items || []).map((x) => [x.id, x.text])); return (a.order || []).map((id, i) => `${i + 1}. ${esc(by[id])}${key ? mark(key.order?.[i] === id) : ""}`).join("<br>"); }
    case "match": { const R = Object.fromEntries((d.right || []).map((x) => [x.id, x.text])); return (d.left || []).map((l) => `${esc(l.text)} → ${esc(R[a.pairs?.[l.id]] ?? "—")}${key ? mark(key.pairs?.[l.id] === a.pairs?.[l.id]) : ""}`).join("<br>"); }
    case "code": return `<pre class="code-out">${esc(a.code || "")}</pre><div class="muted">Гаралт: ${esc((a.outputs || []).join(" | "))}</div>`;
    case "draw": return a.image ? `<img class="drawn-img" src="${a.image}" alt="Сурагчийн зураг">` : "—";
    default: return `<div style="white-space:pre-line">${esc(a.text || "")}</div>`;
  }
}
function keySummary(t, key) {
  if (!key) return "";
  const d = t.data || {}, opt = (id) => (d.options || []).find((o) => o.id === id)?.text ?? "?";
  switch (t.type) {
    case "mc": return esc(opt(key.correct));
    case "multi": return (key.correct || []).map(opt).map(esc).join("; ");
    case "fill": return (key.blanks || []).map((b, i) => `${i + 1}) ${esc(b.join(" / "))}`).join("<br>");
    case "tf": return (key.values || []).map((v, i) => `${i + 1}. ${v ? "Үнэн" : "Худал"}`).join("<br>");
    case "order": { const by = Object.fromEntries((d.items || []).map((x) => [x.id, x.text])); return (key.order || []).map((id, i) => `${i + 1}. ${esc(by[id])}`).join("<br>"); }
    case "match": { const R = Object.fromEntries((d.right || []).map((x) => [x.id, x.text])); return (d.left || []).map((l) => `${esc(l.text)} → ${esc(R[key.pairs?.[l.id]])}`).join("<br>"); }
    case "code": return (d.tests || []).map((tc, i) => `Оролт: ${esc(tc.input.replace(/\n/g, ", "))} → ${esc(key.outputs?.[i])}`).join("<br>");
    default: return `<span class="muted">Багш үнэлнэ</span>`;
  }
}

// ---------------------------------------------------------------- teacher
async function viewTeacher() {
  if (!me.approved) {
    app.innerHTML = `<div class="card narrow"><h2>Бүртгэл хүлээгдэж байна</h2>
      <p>Таны багшийн бүртгэлийг сайтын админ баталгаажуулсны дараа анги үүсгэх, даалгавар нэмэх боломжтой болно.</p>
      <p class="muted">Нэвтрэх нэр: <b>${esc(me.username)}</b></p>
      <div class="actions"><button class="btn btn-ghost" onclick="location.reload()">Дахин шалгах</button></div></div>`;
    return;
  }
  const [{ data: classes }, { data: myTasks }, { data: studs }] = await Promise.all([
    sb.from("classes").select("*").eq("teacher_id", me.id).order("grade").order("name"),
    sb.from("tasks").select("id,grade,section,title,type,bloom,points,created_at").eq("created_by", me.id).order("created_at", { ascending: false }),
    sb.from("profiles").select("id,class_id").eq("role", "student"),
  ]);
  const count = {}; (studs || []).forEach((s) => { count[s.class_id] = (count[s.class_id] || 0) + 1; });
  app.innerHTML = `<h1>Багшийн самбар</h1>
    <div class="card"><h2>Миний ангиуд</h2>
      ${classes?.length ? `<div class="table-wrap"><table><tr><th>Анги</th><th>Сургууль</th><th>Ангийн код</th><th>Сурагч</th></tr>
      ${classes.map((c) => `<tr class="clickable" data-href="#/teacher/class/${c.id}"><td><b>${esc(c.grade)}-р анги · ${esc(c.name)}</b></td><td>${esc(c.school)}<br><span class="muted">${esc(c.city)}, ${esc(c.district)}</span></td><td class="code-box" style="font-size:1.1rem">${esc(c.join_code)}</td><td>${count[c.id] || 0}</td></tr>`).join("")}</table></div>`
      : `<p class="muted">Анги үүсгээгүй байна.</p>`}
      <h3 style="margin-top:20px">Шинэ анги үүсгэх</h3>
      <form id="cf"><div class="row">
        <div><label>Сургууль</label><input type="text" name="school" value="${esc(me.school || "")}" required></div>
        <div><label>Анги (дугаар)</label><select name="grade">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === 6 ? "selected" : ""}>${i + 1}-р анги</option>`).join("")}</select></div>
        <div><label>Аймаг / хот</label><input type="text" name="city" value="${esc(me.city || "")}" required></div>
        <div><label>Сум / дүүрэг</label><input type="text" name="district" value="${esc(me.district || "")}" required></div>
        <div><label>Бүлэг (жишээ: а, б, 6А)</label><input type="text" name="name" required></div></div>
        <div class="actions"><button class="btn">Анги үүсгэх</button></div></form></div>
    <div class="card"><h2>Даалгавар</h2>
      <div class="actions" style="margin-top:0"><a class="btn" href="#/teacher/task/new">+ Шинэ даалгавар зохиох</a><a class="btn btn-ghost" href="#/teacher/library">Сурах бичгийн даалгаврууд</a></div>
      ${myTasks?.length ? `<div class="table-wrap" style="margin-top:14px"><table><tr><th>Даалгавар</th><th>Анги</th><th>Төрөл</th><th></th></tr>
      ${myTasks.map((t) => `<tr><td><b>${esc(t.section)}</b> ${esc(t.title)}</td><td>${t.grade}</td><td>${TYPE[t.type]}<br><span class="muted">${BLOOM[t.bloom]}</span></td>
        <td style="white-space:nowrap"><a class="btn btn-small btn-ghost" href="#/teacher/preview/${t.id}">Харах</a> <a class="btn btn-small btn-ghost" href="#/teacher/task/${t.id}/edit">Засах</a> <button class="btn btn-small btn-danger" data-del="${t.id}">Устгах</button></td></tr>`).join("")}</table></div>`
      : `<p class="muted" style="margin-top:12px">Та өөрөө даалгавар зохиогоогүй байна.</p>`}</div>`;
  $$("tr.clickable").forEach((r) => (r.onclick = () => go(r.dataset.href)));
  $("#cf").onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    const { error } = await sb.from("classes").insert({ school: f.school.value.trim(), city: f.city.value.trim(), district: f.district.value.trim(), grade: Number(f.grade.value), name: f.name.value.trim() });
    if (error) return toast(errText(error));
    toast("Анги үүслээ"); viewTeacher();
  };
  $$("[data-del]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Энэ даалгаврыг устгах уу? Сурагчдын хариулт мөн устна.")) return;
    const { error } = await sb.from("tasks").delete().eq("id", b.dataset.del);
    if (error) return toast(errText(error));
    viewTeacher();
  }));
}

async function classTasks(cls) {
  const [{ data: book }, { data: assigned }] = await Promise.all([
    sb.from("tasks").select("id,code,grade,section,section_title,title,type,bloom,points,data,created_at").is("created_by", null).eq("grade", cls.grade),
    sb.from("class_tasks").select("task_id, tasks(id,code,grade,section,section_title,title,type,bloom,points,data,created_at)").eq("class_id", cls.id),
  ]);
  const all = [...(book || []), ...(assigned || []).map((x) => x.tasks).filter(Boolean)];
  const uniq = Object.values(Object.fromEntries(all.map((t) => [t.id, t])));
  return uniq.sort(secCmp);
}

async function viewClass(cid) {
  const { data: cls } = await sb.from("classes").select("*").eq("id", cid).maybeSingle();
  if (!cls) { app.innerHTML = `<div class="notice bad">Анги олдсонгүй.</div>`; return; }
  const [{ data: students }, tasks, { data: myTasks }, { data: assigned }] = await Promise.all([
    sb.from("profiles").select("id,full_name,username,created_at").eq("class_id", cid).order("full_name"),
    classTasks(cls),
    sb.from("tasks").select("id,section,title,grade,type").eq("created_by", me.id).order("created_at", { ascending: false }),
    sb.from("class_tasks").select("task_id").eq("class_id", cid),
  ]);
  const ids = (students || []).map((s) => s.id);
  const { data: subs } = ids.length ? await sb.from("submissions").select("student_id,task_id,status,score,is_correct,time_spent,updated_at").in("student_id", ids) : { data: [] };
  const taskIds = new Set(tasks.map((t) => t.id)), maxScore = tasks.reduce((a, t) => a + t.points, 0);
  const assignedSet = new Set((assigned || []).map((a) => a.task_id));
  const rows = (students || []).map((s) => {
    const mine = (subs || []).filter((x) => x.student_id === s.id && taskIds.has(x.task_id));
    const done = mine.filter(isDone).length, score = mine.reduce((a, x) => a + Number(x.score || 0), 0);
    const review = mine.filter((x) => x.status === "needs_review").length;
    const time = mine.reduce((a, x) => a + (x.time_spent || 0), 0);
    const last = mine.map((x) => x.updated_at).sort().pop();
    const pct = tasks.length ? (done / tasks.length) * 100 : 0;
    return `<tr class="clickable" data-href="#/teacher/class/${cid}/student/${s.id}"><td><b>${esc(s.full_name)}</b><br><span class="muted">${esc(s.username)}</span></td>
      <td style="min-width:150px">${bar(pct, true)}<span class="muted">${done}/${tasks.length} · ${Math.round(pct)}%</span></td>
      <td>${score}/${maxScore}</td><td>${review ? `<span class="tag warn">${review}</span>` : "—"}</td><td>${fmtTime(time)}</td><td>${fmtDate(last)}</td></tr>`;
  }).join("");
  app.innerHTML = `<p><a href="#/teacher">← Багшийн самбар</a></p>
    <div class="card"><h1>${esc(cls.grade)}-р анги · ${esc(cls.name)}</h1>
      <p class="muted">${esc(cls.school)} · ${esc(cls.city)}, ${esc(cls.district)}</p>
      <div>Ангийн код: <span class="code-box" id="code">${esc(cls.join_code)}</span></div>
      <p class="hint">Сурагчид энэ кодоор бүртгүүлнэ. Шинэ код үүсгэвэл хуучин код ажиллахаа болино (бүртгүүлсэн сурагчид хэвээр үлдэнэ).</p>
      <div class="actions"><button class="btn btn-ghost btn-small" id="copy">Хуулах</button><button class="btn btn-ghost btn-small" id="regen">Шинэ код үүсгэх</button><button class="btn btn-danger btn-small" id="delc">Анги устгах</button></div></div>
    <div class="card"><h2>Сурагчдын ахиц</h2>
      ${students?.length ? `<div class="table-wrap"><table><tr><th>Сурагч</th><th>Ахиц</th><th>Оноо</th><th>Шалгах</th><th>Зарцуулсан</th><th>Сүүлд</th></tr>${rows}</table></div>`
      : `<p class="muted">Одоогоор сурагч бүртгүүлээгүй байна. Ангийн кодоо сурагчдад өгөөрэй.</p>`}</div>
    <div class="card"><h2>Нэмэлт даалгавар өгөх</h2>
      <p class="muted">Сурах бичгийн ${esc(cls.grade)}-р ангийн ${tasks.filter((t) => !t.created_by && t.code).length} даалгавар автоматаар харагдана. Өөрийн зохиосон даалгавраа энд сонгож өгнө.</p>
      ${myTasks?.length ? myTasks.map((t) => `<label class="opt" style="font-weight:400"><input type="checkbox" data-assign="${t.id}" ${assignedSet.has(t.id) ? "checked" : ""}><span><b>${esc(t.section)}</b> ${esc(t.title)} <span class="muted">(${t.grade}-р анги · ${TYPE[t.type]})</span></span></label>`).join("")
      : `<p><a href="#/teacher/task/new">+ Шинэ даалгавар зохиох</a></p>`}</div>`;
  $$("tr.clickable").forEach((r) => (r.onclick = () => go(r.dataset.href)));
  $("#copy").onclick = () => navigator.clipboard?.writeText(cls.join_code).then(() => toast("Хуулсан"));
  $("#regen").onclick = async () => {
    if (!confirm("Шинэ код үүсгэх үү? Хуучин код ажиллахаа болино.")) return;
    const { data, error } = await sb.rpc("regenerate_code", { p_class: cid });
    if (error) return toast(errText(error)); $("#code").textContent = data; toast("Шинэ код: " + data);
  };
  $("#delc").onclick = async () => {
    if (!confirm("Ангийг устгах уу? Сурагчид ангигүй болно.")) return;
    const { error } = await sb.from("classes").delete().eq("id", cid);
    if (error) return toast(errText(error)); go("#/teacher");
  };
  $$("[data-assign]").forEach((c) => (c.onchange = async () => {
    const { error } = await sb.rpc("set_assignment", { p_class: cid, p_task: c.dataset.assign, p_on: c.checked });
    if (error) { toast(errText(error)); c.checked = !c.checked; } else toast(c.checked ? "Даалгавар өгөгдлөө" : "Даалгавар хасагдлаа");
  }));
}

async function viewStudentDetail(cid, sid) {
  const [{ data: cls }, { data: st }] = await Promise.all([
    sb.from("classes").select("*").eq("id", cid).maybeSingle(),
    sb.from("profiles").select("*").eq("id", sid).maybeSingle(),
  ]);
  if (!cls || !st) { app.innerHTML = `<div class="notice bad">Олдсонгүй.</div>`; return; }
  const tasks = await classTasks(cls);
  const [{ data: subs }, { data: keys }] = await Promise.all([
    sb.from("submissions").select("*").eq("student_id", sid),
    sb.from("task_answers").select("*").in("task_id", tasks.map((t) => t.id)),
  ]);
  const S = Object.fromEntries((subs || []).map((s) => [s.task_id, s])), K = Object.fromEntries((keys || []).map((k) => [k.task_id, k.answer]));
  const done = tasks.filter((t) => isDone(S[t.id])).length;
  app.innerHTML = `<p><a href="#/teacher/class/${cid}">← ${esc(cls.grade)}-р анги · ${esc(cls.name)}</a></p>
    <div class="card"><h1>${esc(st.full_name)}</h1><p class="muted">${esc(st.username)} · ${esc(st.school)} · ${esc(cls.grade)}-р анги ${esc(cls.name)}</p>
    ${bar(tasks.length ? done / tasks.length * 100 : 0)}<p class="muted" style="margin-top:6px">${done}/${tasks.length} даалгавар гүйцэтгэсэн</p></div>
    ${tasks.map((t) => { const s = S[t.id]; return `<div class="card">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h3>Даалгавар ${esc(t.section)}. ${esc(t.title)}</h3>${statusTag(t, s)}</div>
      <div><span class="tag">${TYPE[t.type]}</span><span class="tag">${BLOOM[t.bloom]}</span>${s ? `<span class="muted"> · ${fmtTime(s.time_spent)} · ${s.attempts} оролдлого · ${fmtDate(s.updated_at)}</span>` : ""}</div>
      ${s && s.status !== "draft" ? `<div style="margin-top:10px"><b>Хариулт:</b><br>${answerSummary(t, s.answer, K[t.id])}</div>
        ${["draw", "open", "tf"].includes(t.type) || s.status === "needs_review" ? "" : ""}
        <details style="margin-top:8px"><summary class="muted">Зөв хариулт</summary>${keySummary(t, K[t.id])}</details>
        <form class="grade-form" data-task="${t.id}" style="margin-top:10px"><div class="row">
          <div><label>Оноо (0–${t.points})</label><input type="number" name="score" min="0" max="${t.points}" value="${s.score ?? ""}"></div>
          <div><label>Тайлбар</label><input type="text" name="comment" value="${esc(s.teacher_comment || "")}"></div></div>
          <div class="actions"><button class="btn btn-small">${s.status === "needs_review" ? "Дүгнэх" : "Оноо засах"}</button><button type="button" class="btn btn-small btn-ghost" data-reset="${t.id}">Дахин хийлгэх</button></div></form>`
      : s ? `<p class="muted" style="margin-top:8px">Хийж байгаа (илгээгээгүй).</p>` : ""}</div>`; }).join("")}`;
  $$(".grade-form").forEach((f) => (f.onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.rpc("grade_submission", { p_student: sid, p_task: f.dataset.task, p_score: Number(f.score.value || 0), p_comment: f.comment.value });
    if (error) return toast(errText(error)); toast("Хадгаллаа"); viewStudentDetail(cid, sid);
  }));
  $$("[data-reset]").forEach((b) => (b.onclick = async () => {
    if (!confirm("Сурагч энэ даалгаврыг дахин хийх боломжтой болох уу?")) return;
    const { error } = await sb.rpc("reset_submission", { p_student: sid, p_task: b.dataset.reset });
    if (error) return toast(errText(error)); viewStudentDetail(cid, sid);
  }));
}

async function viewLibrary() {
  const grade = Number(sessionStorage.getItem("libGrade") || 6);
  const { data: tasks } = await sb.from("tasks").select("id,code,grade,section,section_title,title,type,bloom,points,created_at").is("created_by", null).eq("grade", grade);
  (tasks || []).sort(secCmp);
  app.innerHTML = `<p><a href="#/teacher">← Багшийн самбар</a></p><div class="card"><h1>Сурах бичгийн даалгаврууд</h1>
    <label>Анги</label><select id="g" style="max-width:200px">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === grade ? "selected" : ""}>${i + 1}-р анги</option>`).join("")}</select>
    <p class="hint">Тухайн ангийн бүх ангид эдгээр даалгавар автоматаар харагдана.</p></div>
    ${tasks?.length ? tasks.map((t) => `<a class="task-row" href="#/teacher/preview/${t.id}"><span><span class="num">${esc(t.section)}</span>${esc(t.title)}<br><span class="tag">${TYPE[t.type]}</span><span class="tag">${BLOOM[t.bloom]}</span></span><span class="muted">${t.points} оноо</span></a>`).join("")
    : `<div class="notice">Энэ ангийн даалгавар хараахан нэмэгдээгүй байна.</div>`}`;
  $("#g").onchange = (e) => { sessionStorage.setItem("libGrade", e.target.value); viewLibrary(); };
}

async function viewPreview(id) {
  const [{ data: t }, { data: k }] = await Promise.all([
    sb.from("tasks").select("*").eq("id", id).maybeSingle(),
    sb.from("task_answers").select("answer").eq("task_id", id).maybeSingle(),
  ]);
  if (!t) { app.innerHTML = `<div class="notice bad">Олдсонгүй.</div>`; return; }
  app.innerHTML = `<p><a href="javascript:history.back()">← Буцах</a></p>
    <div class="notice">Урьдчилан харах — сурагчид ингэж харагдана.</div>
    <div class="card"><div class="muted">${t.grade}-р анги · ${esc(t.section)} ${esc(t.section_title || "")}</div>
    <h1>Даалгавар ${esc(t.section)}. ${esc(t.title)}</h1>
    <div style="margin-bottom:12px"><span class="tag">${TYPE[t.type]}</span><span class="tag">${BLOOM[t.bloom]}</span><span class="tag">${t.points} оноо</span></div>
    <div class="prompt">${esc(t.prompt)}</div></div>
    <div class="card"><div id="body"></div></div>
    <div class="card"><h3>Зөв хариулт</h3>${keySummary(t, k?.answer)}</div>`;
  renderTaskBody(t, null, $("#body"));
}

// ---------------------------------------------------------------- task editor
const EDIT_HELP = {
  mc: "Мөр бүрт нэг сонголт. Зөв хариултын өмнө * тавь (зөвхөн нэг).\nЖишээ:\n*Параметр\nОрчин\nЗагвар",
  multi: "Мөр бүрт нэг сонголт. Зөв хариулт бүрийн өмнө * тавь.\nЖишээ:\n*Google Chrome\n*Firefox\nPaint",
  fill: "Даалгаврын текстэд хоосон зайг ___ гэж бич. Энд мөр бүрт нэг хоосон зайн зөв хариулт; хэд хэдэн зөв хувилбарыг | -ээр тусгаарла.\nЖишээ:\nорчин\nnum lock|numlock",
  tf: "Мөр бүрт нэг өгүүлбэр. Үнэн бол + , худал бол - тэмдгээр эхлүүл.\nЖишээ:\n+ Интернэт бол сүлжээ юм.\n- Вирус ашигтай программ.",
  order: "Алхмуудыг ЗӨВ дарааллаар нь мөр мөрөөр бич. Сурагчид холилдож харагдана.",
  match: "Мөр бүрт: зүүн тал = баруун тал\nЖишээ:\nCtrl+S = Хадгалах\nCtrl+V = Буулгах",
  code: "Мөр бүрт нэг шалгах жишээ: оролт => зөв гаралт. Олон мөр оролтыг \\n гэж бич.\nЖишээ:\n3\\n8 => 3\n5 => 15",
  draw: "Сурагч зурж илгээнэ, та оноо өгнө.",
  open: "Сурагч чөлөөтэй бичиж илгээнэ, та оноо өгнө.",
};
function parseSpec(type, text, starter, grid) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const fail = (m) => { throw new Error(m); };
  if (type === "mc" || type === "multi") {
    if (lines.length < 2) fail("Дор хаяж 2 сонголт бич.");
    const opts = lines.map((l) => ({ id: rid(), text: l.replace(/^\*\s*/, ""), ok: l.startsWith("*") }));
    const corr = opts.filter((o) => o.ok).map((o) => o.id);
    if (type === "mc" && corr.length !== 1) fail("Нэг сонголтын даалгаварт яг нэг * байх ёстой.");
    if (type === "multi" && !corr.length) fail("Дор хаяж нэг зөв хариултыг * -ээр тэмдэглэ.");
    return { data: { options: shuffle(opts.map(({ id, text }) => ({ id, text }))) }, answer: type === "mc" ? { correct: corr[0] } : { correct: corr } };
  }
  if (type === "fill") { if (!lines.length) fail("Зөв хариултаа бич."); return { data: { blanks: lines.length }, answer: { blanks: lines.map((l) => l.split("|").map((x) => x.trim()).filter(Boolean)) } }; }
  if (type === "tf") {
    if (!lines.every((l) => /^[+-]/.test(l))) fail("Мөр бүрийг + эсвэл - тэмдгээр эхлүүл.");
    return { data: { statements: lines.map((l) => l.slice(1).trim()), ask_reason: true }, answer: { values: lines.map((l) => l[0] === "+") } };
  }
  if (type === "order") {
    if (lines.length < 3) fail("Дор хаяж 3 алхам бич.");
    const items = lines.map((l) => ({ id: rid(), text: l })); let sh;
    do { sh = shuffle(items); } while (sh.every((x, i) => x.id === items[i].id));
    return { data: { items: sh }, answer: { order: items.map((x) => x.id) } };
  }
  if (type === "match") {
    const pairs = lines.map((l) => { const i = l.indexOf("="); if (i < 1) fail("Мөр бүрт «зүүн = баруун» гэж бич."); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
    const rmap = {}; pairs.forEach(([, r]) => { rmap[r] ??= rid(); });
    const left = pairs.map(([l]) => ({ id: rid(), text: l }));
    return { data: { left, right: shuffle(Object.entries(rmap).map(([text, id]) => ({ id, text }))) }, answer: { pairs: Object.fromEntries(left.map((L, i) => [L.id, rmap[pairs[i][1]]])) } };
  }
  if (type === "code") {
    const tests = lines.map((l) => { const i = l.indexOf("=>"); if (i < 0) fail("Мөр бүрт «оролт => гаралт» гэж бич."); return [l.slice(0, i).trim().replace(/\\n/g, "\n"), l.slice(i + 2).trim()]; });
    if (!tests.length) fail("Дор хаяж нэг шалгах жишээ бич.");
    return { data: { lang: "python", starter, tests: tests.map(([input]) => ({ input })) }, answer: { outputs: tests.map(([, o]) => o) } };
  }
  if (type === "draw") return { data: { grid }, answer: {} };
  return { data: {}, answer: {} };
}
function specToText(t, a) {
  const d = t.data || {}; a = a || {};
  switch (t.type) {
    case "mc": return (d.options || []).map((o) => (o.id === a.correct ? "*" : "") + o.text).join("\n");
    case "multi": return (d.options || []).map((o) => ((a.correct || []).includes(o.id) ? "*" : "") + o.text).join("\n");
    case "fill": return (a.blanks || []).map((b) => b.join(" | ")).join("\n");
    case "tf": return (d.statements || []).map((s, i) => (a.values?.[i] ? "+ " : "- ") + s).join("\n");
    case "order": { const by = Object.fromEntries((d.items || []).map((x) => [x.id, x.text])); return (a.order || []).map((id) => by[id]).join("\n"); }
    case "match": { const R = Object.fromEntries((d.right || []).map((x) => [x.id, x.text])); return (d.left || []).map((l) => `${l.text} = ${R[a.pairs?.[l.id]] ?? ""}`).join("\n"); }
    case "code": return (d.tests || []).map((tc, i) => `${tc.input.replace(/\n/g, "\\n")} => ${a.outputs?.[i] ?? ""}`).join("\n");
    default: return "";
  }
}

async function viewTaskEditor(id) {
  if (!me.approved) return go("#/teacher");
  let t = { grade: 6, section: "", section_title: "", title: "", bloom: "apply", type: "mc", prompt: "", data: {}, points: 10 }, key = {}, assigned = new Set();
  if (id) {
    const [{ data: tt }, { data: k }, { data: ct }] = await Promise.all([
      sb.from("tasks").select("*").eq("id", id).eq("created_by", me.id).maybeSingle(),
      sb.from("task_answers").select("answer").eq("task_id", id).maybeSingle(),
      sb.from("class_tasks").select("class_id").eq("task_id", id),
    ]);
    if (!tt) { app.innerHTML = `<div class="notice bad">Олдсонгүй.</div>`; return; }
    t = tt; key = k?.answer || {}; assigned = new Set((ct || []).map((x) => x.class_id));
  }
  const { data: classes } = await sb.from("classes").select("id,grade,name,school").eq("teacher_id", me.id).order("grade");
  app.innerHTML = `<p><a href="#/teacher">← Багшийн самбар</a></p><div class="card"><h1>${id ? "Даалгавар засах" : "Шинэ даалгавар"}</h1>
    <form id="tf">
    <div class="row"><div><label>Анги</label><select name="grade">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === t.grade ? "selected" : ""}>${i + 1}-р анги</option>`).join("")}</select></div>
    <div><label>Сэдвийн дугаар (сурах бичгээр)</label><input type="text" name="section" value="${esc(t.section)}" placeholder="1.2.3" required></div></div>
    <label>Сэдвийн нэр</label><input type="text" name="section_title" value="${esc(t.section_title || "")}" placeholder="Мэдээлэл хадгалах төхөөрөмж">
    <label>Даалгаврын гарчиг</label><input type="text" name="title" value="${esc(t.title)}" required>
    <div class="row"><div><label>Блумын түвшин</label><select name="bloom">${Object.entries(BLOOM).map(([k, v]) => `<option value="${k}" ${k === t.bloom ? "selected" : ""}>${v}</option>`).join("")}</select></div>
    <div><label>Даалгаврын төрөл</label><select name="type">${Object.entries(TYPE).map(([k, v]) => `<option value="${k}" ${k === t.type ? "selected" : ""}>${v}</option>`).join("")}</select></div></div>
    <label>Даалгаврын текст (асуулт)</label><textarea name="prompt" required style="min-height:110px">${esc(t.prompt)}</textarea>
    <div id="codeStarter"><label>Эхлэх код (сурагчид харагдана)</label><textarea name="starter" class="code-area" style="min-height:120px">${esc(t.data?.starter || "")}</textarea></div>
    <div id="gridBox"><label style="font-weight:400"><input type="checkbox" name="grid" ${t.data?.grid ? "checked" : ""}> Тор (координат, график, блок схемд)</label></div>
    <div id="specBox"><label>Хариулт / сонголтууд</label><textarea name="spec" style="min-height:150px">${esc(specToText(t, key))}</textarea><div class="hint" id="help" style="white-space:pre-line"></div></div>
    <div class="row"><div><label>Оноо</label><input type="number" name="points" min="1" max="100" value="${t.points}"></div><div></div></div>
    <label>Аль ангид өгөх вэ?</label>
    ${classes?.length ? classes.map((c) => `<label class="opt" style="font-weight:400"><input type="checkbox" name="cls" value="${c.id}" ${assigned.has(c.id) ? "checked" : ""}><span>${c.grade}-р анги · ${esc(c.name)} <span class="muted">${esc(c.school)}</span></span></label>`).join("") : `<p class="muted">Анги үүсгээгүй байна.</p>`}
    <div id="m"></div><div class="actions"><button class="btn">Хадгалах</button><a class="btn btn-ghost" href="#/teacher">Болих</a></div></form></div>`;
  const f = $("#tf");
  const sync = () => {
    const ty = f.type.value;
    $("#help").textContent = EDIT_HELP[ty];
    $("#codeStarter").style.display = ty === "code" ? "" : "none";
    $("#gridBox").style.display = ty === "draw" ? "" : "none";
    f.spec.style.display = ["draw", "open"].includes(ty) ? "none" : "";
  };
  f.type.onchange = sync; sync();
  f.onsubmit = async (e) => {
    e.preventDefault();
    let built;
    try {
      built = parseSpec(f.type.value, f.spec.value, f.starter.value, f.grid.checked);
      if (f.type.value === "fill" && (f.prompt.value.match(/___/g) || []).length !== built.data.blanks) throw new Error("Текст дэх ___ тоо ба хариултын мөрийн тоо таарах ёстой.");
    } catch (err) { $("#m").innerHTML = `<div class="notice bad">${esc(err.message)}</div>`; return; }
    const payload = { grade: Number(f.grade.value), section: f.section.value.trim(), section_title: f.section_title.value.trim(), title: f.title.value.trim(), bloom: f.bloom.value, type: f.type.value, prompt: f.prompt.value, data: built.data, points: Number(f.points.value) || 10 };
    const cls = $$("input[name=cls]:checked", f).map((x) => x.value);
    const { error } = await sb.rpc("save_task", { p_id: id || null, p_task: payload, p_answer: built.answer, p_classes: cls });
    if (error) { $("#m").innerHTML = `<div class="notice bad">${esc(errText(error))}</div>`; return; }
    toast("Даалгавар хадгалагдлаа"); go("#/teacher");
  };
}

// ---------------------------------------------------------------- start
window.addEventListener("hashchange", route);
(async () => {
  await loadMe(); renderNav();
  sb?.auth.onAuthStateChange(async (ev) => { if (ev === "SIGNED_OUT") { me = null; renderNav(); } });
  route();
})();
