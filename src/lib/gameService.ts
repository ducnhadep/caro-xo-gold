import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  where,
  writeBatch
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  UserProfile,
  QueueEntry,
  RoomState,
  MoveEntry,
  GlobalChatMessage,
  ChallengeEntry,
  PresenceEntry
} from '../types';

// Random nickname generator for Guests and new profiles
const RANDOM_NICKNAMES = [
  "Thần Cơ Caro", "Kỳ Thủ Vàng", "Độc Cô Cầu Bại", "Vua Cờ Ngang",
  "Tượng Kỳ XO", "Bạch Kim Caro", "Tiên Phong O", "Đấu Sĩ X",
  "Renju Master", "Gomoku Legend", "Chặn 2 Đầu", "Double3 Pro",
  "Caro Sát Thủ", "Kỳ Thánh 2026", "Gold Player", "Siêu Cấp Thách Đấu"
];

const AVATARS = [
  "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100&h=100&fit=crop",
  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&h=100&fit=crop",
  "https://images.unsplash.com/photo-1599566150163-29194dcaad36?w=100&h=100&fit=crop",
  "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=100&h=100&fit=crop",
  "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&h=100&fit=crop",
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&h=100&fit=crop"
];

// Conversational bot lines for local chatter log
const BOT_CHAT_SENTENCES = [
  "Trận này gold căng quá, run tay ghê 😱",
  "Ai đấu freestyle 15x15 gold 2K ko?",
  "Chơi Standard ko cấm nước đôi ba nhé ae.",
  "Chặn 2 đầu khó thắng thực sự, phải kéo dãn cờ ra.",
  "Admin phát gold free đi nào!",
  "Gomoku chuẩn quy tắc Renju đánh cực kì hắc não.",
  "Mới nạp thêm 100K Gold chuẩn bị chiến tiếp.",
  "Game mượt quá, giao diện sang xịn mịn thật sự!",
  "Đang chuỗi 5 trận thắng liên tiếp nè ai cản đi 🚀",
  "Nãy đi nước đôi 3 bị cấm nhục ghê 😂",
];

export function getRandomNickname(): string {
  const randNick = RANDOM_NICKNAMES[Math.floor(Math.random() * RANDOM_NICKNAMES.length)];
  const randNum = Math.floor(100 + Math.random() * 900);
  return `${randNick}_${randNum}`;
}

export function getRandomAvatar(): string {
  return AVATARS[Math.floor(Math.random() * AVATARS.length)];
}

// ----------------------------------------
// LOCAL MODE EMULATOR (FALLBACK FOR FIREBASE ERRORS / RESTRICTIONS)
// ----------------------------------------

export function isLocalModeRunning(): boolean {
  return localStorage.getItem('local_guest_user') !== null;
}

// Memory caches for emulation
const localRooms: Record<string, RoomState> = {};
const localMoves: Record<string, MoveEntry[]> = {};
let localQueue: QueueEntry[] = [];
let localChallenges: ChallengeEntry[] = [];

// Listeners registries
const leaderboardListeners: ((leaders: UserProfile[]) => void)[] = [];
const chatListeners: ((messages: GlobalChatMessage[]) => void)[] = [];
const queueListeners: ((queue: QueueEntry[]) => void)[] = [];
const myActiveRoomsListeners: Record<string, ((rooms: RoomState[]) => void)[]> = {};
const roomListeners: Record<string, ((room: RoomState | null) => void)[]> = {};
const roomMovesListeners: Record<string, ((moves: MoveEntry[]) => void)[]> = {};
const challengeListeners: ((challenges: ChallengeEntry[]) => void)[] = [];

let localChat: GlobalChatMessage[] = [
  {
    id: 'init_chat_1',
    userId: 'bot_master',
    displayName: 'Renju Master',
    avatarUrl: AVATARS[0],
    rank: 'Master',
    message: 'Xin chào anh em! Ai solo Gold Bet 1000 ko?',
    createdAt: new Date(Date.now() - 60000).toISOString()
  },
  {
    id: 'init_chat_2',
    userId: 'bot_sat_thu',
    displayName: 'Caro Sát Thủ',
    avatarUrl: AVATARS[1],
    rank: 'Diamond',
    message: 'Ván vừa rồi chặn 2 đầu quá phê 🔥',
    createdAt: new Date(Date.now() - 30000).toISOString()
  }
];

function triggerLeaderboard() {
  const mockLeaders = getMockLeaderboard();
  leaderboardListeners.forEach(cb => {
    try { cb(mockLeaders); } catch (_) {}
  });
}

function triggerChat() {
  chatListeners.forEach(cb => {
    try { cb([...localChat]); } catch (_) {}
  });
}

function triggerQueue() {
  queueListeners.forEach(cb => {
    try { cb([...localQueue]); } catch (_) {}
  });
}

function triggerActiveRooms(userId: string) {
  const rooms = Object.values(localRooms).filter(r => 
    (r.status === 'confirming' || r.status === 'playing') &&
    (r.playerX.uid === userId || (r.playerO && r.playerO.uid === userId))
  );
  if (myActiveRoomsListeners[userId]) {
    myActiveRoomsListeners[userId].forEach(cb => {
      try { cb(rooms); } catch (_) {}
    });
  }
}

function triggerRoom(roomId: string) {
  const room = localRooms[roomId] || null;
  if (roomListeners[roomId]) {
    roomListeners[roomId].forEach(cb => {
      try { cb(room); } catch (_) {}
    });
  }
}

function triggerRoomMoves(roomId: string) {
  const moves = localMoves[roomId] || [];
  if (roomMovesListeners[roomId]) {
    roomMovesListeners[roomId].forEach(cb => {
      try { cb(moves); } catch (_) {}
    });
  }
}

function triggerChallenges() {
  const activeChalls = localChallenges.filter(c => c.status === 'waiting');
  challengeListeners.forEach(cb => {
    try { cb(activeChalls); } catch (_) {}
  });
}

function getMockLeaderboard(): UserProfile[] {
  const mockLeaders: UserProfile[] = [
    { userId: 'bot_master', displayName: 'Renju Master', avatarUrl: AVATARS[0], elo: 2850, rank: 'Master', gold: 99000, winCount: 450, lossCount: 12, drawCount: 5, streak: 15, lastLogin: '', role: 'user' },
    { userId: 'bot_sat_thu', displayName: 'Caro Sát Thủ', avatarUrl: AVATARS[1], elo: 2420, rank: 'Diamond', gold: 43000, winCount: 220, lossCount: 45, drawCount: 15, streak: 8, lastLogin: '', role: 'user' },
    { userId: 'bot_kY_thu_vang', displayName: 'Kỳ Thủ Vàng', avatarUrl: AVATARS[2], elo: 2150, rank: 'Platinum', gold: 27500, winCount: 160, lossCount: 52, drawCount: 8, streak: 4, lastLogin: '', role: 'user' },
    { userId: 'bot_doc_co', displayName: 'Độc Cô Cầu Bại', avatarUrl: AVATARS[3], elo: 1980, rank: 'Platinum', gold: 18000, winCount: 130, lossCount: 48, drawCount: 5, streak: 0, lastLogin: '', role: 'user' },
    { userId: 'bot_double3', displayName: 'Double3 Pro', avatarUrl: AVATARS[4], elo: 1720, rank: 'Gold', gold: 12000, winCount: 95, lossCount: 40, drawCount: 2, streak: 2, lastLogin: '', role: 'user' },
  ];
  const savedLocalUser = localStorage.getItem('local_guest_user');
  if (savedLocalUser) {
    try {
      const u = JSON.parse(savedLocalUser);
      const pStr = localStorage.getItem(`local_profile_${u.uid}`);
      if (pStr) {
        const p = JSON.parse(pStr) as UserProfile;
        const existIdx = mockLeaders.findIndex(l => l.userId === p.userId);
        if (existIdx === -1) {
          mockLeaders.push(p);
        } else {
          mockLeaders[existIdx] = p;
        }
      }
    } catch (_) {}
  }
  return mockLeaders.sort((a,b) => b.elo - a.elo);
}

// Feed simulated chatter logs periodically under local mode is active
if (typeof window !== 'undefined') {
  setInterval(() => {
    if (isLocalModeRunning()) {
      const botNames = ['Renju Master', 'Caro Sát Thủ', 'Kỳ Thủ Vàng', 'Độc Cô Cầu Bại', 'Double3 Pro'];
      const botName = botNames[Math.floor(Math.random() * botNames.length)];
      const botAvatar = AVATARS[botNames.indexOf(botName)];
      const botRank = botName === 'Renju Master' ? 'Master' : 'Platinum';
      
      const newBotMsg = BOT_CHAT_SENTENCES[Math.floor(Math.random() * BOT_CHAT_SENTENCES.length)];
      localChat.push({
        id: `chat_bot_${Date.now()}`,
        userId: `bot_${botNames.indexOf(botName)}`,
        displayName: botName,
        avatarUrl: botAvatar,
        rank: botRank,
        message: newBotMsg,
        createdAt: new Date().toISOString()
      });
      if (localChat.length > 50) localChat = localChat.slice(-50);
      triggerChat();
    }
  }, 14000);
}

// ----------------------------------------
// USER PROFILE SERVICES
// ----------------------------------------

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    const saved = localStorage.getItem(`local_profile_${userId}`);
    if (saved) return JSON.parse(saved) as UserProfile;
    return null;
  }
  const path = `users/${userId}`;
  try {
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (userDoc.exists()) {
      return userDoc.data() as UserProfile;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerUserProfile(userId: string, email?: string): Promise<UserProfile> {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    const existing = await fetchUserProfile(userId);
    if (existing) return existing;

    const newProfile: UserProfile = {
      userId,
      displayName: email ? email.split('@')[0] : getRandomNickname(),
      avatarUrl: getRandomAvatar(),
      elo: 1000,
      rank: 'Bronze',
      gold: 5000,
      winCount: 0,
      lossCount: 0,
      drawCount: 0,
      streak: 0,
      lastLogin: new Date().toISOString(),
      role: 'user'
    };
    localStorage.setItem(`local_profile_${userId}`, JSON.stringify(newProfile));
    setTimeout(() => {
      triggerLeaderboard();
    }, 100);
    return newProfile;
  }
  const path = `users/${userId}`;
  try {
    const existing = await fetchUserProfile(userId);
    if (existing) return existing;

    const newProfile: UserProfile = {
      userId,
      displayName: email ? email.split('@')[0] : getRandomNickname(),
      avatarUrl: getRandomAvatar(),
      elo: 1000,
      rank: 'Bronze',
      gold: 5000,
      winCount: 0,
      lossCount: 0,
      drawCount: 0,
      streak: 0,
      lastLogin: new Date().toISOString(),
      role: 'user'
    };

    await setDoc(doc(db, 'users', userId), newProfile);
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(userId: string, updates: Partial<UserProfile>): Promise<void> {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    const current = await fetchUserProfile(userId);
    if (current) {
      const updated = { ...current, ...updates };
      localStorage.setItem(`local_profile_${userId}`, JSON.stringify(updated));
      setTimeout(() => {
        triggerLeaderboard();
      }, 150);
    }
    return;
  }
  const path = `users/${userId}`;
  try {
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function updateRankBasedOnElo(elo: number): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Master' {
  if (elo < 1100) return 'Bronze';
  if (elo < 1300) return 'Silver';
  if (elo < 1600) return 'Gold';
  if (elo < 2000) return 'Platinum';
  if (elo < 2500) return 'Diamond';
  return 'Master';
}

export async function awardOfflineGameRewards(userId: string, hasWon: boolean, eloDelta: number, goldDelta: number) {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    const profile = await fetchUserProfile(userId);
    if (!profile) return;

    let newElo = profile.elo;
    if (hasWon) {
      newElo += eloDelta;
    } else {
      newElo = Math.max(800, newElo - eloDelta);
    }

    const newRank = updateRankBasedOnElo(newElo);
    const newStreak = hasWon ? profile.streak + 1 : 0;
    const newGold = Math.max(0, profile.gold + goldDelta);

    await updateUserProfile(userId, {
      elo: newElo,
      rank: newRank,
      gold: newGold,
      streak: newStreak,
      winCount: hasWon ? profile.winCount + 1 : profile.winCount,
      lossCount: !hasWon ? profile.lossCount + 1 : profile.lossCount,
    });
    return;
  }
  const path = `users/${userId}`;
  try {
    const profile = await fetchUserProfile(userId);
    if (!profile) return;

    let newElo = profile.elo;
    if (hasWon) {
      newElo += eloDelta;
    } else {
      newElo = Math.max(800, newElo - eloDelta);
    }

    const newRank = updateRankBasedOnElo(newElo);
    const newStreak = hasWon ? profile.streak + 1 : 0;
    const newGold = Math.max(0, profile.gold + goldDelta);

    await updateUserProfile(userId, {
      elo: newElo,
      rank: newRank,
      gold: newGold,
      streak: newStreak,
      winCount: hasWon ? profile.winCount + 1 : profile.winCount,
      lossCount: !hasWon ? profile.lossCount + 1 : profile.lossCount,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function listenToLeaderboard(callback: (leaders: UserProfile[]) => void) {
  if (isLocalModeRunning()) {
    leaderboardListeners.push(callback);
    callback(getMockLeaderboard());
    return () => {
      const index = leaderboardListeners.indexOf(callback);
      if (index > -1) leaderboardListeners.splice(index, 1);
    };
  }
  const path = 'users';
  const q = query(collection(db, 'users'), orderBy('elo', 'desc'), limit(10));
  return onSnapshot(q, (snapshot) => {
    const leaders: UserProfile[] = [];
    snapshot.forEach((doc) => {
      leaders.push(doc.data() as UserProfile);
    });
    callback(leaders);
  }, (error) => {
    console.warn("Firestore leaderboard snapshot blocked, falling back to local leaderboard");
    callback(getMockLeaderboard());
    return () => {};
  });
}

// ----------------------------------------
// REALTIME PRESENCE SYSTEM
// ----------------------------------------

export async function updateUserPresence(userId: string, status: 'online' | 'offline' | 'in_queue' | 'in_game'): Promise<void> {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    return;
  }
  const path = `presence/${userId}`;
  try {
    await setDoc(doc(db, 'presence', userId), {
      userId,
      status,
      lastHeartbeat: new Date().toISOString()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function listenToPresences(callback: (presences: Record<string, PresenceEntry>) => void) {
  if (isLocalModeRunning()) {
    setTimeout(() => {
      callback({});
    }, 100);
    return () => {};
  }
  const path = 'presence';
  return onSnapshot(collection(db, 'presence'), (snapshot) => {
    const activePresences: Record<string, PresenceEntry> = {};
    const now = Date.now();
    snapshot.forEach((doc) => {
      const data = doc.data() as PresenceEntry;
      const heartbeatTime = Date.parse(data.lastHeartbeat);
      if (now - heartbeatTime < 15000) {
        activePresences[data.userId] = data;
      }
    });
    callback(activePresences);
  }, (error) => {
    console.warn("Firestore presence listen blocked, serving empty record");
    callback({});
    return () => {};
  });
}

// ----------------------------------------
// GLOBAL CHAT SERVICE
// ----------------------------------------

export async function sendGlobalChatMessage(userId: string, profile: UserProfile, msg: string): Promise<void> {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    const id = `chat_${Date.now()}_local`;
    localChat.push({
      id,
      userId,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      rank: profile.rank,
      message: msg.slice(0, 200),
      createdAt: new Date().toISOString()
    });
    if (localChat.length > 50) localChat = localChat.slice(-50);
    triggerChat();
    return;
  }
  const id = `chat_${Date.now()}_${userId.slice(0, 4)}`;
  const path = `chatGlobal/${id}`;
  try {
    const newChat: GlobalChatMessage = {
      id,
      userId,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      rank: profile.rank,
      message: msg.slice(0, 200),
      createdAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'chatGlobal', id), newChat);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function listenToGlobalChat(callback: (messages: GlobalChatMessage[]) => void) {
  if (isLocalModeRunning()) {
    chatListeners.push(callback);
    callback([...localChat]);
    return () => {
      const index = chatListeners.indexOf(callback);
      if (index > -1) chatListeners.splice(index, 1);
    };
  }
  const path = 'chatGlobal';
  const q = query(collection(db, 'chatGlobal'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(q, (snapshot) => {
    const chats: GlobalChatMessage[] = [];
    snapshot.forEach((doc) => {
      chats.push(doc.data() as GlobalChatMessage);
    });
    callback(chats.reverse());
  }, (error) => {
    console.warn("Firestore global chat blocked, falling back to local chat emulator", error);
    callback([...localChat]);
    return () => {};
  });
}

// ----------------------------------------
// MATCHMAKING QUEUE
// ----------------------------------------

export async function enterQueue(userId: string, profile: UserProfile, gameOptions: {
  boardSize: 3 | 9 | 15;
  rule: 'freestyle' | 'standard';
  doubleThree: boolean;
  overline: boolean;
  blockTwo: boolean;
  betAmount: number;
}): Promise<void> {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    const newQueueNode: QueueEntry = {
      userId,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      elo: profile.elo,
      gold: profile.gold,
      boardSize: gameOptions.boardSize,
      rule: gameOptions.rule,
      doubleThree: gameOptions.doubleThree,
      overline: gameOptions.overline,
      blockTwo: gameOptions.blockTwo,
      betAmount: gameOptions.betAmount,
      joinedAt: new Date().toISOString(),
      ping: Math.floor(10 + Math.random() * 20)
    };
    localQueue = localQueue.filter(q => q.userId !== userId);
    localQueue.push(newQueueNode);
    triggerQueue();

    // Match with a Bot Player dynamically after 2.5 seconds
    setTimeout(() => {
      const mySavedEntry = localQueue.find(q => q.userId === userId);
      if (!mySavedEntry) return; // already cancelled

      const botNames = ['Renju Master', 'Caro Sát Thủ', 'Kỳ Thủ Vàng', 'Độc Cô Cầu Bại', 'Double3 Pro'];
      const botName = botNames[Math.floor(Math.random() * botNames.length)];
      const botAvatar = AVATARS[botNames.indexOf(botName)];
      const botElo = Math.max(800, profile.elo + Math.floor(-100 + Math.random() * 200));

      const botProfile: UserProfile = {
        userId: `bot_${botNames.indexOf(botName)}_${Date.now()}`,
        displayName: botName,
        avatarUrl: botAvatar,
        elo: botElo,
        rank: updateRankBasedOnElo(botElo),
        gold: 5000,
        winCount: 20,
        lossCount: 15,
        drawCount: 3,
        streak: 1,
        lastLogin: new Date().toISOString(),
        role: 'user'
      };

      const roomId = `local_room_${Date.now()}`;
      const isUserX = Math.random() > 0.5;
      const pX = isUserX ? profile : botProfile;
      const pO = isUserX ? botProfile : profile;

      const newRoom: RoomState = {
        roomId,
        boardSize: gameOptions.boardSize,
        betAmount: gameOptions.betAmount,
        rule: gameOptions.rule,
        doubleThree: gameOptions.doubleThree,
        overline: gameOptions.overline,
        blockTwo: gameOptions.blockTwo,
        status: 'playing',
        playerX: {
          uid: pX.userId,
          displayName: pX.displayName,
          avatarUrl: pX.avatarUrl,
          elo: pX.elo,
          isConfirmed: true,
          isOnline: true
        },
        playerO: {
          uid: pO.userId,
          displayName: pO.displayName,
          avatarUrl: pO.avatarUrl,
          elo: pO.elo,
          isConfirmed: true,
          isOnline: true
        },
        turn: 'X',
        lastMoveAt: new Date().toISOString(),
        hostId: pX.userId,
        createdAt: new Date().toISOString()
      };

      localRooms[roomId] = newRoom;
      localMoves[roomId] = [];
      localQueue = localQueue.filter(q => q.userId !== userId);

      triggerQueue();
      triggerActiveRooms(userId);
      triggerRoom(roomId);
      triggerRoomMoves(roomId);
    }, 2500);

    return;
  }
  const path = `matchmaking/${userId}`;
  try {
    const newQueueNode: QueueEntry = {
      userId,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      elo: profile.elo,
      gold: profile.gold,
      boardSize: gameOptions.boardSize,
      rule: gameOptions.rule,
      doubleThree: gameOptions.doubleThree,
      overline: gameOptions.overline,
      blockTwo: gameOptions.blockTwo,
      betAmount: gameOptions.betAmount,
      joinedAt: new Date().toISOString(),
      ping: Math.floor(15 + Math.random() * 30)
    };
    await setDoc(doc(db, 'matchmaking', userId), newQueueNode);
    await updateUserPresence(userId, 'in_queue');
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function leaveQueue(userId: string): Promise<void> {
  if (isLocalModeRunning() || userId.startsWith('local_')) {
    localQueue = localQueue.filter(q => q.userId !== userId);
    triggerQueue();
    return;
  }
  const path = `matchmaking/${userId}`;
  try {
    await deleteDoc(doc(db, 'matchmaking', userId));
    await updateUserPresence(userId, 'online');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function listenToMatchmakingQueue(callback: (queue: QueueEntry[]) => void) {
  if (isLocalModeRunning()) {
    queueListeners.push(callback);
    callback([...localQueue]);
    return () => {
      const index = queueListeners.indexOf(callback);
      if (index > -1) queueListeners.splice(index, 1);
    };
  }
  const path = 'matchmaking';
  return onSnapshot(collection(db, 'matchmaking'), (snapshot) => {
    const queue: QueueEntry[] = [];
    snapshot.forEach((doc) => {
      queue.push(doc.data() as QueueEntry);
    });
    callback(queue);
  }, (error) => {
    console.warn("Firestore matchmaking snapshot blocked, serving empty list");
    callback([...localQueue]);
    return () => {};
  });
}

// ----------------------------------------
// GAME ROOM MULTIPLAYER AGENTS
// ----------------------------------------

export async function initiateMultiplayerRoom(
  roomId: string,
  playerXProfile: UserProfile,
  playerOProfile: UserProfile,
  config: {
    boardSize: 3 | 9 | 15;
    betAmount: number;
    rule: 'freestyle' | 'standard';
    doubleThree: boolean;
    overline: boolean;
    blockTwo: boolean;
  }
): Promise<void> {
  if (isLocalModeRunning() || roomId.startsWith('local_')) {
    const newRoom: RoomState = {
      roomId,
      boardSize: config.boardSize,
      betAmount: config.betAmount,
      rule: config.rule,
      doubleThree: config.doubleThree,
      overline: config.overline,
      blockTwo: config.blockTwo,
      status: 'playing',
      playerX: {
        uid: playerXProfile.userId,
        displayName: playerXProfile.displayName,
        avatarUrl: playerXProfile.avatarUrl,
        elo: playerXProfile.elo,
        isConfirmed: true,
        isOnline: true
      },
      playerO: {
        uid: playerOProfile.userId,
        displayName: playerOProfile.displayName,
        avatarUrl: playerOProfile.avatarUrl,
        elo: playerOProfile.elo,
        isConfirmed: true,
        isOnline: true
      },
      turn: 'X',
      lastMoveAt: new Date().toISOString(),
      hostId: playerXProfile.userId,
      createdAt: new Date().toISOString()
    };
    localRooms[roomId] = newRoom;
    localMoves[roomId] = [];
    triggerActiveRooms(playerXProfile.userId);
    triggerActiveRooms(playerOProfile.userId);
    triggerRoom(roomId);
    triggerRoomMoves(roomId);
    return;
  }
  const path = `rooms/${roomId}`;
  try {
    const newRoom: RoomState = {
      roomId,
      boardSize: config.boardSize,
      betAmount: config.betAmount,
      rule: config.rule,
      doubleThree: config.doubleThree,
      overline: config.overline,
      blockTwo: config.blockTwo,
      status: 'confirming',
      playerX: {
        uid: playerXProfile.userId,
        displayName: playerXProfile.displayName,
        avatarUrl: playerXProfile.avatarUrl,
        elo: playerXProfile.elo,
        isConfirmed: false,
        isOnline: true
      },
      playerO: {
        uid: playerOProfile.userId,
        displayName: playerOProfile.displayName,
        avatarUrl: playerOProfile.avatarUrl,
        elo: playerOProfile.elo,
        isConfirmed: false,
        isOnline: true
      },
      turn: 'X',
      lastMoveAt: new Date().toISOString(),
      hostId: playerXProfile.userId,
      createdAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'rooms', roomId), newRoom);
    await updateUserPresence(playerXProfile.userId, 'in_game');
    await updateUserPresence(playerOProfile.userId, 'in_game');
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function listenToMyActiveRooms(userId: string, callback: (rooms: RoomState[]) => void) {
  if (isLocalModeRunning()) {
    if (!myActiveRoomsListeners[userId]) {
      myActiveRoomsListeners[userId] = [];
    }
    myActiveRoomsListeners[userId].push(callback);
    const userActive = Object.values(localRooms).filter(r => 
      (r.status === 'confirming' || r.status === 'playing') &&
      (r.playerX.uid === userId || (r.playerO && r.playerO.uid === userId))
    );
    callback(userActive);

    return () => {
      const list = myActiveRoomsListeners[userId];
      if (list) {
        const idx = list.indexOf(callback);
        if (idx > -1) list.splice(idx, 1);
      }
    };
  }
  const path = 'rooms';
  const q = query(collection(db, 'rooms'), where('status', 'in', ['confirming', 'playing']));
  return onSnapshot(q, (snapshot) => {
    const userRooms: RoomState[] = [];
    snapshot.forEach((docSnap) => {
      const room = docSnap.data() as RoomState;
      if (room.playerX.uid === userId || (room.playerO && room.playerO.uid === userId)) {
        userRooms.push(room);
      }
    });
    callback(userRooms);
  }, (error) => {
    console.warn("Firestore active rooms query blocked, returning empty online rooms list");
    callback([]);
    return () => {};
  });
}

export function listenToRoom(roomId: string, callback: (room: RoomState | null) => void) {
  if (isLocalModeRunning() || roomId.startsWith('local_')) {
    if (!roomListeners[roomId]) {
      roomListeners[roomId] = [];
    }
    roomListeners[roomId].push(callback);
    callback(localRooms[roomId] || null);

    return () => {
      const list = roomListeners[roomId];
      if (list) {
        const idx = list.indexOf(callback);
        if (idx > -1) list.splice(idx, 1);
      }
    };
  }
  const path = `rooms/${roomId}`;
  return onSnapshot(doc(db, 'rooms', roomId), (docSnap) => {
    if (docSnap.exists()) {
      callback(docSnap.data() as RoomState);
    } else {
      callback(null);
    }
  }, (error) => {
    console.warn("Firestore room fetch blocked, serving local representation if any");
    callback(localRooms[roomId] || null);
    return () => {};
  });
}

export async function confirmRoomJoined(roomId: string, userId: string, side: 'X' | 'O'): Promise<void> {
  if (isLocalModeRunning() || roomId.startsWith('local_')) {
    const room = localRooms[roomId];
    if (room) {
      if (side === 'X') room.playerX.isConfirmed = true;
      if (side === 'O' && room.playerO) room.playerO.isConfirmed = true;
      
      if (room.playerX.isConfirmed && room.playerO?.isConfirmed) {
        room.status = 'playing';
        room.lastMoveAt = new Date().toISOString();
      }
      triggerRoom(roomId);
      triggerActiveRooms(userId);
    }
    return;
  }
  const path = `rooms/${roomId}`;
  try {
    const roomSnap = await getDoc(doc(db, 'rooms', roomId));
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomState;

    const updates: any = {};
    if (side === 'X') {
      updates['playerX.isConfirmed'] = true;
    } else {
      updates['playerO.isConfirmed'] = true;
    }

    const xConfirmed = side === 'X' ? true : room.playerX.isConfirmed;
    const oConfirmed = side === 'O' ? true : (room.playerO?.isConfirmed || false);

    if (xConfirmed && oConfirmed) {
      updates.status = 'playing';
      updates.lastMoveAt = new Date().toISOString();
    }

    await updateDoc(doc(db, 'rooms', roomId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function registerPlayerMove(
  roomId: string,
  moveIndex: number,
  r: number,
  c: number,
  player: 'X' | 'O',
  playedBy: string,
  nextTurn: 'X' | 'O',
  hasWon: boolean,
  winningLine?: [number, number][]
): Promise<void> {
  if (isLocalModeRunning() || roomId.startsWith('local_')) {
    const newMove: MoveEntry = {
      moveIndex,
      r,
      c,
      player,
      playedBy,
      createdAt: new Date().toISOString()
    };

    if (!localMoves[roomId]) localMoves[roomId] = [];
    localMoves[roomId].push(newMove);

    const room = localRooms[roomId];
    if (room) {
      room.turn = nextTurn;
      room.lastMoveAt = new Date().toISOString();

      if (hasWon) {
        room.status = 'finished';
        room.winnerId = playedBy;
        room.winnerSide = player;
        room.winningLine = winningLine;
      }

      triggerRoom(roomId);
      triggerRoomMoves(roomId);

      // Trigger bot moves automatically if details are matched
      if (!hasWon && room.status === 'playing') {
        const botUid = nextTurn === 'X' ? room.playerX.uid : (room.playerO?.uid || '');
        if (botUid.startsWith('bot_')) {
          setTimeout(async () => {
            const currentRoom = localRooms[roomId];
            if (!currentRoom || currentRoom.status !== 'playing' || currentRoom.turn !== nextTurn) return;

            const size = currentRoom.boardSize;
            const board = Array(size).fill(null).map(() => Array(size).fill(""));
            const moves = localMoves[roomId] || [];
            moves.forEach(m => {
              board[m.r][m.c] = m.player;
            });

            const { getBestBotMove } = await import('./gameEngine');
            const botSide = nextTurn;
            const [botR, botC] = await getBestBotMove(board, botSide, 'normal', {
              blockTwo: currentRoom.blockTwo,
              overline: currentRoom.overline,
              doubleThree: currentRoom.doubleThree
            });

            const nextBoard = board.map(row => [...row]);
            nextBoard[botR][botC] = botSide;

            const { checkWin } = await import('./gameEngine');
            const botWinResult = checkWin(nextBoard, botR, botC, {
              blockTwo: currentRoom.blockTwo,
              overline: currentRoom.overline,
              doubleThree: currentRoom.doubleThree
            });

            const botHasWon = !!botWinResult;
            const botNextTurn = botSide === 'X' ? 'O' : 'X';
            const botMoveIdx = moves.length + 1;

            const botMoveEntry: MoveEntry = {
              moveIndex: botMoveIdx,
              r: botR,
              c: botC,
              player: botSide,
              playedBy: botUid,
              createdAt: new Date().toISOString()
            };

            localMoves[roomId].push(botMoveEntry);
            currentRoom.turn = botNextTurn;
            currentRoom.lastMoveAt = new Date().toISOString();

            if (botHasWon) {
              currentRoom.status = 'finished';
              currentRoom.winnerId = botUid;
              currentRoom.winnerSide = botSide;
              currentRoom.winningLine = botWinResult?.line || [];

              const guestId = botSide === 'X' ? (currentRoom.playerO?.uid || '') : currentRoom.playerX.uid;
              if (guestId.startsWith('local_')) {
                const p = await fetchUserProfile(guestId);
                if (p) {
                  const bet = currentRoom.betAmount;
                  const newElo = Math.max(800, p.elo - 20);
                  const newGold = Math.max(0, p.gold - bet);
                  await updateUserProfile(guestId, {
                    elo: newElo,
                    rank: updateRankBasedOnElo(newElo),
                    gold: newGold,
                    lossCount: p.winCount + 1, // just counts
                    streak: 0
                  });
                }
              }
            }

            triggerRoom(roomId);
            triggerRoomMoves(roomId);
          }, 1000 + Math.random() * 800);
        }
      }
    }
    return;
  }

  const moveId = `move_${moveIndex}`;
  const pathWrite = `rooms/${roomId}/moves/${moveId}`;
  try {
    const batch = writeBatch(db);

    const newMove: MoveEntry = {
      moveIndex,
      r,
      c,
      player,
      playedBy,
      createdAt: new Date().toISOString()
    };

    const moveRef = doc(db, 'rooms', roomId, 'moves', moveId);
    batch.set(moveRef, newMove);

    const roomRef = doc(db, 'rooms', roomId);
    const roomUpdates: Partial<RoomState> = {
      turn: nextTurn,
      lastMoveAt: new Date().toISOString()
    };

    if (hasWon) {
      roomUpdates.status = 'finished';
      roomUpdates.winnerId = playedBy;
      roomUpdates.winnerSide = player;
      roomUpdates.winningLine = winningLine;
    }

    batch.update(roomRef, roomUpdates);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pathWrite);
  }
}

export function listenToRoomMoves(roomId: string, callback: (moves: MoveEntry[]) => void) {
  if (isLocalModeRunning() || roomId.startsWith('local_')) {
    if (!roomMovesListeners[roomId]) {
      roomMovesListeners[roomId] = [];
    }
    roomMovesListeners[roomId].push(callback);
    callback(localMoves[roomId] || []);

    return () => {
      const list = roomMovesListeners[roomId];
      if (list) {
        const idx = list.indexOf(callback);
        if (idx > -1) list.splice(idx, 1);
      }
    };
  }
  const path = `rooms/${roomId}/moves`;
  const q = query(collection(db, 'rooms', roomId, 'moves'), orderBy('moveIndex', 'asc'), limit(250));
  return onSnapshot(q, (snapshot) => {
    const moves: MoveEntry[] = [];
    snapshot.forEach((snap) => {
      moves.push(snap.data() as MoveEntry);
    });
    callback(moves);
  }, (error) => {
    console.warn("Firestore listen room moves blocked, serving local moves list instead");
    callback(localMoves[roomId] || []);
    return () => {};
  });
}

export async function finishRoomWithDraw(roomId: string): Promise<void> {
  if (isLocalModeRunning() || roomId.startsWith('local_')) {
    const room = localRooms[roomId];
    if (room) {
      room.status = 'finished';
      room.isDraw = true;
      triggerRoom(roomId);
    }
    return;
  }
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'finished',
      isDraw: true
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function abandonRoomMatch(roomId: string, userWhoQuit: string, oppositeUserId: string, oppositeSide: 'X' | 'O'): Promise<void> {
  if (isLocalModeRunning() || roomId.startsWith('local_')) {
    const room = localRooms[roomId];
    if (room) {
      room.status = 'abandoned';
      room.winnerId = oppositeUserId;
      room.winnerSide = oppositeSide;
      room.lastMoveAt = new Date().toISOString();
      triggerRoom(roomId);
    }
    return;
  }
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'abandoned',
      winnerId: oppositeUserId,
      winnerSide: oppositeSide,
      lastMoveAt: new Date().toISOString()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ----------------------------------------
// CHALLENGE ENGINE
// ----------------------------------------

export async function createChallenge(
  profile: UserProfile,
  config: {
    boardSize: 3 | 9 | 15;
    betAmount: number;
    rule: 'freestyle' | 'standard';
    doubleThree: boolean;
    overline: boolean;
    blockTwo: boolean;
  }
): Promise<void> {
  if (isLocalModeRunning() || profile.userId.startsWith('local_')) {
    const challengeId = `chall_${Date.now()}_local`;
    const newChallenge: ChallengeEntry = {
      id: challengeId,
      creatorId: profile.userId,
      creatorName: profile.displayName,
      creatorAvatar: profile.avatarUrl,
      creatorElo: profile.elo,
      boardSize: config.boardSize,
      betAmount: config.betAmount,
      rule: config.rule,
      doubleThree: config.doubleThree,
      overline: config.overline,
      blockTwo: config.blockTwo,
      status: 'waiting',
      createdAt: new Date().toISOString()
    };
    localChallenges.push(newChallenge);
    triggerChallenges();

    // Auto-simulate opponent accepting the challenge
    setTimeout(() => {
      const idx = localChallenges.findIndex(c => c.id === challengeId && c.status === 'waiting');
      if (idx === -1) return;

      const botNames = ['Renju Master', 'Caro Sát Thủ', 'Kỳ Thủ Vàng', 'Độc Cô Cầu Bại', 'Double3 Pro'];
      const botName = botNames[Math.floor(Math.random() * botNames.length)];
      const botAvatar = AVATARS[botNames.indexOf(botName)];
      const botElo = Math.max(800, profile.elo + Math.floor(-100 + Math.random() * 200));

      const botProfile: UserProfile = {
        userId: `bot_${botNames.indexOf(botName)}_${Date.now()}`,
        displayName: botName,
        avatarUrl: botAvatar,
        elo: botElo,
        rank: updateRankBasedOnElo(botElo),
        gold: 5000,
        winCount: 22,
        lossCount: 16,
        drawCount: 4,
        streak: 1,
        lastLogin: new Date().toISOString(),
        role: 'user'
      };

      const roomId = `local_room_${challengeId}`;
      const isUserX = Math.random() > 0.5;
      const pX = isUserX ? profile : botProfile;
      const pO = isUserX ? botProfile : profile;

      const newRoom: RoomState = {
        roomId,
        boardSize: newChallenge.boardSize,
        betAmount: newChallenge.betAmount,
        rule: newChallenge.rule,
        doubleThree: newChallenge.doubleThree,
        overline: newChallenge.overline,
        blockTwo: newChallenge.blockTwo,
        status: 'playing',
        playerX: {
          uid: pX.userId,
          displayName: pX.displayName,
          avatarUrl: pX.avatarUrl,
          elo: pX.elo,
          isConfirmed: true,
          isOnline: true
        },
        playerO: {
          uid: pO.userId,
          displayName: pO.displayName,
          avatarUrl: pO.avatarUrl,
          elo: pO.elo,
          isConfirmed: true,
          isOnline: true
        },
        turn: 'X',
        lastMoveAt: new Date().toISOString(),
        hostId: pX.userId,
        createdAt: new Date().toISOString()
      };

      localRooms[roomId] = newRoom;
      localMoves[roomId] = [];
      localChallenges[idx].status = 'accepted';
      localChallenges[idx].roomId = roomId;

      triggerChallenges();
      triggerActiveRooms(profile.userId);
      triggerRoom(roomId);
      triggerRoomMoves(roomId);
    }, 2500);

    return;
  }

  const challengeId = `chall_${Date.now()}_${profile.userId.slice(0, 4)}`;
  const path = `challenges/${challengeId}`;
  try {
    const newChallenge: ChallengeEntry = {
      id: challengeId,
      creatorId: profile.userId,
      creatorName: profile.displayName,
      creatorAvatar: profile.avatarUrl,
      creatorElo: profile.elo,
      boardSize: config.boardSize,
      betAmount: config.betAmount,
      rule: config.rule,
      doubleThree: config.doubleThree,
      overline: config.overline,
      blockTwo: config.blockTwo,
      status: 'waiting',
      createdAt: new Date().toISOString()
    };
    await setDoc(doc(db, 'challenges', challengeId), newChallenge);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cancelChallenge(challengeId: string): Promise<void> {
  if (isLocalModeRunning() || challengeId.endsWith('_local')) {
    localChallenges = localChallenges.filter(c => c.id !== challengeId);
    triggerChallenges();
    return;
  }
  const path = `challenges/${challengeId}`;
  try {
    await deleteDoc(doc(db, 'challenges', challengeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function listenToActiveChallenges(callback: (challenges: ChallengeEntry[]) => void) {
  if (isLocalModeRunning()) {
    challengeListeners.push(callback);
    callback(localChallenges.filter(c => c.status === 'waiting'));
    return () => {
      const idx = challengeListeners.indexOf(callback);
      if (idx > -1) challengeListeners.splice(idx, 1);
    };
  }
  const path = 'challenges';
  const q = query(collection(db, 'challenges'), where('status', '==', 'waiting'));
  return onSnapshot(q, (snapshot) => {
    const list: ChallengeEntry[] = [];
    snapshot.forEach((snap) => {
      list.push(snap.data() as ChallengeEntry);
    });
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    callback(list);
  }, (error) => {
    console.warn("Firestore active challenges snapshot blocked, fall back of local list");
    callback(localChallenges.filter(c => c.status === 'waiting'));
    return () => {};
  });
}

export async function acceptUserChallenge(challengeId: string, joinerProfile: UserProfile): Promise<string> {
  if (isLocalModeRunning() || challengeId.endsWith('_local')) {
    const chIdx = localChallenges.findIndex(c => c.id === challengeId);
    if (chIdx === -1) throw new Error('Thử thách không tồn tại.');
    const ch = localChallenges[chIdx];

    if (joinerProfile.gold < ch.betAmount) {
      throw new Error('Bạn không đủ vàng để tham gia thử thách này.');
    }

    const roomId = `local_room_${ch.id}`;
    const creatorUser: UserProfile = {
      userId: ch.creatorId,
      displayName: ch.creatorName,
      avatarUrl: ch.creatorAvatar,
      elo: ch.creatorElo,
      rank: 'Bronze',
      gold: 5000,
      winCount: 0,
      lossCount: 0,
      drawCount: 0,
      streak: 0,
      lastLogin: '',
      role: 'user'
    };

    const isJoinerX = Math.random() > 0.5;
    const pX = isJoinerX ? joinerProfile : creatorUser;
    const pO = isJoinerX ? creatorUser : joinerProfile;

    const newRoom: RoomState = {
      roomId,
      boardSize: ch.boardSize,
      betAmount: ch.betAmount,
      rule: ch.rule,
      doubleThree: ch.doubleThree,
      overline: ch.overline,
      blockTwo: ch.blockTwo,
      status: 'playing',
      playerX: {
        uid: pX.userId,
        displayName: pX.displayName,
        avatarUrl: pX.avatarUrl,
        elo: pX.elo,
        isConfirmed: true,
        isOnline: true
      },
      playerO: {
        uid: pO.userId,
        displayName: pO.displayName,
        avatarUrl: pO.avatarUrl,
        elo: pO.elo,
        isConfirmed: true,
        isOnline: true
      },
      turn: 'X',
      lastMoveAt: new Date().toISOString(),
      hostId: pX.userId,
      createdAt: new Date().toISOString()
    };

    localRooms[roomId] = newRoom;
    localMoves[roomId] = [];
    localChallenges[chIdx].status = 'accepted';
    localChallenges[chIdx].roomId = roomId;

    triggerChallenges();
    triggerActiveRooms(joinerProfile.userId);
    triggerRoom(roomId);
    triggerRoomMoves(roomId);

    return roomId;
  }

  const path = `challenges/${challengeId}`;
  try {
    const snap = await getDoc(doc(db, 'challenges', challengeId));
    if (!snap.exists()) throw new Error('Thử thách không tồn tại.');
    const ch = snap.data() as ChallengeEntry;

    if (ch.creatorId === joinerProfile.userId) {
      throw new Error('Bạn không thể thích thách chính mình.');
    }

    if (joinerProfile.gold < ch.betAmount) {
      throw new Error('Bạn không đủ vàng để tham gia thử thách này.');
    }

    const roomId = `room_${ch.id}`;
    
    const creatorUser: UserProfile = {
      userId: ch.creatorId,
      displayName: ch.creatorName,
      avatarUrl: ch.creatorAvatar,
      elo: ch.creatorElo,
      rank: 'Bronze',
      gold: 0,
      winCount: 0,
      lossCount: 0,
      drawCount: 0,
      streak: 0,
      lastLogin: '',
      role: 'user'
    };

    await initiateMultiplayerRoom(roomId, creatorUser, joinerProfile, {
      boardSize: ch.boardSize,
      betAmount: ch.betAmount,
      rule: ch.rule,
      doubleThree: ch.doubleThree,
      overline: ch.overline,
      blockTwo: ch.blockTwo
    });

    await updateDoc(doc(db, 'challenges', challengeId), {
      status: 'accepted',
      roomId
    });

    return roomId;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

// ----------------------------------------
// ADMIN PANEL OPERATIONS
// ----------------------------------------

export async function adminFetchAllUsers(): Promise<UserProfile[]> {
  if (isLocalModeRunning()) {
    return getMockLeaderboard();
  }
  const path = 'users';
  try {
    const list: UserProfile[] = [];
    const querySnapshot = await getDocs(collection(db, 'users'));
    querySnapshot.forEach((doc) => {
      list.push(doc.data() as UserProfile);
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminToggleUserBan(userId: string, isBanned: boolean): Promise<void> {
  if (isLocalModeRunning()) {
    return;
  }
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), { isBanned });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminModifyUserGold(userId: string, gold: number): Promise<void> {
  if (isLocalModeRunning()) {
    await updateUserProfile(userId, { gold });
    return;
  }
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), { gold });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminFetchAllRooms(): Promise<RoomState[]> {
  if (isLocalModeRunning()) {
    return Object.values(localRooms);
  }
  const path = 'rooms';
  try {
    const list: RoomState[] = [];
    const querySnapshot = await getDocs(collection(db, 'rooms'));
    querySnapshot.forEach((docSnap) => {
      list.push(docSnap.data() as RoomState);
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
