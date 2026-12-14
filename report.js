// ============================================================
//  결과보고서 (Ⅲ. 프로그램 만족도 조사) 만들기
//  - 화면 미리보기(HTML)와 한글(HWPX) 파일을 같은 데이터로 만든다
//  - HWPX 서식은 문제은행(question-bank)의 hwpx-template 을 같은 사이트에서 불러와 사용
// ============================================================
(function () {
  const SCALE_LABELS = ["매우 그렇다", "그렇다", "보통이다", "그렇지 않다", "전혀 그렇지 않다"]; // 5,4,3,2,1점
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const f2 = (v) => (v == null ? "-" : v.toFixed(2));

  // "1일차 - 10월 19일(월)" → { n: 1, date: "10월 19일(월)" }
  function parseLabel(label, i) {
    const m = String(label || "").match(/^\s*(\d+)\s*일차\s*-?\s*(.*)$/);
    return m ? { n: +m[1], date: m[2].trim() } : { n: i + 1, date: String(label || "").trim() };
  }

  // 학번 20101 → 학년 2, 반 1 (고등학교 5자리 학번)
  function gradeClass(r) {
    const id = r.identity || {};
    let grade = id["학년"] || "", cls = id["반"] || "";
    const sn = String(id["학번"] || "").replace(/\D/g, "");
    if ((!grade || !cls) && sn.length === 5) { grade = grade || sn[0]; cls = cls || String(+sn.slice(1, 3)); }
    return { grade: String(grade), cls: String(cls) };
  }

  // 보고서 데이터 계산
  function build(s, responses, opts = {}) {
    const sessions = (s.sessions || []).map((d, i) => ({ ...d, ...parseLabel(d.label, i), instructor: d.instructor || s.instructor || "", attendance: d.attendance === "" || d.attendance == null ? null : +d.attendance }));
    const scaleQs = (s.questions || []).filter((q) => q.type === "scale5");
    const textQ = (s.questions || []).find((q) => q.type === "longtext") || (s.questions || []).find((q) => q.type === "text");
    const scoresOf = (list) => list.flatMap((r) => scaleQs.map((q) => r.answers?.[q.id]).filter((v) => typeof v === "number"));

    // 연달아 같은 강사인 회차를 한 구간으로 묶기
    const groups = [];
    sessions.forEach((d) => {
      const g = groups[groups.length - 1];
      if (g && g.instructor === d.instructor) g.sessions.push(d); else groups.push({ instructor: d.instructor, sessions: [d] });
    });
    groups.forEach((g) => {
      const ns = g.sessions.map((d) => d.n);
      g.range = ns.length > 1 ? `${ns[0]}~${ns[ns.length - 1]}회차` : `${ns[0]}회차`;
      const labels = new Set(g.sessions.map((d) => d.label));
      g.responses = responses.filter((r) => labels.has(r.session));
      g.score = avg(scoresOf(g.responses));
    });
    // 일차 없는 설문(1회성 특강)
    const all = responses;

    const grades = all.map((r) => gradeClass(r).grade).filter(Boolean);
    const mode = grades.sort((a, b) => grades.filter((v) => v === b).length - grades.filter((v) => v === a).length)[0] || "";
    const grade = opts.grade ?? s.reportGrade ?? mode;

    const questions = scaleQs.map((q) => {
      const ns = all.map((r) => r.answers?.[q.id]).filter((v) => typeof v === "number");
      return { label: q.label, avg: avg(ns), counts: [5, 4, 3, 2, 1].map((v) => ns.filter((x) => x === v).length) };
    });

    const comments = groups.map((g) => ({
      range: g.range, instructor: g.instructor,
      rows: textQ ? g.responses.filter((r) => String(r.answers?.[textQ.id] || "").trim()).map((r) => ({ ...gradeClass(r), name: (r.identity || {})["이름"] || "", text: String(r.answers[textQ.id]).trim() })) : [],
    }));
    if (!sessions.length && textQ) comments.push({ range: "", instructor: s.instructor || "", rows: all.filter((r) => String(r.answers?.[textQ.id] || "").trim()).map((r) => ({ ...gradeClass(r), name: (r.identity || {})["이름"] || "", text: String(r.answers[textQ.id]).trim() })) });

    const attTotal = sessions.reduce((a, d) => a + (d.attendance || 0), 0);
    return {
      program: s.programName || "프로그램", org: s.orgName || "", grade,
      sessions, groups, questions, comments,
      total: { attendance: sessions.some((d) => d.attendance != null) ? attTotal : null, responses: all.length, score: avg(scoresOf(all)) },
      missingAttendance: sessions.filter((d) => d.attendance == null).length,
      hasText: !!textQ,
    };
  }

  // ---------------- 막대그래프 (PNG) ----------------
  function chartCanvas(counts, scale = 2) {
    const W = 420, H = 190, pad = { l: 34, r: 10, t: 16, b: 30 };
    const c = document.createElement("canvas"); c.width = W * scale; c.height = H * scale;
    const g = c.getContext("2d"); g.scale(scale, scale);
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    const max = Math.max(10, Math.ceil(Math.max(...counts) / 10) * 10);
    const ih = H - pad.t - pad.b, iw = W - pad.l - pad.r;
    g.font = "11px 'Malgun Gothic', sans-serif"; g.textAlign = "right"; g.textBaseline = "middle";
    for (let v = 0; v <= max; v += 10) {
      const y = pad.t + ih - (v / max) * ih;
      g.strokeStyle = v ? "#d9d9d9" : "#888"; g.lineWidth = 1; g.beginPath(); g.moveTo(pad.l, y); g.lineTo(W - pad.r, y); g.stroke();
      g.fillStyle = "#555"; g.fillText(String(v), pad.l - 6, y);
    }
    const slot = iw / counts.length, bw = slot * 0.42;
    counts.forEach((v, i) => {
      const x = pad.l + slot * i + (slot - bw) / 2, h = (v / max) * ih, y = pad.t + ih - h;
      g.fillStyle = "#e8a9b0"; g.fillRect(x, y, bw, h);
      g.fillStyle = "#333"; g.textAlign = "center"; g.textBaseline = "bottom"; g.fillText(String(v), x + bw / 2, y - 3);
      g.textBaseline = "top"; g.fillStyle = "#555"; g.fillText(SCALE_LABELS[i].replace("그렇지 않다", "아니다"), pad.l + slot * i + slot / 2, pad.t + ih + 7);
    });
    return c;
  }

  // ---------------- 화면 미리보기 ----------------
  function renderHtml(m) {
    const P = esc(m.program);
    const tbl = (inner, cls = "") => `<table class="rp-t ${cls}">${inner}</table>`;
    const sessRows = m.groups.map((g) => g.sessions.map((d, k) => `<tr>
        ${g === m.groups[0] && k === 0 ? `<td rowspan="${m.sessions.length}">${esc(m.grade)}</td>` : ""}
        <td>[${d.n}회차] ${esc(d.date)}</td><td>${esc(d.instructor)}</td><td>${d.attendance ?? '<span class="rp-miss">입력 필요</span>'}</td>
        ${k === 0 ? `<td rowspan="${g.sessions.length}">${g.responses.length}</td>` : ""}</tr>`).join("")).join("");
    const grpRows = m.groups.map((g, i) => `<tr>${i === 0 ? `<td rowspan="${m.groups.length}">${esc(m.grade)}</td>` : ""}<td>${g.range}</td><td>${esc(g.instructor)}</td><td class="rp-blue">${f2(g.score)}</td></tr>`).join("");
    const qBlocks = m.questions.map((q, i) => `
      <h4>(${i + 1}) ${esc(q.label)}</h4>
      <div class="rp-q">
        ${tbl(`<tr><th colspan="2" class="rp-red">평균 평점 ${f2(q.avg)}</th></tr><tr><th>구분</th><th>응답수(명)</th></tr>${SCALE_LABELS.map((l, k) => `<tr><td>${l}</td><td>${q.counts[k]}</td></tr>`).join("")}`, "rp-small")}
        <img alt="" src="${chartCanvas(q.counts).toDataURL("image/png")}">
      </div>`).join("");
    const cBlocks = m.comments.map((c, i) => `
      <h4>${i + 1}) [${P}] ${c.range ? esc(c.range) + " " : ""}교육 소감문</h4>
      ${c.rows.length ? tbl(`<tr><th style="width:44px">no</th><th style="width:52px">학년</th><th style="width:44px">반</th><th style="width:80px">이름</th><th>소 감</th></tr>${c.rows.map((r, k) => `<tr><td>${k + 1}</td><td>${esc(r.grade)}</td><td>${esc(r.cls)}</td><td>${esc(r.name)}</td><td class="rp-left">${esc(r.text)}</td></tr>`).join("")}`) : '<p class="muted small">소감 응답이 없습니다.</p>'}`).join("");

    return `<div class="rp">
      <h2 class="rp-h">Ⅲ 프로그램 만족도 조사</h2>
      <h3>1. ${P} 만족도 조사</h3>
      <h4>1) ${P} 최종 결과</h4>
      ${tbl(`<tr><th>총 참여인원(누적)</th><th>만족도 조사 참여 인원 (누적)</th><th>최종 평점</th></tr><tr><td>${m.total.attendance ?? "-"}명</td><td>${m.total.responses}명</td><td class="rp-red">${f2(m.total.score)}</td></tr>`)}
      ${m.sessions.length ? `<h4>2) ${P} 회차별 참여인원</h4>
      ${tbl(`<tr><th>학년</th><th>회차</th><th>강사</th><th>출석 인원(명)</th><th>조사 인원(명)</th></tr>${sessRows}<tr><th colspan="3">총합계</th><td>${m.total.attendance ?? "-"}(누적)</td><td>${m.total.responses}(누적)</td></tr>`)}
      <p class="rp-note">※ 만족도 조사는 강사별로 1회씩 진행하였음.</p>
      <h4>3) ${P} 강사별 만족도 조사 결과</h4>
      ${tbl(`<tr><th>학년</th><th>회차</th><th>강사</th><th>만족도</th></tr>${grpRows}<tr><th colspan="3">총 만족도</th><td class="rp-red">${f2(m.total.score)}</td></tr>`)}` : ""}
      <h4>${m.sessions.length ? 4 : 2}) ${P} 만족도 조사 결과</h4>
      ${qBlocks}
      ${m.hasText ? `<h3 style="margin-top:34px">2. ${P} 소감문</h3>
      <p class="rp-note rp-red">※ 학생이 직접 작성한 소감으로 오타 및 오기, 띄어쓰기 오류가 있을 수 있으며 데이터 보존을 위해 별도의 수정을 하지 않았습니다. 참고 부탁드립니다.</p>
      ${cBlocks}` : ""}
    </div>`;
  }

  // ---------------- 한글(HWPX) ----------------
  // 문제은행 hwpx-export.mjs 와 같은 서식 번호를 사용
  const ST = {
    title: { para: 114, char: 29 }, head: { para: 114, char: 29 }, body: { para: 85, char: 24 },
    cell: { para: 19, char: 26 }, red: { para: 19, char: 73 }, note: { para: 246, char: 44 }, gap: { para: 60, char: 43 },
  };
  const HEAD_FILL = 15, PLAIN_FILL = 10, WIDTH = 46488;
  const clean = (s) => Array.from(String(s ?? "")).filter((ch) => { const c = ch.charCodeAt(0); return c >= 32 || c === 9 || c === 10 || c === 13; }).join("");
  const xmlEsc = (s) => clean(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let objId = 1200000000; const nextId = () => String(objId++);
  const para = (text, st = ST.body, pb = false) => `<hp:p id="2147483648" paraPrIDRef="${st.para}" styleIDRef="0" pageBreak="${pb ? 1 : 0}" columnBreak="0" merged="0">${text === "" ? `<hp:run charPrIDRef="${st.char}"/>` : `<hp:run charPrIDRef="${st.char}"><hp:t>${xmlEsc(text)}</hp:t></hp:run>`}</hp:p>`;
  const paraWith = (inner, st = ST.cell) => `<hp:p id="2147483648" paraPrIDRef="${st.para}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${st.char}">${inner}</hp:run></hp:p>`;
  const subList = (ps) => `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${ps}</hp:subList>`;

  // rows: [[{text, rowspan, colspan, head, red, left}|null]], widths: 칸 너비 비율
  function tableXml(rows, widths, total = WIDTH) {
    const colCnt = widths.length, sum = widths.reduce((a, b) => a + b, 0);
    const colW = widths.map((w) => Math.floor((total * w) / sum)), rowH = 1800;
    const trs = rows.map((r, i) => "<hp:tr>" + r.map((c, j) => {
      if (!c) return "";
      const cs = c.colspan || 1, rs = c.rowspan || 1;
      const w = colW.slice(j, j + cs).reduce((a, b) => a + b, 0);
      const st = c.red ? ST.red : ST.cell;
      const ps = String(c.text ?? "").split("\n").map((l) => para(l, c.left ? { para: ST.body.para, char: st.char } : st)).join("");
      return `<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${c.head ? HEAD_FILL : PLAIN_FILL}">${subList(ps)}<hp:cellAddr colAddr="${j}" rowAddr="${i}"/><hp:cellSpan colSpan="${cs}" rowSpan="${rs}"/><hp:cellSz width="${w}" height="${rowH * rs}"/><hp:cellMargin left="510" right="510" top="141" bottom="141"/></hp:tc>`;
    }).join("") + "</hp:tr>").join("");
    const tw = colW.reduce((a, b) => a + b, 0);
    return paraWith(`<hp:tbl id="${nextId()}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="1" noAdjust="0"><hp:sz width="${tw}" widthRelTo="ABSOLUTE" height="${rowH * rows.length}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="141" right="141" top="141" bottom="141"/><hp:inMargin left="0" right="0" top="0" bottom="0"/>${trs}</hp:tbl>`);
  }
  function picXml(binId, pxW, pxH, maxWidth) {
    const orgW = Math.round(pxW * 75), orgH = Math.round(pxH * 75);
    const scale = Math.min(1, maxWidth / orgW), curW = Math.round(orgW * scale), curH = Math.round(orgH * scale);
    return paraWith(`<hp:pic id="${nextId()}" zOrder="0" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${nextId()}" reverse="0"><hp:offset x="0" y="0"/><hp:orgSz width="${orgW}" height="${orgH}"/><hp:curSz width="${curW}" height="${curH}"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="${Math.round(curW / 2)}" centerY="${Math.round(curH / 2)}" rotateimage="1"/><hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="${scale.toFixed(6)}" e2="0" e3="0" e4="0" e5="${scale.toFixed(6)}" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo><hc:img binaryItemIDRef="${binId}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${orgW}" y="0"/><hc:pt2 x="${orgW}" y="${orgH}"/><hc:pt3 x="0" y="${orgH}"/></hp:imgRect><hp:imgClip left="0" right="${orgW}" top="0" bottom="${orgH}"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="${orgW}" dimheight="${orgH}"/><hp:effects/><hp:sz width="${curW}" widthRelTo="ABSOLUTE" height="${curH}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:shapeComment>그림입니다.</hp:shapeComment></hp:pic>`, ST.body);
  }

  async function buildHwpx(m, opts = {}) {
    const JSZip = window.JSZip; if (!JSZip) throw new Error("JSZip을 불러오지 못했어요");
    const base = opts.base || "../question-bank/hwpx-template/";
    const get = (p) => fetch(base + p).then((r) => { if (!r.ok) throw new Error("한글 서식(" + p + ")을 불러오지 못했어요"); return r.text(); });
    const [header, version, container, manifest, rdf, headJson] = await Promise.all(["header.xml", "version.xml", "META-INF/container.xml", "META-INF/manifest.xml", "META-INF/container.rdf", "section-head.json"].map(get));
    const head = JSON.parse(headJson);
    const bins = [];
    const addPng = async (canvas) => {
      const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
      const id = "image" + (bins.length + 1); bins.push({ id, file: id + ".png", bytes: new Uint8Array(await blob.arrayBuffer()) }); return id;
    };
    const P = m.program, H = (t) => ({ text: t, head: true }), C = (t, o = {}) => ({ text: String(t ?? ""), ...o });
    const out = [];
    out.push(para(`1. ${P} 만족도 조사`, ST.head), para("", ST.gap));
    out.push(para(`1) ${P} 최종 결과`, ST.head));
    out.push(tableXml([[H("총 참여인원(누적)"), H("만족도 조사 참여 인원 (누적)"), H("최종 평점")], [C((m.total.attendance ?? "-") + "명"), C(m.total.responses + "명"), C(f2(m.total.score), { red: true })]], [3, 4, 2]));
    out.push(para("", ST.gap));
    let qNo = 2;
    if (m.sessions.length) {
      out.push(para(`2) ${P} 회차별 참여인원`, ST.head));
      const rows = [[H("학년"), H("회차"), H("강사"), H("출석 인원(명)"), H("조사 인원(명)")]];
      m.groups.forEach((g, gi) => g.sessions.forEach((d, k) => rows.push([
        gi === 0 && k === 0 ? C(m.grade, { rowspan: m.sessions.length }) : null,
        C(`[${d.n}회차] ${d.date}`), C(d.instructor), C(d.attendance ?? "-"),
        k === 0 ? C(g.responses.length, { rowspan: g.sessions.length }) : null,
      ])));
      rows.push([{ text: "총합계", head: true, colspan: 3 }, null, null, C(`${m.total.attendance ?? "-"}(누적)`), C(`${m.total.responses}(누적)`)]);
      out.push(tableXml(rows, [1.2, 2.6, 1.3, 1.6, 1.6]));
      out.push(para("※ 만족도 조사는 강사별로 1회씩 진행하였음.", ST.note), para("", ST.gap));
      out.push(para(`3) ${P} 강사별 만족도 조사 결과`, ST.head));
      const r3 = [[H("학년"), H("회차"), H("강사"), H("만족도")]];
      m.groups.forEach((g, i) => r3.push([i === 0 ? C(m.grade, { rowspan: m.groups.length }) : null, C(g.range), C(g.instructor), C(f2(g.score))]));
      r3.push([{ text: "총 만족도", head: true, colspan: 3 }, null, null, C(f2(m.total.score), { red: true })]);
      out.push(tableXml(r3, [1.2, 2.6, 1.3, 3.2]));
      out.push(para("", ST.gap));
      qNo = 4;
    }
    out.push(para(`${qNo}) ${P} 만족도 조사 결과`, ST.head, m.sessions.length > 0));
    for (let i = 0; i < m.questions.length; i++) {
      const q = m.questions[i];
      out.push(para(`(${i + 1}) ${q.label}`, ST.head));
      const rows = [[{ text: `평균 평점 ${f2(q.avg)}`, head: true, colspan: 2, red: true }, null], [H("구분"), H("응답수(명)")], ...SCALE_LABELS.map((l, k) => [C(l), C(q.counts[k])])];
      out.push(tableXml(rows, [3, 2], 15000));
      const cv = chartCanvas(q.counts, 2);
      out.push(picXml(await addPng(cv), cv.width / 2, cv.height / 2, 30000));
      out.push(para("", ST.gap));
    }
    if (m.hasText) {
      out.push(para(`2. ${P} 소감문`, ST.head, true));
      out.push(para("※ 학생이 직접 작성한 소감으로 오타 및 오기, 띄어쓰기 오류가 있을 수 있으며 데이터 보존을 위해 별도의 수정을 하지 않았습니다. 참고 부탁드립니다.", ST.note));
      m.comments.forEach((c, i) => {
        out.push(para(`${i + 1}) [${P}] ${c.range ? c.range + " " : ""}교육 소감문`, ST.head));
        if (!c.rows.length) { out.push(para("소감 응답이 없습니다.", ST.body), para("", ST.gap)); return; }
        const rows = [[H("no"), H("학년"), H("반"), H("이름"), H("소 감")], ...c.rows.map((r, k) => [C(k + 1), C(r.grade), C(r.cls), C(r.name), C(r.text, { left: true })])];
        out.push(tableXml(rows, [0.8, 0.9, 0.8, 1.4, 8.5]), para("", ST.gap));
      });
    }
    const title = "Ⅲ 프로그램 만족도 조사";
    const first = `<hp:p id="0" paraPrIDRef="${ST.title.para}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${ST.title.char}">${head.secPr}${head.colCtrl}</hp:run><hp:run charPrIDRef="${ST.title.char}"><hp:t>${xmlEsc(title)}</hp:t></hp:run></hp:p>`;
    const section = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>${head.open}${first}${para("", ST.gap)}${out.join("")}</hs:sec>`;
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    const hpf = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><opf:package xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:ooxmlchart="http://www.hancom.co.kr/hwpml/2016/ooxmlchart" xmlns:hwpunitchar="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0" version="" unique-identifier="" id=""><opf:metadata><opf:title>${xmlEsc(m.org + " " + P + " 만족도 조사")}</opf:title><opf:language>ko</opf:language><opf:meta name="creator" content="text">그릿마인드랩 만족도조사</opf:meta><opf:meta name="CreatedDate" content="text">${now}</opf:meta><opf:meta name="ModifiedDate" content="text">${now}</opf:meta></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>${bins.map((b) => `<opf:item id="${b.id}" href="BinData/${b.file}" media-type="image/png" isEmbeded="1"/>`).join("")}<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`;
    const zip = new JSZip();
    const add = (n, d, o = {}) => zip.file(n, d, { createFolders: false, ...o });
    add("mimetype", "application/hwp+zip", { compression: "STORE" });
    add("version.xml", version);
    add("Contents/header.xml", header);
    add("Contents/section0.xml", section);
    add("Contents/content.hpf", hpf);
    add("settings.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>`);
    add("META-INF/container.xml", container);
    add("META-INF/manifest.xml", manifest);
    add("META-INF/container.rdf", rdf);
    add("Preview/PrvText.txt", `${title}\r\n${m.org} ${P}`);
    bins.forEach((b) => add("BinData/" + b.file, b.bytes));
    return zip.generateAsync({ type: "blob", mimeType: "application/hwp+zip", compression: "DEFLATE" });
  }

  window.GMLReport = { build, renderHtml, buildHwpx, chartCanvas, SCALE_LABELS };
})();
