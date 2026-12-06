// Country to Currency mapping
const COUNTRY_CURRENCY_MAP = {
  'USA': 'USD',
  'United States': 'USD',
  'US': 'USD',
  'UK': 'GBP',
  'United Kingdom': 'GBP',
  'GB': 'GBP',
  'Canada': 'CAD',
  'CA': 'CAD',
  'Europe': 'EUR',
  'EU': 'EUR',
  'Germany': 'EUR',
  'DE': 'EUR',
  'France': 'EUR',
  'FR': 'EUR',
  'Italy': 'EUR',
  'IT': 'EUR',
  'Spain': 'EUR',
  'ES': 'EUR',
  'Netherlands': 'EUR',
  'NL': 'EUR',
  'Belgium': 'EUR',
  'BE': 'EUR',
  'Austria': 'EUR',
  'AT': 'EUR',
  'Portugal': 'EUR',
  'PT': 'EUR',
  'India': 'INR',
  'IN': 'INR'
};

// Default currency (fallback)
const DEFAULT_CURRENCY = 'USD';
const DEFAULT_COUNTRY = 'United States';

// All base prices in the database (product price, sizes, bundle price, coupon amount)
// are stored in Indian Rupees.
export const BASE_CURRENCY = 'INR';

// ---------------------------------------------------------------------------
// Exchange rates (1 INR = X <currency>)
// Live rates are fetched from a free API and cached in localStorage. These
// fallback values are only used until the first successful fetch.
// ---------------------------------------------------------------------------
const EXCHANGE_RATE_API = 'https://open.er-api.com/v6/latest/INR';
const EXCHANGE_RATE_CACHE_KEY = 'exchangeRatesINR';
const EXCHANGE_RATE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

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

let exchangeRates = { ...FALLBACK_RATES };

try {
  const storedRates = JSON.parse(localStorage.getItem(EXCHANGE_RATE_CACHE_KEY) || 'null');
  if (storedRates && storedRates.rates) {
    exchangeRates = { ...FALLBACK_RATES, ...storedRates.rates };
  }
} catch (e) {
  console.warn('Failed to load exchange rates from localStorage:', e);
}

/**
 * Fetch live INR exchange rates (cached for 12 hours).
 * Dispatches 'currencyChanged' once fresh rates arrive so prices re-render.
 */
export const loadExchangeRates = async (force = false) => {
  try {
    const stored = JSON.parse(localStorage.getItem(EXCHANGE_RATE_CACHE_KEY) || 'null');
    if (!force && stored && stored.fetchedAt && Date.now() - stored.fetchedAt < EXCHANGE_RATE_TTL_MS) {
      return exchangeRates;
    }
  } catch (e) {
    // ignore cache read errors and fetch fresh rates
  }

  try {
    const res = await fetch(EXCHANGE_RATE_API);
    const data = await res.json();
    if (data && data.rates && data.rates.USD) {
      exchangeRates = { ...FALLBACK_RATES, ...data.rates, INR: 1 };
      try {
        localStorage.setItem(
          EXCHANGE_RATE_CACHE_KEY,
          JSON.stringify({ rates: data.rates, fetchedAt: Date.now() })
        );
      } catch (e) {
        // storage full / blocked - rates still live in memory
      }
      window.dispatchEvent(new Event('currencyChanged'));
    }
  } catch (e) {
    console.warn('Failed to fetch exchange rates, using cached/fallback rates:', e);
  }
  return exchangeRates;
};

/**
 * Convert an amount between two currencies using INR-based rates.
 * Returns the original amount if a rate is unknown.
 */
export const convertCurrency = (amount, fromCurrency = BASE_CURRENCY, toCurrency = null) => {
  if (amount === null || amount === undefined || amount === '') return amount;
  const value = parseFloat(amount);
  if (isNaN(value)) return amount;

  const from = (fromCurrency || BASE_CURRENCY).toUpperCase();
  const to = (toCurrency || getUserCurrency() || BASE_CURRENCY).toUpperCase();
  if (from === to) return value;

  const fromRate = exchangeRates[from];
  const toRate = exchangeRates[to];
  if (!fromRate || !toRate) return value;

  const converted = (value / fromRate) * toRate;
  return Math.round(converted * 100) / 100;
};

/**
 * Convert an INR amount into the user's selected currency.
 */
export const convertFromINR = (amount, toCurrency = null) =>
  convertCurrency(amount, BASE_CURRENCY, toCurrency);

/**
 * Return a copy of a coupon with the discount that applies to the user's
 * currency/country: the country-specific discount if the admin set one,
 * otherwise the base discount (fixed amounts converted from INR).
 * Pass the coupon as it came from the API, not an already-localized copy.
 * The server applies the same rules (backend/routes/orders.js).
 */
export const localizeCoupon = (coupon) => {
  if (!coupon) return coupon;
  // eslint-disable-next-line no-use-before-define
  const local = getCouponDiscountForCountry(coupon);
  const discount = local && local.discount !== undefined && local.discount !== null && !isNaN(local.discount)
    ? Number(local.discount)
    : 0; // no discount configured for this country
  return {
    ...coupon,
    discount,
    discountType: (local && local.discountType) || coupon.discountType || 'percentage'
  };
};

// Currency symbol cache (will be populated from API)
let currencySymbolCache = {
  'USD': '$',
  'GBP': '£',
  'CAD': 'C$',
  'EUR': '€',
  'INR': '₹'
};

// Function to update currency symbol cache from API data
export const updateCurrencySymbolCache = (currencies) => {
  if (currencies && Array.isArray(currencies)) {
    const previousAdjustments = JSON.stringify(priceAdjustmentCache);
    const nextAdjustments = {};
    currencies.forEach(cc => {
      if (cc.currency && cc.currencySymbol) {
        currencySymbolCache[cc.currency.toUpperCase()] = cc.currencySymbol;
      }
      if (cc.currency) {
        const adjustment = parseFloat(cc.priceAdjustment) || 0;
        if (adjustment) nextAdjustments[cc.currency.toUpperCase()] = adjustment;
      }
    });
    priceAdjustmentCache = nextAdjustments;
    // Also store in localStorage for persistence
    try {
      localStorage.setItem('currencySymbolCache', JSON.stringify(currencySymbolCache));
      localStorage.setItem(PRICE_ADJUSTMENT_CACHE_KEY, JSON.stringify(priceAdjustmentCache));
    } catch (e) {
      console.warn('Failed to store currency cache in localStorage:', e);
    }
    // Re-render prices if the admin changed an extra amount since last visit
    if (previousAdjustments !== JSON.stringify(priceAdjustmentCache)) {
      window.dispatchEvent(new Event('currencyChanged'));
    }
  }
};

// ---------------------------------------------------------------------------
// Geolocation currency mode (Admin > Countries toggle).
// Pass the /api/settings/currencies response. When the admin has geolocation
// on, the backend returns only the visitor's country; lock the store to it.
// Returns true while geolocation mode is on.
// ---------------------------------------------------------------------------
export const GEO_CURRENCY_LOCK_KEY = 'geoCurrencyLocked';

export const isGeoCurrencyLocked = () => localStorage.getItem(GEO_CURRENCY_LOCK_KEY) === 'true';

export const applyGeoCurrency = (data) => {
  const geo = data && data.geoLocation;
  const item = data && Array.isArray(data.currencies) ? data.currencies[0] : null;
  if (!geo || !geo.enabled || !item) {
    // Mode turned off: keep the last currency, but let the shopper choose again
    localStorage.removeItem(GEO_CURRENCY_LOCK_KEY);
    return false;
  }

  const changed =
    localStorage.getItem('selectedCurrency') !== item.currency ||
    localStorage.getItem('userCountryCode') !== item.countryCode ||
    localStorage.getItem('userCountry') !== item.country;

  localStorage.setItem(GEO_CURRENCY_LOCK_KEY, 'true');
  localStorage.setItem('selectedCurrency', item.currency);
  localStorage.setItem('userCountry', item.country);
  localStorage.setItem('userCountryCode', item.countryCode);
  localStorage.removeItem('userCountryManual');

  if (changed) window.dispatchEvent(new Event('currencyChanged'));
  return true;
};

// ---------------------------------------------------------------------------
// Per-currency extra amount (set by admin in Country & Currency settings).
// Added on top of the converted price of every product, in that currency.
// ---------------------------------------------------------------------------
const PRICE_ADJUSTMENT_CACHE_KEY = 'currencyPriceAdjustments';
let priceAdjustmentCache = {};
try {
  priceAdjustmentCache = JSON.parse(localStorage.getItem(PRICE_ADJUSTMENT_CACHE_KEY) || '{}') || {};
} catch (e) {
  priceAdjustmentCache = {};
}

export const getPriceAdjustment = (currencyCode) => {
  if (!currencyCode) return 0;
  return priceAdjustmentCache[currencyCode.toUpperCase()] || 0;
};

const applyPriceAdjustment = (pricing) => {
  const adjustment = getPriceAdjustment(pricing.currency);
  if (!adjustment) return pricing;
  const add = (value) => {
    const num = parseFloat(value);
    if (value === null || value === undefined || value === '' || isNaN(num) || num <= 0) return value;
    return Math.round((num + adjustment) * 100) / 100;
  };
  return { ...pricing, price: add(pricing.price), discountPrice: add(pricing.discountPrice) };
};

// Load currency cache from localStorage on module load
try {
  const stored = localStorage.getItem('currencySymbolCache');
  if (stored) {
    currencySymbolCache = { ...currencySymbolCache, ...JSON.parse(stored) };
  }
} catch (e) {
  console.warn('Failed to load currency cache from localStorage:', e);
}

/**
 * Get currency symbol for a currency code
 * First checks cache (from API), then falls back to hardcoded values, then returns currency code
 */
export const getCurrencySymbol = (currencyCode) => {
  if (!currencyCode) return '';
  
  const code = currencyCode.toUpperCase();
  
  // Check cache first (includes API-fetched currencies)
  if (currencySymbolCache[code]) {
    return currencySymbolCache[code];
  }
  
  // Fallback to hardcoded symbols
  const hardcodedSymbols = {
    'USD': '$',
    'GBP': '£',
    'CAD': 'C$',
    'EUR': '€',
    'INR': '₹'
  };
  
  if (hardcodedSymbols[code]) {
    return hardcodedSymbols[code];
  }
  
  // If not found, return currency code (will be replaced by symbol once API is fetched)
  return code;
};

/**
 * Check if a country is in the supported country list
 */
export const isCountrySupported = (country) => {
  if (!country) return false;
  
  // Try exact match first
  if (COUNTRY_CURRENCY_MAP[country]) {
    return true;
  }
  
  // Try case-insensitive match
  const countryUpper = country.toUpperCase();
  for (const key of Object.keys(COUNTRY_CURRENCY_MAP)) {
    if (key.toUpperCase() === countryUpper) {
      return true;
    }
  }
  
  // Try partial match
  for (const key of Object.keys(COUNTRY_CURRENCY_MAP)) {
    if (country.toUpperCase().includes(key.toUpperCase()) || key.toUpperCase().includes(countryUpper)) {
      return true;
    }
  }
  
  return false;
};

/**
 * Get user's country from localStorage or browser
 */
export const getUserCountry = () => {
  // Try to get from localStorage first (set by analytics/tracking)
  const storedCountry = localStorage.getItem('userCountry');
  const storedCountryCode = localStorage.getItem('userCountryCode');
  
  if (storedCountry) {
    return {
      country: storedCountry,
      code: storedCountryCode || 'IN'
    };
  }
  
  // Fallback: Try to detect from browser
  try {
    // Method 1: Use timezone to infer country
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const timezoneToCountry = {
      'Asia/Kolkata': { country: 'India', code: 'IN' },
      'Asia/Calcutta': { country: 'India', code: 'IN' },
      'America/New_York': { country: 'United States', code: 'US' },
      'America/Chicago': { country: 'United States', code: 'US' },
      'America/Denver': { country: 'United States', code: 'US' },
      'America/Los_Angeles': { country: 'United States', code: 'US' },
      'Europe/London': { country: 'United Kingdom', code: 'GB' },
      'Europe/Paris': { country: 'France', code: 'FR' },
      'Europe/Berlin': { country: 'Germany', code: 'DE' },
      'America/Toronto': { country: 'Canada', code: 'CA' }
    };
    
    if (timezone && timezoneToCountry[timezone]) {
      return timezoneToCountry[timezone];
    }
    
    // Method 2: Use locale
    const locale = navigator.language || navigator.userLanguage;
    if (locale.includes('en-US')) {
      return { country: 'United States', code: 'US' };
    } else if (locale.includes('en-GB')) {
      return { country: 'United Kingdom', code: 'GB' };
    } else if (locale.includes('en-CA')) {
      return { country: 'Canada', code: 'CA' };
    } else if (locale.includes('de')) {
      return { country: 'Germany', code: 'DE' };
    } else if (locale.includes('fr')) {
      return { country: 'France', code: 'FR' };
    }
  } catch (e) {
    console.warn('Error detecting country:', e);
  }
  
  // Default fallback - return USD default for non-listed countries
  return { country: DEFAULT_COUNTRY || 'United States', code: 'US' };
};

/**
 * Get currency for a country
 * Returns USD for non-listed countries
 */
export const getCurrencyForCountry = (country) => {
  if (!country) {
    return DEFAULT_CURRENCY; // USD
  }
  
  // Try exact match first
  if (COUNTRY_CURRENCY_MAP[country]) {
    return COUNTRY_CURRENCY_MAP[country];
  }
  
  // Try case-insensitive match
  const countryUpper = country.toUpperCase();
  for (const [key, value] of Object.entries(COUNTRY_CURRENCY_MAP)) {
    if (key.toUpperCase() === countryUpper) {
      return value;
    }
  }
  
  // Try partial match
  for (const [key, value] of Object.entries(COUNTRY_CURRENCY_MAP)) {
    if (country.toUpperCase().includes(key.toUpperCase()) || key.toUpperCase().includes(countryUpper)) {
      return value;
    }
  }
  
  // Return USD for non-listed countries
  return DEFAULT_CURRENCY; // USD
};

/**
 * Get user's currency based on their country or selected currency
 */
export const getUserCurrency = () => {
  // First check if user has manually selected a currency
  const selectedCurrency = localStorage.getItem('selectedCurrency');
  if (selectedCurrency) {
    return selectedCurrency;
  }
  
  // Otherwise, use country-based detection
  const userCountry = getUserCountry();
  return getCurrencyForCountry(userCountry.country);
};

/**
 * Format price with currency symbol
 */
export const formatPrice = (price, currencyCode = null) => {
  if (price === null || price === undefined) return '';
  
  const currency = currencyCode || getUserCurrency();
  const symbol = getCurrencySymbol(currency);
  const formattedPrice = parseFloat(price).toFixed(2);
  
  // For INR, use Indian number formatting
  if (currency === 'INR') {
    return `${symbol}${parseFloat(price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  
  // For other currencies, use standard formatting
  return `${symbol}${parseFloat(price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/**
 * Get product price for user's country
 * Returns { price, discountPrice, currency, symbol }
 */
const getRawProductPrice = (product, country = null) => {
  // First check if user has manually selected a currency
  const selectedCurrency = localStorage.getItem('selectedCurrency');
  let currency = selectedCurrency;
  
  if (!currency) {
    // Otherwise, use country-based detection
    const userCountry = country || getUserCountry();
    currency = getCurrencyForCountry(userCountry.country);
  }
  
  const symbol = getCurrencySymbol(currency);
  
  // Check if product has country-specific pricing
  if (product.pricingByCountry && Array.isArray(product.pricingByCountry) && product.pricingByCountry.length > 0) {
    let countryPricing = null;
    const userCountry = country || getUserCountry();
    
    // If currency is manually selected, try to find pricing with that currency first
    if (selectedCurrency) {
      countryPricing = product.pricingByCountry.find(
        p => p && p.currency && p.currency.toUpperCase() === selectedCurrency.toUpperCase()
      );
    }
    
    // If not found by currency, try to find exact country match
    if (!countryPricing && userCountry && userCountry.country) {
      countryPricing = product.pricingByCountry.find(
        p => {
          if (!p || !p.country) return false;
          const pCountry = p.country.toLowerCase();
          const userCountryLower = userCountry.country ? userCountry.country.toLowerCase() : '';
          const userCodeLower = userCountry.code ? userCountry.code.toLowerCase() : '';
          return pCountry === userCountryLower || (userCodeLower && pCountry === userCodeLower);
        }
      );
    }
    
    // If not found, try partial country match
    if (!countryPricing && userCountry && userCountry.country) {
      countryPricing = product.pricingByCountry.find(
        p => {
          if (!p || !p.country || !userCountry.country) return false;
          const pCountry = p.country.toLowerCase();
          const userCountryLower = userCountry.country.toLowerCase();
          return pCountry.includes(userCountryLower) || userCountryLower.includes(pCountry);
        }
      );
    }
    
    if (countryPricing) {
      // Use the selected currency for display if manually selected, otherwise use pricing currency
      const displayCurrency = selectedCurrency || countryPricing.currency || currency;
      const sourceCurrency = countryPricing.currency || BASE_CURRENCY;
      return {
        price: countryPricing.price
          ? convertCurrency(countryPricing.price, sourceCurrency, displayCurrency)
          : convertCurrency(product.price, BASE_CURRENCY, displayCurrency),
        discountPrice: countryPricing.discountPrice
          ? convertCurrency(countryPricing.discountPrice, sourceCurrency, displayCurrency)
          : convertCurrency(product.discountPrice, BASE_CURRENCY, displayCurrency),
        currency: displayCurrency,
        symbol: getCurrencySymbol(displayCurrency),
        sizes: countryPricing.sizes || [],
        sourceCurrency
      };
    }
  }

  // Fallback: base product price is in INR, convert it to the user's currency
  return {
    price: convertCurrency(product.price, BASE_CURRENCY, currency),
    discountPrice: product.discountPrice
      ? convertCurrency(product.discountPrice, BASE_CURRENCY, currency)
      : product.discountPrice,
    currency: currency,
    symbol: symbol,
    sizes: [],
    sourceCurrency: BASE_CURRENCY
  };
};

/**
 * Get size-specific price for user's country
 */
const getRawSizePrice = (product, size, country = null) => {
  // Get base pricing (which already handles selected currency)
  const basePricing = getRawProductPrice(product, country);
  
  // Check if there's country-specific size pricing
  if (basePricing.sizes && basePricing.sizes.length > 0) {
    const sizePricing = basePricing.sizes.find(s => s.size === size);
    if (sizePricing) {
      const from = basePricing.sourceCurrency || basePricing.currency;
      return {
        price: convertCurrency(sizePricing.price, from, basePricing.currency),
        discountPrice: sizePricing.discountPrice
          ? convertCurrency(sizePricing.discountPrice, from, basePricing.currency)
          : sizePricing.discountPrice,
        currency: basePricing.currency,
        symbol: basePricing.symbol
      };
    }
  }
  
  // Fallback to product-level sizes
  if (product.sizes && product.sizes.length > 0) {
    const sizeObj = product.sizes.find(s => {
      const sizeName = typeof s === 'string' ? s : s.size;
      return sizeName === size;
    });
    
    if (sizeObj && typeof sizeObj === 'object' && sizeObj.price) {
      // Product-level size prices are stored in INR
      return {
        price: convertCurrency(sizeObj.price, BASE_CURRENCY, basePricing.currency),
        discountPrice: sizeObj.discountPrice
          ? convertCurrency(sizeObj.discountPrice, BASE_CURRENCY, basePricing.currency)
          : sizeObj.discountPrice,
        currency: basePricing.currency,
        symbol: basePricing.symbol
      };
    }
  }
  
  // Fallback to base pricing
  return {
    price: basePricing.price,
    discountPrice: basePricing.discountPrice,
    currency: basePricing.currency,
    symbol: basePricing.symbol
  };
};

/**
 * Get product price for user's country, including the admin's extra amount
 * for the selected currency. Returns { price, discountPrice, currency, symbol, sizes }
 */
export const getProductPriceForCountry = (product, country = null) =>
  applyPriceAdjustment(getRawProductPrice(product, country));

/**
 * Get size-specific price for user's country, including the extra amount.
 */
export const getSizePriceForCountry = (product, size, country = null) =>
  applyPriceAdjustment(getRawSizePrice(product, size, country));

/**
 * Get bundle/carousel offer price for a country
 * Returns the bundle price in the country's currency
 */
export const getBundlePriceForCountry = (offer, country = null) => {
  if (!offer) return null;
  
  const userCountry = country || getUserCountry();
  const selectedCurrency = localStorage.getItem('selectedCurrency');
  let currency = selectedCurrency;
  
  if (!currency && userCountry) {
    currency = getCurrencyForCountry(userCountry.country);
  }
  
  // Check if offer has country-specific pricing
  if (offer.pricingByCountry && Array.isArray(offer.pricingByCountry) && offer.pricingByCountry.length > 0) {
    let countryPricing = null;
    
    // Priority 1: If currency is manually selected, find the country for that currency first
    // Then match by country name (not currency) to ensure we only show offers for countries with pricing
    let targetCountry = null;
    if (selectedCurrency && userCountry) {
      // If user manually selected a currency, we need to find which country that currency belongs to
      // Check if the selected currency matches any pricingByCountry entry's currency
      const currencyMatch = offer.pricingByCountry.find(
        p => p && p.currency && p.currency.toUpperCase() === selectedCurrency.toUpperCase()
      );
      if (currencyMatch) {
        // Use the country from the currency match
        targetCountry = currencyMatch.country;
      } else {
        // If selected currency doesn't match any pricingByCountry entry, use user's detected country
        targetCountry = userCountry.country;
      }
    } else if (userCountry) {
      targetCountry = userCountry.country;
    }

    // Priority 2: Try to find exact country match (by country name, not currency)
    if (targetCountry) {
      const targetCountryLower = targetCountry.toLowerCase();
      countryPricing = offer.pricingByCountry.find(
        p => {
          if (!p || !p.country) return false;
          const pCountry = p.country.toLowerCase();
          const userCodeLower = userCountry?.code ? userCountry.code.toLowerCase() : '';
          return pCountry === targetCountryLower || 
                 (userCodeLower && pCountry === userCodeLower) ||
                 (userCountry?.country && pCountry === userCountry.country.toLowerCase());
        }
      );
    }
    
    // Priority 3: If still not found, try partial country match
    if (!countryPricing && targetCountry) {
      const targetCountryLower = targetCountry.toLowerCase();
      countryPricing = offer.pricingByCountry.find(
        p => {
          if (!p || !p.country) return false;
          const pCountry = p.country.toLowerCase();
          return pCountry.includes(targetCountryLower) || targetCountryLower.includes(pCountry);
        }
      );
    }
    
    if (countryPricing) {
      const sourceCurrency = countryPricing.currency || BASE_CURRENCY;
      const displayCurrency = selectedCurrency || sourceCurrency;
      return {
        bundlePrice: convertCurrency(countryPricing.bundlePrice, sourceCurrency, displayCurrency),
        currency: displayCurrency,
        symbol: getCurrencySymbol(displayCurrency)
      };
    }
    
    // If offer has pricingByCountry defined but no country match found, return null (offer not applicable)
    // This ensures that if China doesn't have pricing, the offer won't show even if India has pricing
    return null;
  }
  
  // If no pricingByCountry is defined, use default bundle price (stored in INR) converted
  return {
    bundlePrice: convertCurrency(offer.bundlePrice, BASE_CURRENCY, currency || 'USD'),
    currency: currency || 'USD',
    symbol: getCurrencySymbol(currency || 'USD')
  };
};

/**
 * Get coupon discount for a country
 * Returns the discount amount/percentage in the country's currency
 */
export const getCouponDiscountForCountry = (offer, country = null) => {
  if (!offer) return null;
  
  const userCountry = country || getUserCountry();
  const selectedCurrency = localStorage.getItem('selectedCurrency');
  let currency = selectedCurrency;
  
  if (!currency && userCountry) {
    currency = getCurrencyForCountry(userCountry.country);
  }
  
  // Check if offer has country-specific discount
  if (offer.discountByCountry && Array.isArray(offer.discountByCountry) && offer.discountByCountry.length > 0) {
    let countryDiscount = null;
    
    // If currency is manually selected, try to find discount with that currency first
    if (selectedCurrency) {
      countryDiscount = offer.discountByCountry.find(
        p => p && p.currency && p.currency.toUpperCase() === selectedCurrency.toUpperCase()
      );
    }
    
    // If not found by currency, try to find exact country match
    if (!countryDiscount && userCountry && userCountry.country) {
      countryDiscount = offer.discountByCountry.find(
        p => {
          if (!p || !p.country) return false;
          const pCountry = p.country.toLowerCase();
          const userCountryLower = userCountry.country ? userCountry.country.toLowerCase() : '';
          const userCodeLower = userCountry.code ? userCountry.code.toLowerCase() : '';
          return pCountry === userCountryLower || (userCodeLower && pCountry === userCodeLower);
        }
      );
    }
    
    // If not found, try partial country match
    if (!countryDiscount && userCountry && userCountry.country) {
      countryDiscount = offer.discountByCountry.find(
        p => {
          if (!p || !p.country || !userCountry.country) return false;
          const pCountry = p.country.toLowerCase();
          const userCountryLower = userCountry.country.toLowerCase();
          return pCountry.includes(userCountryLower) || userCountryLower.includes(pCountry);
        }
      );
    }
    
    if (countryDiscount) {
      const sourceCurrency = countryDiscount.currency || BASE_CURRENCY;
      const displayCurrency = selectedCurrency || sourceCurrency;
      return {
        discount: countryDiscount.discountType === 'percentage'
          ? countryDiscount.discount
          : convertCurrency(countryDiscount.discount, sourceCurrency, displayCurrency),
        discountType: countryDiscount.discountType,
        currency: displayCurrency,
        symbol: getCurrencySymbol(displayCurrency)
      };
    }
  }

  // Fallback to default discount (fixed amounts are stored in INR)
  return {
    discount: offer.discountType === 'percentage'
      ? offer.discount
      : convertCurrency(offer.discount, BASE_CURRENCY, currency || 'USD'),
    discountType: offer.discountType,
    currency: currency || 'USD',
    symbol: getCurrencySymbol(currency || 'USD')
  };
};

