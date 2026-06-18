const evidenceItems = ["山地丘陵", "坡地分布", "温暖湿润", "云雾较多", "交通便利", "酸性土壤", "土壤富含矿物质", "人口众多"];
const evidenceStandard = ["山地丘陵", "坡地分布", "温暖湿润", "云雾较多", "酸性土壤", "土壤富含矿物质"];
const matchPairs = {
  "山地丘陵地形、坡地分布": "有利于茶园排水，不易积水",
  "温暖湿润气候": "满足茶树喜温喜湿的习性",
  "云雾较多": "满足茶树喜光怕晒的习性",
  "酸性土壤": "满足茶树喜酸怕碱的习性",
  "土壤富含矿物质": "使得茶叶具有独特的岩韵",
  "适宜的小气候": "提升茶叶品质"
};

const state = {
  role: "student",
  evidence: new Set(),
  matches: {},
  selectedInfluence: null,
  evidenceConfirmed: false,
  matchConfirmed: false
};

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function createButton(className, text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = text;
  return button;
}

function setLoginRole(role) {
  state.role = role;
  $$(".role-btn").forEach(button => button.classList.toggle("active", button.dataset.role === role));
  $("#studentLoginFields").classList.toggle("hidden", role !== "student");
  $("#teacherLoginFields").classList.toggle("hidden", role !== "teacher");
}

async function login() {
  if (state.role === "teacher") {
    try {
      const response = await fetch("/api/teacher-login", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ password: $("#teacherPassword").value.trim() })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "教师登录失败");
      localStorage.setItem("yanzikeSession", JSON.stringify({ role: "teacher", token: result.token }));
      openApp("teacher");
    } catch (error) {
      alert(error.message);
    }
    return;
  }

  const name = $("#loginName").value.trim();
  const group = $("#loginGroup").value.trim();
  if (!name || !group) {
    alert("请填写姓名和小组后进入课堂。");
    return;
  }
  localStorage.setItem("yanzikeSession", JSON.stringify({ role: "student", name, group }));
  $("#studentName").value = name;
  $("#studentGroup").value = group;
  openApp("student");
}

function openApp(role) {
  $("#loginScreen").classList.add("hidden");
  $("#appShell").classList.remove("hidden");
  const isTeacher = role === "teacher";
  $(".mode-tabs").classList.toggle("teacher-only", isTeacher);
  switchView(isTeacher ? "teacher" : "student");
}

function restoreSession() {
  try {
    const session = JSON.parse(localStorage.getItem("yanzikeSession") || "null");
    if (!session) return;
    if (session.role === "teacher" && session.token) {
      openApp("teacher");
    } else {
      $("#studentName").value = session.name || "";
      $("#studentGroup").value = session.group || "";
      $("#loginName").value = session.name || "";
      $("#loginGroup").value = session.group || "";
      openApp("student");
    }
  } catch {
    localStorage.removeItem("yanzikeSession");
  }
}

function logout() {
  localStorage.removeItem("yanzikeSession");
  $("#appShell").classList.add("hidden");
  $("#loginScreen").classList.remove("hidden");
  $("#teacherPassword").value = "";
}

async function loadNetworkInfo() {
  const box = $("#networkLinks");
  try {
    const response = await fetch("/api/network-info");
    const info = await response.json();
    const urls = info.publicMode
      ? [{ label: "公网", url: info.currentUrl }]
      : [{ label: "本机", url: info.localUrl }, ...(info.addresses || []).map(item => ({ label: item.name, url: item.url }))];
    const unique = urls.filter((item, index, arr) => arr.findIndex(other => other.url === item.url) === index);
    box.innerHTML = unique.map(item => `<div class="network-link"><span>${escapeHtml(item.label)}</span><code>${escapeHtml(item.url)}</code><button type="button" class="copy-link" data-url="${escapeHtml(item.url)}">复制</button></div>`).join("");
    $$(".copy-link").forEach(button => {
      button.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(button.dataset.url);
          button.textContent = "已复制";
        } catch {
          alert(button.dataset.url);
        }
      });
    });
  } catch {
    box.textContent = "课堂地址读取失败，请在教师电脑上运行 ipconfig 查看 IPv4 地址。";
  }
}

function renderEvidence() {
  const box = $("#evidenceOptions");
  box.innerHTML = "";
  evidenceItems.forEach(item => {
    const button = createButton("chip", item);
    button.disabled = state.evidenceConfirmed;
    button.classList.toggle("selected", state.evidence.has(item));
    button.addEventListener("click", () => {
      if (state.evidenceConfirmed) return;
      if (state.evidence.has(item)) state.evidence.delete(item);
      else state.evidence.add(item);
      button.classList.toggle("selected", state.evidence.has(item));
      updateProgress();
    });
    box.appendChild(button);
  });
}

function confirmEvidence() {
  if (state.evidence.size < 3) {
    alert("请先至少选择3个自然条件证据，再提交第1题。 ");
    return;
  }
  state.evidenceConfirmed = true;
  $("#taskEvidence").classList.add("locked-task");
  $("#confirmEvidenceBtn").disabled = true;
  $("#confirmEvidenceBtn").textContent = "第1题已提交";
  $("#evidenceGateTip").textContent = "已显示第1题标准答案，第2题已解锁。";
  $$("#evidenceOptions .chip").forEach(button => button.disabled = true);
  $("#evidenceStandard").classList.remove("hidden");
  revealTask("#taskMatching");
  updateProgress();
  setTimeout(() => $("#taskMatching").scrollIntoView({ behavior: "smooth", block: "start" }), 120);
}

function revealTask(selector) {
  const task = $(selector);
  if (!task || !task.classList.contains("hidden-gate")) return;
  task.classList.remove("hidden-gate");
  task.classList.add("task-revealed");
}

function shuffle(items) {
  return [...items].sort(() => Math.random() - 0.5);
}

function renderMatching() {
  const conditionList = $("#conditionList");
  const pool = $("#influencePool");
  conditionList.innerHTML = "";
  pool.innerHTML = "";

  Object.keys(matchPairs).forEach(condition => {
    const row = document.createElement("div");
    row.className = "drop-row";
    row.dataset.condition = condition;

    const name = document.createElement("div");
    name.className = "condition-name";
    name.textContent = condition;

    const zone = document.createElement("div");
    zone.className = "drop-zone";
    zone.textContent = "放到这里";
    zone.addEventListener("dragover", event => {
      event.preventDefault();
      row.classList.add("active");
    });
    zone.addEventListener("dragleave", () => row.classList.remove("active"));
    zone.addEventListener("drop", event => {
      event.preventDefault();
      row.classList.remove("active");
      placeInfluence(condition, event.dataTransfer.getData("text/plain"));
    });
    zone.addEventListener("click", () => {
      if (state.selectedInfluence) placeInfluence(condition, state.selectedInfluence);
    });

    row.append(name, zone);
    conditionList.appendChild(row);
  });

  shuffle([...new Set(Object.values(matchPairs))]).forEach(text => pool.appendChild(makeInfluence(text)));
}

function makeInfluence(text) {
  const button = createButton("influence", text);
  button.draggable = !state.matchConfirmed;
  button.dataset.value = text;
  button.addEventListener("dragstart", event => {
    if (state.matchConfirmed) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData("text/plain", text);
  });
  button.addEventListener("click", () => {
    if (state.matchConfirmed) return;
    state.selectedInfluence = state.selectedInfluence === text ? null : text;
    $$(".influence").forEach(item => item.classList.toggle("selected", item.dataset.value === state.selectedInfluence));
  });
  return button;
}

function placeInfluence(condition, influence) {
  if (!influence || state.matchConfirmed) return;
  state.matches[condition] = influence;
  state.selectedInfluence = null;
  redrawPlacedInfluences();
  updateProgress();
}

function redrawPlacedInfluences() {
  $$(".drop-zone").forEach(zone => {
    zone.innerHTML = "";
    zone.textContent = "放到这里";
  });
  $("#influencePool").innerHTML = "";

  Object.entries(state.matches).forEach(([condition, influence]) => {
    const zone = document.querySelector(`[data-condition="${condition}"] .drop-zone`);
    if (zone) {
      zone.textContent = "";
      zone.appendChild(makeInfluence(influence));
    }
  });
  const used = new Set(Object.values(state.matches));
  [...new Set(Object.values(matchPairs))].forEach(influence => {
    if (!used.has(influence)) $("#influencePool").appendChild(makeInfluence(influence));
  });
  $$(".influence").forEach(item => item.classList.remove("selected"));
}

function confirmMatching() {
  const matchingDone = Object.keys(state.matches).length === Object.keys(matchPairs).length;
  if (!matchingDone) {
    alert("请先完成第2题全部匹配，再查看标准答案。 ");
    return;
  }
  state.matchConfirmed = true;
  $("#taskMatching").classList.add("locked-task");
  $("#confirmMatchingBtn").disabled = true;
  $("#confirmMatchingBtn").textContent = "第2题已提交";
  $("#matchingGateTip").textContent = "已显示第2题标准答案，第3题已解锁。";
  $("#matchingStandard").classList.remove("hidden");
  redrawPlacedInfluences();
  revealTask("#taskFill");
  updateProgress();
  setTimeout(() => $("#taskFill").scrollIntoView({ behavior: "smooth", block: "start" }), 120);
}

function getFillFactors() {
  return $$(".fill-factor").map(input => input.value.trim()).filter(Boolean);
}

function updateProgress() {
  const matchingDone = Object.keys(state.matches).length === Object.keys(matchPairs).length;
  const matchingBtn = $("#confirmMatchingBtn");
  if (matchingBtn) {
    matchingBtn.disabled = !matchingDone || state.matchConfirmed;
    if (!matchingDone && !state.matchConfirmed) $("#matchingGateTip").textContent = "完成全部匹配后，提交第2题，再进入第3题。";
  }

  const tasks = [state.evidenceConfirmed, state.matchConfirmed, getFillFactors().length >= 3];
  const done = tasks.filter(Boolean).length;
  $("#progressText").textContent = `${done}/3`;
  $("#progressBar").style.width = `${(done / 3) * 100}%`;
}

function payload() {
  return {
    name: $("#studentName").value.trim(),
    group: $("#studentGroup").value.trim(),
    evidence: [...state.evidence],
    matches: state.matches,
    fillFactors: getFillFactors()
  };
}

async function submitWork() {
  const data = payload();
  if (!data.name || !data.group) {
    alert("请先填写姓名和小组。");
    return;
  }
  if (!state.evidenceConfirmed) {
    alert("请先确认第1题，再继续作答。");
    return;
  }
  if (!state.matchConfirmed) {
    alert("请先提交第2题并查看标准答案，再继续作答。 ");
    return;
  }
  if (data.fillFactors.length < 3) {
    alert("请完成填空题三项自然因素。");
    return;
  }
  $("#submitBtn").disabled = true;
  $("#submitBtn").textContent = "正在提交...";
  try {
    const response = await fetch("/api/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "提交失败");
    renderFeedback(result.record);
  } catch (error) {
    alert(error.message);
  } finally {
    $("#submitBtn").disabled = false;
    $("#submitBtn").textContent = "提交作业";
  }
}

function renderFeedback(record) {
  const feedback = record.result.feedback;
  const card = $("#feedbackCard");
  card.classList.remove("hidden");
  card.innerHTML = `<span class="section-tag">学习反馈</span><h2>你的作业反馈</h2><div class="feedback-grid"><div class="feedback-item"><strong>得分</strong><span>总分 ${record.result.totalScore}/30</span></div><div class="feedback-item"><strong>等级</strong><span>${escapeHtml(feedback.level)}</span></div><div class="feedback-item"><strong>优点</strong><span>${escapeHtml(feedback.advantages.join("；"))}</span></div><div class="feedback-item"><strong>修改建议</strong><span>${escapeHtml(feedback.suggestions.join("；"))}</span></div></div><div class="standard-answer"><strong>第3题标准答案</strong><p>地形、气候、土壤。</p></div><div class="feedback-item improved"><strong>提升表达</strong><span>${escapeHtml(feedback.improved)}</span></div>`;
  card.scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetWork() {
  state.evidence.clear();
  state.matches = {};
  state.selectedInfluence = null;
  state.evidenceConfirmed = false;
  state.matchConfirmed = false;
  $$(".fill-factor").forEach(input => input.value = "");
  $("#feedbackCard").classList.add("hidden");
  $("#taskEvidence").classList.remove("locked-task");
  $("#confirmEvidenceBtn").disabled = false;
  $("#confirmEvidenceBtn").textContent = "提交第1题，查看标准答案";
  $("#evidenceGateTip").textContent = "请先独立完成第1题，再查看标准答案和第2题。";
  $("#evidenceStandard").classList.add("hidden");
  $("#taskMatching").classList.add("hidden-gate");
  $("#taskMatching").classList.remove("task-revealed");
  $("#taskFill").classList.add("hidden-gate");
  $("#taskFill").classList.remove("task-revealed");
  const tip = $("#matchingGateTip");
  if (tip) tip.textContent = "完成全部匹配后，提交第2题，再进入第3题。";
  $("#matchingStandard").classList.add("hidden");
  $("#confirmMatchingBtn").disabled = true;
  $("#confirmMatchingBtn").textContent = "提交第2题，查看标准答案";
  renderEvidence();
  renderMatching();
  updateProgress();
  $("#taskEvidence").scrollIntoView({ behavior: "smooth", block: "start" });
}

function switchView(view, load = true) {
  const session = JSON.parse(localStorage.getItem("yanzikeSession") || "null");
  if (view === "teacher" && session?.role !== "teacher") {
    alert("请使用教师口令登录后查看教师端。");
    return;
  }
  $$(".tab").forEach(tab => tab.classList.toggle("active", tab.dataset.view === view));
  $("#studentView").classList.toggle("active", view === "student");
  $("#teacherView").classList.toggle("active", view === "teacher");
  if (view === "teacher" && load) loadStats();
}

async function loadStats() {
  const session = JSON.parse(localStorage.getItem("yanzikeSession") || "null");
  if (!session?.token) return;
  const response = await fetch("/api/stats", { headers: { Authorization: `Bearer ${session.token}` } });
  const result = await response.json();
  if (!response.ok) {
    alert(result.error || "教师端数据读取失败，请重新登录。");
    logout();
    return;
  }
  renderStats(result);
}

async function exportCsv() {
  const session = JSON.parse(localStorage.getItem("yanzikeSession") || "null");
  if (!session?.token) {
    alert("请先以教师身份登录。");
    return;
  }
  const response = await fetch("/api/export.csv", { headers: { Authorization: `Bearer ${session.token}` } });
  if (!response.ok) {
    const result = await response.json();
    alert(result.error || "导出失败，请重新登录。");
    return;
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "燕子窠课堂作业数据.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function renderStats(stats) {
  $("#submitCount").textContent = stats.count;
  $("#avgTotal").textContent = stats.avgTotal;
  $("#matchRate").textContent = `${stats.accuracy.matching}%`;
  $("#fillRate").textContent = `${stats.accuracy.fill}%`;

  const bars = [["找证据", stats.accuracy.evidence], ["匹配题", stats.accuracy.matching], ["填空题", stats.accuracy.fill]];
  $("#accuracyBars").innerHTML = bars.map(([label, value]) => `<div class="bar-row"><div class="bar-label"><span>${label}</span><strong>${value}%</strong></div><div class="bar-track"><div class="bar-fill" style="width:${value}%"></div></div></div>`).join("");
  $("#commonProblems").innerHTML = stats.commonProblems.map(item => `<li>${escapeHtml(item)}</li>`).join("");
  $("#studentRows").innerHTML = stats.students.length ? stats.students.map(student => `<tr><td>${escapeHtml(student.name)}</td><td>${escapeHtml(student.group)}</td><td>${student.totalScore}</td><td>${student.evidenceScore}/12</td><td>${student.matchScore}/12</td><td>${student.fillScore}/6</td><td>${escapeHtml(student.level)}</td></tr>`).join("") : `<tr><td class="empty-row" colspan="7">暂无学生提交</td></tr>`;
}

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

function init() {
  renderEvidence();
  renderMatching();
  updateProgress();
  $$(".role-btn").forEach(button => button.addEventListener("click", () => setLoginRole(button.dataset.role)));
  $("#loginBtn").addEventListener("click", login);
  $("#logoutBtn").addEventListener("click", logout);
  $("#confirmEvidenceBtn").addEventListener("click", confirmEvidence);
  $("#confirmMatchingBtn").addEventListener("click", confirmMatching);
  $$(".fill-factor").forEach(input => input.addEventListener("input", updateProgress));
  $("#submitBtn").addEventListener("click", submitWork);
  $("#resetBtn").addEventListener("click", resetWork);
  $("#refreshStats").addEventListener("click", loadStats);
  $("#exportCsv").addEventListener("click", exportCsv);
  $$(".tab").forEach(tab => tab.addEventListener("click", () => switchView(tab.dataset.view)));
  setInterval(() => {
    if ($("#teacherView").classList.contains("active")) loadStats();
  }, 8000);
  restoreSession();
  loadNetworkInfo();
}

init();
