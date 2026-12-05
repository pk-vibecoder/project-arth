/**
 * Optional Face ID / Touch ID (WebAuthn Platform Authenticator) helper.
 * Used for convenient in-session biometric unlock; AES-GCM key remains derived from passcode.
 */

export async function isBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerBiometric(): Promise<string> {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  crypto.getRandomValues(userId);

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'CFO Personal Finance', id: window.location.hostname },
      user: {
        id: userId,
        name: 'cfo-device-owner',
        displayName: 'CFO Owner',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) throw new Error('Biometric registration cancelled.');
  const bytes = new Uint8Array(cred.rawId);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export async function verifyBiometric(credentialIdB64: string): Promise<boolean> {
  const bin = atob(credentialIdB64);
  const rawId = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) rawId[i] = bin.charCodeAt(i);

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [{ id: rawId, type: 'public-key' }],
      userVerification: 'required',
      timeout: 60_000,
    },
  });

  return Boolean(assertion);
}
