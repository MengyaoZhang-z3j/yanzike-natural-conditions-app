const http = require("http");
const fs = require("fs");
const path = require("path");
const url = require("url");
const os = require("os");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "submissions.json");
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || "tea123";
const teacherTokens = new Set();

const evidenceAnswers = ["山地丘陵", "坡地分布", "温暖湿润", "云雾较多", "酸性土壤", "土壤富含矿物质"];
const MAX_EVIDENCE_SCORE = 12;
const MAX_MATCH_SCORE = 12;
const MAX_FILL_SCORE = 6;
const MAX_TOTAL_SCORE = 30;
const matchAnswers = {
  "山地丘陵地形、坡地分布": "有利于茶园排水，不易积水",
  "温暖湿润气候": "满足茶树喜温喜湿的习性",
  "云雾较多": "满足茶树喜光怕晒的习性",
  "酸性土壤": "满足茶树喜酸怕碱的习性",
  "土壤富含矿物质": "使得茶叶具有独特的岩韵",
  "适宜的小气候": "提升茶叶品质"
};
const factorAnswers = ["地形", "气候", "土壤"];

function ensureStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "[]", "utf8");
}
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("请求内容过大"));
      }
    });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(new Error("JSON解析失败")); }
    });
  });
}
function readSubmissions() {
  ensureStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function writeSubmissions(submissions) {
  ensureStore();
  fs.writeFileSync(DATA_FILE, JSON.stringify(submissions, null, 2), "utf8");
}
function normalizeList(value) {
  return Array.isArray(value) ? value.map(item => String(item || "").trim()).filter(Boolean) : [];
}
function scoreEvidence(selected) {
  const set = new Set(normalizeList(selected));
  const correct = evidenceAnswers.reduce((sum, item) => sum + (set.has(item) ? 1 : 0), 0);
  const wrong = [...set].filter(item => !evidenceAnswers.includes(item)).length;
  // 第1题：每个有效自然条件2分，最高12分；误选社会经济条件等每项扣2分，最低0分。
  return Math.max(0, Math.min(MAX_EVIDENCE_SCORE, correct * 2 - wrong * 2));
}
function scoreMatches(matches) {
  if (!matches || typeof matches !== "object") return 0;
  const correct = Object.entries(matchAnswers).reduce((sum, [condition, influence]) => sum + (matches[condition] === influence ? 1 : 0), 0);
  return correct * 2;
}
function includesAny(text, words) { return words.some(word => text.includes(word)); }
function scoreFillFactors(fillFactors) {
  const joined = normalizeList(fillFactors).join("、");
  const checks = [
    ["地形", "地势", "地貌", "山地", "丘陵", "坡地"],
    ["气候", "气温", "降水", "温度", "湿润", "云雾", "小气候"],
    ["土壤", "土质", "酸性", "矿物质", "硅铝土"]
  ];
  return checks.reduce((sum, words) => sum + (includesAny(joined, words) ? 2 : 0), 0);
}
function evaluateWork(payload) {
  const evidenceScore = scoreEvidence(payload.evidence);
  const matchScore = scoreMatches(payload.matches);
  const fillScore = scoreFillFactors(payload.fillFactors);
  const totalScore = evidenceScore + matchScore + fillScore;

  let level = "需努力";
  if (totalScore >= 27) level = "优秀";
  else if (totalScore >= 24) level = "良好";
  else if (totalScore >= 18) level = "合格";

  const advantages = [];
  if (evidenceScore >= 10) advantages.push("能从材料中提取较多有效自然条件");
  if (matchScore >= 10) advantages.push("能把自然条件与茶树生长习性、茶叶品质联系起来");
  if (fillScore === MAX_FILL_SCORE) advantages.push("能概括出地形、气候、土壤三类自然因素");

  const suggestions = [];
  if (evidenceScore < 10) suggestions.push("找证据时要区分自然条件与社会经济条件，交通便利、人口众多属于社会经济条件；本题标准答案侧重地形、气候、土壤中可直接影响茶树生长与品质的6项自然条件。");
  if (matchScore < 10) suggestions.push("匹配题每组2分，重点关注：云雾较多对应喜光怕晒，酸性土壤对应喜酸怕碱，土壤富含矿物质对应岩韵。");
  if (fillScore < MAX_FILL_SCORE) suggestions.push("归纳题每个因素2分，应从地形、气候、土壤三类自然因素概括茶树生长条件。");

  const improved = "燕子窠位于武夷山九曲溪流域，四面环山、山泉环绕，山地丘陵和坡地分布较多，有利于茶园排水；这里空气湿润、环境阴凉、云雾较多，形成适宜茶树生长的小气候；当地土壤偏酸性且富含矿物质，有利于形成武夷岩茶独特的岩韵。影响茶树生长的自然因素可以概括为地形、气候和土壤。";
  return { evidenceScore, matchScore, fillScore, totalScore, feedback: { level, advantages: advantages.length ? advantages : ["已经完成主要作答"], suggestions: suggestions.length ? suggestions : ["整体掌握较好，可继续用因果表达提升地理语言。"], improved } };
}
async function evaluateWithRealAI(payload) {
  // 真实AI接口预留位置：如需接入大模型，可在这里传入学生作答数据并返回同样结构的评价结果。
  return evaluateWork(payload);
}
function rate(submissions, getter, max) {
  if (!submissions.length) return 0;
  const total = submissions.reduce((sum, item) => sum + getter(item), 0);
  return Math.round((total / (submissions.length * max)) * 100);
}
function avg(submissions, getter) {
  if (!submissions.length) return 0;
  return Math.round((submissions.reduce((sum, item) => sum + getter(item), 0) / submissions.length) * 10) / 10;
}
function commonProblems(submissions) {
  if (!submissions.length) return ["暂无提交数据。"]; 
  const problems = [];
  if (rate(submissions, s => s.result.evidenceScore, MAX_EVIDENCE_SCORE) < 75) problems.push("看材料找证据中存在漏选或误选，需区分自然条件与社会经济条件。");
  if (rate(submissions, s => s.result.matchScore, MAX_MATCH_SCORE) < 75) problems.push("自然条件与影响之间的对应关系还不够稳定，需强化“条件—习性—品质”的因果链。");
  if (rate(submissions, s => s.result.fillScore, MAX_FILL_SCORE) < 80) problems.push("部分学生未能把自然因素概括为地形、气候、土壤三类。");
  return problems.length ? problems : ["整体掌握较好，可继续引导学生用准确地理语言表达因地制宜发展农业。"];
}
function buildStats() {
  const submissions = readSubmissions();
  return {
    count: submissions.length,
    avgTotal: avg(submissions, s => s.result.totalScore),
    accuracy: {
      evidence: rate(submissions, s => s.result.evidenceScore, MAX_EVIDENCE_SCORE),
      matching: rate(submissions, s => s.result.matchScore, MAX_MATCH_SCORE),
      fill: rate(submissions, s => s.result.fillScore, MAX_FILL_SCORE)
    },
    commonProblems: commonProblems(submissions),
    students: submissions.map(s => ({
      id: s.id, submittedAt: s.submittedAt, name: s.name, group: s.group, totalScore: s.result.totalScore,
      evidenceScore: s.result.evidenceScore, matchScore: s.result.matchScore, fillScore: s.result.fillScore,
      level: s.result.feedback.level
    })).sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
  };
}
function csvEscape(value) { const text = String(value ?? ""); return `"${text.replace(/"/g, '""')}"`; }
function buildCsv() {
  const headers = ["姓名", "小组", "提交时间", "总分", "找证据", "匹配题", "填空题", "等级", "填空答案", "优点", "修改建议", "提升表达"];
  const rows = readSubmissions().map(s => [
    s.name, s.group, s.submittedAt, s.result.totalScore,
    `${s.result.evidenceScore}/${MAX_EVIDENCE_SCORE}`,
    `${s.result.matchScore}/${MAX_MATCH_SCORE}`,
    `${s.result.fillScore}/${MAX_FILL_SCORE}`,
    s.result.feedback.level,
    normalizeList(s.fillFactors).join("、"),
    s.result.feedback.advantages.join("；"),
    s.result.feedback.suggestions.join("；"),
    s.result.feedback.improved
  ]);
  return [headers, ...rows].map(row => row.map(csvEscape).join(",")).join("\r\n");
}
function sendJson(res, data, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}
function makeToken() { return `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`; }
function isTeacherRequest(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return teacherTokens.has(token);
}
function getNetworkInfo(req) {
  const requestHost = req.headers.host || `localhost:${PORT}`;
  const host = requestHost.split(":")[0];
  const isLocalHost = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const protocol = req.headers["x-forwarded-proto"] || "http";
  const currentUrl = `${protocol}://${requestHost}`;
  if (!isLocalHost) return { publicMode: true, currentUrl, localUrl: `http://localhost:${PORT}`, addresses: [] };
  const interfaces = os.networkInterfaces();
  const addresses = [], fallback = [];
  const virtualPattern = /(tun|virtual|vmware|hyper|docker|vEthernet|bluetooth|wsl|loopback|singbox)/i;
  Object.entries(interfaces).forEach(([name, entries]) => (entries || []).forEach(entry => {
    if (entry.family === "IPv4" && !entry.internal) {
      const item = { name, ip: entry.address, url: `http://${entry.address}:${PORT}` };
      fallback.push(item); if (!virtualPattern.test(name)) addresses.push(item);
    }
  }));
  return { publicMode: false, currentUrl, localUrl: `http://localhost:${PORT}`, addresses: addresses.length ? addresses : fallback };
}
function serveStatic(req, res) {
  const parsed = url.parse(req.url);
  const pathname = parsed.pathname === "/" ? "/index.html" : parsed.pathname;
  let safePath;
  try { safePath = decodeURIComponent(pathname); } catch { res.writeHead(400); res.end("Bad Request"); return; }
  const filePath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.readFile(filePath, (error, data) => {
    if (error) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Not found"); return; }
    const ext = path.extname(filePath).toLowerCase();
    const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp" };
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    res.end(data);
  });
}
const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  try {
    if (req.method === "POST" && parsed.pathname === "/api/teacher-login") {
      const payload = await readJsonBody(req);
      if (String(payload.password || "") !== TEACHER_PASSWORD) { sendJson(res, { error: "教师口令不正确" }, 401); return; }
      const token = makeToken(); teacherTokens.add(token); sendJson(res, { ok: true, token }); return;
    }
    if (req.method === "GET" && parsed.pathname === "/api/network-info") { sendJson(res, getNetworkInfo(req)); return; }
    if (req.method === "POST" && parsed.pathname === "/api/submit") {
      const payload = await readJsonBody(req);
      const name = String(payload.name || "").trim(); const group = String(payload.group || "").trim();
      if (!name || !group) { sendJson(res, { error: "请填写姓名和小组" }, 400); return; }
      const result = await evaluateWithRealAI(payload);
      const record = { id: `${Date.now()}-${Math.random().toString(16).slice(2)}`, submittedAt: new Date().toISOString(), name, group, evidence: normalizeList(payload.evidence), matches: payload.matches || {}, fillFactors: normalizeList(payload.fillFactors), result };
      const submissions = readSubmissions(); submissions.push(record); writeSubmissions(submissions);
      sendJson(res, { ok: true, record }); return;
    }
    if (req.method === "GET" && parsed.pathname === "/api/stats") {
      if (!isTeacherRequest(req)) { sendJson(res, { error: "请先以教师身份登录" }, 401); return; }
      sendJson(res, buildStats()); return;
    }
    if (req.method === "GET" && parsed.pathname === "/api/export.csv") {
      if (!isTeacherRequest(req)) { sendJson(res, { error: "请先以教师身份登录" }, 401); return; }
      const csv = "\uFEFF" + buildCsv();
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=yanzike-natural-conditions-classroom.csv" });
      res.end(csv); return;
    }
    serveStatic(req, res);
  } catch (error) { sendJson(res, { error: error.message || "服务器错误" }, 500); }
});
ensureStore();
server.listen(PORT, "0.0.0.0", () => {
  console.log(`燕子窠地理课堂应用已启动：http://localhost:${PORT}`);
  console.log(`教师端默认口令：${TEACHER_PASSWORD}`);
});
