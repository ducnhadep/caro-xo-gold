import React, { useState, useEffect, useRef } from 'react';
import { UserProfile } from '../types';
import { getBestBotMove, checkWin, GameRuleConfig, isDoubleThreeViolation } from '../lib/gameEngine';
import { awardOfflineGameRewards } from '../lib/gameService';
import { Play, RotateCcw, Shield, HelpCircle, Swords, Award, AlertCircle, Eye } from 'lucide-react';

interface OfflineSectionProps {
  profile: UserProfile | null;
  onRefreshProfile: () => void;
  onIncrementGamesPlayed: () => void;
  onIncrementGamesWon: () => void;
}

export default function OfflineSection({
  profile,
  onRefreshProfile,
  onIncrementGamesPlayed,
  onIncrementGamesWon
}: OfflineSectionProps) {
  // Game Setup Configurations
  const [boardSize, setBoardSize] = useState<3 | 9 | 15>(15);
  const [gameMode, setGameMode] = useState<'bot' | 'pvp'>('bot');
  const [botLevel, setBotLevel] = useState<'easy' | 'normal' | 'hard' | 'expert' | 'master'>('normal');
  const [playerSide, setPlayerSide] = useState<'X' | 'O'>('X');
  
  // Custom Gomoku Rules
  const [blockTwo, setBlockTwo] = useState(true); // default true: chặn 2 đầu ko tính
  const [overline, setOverline] = useState(false); // default false: bắt buộc đúng 5 quân
  const [doubleThree, setDoubleThree] = useState(true); // cấm đặt nước đôi 3

  // Game Play states
  const [isPlaying, setIsPlaying] = useState(false);
  const [board, setBoard] = useState<string[][]>([]);
  const [history, setHistory] = useState<string[][][][]>([]); // history state for Undo
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [winner, setWinner] = useState<string | null>(null);
  const [winningLine, setWinningLine] = useState<[number, number][]>([]);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [gameMsg, setGameMsg] = useState<string>('');
  
  // Sound simulation states
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Precision mobile assist states
  const [precisionMode, setPrecisionMode] = useState(true);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number } | null>(null);

  // Game tracking features (Last turn markers and fairness alternation)
  const [matchCount, setMatchCount] = useState(0);
  const [lastMove, setLastMove] = useState<{ r: number; c: number } | null>(null);
  const [lastMoveHistory, setLastMoveHistory] = useState<{ r: number; c: number }[]>([]);

  // Initialize board with setup details
  const initializeBoard = (currentSide: 'X' | 'O') => {
    const fresh: string[][] = Array(boardSize).fill(null).map(() => Array(boardSize).fill(""));
    setBoard(fresh);
    setHistory([JSON.parse(JSON.stringify(fresh))]);
    setTurn('X');
    setWinner(null);
    setWinningLine([]);
    setLastMove(null);
    setLastMoveHistory([]);
    
    // Auto-trigger bot if bot side is X (who plays first)
    const botStarts = gameMode === 'bot' && currentSide === 'O';
    setIsBotThinking(botStarts);
    setGameMsg(botStarts ? 'Trận đấu bắt đầu! Bot (X) đang phân tích nước đi đầu tiên...' : 'Trận đấu bắt đầu! Lượt của quân X.');
  };

  // Start match
  const handleStartGame = () => {
    let currentSide = playerSide;
    if (gameMode === 'bot') {
      if (matchCount === 0) {
        // Randomize the first turn priority
        currentSide = Math.random() < 0.5 ? 'X' : 'O';
        setPlayerSide(currentSide);
      } else {
        // Alternating turn priority for subsequent matches
        currentSide = playerSide === 'X' ? 'O' : 'X';
        setPlayerSide(currentSide);
      }
    }
    setMatchCount(prev => prev + 1);
    setIsPlaying(true);
    initializeBoard(currentSide);
  };

  // Sound emitter helper
  const playSound = (type: 'place' | 'win' | 'click' | 'block') => {
    if (!soundEnabled) return;
    try {
      const frequencies = {
        place: 600,
        win: 900,
        click: 400,
        block: 220
      };
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequencies[type], audioCtx.currentTime);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      
      if (type === 'win') {
        osc.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 0.4);
      }
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (type === 'win' ? 0.5 : 0.1));
    } catch (e) {
      // Ignored if browser bans audio context on first render
    }
  };

  // Vibration simulation for mobile
  const triggerVibrate = (pattern = 40) => {
    if (navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  };

  // BOT turn trigger
  useEffect(() => {
    if (!isPlaying || winner || !isBotThinking) return;

    const botPlayer = playerSide === 'X' ? 'O' : 'X';
    const config: GameRuleConfig = { blockTwo, overline, doubleThree };

    getBestBotMove(board, botPlayer, botLevel, config).then(([r, c]) => {
      if (board[r][c] !== "") {
        setIsBotThinking(false);
        return;
      }

      const nextBoard = board.map(row => [...row]);
      nextBoard[r][c] = botPlayer;
      
      // Save history before applying
      setHistory(prev => [...prev, JSON.parse(JSON.stringify(nextBoard))]);
      setBoard(nextBoard);
      setLastMove({ r, c });
      setLastMoveHistory(prev => [...prev, { r, c }]);
      playSound('place');
      triggerVibrate(60);

      const winResult = checkWin(nextBoard, r, c, config);
      if (winResult) {
        setWinner(botPlayer);
        setWinningLine(winResult.line);
        playSound('win');
        setGameMsg(`CỖ MÁY BOT (${botLevel.toUpperCase()}) ĐÃ CHIẾN THẮNG!`);
        onIncrementGamesPlayed();
        handleFinishRewards(false);
        setIsBotThinking(false);
        return;
      }

      // Check Draw
      const isDraw = nextBoard.every(row => row.every(cell => cell !== ""));
      if (isDraw) {
        setWinner('DRAW');
        setGameMsg('Hồ sơ kết quả hòa trận đấu.');
        onIncrementGamesPlayed();
        setIsBotThinking(false);
        return;
      }

      setTurn(playerSide);
      setGameMsg(`Lượt của bạn (${playerSide}). Hãy suy nghĩ kỹ nào!`);
      setIsBotThinking(false);
    });

  }, [isBotThinking, isPlaying]);

  // Handle final gold allocation based on bot level
  const handleFinishRewards = async (userWon: boolean) => {
    if (!profile) return;
    if (!userWon) return; // Only reward on wins

    let goldReward = 100;
    let eloReward = 10;
    if (botLevel === 'normal') { goldReward = 200; eloReward = 15; }
    else if (botLevel === 'hard') { goldReward = 400; eloReward = 25; }
    else if (botLevel === 'expert') { goldReward = 800; eloReward = 35; }
    else if (botLevel === 'master') { goldReward = 1500; eloReward = 50; }

    await awardOfflineGameRewards(profile.userId, true, eloReward, goldReward);
    onRefreshProfile();
    onIncrementGamesWon();
  };

  const placeStoneAt = (r: number, c: number) => {
    // Strict Double Three check block
    if (doubleThree && isDoubleThreeViolation(board, r, c, turn)) {
      playSound('block');
      setGameMsg("❌ Nước đi phạm lỗi Double-Three (Hai vây ba liên tục)!");
      triggerVibrate(40);
      return;
    }

    const nextBoard = board.map(row => [...row]);
    nextBoard[r][c] = turn;
    
    setHistory(prev => [...prev, JSON.parse(JSON.stringify(nextBoard))]);
    setBoard(nextBoard);
    setLastMove({ r, c });
    setLastMoveHistory(prev => [...prev, { r, c }]);
    playSound('place');
    triggerVibrate(30);

    const config: GameRuleConfig = { blockTwo, overline, doubleThree };
    const winResult = checkWin(nextBoard, r, c, config);

    if (winResult) {
      setWinner(turn);
      setWinningLine(winResult.line);
      playSound('win');
      setGameMsg(`CHÚC MỪNG! QUÂN ${turn} ĐÃ CHIẾN THẮNG TRẬN ĐẤU!`);
      onIncrementGamesPlayed();
      
      const isUserWin = gameMode === 'bot' && turn === playerSide;
      if (isUserWin) {
        handleFinishRewards(true);
      }
      return;
    }

    // Check Draw
    const isDraw = nextBoard.every(row => row.every(cell => cell !== ""));
    if (isDraw) {
      setWinner('DRAW');
      setGameMsg('Trận đấu hòa!');
      onIncrementGamesPlayed();
      return;
    }

    // Toggle turn / Trigger Bot
    const nextPlayer = turn === 'X' ? 'O' : 'X';
    if (gameMode === 'bot') {
      setTurn(nextPlayer);
      setIsBotThinking(true);
      setGameMsg(`Bot (${botLevel.toUpperCase()}) đang phân tích dữ liệu...`);
    } else {
      setTurn(nextPlayer);
      setGameMsg(`Lượt tiếp theo: Quân ${nextPlayer}`);
    }
  };

  // User places stone
  const handleCellClick = (r: number, c: number) => {
    if (!isPlaying || winner || isBotThinking) return;
    if (board[r][c] !== "") return;

    if (precisionMode) {
      if (selectedCell && selectedCell.r === r && selectedCell.c === c) {
        placeStoneAt(r, c);
        setSelectedCell(null);
      } else {
        setSelectedCell({ r, c });
        playSound('click');
        triggerVibrate(20);
      }
    } else {
      placeStoneAt(r, c);
    }
  };

  // Undo request action
  const handleUndo = () => {
    if (!isPlaying || history.length < 2 || isBotThinking) return;

    if (gameMode === 'bot') {
      // Offline Bot requires rolling back 2 steps if bot played, or 1 step if user won
      if (history.length >= 3) {
        const nextHist = history.slice(0, -2);
        setBoard(JSON.parse(JSON.stringify(nextHist[nextHist.length - 1])));
        setHistory(nextHist);
        setWinner(null);
        setWinningLine([]);
        setTurn(playerSide);
        
        // Pop 2 moves from history
        const nextMoveHist = lastMoveHistory.slice(0, -2);
        setLastMoveHistory(nextMoveHist);
        setLastMove(nextMoveHist.length > 0 ? nextMoveHist[nextMoveHist.length - 1] : null);

        setGameMsg('Đã khôi phục nước đi gần nhất của bạn thành công!');
      }
    } else {
      // Local PVP: rollback 1 step
      const nextHist = history.slice(0, -1);
      setBoard(JSON.parse(JSON.stringify(nextHist[nextHist.length - 1])));
      setHistory(nextHist);
      setWinner(null);
      setWinningLine([]);
      setTurn(turn === 'X' ? 'O' : 'X');
      
      // Pop 1 move from history
      const nextMoveHist = lastMoveHistory.slice(0, -1);
      setLastMoveHistory(nextMoveHist);
      setLastMove(nextMoveHist.length > 0 ? nextMoveHist[nextMoveHist.length - 1] : null);

      setGameMsg('Hoàn tác lượt đánh trước.');
    }
    playSound('click');
  };

  return (
    <div className="flex flex-col items-center justify-center relative w-full h-full font-sans" id="offline_section">
      {!isPlaying ? (
        /* SETUP BOARD CONTAINER */
        <div className="w-full max-w-lg bg-[#0a0a0a] border border-[#222] rounded-2xl p-6 sm:p-8 shadow-2xl relative z-10 animate-fade-in">
          
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-yellow-400/10 flex items-center justify-center border border-yellow-400/30">
              <Swords className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white font-display">CHẾ ĐỘ OFFLINE & BOT AI</h2>
              <p className="text-xs text-gray-400">Rèn luyện kỹ năng thượng đẳng không cần kết nối</p>
            </div>
          </div>

          <div className="space-y-5">
            {/* Choose Game Mode */}
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-500 block mb-2 tracking-widest">Loại Hình Trận Đấu</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setGameMode('bot')}
                  className={`py-3 rounded-lg border text-xs font-black transition-all ${
                    gameMode === 'bot'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                      : 'border-[#222] bg-black text-gray-400'
                  }`}
                >
                  ⚔️ ĐẤU VỚI BOT AI
                </button>
                <button
                  onClick={() => setGameMode('pvp')}
                  className={`py-3 rounded-lg border text-xs font-black transition-all ${
                    gameMode === 'pvp'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                      : 'border-[#222] bg-black text-gray-400'
                  }`}
                >
                  👥 2 NGƯỜI CÙNG MÁY
                </button>
              </div>
            </div>

            {/* If Bot Mode chosen */}
            {gameMode === 'bot' && (
              <>
                {/* Choose Level */}
                <div>
                  <label className="text-[10px] uppercase font-bold text-gray-500 block mb-2 tracking-widest">Cấp Độ Trí Tuệ Nhân Tạo</label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(['easy', 'normal', 'hard', 'expert', 'master'] as const).map((level) => (
                      <button
                        key={level}
                        onClick={() => setBotLevel(level)}
                        className={`py-2 rounded border text-[9px] font-extrabold uppercase transition-all ${
                          botLevel === level
                            ? 'border-[#D4AF37] bg-[#D4AF37] text-black font-black'
                            : 'border-[#222] bg-black text-gray-400 hover:border-gray-800'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Choose Player Side */}
                <div>
                  <label className="text-[10px] uppercase font-bold text-gray-500 block mb-2 tracking-widest">Chọn Quân Cờ Của Bạn</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setPlayerSide('X')}
                      className={`py-2.5 rounded-lg border text-xs font-black transition-all ${
                        playerSide === 'X'
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
                          : 'border-[#222] bg-black text-gray-500'
                      }`}
                    >
                      🚀 QUÂN X (Đi Trước)
                    </button>
                    <button
                      onClick={() => setPlayerSide('O')}
                      className={`py-2.5 rounded-lg border text-xs font-black transition-all ${
                        playerSide === 'O'
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
                          : 'border-[#222] bg-black text-gray-500'
                      }`}
                    >
                      🛡️ QUÂN O (Đi Sau)
                    </button>
                  </div>
                  <p className="text-[10px] text-gray-400 mt-2 font-medium leading-normal bg-[#111] p-2 rounded-lg border border-[#222]/40 text-center">
                    🔄 <b className="text-[#D4AF37]">Luật công bằng:</b> Trận đầu tiên quân đi trước sẽ được chọn ngẫu nhiên. Các ván tiếp theo sẽ luân phiên đi trước để đảm bảo tính công bằng cao nhất.
                  </p>
                </div>
              </>
            )}

            {/* Board Size selections */}
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-500 block mb-2 tracking-widest">Kích Thước Bản Đồ</label>
              <div className="grid grid-cols-3 gap-2">
                {([3, 9, 15] as const).map((sz) => (
                  <button
                    key={sz}
                    onClick={() => setBoardSize(sz)}
                    className={`py-2.5 rounded-lg border text-xs font-black transition-all ${
                      boardSize === sz
                        ? 'border-white bg-white/10 text-white'
                        : 'border-[#222] bg-black text-gray-400'
                    }`}
                  >
                    {sz} x {sz} {sz === 3 ? '(TicTacToe)' : sz === 9 ? '(Standard)' : '(Pro Gomoku)'}
                  </button>
                ))}
              </div>
            </div>

            {/* Rules setup Checklist */}
            <div className="bg-[#111] p-4 rounded-xl border border-[#222] space-y-3">
              <span className="text-[10px] uppercase font-bold text-[#D4AF37] block tracking-wider">Cấu Hình Luật Chơi Caro Quốc Tế</span>
              
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-white">Chặn 2 đầu không tính thắng</span>
                  <span className="text-[9px] text-[#555]">Cần 1 đầu mở hoàn toàn để tính là 5 quân thắng</span>
                </div>
                <input 
                  type="checkbox" 
                  checked={blockTwo} 
                  onChange={(e) => setBlockTwo(e.target.checked)} 
                  className="rounded bg-black border-gray-800 accent-[#D4AF37] w-4 h-4 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-white">Cho phép Overline (&gt; 5 quân)</span>
                  <span className="text-[9px] text-[#555]">Đánh 6 quân liên tiếp trở lên vẫn tính thắng</span>
                </div>
                <input 
                  type="checkbox" 
                  checked={overline} 
                  onChange={(e) => setOverline(e.target.checked)} 
                  className="rounded bg-black border-gray-800 accent-[#D4AF37] w-4 h-4 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-white">Cấm nước đôi ba (Double-Three)</span>
                  <span className="text-[9px] text-[#555]">Tránh tạo thế cờ hiểm hoa ép đối phương thua</span>
                </div>
                <input 
                  type="checkbox" 
                  checked={doubleThree} 
                  onChange={(e) => setDoubleThree(e.target.checked)} 
                  className="rounded bg-black border-gray-800 accent-[#D4AF37] w-4 h-4 cursor-pointer"
                />
              </div>
            </div>

            {/* Simulation potential match award */}
            {profile && gameMode === 'bot' && (
              <div className="bg-yellow-950/20 border border-yellow-700/20 rounded-lg p-3 text-[10px] text-[#D4AF37] flex items-center justify-between font-mono">
                <span>🏆 Thắng BOT {botLevel.toUpperCase()} nhận:</span>
                <span className="font-bold text-white">
                  + {botLevel === 'easy' ? '100' : botLevel === 'normal' ? '200' : botLevel === 'hard' ? '400' : botLevel === 'expert' ? '800' : '1,500'} Vàng G
                </span>
              </div>
            )}

            {/* Launch button */}
            <button
              onClick={handleStartGame}
              className="w-full mt-2 py-3.5 bg-gradient-to-r from-[#D4AF37] to-[#b8952b] text-black font-black text-xs uppercase tracking-widest rounded-lg hover:from-[#ecd16b] hover:to-[#dfbb4c] active:scale-95 transition-all shadow-lg"
            >
              VÀO TRẬN ĐẤU NGAY
            </button>

          </div>
        </div>
      ) : (
        /* GAME BOARD INTERACTIVE LAYER */
        <div className="w-full max-w-xl flex flex-col items-center justify-center animate-fade-in relative z-10" id="offline_board_layer">
          
          {/* Active HUD */}
          <div className="w-full flex items-center justify-between bg-[#0a0a0a] border border-[#222] p-4 rounded-xl mb-4 gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#D4AF37] to-[#8A6D3B] flex items-center justify-center text-black font-black text-sm">
                {playerSide}
              </div>
              <div>
                <span className="text-xs font-bold text-white block">Bạn / Ta</span>
                <span className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">Quân {playerSide}</span>
              </div>
            </div>

            <div className="text-center bg-[#111] px-4 py-1.5 rounded-lg border border-[#222]">
              <span className="text-[9px] text-[#666] uppercase block font-bold tracking-widest">Lượt</span>
              <span className={`text-md font-extrabold ${turn === 'X' ? 'text-[#D4AF37]' : 'text-[#fff]'}`}>
                {turn} LƯỢT
              </span>
            </div>

            <div className="flex items-center gap-3 text-right">
              <div>
                <span className="text-xs font-bold text-white block">
                  {gameMode === 'bot' ? `BOT ${botLevel.toUpperCase()}` : 'Người 2'}
                </span>
                <span className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">
                  Quân {playerSide === 'X' ? 'O' : 'X'}
                </span>
              </div>
              <div className="w-9 h-9 rounded-full bg-[#111] border border-[#333] flex items-center justify-center text-white text-sm font-black">
                {playerSide === 'X' ? 'O' : 'X'}
              </div>
            </div>
          </div>

          {/* Game engine status logs */}
          <div className="w-full text-center bg-[#0d0d0d] border border-red-950/20 p-2 rounded-lg text-[11px] mb-4 text-[#ddd] flex items-center justify-center gap-2">
            {isBotThinking ? (
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#D4AF37] animate-ping inline-block"></span>
                <span>Bot {botLevel.toUpperCase()} đang phân tích đường cờ hiểm hóc...</span>
              </span>
            ) : winner ? (
              <span className="text-green-400 font-bold uppercase tracking-wider">{gameMsg}</span>
            ) : (
              <span>{gameMsg}</span>
            )}
          </div>

          {/* Mobile Assists Panel */}
          <div className="flex flex-wrap justify-center items-center gap-2 mb-4">
            <button
              onClick={() => { setPrecisionMode(p => !p); setSelectedCell(null); }}
              className={`px-3 py-1.5 rounded-full text-[9px] sm:text-[10px] font-extrabold uppercase transition-all tracking-wider ${
                precisionMode 
                  ? 'bg-[#D4AF37]/25 border border-[#D4AF37] text-[#D4AF37]' 
                  : 'bg-zinc-900/60 border border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              🎯 CHẠM CHÍNH XÁC: {precisionMode ? "BẬT" : "TẮT"}
            </button>
            <button
              onClick={() => setSoundEnabled(s => !s)}
              className={`px-3 py-1.5 rounded-full text-[9px] sm:text-[10px] font-extrabold uppercase transition-all tracking-wider ${
                soundEnabled 
                  ? 'bg-cyan-500/10 border border-cyan-500/30 text-cyan-400' 
                  : 'bg-zinc-900/60 border border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              🔊 ÂM THANH: {soundEnabled ? "BẬT" : "TẮT"}
            </button>
          </div>

          {/* Active Board rendering */}
          <div className="bg-[#0a0a0a] border-4 border-[#1a1a1a] shadow-[0_0_50px_rgba(0,0,0,0.5)] p-1.5 rounded-xl overflow-hidden w-full flex justify-center items-center">
            <div 
              className="grid gap-px bg-[#222]" 
              style={{
                gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
                width: '100%',
                maxWidth: boardSize === 3 ? '240px' : boardSize === 9 ? '350px' : '450px',
                aspectRatio: '1 / 1',
              }}
            >
              {board.map((row, r) =>
                row.map((val, c) => {
                  const isWinningCell = winningLine.some(([wr, wc]) => wr === r && wc === c);
                  const isSelected = selectedCell?.r === r && selectedCell?.c === c;
                  const isLastMove = lastMove?.r === r && lastMove?.c === c;
                  
                  return (
                    <button
                      key={`${r}-${c}`}
                      disabled={val !== "" || isBotThinking || !!winner}
                      onClick={() => handleCellClick(r, c)}
                      className={`w-full aspect-square p-0 m-0 flex items-center justify-center transition-all bg-[#0d0d0d] relative overflow-hidden focus:outline-none ${
                        val === "" && !winner && !isBotThinking ? 'hover:bg-[#151515] sm:hover:bg-[#1c1c1c] cursor-pointer' : ''
                      } ${isWinningCell ? 'bg-[#D4AF37]/35 shadow-[inset_0_0_12px_rgba(212,175,55,0.4)]' : ''} ${
                        isSelected ? 'ring-2 ring-inset ring-[#D4AF37] z-20 bg-yellow-950/20' : ''
                      } ${
                        isLastMove && !isSelected ? 'ring-1 ring-inset ring-emerald-500 bg-emerald-950/10 z-10' : ''
                      }`}
                    >
                      {/* Last Move Tracker Dot */}
                      {isLastMove && (
                        <>
                          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        </>
                      )}

                      {val === 'X' && (
                        <span className={`font-black tracking-tighter filter drop-shadow-[0_0_4px_rgba(212,175,55,0.5)] select-none leading-none ${
                          isWinningCell ? 'text-white' : 'text-[#D4AF37]'
                        }`} style={{ fontSize: boardSize === 15 ? 'clamp(10px, 3.5vw, 16px)' : 'clamp(16px, 6vw, 24px)' }}>
                          X
                        </span>
                      )}
                      
                      {val === 'O' && (
                        <span className={`font-black tracking-tighter filter drop-shadow-[0_0_4px_rgba(255,255,255,0.5)] select-none leading-none ${
                          isWinningCell ? 'text-black' : 'text-white'
                        }`} style={{ fontSize: boardSize === 15 ? 'clamp(10px, 3.5vw, 16px)' : 'clamp(16px, 6vw, 24px)' }}>
                          O
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Quick Confirmation banner */}
          {selectedCell && precisionMode && !winner && !isBotThinking && (
            <div className="w-full flex gap-2 animate-fade-in mt-4">
              <button
                onClick={() => {
                  placeStoneAt(selectedCell.r, selectedCell.c);
                  setSelectedCell(null);
                }}
                className="flex-1 py-2.5 sm:py-3 text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-600 text-black uppercase tracking-wider rounded-lg transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-1"
              >
                ✔ ĐẶT QUÂN VÀO ({selectedCell.r + 1}, {selectedCell.c + 1})
              </button>
              <button
                onClick={() => setSelectedCell(null)}
                className="px-4 py-2.5 sm:py-3 text-xs font-bold bg-zinc-800 text-gray-400 uppercase tracking-wider rounded-lg hover:text-white transition-all cursor-pointer"
              >
                HỦY
              </button>
            </div>
          )}

          {/* Play Next Round button */}
          {winner && (
            <button
              onClick={() => {
                // Alternate playerSide for subsequent match
                const nextSide = playerSide === 'X' ? 'O' : 'X';
                setPlayerSide(nextSide);
                setMatchCount(prev => prev + 1);
                initializeBoard(nextSide);
              }}
              className="w-full mt-4 py-3 bg-gradient-to-r from-yellow-400 via-[#D4AF37] to-amber-500 hover:from-yellow-300 hover:to-amber-400 text-black font-black text-xs uppercase tracking-widest rounded-lg transition-all shadow-lg active:scale-95 cursor-pointer flex items-center justify-center gap-2 animate-bounce"
            >
              🔄 ĐẤU VÁN TIẾP THEO (Luân phiên đi trước)
            </button>
          )}

          {/* Controller and Actions */}
          <div className="flex gap-3 w-full mt-6">
            <button
              onClick={handleUndo}
              disabled={history.length < (gameMode === 'bot' ? 3 : 2) || isBotThinking}
              className="flex-1 py-3 border border-white/10 text-white font-bold rounded-lg hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> HOÀN TÁC
            </button>
            <button
              onClick={() => setIsPlaying(false)}
              className="flex-1 py-3 bg-[#1a1a1a] border border-[#262626] text-white font-bold rounded-lg hover:bg-red-950/20 hover:border-red-800/40 text-xs uppercase tracking-widest transition-all"
            >
              🚪 RỜI TRẬN ĐẤU
            </button>
          </div>

        </div>
      )}
    </div>
  );
}
