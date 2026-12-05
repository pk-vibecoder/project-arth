/**
 * Web Crypto API (AES-GCM + PBKDF2-SHA-256) encryption for local-only storage and backups.
 */

const PBKDF2_ITERATIONS = 310_000;

export interface EncryptedPayload {
  ivB64: string;
  ciphertextB64: string;
}

export interface BackupEnvelope {
  app: 'CFO';
  version: 1;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  exportedAt: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSaltB64(): string {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return toBase64(salt);
}

export async function deriveAesKey(passcode: string, saltB64: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  const salt = fromBase64(saltB64);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson<T>(data: T, key: CryptoKey): Promise<EncryptedPayload> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    encoded,
  );
  return {
    ivB64: toBase64(iv),
    ciphertextB64: toBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptJson<T>(payload: EncryptedPayload, key: CryptoKey): Promise<T> {
  const iv = fromBase64(payload.ivB64);
  const ciphertext = fromBase64(payload.ciphertextB64);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    ciphertext.buffer as ArrayBuffer,
  );
  const decoded = new TextDecoder().decode(plainBuffer);
  return JSON.parse(decoded) as T;
}

export async function createEncryptedBackup<T>(data: T, passcode: string): Promise<BackupEnvelope> {
  const saltB64 = generateSaltB64();
  const key = await deriveAesKey(passcode, saltB64);
  const encrypted = await encryptJson(data, key);
  return {
    app: 'CFO',
    version: 1,
    saltB64,
    ivB64: encrypted.ivB64,
    ciphertextB64: encrypted.ciphertextB64,
    exportedAt: new Date().toISOString(),
  };
}

export async function restoreEncryptedBackup<T>(
  envelope: BackupEnvelope,
  passcode: string,
): Promise<T> {
  if (envelope.app !== 'CFO' || envelope.version !== 1) {
    throw new Error('Invalid backup file format.');
  }
  const key = await deriveAesKey(passcode, envelope.saltB64);
  return decryptJson<T>({ ivB64: envelope.ivB64, ciphertextB64: envelope.ciphertextB64 }, key);
}
