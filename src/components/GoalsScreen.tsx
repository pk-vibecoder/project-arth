import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { computeWhatIfMonthlyPaise } from '../engine/goals';
import { formatINR, rupeesToPaise } from '../engine/money';
import type {
  GoalItem,
  GoalPlan,
  GoalPriority,
  GoalsOverview,
  RedemptionAssumptions,
} from '../engine/types';

interface Props {
  overview: GoalsOverview;
  assumptions: RedemptionAssumptions;
  onAddGoal: (goal: GoalItem) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onUpdateAssumptions: (next: RedemptionAssumptions) => Promise<void>;
}

const ProgressRing: React.FC<{ percent: number; status: GoalPlan['status'] }> = ({
  percent,
  status,
}) => {
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.min(100, Math.max(0, percent)) / 100) * c;
  const stroke =
    status === 'on_track' ? '#22C55E' : status === 'behind' ? '#F59E0B' : '#EF4444';

  return (
    <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
      <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="5" fill="none" />
        <circle
          cx="28"
          cy="28"
          r={r}
          stroke={stroke}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          fill="none"
        />
      </svg>
      <span className="absolute text-[11px] font-semibold text-white tabular-nums">{percent}%</span>
    </div>
  );
};

const GoalCard: React.FC<{
  plan: GoalPlan;
  onDelete: () => Promise<void>;
}> = ({ plan, onDelete }) => {
  const [expanded, setExpanded] = useState(false);
  const [whatIfMonths, setWhatIfMonths] = useState(plan.monthsLeft);
  const [whatIfAmountRupees, setWhatIfAmountRupees] = useState(
    Math.trunc(plan.goal.targetAmountPaise / 100),
  );

  const statusMeta = {
    on_track: { label: 'On track', cls: 'text-[#22C55E] bg-[#22C55E]/10 border-[#22C55E]/25' },
    behind: { label: 'Behind', cls: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25' },
    at_risk: { label: 'At risk', cls: 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/25' },
  }[plan.status];

  const whatIfMonthlyPaise = computeWhatIfMonthlyPaise(
    whatIfAmountRupees * 100,
    plan.goal.bufferPercent,
    plan.goal.savedSoFarPaise,
    whatIfMonths,
  );

  return (
    <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <ProgressRing percent={plan.progressPercent} status={plan.status} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-white truncate">{plan.goal.name}</h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusMeta.cls}`}>
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {formatINR(plan.goal.savedSoFarPaise)} of {formatINR(plan.effectiveTargetPaise)}
              <span className="text-slate-500"> (incl. {plan.goal.bufferPercent}% buffer)</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete goal"
          className="p-2 rounded-full text-slate-500 hover:text-[#EF4444] hover:bg-white/5 shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-xs">
        <div>
          <p className="text-[11px] text-slate-500">Need / mo</p>
          <p className="text-sm font-semibold text-white tabular-nums mt-0.5">
            {formatINR(plan.requiredMonthlyPaise)}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-500">Time left</p>
          <p className="text-sm font-semibold text-white tabular-nums mt-0.5">
            {plan.monthsLeft} mo
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-500">Priority</p>
          <p className="text-sm font-semibold text-slate-200 capitalize mt-0.5">
            {plan.goal.priority}
          </p>
        </div>
      </div>

      {/* Combined Recommendation */}
      <div className="p-3.5 rounded-2xl bg-[#0B0D12] border border-white/[0.06] text-xs text-slate-200 leading-relaxed">
        {plan.recommendation}
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full py-2 text-xs font-medium text-[#6E56CF] flex items-center justify-center gap-1"
      >
        {expanded ? (
          <>
            Hide Funding Plan &amp; What-If <ChevronUp className="w-3.5 h-3.5" />
          </>
        ) : (
          <>
            Funding Plan &amp; What-If Slider <ChevronDown className="w-3.5 h-3.5" />
          </>
        )}
      </button>

      {expanded && (
        <div className="space-y-4 pt-2 border-t border-white/[0.06] text-xs">
          {/* Funding Plan Breakdown */}
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Cheapest Funding Ladder
            </p>
            <div className="flex items-center justify-between py-1.5 text-slate-300">
              <span>a) Monthly cash-flow allocation</span>
              <span className="font-semibold text-white tabular-nums">
                {formatINR(plan.cashFlowMonthlyAllocatedPaise)}/mo ({formatINR(plan.cashFlowCoveredPaise)})
              </span>
            </div>
            {plan.redemptionSteps.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-slate-400">b) Safe investment redemptions (cheapest order):</p>
                {plan.redemptionSteps.map((step) => (
                  <div
                    key={step.bucket}
                    className="p-2.5 rounded-xl bg-[#0B0D12] border border-white/[0.06] flex items-center justify-between"
                  >
                    <div>
                      <p className="text-white font-medium">{step.label}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Est. tax {formatINR(step.estimatedTaxPaise)} • exit load{' '}
                        {formatINR(step.estimatedExitLoadPaise)}
                      </p>
                    </div>
                    <span className="font-semibold text-white tabular-nums">
                      {formatINR(step.useNetPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* What-If Slider */}
          <div className="p-3.5 rounded-2xl bg-[#0B0D12] border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">What-If Simulator</span>
              <span className="text-[#6E56CF] font-semibold tabular-nums">
                {formatINR(whatIfMonthlyPaise)}/mo
              </span>
            </div>
            <label className="block text-slate-400">
              Target Months: <strong className="text-white">{whatIfMonths} mo</strong>
              <input
                type="range"
                min={1}
                max={60}
                value={whatIfMonths}
                onChange={(e) => setWhatIfMonths(Number(e.target.value))}
                className="w-full accent-[#6E56CF] mt-1"
              />
            </label>
            <label className="block text-slate-400">
              Target Amount: <strong className="text-white">{formatINR(whatIfAmountRupees * 100)}</strong>
              <input
                type="range"
                min={50000}
                max={5000000}
                step={25000}
                value={whatIfAmountRupees}
                onChange={(e) => setWhatIfAmountRupees(Number(e.target.value))}
                className="w-full accent-[#6E56CF] mt-1"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};

export const GoalsScreen: React.FC<Props> = ({
  overview,
  assumptions,
  onAddGoal,
  onDeleteGoal,
  onUpdateAssumptions,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [showAssumptions, setShowAssumptions] = useState(false);

  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [priority, setPriority] = useState<GoalPriority>('high');
  const [saved, setSaved] = useState('');
  const [buffer, setBuffer] = useState('10');
  const [monthlyCommit, setMonthlyCommit] = useState('');

  const [localAssump, setLocalAssump] = useState<RedemptionAssumptions>(assumptions);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const targetPaise = rupeesToPaise(target);
    if (!name.trim() || targetPaise <= 0 || !targetDate) return;

    await onAddGoal({
      id: `goal_${Date.now()}`,
      name: name.trim(),
      targetAmountPaise: targetPaise,
      targetDate,
      priority,
      savedSoFarPaise: rupeesToPaise(saved || '0'),
      bufferPercent: Math.max(0, Math.min(50, Math.trunc(Number(buffer || 10)))),
      committedMonthlyPaise: rupeesToPaise(monthlyCommit || '0'),
    });
    setName('');
    setTarget('');
    setTargetDate('');
    setSaved('');
    setBuffer('10');
    setMonthlyCommit('');
    setShowAdd(false);
  }

  return (
    <div className="space-y-5">
      {/* Header Summary Card */}
      <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-widest text-slate-400">
            Goal Commitments
          </span>
          <button
            type="button"
            onClick={() => {
              setLocalAssump(assumptions);
              setShowAssumptions((v) => !v);
            }}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#6E56CF]" />
            Assumptions
          </button>
        </div>
        <div className="text-4xl font-semibold tracking-tight text-white tabular-nums">
          {formatINR(overview.totalCommittedMonthlyPaise)}
          <span className="text-sm font-normal text-slate-400">/mo</span>
        </div>
        <p className="text-xs text-slate-400 tabular-nums">
          Emergency Floor Protected: {formatINR(overview.emergencyFloorPaise)} (
          {assumptions.emergencyTargetMonths} mo) • Available Cash-Flow Surplus:{' '}
          {formatINR(overview.monthlySurplusAvailablePaise)}/mo
        </p>
      </div>

      {overview.competingGoalsWarning && (
        <div className="p-4 rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/25 text-xs text-[#F59E0B] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{overview.competingGoalsWarning}</span>
        </div>
      )}

      {/* Editable Tax, Exit-Load & Emergency Target Assumptions */}
      {showAssumptions && (
        <div className="rounded-3xl bg-[#131620] border border-white/10 p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">Editable Tax &amp; Exit-Load Assumptions</span>
            <button onClick={() => setShowAssumptions(false)} className="text-slate-400">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-slate-400">
              Emergency Target (Months)
              <input
                type="number"
                min={1}
                max={24}
                value={localAssump.emergencyTargetMonths}
                onChange={(e) =>
                  setLocalAssump({ ...localAssump, emergencyTargetMonths: Number(e.target.value) })
                }
                className="mt-1 w-full px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
              />
            </label>
            <label className="text-slate-400">
              Equity Tax (%)
              <input
                type="number"
                step="0.5"
                value={localAssump.equityTaxBps / 100}
                onChange={(e) =>
                  setLocalAssump({ ...localAssump, equityTaxBps: Math.round(Number(e.target.value) * 100) })
                }
                className="mt-1 w-full px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
              />
            </label>
            <label className="text-slate-400">
              Debt / FD Tax (%)
              <input
                type="number"
                step="0.5"
                value={localAssump.debtTaxBps / 100}
                onChange={(e) => {
                  const bps = Math.round(Number(e.target.value) * 100);
                  setLocalAssump({ ...localAssump, debtTaxBps: bps, fdTaxBps: bps });
                }}
                className="mt-1 w-full px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
              />
            </label>
            <label className="text-slate-400">
              Equity Exit Load (%)
              <input
                type="number"
                step="0.1"
                value={localAssump.equityExitLoadBps / 100}
                onChange={(e) =>
                  setLocalAssump({
                    ...localAssump,
                    equityExitLoadBps: Math.round(Number(e.target.value) * 100),
                  })
                }
                className="mt-1 w-full px-2.5 py-2 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={async () => {
              await onUpdateAssumptions(localAssump);
              setShowAssumptions(false);
            }}
            className="w-full py-2.5 rounded-xl bg-[#6E56CF] text-white font-semibold"
          >
            Save Assumptions
          </button>
        </div>
      )}

      {/* Add Goal Button */}
      <button
        type="button"
        onClick={() => setShowAdd((v) => !v)}
        className="w-full py-3.5 rounded-2xl bg-[#6E56CF] hover:bg-[#5E46BF] text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
      >
        <Plus className="w-4 h-4" />
        Add Goal
      </button>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="rounded-3xl bg-[#131620] border border-white/10 p-5 space-y-3 text-xs"
        >
          <input
            type="text"
            required
            placeholder="Goal name (e.g., Flat Interiors)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white text-sm"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              required
              placeholder="Target ₹ (e.g. 500000)"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
            <input
              type="date"
              required
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
            <input
              type="number"
              placeholder="Saved so far ₹"
              value={saved}
              onChange={(e) => setSaved(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
            <input
              type="number"
              placeholder="Buffer % (default 10)"
              value={buffer}
              onChange={(e) => setBuffer(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as GoalPriority)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            >
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
            <input
              type="number"
              placeholder="Monthly commit ₹"
              value={monthlyCommit}
              onChange={(e) => setMonthlyCommit(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-white"
            />
          </div>
          <button type="submit" className="w-full py-3 rounded-xl bg-[#6E56CF] text-white font-semibold">
            Save Goal
          </button>
        </form>
      )}

      {/* Goal Cards */}
      {overview.plans.length === 0 ? (
        <div className="rounded-3xl bg-[#131620] border border-white/[0.08] p-8 text-center space-y-1">
          <p className="text-sm text-slate-300">No goals added yet</p>
          <p className="text-xs text-slate-500">Tap Add Goal to plan interiors, travel, or milestones.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {overview.plans.map((plan) => (
            <GoalCard key={plan.goal.id} plan={plan} onDelete={() => onDeleteGoal(plan.goal.id)} />
          ))}
        </div>
      )}

      <p className="text-[11px] text-slate-500 text-center px-2">{overview.taxDisclaimer}</p>
    </div>
  );
};
