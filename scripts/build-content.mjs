import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BLACK = 1;
const WHITE = 2;

const inputDir = process.argv[2];
const outputFile = process.argv[3] || "content.js";

if (!inputDir) {
  throw new Error("Usage: node scripts/build-content.mjs <sgf-dir> [output]");
}

function propertyValue(sgf, name) {
  const match = sgf.match(new RegExp(`${name}\\[([^\\]]*)\\]`, "i"));
  return match?.[1]?.trim() || "";
}

function setupStones(sgf, property, color) {
  const match = sgf.match(new RegExp(`${property}((?:\\[[a-z]{2}\\])+)`, "i"));
  if (!match) return [];
  return [...match[1].matchAll(/\[([a-z])([a-z])\]/g)].map((item) => ({
    x: item[1].charCodeAt(0) - 97,
    y: item[2].charCodeAt(0) - 97,
    color,
  }));
}

function parseMoves(sgf, size) {
  const moves = [];
  const moveRegex = /;([BW])\[(.*?)\]/gi;
  let match;
  while ((match = moveRegex.exec(sgf))) {
    const raw = match[2];
    if (raw.length < 2) continue;
    const x = raw.charCodeAt(0) - 97;
    const y = raw.charCodeAt(1) - 97;
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    moves.push({ color: match[1].toUpperCase() === "B" ? BLACK : WHITE, x, y });
  }
  return moves;
}

function parseGame(path, fileName) {
  const sgf = readFileSync(path, "utf8");
  const size = Number(propertyValue(sgf, "SZ") || 19);
  const moves = parseMoves(sgf, size);
  if (!moves.length) return null;

  const number = fileName.replace(/\.sgf$/i, "");
  const black = propertyValue(sgf, "PB") || "Black";
  const white = propertyValue(sgf, "PW") || "White";
  const date = propertyValue(sgf, "DT");
  const result = propertyValue(sgf, "RE");
  const handicap = propertyValue(sgf, "HA");
  const suffix = [date, result ? result : "", handicap ? `${handicap}子局` : ""].filter(Boolean).join(" · ");

  return {
    id: `shusaku-${number}`,
    type: "game",
    builtIn: true,
    category: number === "126" ? "经典名局" : "秀策古谱",
    name: `${number === "126" ? "耳赤之局" : `秀策古谱 ${number}`}：${black} vs ${white}${suffix ? ` (${suffix})` : ""}`,
    size,
    setup: [...setupStones(sgf, "AB", BLACK), ...setupStones(sgf, "AW", WHITE)],
    moves,
    source: "A.E. Brouwer Shusaku SGF collection",
  };
}

function stone(point, color) {
  return { x: point[0], y: point[1], color };
}

function problem(id, category, name, prompt, setup, answer, explanation) {
  return {
    id,
    type: "problem",
    builtIn: true,
    category,
    name,
    size: 9,
    setup,
    answer,
    prompt,
    explanation,
  };
}

function rotatePoint([x, y], rotation) {
  if (rotation === 0) return [x, y];
  if (rotation === 1) return [8 - y, x];
  if (rotation === 2) return [8 - x, 8 - y];
  return [y, 8 - x];
}

function transformStones(points, rotation, color) {
  return points.map((point) => stone(rotatePoint(point, rotation), color));
}

function uniqueProblemKey(setup, answer) {
  return [...setup.map((item) => `${item.color}:${item.x},${item.y}`), `A:${answer.color}:${answer.x},${answer.y}`]
    .sort()
    .join("|");
}

function makeProblems() {
  const result = [];
  const seen = new Set();

  const templates = [
    {
      category: "吃子",
      name: "补最后一气",
      prompt: "黑先，补掉白棋最后一气。",
      black: [
        [3, 2],
        [2, 3],
        [4, 3],
      ],
      white: [[3, 3]],
      answer: [3, 4],
      explanation: "这是最基本的提子题：白棋只剩一口气，黑棋补上即可提掉。",
    },
    {
      category: "吃子",
      name: "滚打包收",
      prompt: "黑先，吃住边上一串白棋。",
      black: [
        [2, 2],
        [3, 2],
        [5, 2],
        [2, 3],
        [5, 3],
        [3, 4],
        [4, 4],
      ],
      white: [
        [3, 3],
        [4, 3],
      ],
      answer: [4, 2],
      explanation: "白棋两子只剩上方断点，黑棋落下后白棋整体被提。",
    },
    {
      category: "连接",
      name: "虎口连接",
      prompt: "黑先，补上连接要点。",
      black: [
        [2, 3],
        [3, 2],
        [5, 2],
        [6, 3],
      ],
      white: [
        [3, 4],
        [5, 4],
      ],
      answer: [4, 3],
      explanation: "中间一点是两边黑棋的连接点，先补可以避免被白棋切断。",
    },
    {
      category: "断点",
      name: "切断二子",
      prompt: "黑先，找出切断白棋的急所。",
      black: [
        [3, 2],
        [5, 2],
        [3, 4],
        [5, 4],
      ],
      white: [
        [4, 2],
        [4, 4],
      ],
      answer: [4, 3],
      explanation: "白棋上下呼应，中间就是断点。黑棋先占，白棋难以两边兼顾。",
    },
    {
      category: "死活",
      name: "角上做眼",
      prompt: "黑先，在角上占据眼位。",
      black: [
        [0, 1],
        [1, 0],
        [2, 0],
        [2, 1],
        [0, 2],
        [1, 2],
      ],
      white: [
        [3, 0],
        [3, 1],
        [2, 2],
      ],
      answer: [1, 1],
      explanation: "角上 1-1 是眼形核心。黑棋先占，形状立刻变厚。",
    },
    {
      category: "手筋",
      name: "扑的要点",
      prompt: "黑先，用扑制造对方气紧。",
      black: [
        [2, 2],
        [3, 2],
        [4, 3],
        [2, 4],
      ],
      white: [
        [3, 3],
        [3, 4],
        [4, 4],
      ],
      answer: [2, 3],
      explanation: "扑入对方形中，迫使白棋气紧，是常见的局部手筋。",
    },
  ];

  let index = 1;
  for (const template of templates) {
    for (let rotation = 0; rotation < 4; rotation += 1) {
      for (const shift of [
        [0, 0],
        [0, 1],
        [1, 0],
      ]) {
        const shiftPoint = ([x, y]) => [x + shift[0], y + shift[1]];
        const transformedBlack = transformStones(template.black.map(shiftPoint), rotation, BLACK);
        const transformedWhite = transformStones(template.white.map(shiftPoint), rotation, WHITE);
        const [ax, ay] = rotatePoint(shiftPoint(template.answer), rotation);
        const answer = { x: ax, y: ay, color: BLACK };
        const setup = [...transformedBlack, ...transformedWhite];
        if (setup.some((item) => item.x < 0 || item.y < 0 || item.x > 8 || item.y > 8)) continue;
        if (answer.x < 0 || answer.y < 0 || answer.x > 8 || answer.y > 8) continue;
        if (setup.some((item) => item.x === answer.x && item.y === answer.y)) continue;
        const key = uniqueProblemKey(setup, answer);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(
          problem(
            `local-${String(index).padStart(3, "0")}`,
            template.category,
            `${template.category} ${String(index).padStart(2, "0")}：${template.name}`,
            template.prompt,
            setup,
            answer,
            template.explanation,
          ),
        );
        index += 1;
      }
    }
  }

  return result;
}

const classicGames = readdirSync(inputDir)
  .filter((file) => /^\d{3}\.sgf$/.test(file))
  .sort()
  .map((file) => parseGame(join(inputDir, file), file))
  .filter(Boolean);

const payload = {
  generatedAt: new Date().toISOString(),
  sources: [
    {
      name: "A.E. Brouwer Shusaku SGF collection",
      url: "https://www.cwi.nl/~aeb/go/games/games/Shusaku/index.html",
      note: "Historical Honinbo Shusaku game records, including the 19 castle games and game 126, the Ear-reddening game.",
    },
  ],
  classicGames,
  problems: makeProblems(),
};

writeFileSync(outputFile, `window.GO_CONTENT_PACK = ${JSON.stringify(payload)};\n`);
console.log(`Wrote ${classicGames.length} classic games and ${payload.problems.length} local problems to ${outputFile}`);
