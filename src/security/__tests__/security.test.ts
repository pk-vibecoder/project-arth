import { describe, expect, it } from 'vitest';
import {
  createEncryptedBackup,
  decryptJson,
  deriveAesKey,
  encryptJson,
  generateSaltB64,
  restoreEncryptedBackup,
} from '../crypto';
import { maskDescriptionForAI, maskFinancialText } from '../masking';

describe('Web Crypto AES-GCM vault & backup encryption', () => {
  it('encrypts and decrypts JSON with the right passcode and rejects wrong passcode', async () => {
    const salt = generateSaltB64();
    const key = await deriveAesKey('MyStrongPass99', salt);
    const secretPayload = { monthlyIncomePaise: 15000000, bankBalancePaise: 35000000 };

    const encrypted = await encryptJson(secretPayload, key);
    expect(encrypted.ciphertextB64).not.toContain('15000000');

    const decrypted = await decryptJson<typeof secretPayload>(encrypted, key);
    expect(decrypted).toEqual(secretPayload);

    const wrongKey = await deriveAesKey('WrongPasscode', salt);
    await expect(decryptJson(encrypted, wrongKey)).rejects.toThrow();
  });

  it('creates and restores an encrypted .cfoenc backup envelope', async () => {
    const data = { loans: [{ name: 'Home Loan', outstandingPaise: 100000000 }] };
    const envelope = await createEncryptedBackup(data, 'BackupPass123');
    expect(envelope.app).toBe('CFO');
    expect(envelope.version).toBe(1);

    const restored = await restoreEncryptedBackup<typeof data>(envelope, 'BackupPass123');
    expect(restored).toEqual(data);

    await expect(restoreEncryptedBackup(envelope, 'WrongPass')).rejects.toThrow();
  });
});

describe('AI privacy masking', () => {
  it('masks UPI handles, account numbers, mobile numbers, PAN, and personal names', () => {
    const raw = 'UPI/123456789012/DR/ANITA SHARMA/anita@okicici/9876543210/ABCDE1234F';
    const masked = maskDescriptionForAI(raw, ['Anita Sharma']);
    expect(masked).not.toContain('123456789012');
    expect(masked).not.toContain('anita@okicici');
    expect(masked).not.toContain('9876543210');
    expect(masked).not.toContain('ABCDE1234F');
    expect(masked).not.toContain('ANITA SHARMA');
    expect(masked).toContain('[UPI_ID]');
    expect(masked).toContain('[ACCT_REF]');
    expect(masked).toContain('[NAME]');
    expect(maskFinancialText('Acct 998877665544')).toBe('Acct [ACCT_REF]');
  });
});
