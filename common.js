// ============================================================
//  공통: 기본 양식, 데이터 저장소(Firebase / 데모), 유틸
// ============================================================
(function () {
  const ORG_TYPES = { high: "고등학교", univ: "대학교", org: "기관" };

  const SCALE_HELP = "5점(매우 그렇다), 4점(그렇다), 3점(보통이다), 2점(그렇지 않다), 1점(매우 그렇지 않다)";

  const uid = (p = "") => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

  // 기관 유형별 기본 응답자 정보 항목
  const DEFAULT_IDENTITY = {
    high: [
      { label: "이름", placeholder: "", required: true },
      { label: "학번", placeholder: "예: 20101", required: true },
    ],
    univ: [
      { label: "이름", placeholder: "", required: true },
      { label: "학과", placeholder: "예: 경영학과", required: true },
      { label: "학번", placeholder: "예: 20231234", required: true },
    ],
    org: [
      { label: "이름", placeholder: "", required: true },
      { label: "소속", placeholder: "예: OO일자리센터", required: false },
    ],
  };

  const DEFAULT_TEMPLATES = [
    {
      id: "ncs-camp",
      name: "NCS 문제풀이 캠프",
      intro: "프로그램에 열심히 참여해주셔서 감사합니다.\n만족도 조사도 잘 부탁드립니다:D",
      questions: [
        { id: "q1", type: "scale5", label: "해당 강의에 전반적으로 만족하셨습니까?", help: SCALE_HELP, required: true },
        { id: "q2", type: "scale5", label: "해당 강의를 통해 NCS 역량이 향상되었습니까?", help: SCALE_HELP, required: true },
        { id: "q3", type: "scale5", label: "강사님의 진행과 강의내용이 만족스러웠습니까?", help: SCALE_HELP, required: true },
        { id: "q4", type: "longtext", label: "해당 강의는 어떠셨나요? 참여 소감을 남겨주세요.", help: "배운 것, 느낀 것, 깨달은 것 등을 3줄 이상 남겨주시기 바랍니다.", required: false },
      ],
    },
    {
      id: "job-camp",
      name: "취업캠프",
      intro: "취업캠프에 참여해주셔서 감사합니다.\n더 좋은 프로그램을 위해 솔직한 의견 부탁드립니다:D",
      questions: [
        { id: "q1", type: "scale5", label: "해당 강의에 전반적으로 만족하셨습니까?", help: SCALE_HELP, required: true },
        { id: "q2", type: "scale5", label: "해당 강의가 취업 준비(자기소개서, 면접 등)에 도움이 되었습니까?", help: SCALE_HELP, required: true },
        { id: "q3", type: "scale5", label: "강사님의 진행과 강의내용이 만족스러웠습니까?", help: SCALE_HELP, required: true },
        { id: "q4", type: "scale5", label: "교육 시간과 운영 방식이 적절했습니까?", help: SCALE_HELP, required: true },
        { id: "q5", type: "scale5", label: "이 프로그램을 주변 친구에게 추천하시겠습니까?", help: SCALE_HELP, required: true },
        { id: "q6", type: "text", label: "가장 도움이 되었던 내용은 무엇인가요?", help: "", required: false },
        { id: "q7", type: "longtext", label: "참여 소감을 남겨주세요.", help: "배운 것, 느낀 것, 앞으로 실천할 것 등을 자유롭게 적어주세요.", required: false },
      ],
    },
  ];

  const QTYPES = {
    scale5: "5점 척도",
    text: "단답형",
    longtext: "서술형(긴 답변)",
    choice: "객관식(하나 선택)",
    multi: "객관식(여러 개 선택)",
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------------- 저장소 ----------------
  const cfg = window.FIREBASE_CONFIG || {};
  const DEMO = !cfg.apiKey || String(cfg.apiKey).startsWith("YOUR");

  let db = null, auth = null, ready = null;

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error("스크립트 로드 실패: " + src));
      document.head.appendChild(s);
    });
  }

  function init() {
    if (ready) return ready;
    ready = (async () => {
      if (DEMO) return;
      const v = "10.12.2";
      await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-app-compat.js`);
      await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore-compat.js`);
      await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-auth-compat.js`);
      firebase.initializeApp(cfg);
      db = firebase.firestore();
      auth = firebase.auth();
    })();
    return ready;
  }

  // 데모 저장소 (localStorage, 실패하면 메모리)
  const LS = "gml_survey_demo_v1";
  let mem = null;
  function demo() {
    // 다른 탭(응답 화면)에서 저장한 내용도 보이도록 매번 다시 읽음
    try { const fresh = JSON.parse(localStorage.getItem(LS)); if (fresh) mem = fresh; } catch (e) {}
    if (!mem) {
      if (!mem) mem = { surveys: {}, templates: {}, responses: {} };
      if (!Object.keys(mem.templates).length) DEFAULT_TEMPLATES.forEach((t) => (mem.templates[t.id] = clone(t)));
    }
    return mem;
  }
  function demoSave() { try { localStorage.setItem(LS, JSON.stringify(mem)); } catch (e) {} }

  const strip = (o) => { const c = clone(o); delete c.id; return c; };
  const byNewest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);

  async function col(name) {
    await init();
    if (DEMO) return Object.entries(demo()[name]).map(([id, v]) => ({ ...v, id }));
    const snap = await db.collection(name).get();
    return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  }
  async function getDoc(name, id) {
    await init();
    if (DEMO) { const v = demo()[name][id]; return v ? { ...clone(v), id } : null; }
    const d = await db.collection(name).doc(id).get();
    return d.exists ? { ...d.data(), id: d.id } : null;
  }
  async function saveDoc(name, obj) {
    await init();
    const data = strip(obj);
    data.updatedAt = Date.now();
    if (!data.createdAt) data.createdAt = Date.now();
    if (DEMO) {
      const id = obj.id || uid(name[0]);
      demo()[name][id] = data; demoSave(); return id;
    }
    if (obj.id) { await db.collection(name).doc(obj.id).set(data); return obj.id; }
    const ref = await db.collection(name).add(data);
    return ref.id;
  }
  async function delDoc(name, id) {
    await init();
    if (DEMO) { delete demo()[name][id]; demoSave(); return; }
    await db.collection(name).doc(id).delete();
  }

  const Store = {
    DEMO,
    init,
    listSurveys: async () => (await col("surveys")).sort(byNewest),
    getSurvey: (id) => getDoc("surveys", id),
    saveSurvey: (s) => saveDoc("surveys", s),
    async deleteSurvey(id) {
      const rs = await Store.listResponses(id);
      for (const r of rs) await delDoc("responses", r.id);
      await delDoc("surveys", id);
    },
    async listTemplates() {
      let list = await col("templates");
      if (!list.length && !DEMO) {
        for (const t of DEFAULT_TEMPLATES) await db.collection("templates").doc(t.id).set({ ...strip(t), createdAt: Date.now() });
        list = await col("templates");
      }
      return list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    },
    saveTemplate: (t) => saveDoc("templates", t),
    deleteTemplate: (id) => delDoc("templates", id),
    async addResponse(r) {
      await init();
      const data = { ...r, createdAt: Date.now() };
      if (DEMO) { demo().responses[uid("r")] = data; demoSave(); return; }
      await db.collection("responses").add(data);
    },
    async listResponses(surveyId) {
      await init();
      if (DEMO) return Object.entries(demo().responses).filter(([, v]) => v.surveyId === surveyId).map(([id, v]) => ({ ...v, id })).sort((a, b) => a.createdAt - b.createdAt);
      const snap = await db.collection("responses").where("surveyId", "==", surveyId).get();
      return snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => a.createdAt - b.createdAt);
    },
    deleteResponse: (id) => delDoc("responses", id),

    // 인증
    async onAuth(cb) {
      await init();
      if (DEMO) return cb({ email: "데모 모드", demo: true });
      auth.onAuthStateChanged((u) => cb(u));
    },
    async signIn(email, pw) {
      await init();
      if (DEMO) return;
      await auth.signInWithEmailAndPassword(email, pw);
    },
    async signOut() { if (!DEMO) await auth.signOut(); },
    // 계정은 Firebase 콘솔 > Authentication 에서 직접 추가 (로그인한 직원은 모두 관리자)
    isAdmin(user) {
      return !!user;
    },
  };

  // 날짜 → "1일차 - 10월 19일(월)"
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];
  function makeSessions(startStr, days, skipWeekend) {
    const out = [];
    if (!startStr || !days) return out;
    const [y, m, d] = startStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    let n = 0, guard = 0;
    while (n < days && guard++ < 400) {
      const w = dt.getDay();
      if (!(skipWeekend && (w === 0 || w === 6))) {
        n++;
        out.push({ id: uid("d"), label: `${n}일차 - ${dt.getMonth() + 1}월 ${dt.getDate()}일(${DOW[w]})` });
      }
      dt.setDate(dt.getDate() + 1);
    }
    return out;
  }

  function surveyTitle(s) {
    return [s.orgName, s.programName].filter(Boolean).join(" ") + " 만족도조사";
  }

  function toast(msg) {
    let t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200);
  }

  // 확인 창 (브라우저 기본 confirm 대신)
  function ask(msg, okLabel = "확인", danger = false) {
    return new Promise((res) => {
      const w = document.createElement("div");
      w.className = "modal-bg"; w.style.zIndex = 80;
      w.innerHTML = `<div class="modal" style="width:min(400px,100%)"><p style="margin:0 0 18px;white-space:pre-line;font-size:15px">${esc(msg)}</p>
        <div class="row" style="justify-content:flex-end"><button class="btn" data-v="0">취소</button><button class="btn primary" data-v="1" ${danger ? 'style="background:#c8453b;border-color:#c8453b"' : ""}>${esc(okLabel)}</button></div></div>`;
      w.onclick = (e) => {
        const v = e.target.dataset.v;
        if (v != null || e.target === w) { w.remove(); res(v === "1"); }
      };
      document.body.appendChild(w);
      w.querySelector('[data-v="1"]').focus();
    });
  }

  window.GML = { ask, ORG_TYPES, DEFAULT_IDENTITY, DEFAULT_TEMPLATES, QTYPES, SCALE_HELP, Store, uid, clone, esc, makeSessions, surveyTitle, toast };
})();
