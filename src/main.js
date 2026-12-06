import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "./style.css";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const app = document.querySelector("#app");

const state = {
  fileName: "",
  pages: [],
  fullText: "",
  activeTool: "summary",
  quiz: [],
  flashcards: [],
  flashIndex: 0,
  quizIndex: 0,
  quizScore: 0,
  quizAnswers: [],
  selectedAnswer: null,
  searchQuery: "",
  mindMap: [],
  aiCache: {},
  loading: {},
  aiError: {}
};

const icons = {
  sparkles: "✦", file: "▤", book: "▣", brain: "◈", network: "⌘",
  message: "◌", cards: "▧", quiz: "☷", notes: "≡", upload: "↑",
  search: "⌕", chevron: "⌄", copy: "▢", download: "↓", arrow: "↗",
  check: "✓", close: "×", menu: "☰", plus: "+", clock: "◷",
  target: "◎", layers: "▱", fileText: "▤", zap: "ϟ"
};

const navItems = [
  { id: "summary", label: "Summary", icon: "sparkles", group: "STUDY TOOLS" },
  { id: "reader", label: "PDF Reader", icon: "book" },
  { id: "concepts", label: "Key Concepts", icon: "brain" },
  { id: "mindmap", label: "Mind Map", icon: "network" },
  { id: "ask", label: "Ask your PDF", icon: "message" },
  { id: "flashcards", label: "Flashcards", icon: "cards", group: "PRACTICE" },
  { id: "quiz", label: "Practice Tests", icon: "quiz" },
  { id: "notes", label: "Revision Notes", icon: "notes" }
];

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function wordCount(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function sentences(text) {
  return (text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [])
    .map(s => s.trim().replace(/\s+/g, " "))
    .filter(s => s.length > 35);
}

function cleanPdfText(text) {
  return text
    .replace(/([a-z])-\s*\n\s*([a-z])/gi, "$1$2")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s*\d+\s*$/gm, "")
    .replace(/^\s*(page\s+\d+|chapter\s+contents)\s*$/gim, "")
    .trim();
}

function splitSections(text) {
  const lines = text.split(/\n+/).map(x => x.trim()).filter(Boolean);
  const sections = [];
  let current = { title: "Document overview", text: "" };
  const headingPattern = /^(unit\s+\d+|chapter\s+\d+|module\s+\d+|section\s+\d+|[0-9]+(?:\.[0-9]+)*\s+[A-Z][\w\s,:()-]{2,70})$/i;
  for (const line of lines) {
    const isHeading = line.length < 85 && headingPattern.test(line);
    if (isHeading && current.text.trim()) {
      sections.push(current);
      current = { title: line, text: "" };
    } else if (isHeading) {
      current.title = line;
    } else {
      current.text += line + "\n";
    }
  }
  if (current.text.trim()) sections.push(current);
  if (!sections.length) sections.push({ title: "Document overview", text });
  return sections;
}

function summarizeText(text, maxSentences = 7) {
  const all = sentences(text);
  if (!all.length) return text.slice(0, 700);
  const stop = new Set(("the a an and or but if then than to of in on for with by from as is are was were be been being this that these those it its at into about over under can could should would may might will not no do does did have has had their they them we you your i he she his her our also such").split(" "));
  const freq = {};
  for (const token of text.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || []) {
    if (!stop.has(token)) freq[token] = (freq[token] || 0) + 1;
  }
  const scored = all.map((s, i) => {
    const words = s.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [];
    const score = words.reduce((sum, w) => sum + (freq[w] || 0), 0) / Math.max(words.length, 1);
    const positionBonus = i < 3 ? 0.22 : 0;
    const definitionBonus = /\b(is|are|refers to|defined as|consists of|means)\b/i.test(s) ? 0.18 : 0;
    return { s, i, score: score + positionBonus + definitionBonus };
  });
  const chosen = scored.sort((a, b) => b.score - a.score).slice(0, maxSentences).sort((a, b) => a.i - b.i);
  return chosen.map(x => x.s).join(" ");
}

function extractConcepts(text, limit = 14) {
  const stop = new Set(("the and for are but not you all any can had her was one our out day get has him his how its may new now old see two way who boy did its let put say she too use from with this that into have been were they them then than such also which that").split(" "));
  const words = text.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) || [];
  const counts = new Map();
  words.forEach(w => { if (!stop.has(w)) counts.set(w, (counts.get(w) || 0) + 1); });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit)
    .map(([word, count]) => ({ word: word[0].toUpperCase() + word.slice(1), count }));
}

function makeFlashcards(text) {
  const list = sentences(text).filter(s => /\b(is|are|means|defined as|refers to|consists of|known as)\b/i.test(s));
  return list.slice(0, 20).map(s => {
    const parts = s.split(/\s+(?:is|are|means|refers to|is defined as)\s+/i);
    return { front: parts.length > 1 ? `Define: ${parts[0].replace(/[.?!]$/, "")}` : "What is the key idea?", back: s };
  });
}

function makeQuiz(text) {
  const cards = makeFlashcards(text).slice(0, 8);
  const concepts = extractConcepts(text, 20);
  return cards.map((card, i) => {
    const answer = card.back;
    const wrong = concepts.filter(c => !answer.toLowerCase().includes(c.word.toLowerCase())).slice(i, i + 3).map(c => c.word);
    const options = [answer, ...wrong].slice(0, 4);
    while (options.length < 4) options.push(`A related concept from the document (${options.length})`);
    return { question: card.front, answer, options: options.sort(() => Math.random() - 0.5) };
  });
}

function makeMindMap(text) {
  const sections = splitSections(text);
  return sections.slice(0, 8).map(section => ({
    title: section.title,
    children: extractConcepts(section.text, 4).map(c => c.word)
  }));
}

async function fetchAI(tool, question = "") {
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, documentText: state.fullText, question })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "AI request failed");
  return data;
}

async function loadTool(tool) {
  if (!state.fullText || tool === "reader" || tool === "ask") return;
  if (state.aiCache[tool] || state.loading[tool]) return;
  state.loading[tool] = true;
  state.aiError[tool] = "";
  render();
  try {
    const data = await fetchAI(tool);
    state.aiCache[tool] = data;
    if (tool === "flashcards" && Array.isArray(data.cards)) {
      state.flashcards = data.cards;
      state.flashIndex = 0;
    }
    if (tool === "quiz" && Array.isArray(data.questions)) {
      state.quiz = data.questions;
      state.quizIndex = 0;
      state.quizScore = 0;
      state.selectedAnswer = null;
    }
  } catch (err) {
    state.aiError[tool] = err.message || "AI generation failed";
    showToast("AI request failed — showing local fallback.");
  } finally {
    state.loading[tool] = false;
    render();
  }
}

function loadingBanner(label) {
  return `<div class="overview-card"><div class="overview-icon">✦</div><p>Generating ${label} with Gemini AI… this usually takes 2–5 seconds.</p></div>`;
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setTool(tool) {
  state.activeTool = tool;
  render();
  loadTool(tool);
}

function sidebar() {
  return `
    <aside class="sidebar" id="sidebar">
      <div class="brand">
        <div class="brand-mark"><span>✦</span></div>
        <div><div class="brand-name">paper<span>lens</span></div><div class="brand-caption">YOUR PERSONAL STUDY OS</div></div>
        <button class="icon-btn mobile-close" data-action="close-menu" aria-label="Close menu">×</button>
      </div>
      <div class="workspace-label">WORKSPACE</div>
      <button class="workspace-switch"><span class="workspace-avatar">S</span><span><b>My Workspace</b><small>Personal account</small></span><span class="switch-chevron">⌄</span></button>
      <div class="nav-label">STUDY TOOLS</div>
      <nav>${navItems.map(item => `
        ${item.group === "PRACTICE" ? `<div class="nav-label nav-label-spaced">PRACTICE</div>` : ""}
        <button class="nav-item ${state.activeTool === item.id ? "active" : ""}" data-tool="${item.id}">
          <span class="nav-icon">${icons[item.icon]}</span><span>${item.label}</span>
          ${item.id === "summary" && state.fullText ? `<span class="nav-dot"></span>` : ""}
        </button>`).join("")}
      </nav>
      <div class="sidebar-bottom">
        <div class="plan-card"><div class="plan-icon">✧</div><b>Study smarter</b><p>Your documents, organized in one focused space.</p><button data-action="upload">Add a document <span>↗</span></button></div>
        <div class="profile"><div class="profile-avatar">K</div><div><b>My Account</b><small>Free workspace</small></div><span class="profile-more">···</span></div>
      </div>
    </aside>`;
}

function header() {
  return `<header class="topbar">
    <div class="top-left"><button class="icon-btn menu-btn" data-action="open-menu">☰</button><div class="breadcrumb">Workspace <span>/</span> <b>${navItems.find(x => x.id === state.activeTool)?.label || "Summary"}</b></div></div>
    <div class="top-actions"><div class="status-pill"><i></i> All changes saved locally</div><button class="help-btn" data-action="help">Help</button><div class="top-avatar">K</div></div>
  </header>`;
}

function emptyState() {
  return `<div class="empty-state">
    <div class="empty-art"><div class="art-sheet"><span></span><span></span><span></span><span></span><b>PDF</b></div><div class="art-spark">✦</div></div>
    <div class="eyebrow">YOUR STUDY SPACE, REIMAGINED</div>
    <h2>Turn your documents into<br><em>understanding.</em></h2>
    <p>Upload a PDF to create summaries, discover key concepts, build flashcards, and prepare for your next exam — all in one place.</p>
    <button class="primary-btn upload-main" data-action="upload"><span>↑</span> Upload your first PDF</button>
    <div class="file-hint">PDF files · Up to 50 MB</div>
    <div class="empty-features"><span>✦ Smart summaries</span><span>◈ Key concepts</span><span>▧ Active recall</span></div>
  </div>`;
}

function pageIntro(kicker, title, desc, actions = "") {
  return `<div class="page-intro"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${desc}</p></div><div class="intro-actions">${actions}</div></div>`;
}

function docBanner() {
  return `<div class="doc-banner"><div class="doc-file-icon">PDF</div><div class="doc-info"><b>${escapeHtml(state.fileName)}</b><span>${state.pages.length} pages <i>·</i> ${wordCount(state.fullText).toLocaleString()} words</span></div><div class="doc-ready"><i></i> Ready to study</div><button class="text-btn" data-action="change-file">Change document</button></div>`;
}

function summaryView() {
  if (!state.fullText) return emptyState();
  const intro = pageIntro("YOUR DOCUMENT, DECODED", "Document summary", "A clear, structured overview of the ideas that matter most.", `<button class="secondary-btn" data-action="copy-summary">▢ Copy summary</button><button class="primary-btn small" data-action="download-summary">↓ Export notes</button>`);
  if (state.loading.summary) return `${intro}${docBanner()}${loadingBanner("summary")}`;

  const ai = state.aiCache.summary;
  const sections = ai?.sections || splitSections(state.fullText).map(s => ({ title: s.title, summary: summarizeText(s.text, 4) }));
  const executive = ai?.executiveOverview || summarizeText(state.fullText, 5);
  const topConcepts = ai?.topConcepts || extractConcepts(state.fullText, 8).map(c => c.word);
  const badge = ai ? "AI SUMMARY" : "LOCAL SUMMARY";

  return `${intro}${docBanner()}
    <div class="summary-grid">
      <section class="main-column">
        <div class="section-heading"><div><h3>Executive overview</h3><p>The big picture, at a glance.</p></div><span class="mini-tag"><span>✦</span> ${badge}</span></div>
        <div class="overview-card"><div class="overview-icon">✦</div><p>${escapeHtml(executive)}</p><div class="overview-foot"><span>Generated from ${state.pages.length} pages</span><span>${ai ? "Powered by Gemini" : "Local fallback"}</span></div></div>
        <div class="section-heading section-heading-spaced"><div><h3>Section breakdown</h3><p>Explore the document, one topic at a time.</p></div><span class="count-tag">${sections.length} sections</span></div>
        <div class="section-list">${sections.map((s, i) => `<details class="section-card" ${i === 0 ? "open" : ""}><summary><span class="section-number">${String(i + 1).padStart(2, "0")}</span><span class="section-title">${escapeHtml(s.title)}</span><span class="detail-chevron">⌄</span></summary><div class="section-content"><p>${escapeHtml(s.summary || "Not enough text was found in this section.")}</p></div></details>`).join("")}</div>
      </section>
      <aside class="right-column">
        <div class="side-card"><div class="side-card-title"><span class="side-card-icon violet">◈</span><b>Document insights</b></div><div class="stat-row"><span>Pages</span><b>${state.pages.length}</b></div><div class="stat-row"><span>Words extracted</span><b>${wordCount(state.fullText).toLocaleString()}</b></div><div class="stat-row"><span>Sections found</span><b>${sections.length}</b></div><div class="stat-row"><span>Reading time</span><b>${Math.max(1, Math.ceil(wordCount(state.fullText) / 220))} min</b></div></div>
        <div class="side-card key-card"><div class="side-card-title"><span class="side-card-icon amber">✧</span><b>Top concepts</b></div><div class="concept-chips">${topConcepts.map(w => `<span>${escapeHtml(w)}</span>`).join("")}</div><button class="side-link" data-tool="concepts">Explore all concepts <span>→</span></button></div>
        <div class="tip-card"><div class="tip-spark">✦</div><b>Make it stick.</b><p>Turn this document into flashcards and test your understanding with a quick practice quiz.</p><button data-tool="flashcards">Start revising <span>→</span></button></div>
      </aside>
    </div>`;
}

function readerView() {
  return `${pageIntro("READ & UNDERSTAND", "PDF reader", "Your document, cleanly extracted and ready to explore.", `<button class="secondary-btn" data-action="download-text">↓ Download text</button>`)}
    ${docBanner()}
    <div class="reader-paper"><div class="reader-paper-head"><span>${escapeHtml(state.fileName)}</span><span>${state.pages.length} pages</span></div>${state.pages.map((p, i) => `<section class="reader-page"><div class="page-number">PAGE ${i + 1}</div><p>${escapeHtml(p).replace(/\n/g, "<br>")}</p></section>`).join("")}</div>`;
}

function conceptsView() {
  const intro = pageIntro("THE IMPORTANT STUFF", "Key concepts", "A quick scan of key terms and ideas in your document.", `<button class="secondary-btn" data-action="copy-concepts">▢ Copy list</button>`);
  if (state.loading.concepts) return `${intro}${docBanner()}${loadingBanner("key concepts")}`;

  const aiConcepts = state.aiCache.concepts?.concepts;
  const concepts = aiConcepts || extractConcepts(state.fullText, 24).map(c => ({
    word: c.word,
    category: `${c.count} mentions`,
    context: findContext(c.word, state.fullText)
  }));

  return `${intro}${docBanner()}<div class="concept-grid">${concepts.map((c, i) => `<article class="concept-card"><div class="concept-card-top"><span class="concept-index">${String(i + 1).padStart(2, "0")}</span><span class="concept-frequency">${escapeHtml(c.category || "Key concept")}</span></div><h3>${escapeHtml(c.word)}</h3><p>${escapeHtml(c.context)}</p></article>`).join("")}</div>`;
}

function findContext(word, text) {
  const s = sentences(text).find(x => x.toLowerCase().includes(word.toLowerCase()));
  return s ? s.slice(0, 190) + (s.length > 190 ? "…" : "") : "A recurring term found in your document.";
}

function mindmapView() {
  const intro = pageIntro("SEE THE BIG PICTURE", "Topic map", "A visual outline of the main topics and subtopics.", `<button class="secondary-btn" data-action="download-map">↓ Export outline</button>`);
  if (state.loading.mindmap) return `${intro}${docBanner()}${loadingBanner("mind map")}`;

  const map = state.aiCache.mindmap?.branches || makeMindMap(state.fullText);
  return `${intro}${docBanner()}<div class="mindmap-wrap"><div class="map-root"><span>✦</span><b>${escapeHtml(state.fileName.replace(/\.pdf$/i, ""))}</b><small>DOCUMENT</small></div><div class="map-branches">${map.map((m, i) => `<div class="map-branch"><div class="map-node"><span>${String(i + 1).padStart(2, "0")}</span><b>${escapeHtml(m.title)}</b></div><div class="map-children">${(m.children || []).map(c => `<span>${escapeHtml(c)}</span>`).join("") || "<span>Content overview</span>"}</div></div>`).join("")}</div></div>`;
}

function askView() {
  return `${pageIntro("YOUR DOCUMENT, YOUR QUESTIONS", "Ask your PDF", "Ask anything and get clear answers grounded in your uploaded PDF.")}
    ${docBanner()}<div class="ask-layout"><div class="ask-main"><div class="chat-welcome"><div class="chat-orb">✦</div><h2>What would you like to understand?</h2><p>Ask a question about your document. Answers are generated from your PDF using Gemini AI.</p></div><div class="suggested-questions"><button data-question="What are the main topics in this document?">What are the main topics?</button><button data-question="Explain the most important definitions.">Explain key definitions</button><button data-question="What should I remember for an exam?">What should I remember for an exam?</button></div><div class="chat-history" id="chat-history"></div><form class="ask-form" id="ask-form"><input id="ask-input" placeholder="Ask a question about your PDF…" autocomplete="off" required><button type="submit">↑</button></form><div class="answer-note">✧ Answers are grounded in your uploaded document.</div></div></div>`;
}

function flashcardsView() {
  const intro = pageIntro("ACTIVE RECALL", "Flashcards", "Practice important definitions and ideas from your document.", state.flashcards.length ? `<span class="count-tag">${state.flashIndex + 1} / ${state.flashcards.length}</span>` : "");
  if (state.loading.flashcards) return `${intro}${docBanner()}${loadingBanner("flashcards")}`;

  const cards = state.flashcards;
  if (!cards.length) return `<div>${intro}${docBanner()}<div class="empty-tool"><div>▧</div><h3>No flashcards found yet</h3><p>Try a PDF with definitions or explanatory content.</p></div></div>`;
  const card = cards[state.flashIndex % cards.length];
  return `${intro}${docBanner()}<div class="flash-wrap"><div class="flash-progress"><span style="width:${((state.flashIndex + 1) / cards.length) * 100}%"></span></div><button class="flash-card" id="flash-card"><span class="flash-label" id="flash-label">QUESTION</span><h2 id="flash-text">${escapeHtml(card.front)}</h2><span class="flip-hint">Click card to reveal answer ↻</span></button><div class="flash-controls"><button class="secondary-btn" data-action="flash-prev">← Previous</button><button class="primary-btn" data-action="flash-next">Next card →</button></div></div>`;
}

function quizView() {
  if (state.loading.quiz) return `${pageIntro("CHECK YOUR UNDERSTANDING", "Practice test", "Generating tailored questions from your document.")}${docBanner()}${loadingBanner("practice test")}`;

  const quiz = state.quiz;
  if (!quiz.length) return `${pageIntro("CHECK YOUR UNDERSTANDING", "Practice test", "A quick knowledge check based on your uploaded document.")}${docBanner()}<div class="empty-tool"><div>☷</div><h3>Not enough content for a quiz</h3><p>Upload a document with clear explanatory content to generate a practice quiz.</p></div>`;
  if (state.quizIndex >= quiz.length) return `${pageIntro("YOUR RESULTS", "Practice complete", "Nice work — here's how you did.")}${docBanner()}<div class="result-card"><div class="result-ring">${Math.round(state.quizScore / quiz.length * 100)}<small>%</small></div><h2>${state.quizScore} out of ${quiz.length} correct</h2><p>Keep practicing to strengthen your understanding.</p><button class="primary-btn" data-action="restart-quiz">Try again</button></div>`;
  const q = quiz[state.quizIndex];
  return `${pageIntro("CHECK YOUR UNDERSTANDING", "Practice test", "Choose the best answer for each question.", `<span class="count-tag">QUESTION ${state.quizIndex + 1} OF ${quiz.length}</span>`)}
    ${docBanner()}<div class="quiz-wrap"><div class="quiz-progress"><span style="width:${(state.quizIndex / quiz.length) * 100}%"></span></div><div class="quiz-card"><div class="quiz-kicker">QUESTION ${String(state.quizIndex + 1).padStart(2, "0")}</div><h2>${escapeHtml(q.question)}</h2><div class="quiz-options">${q.options.map((o, i) => `<button class="quiz-option ${state.selectedAnswer === i ? "selected" : ""}" data-answer="${i}"><span>${String.fromCharCode(65 + i)}</span>${escapeHtml(o)}</button>`).join("")}</div><button class="primary-btn quiz-submit" data-action="submit-answer" ${state.selectedAnswer === null ? "disabled" : ""}>${state.quizIndex === quiz.length - 1 ? "Finish test" : "Next question"} →</button></div></div>`;
}

function notesView() {
  if (!state.fullText) return emptyState();
  const intro = pageIntro("QUICK REVISION", "Revision notes", "Condensed notes to help you revisit the essentials.", `<button class="primary-btn small" data-action="download-summary">↓ Download notes</button>`);
  if (state.loading.notes) return `${intro}${docBanner()}${loadingBanner("revision notes")}`;

  const aiSections = state.aiCache.notes?.sections;
  const sections = aiSections || splitSections(state.fullText).map(s => ({ title: s.title, bullets: sentences(s.text).slice(0, 5) }));
  return `${intro}${docBanner()}<div class="notes-paper"><div class="notes-title"><span>STUDY NOTES</span><h2>${escapeHtml(state.fileName.replace(/\.pdf$/i, ""))}</h2></div>${sections.map((s, i) => `<section><h3><span>${i + 1}.</span> ${escapeHtml(s.title)}</h3><ul>${(s.bullets || []).map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul></section>`).join("")}</div>`;
}

function content() {
  if (!state.fullText) return emptyState();
  switch (state.activeTool) {
    case "summary": return summaryView();
    case "reader": return readerView();
    case "concepts": return conceptsView();
    case "mindmap": return mindmapView();
    case "ask": return askView();
    case "flashcards": return flashcardsView();
    case "quiz": return quizView();
    case "notes": return notesView();
    default: return summaryView();
  }
}

function render() {
  app.innerHTML = `${sidebar()}<main class="main-area">${header()}<div class="content">${content()}</div></main><input type="file" id="file-input" accept="application/pdf,.pdf" hidden><div id="toast" class="toast"></div>`;
  bindEvents();
}

function bindEvents() {
  document.querySelectorAll("[data-tool]").forEach(btn => btn.addEventListener("click", () => {
    const tool = btn.dataset.tool;
    if (!state.fullText) { showToast("Upload a PDF to get started."); return; }
    setTool(tool);
  }));
  document.querySelectorAll('[data-action="upload"], [data-action="change-file"]').forEach(btn => btn.addEventListener("click", () => document.querySelector("#file-input").click()));
  document.querySelector("#file-input").addEventListener("change", handleFile);
  document.querySelectorAll('[data-action="open-menu"]').forEach(b => b.addEventListener("click", () => document.querySelector("#sidebar").classList.add("open")));
  document.querySelectorAll('[data-action="close-menu"]').forEach(b => b.addEventListener("click", () => document.querySelector("#sidebar").classList.remove("open")));
  document.querySelectorAll('[data-action="help"]').forEach(b => b.addEventListener("click", () => showToast("Upload a PDF, then choose a study tool from the sidebar.")));
  document.querySelectorAll('[data-action="copy-summary"]').forEach(b => b.addEventListener("click", () => copyText(makeSummaryExport())));
  document.querySelectorAll('[data-action="download-summary"]').forEach(b => b.addEventListener("click", () => downloadText("study-summary.txt", makeSummaryExport())));
  document.querySelectorAll('[data-action="download-text"]').forEach(b => b.addEventListener("click", () => downloadText("extracted-document.txt", state.fullText)));
  document.querySelectorAll('[data-action="copy-concepts"]').forEach(b => b.addEventListener("click", () => {
    const list = state.aiCache.concepts?.concepts?.map(c => `${c.word}: ${c.context}`) || extractConcepts(state.fullText, 24).map(c => c.word);
    copyText(list.join("\n"));
  }));
  document.querySelectorAll('[data-action="download-map"]').forEach(b => b.addEventListener("click", () => {
    const map = state.aiCache.mindmap?.branches || makeMindMap(state.fullText);
    downloadText("topic-outline.txt", map.map(m => `${m.title}\n${(m.children || []).map(x => "  • " + x).join("\n")}`).join("\n\n"));
  }));
  document.querySelectorAll('[data-action="flash-prev"]').forEach(b => b.addEventListener("click", () => { state.flashIndex = (state.flashIndex - 1 + state.flashcards.length) % state.flashcards.length; render(); }));
  document.querySelectorAll('[data-action="flash-next"]').forEach(b => b.addEventListener("click", () => { state.flashIndex = (state.flashIndex + 1) % state.flashcards.length; render(); }));
  document.querySelector("#flash-card")?.addEventListener("click", e => {
    const card = state.flashcards[state.flashIndex % state.flashcards.length];
    const showing = e.currentTarget.dataset.flipped === "true";
    e.currentTarget.dataset.flipped = String(!showing);
    document.querySelector("#flash-label").textContent = showing ? "QUESTION" : "ANSWER";
    document.querySelector("#flash-text").textContent = showing ? card.front : card.back;
    document.querySelector(".flip-hint").textContent = "Click card to flip back ↻";
  });
  document.querySelectorAll("[data-answer]").forEach(b => b.addEventListener("click", () => { state.selectedAnswer = Number(b.dataset.answer); render(); }));
  document.querySelectorAll('[data-action="submit-answer"]').forEach(b => b.addEventListener("click", () => {
    if (state.selectedAnswer === null) return;
    const q = state.quiz[state.quizIndex];
    if (q.options[state.selectedAnswer] === q.answer) state.quizScore++;
    state.quizIndex++; state.selectedAnswer = null; render();
  }));
  document.querySelectorAll('[data-action="restart-quiz"]').forEach(b => b.addEventListener("click", () => { state.quizIndex = 0; state.quizScore = 0; state.selectedAnswer = null; render(); }));
  document.querySelectorAll("[data-question]").forEach(b => b.addEventListener("click", () => { const input = document.querySelector("#ask-input"); if (input) { input.value = b.dataset.question; input.focus(); } }));
  document.querySelector("#ask-form")?.addEventListener("submit", handleQuestion);
}

async function handleFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) { showToast("Please choose a PDF file."); return; }
  if (file.size > 50 * 1024 * 1024) { showToast("This starter supports PDFs up to 50 MB."); return; }
  showToast("Reading your PDF…");
  try {
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(" ").replace(/\s+/g, " ").trim();
      pages.push(pageText);
    }
    const fullText = cleanPdfText(pages.join("\n\n"));
    if (!fullText || wordCount(fullText) < 20) {
      showToast("No selectable text found. This may be a scanned PDF; OCR support is needed.");
      return;
    }
    state.fileName = file.name;
    state.pages = pages;
    state.fullText = fullText;
    state.activeTool = "summary";
    state.aiCache = {};
    state.loading = {};
    state.aiError = {};
    state.flashcards = makeFlashcards(fullText);
    state.quiz = makeQuiz(fullText);
    state.flashIndex = 0; state.quizIndex = 0; state.quizScore = 0; state.selectedAnswer = null;
    render();
    showToast(`Imported ${pdf.numPages} pages. Generating AI summary…`);
    loadTool("summary");
  } catch (err) {
    console.error(err);
    showToast("Could not read this PDF. Try another file.");
  } finally {
    event.target.value = "";
  }
}

function makeSummaryExport() {
  const ai = state.aiCache.summary;
  if (ai) {
    return `DOCUMENT SUMMARY\n${state.fileName}\n\nEXECUTIVE SUMMARY\n${ai.executiveOverview}\n\n${ai.sections.map((s, i) => `SECTION ${i + 1}: ${s.title}\n${s.summary}`).join("\n\n")}\n\nTOP CONCEPTS\n${(ai.topConcepts || []).map(c => `• ${c}`).join("\n")}`;
  }
  const sections = splitSections(state.fullText);
  return `DOCUMENT SUMMARY\n${state.fileName}\n\nEXECUTIVE SUMMARY\n${summarizeText(state.fullText, 7)}\n\n${sections.map((s, i) => `SECTION ${i + 1}: ${s.title}\n${summarizeText(s.text, 5)}`).join("\n\n")}\n\nKEY CONCEPTS\n${extractConcepts(state.fullText, 18).map(c => `• ${c.word} (${c.count} mentions)`).join("\n")}`;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); showToast("Copied to clipboard."); }
  catch { showToast("Clipboard access was blocked by your browser."); }
}

function downloadText(name, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
  showToast("Your file is ready.");
}

async function handleQuestion(event) {
  event.preventDefault();
  const input = document.querySelector("#ask-input");
  const question = input.value.trim();
  if (!question) return;
  const history = document.querySelector("#chat-history");
  const msgId = `msg-${Date.now()}`;
  history.insertAdjacentHTML("beforeend", `<div class="chat-message user-message"><span>You</span><p>${escapeHtml(question)}</p></div><div class="chat-message assistant-message" id="${msgId}"><span>✦ PAPERLENS</span><p>Thinking…</p></div>`);
  input.value = "";
  history.scrollIntoView({ behavior: "smooth", block: "end" });

  try {
    const data = await fetchAI("ask", question);
    const el = document.querySelector(`#${msgId}`);
    if (el) el.innerHTML = `<span>✦ PAPERLENS</span><p>${escapeHtml(data.answer).replace(/\n/g, "<br>")}</p><small>Answered by Gemini AI from your PDF</small>`;
  } catch {
    const queryTerms = question.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [];
    const paras = state.fullText.split(/\n+/).map(p => p.trim()).filter(p => p.length > 45);
    const ranked = paras.map(p => ({ p, score: queryTerms.reduce((n, w) => n + (p.toLowerCase().includes(w) ? 1 : 0), 0) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
    const answer = ranked.length ? ranked.map(x => x.p).join("\n\n") : "I couldn't reach the AI or find a text match. Try another question.";
    const el = document.querySelector(`#${msgId}`);
    if (el) el.innerHTML = `<span>✦ PAPERLENS</span><p>${escapeHtml(answer).replace(/\n/g, "<br>")}</p><small>Local fallback</small>`;
  }
}

render();