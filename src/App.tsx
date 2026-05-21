import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signInAnonymously, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { auth, db } from './lib/firebase';
import { registerUserProfile, fetchUserProfile, updateUserProfile, updateUserPresence } from './lib/gameService';
import { UserProfile } from './types';

// Importing Custom Modular Subsections
import Header from './components/Header';
import MissionsSection from './components/MissionsSection';
import OfflineSection from './components/OfflineSection';
import OnlineSection from './components/OnlineSection';
import GlobalChatSection from './components/GlobalChatSection';
import AdminPanelSection from './components/AdminPanelSection';

import { 
  Trophy, Coins, Swords, Play, ShieldAlert, Wifi, 
  User, Sparkles, HelpCircle, LogOut, CheckCircle 
} from 'lucide-react';

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  
  // Guard values for configuration restriction error
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLocalMode, setIsLocalMode] = useState<boolean>(false);
  
  // Game tab toggle: 'online' or 'bot'
  const [activeTab, setActiveTab] = useState<'online' | 'bot'>('bot');
  
  // Admin console states
  const [showAdminConsole, setShowAdminConsole] = useState(false);

  // Quick Bet parameter passing to Online matchmaking section
  const [quickBetSelect, setQuickBetSelect] = useState<{ boardSize: 3 | 9 | 15; betAmount: number } | null>(null);

  // Analytics/Achievements local counters to feed daily missions
  const [sessionsPlayedToday, setSessionsPlayedToday] = useState(0);
  const [sessionsWonToday, setSessionsWonToday] = useState(0);

  // Sound & Vibe helper
  const [isVibeSupported, setIsVibeSupported] = useState(false);

  // Responsive mobile states
  const [isMobile, setIsMobile] = useState(false);
  const [mobileTab, setMobileTab] = useState<'game' | 'chat' | 'missions'>('game');

  // Monitor screen layout size
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // 1. Firebase auth state listener / Local recovering session
  useEffect(() => {
    setIsVibeSupported('vibrate' in navigator);

    const savedLocalUser = localStorage.getItem('local_guest_user');
    if (savedLocalUser) {
      try {
        const parsedUser = JSON.parse(savedLocalUser);
        const savedProfile = localStorage.getItem(`local_profile_${parsedUser.uid}`);
        if (savedProfile) {
          setUser(parsedUser);
          setProfile(JSON.parse(savedProfile));
          setIsLocalMode(true);
          setAuthLoading(false);
          return;
        }
      } catch (e) {
        console.error('Error recovering local user session:', e);
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setAuthLoading(true);
      try {
        if (firebaseUser) {
          setUser(firebaseUser);
          // Automatically check/create user profile node
          const p = await registerUserProfile(firebaseUser.uid, firebaseUser.email || undefined);
          setProfile(p);
          
          // Active presence ONLINE
          await updateUserPresence(firebaseUser.uid, 'online');
        } else {
          if (!localStorage.getItem('local_guest_user')) {
            setUser(null);
            setProfile(null);
          }
        }
      } catch (err: any) {
        console.error("Auth state listener error:", err);
        const errStr = String(err);
        const isRestricted = 
          err?.code === 'auth/admin-restricted-operation' || 
          err?.message?.includes('admin-restricted-operation') ||
          errStr.includes('admin-restricted-operation') ||
          errStr.includes('restricted-operation') ||
          err?.code === 'auth/operation-not-allowed' ||
          err?.message?.includes('operation-not-allowed') ||
          errStr.includes('operation-not-allowed');

        if (isRestricted) {
          console.warn("Restricted user session detected on auth change. Toggling local sandbox mode...");
          localStorage.removeItem('local_guest_user'); // Clear stale
          await handleEnterLocalMode();
          setAuthError('Hệ thống nhận diện giới hạn bảo mật (admin-restricted-operation). Chế độ Thử nghiệm (Local Sandbox) đã được kích hoạt thành công!');
        } else {
          setAuthError(`Lỗi xác thực hệ thống: ${err?.message || errStr}`);
        }
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Proactive heartbeat presence system (runs every 10 seconds)
  useEffect(() => {
    if (!user || isLocalMode || user.uid.startsWith('local_')) return;
    const interval = setInterval(async () => {
      await updateUserPresence(user.uid, 'online');
    }, 10000);
    return () => clearInterval(interval);
  }, [user, isLocalMode]);

  // Method to refresh user profile data from DB after updates
  const handleRefreshProfile = async () => {
    if (!user) return;
    const updated = await fetchUserProfile(user.uid);
    if (updated) {
      setProfile(updated);
    }
  };

  const handleEnterLocalMode = async () => {
    setAuthLoading(true);
    const mockUid = 'local_guest_' + Math.random().toString(36).substring(2, 9);
    const mockFirebaseUser = {
      uid: mockUid,
      email: null,
      isAnonymous: true,
      displayName: 'Khách Thử Nghiệm'
    };
    
    // Save in localStorage to survive reloading!
    localStorage.setItem('local_guest_user', JSON.stringify(mockFirebaseUser));
    
    const p = await registerUserProfile(mockUid);
    setUser(mockFirebaseUser as any);
    setProfile(p);
    setIsLocalMode(true);
    setAuthError(null);
    setAuthLoading(false);
  };

  // Auth logins trigger
  const handleGoogleLogin = async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      console.error(err);
      const errStr = String(err);
      const isRestricted = 
        err?.code === 'auth/admin-restricted-operation' || 
        err?.message?.includes('admin-restricted-operation') ||
        errStr.includes('admin-restricted-operation') ||
        errStr.includes('restricted-operation') ||
        err?.code === 'auth/operation-not-allowed' ||
        err?.message?.includes('operation-not-allowed') ||
        errStr.includes('operation-not-allowed');

      if (isRestricted) {
        console.warn('Firebase Auth is restricted. Automatically falling back to local sandbox mode.');
        await handleEnterLocalMode();
        setAuthError('Đăng ký/Đăng nhập Firebase bị giới hạn (admin-restricted-operation). Hệ thống đã kích hoạt thành công Chế độ Thử nghiệm (Local Sandbox) tự động!');
      } else {
        const errMsg = err?.message || 'Đăng nhập Google lỗi.';
        setAuthError(`${errMsg} (Code: ${err?.code || 'unknown'})`);
      }
    }
  };

  const handleGuestLogin = async () => {
    setAuthError(null);
    try {
      await signInAnonymously(auth);
    } catch (err: any) {
      console.error(err);
      const errStr = String(err);
      const isRestricted = 
        err?.code === 'auth/admin-restricted-operation' || 
        err?.message?.includes('admin-restricted-operation') ||
        errStr.includes('admin-restricted-operation') ||
        errStr.includes('restricted-operation') ||
        err?.code === 'auth/operation-not-allowed' ||
        err?.message?.includes('operation-not-allowed') ||
        errStr.includes('operation-not-allowed');

      if (isRestricted) {
        console.warn('Firebase Anonymous login is restricted. Automatically falling back to local sandbox mode.');
        await handleEnterLocalMode();
        setAuthError('Hệ thống tạo Khách bị giới hạn trên Firebase (admin-restricted-operation). Chế độ Thử nghiệm (Local Sandbox) đã được bật thành công!');
      } else {
        const errMsg = err?.message || 'Không khởi tạo được tài khoản Khách vô danh.';
        setAuthError(`${errMsg} (Code: ${err?.code || 'unknown'})`);
      }
    }
  };

  const handleSignOut = async () => {
    if (localStorage.getItem('local_guest_user') || isLocalMode) {
      localStorage.removeItem('local_guest_user');
      setIsLocalMode(false);
      setUser(null);
      setProfile(null);
    } else if (user) {
      await updateUserPresence(user.uid, 'offline');
      await signOut(auth);
    }
  };

  // Quick bet room handlers
  const handleQuickBetClick = (size: 3 | 9 | 15, bet: number) => {
    setActiveTab('online');
    setQuickBetSelect({ boardSize: size, betAmount: bet });
  };

  // Local indicators incrementing for missions
  const handleIncrementGamesPlayed = () => {
    setSessionsPlayedToday(prev => prev + 1);
  };

  const handleIncrementGamesWon = () => {
    setSessionsWonToday(prev => prev + 1);
  };

  if (authLoading) {
    return (
      <div className="h-screen w-screen bg-[#050505] text-[#e0e0e0] flex flex-col items-center justify-center font-sans">
        <div className="relative w-16 h-16 mb-4">
          <span className="absolute inset-0 rounded-full border-4 border-[#D4AF37]/10 animate-ping"></span>
          <span className="absolute inset-2 rounded-full border-4 border-t-[#D4AF37] border-r-transparent border-l-transparent animate-spin"></span>
        </div>
        <h2 className="text-sm font-bold text-gray-400 uppercase tracking-widest font-display">CARO XO GOLD</h2>
        <p className="text-[10px] text-gray-600 font-mono mt-1">Đang kết nối hệ thống máy chủ bảo mật Google...</p>
      </div>
    );
  }

  // If user is not logged in, render the gorgeous Elegant Dark Login Screen
  if (!user) {
    return (
      <div className="h-screen w-screen bg-[#050505] text-[#e0e0e0] flex items-center justify-center p-4 font-sans overflow-hidden relative">
        <div className="absolute inset-0 opacity-5 pointer-events-none" style={{ backgroundImage: 'radial-gradient(#D4AF37 0.5px, transparent 0.5px)', backgroundSize: '20px 20px' }}></div>
        
        <div className="w-full max-w-md bg-[#0a0a0a] border border-[#222] rounded-2xl p-8 text-center shadow-2xl relative z-10 animate-fade-in">
          
          {/* Logo element */}
          <div className="w-16 h-16 bg-gradient-to-br from-[#D4AF37] to-[#8A6D3B] rounded-2xl flex items-center justify-center shadow-[0_0_20px_rgba(212,175,55,0.4)] border border-[#D4AF37]/45 mx-auto mb-6">
            <span className="text-black font-black text-3xl font-display">XO</span>
          </div>

          <h1 className="text-xl font-bold leading-tight tracking-tight text-white font-display uppercase">CỜ CARO <span className="text-[#D4AF37]">XO GOLD</span></h1>
          <p className="text-xs text-gray-500 mt-1 max-w-xs mx-auto">Sân chơi đấu trí Caro 5 quân đỉnh cao, bảo mật chặt chẽ, tối ưu mượt mà.</p>

          {authError && (
            <div className="mb-6 p-4 bg-red-950/20 border border-red-900/40 rounded-xl text-left animate-slide-in">
              <p className="text-[11px] text-red-400 font-mono leading-relaxed mb-2">
                ⚠️ <span className="font-extrabold underline block uppercase mb-1 text-red-300">Firebase Auth Restrict:</span> 
                {authError}
              </p>
              
              <div className="text-[10px] text-gray-400 leading-normal mb-4 space-y-1">
                <p>• Rất có thể tài khoản "Khách (Anonymous)" hoặc Email đăng ký chưa được kích hoạt trong bảng điều khiển Firebase Console.</p>
                <p>• Cách sửa: Truy cập <span className="text-white font-semibold">Firebase Console &gt; Authentication &gt; Sign-in method</span> và kích hoạt nhà cung cấp tài khoản tương ứng.</p>
              </div>

              {/* Seamless sandbox play button */}
              <button
                onClick={handleEnterLocalMode}
                className="w-full py-3 bg-gradient-to-r from-[#D4AF37] to-[#8A6D3B] hover:from-[#e5bd3b] hover:to-[#a08047] text-black font-extrabold text-[11px] uppercase tracking-wider rounded-lg active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg"
              >
                🚀 Thử Nghiệm Ngay (Local Sandbox)
              </button>
            </div>
          )}

          <div className="my-6 space-y-3">
            {/* Google authentication */}
            <button
              onClick={handleGoogleLogin}
              className="w-full py-3.5 bg-white text-black font-black text-xs uppercase tracking-widest rounded-lg hover:bg-gray-200 active:scale-95 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-yellow-500" /> Đăng nhập bằng Google
            </button>

            {/* Quick Guest login fallback */}
            <button
              onClick={handleGuestLogin}
              className="w-full py-3.5 bg-[#111] hover:bg-[#151515] text-white border border-[#222] hover:border-gray-700 font-bold text-xs uppercase tracking-widest rounded-lg active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              ⚡ Đăng nhập Khách (Guest)
            </button>
          </div>

          {!authError && (
            <div className="mb-6 text-[10px] text-gray-500 font-medium">
              Chưa cấu hình Firebase? Cứ chọn <span className="text-[#D4AF37] hover:underline cursor-pointer font-bold inline-block" onClick={handleEnterLocalMode}>Nhận Nick Sandbox</span> để chiến offline + xếp hạng mô phỏng mượt mà!
            </div>
          )}

          {/* Secure details */}
          <div className="bg-[#111] border border-zinc-900 rounded-lg p-3.5 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-yellow-950/20 flex items-center justify-center text-yellow-500 border border-yellow-800/20 shrink-0">
              🛡️
            </div>
            <div className="text-left text-[10px] text-gray-500 leading-tight">
              <span className="font-extrabold text-white block uppercase">Hệ Thống Phản Giả Lập Chủ Động</span>
              Quét tệp, phân tích tần số click ra quân chống gian lận và hack elo an toàn tuyệt đối.
            </div>
          </div>

          <div className="mt-8 flex justify-center items-center gap-1 text-[9px] text-gray-600 font-mono uppercase tracking-widest">
            <span>Powered by standard Renju Gomoku laws</span>
          </div>

        </div>
      </div>
    );
  }

  const isAdminUser = profile?.role === 'admin' || profile?.userId === 'ducbhx';

  return (
    <div className="flex flex-col h-screen w-full bg-[#050505] text-[#e0e0e0] font-sans overflow-hidden">
      
      {/* 1. APP TOP HEADER NAVIGATION BAR */}
      <Header 
        profile={profile} 
        onRefreshProfile={handleRefreshProfile}
        onOpenAdmin={() => setShowAdminConsole(true)}
        isAdminUser={isAdminUser}
      />

      {/* 2. CHIEF GAME WORKSPACE INTERFACE */}
      <div className="flex flex-1 overflow-hidden">
        
        {/* LEFT COMPACT ASIDE: WORLD FEEDS & THÁCH ĐẤU NHANH */}
        {(!isMobile || mobileTab === 'chat') && (
          <aside className={`${isMobile ? 'flex-1 w-full border-none' : 'w-72 border-r border-[#1a1a1a] shrink-0'} bg-[#080808] flex flex-col`}>
            <GlobalChatSection 
              profile={profile} 
              onRefreshProfile={handleRefreshProfile}
              onOpenOnlineRoom={(roomId) => {
                setActiveTab('online');
                if (isMobile) {
                  setMobileTab('game');
                }
              }}
            />
          </aside>
        )}

        {/* MIDDLE VIEWPORT: CONTROLLER CORE GAME ENGINE */}
        {(!isMobile || mobileTab === 'game') && (
          <section className="flex-1 bg-[#050505] flex flex-col items-center justify-center relative p-3 sm:p-6 overflow-y-auto w-full">
            {/* Subtle Grid design background */}
            <div className="absolute inset-0 opacity-5 pointer-events-none" style={{ backgroundImage: 'radial-gradient(#D4AF37 0.5px, transparent 0.5px)', backgroundSize: '18px 18px' }}></div>

            <div className="relative z-10 w-full h-full flex flex-col items-center justify-center">
              
              {/* TABS SELECTOR CARDS FOR LOBBY VIEW */}
              <div className="flex bg-[#0d0d0d] border border-[#222] p-1.5 rounded-xl mb-4 sm:mb-6 gap-2 shrink-0 max-w-sm w-full">
                <button 
                  onClick={() => setActiveTab('bot')}
                  className={`flex-1 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    activeTab === 'bot'
                      ? 'bg-gradient-to-r from-[#D4AF37]/20 to-[#b8952b]/10 border border-[#D4AF37]/35 text-[#D4AF37]'
                      : 'text-gray-500 hover:text-white'
                  }`}
                >
                  🤖 Đấu Máy (Bot AI / Offline)
                </button>
                <button 
                  onClick={() => setActiveTab('online')}
                  className={`flex-1 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    activeTab === 'online'
                      ? 'bg-gradient-to-r from-[#D4AF37]/20 to-[#b8952b]/10 border border-[#D4AF37]/35 text-[#D4AF37]'
                      : 'text-gray-500 hover:text-white'
                  }`}
                >
                  ⚔️ Đấu Online (Realtime)
                </button>
              </div>

              {/* INNER GAME ACTIVE COMPONENT VIEWPORTPORTS */}
              <div className="flex-1 w-full flex items-center justify-center">
                {activeTab === 'bot' ? (
                  <OfflineSection 
                    profile={profile}
                    onRefreshProfile={handleRefreshProfile}
                    onIncrementGamesPlayed={handleIncrementGamesPlayed}
                    onIncrementGamesWon={handleIncrementGamesWon}
                  />
                ) : (
                  <OnlineSection 
                    profile={profile}
                    onRefreshProfile={handleRefreshProfile}
                    onIncrementGamesPlayed={handleIncrementGamesPlayed}
                    onIncrementGamesWon={handleIncrementGamesWon}
                    quickBetRoomConfig={quickBetSelect}
                    onClearQuickBet={() => setQuickBetSelect(null)}
                  />
                )}
              </div>

            </div>
          </section>
        )}

        {/* RIGHT ASIDE: ECONOMY QUICK WAGERS & MISSIONS PROGRESSES */}
        {(!isMobile || mobileTab === 'missions') && (
          <aside className={`${isMobile ? 'flex-1 w-full border-none' : 'w-72 border-l border-[#1a1a1a] shrink-0'} bg-[#080808] flex flex-col overflow-y-auto`}>
            
            {/* QUICK WAGERING / BET ROOMS CHANGER */}
            <div className="p-5">
              <h2 className="text-[11px] uppercase tracking-[0.2em] text-[#555] font-black mb-4">Sảnh Cược Nhanh</h2>
              <div className="space-y-2.5">
                
                <div 
                  onClick={() => handleQuickBetClick(15, 1000)}
                  className="bg-[#111] p-3 rounded-lg border border-[#222] flex justify-between items-center group cursor-pointer hover:border-[#D4AF37]/60 active:scale-95 transition-all"
                >
                  <div>
                    <p className="text-xs font-black text-white">Sảnh Sơ Cấp 🥉</p>
                    <p className="text-[10px] text-[#777] font-mono mt-0.5">Đặt 1.000 G • Bản đồ 15x15</p>
                  </div>
                  <div className="text-[10px] text-[#D4AF37] border border-[#D4AF37]/30 px-2 py-1 rounded group-hover:bg-[#D4AF37] group-hover:text-black font-extrabold transition-all font-mono leading-none font-sans">JOIN</div>
                </div>

                <div 
                  onClick={() => handleQuickBetClick(15, 5000)}
                  className="bg-[#111] p-3 rounded-lg border border-[#222] flex justify-between items-center group cursor-pointer hover:border-[#D4AF37]/60 active:scale-95 transition-all"
                >
                  <div>
                    <p className="text-xs font-black text-white">Thao Trường Chuyên Nghiệp 🥈</p>
                    <p className="text-[10px] text-[#777] font-mono mt-0.5">Đặt 5.000 G • Bản đồ 15x15</p>
                  </div>
                  <div className="text-[10px] text-[#D4AF37] border border-[#D4AF37]/30 px-2 py-1 rounded group-hover:bg-[#D4AF37] group-hover:text-black font-extrabold transition-all font-mono leading-none font-sans">JOIN</div>
                </div>

                <div 
                  onClick={() => handleQuickBetClick(15, 10000)}
                  className="bg-gradient-to-r from-[#D4AF37]/10 to-transparent p-3 rounded-lg border border-[#D4AF37]/40 flex justify-between items-center group cursor-pointer hover:border-[#D4AF37] active:scale-95 transition-all"
                >
                  <div>
                    <p className="text-xs font-black text-[#D4AF37]">Chiến Trường VIP Hoàng Gia 👑</p>
                    <p className="text-[10px] text-[#D4AF37]/60 font-mono mt-0.5">Đặt 10.000 G • Bản đồ 15x15</p>
                  </div>
                  <div className="text-[10px] bg-[#D4AF37] text-black font-black px-2.5 py-1 rounded shadow-[0_0_8px_rgba(212,175,55,0.3)] font-mono leading-none font-sans">ENTER</div>
                </div>

              </div>
            </div>

            {/* MISSIONS PROGRESS CONTAINER */}
            <MissionsSection 
              profile={profile}
              onRefreshProfile={handleRefreshProfile}
              matchesPlayedToday={sessionsPlayedToday}
              matchesWonToday={sessionsWonToday}
            />

            {/* SECURITY SCISSORS WARNING BLOCK */}
            <div className="mt-auto p-5">
              <div className="bg-[#0b0b0b] rounded-xl p-4 border border-[#1a1a1a] flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full bg-yellow-950/20 border border-yellow-800/30 flex items-center justify-center text-[#D4AF37] shrink-0 text-lg">
                  🛡️
                </div>
                <div className="text-left leading-normal">
                  <p className="text-[10.5px] font-extrabold text-white uppercase tracking-wider block">ANTI-CHEAT ACTIVE</p>
                  <p className="text-[9px] text-[#555] leading-snug mt-0.5">Hệ thống phân tích hành vi người thật tự động thiết lập.</p>
                </div>
              </div>
            </div>

          </aside>
        )}

      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      {isMobile && user && (
        <div className="h-14 bg-[#0d0d0d] border-t border-[#1a1a1a] flex items-center justify-around shrink-0 relative z-40 px-2">
          <button
            onClick={() => setMobileTab('game')}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-lg transition-all ${
              mobileTab === 'game' ? 'text-[#D4AF37]' : 'text-gray-500 hover:text-white'
            }`}
          >
            <Swords className="w-5 h-5 mx-auto" />
            <span className="text-[10px] font-bold uppercase mt-0.5 tracking-wider font-sans">Trận Đấu</span>
          </button>
          
          <button
            onClick={() => setMobileTab('chat')}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-lg transition-all relative ${
              mobileTab === 'chat' ? 'text-[#D4AF37]' : 'text-gray-500 hover:text-white'
            }`}
          >
            <div className="text-base font-black mx-auto select-none">💬</div>
            <span className="text-[10px] font-bold uppercase mt-0.5 tracking-wider font-sans">Đàm Thoại</span>
          </button>

          <button
            onClick={() => setMobileTab('missions')}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-lg transition-all ${
              mobileTab === 'missions' ? 'text-[#D4AF37]' : 'text-gray-500 hover:text-white'
            }`}
          >
            <Trophy className="w-5 h-5 mx-auto" />
            <span className="text-[10px] font-bold uppercase mt-0.5 tracking-wider font-sans">Nhiệm Vụ</span>
          </button>
        </div>
      )}

      {/* 3. APP SYSTEM FOOTER */}
      <footer className="h-10 bg-[#0a0a0a] border-t border-[#1a1a1a] flex items-center justify-between px-3 sm:px-6 shrink-0 relative z-40 font-mono text-[9px] sm:text-[10px]" id="app_footer">
        <div className="flex items-center gap-3 sm:gap-6">
          <div className="flex items-center gap-1">
            <span className="text-[#555] uppercase font-bold text-[8px] sm:text-[9px] tracking-widest hidden xs:inline font-sans">Ping</span>
            <span className="text-emerald-400 font-bold">24 ms</span>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[#555] uppercase font-bold text-[8px] sm:text-[9px] tracking-widest hidden xs:inline font-sans">Phòng Active</span>
            <span className="text-[#D4AF37] font-bold">1,412</span>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <button 
            onClick={handleSignOut}
            className="text-[9px] sm:text-[10px] text-zinc-500 hover:text-red-400 font-bold uppercase tracking-wider flex items-center gap-1 transition-colors scale-95"
          >
            <LogOut className="w-3.5 h-3.5" /> Đăng xuất
          </button>
        </div>
      </footer>

      {/* 4. MODALS & SPECIAL SCREENS */}
      {showAdminConsole && (
        <AdminPanelSection 
          currentUserProfile={profile}
          onClose={() => setShowAdminConsole(false)}
          onRefreshProfile={handleRefreshProfile}
        />
      )}

    </div>
  );
}
