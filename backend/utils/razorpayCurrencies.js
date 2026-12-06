// Currencies we let Razorpay charge cards in directly, so a shopper who sees
// $5.00 pays $5.00 (Razorpay converts and settles to us in INR).
// Requires "International Payments" to be enabled on the Razorpay account.
// Only 2-decimal currencies are listed; zero/three-decimal ones (JPY, KWD...)
// use different amount units and fall back to INR.
// Keep in step with frontend/src/pages/Checkout.js (RAZORPAY_CARD_CURRENCIES).
const RAZORPAY_CARD_CURRENCIES = [
  'INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'SGD', 'AED', 'CHF', 'HKD',
  'SEK', 'NOK', 'DKK', 'CNY', 'MYR', 'SAR', 'QAR', 'ZAR', 'THB', 'PHP', 'MXN'
];

/**
 * Currency Razorpay should charge in for this payment method.
 * UPI only works in INR; cards are charged in the shopper's currency when supported.
 */
function getRazorpayChargeCurrency(paymentMethod, orderCurrency) {
  const c = (orderCurrency || 'INR').toUpperCase();
  if (paymentMethod === 'card' && RAZORPAY_CARD_CURRENCIES.includes(c)) return c;
  return 'INR';
}

module.exports = { RAZORPAY_CARD_CURRENCIES, getRazorpayChargeCurrency };
