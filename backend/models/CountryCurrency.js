const mongoose = require('mongoose');

const countryCurrencySchema = new mongoose.Schema({
  country: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  countryCode: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    uppercase: true
  },
  currency: {
    type: String,
    required: true,
    trim: true,
    uppercase: true
  },
  currencySymbol: {
    type: String,
    required: true,
    trim: true
  },
  // Extra amount (in this country's currency) added to every product price
  // shown to shoppers from this country. e.g. 2 for USD => $8.00 shows as $10.00
  priceAdjustment: {
    type: Number,
    default: 0
  },
  // Payment methods offered at checkout for this country. Left unset on older
  // records; see resolvePaymentMethods() for the fallback used in that case.
  paymentMethods: {
    type: new mongoose.Schema({
      upi: { type: Boolean, default: false },
      card: { type: Boolean, default: false },
      paypal: { type: Boolean, default: false },
      cod: { type: Boolean, default: false }
    }, { _id: false }),
    default: undefined
  },
  isActive: {
    type: Boolean,
    default: true
  },
  order: {
    type: Number,
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

const PAYMENT_METHOD_KEYS = ['upi', 'card', 'paypal', 'cod'];

// The behaviour checkout had before payment methods were configurable per country.
function defaultPaymentMethods({ currency, countryCode, country } = {}) {
  const cur = (currency || '').toUpperCase();
  const paypal = ['USD', 'GBP', 'CAD', 'EUR'].includes(cur);
  const india = cur === 'INR' || (countryCode || '').toUpperCase() === 'IN' || /india/i.test(country || '');
  return { upi: !paypal, card: !paypal, paypal, cod: india };
}

// Methods enabled for a country record: the saved ones, or the defaults if never configured.
function resolvePaymentMethods(record) {
  const saved = record && record.paymentMethods;
  if (saved && PAYMENT_METHOD_KEYS.some(k => typeof saved[k] === 'boolean')) {
    return PAYMENT_METHOD_KEYS.reduce((acc, k) => ({ ...acc, [k]: saved[k] === true }), {});
  }
  return defaultPaymentMethods(record);
}

// Keep only known keys, as booleans.
function sanitizePaymentMethods(input) {
  if (!input || typeof input !== 'object') return undefined;
  return PAYMENT_METHOD_KEYS.reduce((acc, k) => ({ ...acc, [k]: input[k] === true }), {});
}

const CountryCurrency = mongoose.model('CountryCurrency', countryCurrencySchema);
module.exports = CountryCurrency;
module.exports.PAYMENT_METHOD_KEYS = PAYMENT_METHOD_KEYS;
module.exports.defaultPaymentMethods = defaultPaymentMethods;
module.exports.resolvePaymentMethods = resolvePaymentMethods;
module.exports.sanitizePaymentMethods = sanitizePaymentMethods;

