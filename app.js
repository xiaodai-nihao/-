const STORAGE_KEY = "quiz_system_data";

const state = {
  bank: null,
  mode: "practice",
  questions: [],
  currentIndex: 0,
  answers: {},
  submitted: {},
  sessionId: null,
  selectedMode: "practice",
  typeFilter: "all",
};

// ── 存储 ──

function loadStorage() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { wrongBook: {}, sessions: [] };
  } catch {
    return { wrongBook: {}, sessions: [] };
  }
}

function saveStorage(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function addToWrongBook(questionId) {
  const data = loadStorage();
  if (!data.wrongBook[questionId]) {
    data.wrongBook[questionId] = { count: 0, lastWrong: null };
  }
  data.wrongBook[questionId].count++;
  data.wrongBook[questionId].lastWrong = Date.now();
  saveStorage(data);
  updateWrongBadge();
}

function removeFromWrongBook(questionId) {
  const data = loadStorage();
  delete data.wrongBook[questionId];
  saveStorage(data);
  updateWrongBadge();
}

function saveSession(record) {
  const data = loadStorage();
  data.sessions.unshift(record);
  if (data.sessions.length > 50) data.sessions = data.sessions.slice(0, 50);
  saveStorage(data);
  renderSessionList();
}

// ── 工具函数 ──

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalizeAnswer(ans) {
  return ans.replace(/[、，,\s]/g, "").toUpperCase().split("").sort().join("");
}

function checkAnswer(question, userAnswer) {
  if (!userAnswer) return false;
  if (question.type === "judge") return userAnswer === question.answer;
  if (question.type === "single") return userAnswer.toUpperCase() === question.answer.toUpperCase();
  return normalizeAnswer(userAnswer) === normalizeAnswer(question.answer);
}

function formatAnswer(question) {
  if (question.type === "judge") return question.answer;
  const letters = question.answer.split("");
  return letters.map((l) => `${l}. ${question.options[l] || l}`).join("；");
}

function formatUserAnswer(question, ans) {
  if (!ans) return "未作答";
  if (question.type === "judge") return ans;
  if (question.type === "single") return `${ans}. ${question.options[ans] || ans}`;
  return ans.split("").map((l) => `${l}. ${question.options[l] || l}`).join("；");
}

function getTypeLabel(type) {
  return { judge: "判断题", single: "单选题", multiple: "多选题" }[type] || type;
}

function getModeLabel(mode) {
  return { practice: "练习模式", exam: "考试模式", wrong: "错题模式" }[mode] || mode;
}

function formatDate(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// ── 页面切换 ──

function showPage(name) {
  document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
  document.getElementById(`page-${name}`).classList.add("active");
}

// ── 初始化 ──

async function init() {
  try {
    const res = await fetch("questions.json");
    state.bank = await res.json();
    document.getElementById("bank-info").textContent =
      `共 ${state.bank.total} 题（判断 ${state.bank.stats.judge} · 单选 ${state.bank.stats.single} · 多选 ${state.bank.stats.multiple}）`;
  } catch {
    document.getElementById("bank-info").textContent = "题库加载失败，请确保 questions.json 存在";
    return;
  }

  updateWrongBadge();
  renderSessionList();
  bindEvents();
}

function updateWrongBadge() {
  const data = loadStorage();
  const count = Object.keys(data.wrongBook).length;
  document.getElementById("wrong-count-badge").textContent = `${count} 道错题`;
}

// ── 选题 ──

function prepareQuestions() {
  let pool = state.bank.questions;

  if (state.selectedMode === "wrong") {
    const data = loadStorage();
    const wrongIds = Object.keys(data.wrongBook);
    pool = pool.filter((q) => wrongIds.includes(q.id));
    if (pool.length === 0) {
      alert("错题本为空，请先完成练习积累错题！");
      return false;
    }
  } else if (state.typeFilter !== "all") {
    pool = pool.filter((q) => q.type === state.typeFilter);
  }

  const order = document.getElementById("question-order").value;
  if (order === "random") pool = shuffle(pool);

  const countVal = document.getElementById("question-count").value;
  if (countVal !== "all") {
    const n = parseInt(countVal, 10);
    pool = pool.slice(0, n);
  }

  if (pool.length === 0) {
    alert("没有符合条件的题目！");
    return false;
  }

  state.mode = state.selectedMode;
  state.questions = pool;
  state.currentIndex = 0;
  state.answers = {};
  state.submitted = {};
  state.sessionId = `s_${Date.now()}`;
  return true;
}

// ── 开始答题 ──

function startQuiz() {
  if (!prepareQuestions()) return;
  showPage("quiz");
  document.getElementById("mode-label").textContent = getModeLabel(state.mode);
  updateQuizUI();
}

// ── 答题 UI ──

function updateQuizUI() {
  const total = state.questions.length;
  const idx = state.currentIndex;
  const q = state.questions[idx];

  document.getElementById("progress-text").textContent = `${idx + 1} / ${total}`;
  document.getElementById("progress-fill").style.width = `${((idx + 1) / total) * 100}%`;

  const isPractice = state.mode === "practice" || state.mode === "wrong";
  const isSubmitted = !!state.submitted[q.id];
  const userAns = state.answers[q.id] || "";

  let html = `<div class="question-card">
    <span class="question-type ${q.type}">${getTypeLabel(q.type)}</span>
    <div class="question-text">${idx + 1}. ${q.question}</div>
    <div class="options-list" id="options-list">`;

  const optionKeys = q.type === "judge" ? ["对", "错"] : Object.keys(q.options).sort();

  optionKeys.forEach((key) => {
    const label = q.type === "judge" ? key : key;
    const text = q.type === "judge" ? key : q.options[key];
    const displayKey = q.type === "judge" ? (key === "对" ? "✓" : "✗") : key;

    let cls = "option-item";
    const isSelected =
      q.type === "multiple"
        ? userAns.includes(key)
        : userAns === key;

    if (isSelected) cls += " selected";

    if (isSubmitted) {
      cls += " disabled";
      const correctAns = q.answer;
      if (q.type === "multiple") {
        if (correctAns.includes(key) && isSelected) cls += " correct";
        else if (isSelected && !correctAns.includes(key)) cls += " wrong";
        else if (!isSelected && correctAns.includes(key)) cls += " correct";
      } else {
        if (key === correctAns) cls += " correct";
        else if (isSelected && key !== correctAns) cls += " wrong";
      }
    }

    html += `<div class="${cls}" data-key="${key}">
      <span class="option-key">${displayKey}</span>
      <span class="option-text">${text}</span>
    </div>`;
  });

  html += `</div>`;

  if (isSubmitted) {
    const correct = checkAnswer(q, userAns);
    html += `<div class="feedback ${correct ? "correct" : "wrong"}">
      <strong>${correct ? "✓ 回答正确！" : "✗ 回答错误"}</strong>
      ${correct ? "" : `你的答案：${formatUserAnswer(q, userAns)}<br>正确答案：${formatAnswer(q)}`}
    </div>`;
  }

  if (state.mode === "exam") {
    html += `<div class="exam-nav" id="exam-nav">`;
    state.questions.forEach((_, i) => {
      let navCls = "exam-nav-item";
      if (i === idx) navCls += " current";
      if (state.answers[state.questions[i].id]) navCls += " answered";
      html += `<div class="${navCls}" data-index="${i}">${i + 1}</div>`;
    });
    html += `</div>`;
  }

  html += `</div>`;
  document.getElementById("quiz-body").innerHTML = html;

  bindOptionEvents(q, isSubmitted);
  if (state.mode === "exam") bindExamNavEvents();
  updateFooterButtons(isPractice, isSubmitted, idx, total);
}

function bindOptionEvents(q, isSubmitted) {
  if (isSubmitted) return;
  document.querySelectorAll(".option-item").forEach((el) => {
    el.addEventListener("click", () => {
      const key = el.dataset.key;
      if (q.type === "multiple") {
        let current = state.answers[q.id] || "";
        if (current.includes(key)) {
          current = current.replace(key, "");
        } else {
          current = (current + key).split("").sort().join("");
        }
        state.answers[q.id] = current;
      } else {
        state.answers[q.id] = key;
      }
      updateQuizUI();
    });
  });
}

function bindExamNavEvents() {
  document.querySelectorAll(".exam-nav-item").forEach((el) => {
    el.addEventListener("click", () => {
      state.currentIndex = parseInt(el.dataset.index, 10);
      updateQuizUI();
    });
  });
}

function updateFooterButtons(isPractice, isSubmitted, idx, total) {
  const btnPrev = document.getElementById("btn-prev");
  const btnSubmit = document.getElementById("btn-submit");
  const btnNext = document.getElementById("btn-next");
  const btnFinish = document.getElementById("btn-finish-exam");

  btnPrev.disabled = idx === 0;

  if (state.mode === "exam") {
    btnSubmit.style.display = "none";
    btnNext.style.display = idx < total - 1 ? "inline-block" : "none";
    btnFinish.style.display = idx === total - 1 ? "inline-block" : "none";
  } else {
    btnSubmit.style.display = isSubmitted ? "none" : "inline-block";
    btnNext.style.display = isSubmitted ? "inline-block" : "none";
    btnFinish.style.display = "none";
    btnNext.textContent = idx < total - 1 ? "下一题" : "查看结果";
  }
}

// ── 提交 / 导航 ──

function submitCurrent() {
  const q = state.questions[state.currentIndex];
  if (!state.answers[q.id]) {
    alert("请先选择一个答案！");
    return;
  }

  state.submitted[q.id] = true;
  const correct = checkAnswer(q, state.answers[q.id]);

  if (!correct) {
    addToWrongBook(q.id);
  } else if (state.mode === "wrong") {
    removeFromWrongBook(q.id);
  }

  updateQuizUI();
}

function goNext() {
  if (state.currentIndex < state.questions.length - 1) {
    state.currentIndex++;
    updateQuizUI();
  } else {
    finishQuiz();
  }
}

function goPrev() {
  if (state.currentIndex > 0) {
    state.currentIndex--;
    updateQuizUI();
  }
}

function finishExam() {
  const unanswered = state.questions.filter((q) => !state.answers[q.id]);
  if (unanswered.length > 0) {
    const ok = confirm(`还有 ${unanswered.length} 道题未作答，确定要交卷吗？`);
    if (!ok) return;
  }

  state.questions.forEach((q) => {
    state.submitted[q.id] = true;
    const ans = state.answers[q.id];
    if (ans && !checkAnswer(q, ans)) {
      addToWrongBook(q.id);
    }
  });

  finishQuiz();
}

function finishQuiz() {
  let correct = 0;
  let wrong = 0;
  const wrongItems = [];

  state.questions.forEach((q) => {
    const ans = state.answers[q.id];
    if (checkAnswer(q, ans)) {
      correct++;
    } else {
      wrong++;
      wrongItems.push({
        id: q.id,
        question: q.question,
        type: q.type,
        userAnswer: ans,
        correctAnswer: q.answer,
        options: q.options,
      });
    }
  });

  const total = state.questions.length;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

  const session = {
    id: state.sessionId,
    mode: state.mode,
    time: Date.now(),
    total,
    correct,
    wrong,
    score: pct,
    wrongItems,
  };
  saveSession(session);

  showResult(session);
}

function showResult(session) {
  showPage("result");
  document.getElementById("result-score").textContent = `${session.score}%`;
  document.getElementById("result-summary").textContent =
    `${getModeLabel(session.mode)} · ${formatDate(session.time)} · 共 ${session.total} 题`;
  document.getElementById("stat-correct").textContent = session.correct;
  document.getElementById("stat-wrong").textContent = session.wrong;
  document.getElementById("stat-total").textContent = session.total;

  document.getElementById("wrong-review-section").style.display = "none";
  document.getElementById("wrong-review-list").innerHTML = "";

  state._lastSession = session;
}

function showWrongReview() {
  const session = state._lastSession;
  if (!session || session.wrongItems.length === 0) {
    alert("本次没有错题，太棒了！");
    return;
  }

  const section = document.getElementById("wrong-review-section");
  const list = document.getElementById("wrong-review-list");
  section.style.display = "block";

  list.innerHTML = session.wrongItems
    .map((item, i) => {
      const q = { type: item.type, answer: item.correctAnswer, options: item.options };
      return `<div class="wrong-item">
        <span class="question-type ${item.type}">${getTypeLabel(item.type)}</span>
        <div class="question-text">${i + 1}. ${item.question}</div>
        <div class="answer-line your-answer">你的答案：${formatUserAnswer(q, item.userAnswer)}</div>
        <div class="answer-line correct-answer">正确答案：${formatAnswer(q)}</div>
      </div>`;
    })
    .join("");

  section.scrollIntoView({ behavior: "smooth" });
}

// ── 练习记录 ──

function renderSessionList() {
  const data = loadStorage();
  const list = document.getElementById("session-list");

  if (data.sessions.length === 0) {
    list.innerHTML = '<p class="empty-hint">暂无练习记录</p>';
    return;
  }

  list.innerHTML = data.sessions
    .map(
      (s) => `<div class="session-item" data-id="${s.id}">
        <div class="session-info">
          <div class="session-title">${getModeLabel(s.mode)}</div>
          <div class="session-meta">${formatDate(s.time)} · ${s.total} 题 · 错 ${s.wrong} 题</div>
        </div>
        <span class="session-score ${s.score >= 60 ? "good" : "bad"}">${s.score}%</span>
      </div>`
    )
    .join("");

  list.querySelectorAll(".session-item").forEach((el) => {
    el.addEventListener("click", () => {
      const session = data.sessions.find((s) => s.id === el.dataset.id);
      if (session) {
        state._lastSession = session;
        showPage("result");
        document.getElementById("result-score").textContent = `${session.score}%`;
        document.getElementById("result-summary").textContent =
          `${getModeLabel(session.mode)} · ${formatDate(session.time)} · 共 ${session.total} 题`;
        document.getElementById("stat-correct").textContent = session.correct;
        document.getElementById("stat-wrong").textContent = session.wrong;
        document.getElementById("stat-total").textContent = session.total;
        document.getElementById("wrong-review-section").style.display = "none";
      }
    });
  });
}

// ── 事件绑定 ──

function bindEvents() {
  document.querySelectorAll(".mode-card").forEach((card) => {
    card.addEventListener("click", () => {
      document.querySelectorAll(".mode-card").forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
      state.selectedMode = card.dataset.mode;
      const panel = document.getElementById("settings-panel");
      if (state.selectedMode === "wrong") {
        panel.querySelector("h3").textContent = "错题练习设置";
      } else {
        panel.querySelector("h3").textContent = "练习设置";
      }
    });
  });

  document.querySelector(".mode-card[data-mode='practice']").classList.add("selected");

  document.querySelectorAll("#type-filter .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#type-filter .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.typeFilter = chip.dataset.type;
    });
  });

  document.getElementById("btn-start").addEventListener("click", startQuiz);
  document.getElementById("btn-quit").addEventListener("click", () => {
    if (confirm("确定要退出吗？当前进度将不会保存。")) showPage("home");
  });
  document.getElementById("btn-submit").addEventListener("click", submitCurrent);
  document.getElementById("btn-next").addEventListener("click", goNext);
  document.getElementById("btn-prev").addEventListener("click", goPrev);
  document.getElementById("btn-finish-exam").addEventListener("click", finishExam);
  document.getElementById("btn-review-wrong").addEventListener("click", showWrongReview);
  document.getElementById("btn-back-home").addEventListener("click", () => showPage("home"));
  document.getElementById("btn-clear-history").addEventListener("click", () => {
    if (confirm("确定清空所有练习记录吗？错题本不会被清除。")) {
      const data = loadStorage();
      data.sessions = [];
      saveStorage(data);
      renderSessionList();
    }
  });
}

init();
