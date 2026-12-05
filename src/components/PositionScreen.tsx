import React, { useState } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompactINR, formatINR, rupeesToPaise } from '../engine/money';
import type { ForecastSummary, PositionSummary, UpcomingBill } from '../engine/types';

interface Props {
  summary: PositionSummary;
  forecast: ForecastSummary;
  upcomingBills: UpcomingBill[];
  onUpdateMinBuffer: (paise: number) => Promise<void>;
  onAddUpcomingBill: (bill: UpcomingBill) => Promise<void>;
  onDeleteUpcomingBill: (id: string) => Promise<void>;
}

export const PositionScreen: React.FC<Props> = ({
  summary,
  forecast,
  upcomingBills,
  onUpdateMinBuffer,
  onAddUpcomingBill,
  onDeleteUpcomingBill,
}) => {
  const [billName, setBillName] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDate, setBillDate] = useState('');
  const [bufferInput, setBufferInput] = useState(
    String(Math.trunc(forecast.minBufferPaise / 100)),
  );

  const forecastChartData = forecast.points.map((p) => ({
    label: p.label,
    date: p.date,
    rupees: Math.trunc(p.balancePaise / 100),
  }));
  const bufferRupees = Math.trunc(forecast.minBufferPaise / 100);
  const dipPoint = forecast.firstDipDate
    ? forecastChartData.find((p) => p.date === forecast.firstDipDate)
    : undefined;

  async function submitBill(e: React.FormEvent) {
    e.preventDefault();
    const paise = rupeesToPaise(billAmount);
    if (!billName.trim() || paise <= 0 || !billDate) return;
    await onAddUpcomingBill({
      id: `bill_${Date.now()}`,
      name: billName.trim(),
      amountPaise: paise,
      dueDate: billDate,
    });
    setBillName('');
    setBillAmount('');
    setBillDate('');
  }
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

      {/* 90-Day Cash-Flow Forecast */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">90-Day Cash-Flow Forecast</h3>
            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              Avg daily spend: {formatINR(forecast.avgDailyEssentialPaise)} essential +{' '}
              {formatINR(forecast.avgDailyFlexiblePaise)} flexible
            </p>
          </div>
          <label className="text-[11px] text-slate-400 flex items-center gap-1.5">
            Min ₹
            <input
              type="number"
              value={bufferInput}
              onChange={(e) => setBufferInput(e.target.value)}
              onBlur={() => onUpdateMinBuffer(rupeesToPaise(bufferInput || '25000'))}
              className="w-20 px-2 py-1 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white text-right tabular-nums"
            />
          </label>
        </div>

        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={forecastChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <XAxis
                dataKey="label"
                interval={21}
                tick={{ fill: '#94A3B8', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis hide domain={['auto', 'auto']} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B0D12',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#fff',
                }}
                formatter={(v: number) => [`₹${v.toLocaleString('en-IN')}`, 'Projected Balance']}
              />
              <ReferenceLine y={bufferRupees} stroke="#F59E0B" strokeDasharray="4 4" />
              <Line
                type="monotone"
                dataKey="rupees"
                stroke="#6E56CF"
                strokeWidth={2.5}
                dot={false}
              />
              {dipPoint && (
                <ReferenceDot
                  x={dipPoint.label}
                  y={dipPoint.rupees}
                  r={5}
                  fill="#EF4444"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {forecast.firstDipDate && (
          <div className="p-4 rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/25 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-[#EF4444] font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Balance dips below {formatINR(forecast.minBufferPaise)} on {forecast.firstDipDate} (
                {formatINR(forecast.firstDipBalancePaise ?? 0)})
              </span>
            </div>
            <ul className="space-y-1 text-slate-200 pl-6 list-disc">
              {forecast.suggestedFixes.map((fix, idx) => (
                <li key={idx}>{fix}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Upcoming Big Bills */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Upcoming Big Bills</h3>
        {upcomingBills.length === 0 ? (
          <p className="text-xs text-slate-500">
            Add annual premiums, travel, or festival expenses to include them in Safe-to-Spend &amp; forecast.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {upcomingBills.map((b) => (
              <div key={b.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="text-white font-medium">{b.name}</p>
                  <p className="text-slate-500">{b.dueDate}</p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-white font-semibold tabular-nums">
                    {formatINR(b.amountPaise)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteUpcomingBill(b.id)}
                    className="text-slate-500 hover:text-[#EF4444]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <form onSubmit={submitBill} className="grid grid-cols-3 gap-2 pt-2">
          <input
            type="text"
            required
            placeholder="Bill name"
            value={billName}
            onChange={(e) => setBillName(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white"
          />
          <input
            type="number"
            required
            placeholder="Amount ₹"
            value={billAmount}
            onChange={(e) => setBillAmount(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-xs text-white"
          />
          <div className="flex gap-1">
            <input
              type="date"
              required
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              className="w-full px-2 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-[11px] text-white"
            />
            <button
              type="submit"
              className="px-2.5 rounded-xl bg-[#6E56CF] text-white hover:bg-[#5E46BF]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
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
                  <div className="flex items-center gap-2">
                    <p className="text-white font-medium">{l.name}</p>
                    {l.isIncomplete && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#F59E0B] text-[10px] font-semibold">
                        Incomplete
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500">
                    {(l.annualRateBps / 100).toFixed(2)}% • EMI {formatINR(l.emiPaise)}
                    {l.monthsLeft ? ` • ${l.monthsLeft}m left` : ''}
                  </p>
                </div>
                <span className="text-slate-200 font-semibold tabular-nums">
                  {l.isIncomplete && l.outstandingPaise === 0 ? 'Needs details' : formatINR(l.outstandingPaise)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
