import React, { useState, useEffect } from 'react';
import { UserProfile } from '../types';
import { updateUserProfile } from '../lib/gameService';
import { Award, Zap } from 'lucide-react';

interface MissionsSectionProps {
  profile: UserProfile | null;
  onRefreshProfile: () => void;
  matchesPlayedToday: number;
  matchesWonToday: number;
}

export default function MissionsSection({
  profile,
  onRefreshProfile,
  matchesPlayedToday,
  matchesWonToday
}: MissionsSectionProps) {
  const [mission1Claimed, setMission1Claimed] = useState(false);
  const [mission2Claimed, setMission2Claimed] = useState(false);

  // Sync claimed states from localStorage so persistence works beautifully
  useEffect(() => {
    if (profile) {
      const m1Key = `m1_claimed_${profile.userId}`;
      const m2Key = `m2_claimed_${profile.userId}`;
      setMission1Claimed(localStorage.getItem(m1Key) === 'true');
      setMission2Claimed(localStorage.getItem(m2Key) === 'true');
    }
  }, [profile]);

  if (!profile) return null;

  // Mission 1: Chơi 5 trận (Offline HOẶC Online)
  const m1Target = 5;
  const m1Current = Math.min(matchesPlayedToday, m1Target);
  const m1Completed = m1Current >= m1Target;

  // Mission 2: Thắng 3 trận (Offline HOẶC Online)
  const m2Target = 3;
  const m2Current = Math.min(matchesWonToday, m2Target);
  const m2Completed = m2Current >= m2Target;

  const handleClaim = async (missionId: 1 | 2, rewardAmount: number) => {
    try {
      const updatedGold = profile.gold + rewardAmount;
      await updateUserProfile(profile.userId, { gold: updatedGold });
      
      const mKey = `m${missionId}_claimed_${profile.userId}`;
      localStorage.setItem(mKey, 'true');
      if (missionId === 1) setMission1Claimed(true);
      if (missionId === 2) setMission2Claimed(true);
      
      onRefreshProfile();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="p-5 border-t border-[#1a1a1a]" id="missions_section">
      <h2 className="text-[11px] uppercase tracking-[0.2em] text-[#555] font-black mb-4 flex items-center justify-between">
        Nhiệm Vụ Hàng Ngày 
        <Zap className="w-3.5 h-3.5 text-[#D4AF37] animate-pulse" />
      </h2>
      <div className="space-y-4">
        {/* Mission 1: Play 5 games */}
        <div className="bg-[#0b0b0b] border border-[#1a1a1a] p-3 rounded-lg relative overflow-hidden transition-all hover:border-[#262626]">
          <div className="flex justify-between items-start text-[10px] mb-2">
            <div>
              <span className="text-[#fff] font-bold block">Tập Sự Caro</span>
              <span className="text-[#777] text-[9px]">Chơi đủ 5 trận hôm nay (+800 G)</span>
            </div>
            
            {mission1Claimed ? (
              <span className="text-gray-500 font-extrabold uppercase text-[9px] bg-gray-900 border border-gray-800/55 px-1.5 py-0.5 rounded">Đã nhận</span>
            ) : m1Completed ? (
              <button
                onClick={() => handleClaim(1, 800)}
                className="text-black bg-gradient-to-r from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 font-black uppercase text-[9px] px-2 py-0.5 rounded shadow-[0_0_8px_rgba(52,211,153,0.3)] animate-bounce active:scale-95"
              >
                NHẬN THƯỞNG
              </button>
            ) : (
              <span className="text-[#D4AF37] font-mono">{m1Current}/{m1Target}</span>
            )}
          </div>
          <div className="w-full h-1 bg-[#1a1a1a] rounded-full overflow-hidden">
            <div 
              className="bg-[#D4AF37] h-full transition-all duration-500" 
              style={{ width: `${(m1Current / m1Target) * 100}%` }}
            ></div>
          </div>
        </div>

        {/* Mission 2: Win 3 matches */}
        <div className="bg-[#0b0b0b] border border-[#1a1a1a] p-3 rounded-lg relative overflow-hidden transition-all hover:border-[#262626]">
          <div className="flex justify-between items-start text-[10px] mb-2">
            <div>
              <span className="text-[#fff] font-bold block">Độc Cô Cầu Bại</span>
              <span className="text-[#777] text-[9px]">Thắng 3 trận bất kỳ (+1,500 G)</span>
            </div>
            
            {mission2Claimed ? (
              <span className="text-gray-500 font-extrabold uppercase text-[9px] bg-gray-900 border border-gray-800/55 px-1.5 py-0.5 rounded">Đã nhận</span>
            ) : m2Completed ? (
              <button
                onClick={() => handleClaim(2, 1500)}
                className="text-black bg-gradient-to-r from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 font-black uppercase text-[9px] px-2 py-0.5 rounded shadow-[0_0_8px_rgba(52,211,153,0.3)] animate-bounce active:scale-95"
              >
                NHẬN THƯỞNG
              </button>
            ) : (
              <span className="text-[#D4AF37] font-mono">{m2Current}/{m2Target}</span>
            )}
          </div>
          <div className="w-full h-1 bg-[#1a1a1a] rounded-full overflow-hidden">
            <div 
              className="bg-emerald-400 h-full transition-all duration-500" 
              style={{ width: `${(m2Current / m2Target) * 100}%` }}
            ></div>
          </div>
        </div>

        {/* Free gift description */}
        <div className="text-[10px] text-gray-500 leading-normal bg-black/40 border border-[#131313] p-2.5 rounded flex items-center gap-2">
          <Award className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span>Thành tích của bạn được hệ thống tự động ghi nhận trực tiếp theo thời gian thực (Realtime).</span>
        </div>
      </div>
    </div>
  );
}
