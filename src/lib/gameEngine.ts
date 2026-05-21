/**
 * GAME ENGINE MODULE: CỜ CARO X.O GOLD
 * Standard Gomoku & Caro Custom Rules
 */

export interface GameRuleConfig {
  blockTwo: boolean;      // Chặn 2 đầu không tính thắng
  overline: boolean;      // Cho phép quá 5 quân (overline) thắng. Nếu sai, bắt buộc đúng 5 quân.
  doubleThree: boolean;   // Cấm nước đôi ba (double-three)
}

// Directions to search: [rowDelta, colDelta]
export const DIRECTIONS = [
  [0, 1],   // Ngang
  [1, 0],   // Dọc
  [1, 1],   // Chéo xuôi \
  [1, -1]   // Chéo ngược /
];

/**
 * Kiểm tra xem có người chiến thắng tại vị trí mới đánh (r, c) hay không.
 * Trả về danh sách các tọa độ tạo nên chiến thắng, hoặc null nếu chưa thắng.
 */
export function checkWin(
  board: string[][],
  r: number,
  c: number,
  config: GameRuleConfig
): { winner: string; line: [number, number][] } | null {
  const size = board.length;
  const player = board[r][c];
  if (!player) return null;

  for (const [dr, dc] of DIRECTIONS) {
    const line: [number, number][] = [[r, colWrap(c, size)]];
    
    // Đếm về phía trước (hướng +dr, +dc)
    let rF = r + dr;
    let cF = c + dc;
    let frontBlocked = false;
    let frontCount = 0;
    while (rF >= 0 && rF < size && cF >= 0 && cF < size) {
      if (board[rF][cF] === player) {
        line.push([rF, cF]);
        frontCount++;
        rF += dr;
        cF += dc;
      } else {
        if (board[rF][cF] !== "") {
          frontBlocked = true;
        }
        break;
      }
    }
    if (rF < 0 || rF >= size || cF < 0 || cF >= size) {
      frontBlocked = true; // Biên của bàn cờ cũng coi là chặn
    }

    // Đếm về phía sau (hướng -dr, -dc)
    let rB = r - dr;
    let cB = c - dc;
    let backBlocked = false;
    let backCount = 0;
    while (rB >= 0 && rB < size && cB >= 0 && cB < size) {
      if (board[rB][cB] === player) {
        line.unshift([rB, cB]);
        backCount++;
        rB -= dr;
        cB -= dc;
      } else {
        if (board[rB][cB] !== "") {
          backBlocked = true;
        }
        break;
      }
    }
    if (rB < 0 || rB >= size || cB < 0 || cB >= size) {
      backBlocked = true;
    }

    const totalStones = 1 + frontCount + backCount;

    // Xét điều kiện chặn 2 đầu (blockTwo)
    if (config.blockTwo && frontBlocked && backBlocked) {
      continue; // Bị chặn cả 2 đầu -> không tính là thắng
    }

    // Xét điều kiện overline
    if (totalStones === 5) {
      return { winner: player, line };
    } else if (totalStones > 5) {
      if (config.overline) {
        return { winner: player, line }; // Gomoku tự do cho phép thắng khi nhiều hơn 5 quân
      }
      // Gomoku chuẩn không tính quá 5 quân là thắng
    }
  }

  return null;
}

function colWrap(c: number, size: number) {
  return c;
}

/**
 * Kiểm tra xem nước cờ tại (r, c) có tạo ra Double-Three (hai vây ba trống 2 đầu) cho người chơi hay không.
 */
export function isDoubleThreeViolation(
  board: string[][],
  r: number,
  c: number,
  player: string
): boolean {
  const size = board.length;
  // Giả định đánh thử quân vào (r, c)
  const tempBoard = board.map(row => [...row]);
  tempBoard[r][c] = player;

  let openThrees = 0;

  for (const [dr, dc] of DIRECTIONS) {
    // Tìm các chuỗi 3 quân của 'player' liên tục, trống cả hai đầu
    // Để đơn giản và nhanh, xét dải 5 ô xung quanh vị trí mới đánh
    let countInLine = 1;
    let leftBlank = false;
    let rightBlank = false;

    // Tiến
    let rF = r + dr;
    let cF = c + dc;
    while (rF >= 0 && rF < size && cF >= 0 && cF < size && tempBoard[rF][cF] === player) {
      countInLine++;
      rF += dr;
      cF += dc;
    }
    if (rF >= 0 && rF < size && cF >= 0 && cF < size && tempBoard[rF][cF] === "") {
      rightBlank = true;
    }

    // Lùi
    let rB = r - dr;
    let cB = c - dc;
    while (rB >= 0 && rB < size && cB >= 0 && cB < size && tempBoard[rB][cB] === player) {
      countInLine++;
      rB -= dr;
      cB -= dc;
    }
    if (rB >= 0 && rB < size && cB >= 0 && cB < size && tempBoard[rB][cB] === "") {
      leftBlank = true;
    }

    if (countInLine === 3 && leftBlank && rightBlank) {
      openThrees++;
    }
  }

  return openThrees >= 2;
}

/**
 * HEURISTIC EVALUATION FOR BOT SEARCH
 * Tính điểm ưu tiên cho một ô cờ nhất định dựa trên các chuỗi tấn công/phòng thủ
 */
export function scorePosition(
  board: string[][],
  r: number,
  c: number,
  player: string,
  config: GameRuleConfig
): number {
  const size = board.length;
  const opponent = player === "X" ? "O" : "X";
  let score = 0;

  // Nếu ô không trống, không cho điểm
  if (board[r][c] !== "") return -1;

  for (const [dr, dc] of DIRECTIONS) {
    // Đo lường tấn công (chuỗi quân của bot) và phòng thủ (chuỗi quân của đối thủ)
    const attackPattern = analyzePattern(board, r, c, dr, dc, player, config);
    const defensePattern = analyzePattern(board, r, c, dr, dc, opponent, config);

    score += evaluatePatternScore(attackPattern, true);
    score += evaluatePatternScore(defensePattern, false);
  }

  return score;
}

interface PatternInfo {
  count: number;         // Số lượng quân cùng màu
  openEnds: number;      // Số đầu rỗng/trống (0, 1 hoặc 2)
  isBlockedByEnemy: boolean;
}

function analyzePattern(
  board: string[][],
  r: number,
  c: number,
  dr: number,
  dc: number,
  activePlayer: string,
  config: GameRuleConfig
): PatternInfo {
  const size = board.length;
  let count = 1;
  let openEnds = 0;
  const opponent = activePlayer === "X" ? "O" : "X";

  // Tiến
  let rF = r + dr;
  let cF = c + dc;
  let frontType = "border"; // mặc định là biên bò
  while (rF >= 0 && rF < size && cF >= 0 && cF < size) {
    if (board[rF][cF] === activePlayer) {
      count++;
      rF += dr;
      cF += dc;
    } else {
      frontType = board[rF][cF] === "" ? "empty" : "enemy";
      break;
    }
  }

  // Lùi
  let rB = r - dr;
  let cB = c - dc;
  let backType = "border";
  while (rB >= 0 && rB < size && cB >= 0 && cB < size) {
    if (board[rB][cB] === activePlayer) {
      count++;
      rB -= dr;
      cB -= dc;
    } else {
      backType = board[rB][cB] === "" ? "empty" : "enemy";
      break;
    }
  }

  if (frontType === "empty") openEnds++;
  if (backType === "empty") openEnds++;

  const isBlockedByEnemy = (frontType === "enemy" && backType === "enemy");

  return { count, openEnds, isBlockedByEnemy };
}

function evaluatePatternScore(pattern: PatternInfo, isAttack: boolean): number {
  const { count, openEnds, isBlockedByEnemy } = pattern;
  const multiplier = isAttack ? 1.0 : 0.85; // Ưu tiên tấn công hơn phòng thủ nhẹ một chút

  if (count >= 5) {
    return 1000000 * multiplier; // Thắng ngay lập tức
  }

  if (count === 4) {
    if (openEnds === 2) return 50000 * multiplier; // Thắng chắc chắn (4 quân tự do)
    if (openEnds === 1) return 10000 * multiplier; // 4 bị chặn 1 đầu
  }

  if (count === 3) {
    if (openEnds === 2) return 8000 * multiplier;  // 3 quân tự do cực nguy hiểm
    if (openEnds === 1) return 1500 * multiplier;
  }

  if (count === 2) {
    if (openEnds === 2) return 800 * multiplier;
    if (openEnds === 1) return 150 * multiplier;
  }

  if (count === 1) {
    if (openEnds === 2) return 50 * multiplier;
    if (openEnds === 1) return 10 * multiplier;
  }

  return 0;
}

/**
 * Trả về danh sách tất cả các nước đi khả dụng nằm ở gần các ô đã đánh cờ (bussiness optimization).
 * Điều này ngăn không cho việc duyệt toàn bộ 225 ô (15x15) trong MiniMax.
 */
function getCandidateMoves(board: string[][], offset = 1): [number, number][] {
  const size = board.length;
  const candidates = new Map<string, [number, number]>();

  // Nếu bàn cờ trống rỗng hoàn toàn, trả về điểm trung tâm
  let empty = true;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] !== "") {
        empty = false;
        // Gom các ô trống lân cận
        for (let dr = -offset; dr <= offset; dr++) {
          for (let dc = -offset; dc <= offset; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === "") {
              const key = `${nr},${nc}`;
              candidates.set(key, [nr, nc]);
            }
          }
        }
      }
    }
  }

  if (empty) {
    const center = Math.floor(size / 2);
    return [[center, center]];
  }

  return Array.from(candidates.values());
}

/**
 * MINIMAX AUDIO/DECISION ALGORITHM WITH ALPHA-BETA PRUNING
 */
function minimax(
  board: string[][],
  depth: number,
  alpha: number,
  beta: number,
  isMax: boolean,
  botPlayer: string,
  config: GameRuleConfig
): { score: number; move: [number, number] | null } {
  const opponent = botPlayer === "X" ? "O" : "X";
  const candidates = getCandidateMoves(board);

  // Điểm dừng cứu trợ nhanh
  if (depth === 0 || candidates.length === 0) {
    let finalScore = 0;
    // Tính tổng heuristic score của bàn cờ
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board.length; c++) {
        if (board[r][c] === botPlayer) {
          finalScore += evaluateBoardPosition(board, r, c, botPlayer, config);
        } else if (board[r][c] === opponent) {
          finalScore -= evaluateBoardPosition(board, r, c, opponent, config) * 1.1; // Chú ý chặn đối thủ
        }
      }
    }
    return { score: finalScore, move: null };
  }

  let bestMove: [number, number] | null = null;

  if (isMax) {
    let maxEval = -Infinity;
    // Sắp xếp các nước đi có điểm heuristic cao lên trước để pruning nhanh hơn
    // Giới hạn số nhánh (branching factor) để tránh bùng nổ tổ hợp trạng thái ở độ sâu lớn
    const maxBranching = depth >= 3 ? 5 : (depth === 2 ? 8 : 12);
    const sortedCandidates = candidates.map(m => {
      const pScore = scorePosition(board, m[0], m[1], botPlayer, config);
      return { move: m, score: pScore };
    }).sort((a, b) => b.score - a.score).slice(0, maxBranching);

    for (const item of sortedCandidates) {
      const [r, c] = item.move;
      // Tránh vi phạm Double Three nếu có bật cấu hình
      if (config.doubleThree && isDoubleThreeViolation(board, r, c, botPlayer)) {
        continue;
      }

      board[r][c] = botPlayer;
      const evaluation = minimax(board, depth - 1, alpha, beta, false, botPlayer, config).score;
      board[r][c] = "";

      if (evaluation > maxEval) {
        maxEval = evaluation;
        bestMove = [r, c];
      }
      alpha = Math.max(alpha, evaluation);
      if (beta <= alpha) {
        break; // Alpha-beta pruning
      }
    }
    return { score: maxEval, move: bestMove || candidates[0] };
  } else {
    let minEval = Infinity;
    // Giới hạn số nhánh (branching factor) cho đối thủ
    const maxBranching = depth >= 3 ? 5 : (depth === 2 ? 8 : 12);
    const sortedCandidates = candidates.map(m => {
      const pScore = scorePosition(board, m[0], m[1], opponent, config);
      return { move: m, score: pScore };
    }).sort((a, b) => b.score - a.score).slice(0, maxBranching);

    for (const item of sortedCandidates) {
      const [r, c] = item.move;
      if (config.doubleThree && isDoubleThreeViolation(board, r, c, opponent)) {
        continue;
      }

      board[r][c] = opponent;
      const evaluation = minimax(board, depth - 1, alpha, beta, true, botPlayer, config).score;
      board[r][c] = "";

      if (evaluation < minEval) {
        minEval = evaluation;
        bestMove = [r, c];
      }
      beta = Math.min(beta, evaluation);
      if (beta <= alpha) {
        break; // Pruning
      }
    }
    return { score: minEval, move: bestMove || candidates[0] };
  }
}

function evaluateBoardPosition(
  board: string[][],
  r: number,
  c: number,
  player: string,
  config: GameRuleConfig
): number {
  let score = 0;
  for (const [dr, dc] of DIRECTIONS) {
    const pattern = analyzePattern(board, r, c, dr, dc, player, config);
    score += evaluatePatternScore(pattern, true);
  }
  return score;
}

/**
 * HÀM CHÍNH ĐỂ LẤY NƯỚC ĐI TỐT NHẤT CHO TRÌNH ĐỘ BOT
 */
export function getBestBotMove(
  board: string[][],
  botPlayer: string,
  level: 'easy' | 'normal' | 'hard' | 'expert' | 'master',
  config: GameRuleConfig
): Promise<[number, number]> {
  return new Promise((resolve) => {
    // Giả lập thời gian suy nghĩ tự nhiên của BOT (1000ms - 2000ms)
    const delay = 500 + Math.random() * 800;

    setTimeout(() => {
      const size = board.length;
      const candidates = getCandidateMoves(board);

      if (candidates.length === 0) {
        // Dự phòng trống rỗng
        const center = Math.floor(size / 2);
        resolve([center, center]);
        return;
      }

      const opponent = botPlayer === "X" ? "O" : "X";

      // 1. EASY: Random thông minh (chọn ngẫu nhiên các nước đi lân cận cờ đã đánh, ko đi ngốc nghếch)
      if (level === 'easy') {
        const randIndex = Math.floor(Math.random() * candidates.length);
        resolve(candidates[randIndex]);
        return;
      }

      // 2. NORMAL: Sử dụng và cộng điểm Heuristic đơn giản (chỉ nhìn 1 bước đi)
      if (level === 'normal') {
        let bestScore = -1;
        let bestMove = candidates[0];

        for (const [r, c] of candidates) {
          if (config.doubleThree && isDoubleThreeViolation(board, r, c, botPlayer)) continue;
          const score = scorePosition(board, r, c, botPlayer, config);
          if (score > bestScore) {
            bestScore = score;
            bestMove = [r, c];
          }
        }
        resolve(bestMove);
        return;
      }

      // 3. HARD: Sử dụng MiniMax nhỏ, độ sâu = 1 + alpha-beta để chống đỡ tốt hơn
      if (level === 'hard') {
        const result = minimax(board, 1, -Infinity, Infinity, true, botPlayer, config);
        if (result.move) {
          resolve(result.move);
        } else {
          resolve(candidates[0]);
        }
        return;
      }

      // 4. EXPERT: MiniMax với độ sâu = 2, sắp xếp ưu tiên và pruning mạnh
      if (level === 'expert') {
        const result = minimax(board, 2, -Infinity, Infinity, true, botPlayer, config);
        if (result.move) {
          resolve(result.move);
        } else {
          resolve(candidates[0]);
        }
        return;
      }

      // 5. MASTER: MiniMax với phân tích cản phá cao cấp + Adaptive Strategy
      // Nếu đối tủ có chuỗi 3 quân hở 2 đầu hoặc chuỗi 4 quân hở 1 đầu, BOT Master sẽ cản lập tức trước khi lo chuyện tấn công.
      if (level === 'master') {
        // Phân tích xem có nước đi cứu nguy khẩn cấp cho Bot không (chặn nốt 4 quân hiểm họa của đối thủ)
        let emergencyBlock: [number, number] | null = null;
        let highestDefensiveScore = -1;

        for (const [r, c] of candidates) {
          // Tính điểm số phòng ngự tại đây
          const dScore = scorePosition(board, r, c, opponent, config);
          if (dScore > 40000 && dScore > highestDefensiveScore) {
            highestDefensiveScore = dScore;
            emergencyBlock = [r, c];
          }
        }

        if (emergencyBlock) {
          resolve(emergencyBlock);
          return;
        }

        // Nếu ko có nguy hiểm tức thì bùng nổ, dùng chiến lược Expert ở độ sâu 3
        const result = minimax(board, 3, -Infinity, Infinity, true, botPlayer, config);
        if (result.move) {
          resolve(result.move);
        } else {
          resolve(candidates[0]);
        }
        return;
      }

      // Default fallback
      resolve(candidates[0]);
    }, delay);
  });
}
