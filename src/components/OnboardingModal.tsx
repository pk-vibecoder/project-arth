import React, { useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { rupeesToPaise, formatINR } from '../engine/money';
import type { AssetItem, AssetType, FinancialProfile, LiquidityType, LoanItem } from '../engine/types';

interface Props {
  initialProfile: FinancialProfile | null;
  initialLoans: LoanItem[];
  initialAssets: AssetItem[];
  onSave: (profile: FinancialProfile, loans: LoanItem[], assets: AssetItem[]) => Promise<void>;
  onLoadSample: () => Promise<void>;
  onClose?: () => void;
}

export const OnboardingModal: React.FC<Props> = ({
  initialProfile,
  initialLoans,
  initialAssets,
  onSave,
  onLoadSample,
  onClose,
}) => {
  const toRupeeStr = (paise?: number) => (paise ? String(Math.trunc(paise / 100)) : '');

  const [income, setIncome] = useState(toRupeeStr(initialProfile?.monthlyIncomePaise));
  const [rent, setRent] = useState(toRupeeStr(initialProfile?.rentPaise));
  const [emi, setEmi] = useState(toRupeeStr(initialProfile?.emiObligationsPaise));
  const [insurance, setInsurance] = useState(toRupeeStr(initialProfile?.insuranceMonthlyPaise));
  const [sip, setSip] = useState(toRupeeStr(initialProfile?.sipCommittedPaise));
  const [bankBalance, setBankBalance] = useState(toRupeeStr(initialProfile?.bankBalancePaise));

  const [loans, setLoans] = useState<LoanItem[]>(initialLoans);
  const [loanName, setLoanName] = useState('');
  const [loanOut, setLoanOut] = useState('');
  const [loanRate, setLoanRate] = useState('');
  const [loanEmi, setLoanEmi] = useState('');

  const [assets, setAssets] = useState<AssetItem[]>(initialAssets);
  const [assetName, setAssetName] = useState('');
  const [assetType, setAssetType] = useState<AssetType>('mutual_fund');
  const [assetVal, setAssetVal] = useState('');
  const [assetLiq, setAssetLiq] = useState<LiquidityType>('semi_liquid');

  function addLoan() {
    if (!loanName.trim() || !loanOut) return;
    setLoans([
      ...loans,
      {
        id: `loan_${Date.now()}`,
        name: loanName.trim(),
        outstandingPaise: rupeesToPaise(loanOut),
        annualRateBps: Math.round(Number(loanRate || 0) * 100),
        emiPaise: rupeesToPaise(loanEmi || '0'),
      },
    ]);
    setLoanName('');
    setLoanOut('');
    setLoanRate('');
    setLoanEmi('');
  }

  function addAsset() {
    if (!assetName.trim() || !assetVal) return;
    setAssets([
      ...assets,
      {
        id: `asset_${Date.now()}`,
        name: assetName.trim(),
        type: assetType,
        valuePaise: rupeesToPaise(assetVal),
        liquidity: assetLiq,
      },
    ]);
    setAssetName('');
    setAssetVal('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const profile: FinancialProfile = {
      id: 'primary',
      monthlyIncomePaise: rupeesToPaise(income || '0'),
      rentPaise: rupeesToPaise(rent || '0'),
      emiObligationsPaise: rupeesToPaise(emi || '0'),
      insuranceMonthlyPaise: rupeesToPaise(insurance || '0'),
      sipCommittedPaise: rupeesToPaise(sip || '0'),
      bankBalancePaise: rupeesToPaise(bankBalance || '0'),
      onboardingCompleted: true,
      isSampleData: false,
    };
    await onSave(profile, loans, assets);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#131620] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-[#6E56CF] font-semibold">CFO Setup</p>
            <h2 className="text-xl font-semibold text-white mt-0.5">Your Financial Baseline</h2>
          </div>
          {onClose && (
            <button onClick={onClose} className="p-2 rounded-full bg-white/5 text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onLoadSample}
          className="w-full py-2.5 px-4 rounded-2xl bg-[#6E56CF]/15 border border-[#6E56CF]/30 text-xs font-medium text-[#C4B5FD] hover:bg-[#6E56CF]/25 transition"
        >
          Explore with Sample Indian Household Data
        </button>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-slate-400">
              Monthly Income (₹)
              <input
                type="number"
                required
                value={income}
                onChange={(e) => setIncome(e.target.value)}
                placeholder="150000"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white text-sm tabular-nums focus:outline-none focus:border-[#6E56CF]"
              />
            </label>
            <label className="block text-xs text-slate-400">
              Bank Balance (₹)
              <input
                type="number"
                required
                value={bankBalance}
                onChange={(e) => setBankBalance(e.target.value)}
                placeholder="350000"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white text-sm tabular-nums focus:outline-none focus:border-[#6E56CF]"
              />
            </label>
            <label className="block text-xs text-slate-400">
              Monthly Rent (₹)
              <input
                type="number"
                value={rent}
                onChange={(e) => setRent(e.target.value)}
                placeholder="0"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white text-sm tabular-nums focus:outline-none focus:border-[#6E56CF]"
              />
            </label>
            <label className="block text-xs text-slate-400">
              Total Monthly EMIs (₹)
              <input
                type="number"
                value={emi}
                onChange={(e) => setEmi(e.target.value)}
                placeholder="18500"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white text-sm tabular-nums focus:outline-none focus:border-[#6E56CF]"
              />
            </label>
            <label className="block text-xs text-slate-400">
              Insurance / mo (₹)
              <input
                type="number"
                value={insurance}
                onChange={(e) => setInsurance(e.target.value)}
                placeholder="4500"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white text-sm tabular-nums focus:outline-none focus:border-[#6E56CF]"
              />
            </label>
            <label className="block text-xs text-slate-400">
              Committed SIPs / mo (₹)
              <input
                type="number"
                value={sip}
                onChange={(e) => setSip(e.target.value)}
                placeholder="25000"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white text-sm tabular-nums focus:outline-none focus:border-[#6E56CF]"
              />
            </label>
          </div>

          {/* Loans List */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="text-xs font-medium text-slate-300">Loans</div>
            {loans.map((l) => (
              <div key={l.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0B0D12] text-xs">
                <div>
                  <span className="text-white font-medium">{l.name}</span>
                  <span className="text-slate-400 ml-2">
                    {formatINR(l.outstandingPaise)} • {(l.annualRateBps / 100).toFixed(2)}%
                  </span>
                </div>
                <button type="button" onClick={() => setLoans(loans.filter((x) => x.id !== l.id))} className="text-slate-500 hover:text-red-400">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <div className="grid grid-cols-4 gap-2">
              <input value={loanName} onChange={(e) => setLoanName(e.target.value)} placeholder="Loan name" className="col-span-2 px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white" />
              <input type="number" value={loanOut} onChange={(e) => setLoanOut(e.target.value)} placeholder="Bal ₹" className="px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white" />
              <div className="flex gap-1">
                <input type="number" step="0.1" value={loanRate} onChange={(e) => setLoanRate(e.target.value)} placeholder="%" className="w-full px-2 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white" />
                <button type="button" onClick={addLoan} className="px-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20">
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Assets List */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="text-xs font-medium text-slate-300">Assets</div>
            {assets.map((a) => (
              <div key={a.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0B0D12] text-xs">
                <div>
                  <span className="text-white font-medium">{a.name}</span>
                  <span className="text-slate-400 ml-2">
                    {formatINR(a.valuePaise)} • {a.liquidity.replace('_', ' ')}
                  </span>
                </div>
                <button type="button" onClick={() => setAssets(assets.filter((x) => x.id !== a.id))} className="text-slate-500 hover:text-red-400">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <div className="grid grid-cols-4 gap-2">
              <input value={assetName} onChange={(e) => setAssetName(e.target.value)} placeholder="Asset name" className="col-span-2 px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white" />
              <input type="number" value={assetVal} onChange={(e) => setAssetVal(e.target.value)} placeholder="Value ₹" className="px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white" />
              <div className="flex gap-1">
                <select value={assetLiq} onChange={(e) => setAssetLiq(e.target.value as LiquidityType)} className="w-full px-1.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-[11px] text-white">
                  <option value="liquid">Liquid</option>
                  <option value="semi_liquid">Semi</option>
                  <option value="locked">Locked</option>
                </select>
                <button type="button" onClick={addAsset} className="px-2.5 rounded-xl bg-white/10 text-white hover:bg-white/20">
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <select value={assetType} onChange={(e) => setAssetType(e.target.value as AssetType)} className="px-2.5 py-1.5 rounded-xl bg-[#0B0D12] border border-white/10 text-[11px] text-slate-300">
                <option value="bank">Bank</option>
                <option value="mutual_fund">Mutual Fund</option>
                <option value="stocks">Stocks</option>
                <option value="fd">Fixed Deposit</option>
                <option value="gold">Gold</option>
                <option value="epf_ppf">EPF / PPF</option>
                <option value="property">Property</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-[#6E56CF] hover:bg-[#5E46BF] text-white text-sm font-semibold transition shadow-lg shadow-[#6E56CF]/25"
          >
            Save & Open CFO
          </button>
        </form>
      </div>
    </div>
  );
};
