const mongoose = require('mongoose');

// One record per checkout session (same user within 30 min = same session)
const checkoutVisitSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  email: String,
  name: String,
  firstAt: { type: Date, default: Date.now, index: true }, // first time they opened checkout
  lastAt: { type: Date, default: Date.now },                // last time in this session
  views: { type: Number, default: 1 },
  ip: String,
  userAgent: String,
  country: String,
  countryCode: { type: String, index: true },
  region: String,
  regionName: String,
  city: String,
  // Cart snapshot when they reached checkout
  itemsCount: Number,
  cartTotal: Number,
  productNames: [String]
});

module.exports = mongoose.model('CheckoutVisit', checkoutVisitSchema);
