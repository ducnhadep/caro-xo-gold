import React, { useState, useEffect, useRef } from 'react';
import { UserProfile, QueueEntry, RoomState, MoveEntry, ChallengeEntry } from '../types';
import {
  enterQueue,
  leaveQueue,
  listenToMatchmakingQueue,
  initiateMultiplayerRoom,
  listenToMyActiveRooms,
  confirmRoomJoined,
  registerPlayerMove,
  listenToRoomMoves,
  abandonRoomMatch,
  finishRoomWithDraw,
  updateUserProfile,
  awardOfflineGameRewards,
  listenToRoom
} from '../lib/gameService';
import { checkWin, GameRuleConfig, isDoubleThreeViolation } from '../lib/gameEngine';
import { Play, RotateCcw, Swords, Award, AlertCircle, Timer, Volume2, ShieldAlert, Wifi, Plus, Check } from 'lucide-react';

interface OnlineSectionProps {
  profile: UserProfile | null;
  onRefreshProfile: () => void;
  onIncrementGamesPlayed: () => void;
  onIncrementGamesWon: () => void;
  quickBetRoomConfig: { boardSize: 3 | 9 | 15; betAmount: number } | null;
  onClearQuickBet: () => void;
}

export default function OnlineSection({
  profile,
  onRefreshProfile,
  onIncrementGamesPlayed,
  onIncrementGamesWon,
  quickBetRoomConfig,
  onClearQuickBet
}: OnlineSectionProps) {
  // Config selection before matchmaking
  const [boardSize, setBoardSize] = useState<3 | 9 | 15>(15);
  const [betAmount, setBetAmount] = useState<number>(1000);
  const [rule, setRule] = useState<'freestyle' | 'standard'>('standard');
  const [blockTwo, setBlockTwo] = useState(true);
  const [overline, setOverline] = useState(false);
  const [doubleThree, setDoubleThree] = useState(true);

  // Matchmaking process states
  const [queueState, setQueueState] = useState<'idle' | 'searching' | 'matched' | 'confirmed' | 'playing'>('idle');
  const [activeRoom, setActiveRoom] = useState<RoomState | null>(null);
  const [activeMoves, setActiveMoves] = useState<MoveEntry[]>([]);
  const [queueList, setQueueList] = useState<QueueEntry[]>([]);
  const [confirmTimer, setConfirmTimer] = useState<number>(10);
  const [turnTimer, setTurnTimer] = useState<number>(30);

  // Board local copy for sync rendering
  const [board, setBoard] = useState<string[][]>([]);

  // Sound & Chat
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [inGameChat, setInGameChat] = useState<string[]>([]);
  const [chatInput, setChatInput] = useState('');

  // Precision mobile assist states
  const [precisionMode, setPrecisionMode] = useState(true);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number } | null>(null);

  // Handle Quick Bet clicks from the dashboard right panel
  useEffect(() => {
    if (quickBetRoomConfig && profile) {
      setBoardSize(quickBetRoomConfig.boardSize);
      setBetAmount(quickBetRoomConfig.betAmount);
      handleStartMatchmaking(quickBetRoomConfig.boardSize, quickBetRoomConfig.betAmount);
      onClearQuickBet();
    }
  }, [quickBetRoomConfig]);

  // Sync matchmaking queue nodes
  useEffect(() => {
    if (!profile) return;
    const unsubQueue = listenToMatchmakingQueue((list) => {
      setQueueList(list);
    });
    return () => unsubQueue();
  }, [profile]);

  // Listen to my active rooms to auto-transport to 'confirming' or 'playing' mode!
  useEffect(() => {
    if (!profile) return;
    const unsubRooms = listenToMyActiveRooms(profile.userId, (rooms) => {
      if (rooms.length > 0) {
        // Find most relevant active room
        const room = rooms[0];
        setActiveRoom(room);
        if (room.status === 'confirming') {
          setQueueState('matched');
        } else if (room.status === 'playing') {
          setQueueState('playing');
        }
      } else {
        if (queueState === 'playing' || queueState === 'matched' || queueState === 'confirmed') {
          // Room got destroyed or finished
          setQueueState('idle');
          setActiveRoom(null);
        }
      }
    });

    return () => unsubRooms();
  }, [profile, queueState]);

  // Sync Active Room Moves and build board representation
  useEffect(() => {
    if (!activeRoom) return;

    // Build fresh board size
    const fresh = Array(activeRoom.boardSize).fill(null).map(() => Array(activeRoom.boardSize).fill(""));
    
    const unsubMoves = listenToRoomMoves(activeRoom.roomId, (moves) => {
      setActiveMoves(moves);
      // Reconstitute board
      const finalBoard = fresh.map(row => [...row]);
      moves.forEach((m) => {
        if (m.r >= 0 && m.r < activeRoom.boardSize && m.c >= 0 && m.c < activeRoom.boardSize) {
          finalBoard[m.r][m.c] = m.player;
        }
      });
      setBoard(finalBoard);
      playSound('place');

      // Sync turn timer countdown reset
      setTurnTimer(30);
    });

    return () => unsubMoves();
  }, [activeRoom]);

  // Matchmaking loop logic (Peer-to-peer matchmaker)
  // If we are 'searching' queue, check of any other player matches parameters
  useEffect(() => {
    if (queueState !== 'searching' || !profile) return;

    const myEntry = queueList.find(q => q.userId === profile.userId);
    if (!myEntry) return;

    // Search opponent
    const opponent = queueList.find(q => 
      q.userId !== profile.userId &&
      q.boardSize === myEntry.boardSize &&
      q.rule === myEntry.rule &&
      q.betAmount === myEntry.betAmount &&
      Math.abs(q.elo - myEntry.elo) <= 400 // Elo constraint
    );

    if (opponent) {
      // Small alphabetical UID hosts the game room creation
      const isHost = profile.userId < opponent.userId;
      if (isHost) {
        const roomId = `room_${profile.userId.slice(0, 4)}_${opponent.userId.slice(0, 4)}_${Date.now().toString().slice(-4)}`;
        
        // Setup room
        initiateMultiplayerRoom(roomId, profile, {
          userId: opponent.userId,
          displayName: opponent.displayName,
          avatarUrl: opponent.avatarUrl,
          elo: opponent.elo,
          rank: 'Bronze',
          gold: opponent.gold,
          winCount: 0, lossCount: 0, drawCount: 0, streak: 0, lastLogin: '', role: 'user'
        }, {
          boardSize: myEntry.boardSize,
          betAmount: myEntry.betAmount,
          rule: myEntry.rule,
          doubleThree: myEntry.doubleThree,
          overline: myEntry.overline,
          blockTwo: myEntry.blockTwo
        }).then(() => {
          // Delete matchmaking nodes
          leaveQueue(profile.userId);
          leaveQueue(opponent.userId);
        });
      }
    }
  }, [queueList, queueState, profile]);

  // Confirm match timer ticking
  useEffect(() => {
    if (queueState !== 'matched') {
      setConfirmTimer(10);
      return;
    }

    const interval = setInterval(() => {
      setConfirmTimer(prev => {
        if (prev <= 1) {
          // Timeout decline and exit room
          clearInterval(interval);
          handleDeclineOrLeaveConfirm();
          return 10;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [queueState]);

  // Realtime Active Room Turn countdown logic (30 seconds per turn)
  useEffect(() => {
    if (queueState !== 'playing' || !activeRoom || activeRoom.status !== 'playing') return;

    const interval = setInterval(() => {
      setTurnTimer(prev => {
        if (prev <= 1) {
          // Check if it is my turn that timed out
          const mySide = activeRoom.playerX.uid === profile?.userId ? 'X' : 'O';
          if (activeRoom.turn === mySide) {
            // Auto loose due to timeout
            handleTimeoutForfeit();
          }
          return 30;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [queueState, activeRoom]);

  // Helper sounds
  const playSound = (type: 'place' | 'win' | 'click' | 'block') => {
    if (!soundEnabled) return;
    try {
      const frequencies = {
        place: 550,
        win: 950,
        click: 450,
        block: 240
      };
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(frequencies[type], audioCtx.currentTime);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.15);
    } catch (e) {}
  };

  const handleStartMatchmaking = async (forceSize?: 3 | 9 | 15, forceBet?: number) => {
    if (!profile) return;
    const finalSize = forceSize || boardSize;
    const finalBet = forceBet || betAmount;

    if (profile.gold < finalBet) {
      alert("Bạn không đủ Vàng để quy khế mức cược này!");
      return;
    }

    setQueueState('searching');
    await enterQueue(profile.userId, profile, {
      boardSize: finalSize,
      rule,
      doubleThree,
      overline,
      blockTwo,
      betAmount: finalBet
    });
    playSound('click');
  };

  const handleStopMatchmaking = async () => {
    if (!profile) return;
    setQueueState('idle');
    await leaveQueue(profile.userId);
    playSound('click');
  };

  const handleConfirmMatch = async () => {
    if (!activeRoom || !profile) return;
    const side = activeRoom.playerX.uid === profile.userId ? 'X' : 'O';
    setQueueState('confirmed');
    await confirmRoomJoined(activeRoom.roomId, profile.userId, side);
    playSound('click');
  };

  const handleDeclineOrLeaveConfirm = async () => {
    if (!activeRoom || !profile) return;
    // Decline makes room inactive or abandoned
    await leaveQueue(profile.userId);
    setQueueState('idle');
    setActiveRoom(null);
  };

  // Turn placing logic
  const placeStoneAt = async (r: number, c: number) => {
    if (!activeRoom || !profile || queueState !== 'playing') return;
    if (board[r][c] !== "") return;

    const mySide = activeRoom.playerX.uid === profile.userId ? 'X' : 'O';
    if (activeRoom.turn !== mySide) return; // Not your turn

    // Double3 check
    if (activeRoom.doubleThree && isDoubleThreeViolation(board, r, c, mySide)) {
      playSound('block');
      alert("Phạm nước cờ đôi ba (Double-Three) cấm!");
      return;
    }

    // Apply move client-side preview in finalBoard
    const nextBoard = board.map(row => [...row]);
    nextBoard[r][c] = mySide;

    const config: GameRuleConfig = {
      blockTwo: activeRoom.blockTwo,
      overline: activeRoom.overline,
      doubleThree: activeRoom.doubleThree
    };

    const winResult = checkWin(nextBoard, r, c, config);
    const hasWon = !!winResult;

    const nextTurn = mySide === 'X' ? 'O' : 'X';
    const moveIndex = activeMoves.length + 1;

    // Register to Firebase Room subcollection and document
    await registerPlayerMove(
      activeRoom.roomId,
      moveIndex,
      r,
      c,
      mySide,
      profile.userId,
      nextTurn,
      hasWon,
      winResult?.line || []
    );

    // Apply currency and Elo rewards on victory immediately!
    if (hasWon) {
      await awardMatchOutcome(true);
    }
  };

  const handleCellClick = async (r: number, c: number) => {
    if (!activeRoom || !profile || queueState !== 'playing') return;
    if (board[r][c] !== "") return;

    const mySide = activeRoom.playerX.uid === profile.userId ? 'X' : 'O';
    if (activeRoom.turn !== mySide) return; // Not your turn

    if (precisionMode) {
      if (selectedCell && selectedCell.r === r && selectedCell.c === c) {
        await placeStoneAt(r, c);
        setSelectedCell(null);
      } else {
        setSelectedCell({ r, c });
        playSound('click');
        if (navigator.vibrate) navigator.vibrate(20);
      }
    } else {
      await placeStoneAt(r, c);
    }
  };

  const awardMatchOutcome = async (won: boolean) => {
    if (!activeRoom || !profile) return;
    const bet = activeRoom.betAmount;
    
    let eloDelta = 25;
    let goldDelta = bet; // Win bet

    if (!won) {
      eloDelta = -20;
      goldDelta = -bet; // Lose bet
    }

    const newElo = Math.max(800, profile.elo + eloDelta);
    const newRank = updateRankBasedOnElo(newElo);
    const newGold = Math.max(0, profile.gold + goldDelta);

    await updateUserProfile(profile.userId, {
      elo: newElo,
      rank: newRank,
      gold: newGold,
      winCount: won ? profile.winCount + 1 : profile.winCount,
      lossCount: !won ? profile.lossCount + 1 : profile.lossCount
    });

    onRefreshProfile();
    if (won) {
      onIncrementGamesWon();
    }
    onIncrementGamesPlayed();
  };

  const updateRankBasedOnElo = (elo: number): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Master' => {
    if (elo < 1100) return 'Bronze';
    if (elo < 1300) return 'Silver';
    if (elo < 1600) return 'Gold';
    if (elo < 2000) return 'Platinum';
    if (elo < 2500) return 'Diamond';
    return 'Master';
  };

  // Forfeit Room Play
  const handleForfeit = async () => {
    if (!activeRoom || !profile) return;
    const mySide = activeRoom.playerX.uid === profile.userId ? 'X' : 'O';
    const opponentSide = mySide === 'X' ? 'O' : 'X';
    const opponentId = mySide === 'X' ? (activeRoom.playerO?.uid || '') : activeRoom.playerX.uid;

    await abandonRoomMatch(activeRoom.roomId, profile.userId, opponentId, opponentSide);
    await awardMatchOutcome(false); // Lose bet
  };

  // Handle active turn timeout claim
  const handleTimeoutForfeit = async () => {
    if (!activeRoom || !profile) return;
    await handleForfeit();
  };

  // Spectator / Spectators bypass
  const amISpectator = () => {
    if (!activeRoom || !profile) return true;
    return activeRoom.playerX.uid !== profile.userId && activeRoom.playerO?.uid !== profile.userId;
  };

  return (
    <div className="flex flex-col items-center justify-center w-full h-full font-sans relative" id="online_section_container">
      
      {/* 1. idle: Setup match settings */}
      {queueState === 'idle' && (
        <div className="w-full max-w-lg bg-[#0a0a0a] border border-[#222] rounded-2xl p-6 sm:p-8 shadow-2xl animate-fade-in relative z-10">
          
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/10 flex items-center justify-center border border-[#D4AF37]/30">
              <Swords className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white font-display">CHẾ ĐỘ CHƠI ONLINE</h2>
              <p className="text-xs text-gray-400">Thi đấu real-time cược vàng, rèn luyện thứ hạng</p>
            </div>
          </div>

          <div className="space-y-4">
            {/* Betting amounts limits */}
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-500 block mb-2 tracking-widest">Tiền Cược Vàng</label>
              <div className="grid grid-cols-4 gap-2">
                {[500, 1000, 5000, 10000].map((gold) => (
                  <button
                    key={gold}
                    onClick={() => setBetAmount(gold)}
                    className={`py-2 rounded-lg border text-xs font-mono font-bold transition-all ${
                      betAmount === gold
                        ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                        : 'border-[#222] bg-black text-gray-400 hover:border-gray-800'
                    }`}
                  >
                    {gold.toLocaleString()} G
                  </button>
                ))}
              </div>
            </div>

            {/* Board size selector */}
            <div>
              <label className="text-[10px] uppercase font-bold text-gray-500 block mb-2 tracking-widest">Bản Đồ Thi Đấu</label>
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
                    {sz} x {sz}
                  </button>
                ))}
              </div>
            </div>

            {/* Rule options card */}
            <div className="bg-[#111] p-4 rounded-xl border border-[#222] space-y-3 text-[11px]">
              <span className="text-[10px] uppercase font-bold text-[#D4AF37] block tracking-wider">Luật Caro Quốc Tế Gomoku</span>
              
              <div className="flex items-center justify-between">
                <span className="text-[#aaa]">Chặn hai đầu không tính thắng</span>
                <input 
                  type="checkbox" 
                  checked={blockTwo} 
                  onChange={(e) => setBlockTwo(e.target.checked)} 
                  className="rounded bg-black border-gray-800 accent-[#D4AF37]"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#aaa]">Cấm nước đôi ba (Double-Three)</span>
                <input 
                  type="checkbox" 
                  checked={doubleThree} 
                  onChange={(e) => setDoubleThree(e.target.checked)} 
                  className="rounded bg-black border-gray-800 accent-[#D4AF37]"
                />
              </div>
            </div>

            <button
              onClick={() => handleStartMatchmaking()}
              className="w-full py-3.5 bg-gradient-to-r from-[#D4AF37] to-[#b8952b] text-black font-black text-xs uppercase tracking-widest rounded-lg hover:from-[#ecd16b] hover:to-[#dfbb4c] active:scale-95 transition-all shadow-lg"
            >
              🚀 TÌM TRẬN ĐẤU REALTIME
            </button>
          </div>
        </div>
      )}

      {/* 2. searching: Matchmaking loading animations */}
      {queueState === 'searching' && (
        <div className="w-full max-w-md bg-[#0a0a0a] border border-[#222] rounded-2xl p-8 text-center shadow-2xl relative z-10 animate-fade-in">
          <div className="relative w-20 h-20 mx-auto mb-6">
            <span className="absolute inset-0 rounded-full border-4 border-[#D4AF37]/10 animate-ping"></span>
            <span className="absolute inset-2 rounded-full border-4 border-t-[#D4AF37] border-r-transparent border-l-transparent animated-pulse animate-spin"></span>
            <div className="absolute inset-4 rounded-full bg-black flex items-center justify-center">
              <Swords className="w-6 h-6 text-[#D4AF37]" />
            </div>
          </div>
          
          <h3 className="text-md font-bold text-white uppercase tracking-wider font-display">ĐANG GHÉP CẶP ĐỐI THỦ</h3>
          <p className="text-xs text-gray-500 mt-1">Đang đồng bộ hóa máy chủ Caro XO Gold...</p>

          <div className="my-6 bg-[#111] p-3 rounded-lg border border-[#222] space-y-1.5 text-xs text-left">
            <div className="flex justify-between">
              <span className="text-gray-400">Bản đồ:</span>
              <span className="text-white font-bold">{boardSize} x {boardSize}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Tiền cược:</span>
              <span className="text-[#D4AF37] font-bold">{betAmount.toLocaleString()} Gold</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Số kỳ thủ đang đợi ghép:</span>
              <span className="text-emerald-400 font-bold">{queueList.length}</span>
            </div>
          </div>

          <button
            onClick={handleStopMatchmaking}
            className="px-6 py-2 border border-red-500/30 text-rose-400 hover:bg-rose-950/20 rounded-lg text-xs font-bold uppercase tracking-wider transition-all"
          >
            HỦY TÌM TRẬN
          </button>
        </div>
      )}

      {/* 3. matched & confirmed: Match found lobby */}
      {(queueState === 'matched' || queueState === 'confirmed') && activeRoom && (
        <div className="w-full max-w-lg bg-[#0a0a0a] border border-[#222] rounded-2xl p-6 sm:p-8 text-center shadow-2xl relative z-10 animate-fade-in">
          <div className="flex justify-between items-center gap-4 mb-8">
            {/* Player X */}
            <div className="flex flex-col items-center flex-1">
              <img 
                src={activeRoom.playerX.avatarUrl} 
                alt="X Avatar" 
                className="w-16 h-16 rounded-full border-2 border-[#D4AF37] object-cover"
                referrerPolicy="no-referrer"
              />
              <span className="text-xs font-bold text-white mt-1 block truncate max-w-[120px]">
                {activeRoom.playerX.displayName}
              </span>
              <span className="text-[10px] text-gray-500 font-mono font-bold leading-tight">{activeRoom.playerX.elo} Elo</span>
              <span className="text-[10px] bg-[#D4AF37] text-black font-extrabold px-1.5 py-0.5 rounded mt-2">QUÂN X</span>
            </div>

            {/* VS Circle */}
            <div className="flex flex-col items-center">
              <span className="text-md font-black text-yellow-500 tracking-wider">VS</span>
              <span className="text-2xl font-black text-white font-mono mt-1">{confirmTimer}s</span>
              <span className="text-[9px] uppercase font-bold text-[#555] tracking-widest mt-1">Countdown</span>
            </div>

            {/* Player O */}
            <div className="flex flex-col items-center flex-1">
              <img 
                src={activeRoom.playerO?.avatarUrl || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&h=100&fit=crop"} 
                alt="O Avatar" 
                className="w-16 h-16 rounded-full border-2 border-white object-cover"
                referrerPolicy="no-referrer"
              />
              <span className="text-xs font-bold text-white mt-1 block truncate max-w-[120px]">
                {activeRoom.playerO?.displayName || 'Đại diện đối thủ'}
              </span>
              <span className="text-[10px] text-gray-500 font-mono font-bold leading-tight">{activeRoom.playerO?.elo || '----'} Elo</span>
              <span className="text-[10px] bg-white text-black font-extrabold px-1.5 py-0.5 rounded mt-2">QUÂN O</span>
            </div>
          </div>

          <div className="bg-[#111] border border-[#222] p-4 rounded-xl mb-6 text-xs text-left space-y-1">
            <span className="text-[#D4AF37] font-bold block uppercase mb-1">KIỂM TRA BẢN GIAO KÈO</span>
            <div className="flex justify-between">
              <span className="text-gray-400">Wager Bet Amount:</span>
              <span className="text-white font-bold">{activeRoom.betAmount.toLocaleString()} Gold</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Luật chơi áp dụng:</span>
              <span className="text-white font-bold">{activeRoom.rule.toUpperCase()} ({activeRoom.blockTwo ? 'Chặn 2 đầu' : 'Tự do'})</span>
            </div>
          </div>

          {queueState === 'matched' ? (
            <div className="flex gap-3">
              <button
                onClick={handleConfirmMatch}
                className="flex-1 py-3 bg-[#D4AF37] hover:bg-[#bba046] active:scale-95 text-black text-xs font-black uppercase tracking-widest rounded-lg transition-all shadow-md"
              >
                CHẤP NHẬN ĐẤU ✔
              </button>
              <button
                onClick={handleDeclineOrLeaveConfirm}
                className="flex-1 py-3 bg-[#222] hover:bg-[#333] text-gray-300 text-xs font-bold uppercase tracking-widest rounded-lg transition-all"
              >
                TỪ CHỐI ✕
              </button>
            </div>
          ) : (
            <div className="bg-emerald-900/20 border border-emerald-500/30 p-3 rounded-lg text-emerald-400 font-black text-xs animate-pulse text-center">
              ĐÃ CHẤP NHẬN TRẬN ĐẤU! Đợi đối thủ xác nhận để kích hoạt bàn cờ...
            </div>
          )}
        </div>
      )}

      {/* 4. playing: Multiplayer gameplay loop */}
      {queueState === 'playing' && activeRoom && (
        <div className="w-full max-w-xl flex flex-col items-center justify-center animate-fade-in relative z-10" id="online_playing_panel">
          
          {/* Active HUD */}
          <div className="w-full flex items-center justify-between bg-[#0a0a0a] border border-[#222] p-4 rounded-xl mb-4 gap-4">
            
            {/* Player X Info */}
            <div className="flex items-center gap-3">
              <img 
                src={activeRoom.playerX.avatarUrl} 
                className="w-9 h-9 rounded-full object-cover border border-[#D4AF37]" 
                alt="Player X"
                referrerPolicy="no-referrer"
              />
              <div>
                <span className="text-xs font-bold text-white block max-w-[100px] truncate">
                  {activeRoom.playerX.displayName}
                </span>
                <span className="text-[10px] text-gray-500 font-mono">X • {activeRoom.playerX.elo} Elo</span>
              </div>
            </div>

            {/* Timer Turn indicator */}
            <div className="text-center bg-[#111] px-5 py-2 rounded-lg border border-[#222]">
              <span className="text-[9px] text-[#666] uppercase block font-bold tracking-widest flex items-center justify-center gap-0.5">
                <Timer className="w-3 h-3 text-[#D4AF37]" /> Lượt {activeRoom.turn}
              </span>
              <span className={`text-md font-mono font-black ${turnTimer < 10 ? 'text-rose-500 animate-pulse' : 'text-white'}`}>
                {turnTimer} Giây
              </span>
            </div>

            {/* Player O Info */}
            <div className="flex items-center gap-3 text-right">
              <div>
                <span className="text-xs font-bold text-white block max-w-[100px] truncate">
                  {activeRoom.playerO?.displayName || 'Khách'}
                </span>
                <span className="text-[10px] text-gray-500 font-mono">O • {activeRoom.playerO?.elo || '----'} Elo</span>
              </div>
              <img 
                src={activeRoom.playerO?.avatarUrl || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&h=100&fit=crop"} 
                className="w-9 h-9 rounded-full object-cover border border-white" 
                alt="Player O"
                referrerPolicy="no-referrer"
              />
            </div>

          </div>

          {/* Active board metadata status */}
          <div className="w-full text-center bg-[#0d0d0d] border border-[#D4AF37]/10 p-2.5 rounded-lg text-[11px] mb-4 text-[#ddd] flex items-center justify-between px-4">
            <span className="flex items-center gap-1.5 text-[#D4AF37]">
              <span>🔥</span> 
              <span>Mức cược: <b>{activeRoom.betAmount.toLocaleString()} Gold</b></span>
            </span>
            <span className="text-gray-400">
              {activeRoom.status === 'finished' ? 'Trận đấu kết thúc' : (
                activeRoom.turn === (activeRoom.playerX.uid === profile?.userId ? 'X' : 'O') ? '👉 Lượt của bạn!' : 'Đợi đối thủ hạ quân...'
              )}
            </span>
            <span className="flex items-center gap-1 text-emerald-400 text-[10px] font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> 24 ms
            </span>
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

          {/* Virtual CSS grid rendering */}
          <div className="bg-[#0a0a0a] border-4 border-[#1a1a1a] shadow-[0_0_50px_rgba(0,0,0,0.5)] p-1.5 rounded-xl overflow-hidden w-full flex justify-center items-center">
            <div 
              className="grid gap-px bg-[#222]" 
              style={{
                gridTemplateColumns: `repeat(${activeRoom.boardSize}, minmax(0, 1fr))`,
                width: '100%',
                maxWidth: activeRoom.boardSize === 3 ? '240px' : activeRoom.boardSize === 9 ? '350px' : '450px',
                aspectRatio: '1 / 1',
              }}
            >
              {board.map((row, r) =>
                row.map((val, c) => {
                  const isWinningCell = activeRoom.winningLine?.some(([wr, wc]) => wr === r && wc === c) || false;
                  const mySide = activeRoom.playerX.uid === profile?.userId ? 'X' : 'O';
                  const isMyTurn = activeRoom.turn === mySide;
                  const isSelected = selectedCell?.r === r && selectedCell?.c === c;
                  const lastMove = activeMoves.length > 0 ? activeMoves[activeMoves.length - 1] : null;
                  const isLastMove = lastMove?.r === r && lastMove?.c === c;
                  
                  return (
                    <button
                      key={`${r}-${c}`}
                      disabled={val !== "" || !isMyTurn || activeRoom.status === 'finished'}
                      onClick={() => handleCellClick(r, c)}
                      className={`w-full aspect-square p-0 m-0 flex items-center justify-center transition-all bg-[#0d0d0d] relative overflow-hidden focus:outline-none ${
                        val === "" && isMyTurn && activeRoom.status !== 'finished' ? 'hover:bg-[#151515] sm:hover:bg-[#1c1c1c] cursor-pointer' : 'cursor-not-allowed'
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
                        }`} style={{ fontSize: activeRoom.boardSize === 15 ? 'clamp(10px, 3.5vw, 16px)' : 'clamp(16px, 6vw, 24px)' }}>
                          X
                        </span>
                      )}
                      
                      {val === 'O' && (
                        <span className={`font-black tracking-tighter filter drop-shadow-[0_0_4px_rgba(255,255,255,0.5)] select-none leading-none ${
                          isWinningCell ? 'text-black' : 'text-white'
                        }`} style={{ fontSize: activeRoom.boardSize === 15 ? 'clamp(10px, 3.5vw, 16px)' : 'clamp(16px, 6vw, 24px)' }}>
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
          {selectedCell && precisionMode && activeRoom.status !== 'finished' && (
            <div className="w-full flex gap-2 animate-fade-in mt-4">
              <button
                onClick={async () => {
                  await placeStoneAt(selectedCell.r, selectedCell.c);
                  setSelectedCell(null);
                }}
                className="flex-1 py-2.5 sm:py-3 text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-600 text-black uppercase tracking-wider rounded-lg transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-1"
              >
                ✔ XÁC NHẬN HẠ QUÂN ({selectedCell.r + 1}, {selectedCell.c + 1})
              </button>
              <button
                onClick={() => setSelectedCell(null)}
                className="px-4 py-2.5 sm:py-3 text-xs font-bold bg-zinc-800 text-gray-400 uppercase tracking-wider rounded-lg hover:text-white transition-all cursor-pointer"
              >
                HỦY
              </button>
            </div>
          )}

          {/* Action buttons Forfeit */}
          {activeRoom.status !== 'finished' && (
            <div className="flex gap-3 w-full mt-6">
              <button
                onClick={handleForfeit}
                className="flex-1 py-3 bg-red-950/20 hover:bg-red-900/40 text-red-400 font-extrabold rounded-lg text-xs uppercase tracking-widest transition-all border border-red-900/30"
              >
                🏳️ ĐẦU HÀNG / XIN THUA
              </button>
            </div>
          )}

          {activeRoom.status === 'finished' && (
            <div className="w-full bg-[#111] p-4 rounded-lg border border-[#222] text-center mt-6">
              <span className="text-emerald-400 font-black block text-sm uppercase">KẾT THÚC TRẬN ĐẤU!</span>
              <p className="text-xs text-gray-400 mt-1">
                {activeRoom.winnerId === profile?.userId ? '🎉 Bạn Thắng Kèo! Vàng và Elo đã bổ sung thành công.' : 'Đối thủ thắng kèo. Thực sắc rèn luyện thêm!'}
              </p>
              <button
                onClick={() => { setQueueState('idle'); setActiveRoom(null); }}
                className="mt-4 px-10 py-2 bg-[#D4AF37] hover:bg-[#b08e24] text-black font-extrabold text-xs uppercase tracking-widest rounded shadow-md"
              >
                VỀ SẢNH CHỜ
              </button>
            </div>
          )}

        </div>
      )}

    </div>
  );
}
