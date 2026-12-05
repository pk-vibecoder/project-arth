import React from 'react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompactINR, formatINR } from '../engine/money';
import type { PositionSummary } from '../engine/types';

interface Props {
  summary: PositionSummary;
}

export const PositionScreen: React.FC<Props> = ({ summary }) => {
  const emergencyMonthsDisplay = `${Math.trunc(summary.emergencyMonthsTenths / 10)}.${summary.emergencyMonthsTenths % 10}`;
  const emergencyTone =
    summary.emergencyMonthsTenths >= 60
      ? 'text-[#22C55E]'
      : summary.emergencyMonthsTenths >= 30
        ? 'text-[#F59E0B]'
        : 'text-[#EF4444]';

  const cashflowData = [
    { name: 'In', rupees: Math.trunc(summary.monthlyInPaise / 100), color: '#22C55E' },
    { name: 'Out', rupees: Math.trunc(summary.monthlyOutPaise / 100), color: '#6E56CF' },
  ];

  return (
    <div className="space-y-5">
      {/* Net Worth Hero */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-6 space-y-4">
        <span className="text-xs font-medium uppercase tracking-widest text-slate-400">
          Net Worth
        </span>
        <div className="text-4xl sm:text-5xl font-semibold tracking-tight text-white tabular-nums">
          {formatINR(summary.netWorthPaise)}
        </div>
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
          <div>
            <p className="text-[11px] text-slate-400">Assets</p>
            <p className="text-base font-semibold text-white tabular-nums mt-0.5">
              {formatCompactINR(summary.totalAssetsPaise)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Liabilities</p>
            <p className="text-base font-semibold text-slate-300 tabular-nums mt-0.5">
              {formatCompactINR(summary.totalLiabilitiesPaise)}
            </p>
          </div>
        </div>
      </div>

      {/* Emergency Fund Runway */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 flex items-center justify-between">
        <div>
          <p className="text-xs text-slate-400">Emergency Runway</p>
          <p className="text-xs text-slate-500 mt-0.5">
            {formatINR(summary.liquidAssetsPaise)} liquid cash
          </p>
        </div>
        <div className="text-right">
          <span className={`text-2xl font-semibold tabular-nums ${emergencyTone}`}>
            {emergencyMonthsDisplay} mo
          </span>
          <p className="text-[11px] text-slate-500">Target 6.0 mo</p>
        </div>
      </div>

      {/* Monthly Cash Flow Chart */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Monthly Cash Flow</h3>
          <span className="text-xs text-slate-400 tabular-nums">
            {formatINR(summary.monthlyInPaise - summary.monthlyOutPaise)} net
          </span>
        </div>
        <div className="h-36 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cashflowData} layout="vertical" margin={{ left: 0, right: 16, top: 4, bottom: 4 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" width={36} tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                contentStyle={{ backgroundColor: '#0B0D12', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '12px', color: '#fff' }}
                formatter={(v: number) => [`₹${v.toLocaleString('en-IN')}`, 'Amount']}
              />
              <Bar dataKey="rupees" radius={[0, 8, 8, 0]} barSize={22}>
                {cashflowData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Asset Breakdown */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Assets</h3>
        {summary.assetBreakdown.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No assets added yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {summary.assetBreakdown.map((a, idx) => (
              <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="text-white font-medium">{a.label}</p>
                  <p className="text-slate-500 capitalize">{a.liquidity.replace('_', ' ')}</p>
                </div>
                <span className="text-white font-semibold tabular-nums">{formatINR(a.valuePaise)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Liability Breakdown */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Liabilities</h3>
        {summary.loanBreakdown.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No active loans.</p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {summary.loanBreakdown.map((l) => (
              <div key={l.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="text-white font-medium">{l.name}</p>
                  <p className="text-slate-500">
                    {(l.annualRateBps / 100).toFixed(2)}% • EMI {formatINR(l.emiPaise)}
                  </p>
                </div>
                <span className="text-slate-200 font-semibold tabular-nums">
                  {formatINR(l.outstandingPaise)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
