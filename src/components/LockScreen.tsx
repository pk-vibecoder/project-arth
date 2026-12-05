import React, { useEffect, useState } from 'react';
import { Fingerprint, Lock, ShieldCheck, Upload } from 'lucide-react';
import { restoreEncryptedBackup, type BackupEnvelope } from '../security/crypto';
import { isBiometricAvailable, verifyBiometric } from '../security/webauthn';
import type { VaultData } from '../storage/db';

interface Props {
  isInitialized: boolean;
  hasBiometric: boolean;
  biometricCredentialId?: string;
  canBiometricResume: boolean;
  onCreateVault: (passcode: string) => Promise<void>;
  onUnlockVault: (passcode: string) => Promise<void>;
  onBiometricResume: () => void;
  onRestoreBackup: (data: VaultData, passcode: string) => Promise<void>;
}

export const LockScreen: React.FC<Props> = ({
  isInitialized,
  hasBiometric,
  biometricCredentialId,
  canBiometricResume,
  onCreateVault,
  onUnlockVault,
  onBiometricResume,
  onRestoreBackup,
}) => {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bioSupported, setBioSupported] = useState(false);

  useEffect(() => {
    isBiometricAvailable().then(setBioSupported);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!isInitialized) {
      if (passcode.length < 6) {
        setError('Passcode must be at least 6 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setError('Passcodes do not match.');
        return;
      }
      setBusy(true);
      try {
        await onCreateVault(passcode);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to initialize vault.');
      } finally {
        setBusy(false);
      }
    } else {
      setBusy(true);
      try {
        await onUnlockVault(passcode);
        setPasscode('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Incorrect passcode.');
      } finally {
        setBusy(false);
      }
    }
  }

  async function handleFaceId() {
    if (!biometricCredentialId) return;
    setError('');
    try {
      const ok = await verifyBiometric(biometricCredentialId);
      if (ok) onBiometricResume();
    } catch {
      setError('Face ID / Touch ID verification failed. Use your passcode.');
    }
  }

  async function handleBackupRestore(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (passcode.length < 6) {
      setError('Enter your backup passcode above (min 6 chars) before selecting the backup file.');
      e.target.value = '';
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      const envelope = JSON.parse(text) as BackupEnvelope;
      const data = await restoreEncryptedBackup<VaultData>(envelope, passcode);
      await onRestoreBackup(data, passcode);
    } catch {
      setError('Could not decrypt backup. Verify the passcode and .cfoenc file.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F5F7FA] flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-3xl bg-[#131620] border border-white/[0.08] p-7 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#6E56CF]/15 border border-[#6E56CF]/30 flex items-center justify-center text-[#6E56CF]">
            {isInitialized ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
          </div>
          <h1 className="text-xl font-semibold text-white tracking-tight">
            {isInitialized ? 'CFO Locked' : 'Secure Your CFO Vault'}
          </h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            {isInitialized
              ? 'Enter your passcode to decrypt your local financial vault.'
              : 'All data stays on this device and is encrypted with AES-256-GCM. Without your passcode, it cannot be read.'}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/25 text-xs text-[#EF4444] text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            required
            autoFocus
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={isInitialized ? 'Enter passcode' : 'Create passcode (min 6 chars)'}
            className="w-full px-4 py-3.5 rounded-2xl bg-[#0B0D12] border border-white/10 text-white text-sm tracking-wider focus:outline-none focus:border-[#6E56CF]"
          />
          {!isInitialized && (
            <input
              type="password"
              required
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Confirm passcode"
              className="w-full px-4 py-3.5 rounded-2xl bg-[#0B0D12] border border-white/10 text-white text-sm tracking-wider focus:outline-none focus:border-[#6E56CF]"
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full py-3.5 rounded-2xl bg-[#6E56CF] hover:bg-[#5E46BF] text-white text-sm font-semibold transition disabled:opacity-50"
          >
            {busy ? 'Decrypting...' : isInitialized ? 'Unlock' : 'Create Encrypted Vault'}
          </button>
        </form>

        {isInitialized && hasBiometric && bioSupported && canBiometricResume && (
          <button
            type="button"
            onClick={handleFaceId}
            className="w-full py-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-2 transition"
          >
            <Fingerprint className="w-4 h-4 text-[#6E56CF]" />
            Unlock with Face ID / Touch ID
          </button>
        )}

        {!isInitialized && (
          <label className="w-full py-2.5 px-3 rounded-2xl border border-dashed border-white/15 hover:border-[#6E56CF] text-xs text-slate-400 hover:text-white flex items-center justify-center gap-2 cursor-pointer transition">
            <Upload className="w-3.5 h-3.5 text-[#6E56CF]" />
            <span>Restore from Encrypted Backup (.cfoenc)</span>
            <input type="file" accept=".cfoenc,application/json" onChange={handleBackupRestore} className="sr-only" />
          </label>
        )}
      </div>
    </div>
  );
};
