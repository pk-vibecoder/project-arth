import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AssetItem,
  Category,
  ConfirmedRecurringItem,
  FinancialProfile,
  GoalItem,
  LoanItem,
  RecoveryChoice,
  RedemptionAssumptions,
  Transaction,
  UpcomingBill,
} from '../engine/types';
import { defaultRedemptionAssumptions } from '../engine/goals';
import {
  decryptJson,
  deriveAesKey,
  encryptJson,
  generateSaltB64,
  type EncryptedPayload,
} from '../security/crypto';

export interface VaultData {
  profile: FinancialProfile;
  loans: LoanItem[];
  assets: AssetItem[];
  transactions: Transaction[];
  merchantRules: Record<string, Category>;
  goals: GoalItem[];
  redemptionAssumptions: RedemptionAssumptions;
  upcomingBills: UpcomingBill[];
  recoveryChoice: RecoveryChoice | null;
  minBufferPaise: number;
  confirmedRecurring: ConfirmedRecurringItem[];
  ignoredRecurringSignatures: string[];
}

interface VaultMeta {
  id: 'vault_meta';
  saltB64: string;
  verifier: EncryptedPayload;
  biometricCredentialId?: string;
}

interface VaultRecord {
  id: 'financial_data';
  payload: EncryptedPayload;
}

interface EncryptedCfoDb extends DBSchema {
  meta: {
    key: 'vault_meta';
    value: VaultMeta;
  };
  vault: {
    key: 'financial_data';
    value: VaultRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<EncryptedCfoDb>> | null = null;

export function getDb(): Promise<IDBPDatabase<EncryptedCfoDb>> {
  if (!dbPromise) {
    dbPromise = openDB<EncryptedCfoDb>('cfo-encrypted-vault-v1', 1, {
      upgrade(db) {
        db.createObjectStore('meta', { keyPath: 'id' });
        db.createObjectStore('vault', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

export function createEmptyVaultData(): VaultData {
  return {
    profile: {
      id: 'primary',
      monthlyIncomePaise: 0,
      rentPaise: 0,
      emiObligationsPaise: 0,
      insuranceMonthlyPaise: 0,
      sipCommittedPaise: 0,
      bankBalancePaise: 0,
      onboardingCompleted: false,
      isSampleData: false,
    },
    loans: [],
    assets: [],
    transactions: [],
    merchantRules: {},
    goals: [],
    redemptionAssumptions: defaultRedemptionAssumptions(),
    upcomingBills: [],
    recoveryChoice: null,
    minBufferPaise: 2500000, // ₹25,000 default
    confirmedRecurring: [],
    ignoredRecurringSignatures: [],
  };
}

export async function getVaultMeta(): Promise<VaultMeta | null> {
  const db = await getDb();
  return (await db.get('meta', 'vault_meta')) ?? null;
}

export async function initializeEncryptedVault(passcode: string): Promise<{
  key: CryptoKey;
  data: VaultData;
}> {
  const db = await getDb();
  const saltB64 = generateSaltB64();
  const key = await deriveAesKey(passcode, saltB64);
  const verifier = await encryptJson({ check: 'CFO_VAULT_OK' }, key);
  const emptyData = createEmptyVaultData();
  const payload = await encryptJson(emptyData, key);

  const tx = db.transaction(['meta', 'vault'], 'readwrite');
  await tx.objectStore('meta').put({ id: 'vault_meta', saltB64, verifier });
  await tx.objectStore('vault').put({ id: 'financial_data', payload });
  await tx.done;

  return { key, data: emptyData };
}

export async function unlockEncryptedVault(passcode: string): Promise<{
  key: CryptoKey;
  data: VaultData;
}> {
  const db = await getDb();
  const meta = await db.get('meta', 'vault_meta');
  if (!meta) {
    throw new Error('Vault not initialized.');
  }

  const key = await deriveAesKey(passcode, meta.saltB64);
  try {
    const ver = await decryptJson<{ check: string }>(meta.verifier, key);
    if (ver.check !== 'CFO_VAULT_OK') {
      throw new Error('Invalid passcode');
    }
  } catch {
    throw new Error('Incorrect passcode.');
  }

  const record = await db.get('vault', 'financial_data');
  if (!record) {
    return { key, data: createEmptyVaultData() };
  }
  const rawData = await decryptJson<Partial<VaultData>>(record.payload, key);
  const empty = createEmptyVaultData();
  const data: VaultData = {
    profile: rawData.profile ?? empty.profile,
    loans: rawData.loans ?? [],
    assets: rawData.assets ?? [],
    transactions: rawData.transactions ?? [],
    merchantRules: rawData.merchantRules ?? {},
    goals: rawData.goals ?? [],
    redemptionAssumptions: rawData.redemptionAssumptions ?? empty.redemptionAssumptions,
    upcomingBills: rawData.upcomingBills ?? [],
    recoveryChoice: rawData.recoveryChoice ?? null,
    minBufferPaise: rawData.minBufferPaise ?? empty.minBufferPaise,
    confirmedRecurring: rawData.confirmedRecurring ?? [],
    ignoredRecurringSignatures: rawData.ignoredRecurringSignatures ?? [],
  };
  return { key, data };
}

export async function saveEncryptedVault(data: VaultData, key: CryptoKey): Promise<void> {
  const db = await getDb();
  const payload = await encryptJson(data, key);
  await db.put('vault', { id: 'financial_data', payload });
}

export async function saveBiometricCredentialId(credentialId: string | undefined): Promise<void> {
  const db = await getDb();
  const meta = await db.get('meta', 'vault_meta');
  if (!meta) return;
  await db.put('meta', { ...meta, biometricCredentialId: credentialId });
}

export async function wipeEncryptedVault(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['meta', 'vault'], 'readwrite');
  await tx.objectStore('meta').clear();
  await tx.objectStore('vault').clear();
  await tx.done;
}
