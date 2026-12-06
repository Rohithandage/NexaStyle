// INR-based exchange rates (1 INR = X <currency>), same source the storefront
// uses to display prices, so the amount charged matches what the shopper saw.
const RATE_API = 'https://open.er-api.com/v6/latest/INR';
const TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Used only until the first successful fetch (kept in step with frontend/src/utils/currency.js)
const FALLBACK_RATES = {
  INR: 1,
  USD: 0.0112,
  GBP: 0.0085,
  EUR: 0.0097,
  CAD: 0.0157,
  AUD: 0.0172,
  CNY: 0.080,
  JPY: 1.74,
  SGD: 0.0146,
  AED: 0.0411,
  NZD: 0.0195,
  CHF: 0.0090
};

let rates = { ...FALLBACK_RATES };
let fetchedAt = 0;
let inFlight = null;

async function getRates() {
  if (Date.now() - fetchedAt < TTL_MS) return rates;
  if (!inFlight) {
    inFlight = (async () => {
      try {
        const res = await fetch(RATE_API, { signal: AbortSignal.timeout(5000) });
        const data = await res.json();
        if (data && data.rates && data.rates.USD) {
          rates = { ...FALLBACK_RATES, ...data.rates, INR: 1 };
          fetchedAt = Date.now();
        }
      } catch (e) {
        console.warn('Exchange rates: fetch failed, using cached/fallback rates:', e.message);
      } finally {
        inFlight = null;
      }
    })();
  }
  await inFlight;
  return rates;
}

/**
 * Convert an amount between currencies. Throws if a rate is unknown, so we
 * never charge an unconverted number in the wrong currency.
 */
async function convertCurrency(amount, from, to) {
  const value = parseFloat(amount);
  const f = (from || 'INR').toUpperCase();
  const t = (to || 'INR').toUpperCase();
  if (f === t) return Math.round(value * 100) / 100;
  const r = await getRates();
  if (!r[f] || !r[t]) {
    throw new Error(`No exchange rate available for ${f} -> ${t}`);
  }
  return Math.round(((value / r[f]) * r[t]) * 100) / 100;
}

module.exports = { getRates, convertCurrency };
