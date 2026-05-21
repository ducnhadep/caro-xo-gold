import React, { useState } from 'react';
import { UserProfile } from '../types';
import { Coins, Trophy, ShieldAlert, Award, UserPlus, Gift } from 'lucide-react';
import { updateUserProfile } from '../lib/gameService';

interface HeaderProps {
  profile: UserProfile | null;
  onRefreshProfile: () => void;
  onOpenAdmin: () => void;
  isAdminUser: boolean;
}

export default function Header({ profile, onRefreshProfile, onOpenAdmin, isAdminUser }: HeaderProps) {
  const [showShopModal, setShowShopModal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [purchaseSuccess, setPurchaseSuccess] = useState<string | null>(null);

  const shopBundles = [
    { id: 'pack_bronze', title: 'GÓI TẬP SỰ 🥉', gold: 10000, price: '19.000đ', bonus: '+2,000 Gold' },
    { id: 'pack_silver', title: 'GÓI CHIẾN BINH 🥈', gold: 50000, price: '49.000đ', bonus: '+15,000 Gold (Gợi ý)' },
    { id: 'pack_gold', title: 'SIÊU HŨ TÀI LỘC 👑', gold: 200000, price: '199.000đ', bonus: 'Khuyến mãi nạp đầu X2 (+200,000 Gold)' },
    { id: 'pack_legend', title: 'COMBO TRIỆU PHÚ 💎', gold: 1000000, price: '499.000đ', bonus: 'Rank Frame +300k Gold' }
  ];

  const handlePurchase = async (bundle: typeof shopBundles[0]) => {
    if (!profile) return;
    setIsProcessing(true);
    setPurchaseSuccess(null);

    // Simulate Payment Gateway delay
    setTimeout(async () => {
      try {
        let goldToAward = bundle.gold;
        if (bundle.id === 'pack_gold') {
          goldToAward = bundle.gold + 200000; // X2 promo
        } else if (bundle.id === 'pack_bronze') {
          goldToAward = bundle.gold + 2000;
        } else if (bundle.id === 'pack_silver') {
          goldToAward = bundle.gold + 15000;
        } else if (bundle.id === 'pack_legend') {
          goldToAward = bundle.gold + 300000;
        }

        const newGold = profile.gold + goldToAward;
        await updateUserProfile(profile.userId, { gold: newGold });
        onRefreshProfile();
        setIsProcessing(false);
        setPurchaseSuccess(`Mua thành công! Nhận ngay ${goldToAward.toLocaleString()} Gold.`);
      } catch (err) {
        setIsProcessing(false);
        alert('Giao dịch lỗi. Vui lòng thử lại!');
      }
    }, 1500);
  };

  const claimDailyInShop = async () => {
    if (!profile) return;
    setIsProcessing(true);
    setTimeout(async () => {
      try {
        await updateUserProfile(profile.userId, { gold: profile.gold + 1000 });
        onRefreshProfile();
        setIsProcessing(false);
        setPurchaseSuccess('Điểm danh nhận quà nạp đầu hàng ngày! +1,000 Gold miễn phí.');
      } catch (err) {
        setIsProcessing(false);
      }
    }, 1000);
  };

  // Select banner / border rank color
  const getRankBadgeColor = (r: string) => {
    switch (r) {
      case 'Bronze': return 'from-amber-700 to-amber-900 border-amber-600';
      case 'Silver': return 'from-slate-400 to-slate-600 border-slate-300';
      case 'Gold': return 'from-[#D4AF37] to-[#8A6D3B] border-[#D4AF37]';
      case 'Platinum': return 'from-teal-400 to-emerald-600 border-teal-300';
      case 'Diamond': return 'from-blue-400 to-indigo-600 border-blue-300';
      case 'Master': return 'from-purple-500 to-pink-700 border-purple-400';
      default: return 'from-gray-500 to-gray-700 border-gray-400';
    }
  };

  const getRankBadgeLabelSymbol = (r: string) => {
    switch (r) {
      case 'Bronze': return 'B';
      case 'Silver': return 'S';
      case 'Gold': return 'G';
      case 'Platinum': return 'P';
      case 'Diamond': return 'D';
      case 'Master': return 'M';
      default: return 'X';
    }
  };

  return (
    <>
      <header className="h-16 border-b border-[#2a2a2a] bg-[#0a0a0a] flex items-center justify-between px-2.5 sm:px-6 shrink-0 relative z-40 font-sans" id="app_header">
        {/* LOGO & BRAND */}
        <div className="flex items-center gap-2 sm:gap-4">
          <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-[#D4AF37] to-[#8A6D3B] rounded-lg flex items-center justify-center shadow-[0_0_15px_rgba(212,175,55,0.3)] border border-[#D4AF37]/40 shrink-0">
            <span className="text-black font-black text-lg sm:text-xl font-display">XO</span>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-xs sm:text-base md:text-lg font-bold tracking-tight text-white font-display">CỜ CARO<span className="text-[#D4AF37] ml-1">XO</span></h1>
            </div>
            <div className="hidden xs:flex items-center gap-1.5">
              <span className="flex items-center gap-1 text-[9px] uppercase tracking-widest text-emerald-400 font-bold">
                <span className="w-1 h-1 rounded-full bg-emerald-400 animate-pulse"></span> Online
              </span>
              <span className="text-[9px] text-[#555] font-mono">v2.4-gold</span>
            </div>
          </div>
        </div>

        {/* IDENTITY & ECONOMY STATS */}
        {profile && (
          <div className="flex items-center gap-2 sm:gap-6">
            {/* Rank display */}
            <div className="flex items-center gap-1.5 sm:gap-3 bg-[#111] border border-[#222] px-2 sm:px-4 py-1 rounded-full">
              <div className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-br ${getRankBadgeColor(profile.rank)} flex items-center justify-center border text-[9px] sm:text-[10px] font-black text-black shrink-0`}>
                {getRankBadgeLabelSymbol(profile.rank)}
              </div>
              <div className="flex flex-col">
                <span className="hidden sm:inline text-[9px] uppercase tracking-wider text-[#777] leading-none">{profile.rank} rank</span>
                <span className="text-[10px] sm:text-xs font-bold text-white leading-tight font-mono">{profile.elo} <span className="text-[8px] sm:text-[10px] text-gray-500 font-normal">Elo</span></span>
              </div>
            </div>

            {/* Economy Gold balance */}
            <div className="flex items-center gap-2 sm:gap-4">
              <div className="flex flex-col items-end">
                <span className="hidden sm:inline text-[9px] uppercase text-[#777] leading-none">Vàng Hiện Có</span>
                <span className="text-xs sm:text-sm font-bold text-[#D4AF37] leading-tight font-mono flex items-center gap-0.5 sm:gap-1">
                  <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#D4AF37]" />
                  {profile.gold.toLocaleString()} <span className="text-[8px] sm:text-[10px] font-normal text-gray-500">G</span>
                </span>
              </div>
              
              <button 
                onClick={() => { setPurchaseSuccess(null); setShowShopModal(true); }}
                className="h-8 sm:h-9 px-2 sm:px-4 bg-gradient-to-r from-[#D4AF37] to-[#b3912a] text-black font-black text-[10px] sm:text-xs rounded hover:from-[#e5bd3c] hover:to-[#c4a132] active:scale-95 transition-all shadow-[0_0_10px_rgba(212,175,55,0.2)] tracking-wider"
              >
                NẠP
              </button>

              {isAdminUser && (
                <button
                  onClick={onOpenAdmin}
                  className="hidden sm:block h-9 px-2 bg-red-950/40 text-red-400 hover:text-white border border-red-800/40 hover:bg-red-900/60 font-mono text-[9px] font-extrabold rounded uppercase tracking-widest transition-colors scale-90"
                >
                  ADM
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* RE-USABLE GOLD DEPOSIT SHOP MODAL */}
      {showShopModal && profile && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in" id="shop_modal">
          <div className="bg-[#0c0c0c] border border-[#2a2a2a] w-full max-w-lg rounded-xl overflow-hidden shadow-2xl relative font-sans">
            
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-[#0a0a0a] to-[#141414] border-b border-[#222] p-5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded bg-gradient-to-br from-[#D4AF37] to-[#8A6D3B] flex items-center justify-center text-black font-bold text-sm">
                  👑
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Cửa Hàng Hoàng Gia Gold</h3>
                  <p className="text-[10px] text-[#777]">Hỗ trợ nạp qua Apple IAP / Google Play Billing</p>
                </div>
              </div>
              <button 
                onClick={() => setShowShopModal(false)}
                className="text-gray-500 hover:text-white text-lg font-bold p-1 px-2 hover:bg-white/5 rounded"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              
              {purchaseSuccess && (
                <div className="bg-emerald-900/30 border border-emerald-500/50 p-3 rounded-lg text-xs text-emerald-400 text-center flex items-center justify-center gap-2">
                  <span>🏆</span> {purchaseSuccess}
                </div>
              )}

              {/* Free Reward Callout */}
              <div className="bg-gradient-to-r from-[#D4AF37]/10 to-transparent border border-[#D4AF37]/30 p-4 rounded-lg flex justify-between items-center">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#D4AF37]">
                    <Gift className="w-4 h-4" /> Quà Nạp Đầu & Lì Xì Hàng Ngày!
                  </div>
                  <p className="text-[10px] text-[#777] mt-1 max-w-[280px]">Quà tặng điểm danh hàng ngày của đại lý Caro XO Gold.</p>
                </div>
                <button 
                  disabled={isProcessing}
                  onClick={claimDailyInShop}
                  className="bg-white hover:bg-gray-200 text-black font-extrabold text-[10px] px-3 py-1.5 rounded tracking-wide uppercase disabled:opacity-50"
                >
                  {isProcessing ? 'Đang Nhận...' : 'Nhận 1kG'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {shopBundles.map((bundle) => (
                  <div 
                    key={bundle.id}
                    className="bg-[#111] hover:bg-[#151515] border border-[#222] hover:border-[#D4AF37]/40 p-4 rounded-lg flex flex-col justify-between transition-all"
                  >
                    <div>
                      <span className="text-[9px] uppercase font-semibold text-[#D4AF37] tracking-wider mb-1 block">
                        {bundle.bonus}
                      </span>
                      <h4 className="text-xs font-black text-white">{bundle.title}</h4>
                      <p className="text-lg font-mono font-black text-[#D4AF37] mt-1">
                        +{(bundle.gold).toLocaleString()} <span className="text-[10px] font-sans font-medium text-[#777]">Gold</span>
                      </p>
                    </div>
                    
                    <button 
                      disabled={isProcessing}
                      onClick={() => handlePurchase(bundle)}
                      className="mt-4 w-full h-8 bg-[#222] hover:bg-[#D4AF37] hover:text-black hover:font-bold text-gray-300 font-bold text-xs rounded transition-all flex items-center justify-center gap-1"
                    >
                      {isProcessing ? (
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      ) : (
                        `MUA ${bundle.price}`
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-[#080808] border-t border-[#222] p-4 text-center ">
              <div className="flex justify-center items-center gap-1.5 text-[9px] text-gray-500 font-mono">
                <Trophy className="w-3 h-3 text-[#D4AF37]" />
                Caro XO Gold Bảo Mật Cao • Deep Scan Anticheat Active
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  );
}
