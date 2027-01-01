/**
 * TypeScript port of the battle-tested OCR receipt parser from
 * VidexPulseExpenseTracker (RegexParserStrategy.kt + LocalOcrPipeline.kt).
 *
 * Key rules preserved:
 * - Multi-currency detection (INR, USD, EUR, GBP, CAD, AUD, SGD, AED, etc.)
 * - Indian Rupee OCR artifact fix: ML Kit/OCR often reads '₹' as leading '7'
 *   (e.g., "7500" -> 500, "71,499" -> 1499, "711,008.15" -> 11008.15)
 * - Excludes bank account last-4 digits, UPI/UTR IDs, phone numbers, years (2020-2035),
 *   and auxiliary balances ("available balance", "security deposit")
 * - Parses slash-dash notation ("3724/-") and English word amounts ("Five Hundred")
 */

export type ParsedBill = {
  merchantName: string;
  amount: number;
  currency: string;
  billingCycle: "Monthly" | "Yearly" | "Quarterly" | "Weekly";
  category: string;
  isRecurring: boolean;
  receiptDate: string; // ISO YYYY-MM-DD
  nextRenewalDate: string; // ISO YYYY-MM-DD
  confidence: number;
  rawText: string;
};

const INDIAN_CONTEXT_REGEX =
  /\b(INR|Rs\.?|GST|CGST|SGST|IGST|UPI|UTR|Settlement|Settlements|Settled|NEFT|IMPS|RTGS|IFSC|Rupees|Paytm|PhonePe|GPay|Razorpay|BharatPe|BillDesk|State Bank|HDFC|ICICI|Axis|Kotak|@ok|@ybl|@ibl|@paytm|HSN|SAC|India)\b|₹|\/-/i;

const CURRENCY_PREFIX_REGEX =
  /(A\$|C\$|CA\$|S\$|NZ\$|R\$|US\$|HK\$|[₹$€£¥₩฿₺]|\bRs\.?|\bINR\b|\bUSD\b|\bEUR\b|\bGBP\b|\bJPY\b|\bCAD\b|\bAUD\b|\bSGD\b|\bCHF\b|\bCNY\b|\bHKD\b|\bNZD\b|\bKRW\b|\bAED\b|\bSAR\b|\bZAR\b|\bBRL\b|\bMYR\b|\bRM\b)\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)/gi;

const CURRENCY_TRAILING_REGEX =
  /\b([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)\s*([₹$€£¥₩฿₺]|\bRs\.?|\bINR\b|\bUSD\b|\bEUR\b|\bGBP\b|\bCAD\b|\bAUD\b|\bSGD\b|\bAED\b|\bSAR\b)/gi;

const SLASH_DASH_REGEX =
  /(?:[₹$€£¥]|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{3})*|[0-9]+(?:\.[0-9]{1,2})?)\s*\/-/i;

const STANDALONE_AMOUNT_REGEX =
  /(?<!\d)(?<!Bank\s)(?<!ID\s)(?<!UPI\s)(?<!\.)\b([0-9]{1,4}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]{1,6}(?:\.[0-9]{1,2})?)\b(?!\s*digits)(?!\d)/gi;

const COMMON_INDIAN_TIERS = new Set([
  29, 49, 59, 69, 79, 89, 99, 119, 129, 149, 179, 195, 199, 239, 249, 299, 349,
  399, 449, 499, 549, 599, 649, 699, 749, 799, 899, 999, 1199, 1299, 1499,
  1599, 1799, 1999, 2499, 2999, 3999, 4999,
]);

const AUXILIARY_KEYWORDS = [
  "sd available",
  "security deposit",
  "previous balance",
  "opening balance",
  "closing balance",
  "advance balance",
  "tax credit",
  "carry forward",
  "available balance",
  "avl bal",
  "wallet balance",
];

const METADATA_KEYWORDS = [
  "tel. no",
  "tel:",
  "phone:",
  "mob:",
  "mobile:",
  "address:",
  "inv. no",
  "invoice no",
  "gstin",
  "ifsc:",
  "utr",
  "vpa",
  "transaction id",
  "transaction no",
  "txn id",
  "ref no",
  "reference no",
  "order id",
  "upi transaction",
  "google transaction",
  "terminal id",
  "batch no",
  "approval code",
];

const PRIORITY_LABELS = [
  "total receipt amount",
  "grand total",
  "total amount",
  "amount paid",
  "total paid",
  "net payable",
  "you paid",
  "amount due",
  "total due",
  "amount(rs)",
  "amount (rs)",
  "amount:",
  "total:",
  "total",
  "amount",
];

function parseInternationalNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    normalized =
      cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",")) {
    const afterLastComma = cleaned.slice(cleaned.lastIndexOf(",") + 1);
    const commaCount = (cleaned.match(/,/g) ?? []).length;
    normalized =
      afterLastComma.length === 2 && commaCount === 1
        ? cleaned.replace(",", ".")
        : cleaned.replace(/,/g, "");
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function isLikelyYear(val: number): boolean {
  return Number.isInteger(val) && val >= 2020 && val <= 2035;
}

function isIndianContext(text: string): boolean {
  if (INDIAN_CONTEXT_REGEX.test(text)) return true;
  const sevenPrefixed =
    text.match(/\b7[0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2}\b/g) ?? [];
  return sevenPrefixed.length >= 2;
}

function mapCurrency(symbol: string, rawText: string): string {
  const clean = symbol.toUpperCase().trim();
  if (clean === "₹" || clean === "RS" || clean === "RS." || clean === "INR") return "INR";
  if (clean === "$" || clean === "US$" || clean === "USD") return "USD";
  if (clean === "€" || clean === "EUR") return "EUR";
  if (clean === "£" || clean === "GBP") return "GBP";
  if (clean === "¥" || clean === "JPY") return "JPY";
  if (clean === "CA$" || clean === "C$" || clean === "CAD") return "CAD";
  if (clean === "A$" || clean === "AU$" || clean === "AUD") return "AUD";
  if (clean === "S$" || clean === "SGD") return "SGD";
  if (clean === "RM" || clean === "MYR") return "MYR";
  if (["AED", "SAR", "CHF", "CNY", "HKD", "NZD", "KRW", "BRL", "ZAR"].includes(clean)) {
    return clean;
  }
  return isIndianContext(rawText) ? "INR" : "USD";
}

function detectCurrency(rawText: string): string {
  CURRENCY_PREFIX_REGEX.lastIndex = 0;
  const prefix = CURRENCY_PREFIX_REGEX.exec(rawText);
  if (prefix?.[1]) return mapCurrency(prefix[1], rawText);

  CURRENCY_TRAILING_REGEX.lastIndex = 0;
  const trailing = CURRENCY_TRAILING_REGEX.exec(rawText);
  if (trailing?.[2]) return mapCurrency(trailing[2], rawText);

  return isIndianContext(rawText) ? "INR" : "USD";
}

function normalizeAmount(
  amountStr: string,
  hasExplicitSymbol: boolean,
  indian: boolean,
  multiSeven: boolean,
): number | null {
  const trimmed = amountStr.trim();
  const value = parseInternationalNumber(trimmed);
  if (value === null || value <= 0) return null;
  if (hasExplicitSymbol) return value;

  if ((indian || multiSeven) && trimmed.startsWith("7") && trimmed.length >= 3) {
    const stripped = parseInternationalNumber(trimmed.slice(1).replace(/^[, ]+/, ""));
    if (stripped !== null && stripped > 0) {
      const hasComma = trimmed.includes(",");
      const hasDecimal = trimmed.includes(".");
      const commaPrefixLen = hasComma ? trimmed.indexOf(",") : 0;
      const intLen = trimmed.split(".")[0].length;

      if (multiSeven) return stripped;
      if (hasComma && (commaPrefixLen === 2 || commaPrefixLen === 3)) return stripped;
      if (!hasComma && hasDecimal && intLen >= 3 && intLen <= 5) return stripped;
      if (!hasComma && intLen >= 3 && intLen <= 5) {
        const sInt = Math.trunc(stripped);
        if ((sInt >= 100 && sInt % 50 === 0) || COMMON_INDIAN_TIERS.has(sInt) || intLen === 5) {
          return stripped;
        }
      }
    }
  }

  return value;
}

function extractAmountFromWords(text: string): number | null {
  const map: Record<string, number> = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  };
  const words = text
    .toLowerCase()
    .replace(/\b(and|rupees|dollars|euros|pounds|only)\b/g, " ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let current = 0;
  let total = 0;
  let found = false;

  for (const w of words) {
    if (w in map) {
      current += map[w];
      found = true;
    } else if (w === "hundred") {
      current = (current || 1) * 100;
      found = true;
    } else if (w === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
      found = true;
    } else if (w === "lakh" || w === "lakhs") {
      total += (current || 1) * 100000;
      current = 0;
      found = true;
    }
  }

  total += current;
  return found && total > 0 ? total : null;
}

function isMetadataOrAccountLine(line: string, prevLine = ""): boolean {
  const lower = line.toLowerCase();
  if (AUXILIARY_KEYWORDS.some((k) => lower.includes(k))) return true;
  if (METADATA_KEYWORDS.some((k) => lower.includes(k))) return true;
  if (/(\bxxxx\b|\*{4}|•{4}|\.{4})/i.test(lower)) return true;
  if (/\b[6-9]\d{9}\b/.test(line)) return true;
  const bankWords = ["state bank", "hdfc", "icici", "axis", "sbi", "kotak", "chase", "bank", "a/c", "card ending"];
  if (bankWords.some((k) => prevLine.toLowerCase().includes(k)) && /^\d{4}$/.test(line.trim())) {
    return true;
  }
  return false;
}

function extractAmount(rawText: string): number {
  const indian = isIndianContext(rawText);
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const filteredLines = lines.filter(
    (line, i) => !isMetadataOrAccountLine(line, lines[i - 1] ?? ""),
  );
  // If single-line OCR text got completely filtered (e.g. contains "UPI transaction ID ..."),
  // strip only the bank/UPI tail instead of discarding the entire payment text.
  const usefulLines =
    filteredLines.length > 0
      ? filteredLines
      : [
          rawText
            .replace(/(?:state bank of india|hdfc|icici|axis|kotak|sbi)\s+\d{3,6}/gi, " ")
            .replace(/(?:upi|txn|transaction|ref|utr)\s*(?:transaction\s*)?(?:id|no)?[:\s]*\d+/gi, " "),
        ];

  const sevenCount = usefulLines.reduce(
    (acc, line) =>
      acc + (line.match(/\b7[0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2}\b/g)?.length ?? 0),
    0,
  );
  const multiSeven = sevenCount >= 2;

  // Priority 1: Explicit Total / Amount Paid lines (bottom-up)
  for (const line of [...usefulLines].reverse()) {
    const lower = line.toLowerCase();
    if (
      PRIORITY_LABELS.some((l) => lower.includes(l)) &&
      !lower.includes("subtotal") &&
      !lower.includes("sub total")
    ) {
      const sd = SLASH_DASH_REGEX.exec(line);
      if (sd?.[1]) {
        const v = normalizeAmount(sd[1], false, indian, multiSeven);
        if (v && !isLikelyYear(v)) return v;
      }
      CURRENCY_PREFIX_REGEX.lastIndex = 0;
      const cp = CURRENCY_PREFIX_REGEX.exec(line);
      if (cp?.[2]) {
        const v = normalizeAmount(cp[2], true, indian, multiSeven);
        if (v && !isLikelyYear(v)) return v;
      }
      STANDALONE_AMOUNT_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      let last: number | null = null;
      while ((match = STANDALONE_AMOUNT_REGEX.exec(line)) !== null) {
        const v = normalizeAmount(match[1], false, indian, multiSeven);
        if (v && v >= 1 && !isLikelyYear(v)) last = v;
      }
      if (last !== null) return last;
    }
  }

  // Priority 2: Explicit currency symbols top-to-bottom
  for (const line of usefulLines) {
    CURRENCY_PREFIX_REGEX.lastIndex = 0;
    const cp = CURRENCY_PREFIX_REGEX.exec(line);
    if (cp?.[2]) {
      const v = normalizeAmount(cp[2], true, indian, multiSeven);
      if (v && !isLikelyYear(v)) return v;
    }
    CURRENCY_TRAILING_REGEX.lastIndex = 0;
    const ct = CURRENCY_TRAILING_REGEX.exec(line);
    if (ct?.[1]) {
      const v = normalizeAmount(ct[1], true, indian, multiSeven);
      if (v && !isLikelyYear(v)) return v;
    }
  }

  // Priority 3: Slash-dash & word amounts
  const sdAll = SLASH_DASH_REGEX.exec(usefulLines.join("\n"));
  if (sdAll?.[1]) {
    const v = normalizeAmount(sdAll[1], false, indian, multiSeven);
    if (v && !isLikelyYear(v)) return v;
  }
  const wordVal = extractAmountFromWords(rawText);
  if (wordVal) return wordVal;

  // Priority 4: Standalone fallback
  for (const line of usefulLines) {
    STANDALONE_AMOUNT_REGEX.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = STANDALONE_AMOUNT_REGEX.exec(line)) !== null) {
      const v = normalizeAmount(m[1], false, indian, multiSeven);
      if (v && v >= 10 && !isLikelyYear(v)) return v;
    }
  }

  return 0;
}

function extractMerchant(rawText: string): string {
  const m = rawText.match(
    /(?:paid to|charged by|payment to|sent to|debited for|billed by|bill from|invoice from|subscription to|vendor|merchant|\bto:?)\s+([A-Za-z0-9 &.\-]{2,40}?)(?=\s+(?:via|ref|on|using|vpa|upi|amount|debited|dated|\bRs\b|[₹$€£]|OCT|NOV|DEC|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|\d{2,}|\n|$))/i,
  );
  if (m?.[1] && m[1].trim().length >= 2) return m[1].trim();

  const known = [
    "Amazon", "Netflix", "Spotify", "Google", "Adobe", "Notion", "Dropbox",
    "Canva", "OpenAI", "ChatGPT", "Claude", "GitHub", "Microsoft", "AWS",
    "Slack", "Hotstar", "Swiggy", "Zomato", "Flipkart", "YouTube", "Apple",
    "Airtel", "Jio", "Uber",
  ];
  for (const k of known) {
    if (rawText.toLowerCase().includes(k.toLowerCase())) return k;
  }

  return "General Expense";
}

function inferBillingCycle(text: string): ParsedBill["billingCycle"] {
  const lower = text.toLowerCase();
  if (/annual|yearly|\/yr|\/year|per year/.test(lower)) return "Yearly";
  if (/quarterly|every 3 months/.test(lower)) return "Quarterly";
  if (/weekly|\/wk|per week/.test(lower)) return "Weekly";
  return "Monthly";
}

function classifyCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/spotify|netflix|disney|hulu|youtube|hotstar|prime video|sonyliv|zee5/.test(lower)) return "Entertainment";
  if (/google|adobe|notion|dropbox|canva|openai|chatgpt|claude/.test(lower)) return "Productivity";
  if (/amazon|walmart|target|flipkart|swiggy|zomato|shop/.test(lower)) return "Shopping";
  if (/office|microsoft|azure|slack|github|aws|settlement/.test(lower)) return "Business";
  if (/tax/.test(lower)) return "Tax Deductible";
  return "General";
}

function parseReceiptDate(text: string): string {
  const iso = text.match(/\b(\d{4})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function calculateNextRenewal(isoDate: string, cycle: ParsedBill["billingCycle"]): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const today = new Date();
  let guard = 0;
  while (d <= today && guard < 120) {
    if (cycle === "Yearly") d.setUTCFullYear(d.getUTCFullYear() + 1);
    else if (cycle === "Quarterly") d.setUTCMonth(d.getUTCMonth() + 3);
    else if (cycle === "Weekly") d.setUTCDate(d.getUTCDate() + 7);
    else d.setUTCMonth(d.getUTCMonth() + 1);
    guard++;
  }
  return d.toISOString().slice(0, 10);
}

export function parseReceiptText(rawText: string): ParsedBill {
  const merchantName = extractMerchant(rawText);
  const amount = extractAmount(rawText);
  const currency = detectCurrency(rawText);
  const billingCycle = inferBillingCycle(rawText);
  const category = classifyCategory(`${rawText} ${merchantName}`);
  const isRecurring = /subscription|renewal|recurring|autopay|auto-debit|annual|yearly|monthly/i.test(rawText);
  const receiptDate = parseReceiptDate(rawText);
  const nextRenewalDate = calculateNextRenewal(receiptDate, billingCycle);

  let confidence = 0.25;
  if (merchantName !== "General Expense") confidence += 0.35;
  if (amount > 0) confidence += 0.25;
  if (rawText.trim().length > 40) confidence += 0.15;

  return {
    merchantName,
    amount,
    currency,
    billingCycle,
    category,
    isRecurring,
    receiptDate,
    nextRenewalDate,
    confidence: Math.min(1, Number(confidence.toFixed(2))),
    rawText,
  };
}
