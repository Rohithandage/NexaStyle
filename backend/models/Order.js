const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  name: String,
  quantity: {
    type: Number,
    required: true
  },
  size: String,
  color: String,
  selectedImage: String,
  price: {
    type: Number,
    required: true
  }
});

const orderSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  items: [orderItemSchema],
  shippingAddress: {
    // New format fields
    firstName: String,
    lastName: String,
    streetAddress: String,
    state: String,
    townCity: String,
    country: String,
    postcode: String,
    phone: String,
    // Old format fields (for backward compatibility)
    name: String,
    address: String,
    city: String,
    pincode: String
  },
  paymentMethod: {
    type: String,
    enum: ['card', 'upi', 'cod', 'paypal'],
    required: true
  },
  paymentStatus: {
    type: String,
    // pending = not paid yet (see paymentStartedAt), cancelled = customer closed/cancelled
    // the payment window, failed = the gateway declined it (see paymentFailureReason)
    enum: ['pending', 'completed', 'failed', 'cancelled'],
    default: 'pending'
  },
  // When the customer opened the payment gateway (Razorpay modal / PayPal redirect).
  // Unset on an unpaid online order = the customer never started paying.
  paymentStartedAt: Date,
  // Why the last online payment attempt didn't go through (cancel or failure message)
  paymentFailureReason: String,
  paymentId: String, // Razorpay payment ID or PayPal capture ID (after payment)
  razorpayOrderId: String, // Razorpay order ID (before payment)
  paypalOrderId: String, // PayPal order ID
  orderStatus: {
    type: String,
    enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
    default: 'pending'
  },
  totalAmount: {
    type: Number,
    required: true
  },
  // Currency totalAmount is in (the currency the shopper saw at checkout)
  currency: {
    type: String,
    uppercase: true,
    trim: true,
    default: 'INR'
  },
  // What the payment gateway was actually asked to charge. Differs from
  // totalAmount/currency when converted, e.g. a CNY order paid via Razorpay in INR.
  chargedAmount: Number,
  chargedCurrency: String,
  paidAmount: {
    type: Number,
    default: 0
  },
  bundleOffer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Offer'
  },
  couponCode: {
    type: String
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

module.exports = mongoose.model('Order', orderSchema);


