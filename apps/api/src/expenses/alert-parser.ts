/**
 * 📩 Reads ONE bank alert (SMS or email) → a transaction, with plain patterns — NO AI.
 * Bank alerts are private, so they never go to an AI model; Indian banks use a few fixed formats:
 *   "Rs.349.00 debited from a/c **1234 to VPA swiggy@icici on 15-12-26. UPI Ref 633512345671"
 *   "Thank you for using your HDFC Bank Credit Card ending 1234 for Rs 2499.00 at AMAZON on 06-12-2026 18:45:12"
 * Not a transaction (OTP, offers, "will be debited", declined…) → null.
 */

export interface ParsedAlert {
  amount: number;
  type: 'debit' | 'credit';
  merchant: string;
  account?: string; // "HDFC ••1234"
  date: Date; // exact time when we know it
  noTime: boolean;
  category: string;
  /** the payment line itself, long numbers hidden — shown as the entry's description */
  description: string;
}

const BANKS: [RegExp, string][] = [
  [/\bhdfc\b/i, 'HDFC'],
  [/\bicici\b/i, 'ICICI'],
  [/\b(sbi|state bank)\b/i, 'SBI'],
  [/\baxis\b/i, 'Axis'],
  [/\bkotak\b/i, 'Kotak'],
  [/\byes ?bank\b/i, 'Yes Bank'],
  [/\bidfc\b/i, 'IDFC First'],
  [/\bindusind\b/i, 'IndusInd'],
  [/\b(pnb|punjab national)\b/i, 'PNB'],
  [/\b(bob|bank of baroda)\b/i, 'Bank of Baroda'],
  [/\bcanara\b/i, 'Canara'],
  [/\bfederal\b/i, 'Federal'],
  [/\bunion bank\b/i, 'Union Bank'],
  [/\b(au small|au bank)\b/i, 'AU Bank'],
  [/\bamex|american express\b/i, 'Amex'],
  [/\bone ?card\b/i, 'OneCard'],
];

/** merchant words → category (only used when YOU haven't taught it a category yet) */
const KEYWORDS: [RegExp, string][] = [
  [
    /swiggy|zomato|restaurant|cafe|hotel|biryani|dominos|pizza|kfc|mcdonald|starbucks|eatsure/i,
    'Food',
  ],
  [
    /blinkit|zepto|bigbasket|big basket|dmart|d-mart|kirana|supermarket|ratnadeep|more retail|jiomart|instamart|grocer/i,
    'Groceries',
  ],
  [/uber|\bola\b|olacabs|rapido|metro|namma yatri|redbus|auto/i, 'Transport'],
  [
    /petrol|fuel|\bhp\b|hpcl|indian ?oil|iocl|bharat petroleum|bpcl|shell/i,
    'Fuel',
  ],
  [
    /amazon|flipkart|myntra|ajio|meesho|nykaa|croma|reliance digital|lifestyle|decathlon/i,
    'Shopping',
  ],
  [
    /electricity|tsspdcl|tsnpdcl|bescom|tneb|msedcl|airtel|\bjio\b|vodafone|\bvi\b|act fibernet|broadband|\bdth\b|tata play|recharge|gas|water bill/i,
    'Bills',
  ],
  [
    /netflix|spotify|hotstar|prime video|youtube|bookmyshow|pvr|inox|zee5|sonyliv/i,
    'Entertainment',
  ],
  [
    /apollo|pharmacy|medplus|netmeds|1mg|pharmeasy|hospital|clinic|diagnostic|lab/i,
    'Health',
  ],
  [
    /makemytrip|goibibo|irctc|indigo|air india|vistara|akasa|cleartrip|oyo|airbnb/i,
    'Travel',
  ],
  [/school|college|tuition|udemy|coursera|byju/i, 'Education'],
  [/\brent\b/i, 'Rent'],
];

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};
const IST_MS = 330 * 60_000;

const money = (s: string) =>
  Math.round(Number(s.replace(/,/g, '')) * 100) / 100;

/** "UPI/RAVI KIRANA STORE/" · "swiggy@icici" → "Ravi Kirana Store" · "Swiggy" */
function tidyName(raw: string): string {
  let s = raw.trim();
  if (/^[\w.-]+@[\w.-]+$/.test(s)) {
    s = s.split('@')[0].replace(/[._-]+/g, ' '); // a bare UPI id → its name part ("ravi.kumar@ybl" → "ravi kumar")
    const digits = (s.match(/\d/g) ?? []).length;
    if (digits > 3 || digits > s.length / 3) return ''; // "paytmqr2810050501…" / a phone number → no name
  }
  s = s
    .replace(/\S+@\S+/g, '')
    .replace(/\b(upi|vpa|imps|neft|rtgs|pos|ref(no)?|info)\b[:/-]*/gi, '')
    .replace(/[^\p{L}\p{N}&.' -]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  if (!s) return '';
  return s.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (m) => m.toUpperCase());
}

/** dates written in the alert: 15-12-26 · 15/12/2026 · 03-Dec-26 · 08Dec26 · 06-12-2026 18:45:12 (India time) */
function dateInText(text: string): { date: Date; hasTime: boolean } | null {
  const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  let d: number | undefined, m: number | undefined, y: number | undefined;
  let rest = '';
  let hit = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b(.{0,15})/.exec(text);
  if (hit)
    [d, m, y, rest] = [
      Number(hit[1]),
      Number(hit[2]) - 1,
      year(hit[3]),
      hit[4],
    ];
  else {
    hit = /\b(\d{1,2})[- ]?([A-Za-z]{3})[a-z]*[- ,]?(\d{2,4})\b(.{0,15})/.exec(
      text,
    );
    if (hit && MONTHS[hit[2].toLowerCase()] !== undefined)
      [d, m, y, rest] = [
        Number(hit[1]),
        MONTHS[hit[2].toLowerCase()],
        year(hit[3]),
        hit[4],
      ];
  }
  if (d === undefined || m === undefined || y === undefined || d > 31 || m > 11)
    return null;
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(rest) ?? null;
  let hh = 12;
  let mm = 0;
  if (t) {
    hh = Number(t[1]) % 24;
    mm = Number(t[2]);
    if (t[4]?.toLowerCase() === 'pm' && hh < 12) hh += 12;
    if (t[4]?.toLowerCase() === 'am' && hh === 12) hh = 0;
  }
  const date = new Date(Date.UTC(y, m, d, hh, mm) - IST_MS);
  return isNaN(date.getTime()) ? null : { date, hasTime: !!t };
}

/** "Dear Customer, Rs.349.00 has been debited from account 1760 to VPA x@y RAVI on 15-12-26." → a tidy line, long numbers hidden */
function describe(core: string): string {
  return core
    .replace(
      /^(dear (customer|sir|madam|user)[^,]*,?|greetings[^.]*\.?|we wish to inform you that)\s*/i,
      '',
    )
    .replace(/\b(\d{4,})(\d{4})\b/g, '••$2') // 50100123456789 → ••6789 (refs, accounts)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

export function categoryFor(
  merchant: string,
  type: 'debit' | 'credit',
  text = '',
): string {
  const all = `${merchant} ${text}`;
  if (
    /\b(self|own account|to savings|credit card (bill|payment)|card payment|cred\b|bill ?desk.*card)/i.test(
      all,
    )
  )
    return 'Transfer';
  if (type === 'credit') {
    if (/salary|sal cr|payroll/i.test(all)) return 'Salary';
    if (/refund|reversal|reversed|cashback/i.test(all)) return 'Refund';
    if (/interest/i.test(all)) return 'Interest';
    return 'Other';
  }
  for (const [re, c] of KEYWORDS) if (re.test(merchant)) return c;
  return 'Other';
}

export function parseAlert(input: {
  text: string;
  from?: string;
  receivedAt: Date;
}): ParsedAlert | null {
  const text = input.text.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  // 🎯 the payment sentence: emails end with "never share your OTP", "great offers…" — judge ONLY the
  // part around the first money word, never the footer
  const at = text.search(
    /\b(debited|credited|spent|sent|paid|withdrawn|withdrawal|purchase|received|deposited|refund(ed)?|reversed|(used|using) .{0,60}\bfor\b|txn of|transaction of)\b/i,
  );
  if (at === -1) return null;
  // the sentence with the money word + the next one (reference no. / date) — the footer stays out
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z"(])/);
  let pos = 0;
  let k = 0;
  while (k < sentences.length - 1 && pos + sentences[k].length < at)
    pos += sentences[k++].length + 1;
  const core = sentences.slice(k, k + 2).join(' ');
  // ❌ not a real transaction
  if (
    /\b(otp|one[- ]time password|verification code|will be debited|is due|due date|declined|failed|unsuccessful|request(ed)? money|collect request|cashback (of|up ?to)|apply now|pre-?approved|eligible)\b/i.test(
      core,
    )
  )
    return null;

  const debitAt = core.search(
    /\b(debited|debit(ed)? for|spent|sent|paid|withdrawn|withdrawal|purchase|(used|using) .{0,60}\bfor\b|txn of|transaction of)\b/i,
  );
  const creditAt = core.search(
    /\b(credited|received|deposited|refund(ed)?|reversed|added to)\b/i,
  );
  if (debitAt === -1 && creditAt === -1) return null;
  const type: 'debit' | 'credit' =
    creditAt !== -1 && (debitAt === -1 || creditAt < debitAt)
      ? 'credit'
      : 'debit';

  // amount: "Rs.1,240.50" / "INR 85,000.00" / "₹349" — or SBI's "debited by 640.0"
  const amt =
    /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(core) ??
    /\b(?:debited|credited)\s+(?:by|for|with)\s+([\d,]+(?:\.\d{1,2})?)/i.exec(
      text,
    );
  if (!amt) return null;
  const amount = money(amt[1]);
  if (!(amount > 0) || amount > 1e9) return null;

  // who
  const who =
    /\binfo:?\s*([A-Z0-9][\w &.'*-]{2,40}?)(?=\s*\.|,|\s+avl|$)/i.exec(
      core,
    )?.[1] ?? // ICICI cards: "Info: AMAZON PAY INDIA."
    /\bto\s+vpa\s+\S+@\S+\s+(?!on\b)([A-Z][A-Z0-9 &.'-]{2,40}?)(?=\s+on\b|\.|\s+ref|$)/i.exec(
      core,
    )?.[1] ??
    /\bat\s+(?!\d{1,2}:\d{2})([A-Z0-9][\w &.'*-]{2,40}?)(?=\s+on\b|\s+via\b|\.|,|$)/i.exec(
      core,
    )?.[1] ??
    /;\s*([A-Z][\w &.'-]{2,40}?)\s+credited/i.exec(core)?.[1] ??
    /\btrf to\s+([\w &.'-]{2,40}?)(?=\s+ref|\s+on\b|\.|$)/i.exec(core)?.[1] ??
    /upi\/(?:p2[ma]\/)?\d+\/([\w &.'-]{2,40}?)(?=\s+(?:not|on|ref|avl)\b|[/.?]|$)/i.exec(
      core,
    )?.[1] ??
    /\bto\s+(?:vpa\s+)?(\S+@[\w.-]*\w)/i.exec(core)?.[1] ??
    /\b(?:by|from)\s+(?:neft|imps|rtgs|upi)?[-\s]*([A-Z][\w &.'-]{2,40}?)(?=\s+on\b|\s+ref|\.|,|$)/i.exec(
      core,
    )?.[1] ??
    /\bto\s+([A-Z][\w &.'-]{2,40}?)(?=\s+on\b|\s+ref|\.|$)/i.exec(core)?.[1] ??
    '';
  // a name after the UPI id? "to VPA x@y NAME on" — else the readable part of the UPI id
  const merchant =
    tidyName(who) ||
    tidyName(
      /\b(?:to|from|by)\s+(?:vpa\s+)?(\S+@[\w.-]+)/i.exec(core)?.[1] ?? '',
    );

  // which account / card
  const last4 =
    /\b(?:a\/?c|acct|account|ac|card)\b(?:\s*(?:no\.?|number|ending(?:\s+with)?))?[\s:]*[x*•.]*\s*(\d{3,4})\b/i.exec(
      text,
    )?.[1];
  // the SENDER first; then the text WITHOUT UPI ids ("swiggy@icici" is the shop's bank, not mine)
  const plain = text.replace(/\S+@\S+/g, ' ');
  const loose = (re: RegExp) => new RegExp(re.source.replace(/\\b/g, ''), 'i'); // "hdfcbank.net" has no word gap
  const bank = (BANKS.find(([re]) => loose(re).test(input.from ?? '')) ??
    BANKS.find(([re]) => re.test(plain)))?.[1];
  const account =
    bank || last4
      ? [bank ?? 'Bank', last4 ? `••${last4}` : ''].filter(Boolean).join(' ')
      : undefined;

  // when: the alert arrives within seconds → its arrival time is the exact time,
  // unless the text names a clearly different day (a delayed alert)
  const said = dateInText(core);
  let date = input.receivedAt;
  let noTime = false;
  if (
    said &&
    Math.abs(said.date.getTime() - input.receivedAt.getTime()) > 36 * 3600_000
  ) {
    date = said.date;
    noTime = !said.hasTime;
  }

  return {
    amount,
    type,
    merchant,
    account,
    date,
    noTime,
    category: categoryFor(merchant, type, core),
    description: describe(core),
  };
}
