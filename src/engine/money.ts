/**
 * Pure integer-paise money utilities with Indian number grouping.
 * Never performs floating-point arithmetic on money values.
 */

export function rupeesToPaise(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return 0;
    return Math.round(input * 100);
  }
  const cleaned = input.replace(/[₹,\s]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '--') return 0;

  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(unsigned);
  if (!match) return 0;

  const whole = parseInt(match[1], 10);
  const fracRaw = (match[2] ?? '').padEnd(2, '0').slice(0, 2);
  const frac = parseInt(fracRaw || '0', 10);
  const paise = whole * 100 + frac;
  return negative ? -paise : paise;
}

export function formatIndianDigits(wholeRupees: number): string {
  const abs = Math.abs(Math.trunc(wholeRupees));
  const str = String(abs);
  if (str.length <= 3) return str;
  const lastThree = str.slice(-3);
  const rest = str.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${grouped},${lastThree}`;
}

export function formatINR(paise: number, showPaise = false): string {
  const intPaise = Math.trunc(paise);
  const negative = intPaise < 0;
  const absPaise = Math.abs(intPaise);
  const wholeRupees = Math.trunc(absPaise / 100);
  const remPaise = absPaise % 100;

  const grouped = formatIndianDigits(wholeRupees);
  const prefix = negative ? '-₹' : '₹';
  if (!showPaise && remPaise === 0) {
    return `${prefix}${grouped}`;
  }
  if (!showPaise) {
    // Round to nearest rupee using integer arithmetic
    const roundedRupees = remPaise >= 50 ? wholeRupees + 1 : wholeRupees;
    return `${prefix}${formatIndianDigits(roundedRupees)}`;
  }
  return `${prefix}${grouped}.${String(remPaise).padStart(2, '0')}`;
}

export function formatCompactINR(paise: number): string {
  const absRupees = Math.trunc(Math.abs(paise) / 100);
  const sign = paise < 0 ? '-' : '';
  if (absRupees >= 10000000) {
    const crTenths = Math.trunc((absRupees * 10) / 10000000);
    return `${sign}₹${Math.trunc(crTenths / 10)}.${crTenths % 10}Cr`;
  }
  if (absRupees >= 100000) {
    const lTenths = Math.trunc((absRupees * 10) / 100000);
    return `${sign}₹${Math.trunc(lTenths / 10)}.${lTenths % 10}L`;
  }
  return formatINR(paise);
}
