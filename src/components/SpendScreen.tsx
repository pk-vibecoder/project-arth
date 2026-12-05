import React, { useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { formatINR } from '../engine/money';
import { EXPENSE_CATEGORIES, type Category, type SpendSummary } from '../engine/types';

interface Props {
  summary: SpendSummary;
  onCategorize: (txId: string, merchantKey: string, category: Category) => Promise<void>;
}

export const SpendScreen: React.FC<Props> = ({ summary, onCategorize }) => {
  const [dragX, setDragX] = useState(0);
  const [startX, setStartX] = useState<number | null>(null);
  const [quickSwipeCat, setQuickSwipeCat] = useState<Category>('Groceries');

  const topUncategorized = summary.uncategorizedQueue[0] ?? null;

  const trendData = summary.monthlyTrend.map((m) => ({
    label: m.label,
    rupees: Math.trunc(m.spentPaise / 100),
  }));

  function handlePointerDown(e: React.PointerEvent) {
    setStartX(e.clientX);
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (startX === null) return;
    setDragX(Math.max(-120, Math.min(120, e.clientX - startX)));
  }

  async function handlePointerUp() {
    if (startX === null || !topUncategorized) {
      setStartX(null);
      setDragX(0);
      return;
    }
    if (dragX > 65) {
      await onCategorize(topUncategorized.id, topUncategorized.merchantKey, quickSwipeCat);
    } else if (dragX < -65) {
      await onCategorize(topUncategorized.id, topUncategorized.merchantKey, 'Small and Habit');
    }
    setStartX(null);
    setDragX(0);
  }

  return (
    <div className="space-y-5">
      {/* Monthly Spend Hero */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-6 space-y-2">
        <span className="text-xs font-medium uppercase tracking-widest text-slate-400">
          Spent This Month
        </span>
        <div className="text-4xl font-semibold tracking-tight text-white tabular-nums">
          {formatINR(summary.totalSpentPaise)}
        </div>
      </div>

      {/* Uncategorized Swipe-to-Categorize Review Queue */}
      {topUncategorized && (
        <div className="rounded-3xl bg-[#131620] border border-[#6E56CF]/40 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-widest text-[#6E56CF] font-semibold">
                Review Queue ({summary.uncategorizedQueue.length} left)
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Swipe right for {quickSwipeCat}, left for Small &amp; Habit, or tap below
              </p>
            </div>
            <select
              value={quickSwipeCat}
              onChange={(e) => setQuickSwipeCat(e.target.value as Category)}
              className="px-2.5 py-1 rounded-xl bg-[#0B0D12] border border-white/10 text-[11px] text-slate-200"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ transform: `translateX(${dragX}px)` }}
            className="touch-pan-y select-none cursor-grab active:cursor-grabbing rounded-2xl bg-[#0B0D12] border border-white/10 p-4 transition-transform"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-white truncate">
                {topUncategorized.merchantKey.toUpperCase()}
              </p>
              <span className="text-base font-semibold text-white tabular-nums shrink-0">
                {formatINR(topUncategorized.amountPaise)}
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate mt-1">{topUncategorized.description}</p>
            <p className="text-[11px] text-slate-500 mt-1">{topUncategorized.date}</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {EXPENSE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onCategorize(topUncategorized.id, topUncategorized.merchantKey, cat)}
                className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-[#6E56CF] text-xs text-slate-200 hover:text-white transition"
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Category Breakdown */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">By Category</h3>
        {summary.categoryBreakdown.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No categorized spend yet.</p>
        ) : (
          <div className="space-y-3">
            {summary.categoryBreakdown.map((item) => {
              const pct =
                summary.totalSpentPaise > 0
                  ? Math.max(4, Math.trunc((item.amountPaise * 100) / summary.totalSpentPaise))
                  : 0;
              return (
                <div key={item.category} className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-200 font-medium">{item.category}</span>
                    <span className="text-white font-semibold tabular-nums">
                      {formatINR(item.amountPaise)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div className="h-full rounded-full bg-[#6E56CF]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 6-Month Trend */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">6-Month Trend</h3>
        <div className="h-36 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trendData} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
              <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                contentStyle={{ backgroundColor: '#0B0D12', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '12px', color: '#fff' }}
                formatter={(v: number) => [`₹${v.toLocaleString('en-IN')}`, 'Spent']}
              />
              <Bar dataKey="rupees" fill="#6E56CF" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top Merchants */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Top Merchants</h3>
        {summary.topMerchants.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No merchants recorded yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {summary.topMerchants.map((m) => (
              <div key={m.merchantKey} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="text-white font-medium">{m.displayName}</p>
                  <p className="text-slate-500">{m.count} txn{m.count > 1 ? 's' : ''}</p>
                </div>
                <span className="text-white font-semibold tabular-nums">{formatINR(m.amountPaise)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
