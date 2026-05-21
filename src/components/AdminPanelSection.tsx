import React, { useState, useEffect } from 'react';
import { UserProfile, RoomState } from '../types';
import {
  adminFetchAllUsers,
  adminToggleUserBan,
  adminModifyUserGold,
  adminFetchAllRooms,
  updateUserProfile
} from '../lib/gameService';
import { Shield, Users, Trophy, Coins, Ban, Eye, RefreshCw, VolumeX } from 'lucide-react';

interface AdminPanelSectionProps {
  onClose: () => void;
  currentUserProfile: UserProfile | null;
  onRefreshProfile: () => void;
}

export default function AdminPanelSection({ onClose, currentUserProfile, onRefreshProfile }: AdminPanelSectionProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [rooms, setRooms] = useState<RoomState[]>([]);
  const [activeTab, setActiveTab] = useState<'users' | 'rooms' | 'analytics'>('users');
  const [isLoading, setIsLoading] = useState(false);

  // Load Admin metrics
  const loadAdminMetrics = async () => {
    setIsLoading(true);
    try {
      const allUsers = await adminFetchAllUsers() || [];
      const allRooms = await adminFetchAllRooms() || [];
      setUsers(allUsers);
      setRooms(allRooms);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAdminMetrics();
  }, []);

  const handleBanToggle = async (userId: string, isBanned: boolean) => {
    try {
      await adminToggleUserBan(userId, !isBanned);
      loadAdminMetrics();
      if (userId === currentUserProfile?.userId) {
        onRefreshProfile();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleMuteToggle = async (user: UserProfile) => {
    try {
      const isMutedCurrently = !!user.isMuted;
      await updateUserProfile(user.userId, { isMuted: !isMutedCurrently });
      loadAdminMetrics();
      if (user.userId === currentUserProfile?.userId) {
        onRefreshProfile();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleGrantGold = async (userId: string, currentGold: number) => {
    const grant = 25000; // grant 25,000 Gold directly inside admin panel!
    try {
      await adminModifyUserGold(userId, currentGold + grant);
      loadAdminMetrics();
      if (userId === currentUserProfile?.userId) {
        onRefreshProfile();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Calculations for simulated analytics panel
  const totalElo = users.reduce((sum, u) => sum + u.elo, 0);
  const avgElo = users.length ? Math.round(totalElo / users.length) : 1000;
  const totalGoldVault = users.reduce((sum, u) => sum + u.gold, 0);
  const bannedCount = users.filter(u => u.isBanned).length;

  return (
    <div className="fixed inset-0 z-50 bg-[#050505] text-[#e0e0e0] flex flex-col font-sans overflow-hidden animate-fade-in" id="admin_control_panel">
      
      {/* HEADER SECTION */}
      <header className="h-16 border-b border-[#2a2a2a] bg-[#0a0a0a] flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-red-950/40 flex items-center justify-center border border-red-800/40 text-red-500 animate-pulse">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white font-display">CARO XO GOLD // HỆ THỐNG QUẢN TRỊ ADMIN</h1>
            <p className="text-[10px] text-gray-500 font-mono">Bảo vệ tính công bằng, chống farm elo và chống bot cheat</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={loadAdminMetrics}
            className="p-2 border border-[#222] hover:bg-white/5 rounded text-gray-400"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-white text-black font-extrabold text-[11px] rounded tracking-widest hover:bg-gray-200 uppercase"
          >
            Đóng Admin ✕
          </button>
        </div>
      </header>

      {/* ADMIN TABS STRAP */}
      <div className="flex bg-[#080808] border-b border-[#1a1a1a] px-6 shrink-0">
        {(['users', 'rooms', 'analytics'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`py-4 px-6 text-xs font-black uppercase tracking-widest border-b-2 transition-all ${
              activeTab === tab
                ? 'border-[#D4AF37] text-white bg-[#D4AF37]/5'
                : 'border-transparent text-gray-500 hover:text-white'
            }`}
          >
            {tab === 'users' ? 'Kỳ Thủ (Users)' : tab === 'rooms' ? 'Bàn Cờ Sống (Realtime Rooms)' : 'Phân Tích (Analytics)'}
          </button>
        ))}
      </div>

      {/* DASHBOARD BODY CONTAINER */}
      <main className="flex-1 overflow-y-auto p-6 md:p-8">
        {isLoading && (
          <div className="text-center text-xs text-gray-500 py-20 font-mono">
            Đang kéo tải tệp dữ liệu máy chủ Caro Gold...
          </div>
        )}

        {!isLoading && activeTab === 'users' && (
          <div className="bg-[#0a0a0a] border border-[#222] rounded-xl overflow-hidden shadow-lg animate-fade-in">
            <div className="flex justify-between items-center p-4 border-b border-[#222] bg-[#111]">
              <span className="text-xs font-bold text-white uppercase tracking-wider">Danh Sách Kỳ Thủ Đăng Ký ({users.length})</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#050505] text-[#555] uppercase font-bold tracking-wider font-mono border-b border-[#222]">
                    <th className="p-4">Kỳ Thủ</th>
                    <th className="p-4">ID</th>
                    <th className="p-4 text-center">Elo / Rank</th>
                    <th className="p-4 text-center">Số Trận Thắng/Thua</th>
                    <th className="p-4 text-center">Gold Vàng</th>
                    <th className="p-4 text-right">Thao Tác Quản Trị</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222]">
                  {users.map((u) => (
                    <tr key={u.userId} className="hover:bg-[#0c0c0c] transition-colors">
                      <td className="p-4">
                        <div className="flex items-center gap-2.5">
                          <img src={u.avatarUrl} alt="Avatar" className="w-8 h-8 rounded-full border border-[#222]" />
                          <div>
                            <span className="font-bold text-white block">{u.displayName}</span>
                            <span className="text-[10px] text-gray-500">{u.role === 'admin' ? '⭐ Quản Trị Viên' : 'Kỳ Thủ'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 font-mono text-[10px] text-gray-500">
                        {u.userId}
                      </td>
                      <td className="p-4 text-center">
                        <span className="bg-[#111] border border-[#222] text-[#D4AF37] font-bold font-mono px-2 py-1 rounded">
                          {u.elo} ELO ({u.rank})
                        </span>
                      </td>
                      <td className="p-4 text-center font-mono text-gray-400">
                        Thắng: {u.winCount} | Thua: {u.lossCount}
                      </td>
                      <td className="p-4 text-center text-[#D4AF37] font-black font-mono">
                        {u.gold.toLocaleString()} G
                      </td>
                      <td className="p-4 text-right space-x-1.5">
                        <button
                          onClick={() => handleMuteToggle(u)}
                          className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all border ${
                            u.isMuted
                              ? 'bg-emerald-950/20 text-emerald-400 border-emerald-800/30'
                              : 'bg-yellow-950/20 text-yellow-500 border-yellow-800/30 hover:bg-yellow-900/40'
                          }`}
                        >
                          <VolumeX className="w-3.5 h-3.5 inline mr-1" />
                          {u.isMuted ? 'Mở Chat' : 'Cấm Chat'}
                        </button>
                        <button
                          onClick={() => handleGrantGold(u.userId, u.gold)}
                          className="px-3 py-1.5 bg-[#D4AF37]/10 hover:bg-[#D4AF37] hover:text-black rounded text-[10px] uppercase font-black text-[#D4AF37] tracking-wider border border-[#D4AF37]/20 transition-all"
                        >
                          +25K Gold
                        </button>
                        <button
                          onClick={() => handleBanToggle(u.userId, !!u.isBanned)}
                          className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all border ${
                            u.isBanned
                              ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800/40'
                              : 'bg-red-950/40 text-red-400 border-red-800/40 hover:bg-red-900/60'
                          }`}
                        >
                          <Ban className="w-3.5 h-3.5 inline mr-1" />
                          {u.isBanned ? 'Gỡ Ban' : 'Cấm Chơi'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!isLoading && activeTab === 'rooms' && (
          <div className="bg-[#0a0a0a] border border-[#222] rounded-xl overflow-hidden shadow-lg animate-fade-in p-6">
            <h3 className="text-xs font-bold text-white uppercase mb-4 tracking-wider">Trận Đấu Đang Diễn Ra Hợp Lệ ({rooms.length})</h3>
            {rooms.length === 0 ? (
              <p className="text-xs text-gray-500 font-mono italic">Hiện tại không có phòng chơi PvP realtime nào trực tuyến.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {rooms.map((r) => (
                  <div key={r.roomId} className="bg-[#111] p-4 rounded-lg border border-[#222] flex justify-between items-center group">
                    <div>
                      <span className="text-[9px] font-bold text-emerald-400 font-mono flex items-center gap-1 uppercase mb-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span> Room Active
                      </span>
                      <p className="text-xs font-bold text-white">{r.playerX.displayName} vs {r.playerO?.displayName || 'Khách'}</p>
                      <p className="text-[10px] text-gray-500 font-mono mt-0.5">Đặt cược: {r.betAmount.toLocaleString()} G | Bản đồ: {r.boardSize}x{r.boardSize}</p>
                    </div>

                    <span className="text-[10px] bg-red-950/40 text-red-400 border border-red-800/20 px-2 py-0.5 rounded font-mono uppercase">
                      Chi Tiết: {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!isLoading && activeTab === 'analytics' && (
          <div className="space-y-6 animate-fade-in">
            {/* Bento charts metadata */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#0a0a0a] border border-[#222] p-5 rounded-xl">
                <Users className="w-5 h-5 text-indigo-400 mb-2" />
                <span className="text-[10px] uppercase text-gray-500 block font-bold">Tổng Kỳ Thủ Đăng Ký</span>
                <span className="text-xl font-black text-white font-mono leading-none mt-1 block">{users.length}</span>
              </div>

              <div className="bg-[#0a0a0a] border border-[#222] p-5 rounded-xl">
                <Trophy className="w-5 h-5 text-[#D4AF37] mb-2" />
                <span className="text-[10px] uppercase text-gray-500 block font-bold">Điểm Nhóm Elo Trung Bình</span>
                <span className="text-xl font-black text-[#D4AF37] font-mono leading-none mt-1 block">{avgElo}</span>
              </div>

              <div className="bg-[#0a0a0a] border border-[#222] p-5 rounded-xl">
                <Coins className="w-5 h-5 text-emerald-400 mb-2" />
                <span className="text-[10px] uppercase text-gray-500 block font-bold">Tổng Lượng Vàng Lưu Hành</span>
                <span className="text-xl font-black text-emerald-400 font-mono leading-none mt-1 block">{totalGoldVault.toLocaleString()} G</span>
              </div>

              <div className="bg-[#0a0a0a] border border-[#222] p-5 rounded-xl">
                <Ban className="w-5 h-5 text-red-500 mb-2" />
                <span className="text-[10px] uppercase text-gray-500 block font-bold">Tài Khoản Đang Bị Ban</span>
                <span className="text-xl font-black text-red-500 font-mono leading-none mt-1 block">{bannedCount}</span>
              </div>
            </div>

            {/* Anti cheat deep scan report */}
            <div className="bg-[#0a0a0a] border border-[#222] p-6 rounded-xl">
              <div className="flex items-center gap-2 mb-3">
                <Shield className="w-5 h-5 text-yellow-500" />
                <h4 className="text-xs font-black text-white uppercase tracking-wider">Hệ Thống Quét Chống Phát Hiện Cheat</h4>
              </div>
              <p className="text-xs text-gray-400 leading-normal mb-4">
                Anti-cheat phân tích các dấu hiệu bất thường gồm việc ra một nước cờ ngẫu nhiên nhanh bất thường (nhỏ hơn 100ms), hành vi spam kết nối sảnh đợi hoặc chuỗi từ chối trận đấu liên tục hơn 5 lần để farm ELO hoặc Gold.
              </p>

              <div className="bg-[#111] p-3 rounded border border-yellow-900/10 text-xs text-yellow-500 flex items-center justify-between font-mono">
                <span>🛡️ Deep Scan Engine trạng thái:</span>
                <span className="font-bold">ĐANG CHẠY CHỦ ĐỘNG (ENABLED)</span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
