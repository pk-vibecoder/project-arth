import type { Category } from './types';

export function extractMerchantKey(description: string): string {
  const raw = description.trim().toLowerCase();
  if (!raw) return 'unknown';

  // Extract merchant/employer segment from Indian bank & UPI narrations:
  // Handles slashes, hyphens, pipes, asterisks, and filters out bank codes / IFSC / transfer prefixes.
  const noise = new Set([
    'upi', 'dr', 'cr', 'neft', 'neft cr', 'neft dr', 'imps', 'rtgs', 'ft',
    'pos', 'atm', 'atw', 'nwd', 'bil', 'nach', 'nach dr', 'nach cr', 'nach tp',
    'ach', 'ach d', 'ach c', 'ach dr', 'ach cr', 'tp ach', 'ecs', 'ecs dr', 'ecs cr',
    'ib billpay dr', 'ib billpay', 'billpay', 'autopay', 'si',
    'vps', 'ips', 'atd', 'by transfer', 'to transfer',
    'inb', 'mb', 'rev', 'trf',
  ]);

  // Special case: HDFC/bank Credit Card AutoPay e.g. "CC 000489377XXXXXX6416 AUTOPAY SI-MAD"
  const ccMatch = raw.match(/\bcc\s+\d*x+(\d{4})\b/i);
  if (ccMatch) {
    return `credit card ${ccMatch[1]}`;
  }

  const parts = raw
    .split(/[\/\-|*]+/)
    .map((p) => p.trim())
    .filter((p) => {
      if (!p || /^\d+$/.test(p)) return false;
      if (noise.has(p)) return false;
      // Skip IFSC codes (e.g. HDFC0000123, SBIN0001234) and pure ref tokens
      if (/^[a-z]{4}0[a-z0-9]{6}$/i.test(p)) return false;
      // Skip masked account/card/VPA tokens (e.g. *************.brk@validyes)
      if (/^\*{3,}/.test(p)) return false;
      return true;
    });

  // Prefer clearing/corporate entity over personal name in FT lines (e.g. "FT- 1326...-PIYUSH JA-5750...- BSE CLEARING LIMITED -")
  const candidate =
    parts.find((p) => /(clearing|limited|ltd|corp|bank|finserv|capital|housing|cred|zerodha|airtel|jio|apple)/i.test(p) && !p.includes('@')) ??
    parts.find((p) => !p.includes('@') && p.length >= 3) ??
    parts[0] ??
    raw;
  return (
    candidate
      .replace(/^(ach\s*d|ach\s*c|ach\s*dr|nach\s*dr|nach\s*tp|tp\s*ach|ecs\s*dr|ib\s*billpay\s*dr|billpay|autopay)\s+/g, '')
      .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, '')
      .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*\d{0,4}\b/g, '')
      .replace(/\b\d{4,}\b/g, '')
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 32) || 'unknown'
  );
}

const KEYWORD_RULES: Array<{ keywords: string[]; category: Category }> = [
  {
    keywords: ['swiggy', 'zomato', 'eatsure', 'dominos', 'pizza', 'mcdonald', 'kfc', 'starbucks', 'cafe', 'chai', 'restaurant', 'biryani', 'bakery'],
    category: 'Food & Dining',
  },
  {
    keywords: ['dmart', 'd-mart', 'bigbasket', 'blinkit', 'zepto', 'instamart', 'kirana', 'supermarket', 'grocery', 'grocer', 'milk', 'dairy', 'nature basket', 'vegetable', 'fruit', 'friut', 'general stor', 'mart '],
    category: 'Groceries',
  },
  {
    keywords: ['uber', 'ola', 'rapido', 'roppen', 'petrol', 'petroleum', 'diesel', 'fuel', 'hpcl', 'bpcl', 'iocl', 'coco bp', 'shell', 'metro', 'fastag', 'irctc', 'indigo'],
    category: 'Transport & Fuel',
  },
  {
    keywords: ['msedcl', 'mahavitaran', 'electricity', 'airtel', 'jio', 'vi ', 'vodafone', 'act ', 'broadband', 'mngl', 'gas', 'water', 'tata power', 'bescom'],
    category: 'Utilities & Bills',
  },
  {
    keywords: ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'croma', 'reliance digital', 'decathlon', 'mall', 'zudio'],
    category: 'Shopping',
  },
  {
    keywords: ['apollo', 'medplus', 'pharmacy', 'hospital', 'clinic', 'doctor', 'diagnostic', '1mg', 'pharmeasy', 'practo', 'medical', 'medico', 'generic', 'wellness', 'multispeciali'],
    category: 'Health & Medical',
  },
  {
    keywords: ['rent', 'nobroker', 'mygate', 'society', 'maintenance'],
    category: 'Rent & Housing',
  },
  {
    keywords: ['netflix', 'spotify', 'prime', 'hotstar', 'youtube', 'apple', 'google play', 'cult', 'gym'],
    category: 'Subscriptions',
  },
  {
    keywords: ['zerodha', 'groww', 'kuvera', 'coin', 'sip', 'mutual fund', 'iccl', 'indian clearing', 'bse star', 'bse clearing', 'nps', 'ppf'],
    category: 'Investments & SIP',
  },
  {
    keywords: ['emi', 'loan', 'hdfc ltd', 'bajaj finserv', 'nach', 'tatacapital', 'tatacaphous', 'yes bank', 'cred club', 'cred.club', 'cred utility', 'dreamplug', 'autopay si'],
    category: 'EMI & Debt',
  },
];

function isIndividualUpi(description: string): boolean {
  const lower = description.toLowerCase();
  if (!lower.includes('upi')) return false;
  // Individual UPI handles or person transfers without known corporate keywords
  return (
    /@(okicici|okhdfcbank|oksbi|okaxis|ybl|ibl|axl|paytm)/.test(lower) ||
    /upi[\/\-][a-z]+\s[a-z]+/.test(lower) ||
    lower.startsWith('upi')
  );
}

export function categorizeTransaction(
  description: string,
  amountPaise: number,
  type: 'debit' | 'credit',
  learnedRules: Record<string, Category>,
): Category {
  if (type === 'credit') {
    return 'Income';
  }

  const merchantKey = extractMerchantKey(description);
  if (learnedRules[merchantKey]) {
    return learnedRules[merchantKey];
  }

  const lower = description.toLowerCase();
  for (const rule of KEYWORD_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.category;
    }
  }

  // Rule: UPI payments under ₹100 (< 10000 paise) to individuals default to "Small and Habit"
  if (amountPaise < 10000 && isIndividualUpi(description)) {
    return 'Small and Habit';
  }

  return 'Uncategorized';
}
