export interface UserProfile {
  userId: string;
  displayName: string;
  avatarUrl: string;
  elo: number;
  rank: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Master';
  gold: number;
  winCount: number;
  lossCount: number;
  drawCount: number;
  streak: number;
  lastLogin: string;
  role: 'user' | 'admin';
  isBanned?: boolean;
  isMuted?: boolean;
}

export interface QueueEntry {
  userId: string;
  displayName: string;
  avatarUrl: string;
  elo: number;
  gold: number;
  boardSize: 3 | 9 | 15;
  rule: 'freestyle' | 'standard';
  doubleThree: boolean;
  overline: boolean;
  blockTwo: boolean;
  betAmount: number;
  joinedAt: string;
  ping: number;
}

export interface PlayerInfo {
  uid: string;
  displayName: string;
  avatarUrl: string;
  elo: number;
  isConfirmed: boolean;
  isOnline: boolean;
}

export interface RoomState {
  roomId: string;
  boardSize: 3 | 9 | 15;
  betAmount: number;
  rule: 'freestyle' | 'standard';
  doubleThree: boolean;
  overline: boolean;
  blockTwo: boolean;
  status: 'confirming' | 'playing' | 'finished' | 'abandoned' | 'timeout';
  playerX: PlayerInfo;
  playerO: PlayerInfo | null;
  turn: 'X' | 'O';
  lastMoveAt: string;
  winnerId?: string | null;
  winnerSide?: 'X' | 'O' | null;
  winningLine?: [number, number][];
  isDraw?: boolean;
  hostId: string;
  createdAt: string;
}

export interface MoveEntry {
  id?: string;
  moveIndex: number;
  r: number;
  c: number;
  player: 'X' | 'O';
  playedBy: string;
  createdAt: string;
}

export interface GlobalChatMessage {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string;
  rank: string;
  message: string;
  createdAt: string;
}

export interface ChallengeEntry {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorAvatar: string;
  creatorElo: number;
  boardSize: 3 | 9 | 15;
  betAmount: number;
  rule: 'freestyle' | 'standard';
  doubleThree: boolean;
  overline: boolean;
  blockTwo: boolean;
  status: 'waiting' | 'accepted' | 'cancelled';
  roomId?: string;
  createdAt: string;
}

export interface PresenceEntry {
  userId: string;
  status: 'online' | 'offline' | 'in_queue' | 'in_game';
  lastHeartbeat: string;
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  target: number;
  current: number;
  rewardGold: number;
  claimed: boolean;
}
