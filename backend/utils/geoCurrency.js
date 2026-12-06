// "Geolocation currency" mode (Admin > Countries).
// When on, the storefront detects the shopper's country from their IP and shows
// only that country's currency. If the location can't be detected, or the
// detected country has no record in Admin > Countries, India is used.
const Settings = require('../models/Settings');
const CountryCurrency = require('../models/CountryCurrency');
const { getClientIp, lookupGeo } = require('./geo');

const GEO_CURRENCY_KEY = 'geo_currency_enabled';
const FALLBACK_COUNTRY_CODE = 'IN';

// Used only if India itself was never added in Admin > Countries
const INDIA_DEFAULT = {
  country: 'India',
  countryCode: 'IN',
  currency: 'INR',
  currencySymbol: '₹',
  priceAdjustment: 0,
  isActive: true
};

async function isGeoCurrencyEnabled() {
  const setting = await Settings.findOne({ key: GEO_CURRENCY_KEY }).lean();
  return setting ? setting.value === 'true' : false; // off by default
}

async function setGeoCurrencyEnabled(enabled) {
  await Settings.findOneAndUpdate(
    { key: GEO_CURRENCY_KEY },
    { value: enabled ? 'true' : 'false', updatedAt: new Date() },
    { upsert: true }
  );
}

// Returns { record, detected: { ip, country, countryCode }, usedFallback }
// record is the CountryCurrency to show, with paymentMethods resolved.
async function resolveGeoCountry(req) {
  const ip = getClientIp(req);
  const geo = lookupGeo(ip);
  const detectedCode = /^[A-Z]{2}$/.test(geo.countryCode) ? geo.countryCode : null;

  // A configured country is used even if it is disabled for the manual navbar list
  let record = detectedCode
    ? await CountryCurrency.findOne({ countryCode: detectedCode }).lean()
    : null;
  const usedFallback = !record;
  if (!record) {
    record = (await CountryCurrency.findOne({ countryCode: FALLBACK_COUNTRY_CODE }).lean()) || INDIA_DEFAULT;
  }

  return {
    record: { ...record, paymentMethods: CountryCurrency.resolvePaymentMethods(record) },
    detected: { ip, country: geo.country, countryCode: detectedCode },
    usedFallback
  };
}

module.exports = { GEO_CURRENCY_KEY, isGeoCurrencyEnabled, setGeoCurrencyEnabled, resolveGeoCountry };
