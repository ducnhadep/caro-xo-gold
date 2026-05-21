import React, { useState, useEffect, useRef } from 'react';
import { UserProfile, GlobalChatMessage, ChallengeEntry } from '../types';
import {
  sendGlobalChatMessage,
  listenToGlobalChat,
  createChallenge,
  cancelChallenge,
  listenToActiveChallenges,
  acceptUserChallenge
} from '../lib/gameService';
import { Send, Swords, Ban, Coins, Trash2, ShieldAlert } from 'lucide-react';

interface GlobalChatSectionProps {
  profile: UserProfile | null;
  onRefreshProfile: () => void;
  onOpenOnlineRoom: (roomId: string) => void;
}

export default function GlobalChatSection({
  profile,
  onRefreshProfile,
  onOpenOnlineRoom
}: GlobalChatSectionProps) {
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [challenges, setChallenges] = useState<ChallengeEntry[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);

  // Sync World Chat Snapshots
  useEffect(() => {
    const unsub = listenToGlobalChat((msgs) => {
      setMessages(msgs);
      setTimeout(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      }, 100);
    });
    return () => unsub();
  }, []);

  // Sync Active horizontal challenges
  useEffect(() => {
    const unsubChall = listenToActiveChallenges((list) => {
      setChallenges(list);
    });
    return () => unsubChall();
  }, []);

  // Handle send World message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !profile || isSubmitting) return;

    if (profile.isMuted) {
      alert("Tài khoản của bạn đã bị quản trị viên CẤM CHAT (Mute) vì vi phạm tiêu chuẩn!");
      return;
    }

    setIsSubmitting(true);
    try {
      await sendGlobalChatMessage(profile.userId, profile, inputText);
      setInputText('');
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Create quick challenge offer
  const handleCreateChallenge = async () => {
    if (!profile) return;
    const bet = 1000; // default wager for fast matching
    if (profile.gold < bet) {
      alert('Số vàng của bạn không đủ để giao ước thách đấu (vàng tối thiểu 1,000)!');
      return;
    }

    try {
      await createChallenge(profile, {
        boardSize: 15,
        betAmount: bet,
        rule: 'standard',
        doubleThree: true,
        overline: false,
        blockTwo: true
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeclineMyChallenge = async (chId: string) => {
    await cancelChallenge(chId);
  };

  // Join quick challenge
  const handleAcceptChallenge = async (ch: ChallengeEntry) => {
    if (!profile) return;
    if (profile.userId === ch.creatorId) return;

    try {
      const activeRoomId = await acceptUserChallenge(ch.id, profile);
      onOpenOnlineRoom(activeRoomId);
      onRefreshProfile();
    } catch (err: any) {
      alert(err.message || 'Lỗi nhận thử thách.');
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#080808] border-r border-[#1a1a1a] font-sans" id="community_sidebar">
      
      {/* Horizontals: Thách Đấu Nhanh list */}
      <div className="p-4 border-b border-[#1a1a1a]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[10px] uppercase tracking-[0.2em] text-[#555] font-black flex items-center gap-1">
            <Swords className="w-3.5 h-3.5 text-[#D4AF37]" /> Thách Đấu Nhanh
          </h2>
          <button
            onClick={handleCreateChallenge}
            className="text-[9px] bg-red-950/60 hover:bg-[#D4AF37] hover:text-black font-extrabold text-[#D4AF37] uppercase px-2 py-0.5 border border-[#D4AF37]/20 rounded scale-90 transition-all cursor-pointer"
          >
            + ĐƯA KÈO
          </button>
        </div>

        {challenges.length === 0 ? (
          <p className="text-[10px] text-gray-500 font-mono italic leading-relaxed py-1">Hiện không có kèo đấu rảnh. Hãy bấm Đưa Kèo để ghim thách ngay!</p>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-zinc-800 scroll-smooth">
            {challenges.map((ch) => {
              const isMine = ch.creatorId === profile?.userId;
              
              return (
                <div 
                  key={ch.id} 
                  className="bg-[#111] border border-[#222] rounded-lg p-2.5 min-w-[155px] max-w-[155px] text-xs flex flex-col justify-between shrink-0 relative overflow-hidden group hover:border-[#D4AF37]/50 transition-all"
                >
                  <div className="flex justify-between items-start">
                    <span className="text-[9px] text-[#777] font-mono leading-none">Map {ch.boardSize}x{ch.boardSize}</span>
                    <span className="text-[9px] font-bold text-[#D4AF37] flex items-center gap-0.5 leading-none font-mono">
                      <Coins className="w-2.5 h-2.5" />
                      {ch.betAmount.toLocaleString()}
                    </span>
                  </div>

                  <span className="text-[10.5px] font-black text-white mt-1.5 truncate block">{ch.creatorName}</span>
                  
                  {isMine ? (
                    <button
                      onClick={() => handleDeclineMyChallenge(ch.id)}
                      className="mt-2 text-center text-[9px] font-bold uppercase py-1 text-red-400 bg-red-950/10 border border-red-900/30 rounded cursor-pointer hover:bg-red-950/40"
                    >
                      Hủy Kèo ✕
                    </button>
                  ) : (
                    <button
                      onClick={() => handleAcceptAcceptance(ch)}
                      className="mt-2 text-center text-[9px] font-extrabold uppercase py-1 text-[#D4AF37] bg-[#D4AF37]/5 border border-[#D4AF37]/20 rounded cursor-pointer hover:bg-[#D4AF37] hover:text-black transition-all"
                    >
                      BẮT KÈO ĐẤU
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Vertical: Global chat feeds */}
      <div className="flex-1 flex flex-col p-4 overflow-hidden relative">
        <h2 className="text-[10px] uppercase tracking-[0.2em] text-[#555] font-black mb-3">Kênh Thế Giới</h2>
        
        {/* Messages List Area */}
        <div 
          ref={scrollRef}
          className="flex-1 text-[11px] space-y-3 overflow-y-auto pr-1 select-text scrollbar-thin scrollbar-thumb-[#111] max-h-[350px]"
        >
          {messages.map((m) => {
            const isMine = m.userId === profile?.userId;
            
            return (
              <div key={m.id} className="transition-all animate-fade-in text-gray-300">
                <span className="text-[9px] text-gray-500 font-mono block mb-0.5">
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <p className="leading-relaxed">
                  <span className={`font-black ${isMine ? 'text-cyan-400' : 'text-[#D4AF37]'} cursor-pointer hover:underline mr-1`}>
                    [{m.rank}] {m.displayName}:
                  </span>
                  <span className="break-words">{m.message}</span>
                </p>
              </div>
            );
          })}
        </div>

        {/* Input Text box */}
        {profile && (
          <form onSubmit={handleSendMessage} className="mt-4 relative flex items-center gap-1.5 shrink-0">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={profile.isMuted ? "Bạn đã bị cấm chat..." : "Đàm thoại thế giới..."}
              disabled={profile.isMuted || isSubmitting}
              className="flex-1 bg-[#111] border border-[#222] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#D4AF37]/50 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isSubmitting || !inputText.trim() || profile.isMuted}
              className="p-2.5 bg-[#D4AF37] hover:bg-[#b08e24] disabled:opacity-30 text-black font-bold rounded-md hover:scale-95 transition-all text-xs"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>

    </div>
  );

  function handleAcceptAcceptance(ch: ChallengeEntry) {
    handleAcceptChallenge(ch);
  }
}
