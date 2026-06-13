const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const STORAGE_KEY = "go-study-library-v1";

const demoGames = [
  {
    id: "demo-19-shusaku",
    type: "game",
    builtIn: true,
    category: "示例",
    name: "示例棋谱：秀策流开局",
    size: 19,
    setup: [],
    moves: [
      move("pd", BLACK),
      move("dd", WHITE),
      move("qp", BLACK),
      move("dq", WHITE),
      move("fc", BLACK),
      move("cn", WHITE),
      move("po", BLACK),
      move("qf", WHITE),
      move("nd", BLACK),
      move("oc", WHITE),
      move("qc", BLACK),
      move("pc", WHITE),
      move("qd", BLACK),
      move("od", WHITE),
      move("pe", BLACK),
      move("nc", WHITE),
    ],
  },
  {
    id: "demo-13-fuseki",
    type: "game",
    builtIn: true,
    category: "示例",
    name: "示例棋谱：13 路布局",
    size: 13,
    setup: [],
    moves: [
      move("jj", BLACK),
      move("dd", WHITE),
      move("jd", BLACK),
      move("dj", WHITE),
      move("gf", BLACK),
      move("fg", WHITE),
      move("gg", BLACK),
      move("ge", WHITE),
      move("ff", BLACK),
      move("eg", WHITE),
      move("he", BLACK),
      move("eh", WHITE),
    ],
  },
  {
    id: "demo-9-capture",
    type: "game",
    builtIn: true,
    category: "示例",
    name: "基础题：征吃方向",
    size: 9,
    setup: [],
    moves: [
      move("ee", BLACK),
      move("de", WHITE),
      move("df", BLACK),
      move("ed", WHITE),
      move("fd", BLACK),
      move("ef", WHITE),
      move("fe", BLACK),
      move("ce", WHITE),
      move("cf", BLACK),
      move("cd", WHITE),
    ],
  },
];

const state = {
  mode: "play",
  size: 19,
  board: [],
  turn: BLACK,
  captures: { [BLACK]: 0, [WHITE]: 0 },
  history: [],
  snapshots: [],
  moves: [],
  editMode: false,
  editTool: "black",
  lastMove: null,
  games: [],
  selectedGameId: "",
  typeFilter: "problem",
  quiz: null,
};

const boardEl = document.querySelector("#board");
const statusText = document.querySelector("#statusText");
const turnLabel = document.querySelector("#turnLabel");
const moveCount = document.querySelector("#moveCount");
const blackCaptures = document.querySelector("#blackCaptures");
const whiteCaptures = document.querySelector("#whiteCaptures");
const editMode = document.querySelector("#editMode");
const typeFilter = document.querySelector("#typeFilter");
const gameSelect = document.querySelector("#gameSelect");
const quizMove = document.querySelector("#quizMove");
const moveField = document.querySelector("#moveField");
const quizMeta = document.querySelector("#quizMeta");
const quizResult = document.querySelector("#quizResult");
const libraryList = document.querySelector("#libraryList");
const sgfFile = document.querySelector("#sgfFile");
const sgfText = document.querySelector("#sgfText");

function move(point, color) {
  return {
    x: point.charCodeAt(0) - 97,
    y: point.charCodeAt(1) - 97,
    color,
  };
}

function coordLabel(x, y) {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}

function opponent(color) {
  return color === BLACK ? WHITE : BLACK;
}

function colorName(color) {
  return color === BLACK ? "黑" : "白";
}

function idx(x, y, size = state.size) {
  return y * size + x;
}

function emptyBoard(size) {
  return Array(size * size).fill(EMPTY);
}

function serialize(board) {
  return board.join("");
}

function cloneBoard(board = state.board) {
  return board.slice();
}

function normalizeEntry(entry, fallback = {}) {
  return {
    ...fallback,
    ...entry,
    type: entry.type || "game",
    category: entry.category || fallback.category || (entry.builtIn ? "内置" : "我的棋谱"),
    setup: Array.isArray(entry.setup) ? entry.setup : [],
    builtIn: Boolean(entry.builtIn || fallback.builtIn),
  };
}

function filteredEntries() {
  if (state.typeFilter === "all") return state.games;
  if (state.typeFilter === "custom") return state.games.filter((entry) => !entry.builtIn);
  if (state.typeFilter === "game") {
    return state.games.filter((entry) => entry.type === "game" && entry.builtIn);
  }
  return state.games.filter((entry) => entry.type === state.typeFilter);
}

function getSelectedEntry() {
  const entries = filteredEntries();
  if (!entries.length) return null;
  return entries.find((entry) => entry.id === state.selectedGameId) || entries[0];
}

function applySetup(board, setup, size) {
  for (const item of setup || []) {
    if (item.x < 0 || item.y < 0 || item.x >= size || item.y >= size) continue;
    board[idx(item.x, item.y, size)] = item.color;
  }
  return board;
}

function entryMeta(entry) {
  if (entry.type === "problem") return `${entry.category} · ${entry.size} 路 · 局部题`;
  const setupText = entry.setup?.length ? ` · 预置 ${entry.setup.length} 子` : "";
  return `${entry.category} · ${entry.size} 路 · ${entry.moves.length} 手${setupText}`;
}

function resetGame(size = state.size) {
  state.size = size;
  state.board = emptyBoard(size);
  state.turn = BLACK;
  state.captures = { [BLACK]: 0, [WHITE]: 0 };
  state.history = [];
  state.snapshots = [serialize(state.board)];
  state.moves = [];
  state.lastMove = null;
  state.quiz = null;
  render();
  setStatus("黑先，请落子。");
}

function setStatus(message) {
  statusText.textContent = message;
}

function neighbors(x, y, size = state.size) {
  const result = [];
  if (x > 0) result.push([x - 1, y]);
  if (x < size - 1) result.push([x + 1, y]);
  if (y > 0) result.push([x, y - 1]);
  if (y < size - 1) result.push([x, y + 1]);
  return result;
}

function collectGroup(board, x, y, size = state.size) {
  const color = board[idx(x, y, size)];
  const stones = [];
  const liberties = new Set();
  const seen = new Set([`${x},${y}`]);
  const stack = [[x, y]];

  while (stack.length) {
    const [cx, cy] = stack.pop();
    stones.push([cx, cy]);
    for (const [nx, ny] of neighbors(cx, cy, size)) {
      const value = board[idx(nx, ny, size)];
      const key = `${nx},${ny}`;
      if (value === EMPTY) {
        liberties.add(key);
      } else if (value === color && !seen.has(key)) {
        seen.add(key);
        stack.push([nx, ny]);
      }
    }
  }

  return { stones, liberties };
}

function attemptMove(board, size, x, y, color, snapshots = state.snapshots) {
  if (x < 0 || y < 0 || x >= size || y >= size) return { ok: false, reason: "坐标超出棋盘。" };
  if (board[idx(x, y, size)] !== EMPTY) return { ok: false, reason: "这里已经有棋子。" };

  const next = board.slice();
  next[idx(x, y, size)] = color;
  let captured = 0;

  for (const [nx, ny] of neighbors(x, y, size)) {
    if (next[idx(nx, ny, size)] !== opponent(color)) continue;
    const group = collectGroup(next, nx, ny, size);
    if (group.liberties.size === 0) {
      captured += group.stones.length;
      for (const [gx, gy] of group.stones) {
        next[idx(gx, gy, size)] = EMPTY;
      }
    }
  }

  const ownGroup = collectGroup(next, x, y, size);
  if (ownGroup.liberties.size === 0) return { ok: false, reason: "不可自杀。" };

  const previousOpponentBoard = snapshots[snapshots.length - 2];
  if (previousOpponentBoard && serialize(next) === previousOpponentBoard) {
    return { ok: false, reason: "此处为打劫，需先在别处下一手。" };
  }

  return { ok: true, board: next, captured };
}

function playAt(x, y) {
  if (state.mode === "study") {
    answerQuiz(x, y);
    return;
  }

  if (state.editMode) {
    const next = cloneBoard();
    next[idx(x, y)] = state.editTool === "erase" ? EMPTY : state.editTool === "black" ? BLACK : WHITE;
    state.history.push(snapshot());
    state.board = next;
    state.snapshots = [serialize(state.board)];
    state.moves = [];
    state.lastMove = null;
    render();
    setStatus("已编辑棋盘。关闭编辑摆子后继续对弈。");
    return;
  }

  const result = attemptMove(state.board, state.size, x, y, state.turn);
  if (!result.ok) {
    setStatus(result.reason);
    return;
  }

  state.history.push(snapshot());
  state.board = result.board;
  state.captures[state.turn] += result.captured;
  state.moves.push({ x, y, color: state.turn });
  state.snapshots.push(serialize(state.board));
  state.lastMove = { x, y };
  const playedColor = state.turn;
  state.turn = opponent(state.turn);
  render();
  setStatus(`${colorName(playedColor)}棋落在 ${coordLabel(x, y)}。${colorName(state.turn)}走。`);
}

function snapshot() {
  return {
    board: cloneBoard(),
    turn: state.turn,
    captures: { ...state.captures },
    snapshots: state.snapshots.slice(),
    moves: state.moves.map((item) => ({ ...item })),
    lastMove: state.lastMove ? { ...state.lastMove } : null,
  };
}

function restore(snap) {
  state.board = snap.board.slice();
  state.turn = snap.turn;
  state.captures = { ...snap.captures };
  state.snapshots = snap.snapshots.slice();
  state.moves = snap.moves.map((item) => ({ ...item }));
  state.lastMove = snap.lastMove ? { ...snap.lastMove } : null;
}

function undo() {
  const snap = state.history.pop();
  if (!snap) {
    setStatus("没有可悔的棋。");
    return;
  }
  restore(snap);
  render();
  setStatus(`已悔棋，${colorName(state.turn)}走。`);
}

function passMove() {
  state.history.push(snapshot());
  state.snapshots.push(serialize(state.board));
  state.lastMove = null;
  state.turn = opponent(state.turn);
  render();
  setStatus(`已停一手，${colorName(state.turn)}走。`);
}

function saveCurrentGame() {
  if (!state.moves.length) {
    setStatus("当前还没有可保存的落子。");
    return;
  }

  const defaultName = `自摆棋谱 ${new Date().toLocaleString("zh-CN", { hour12: false })}`;
  const name = window.prompt("棋谱名称", defaultName);
  if (!name) return;

  const game = {
    id: `manual-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    type: "game",
    builtIn: false,
    category: "我的棋谱",
    name: name.trim(),
    size: state.size,
    setup: [],
    moves: state.moves.map((item) => ({ ...item })),
  };
  state.games.push(game);
  state.typeFilter = "custom";
  state.selectedGameId = game.id;
  saveGames();
  render();
  setStatus("当前棋谱已保存到棋谱库。");
}

function getStarPoints(size) {
  if (size === 19) return [3, 9, 15].flatMap((x) => [3, 9, 15].map((y) => [x, y]));
  if (size === 13) return [3, 6, 9].flatMap((x) => [3, 6, 9].map((y) => [x, y]));
  if (size === 9) return [2, 4, 6].flatMap((x) => [2, 4, 6].map((y) => [x, y]));
  return [];
}

function renderBoard() {
  boardEl.innerHTML = "";
  const size = state.size;
  const padding = 5.6;
  const span = 100 - padding * 2;
  const step = span / (size - 1);
  boardEl.style.setProperty("--cell", `${step * 1.42}%`);

  for (let i = 0; i < size; i += 1) {
    const pos = padding + step * i;
    const h = document.createElement("div");
    h.className = "grid-line horizontal";
    h.style.left = `${padding}%`;
    h.style.right = `${padding}%`;
    h.style.top = `${pos}%`;
    boardEl.appendChild(h);

    const v = document.createElement("div");
    v.className = "grid-line vertical";
    v.style.top = `${padding}%`;
    v.style.bottom = `${padding}%`;
    v.style.left = `${pos}%`;
    boardEl.appendChild(v);
  }

  for (const [x, y] of getStarPoints(size)) {
    const star = document.createElement("div");
    star.className = "star-point";
    star.style.left = `${padding + step * x}%`;
    star.style.top = `${padding + step * y}%`;
    boardEl.appendChild(star);
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const point = document.createElement("button");
      point.className = "intersection";
      point.type = "button";
      point.style.left = `${padding + step * x}%`;
      point.style.top = `${padding + step * y}%`;
      point.setAttribute("aria-label", `${coordLabel(x, y)}`);
      point.dataset.x = String(x);
      point.dataset.y = String(y);

      const value = state.board[idx(x, y)];
      if (value !== EMPTY) {
        const stone = document.createElement("span");
        stone.className = `stone ${value === BLACK ? "black" : "white"}`;
        point.appendChild(stone);
      }

      if (state.lastMove && state.lastMove.x === x && state.lastMove.y === y) {
        point.classList.add("last-move");
      }

      if (state.quiz?.showHint && state.quiz.target.x === x && state.quiz.target.y === y) {
        point.classList.add("target-mark");
      }

      boardEl.appendChild(point);
    }
  }
}

function renderStats() {
  turnLabel.textContent = colorName(state.turn);
  moveCount.textContent = String(state.snapshots.length - 1);
  blackCaptures.textContent = String(state.captures[BLACK]);
  whiteCaptures.textContent = String(state.captures[WHITE]);
}

function renderLibrary() {
  gameSelect.innerHTML = "";
  libraryList.innerHTML = "";
  typeFilter.value = state.typeFilter;

  const entries = filteredEntries();
  if (!entries.some((entry) => entry.id === state.selectedGameId)) {
    state.selectedGameId = entries[0]?.id || "";
  }

  for (const game of entries) {
    const option = document.createElement("option");
    option.value = game.id;
    option.textContent = game.name;
    gameSelect.appendChild(option);

    const item = document.createElement("button");
    item.className = `game-item ${game.id === state.selectedGameId ? "active" : ""}`;
    item.type = "button";
    item.dataset.gameId = game.id;
    item.innerHTML = `<strong>${escapeHtml(game.name)}</strong><span class="game-meta">${escapeHtml(entryMeta(game))}</span>`;
    libraryList.appendChild(item);
  }

  gameSelect.value = state.selectedGameId;
  const selected = getSelectedEntry();
  const isProblem = selected?.type === "problem";
  moveField.classList.toggle("hidden", Boolean(isProblem));
  quizMove.max = selected?.moves ? String(selected.moves.length) : "1";
  quizMove.disabled = Boolean(isProblem);
}

function renderPanels() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.mode === state.mode);
  });
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.classList.toggle("hidden", panel.dataset.panel !== state.mode);
  });
}

function render() {
  renderPanels();
  renderBoard();
  renderStats();
  renderLibrary();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function saveGames() {
  const customGames = state.games.filter((game) => !game.builtIn);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(customGames));
}

function loadGames() {
  const pack = window.GO_CONTENT_PACK || {};
  const builtInEntries = [
    ...(pack.problems || []),
    ...(pack.classicGames || []),
    ...demoGames,
  ].map((entry) => normalizeEntry(entry, { builtIn: true }));
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]").map((entry) =>
      normalizeEntry(entry, { builtIn: false, category: "我的棋谱" }),
    );
    state.games = [...builtInEntries, ...stored];
  } catch {
    state.games = builtInEntries;
  }
  state.selectedGameId = filteredEntries()[0]?.id || state.games[0]?.id || "";
}

function parseSgfCollection(text, fallbackName = "导入棋谱") {
  const games = [];
  const chunks = splitSgfGames(text);
  chunks.forEach((chunk, index) => {
    const sizeMatch = chunk.match(/SZ\[(\d+)\]/i);
    const nameMatch = chunk.match(/GN\[([^\]]+)\]/i);
    const blackMatch = chunk.match(/PB\[([^\]]+)\]/i);
    const whiteMatch = chunk.match(/PW\[([^\]]+)\]/i);
    const size = sizeMatch ? Number(sizeMatch[1]) : 19;
    if (![9, 13, 19].includes(size)) return;

    const moves = [];
    const moveRegex = /;([BW])\[(.*?)\]/gi;
    let match;
    while ((match = moveRegex.exec(chunk))) {
      const raw = match[2];
      if (raw.length < 2) continue;
      moves.push({
        color: match[1].toUpperCase() === "B" ? BLACK : WHITE,
        x: raw.charCodeAt(0) - 97,
        y: raw.charCodeAt(1) - 97,
      });
    }

    if (!moves.length) return;
    const playerSuffix = blackMatch || whiteMatch ? `：${blackMatch?.[1] || "黑"} vs ${whiteMatch?.[1] || "白"}` : "";
    games.push({
      id: `sgf-${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`,
      type: "game",
      builtIn: false,
      category: "我的棋谱",
      name: nameMatch?.[1] || `${fallbackName}${chunks.length > 1 ? ` ${index + 1}` : ""}${playerSuffix}`,
      size,
      setup: [
        ...parseSetupStones(chunk, "AB", BLACK, size),
        ...parseSetupStones(chunk, "AW", WHITE, size),
      ],
      moves: moves.filter((item) => item.x >= 0 && item.y >= 0 && item.x < size && item.y < size),
    });
  });
  return games;
}

function parseSetupStones(sgf, property, color, size) {
  const match = sgf.match(new RegExp(`${property}((?:\\[[a-z]{2}\\])+)`, "i"));
  if (!match) return [];
  return [...match[1].matchAll(/\[([a-z])([a-z])\]/g)]
    .map((item) => ({
      x: item[1].charCodeAt(0) - 97,
      y: item[2].charCodeAt(0) - 97,
      color,
    }))
    .filter((item) => item.x >= 0 && item.y >= 0 && item.x < size && item.y < size);
}

function splitSgfGames(text) {
  const games = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "(") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        games.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return games.length ? games : [text];
}

function buildPositionFromGame(game, moveNumber) {
  let board = applySetup(emptyBoard(game.size), game.setup, game.size);
  const captures = { [BLACK]: 0, [WHITE]: 0 };
  const snapshots = [serialize(board)];
  const limit = Math.max(0, Math.min(moveNumber - 1, game.moves.length));

  for (let i = 0; i < limit; i += 1) {
    const item = game.moves[i];
    const result = attemptMove(board, game.size, item.x, item.y, item.color, snapshots);
    if (!result.ok) continue;
    board = result.board;
    captures[item.color] += result.captured;
    snapshots.push(serialize(board));
  }

  return { board, captures, snapshots };
}

function startQuiz(moveNumber = Number(quizMove.value)) {
  const game = getSelectedEntry();
  if (!game) return;
  if (game.type === "problem") {
    startProblemQuiz(game);
    return;
  }
  startGameQuiz(game, moveNumber);
}

function startGameQuiz(game, moveNumber = Number(quizMove.value)) {
  const targetIndex = Math.max(0, Math.min(moveNumber - 1, game.moves.length - 1));
  const target = game.moves[targetIndex];
  const position = buildPositionFromGame(game, targetIndex + 1);

  state.mode = "study";
  state.size = game.size;
  state.board = position.board;
  state.captures = position.captures;
  state.snapshots = position.snapshots;
  state.history = [];
  state.turn = target.color;
  state.lastMove = null;
  state.quiz = {
    kind: "game",
    gameId: game.id,
    moveNumber: targetIndex + 1,
    target,
    explanation: "",
    showHint: false,
    solved: false,
  };
  quizMove.value = String(targetIndex + 1);
  quizMeta.textContent = `${game.name} · 第 ${targetIndex + 1} 手 · ${colorName(target.color)}棋`;
  quizResult.textContent = "请在棋盘上点出实战下一手。";
  quizResult.className = "";
  render();
  setStatus(`做题模式：找出第 ${targetIndex + 1} 手。`);
}

function startProblemQuiz(problem) {
  const board = applySetup(emptyBoard(problem.size), problem.setup, problem.size);
  state.mode = "study";
  state.size = problem.size;
  state.board = board;
  state.captures = { [BLACK]: 0, [WHITE]: 0 };
  state.snapshots = [serialize(state.board)];
  state.history = [];
  state.turn = problem.answer.color;
  state.lastMove = null;
  state.quiz = {
    kind: "problem",
    gameId: problem.id,
    moveNumber: 1,
    target: problem.answer,
    explanation: problem.explanation || "",
    showHint: false,
    solved: false,
  };
  quizMeta.textContent = `${problem.name} · ${problem.prompt || `${colorName(problem.answer.color)}先`}`;
  quizResult.textContent = "请在棋盘上点出正解。";
  quizResult.className = "";
  render();
  setStatus(`局部题：${problem.prompt || "请找正解。"}`);
}

function answerQuiz(x, y) {
  if (!state.quiz) {
    setStatus("请先开始一道题。");
    return;
  }

  const { target } = state.quiz;
  if (x === target.x && y === target.y) {
    const result = attemptMove(state.board, state.size, x, y, target.color, state.snapshots);
    if (result.ok) {
      state.board = result.board;
      state.snapshots.push(serialize(state.board));
      state.captures[target.color] += result.captured;
      state.lastMove = { x, y };
    }
    state.quiz.solved = true;
    quizResult.textContent = state.quiz.explanation
      ? `正确：${coordLabel(x, y)}。${state.quiz.explanation}`
      : `正确：${coordLabel(x, y)}`;
    quizResult.className = "correct";
    setStatus("答对了，可以进入下一题。");
    render();
    return;
  }

  quizResult.textContent = `不对。你点了 ${coordLabel(x, y)}，再想一手。`;
  quizResult.className = "wrong";
  setStatus("答案不对，棋盘未落子。");
}

function nextQuiz() {
  const game = getSelectedEntry();
  if (!game) return;
  if (game.type === "problem") {
    const entries = filteredEntries();
    const index = entries.findIndex((entry) => entry.id === game.id);
    state.selectedGameId = entries[(index + 1 + entries.length) % entries.length].id;
    startQuiz();
    return;
  }
  const current = state.quiz?.moveNumber || Number(quizMove.value) || 1;
  const next = current >= game.moves.length ? 1 : current + 1;
  startQuiz(next);
}

function showHint() {
  if (!state.quiz) return;
  state.quiz.showHint = true;
  quizResult.textContent = `提示：${colorName(state.quiz.target.color)}棋在 ${coordLabel(state.quiz.target.x, state.quiz.target.y)}。`;
  quizResult.className = "";
  renderBoard();
}

async function importSgf() {
  const texts = [];
  for (const file of sgfFile.files) {
    texts.push(await file.text());
  }
  if (sgfText.value.trim()) texts.push(sgfText.value);
  const imported = texts.flatMap((text, i) => parseSgfCollection(text, `导入棋谱 ${i + 1}`));
  if (!imported.length) {
    setStatus("没有识别到可用 SGF 棋谱。");
    return;
  }

  state.games.push(...imported);
  state.typeFilter = "custom";
  state.selectedGameId = imported[0].id;
  saveGames();
  sgfText.value = "";
  sgfFile.value = "";
  render();
  setStatus(`已导入 ${imported.length} 份棋谱。`);
}

boardEl.addEventListener("click", (event) => {
  const point = event.target.closest(".intersection");
  if (!point) return;
  playAt(Number(point.dataset.x), Number(point.dataset.y));
});

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    state.mode = tab.dataset.mode;
    if (state.mode === "study" && !state.quiz) startQuiz();
    render();
  });
});

document.querySelectorAll("[data-size]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-size]").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    resetGame(Number(button.dataset.size));
  });
});

document.querySelector("#undoBtn").addEventListener("click", undo);
document.querySelector("#passBtn").addEventListener("click", passMove);
document.querySelector("#resetBtn").addEventListener("click", () => resetGame(state.size));
document.querySelector("#saveGameBtn").addEventListener("click", saveCurrentGame);
document.querySelector("#startQuizBtn").addEventListener("click", () => startQuiz());
document.querySelector("#hintBtn").addEventListener("click", showHint);
document.querySelector("#nextQuizBtn").addEventListener("click", nextQuiz);
document.querySelector("#importBtn").addEventListener("click", importSgf);

editMode.addEventListener("change", () => {
  state.editMode = editMode.checked;
  setStatus(state.editMode ? "编辑摆子已开启。" : `${colorName(state.turn)}走。`);
});

document.querySelectorAll("[data-tool]").forEach((button) => {
  button.addEventListener("click", () => {
    state.editTool = button.dataset.tool;
    document.querySelectorAll("[data-tool]").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

gameSelect.addEventListener("change", () => {
  state.selectedGameId = gameSelect.value;
  const selected = getSelectedEntry();
  quizMove.max = selected?.moves ? String(selected.moves.length) : "1";
  renderLibrary();
});

typeFilter.addEventListener("change", () => {
  state.typeFilter = typeFilter.value;
  state.selectedGameId = filteredEntries()[0]?.id || "";
  state.quiz = null;
  render();
});

libraryList.addEventListener("click", (event) => {
  const item = event.target.closest(".game-item");
  if (!item) return;
  state.selectedGameId = item.dataset.gameId;
  renderLibrary();
});

loadGames();
resetGame(19);
