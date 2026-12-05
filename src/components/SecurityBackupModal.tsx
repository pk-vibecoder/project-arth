import React, { useEffect, useState } from 'react';
import { Download, Fingerprint, Lock, Trash2, Upload, X } from 'lucide-react';
import { createEncryptedBackup, restoreEncryptedBackup, type BackupEnvelope } from '../security/crypto';
import { isBiometricAvailable, registerBiometric } from '../security/webauthn';
import type { VaultData } from '../storage/db';

interface Props {
  vaultData: VaultData;
  biometricEnabled: boolean;
  onToggleBiometric: (credId: string | undefined) => Promise<void>;
  onRestoreData: (data: VaultData, passcode: string) => Promise<void>;
  onLockNow: () => void;
  onWipeAll: () => Promise<void>;
  onClose: () => void;
}

export const SecurityBackupModal: React.FC<Props> = ({
  vaultData,
  biometricEnabled,
  onToggleBiometric,
  onRestoreData,
  onLockNow,
  onWipeAll,
  onClose,
}) => {
  const [passcode, setPasscode] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);

  useEffect(() => {
    isBiometricAvailable().then(setBioAvailable);
  }, []);

  async function handleExport() {
    setError('');
    setStatus('');
    if (passcode.length < 6) {
      setError('Enter your passcode (min 6 chars) to encrypt the backup file.');
      return;
    }
    const envelope = await createEncryptedBackup(vaultData, passcode);
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cfo-backup-${new Date().toISOString().slice(0, 10)}.cfoenc`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus('Encrypted backup downloaded (.cfoenc).');
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setStatus('');
    if (passcode.length < 6) {
      setError('Enter the backup passcode first.');
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const envelope = JSON.parse(text) as BackupEnvelope;
      const restored = await restoreEncryptedBackup<VaultData>(envelope, passcode);
      await onRestoreData(restored, passcode);
      setStatus('Encrypted backup restored into your local vault.');
    } catch {
      setError('Failed to decrypt backup. Check passcode and file.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleBiometricToggle() {
    setError('');
    if (biometricEnabled) {
      await onToggleBiometric(undefined);
      setStatus('Face ID / Touch ID disabled.');
      return;
    }
    try {
      const credId = await registerBiometric();
      await onToggleBiometric(credId);
      setStatus('Face ID / Touch ID enabled for quick resume.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Biometric setup failed.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md bg-[#131620] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-[#6E56CF] font-semibold">Security &amp; Backup</p>
            <h2 className="text-lg font-semibold text-white mt-0.5">Local Encrypted Vault</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-full bg-white/5 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {status && (
          <div className="p-3 rounded-2xl bg-[#22C55E]/10 border border-[#22C55E]/25 text-xs text-[#22C55E]">
            {status}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/25 text-xs text-[#EF4444]">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onLockNow}
            className="w-full py-3 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4 text-[#6E56CF]" />
            Lock App Now (Auto-locks after 1 min hidden)
          </button>

          {bioAvailable && (
            <button
              type="button"
              onClick={handleBiometricToggle}
              className="w-full py-3 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Fingerprint className="w-4 h-4 text-[#6E56CF]" />
              {biometricEnabled ? 'Disable Face ID / Touch ID' : 'Enable Face ID / Touch ID'}
            </button>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-[#0B0D12] border border-white/10 space-y-3">
          <p className="text-xs font-medium text-slate-300">Encrypted Backup (.cfoenc)</p>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Enter passcode to encrypt / decrypt backup"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#131620] border border-white/10 text-xs text-white focus:outline-none focus:border-[#6E56CF]"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="py-2.5 px-3 rounded-xl bg-[#6E56CF] text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
            <label className="py-2.5 px-3 rounded-xl bg-white/10 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Restore
              <input type="file" accept=".cfoenc,application/json" onChange={handleImport} className="sr-only" />
            </label>
          </div>
        </div>

        <button
          type="button"
          onClick={async () => {
            await onWipeAll();
          }}
          className="w-full py-2.5 px-4 rounded-2xl border border-[#EF4444]/30 text-[#EF4444] text-xs font-medium flex items-center justify-center gap-2 hover:bg-[#EF4444]/10"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Wipe All Local Data
        </button>
      </div>
    </div>
  );
};
