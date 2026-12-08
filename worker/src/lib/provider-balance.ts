/** Known billing rejections, distinct from transient provider rate limits. */
export function isProviderBalanceFailure(code: string | null | undefined, message: string | null | undefined) {
  if ([
    "provider_insufficient_credits",
    "credit_balance_exhausted",
    "insufficient_quota",
    "billing_hard_limit_reached",
    "insufficient_credits",
    "insufficient_credit",
    "http_402",
  ].includes(code?.toLowerCase() ?? "")) {
    return true;
  }
  const text = message ?? "";
  return /credit balance is too low/i.test(text) ||
    /^(?:429\s+)?You have no credits remaining(?:[.!]|$)/i.test(text) ||
    /you do not have enough credits to run this task/i.test(text) ||
    /^This request(?:'s maximum cost exceeds your available credits| requires more credits)\b/i.test(text) ||
    /^The OpenRouter API key has insufficient remaining spending allowance\b/i.test(text) ||
    /^Insufficient credits(?:\.|!|\s|$)/i.test(text) ||
    /\binsufficient_credit\b/i.test(text) ||
    /\bthis video requires \d+ credits\b/i.test(text) ||
    /OpenRouter [^:\n]*failed with HTTP 402:/i.test(text) ||
    /Scribe transcription failed \(HTTP 402\)/i.test(text);
}
