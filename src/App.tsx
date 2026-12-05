import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Lock, PieChart, Settings2, Shield, Target, Wallet } from 'lucide-react';
import { GoalsScreen } from './components/GoalsScreen';
import { LockScreen } from './components/LockScreen';
import { OnboardingModal } from './components/OnboardingModal';
import { PositionScreen } from './components/PositionScreen';
import { SecurityBackupModal } from './components/SecurityBackupModal';
import { SpendScreen } from './components/SpendScreen';
import { StatementImportModal } from './components/StatementImportModal';
import { TodayScreen } from './components/TodayScreen';
import {
  computePositionSummary,
  computeSpendSummary,
  computeTodaySummary,
} from './engine/calculations';
import { compute90DayForecast } from './engine/forecast';
import { computeGoalsOverview } from './engine/goals';
import { computeOverspendAnalysis } from './engine/recovery';
import { detectRecurringChanges, detectRecurringPatterns } from './engine/recurring';
import { createSampleDataset } from './engine/sampleData';
import type {
  AssetItem,
  Category,
  ConfirmedRecurringItem,
  DetectedRecurringItem,
  FinancialProfile,
  GoalItem,
  LoanItem,
  RecoveryMode,
  RedemptionAssumptions,
  Transaction,
  UpcomingBill,
} from './engine/types';
import {
  getVaultMeta,
  initializeEncryptedVault,
  saveBiometricCredentialId,
  saveEncryptedVault,
  unlockEncryptedVault,
  wipeEncryptedVault,
  type VaultData,
} from './storage/db';

type Tab = 'today' | 'position' | 'spend' | 'goals';
const AUTO_LOCK_MS = 60_000; // 1 minute in background

export const App: React.FC = () => {
  const [tab, setTab] = useState<Tab>('today');
  const [checkingMeta, setCheckingMeta] = useState(true);
  const [isInitialized, setIsInitialized] = useState(false);
  const [biometricCredId, setBiometricCredId] = useState<string | undefined>(undefined);
  const [isLocked, setIsLocked] = useState(true);

  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [vaultData, setVaultData] = useState<VaultData | null>(null);

  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showSecurity, setShowSecurity] = useState(false);
  const [pendingLoanId, setPendingLoanId] = useState<string | null>(null);

  const hiddenAtRef = useRef<number | null>(null);
  const bgTimerRef = useRef<number | null>(null);

  useEffect(() => {
    getVaultMeta()
      .then((meta) => {
        setIsInitialized(Boolean(meta));
        setBiometricCredId(meta?.biometricCredentialId);
      })
      .finally(() => setCheckingMeta(false));
  }, []);

  // Auto-lock after 1 minute in the background
  useEffect(() => {
    function lockAndScrub() {
      setIsLocked(true);
      setShowSecurity(false);
      setShowImport(false);
      setShowOnboarding(false);
      // If no biometric resume is enabled, wipe key & data from memory immediately
      if (!biometricCredId) {
        setVaultKey(null);
        setVaultData(null);
      }
    }

    function handleVisibility() {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        if (bgTimerRef.current) window.clearTimeout(bgTimerRef.current);
        bgTimerRef.current = window.setTimeout(() => {
          lockAndScrub();
        }, AUTO_LOCK_MS);
      } else {
        if (bgTimerRef.current) {
          window.clearTimeout(bgTimerRef.current);
          bgTimerRef.current = null;
        }
        if (hiddenAtRef.current && Date.now() - hiddenAtRef.current >= AUTO_LOCK_MS) {
          lockAndScrub();
        }
        hiddenAtRef.current = null;
      }
    }

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (bgTimerRef.current) window.clearTimeout(bgTimerRef.current);
    };
  }, [biometricCredId]);

  async function persist(nextData: VaultData) {
    if (!vaultKey) return;
    setVaultData(nextData);
    await saveEncryptedVault(nextData, vaultKey);
  }

  async function handleCreateVault(passcode: string) {
    const { key, data } = await initializeEncryptedVault(passcode);
    setVaultKey(key);
    setVaultData(data);
    setIsInitialized(true);
    setIsLocked(false);
    setShowOnboarding(true);
  }

  async function handleUnlockVault(passcode: string) {
    const { key, data } = await unlockEncryptedVault(passcode);
    setVaultKey(key);
    setVaultData(data);
    setIsLocked(false);
    if (!data.profile.onboardingCompleted) {
      setShowOnboarding(true);
    }
  }

  async function handleRestoreBackup(restored: VaultData, passcode: string) {
    const { key } = await initializeEncryptedVault(passcode);
    await saveEncryptedVault(restored, key);
    setVaultKey(key);
    setVaultData(restored);
    setIsInitialized(true);
    setIsLocked(false);
    setShowSecurity(false);
  }

  async function handleSaveOnboarding(
    nextProfile: FinancialProfile,
    nextLoans: LoanItem[],
    nextAssets: AssetItem[],
  ) {
    if (!vaultData) return;
    await persist({
      ...vaultData,
      profile: nextProfile,
      loans: nextLoans,
      assets: nextAssets,
    });
    setShowOnboarding(false);
  }

  async function handleLoadSample() {
    if (!vaultData) return;
    const sample = createSampleDataset(new Date());
    await persist({
      ...vaultData,
      profile: sample.profile,
      loans: sample.loans,
      assets: sample.assets,
      transactions: sample.transactions,
      goals: sample.goals,
    });
    setShowOnboarding(false);
  }

  async function handleAddGoal(goal: GoalItem) {
    if (!vaultData) return;
    await persist({ ...vaultData, goals: [...vaultData.goals, goal] });
  }

  async function handleDeleteGoal(id: string) {
    if (!vaultData) return;
    await persist({ ...vaultData, goals: vaultData.goals.filter((g) => g.id !== id) });
  }

  async function handleUpdateAssumptions(next: RedemptionAssumptions) {
    if (!vaultData) return;
    await persist({ ...vaultData, redemptionAssumptions: next });
  }

  async function handleAddUpcomingBill(bill: UpcomingBill) {
    if (!vaultData) return;
    await persist({ ...vaultData, upcomingBills: [...vaultData.upcomingBills, bill] });
  }

  async function handleDeleteUpcomingBill(id: string) {
    if (!vaultData) return;
    await persist({
      ...vaultData,
      upcomingBills: vaultData.upcomingBills.filter((b) => b.id !== id),
    });
  }

  async function handleUpdateMinBuffer(minBufferPaise: number) {
    if (!vaultData) return;
    await persist({ ...vaultData, minBufferPaise: Math.max(0, minBufferPaise) });
  }

  async function handleAcceptRecovery(mode: RecoveryMode, overspendPaise: number, daysLeft: number, goalId?: string) {
    if (!vaultData) return;
    const d = new Date();
    const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    await persist({
      ...vaultData,
      recoveryChoice: {
        mode,
        monthKey: mKey,
        acceptedAtDay: d.getDate(),
        totalDaysInPlan: daysLeft,
        overspendPaise,
        targetGoalId: goalId,
      },
    });
  }

  async function handleClearRecovery() {
    if (!vaultData) return;
    await persist({ ...vaultData, recoveryChoice: null });
  }

  async function handleConfirmRecurring(
    item: DetectedRecurringItem,
    editedAmountPaise?: number,
    editedKind?: DetectedRecurringItem['kind'],
  ) {
    if (!vaultData) return;
    const amt = editedAmountPaise && editedAmountPaise > 0 ? editedAmountPaise : item.amountPaise;
    const effectiveKind = editedKind ?? item.kind;
    const nextProfile = { ...vaultData.profile };
    let nextLoans = [...vaultData.loans];
    let linkedLoanId: string | undefined;

    if (effectiveKind === 'salary') {
      nextProfile.monthlyIncomePaise = amt;
    } else if (effectiveKind === 'rent') {
      nextProfile.rentPaise += amt;
    } else if (effectiveKind === 'insurance') {
      nextProfile.insuranceMonthlyPaise += amt;
    } else if (effectiveKind === 'sip') {
      nextProfile.sipCommittedPaise += amt;
    } else if (effectiveKind === 'emi') {
      nextProfile.emiObligationsPaise += amt;
      const newLoan: LoanItem = {
        id: `loan_${Date.now()}`,
        name: item.merchantKey.toUpperCase(),
        outstandingPaise: 0,
        annualRateBps: 0,
        emiPaise: amt,
        isIncomplete: true,
      };
      nextLoans = [...nextLoans, newLoan];
      linkedLoanId = newLoan.id;
      setPendingLoanId(newLoan.id);
    }

    const confirmed: ConfirmedRecurringItem = {
      signature: item.signature,
      kind: effectiveKind,
      name: item.merchantKey.toUpperCase(),
      amountPaise: amt,
      dayOfMonth: item.dayOfMonth,
      linkedLoanId,
    };

    const nextRules = { ...vaultData.merchantRules };
    if (effectiveKind === 'subscription_utility') {
      nextRules[item.merchantKey] = 'Utilities & Bills';
    }

    await persist({
      ...vaultData,
      profile: nextProfile,
      loans: nextLoans,
      merchantRules: nextRules,
      confirmedRecurring: [...vaultData.confirmedRecurring, confirmed],
    });
  }

  async function handleIgnoreRecurring(signature: string) {
    if (!vaultData) return;
    await persist({
      ...vaultData,
      ignoredRecurringSignatures: [...vaultData.ignoredRecurringSignatures, signature],
    });
  }

  async function handleCompleteLoan(
    loanId: string,
    outstandingPaise: number,
    annualRateBps: number,
    monthsLeft: number,
  ) {
    if (!vaultData) return;
    const nextLoans = vaultData.loans.map((l) =>
      l.id === loanId
        ? { ...l, outstandingPaise, annualRateBps, monthsLeft, isIncomplete: false }
        : l,
    );
    setPendingLoanId(null);
    await persist({ ...vaultData, loans: nextLoans });
  }

  async function handleImportTransactions(items: Transaction[]): Promise<number> {
    if (!vaultData) return 0;
    const baseTxs = vaultData.profile.isSampleData
      ? vaultData.transactions.filter((t) => !t.id.startsWith('sample-'))
      : vaultData.transactions;
    const existingIds = new Set(baseTxs.map((t) => t.id));
    const newOnes = items.filter((t) => !existingIds.has(t.id));

    await persist({
      ...vaultData,
      profile: { ...vaultData.profile, isSampleData: false },
      transactions: [...newOnes, ...baseTxs],
    });
    return newOnes.length;
  }

  async function handleAddManualTx(tx: Transaction) {
    if (!vaultData) return;
    await persist({
      ...vaultData,
      transactions: [tx, ...vaultData.transactions],
    });
  }

  async function handleCategorize(txId: string, merchantKey: string, category: Category) {
    if (!vaultData) return;
    const nextRules = { ...vaultData.merchantRules, [merchantKey]: category };
    const nextTxs = vaultData.transactions.map((t) =>
      t.id === txId || (t.merchantKey === merchantKey && t.category === 'Uncategorized')
        ? { ...t, category }
        : t,
    );
    await persist({
      ...vaultData,
      merchantRules: nextRules,
      transactions: nextTxs,
    });
  }

  async function handleToggleBiometric(credId: string | undefined) {
    await saveBiometricCredentialId(credId);
    setBiometricCredId(credId);
  }

  async function handleWipeAll() {
    await wipeEncryptedVault();
    setVaultKey(null);
    setVaultData(null);
    setBiometricCredId(undefined);
    setIsInitialized(false);
    setIsLocked(true);
    setShowSecurity(false);
  }

  if (checkingMeta) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center text-sm text-slate-400">
        Checking vault...
      </div>
    );
  }

  if (isLocked || !vaultData || !vaultKey) {
    return (
      <LockScreen
        isInitialized={isInitialized}
        hasBiometric={Boolean(biometricCredId)}
        biometricCredentialId={biometricCredId}
        canBiometricResume={Boolean(vaultKey && vaultData)}
        onCreateVault={handleCreateVault}
        onUnlockVault={handleUnlockVault}
        onBiometricResume={() => setIsLocked(false)}
        onRestoreBackup={handleRestoreBackup}
      />
    );
  }

  const now = new Date();
  const goalsOverview = computeGoalsOverview(
    vaultData.profile,
    vaultData.loans,
    vaultData.assets,
    vaultData.goals,
    vaultData.redemptionAssumptions,
    now,
  );
  const overspendAnalysis = computeOverspendAnalysis(
    vaultData.profile,
    vaultData.transactions,
    vaultData.goals,
    vaultData.upcomingBills,
    now,
  );
  const todaySummary = computeTodaySummary(
    vaultData.profile,
    vaultData.transactions,
    now,
    goalsOverview.totalCommittedMonthlyPaise,
    vaultData.upcomingBills,
    vaultData.recoveryChoice,
  );
  const positionSummary = computePositionSummary(
    vaultData.profile,
    vaultData.loans,
    vaultData.assets,
    vaultData.transactions,
    now,
  );
  const forecastSummary = compute90DayForecast(
    vaultData.profile,
    vaultData.loans,
    vaultData.transactions,
    vaultData.goals,
    vaultData.upcomingBills,
    vaultData.minBufferPaise,
    now,
  );
  const spendSummary = computeSpendSummary(vaultData.transactions, now);
  const detectedRecurring = detectRecurringPatterns(
    vaultData.transactions,
    vaultData.confirmedRecurring,
    vaultData.ignoredRecurringSignatures,
  );
  const recurringAlerts = detectRecurringChanges(
    vaultData.transactions,
    vaultData.confirmedRecurring,
    detectedRecurring,
    now,
  );
  const pendingLoanToComplete = pendingLoanId
    ? vaultData.loans.find((l) => l.id === pendingLoanId) ?? null
    : null;

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F5F7FA] flex flex-col">
      {/* Top Bar */}
      <header className="pt-safe sticky top-0 z-20 bg-[#0B0D12]/85 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="max-w-lg mx-auto px-5 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#6E56CF]" />
            <span className="text-base font-semibold tracking-tight text-white">CFO</span>
            {vaultData.profile.isSampleData && (
              <span className="px-2 py-0.5 rounded-full bg-[#6E56CF]/20 text-[#C4B5FD] text-[10px] font-medium">
                Sample
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              aria-label="Lock app"
              className="p-2 rounded-full bg-white/[0.05] text-slate-300 hover:text-white transition"
            >
              <Lock className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowSecurity(true)}
              aria-label="Security and encrypted backup"
              className="p-2 rounded-full bg-white/[0.05] text-slate-300 hover:text-white transition"
            >
              <Shield className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowOnboarding(true)}
              aria-label="Edit financial profile"
              className="p-2 rounded-full bg-white/[0.05] text-slate-300 hover:text-white transition"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-lg w-full mx-auto px-4 pt-5 pb-28">
        {tab === 'today' && (
          <TodayScreen
            summary={todaySummary}
            overspend={overspendAnalysis}
            activeRecovery={vaultData.recoveryChoice}
            detectedRecurring={detectedRecurring}
            changeAlerts={recurringAlerts}
            pendingLoanToComplete={pendingLoanToComplete}
            learnedRules={vaultData.merchantRules}
            onOpenImport={() => setShowImport(true)}
            onAddManualTx={handleAddManualTx}
            onAcceptRecovery={(mode) =>
              handleAcceptRecovery(
                mode,
                overspendAnalysis.overspendPaise,
                overspendAnalysis.daysLeftInMonth,
                overspendAnalysis.goalIdToReduce ?? undefined,
              )
            }
            onClearRecovery={handleClearRecovery}
            onConfirmRecurring={handleConfirmRecurring}
            onIgnoreRecurring={handleIgnoreRecurring}
            onCompleteLoan={handleCompleteLoan}
            onDismissLoanPrompt={() => setPendingLoanId(null)}
          />
        )}
        {tab === 'position' && (
          <PositionScreen
            summary={positionSummary}
            forecast={forecastSummary}
            upcomingBills={vaultData.upcomingBills}
            onUpdateMinBuffer={handleUpdateMinBuffer}
            onAddUpcomingBill={handleAddUpcomingBill}
            onDeleteUpcomingBill={handleDeleteUpcomingBill}
          />
        )}
        {tab === 'spend' && (
          <SpendScreen summary={spendSummary} onCategorize={handleCategorize} />
        )}
        {tab === 'goals' && (
          <GoalsScreen
            overview={goalsOverview}
            assumptions={vaultData.redemptionAssumptions}
            onAddGoal={handleAddGoal}
            onDeleteGoal={handleDeleteGoal}
            onUpdateAssumptions={handleUpdateAssumptions}
          />
        )}
      </main>

      {/* Bottom Tab Bar */}
      <nav className="pb-safe fixed bottom-0 inset-x-0 z-30 bg-[#0B0D12]/90 backdrop-blur-xl border-t border-white/[0.08]">
        <div className="max-w-lg mx-auto grid grid-cols-4 h-16">
          {[
            { id: 'today' as Tab, label: 'Today', Icon: Calendar },
            { id: 'position' as Tab, label: 'Position', Icon: Wallet },
            { id: 'spend' as Tab, label: 'Spend', Icon: PieChart },
            { id: 'goals' as Tab, label: 'Goals', Icon: Target },
          ].map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex flex-col items-center justify-center gap-1 transition ${
                  active ? 'text-[#6E56CF]' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {showOnboarding && (
        <OnboardingModal
          initialProfile={vaultData.profile}
          initialLoans={vaultData.loans}
          initialAssets={vaultData.assets}
          onSave={handleSaveOnboarding}
          onLoadSample={handleLoadSample}
          onClose={() => setShowOnboarding(false)}
        />
      )}

      {showImport && (
        <StatementImportModal
          learnedRules={vaultData.merchantRules}
          onImport={handleImportTransactions}
          onClose={() => setShowImport(false)}
        />
      )}

      {showSecurity && (
        <SecurityBackupModal
          vaultData={vaultData}
          biometricEnabled={Boolean(biometricCredId)}
          onToggleBiometric={handleToggleBiometric}
          onRestoreData={handleRestoreBackup}
          onLockNow={() => {
            setShowSecurity(false);
            setIsLocked(true);
          }}
          onWipeAll={handleWipeAll}
          onClose={() => setShowSecurity(false)}
        />
      )}
    </div>
  );
};
