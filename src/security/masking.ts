/**
 * Privacy masking helper for any future AI features:
 * strips account numbers, UPI handles, phone numbers, PAN, and person names.
 */

export function maskFinancialText(input: string): string {
  let out = input;
  // Mask UPI handles (e.g. name@okicici)
  out = out.replace(/[a-zA-Z0-9._-]+@[a-zA-Z]+/g, '[UPI_ID]');
  // Mask long account / reference / card numbers (8+ digits)
  out = out.replace(/\b\d{8,18}\b/g, '[ACCT_REF]');
  // Mask Indian 10-digit mobile numbers
  out = out.replace(/\b[6-9]\d{9}\b/g, '[PHONE]');
  // Mask PAN numbers (ABCDE1234F)
  out = out.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[PAN]');
  return out;
}

export function maskDescriptionForAI(description: string, knownNames: string[] = []): string {
  let masked = maskFinancialText(description);
  for (const name of knownNames) {
    const clean = name.trim();
    if (clean.length >= 3) {
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      masked = masked.replace(new RegExp(escaped, 'gi'), '[NAME]');
    }
  }
  return masked;
}
