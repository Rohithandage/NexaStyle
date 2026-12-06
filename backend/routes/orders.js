const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Settings = require('../models/Settings');
const CountryCurrency = require('../models/CountryCurrency');
const { convertCurrency } = require('../utils/exchangeRates');
const { getRazorpayChargeCurrency } = require('../utils/razorpayCurrencies');
const { auth } = require('../middleware/auth');
const Razorpay = require('razorpay');
const paypal = require('@paypal/checkout-server-sdk');

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'your_key_id',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'your_key_secret'
});

// PayPal Client Configuration
function paypalClient() {
  // Validate environment variables
  if (!process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET) {
    throw new Error('PayPal credentials are missing. Please set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in your .env file');
  }

  // Use SandboxEnvironment for development/testing
  const environment = new paypal.core.SandboxEnvironment(
    process.env.PAYPAL_CLIENT_ID,
    process.env.PAYPAL_CLIENT_SECRET
  );
  
  // Use LiveEnvironment for production (uncomment when ready)
  // const environment = new paypal.core.LiveEnvironment(
  //   process.env.PAYPAL_CLIENT_ID,
  //   process.env.PAYPAL_CLIENT_SECRET
  // );
  
  return new paypal.core.PayPalHttpClient(environment);
}

// Discount (in `currency`) a coupon gives on `subtotal`. Uses the coupon's
// country-specific discount when one matches (by currency first, then by
// country name), else the base discount (fixed amounts are stored in INR).
// Mirrors localizeCoupon/getCouponDiscountForCountry in frontend/src/utils/currency.js.
async function getCouponDiscount(coupon, { subtotal, currency, country }) {
  const list = Array.isArray(coupon.discountByCountry) ? coupon.discountByCountry : [];
  const countryLower = (country || '').toLowerCase();
  const entry =
    list.find(d => d && d.currency && d.currency.toUpperCase() === currency) ||
    list.find(d => d && d.country && countryLower && d.country.toLowerCase() === countryLower) ||
    list.find(d => d && d.country && countryLower &&
      (d.country.toLowerCase().includes(countryLower) || countryLower.includes(d.country.toLowerCase())));

  let type, value, from;
  if (entry) {
    type = entry.discountType;
    value = entry.discount;
    from = (entry.currency || 'INR').toUpperCase();
  } else if (coupon.discount !== undefined && coupon.discount !== null) {
    type = coupon.discountType;
    value = coupon.discount;
    from = 'INR';
  } else {
    return 0; // no discount set for this country
  }

  const amount = parseFloat(value) || 0;
  if (type === 'percentage') return (subtotal * amount) / 100;
  return Math.min(subtotal, await convertCurrency(amount, from, currency));
}

// Create order
router.post('/create', auth, async (req, res) => {
  try {
    const { shippingAddress, paymentMethod, bundleOfferId, adjustedTotal, couponCode } = req.body;
    // Currency the checkout total was shown in (product prices are stored in INR
    // and converted for display). Anything not a 3-letter code is treated as INR.
    const orderCurrency = /^[A-Za-z]{3}$/.test(req.body.currency || '')
      ? req.body.currency.toUpperCase()
      : 'INR';

    const cart = await Cart.findOne({ user: req.user._id }).populate('items.product');
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ message: 'Cart is empty' });
    }

    const orderItems = cart.items.map(item => ({
      product: item.product._id,
      name: item.product.name,
      quantity: parseInt(item.quantity) || 1,
      size: item.size,
      color: item.color,
      selectedImage: item.selectedImage,
      price: parseFloat(item.price) || 0
    }));

    // Starting amount, before coupon and COD charge:
    //  - subtotal: what checkout showed after bundle pricing, in orderCurrency
    //  - otherwise the cart total, which is stored in INR
    const clientSubtotal = parseFloat(req.body.subtotal);
    const hasSubtotal = Number.isFinite(clientSubtotal) && clientSubtotal >= 0;
    const legacyFinalTotal = !hasSubtotal && adjustedTotal !== undefined; // older checkout build
    const amountCurrency = hasSubtotal || legacyFinalTotal ? orderCurrency : 'INR';
    let totalAmount = hasSubtotal
      ? clientSubtotal
      : (legacyFinalTotal ? parseFloat(adjustedTotal) : cart.total);

    // Apply the coupon once, in the order's currency (older builds already applied it)
    let appliedCouponCode;
    if (couponCode && !legacyFinalTotal) {
      const Offer = require('../models/Offer');
      const coupon = await Offer.findOne({
        code: couponCode.toUpperCase(),
        offerType: 'coupon',
        isActive: true
      });

      if (coupon) {
        const discount = await getCouponDiscount(coupon, {
          subtotal: totalAmount,
          currency: amountCurrency,
          country: shippingAddress?.country
        });
        totalAmount = Math.max(0, totalAmount - discount);
        appliedCouponCode = coupon.code.toUpperCase();
      }
    } else if (couponCode) {
      appliedCouponCode = couponCode.toUpperCase();
    }

    // Validate the payment method is enabled for the shipping country (set in Admin > Countries)
    const orderCountry = (shippingAddress?.country || '').trim();
    const escaped = orderCountry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const countryRecord = orderCountry
      ? await CountryCurrency.findOne({
          $or: [
            { country: new RegExp(`^${escaped}$`, 'i') },
            { countryCode: orderCountry.toUpperCase() }
          ]
        }).lean()
      : null;

    if (countryRecord) {
      const allowed = CountryCurrency.resolvePaymentMethods(countryRecord);
      if (!allowed[paymentMethod]) {
        return res.status(400).json({
          message: `This payment method is not available for ${countryRecord.country}. Please select a different payment method.`
        });
      }
    } else if (paymentMethod === 'cod') {
      // Country not configured: keep the old rule, COD only for India
      const isIndia = orderCountry.toLowerCase().includes('india') ||
                      orderCountry.toLowerCase() === 'in' ||
                      orderCountry === '';
      if (!isIndia) {
        return res.status(400).json({
          message: 'Cash on Delivery (COD) is only available for India. Please select a different payment method.'
        });
      }
    }

    if (paymentMethod === 'cod' && !legacyFinalTotal) {
      // COD charge is set in INR; add it once, converted to the order's currency
      const setting = await Settings.findOne({ key: 'cod_charges' });
      const codChargesINR = setting ? parseFloat(setting.value) || 0 : 0;
      if (codChargesINR > 0) {
        try {
          totalAmount += await convertCurrency(codChargesINR, 'INR', amountCurrency);
        } catch (rateError) {
          return res.status(400).json({
            message: `Cash on Delivery is not available in ${amountCurrency} right now. Please choose another payment method.`
          });
        }
      }
    }
    totalAmount = Math.round(totalAmount * 100) / 100;

    // The shopper must be charged what checkout showed. Allow a small gap for
    // exchange-rate rounding; anything bigger means stale prices in the browser.
    if (hasSubtotal && adjustedTotal !== undefined) {
      const shown = parseFloat(adjustedTotal);
      const tolerance = Math.max(0.05, totalAmount * 0.01);
      if (!Number.isFinite(shown) || Math.abs(shown - totalAmount) > tolerance) {
        console.warn('Checkout total mismatch:', { shown, server: totalAmount, currency: amountCurrency, couponCode, paymentMethod });
        return res.status(409).json({
          message: 'Your order total has changed. Please refresh the page and check the total before paying.'
        });
      }
    }

    const orderData = {
      user: req.user._id,
      items: orderItems,
      shippingAddress,
      paymentMethod,
      totalAmount: totalAmount,
      currency: amountCurrency
    };
    
    // Store bundle offer information if applicable
    if (bundleOfferId) {
      orderData.bundleOffer = bundleOfferId;
    }
    
    // Store coupon code only if it was valid and applied
    if (appliedCouponCode) {
      orderData.couponCode = appliedCouponCode;
    }
    
    const order = new Order(orderData);

    await order.save();

    // Create Razorpay order for card/upi payments
    if (paymentMethod === 'card' || paymentMethod === 'upi') {
      // Cards are charged in the currency the shopper saw (e.g. $5.00 stays $5.00);
      // Razorpay converts and settles to us in INR. UPI and unsupported currencies use INR.
      const chargeCurrency = getRazorpayChargeCurrency(paymentMethod, amountCurrency);
      let chargeAmount;
      try {
        chargeAmount = await convertCurrency(totalAmount, amountCurrency, chargeCurrency);
      } catch (rateError) {
        await Order.findByIdAndDelete(order._id);
        return res.status(400).json({
          message: `Cannot take card/UPI payments in ${amountCurrency} right now. Please choose another payment method.`
        });
      }
      const amountSubunits = Math.round(chargeAmount * 100); // cents, paise, etc.

      let razorpayOrder;
      try {
        razorpayOrder = await razorpay.orders.create({
          amount: amountSubunits,
          currency: chargeCurrency,
          receipt: `order_${order._id}`,
          notes: amountCurrency !== chargeCurrency
            ? { displayed_total: `${totalAmount.toFixed(2)} ${amountCurrency}` }
            : undefined
        });
      } catch (rzpError) {
        await Order.findByIdAndDelete(order._id);
        console.error('Razorpay order create failed:', chargeCurrency, rzpError?.error || rzpError);
        return res.status(400).json({
          message: chargeCurrency !== 'INR'
            ? `Card payments in ${chargeCurrency} are not available right now. Please choose another payment method.`
            : 'Could not start the payment. Please try again.'
        });
      }

      order.razorpayOrderId = razorpayOrder.id;
      order.chargedAmount = chargeAmount;
      order.chargedCurrency = chargeCurrency;
      await order.save();

      return res.json({
        order,
        razorpayOrderId: razorpayOrder.id,
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        razorpayAmount: amountSubunits,
        razorpayCurrency: chargeCurrency
      });
    }

    // For PayPal payments (US/UK/Canada/Europe)
    if (paymentMethod === 'paypal') {
      // Charge in the currency the shopper saw if PayPal accepts it from any
      // merchant; otherwise convert to USD. (CNY and INR are domestic-only on PayPal.)
      const PAYPAL_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'AUD', 'NZD', 'CHF', 'SGD', 'HKD',
        'JPY', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'ILS', 'MXN', 'PHP', 'THB', 'TWD'];
      const ZERO_DECIMAL = ['JPY', 'HUF', 'TWD'];
      const currency = PAYPAL_CURRENCIES.includes(amountCurrency) ? amountCurrency : 'USD';

      // Create PayPal Order
      try {
        let paypalTotal;
        try {
          paypalTotal = await convertCurrency(totalAmount, amountCurrency, currency);
        } catch (rateError) {
          throw new Error(`Cannot take PayPal payments in ${amountCurrency} right now. Please choose another payment method.`);
        }
        const decimals = ZERO_DECIMAL.includes(currency) ? 0 : 2;
        order.chargedAmount = parseFloat(paypalTotal.toFixed(decimals));
        order.chargedCurrency = currency;

        // Validate required fields
        if (!process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET) {
          throw new Error('PayPal credentials not configured. Please set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in your .env file');
        }

        console.log('Creating PayPal order with:', {
          orderId: order._id,
          currency: currency.toUpperCase(),
          amount: order.chargedAmount.toFixed(decimals),
          clientId: process.env.PAYPAL_CLIENT_ID ? 'Set' : 'Missing'
        });

        const request = new paypal.orders.OrdersCreateRequest();
        request.prefer("return=representation");

        // Ensure amount is valid (must be > 0 and properly formatted)
        const amountValue = order.chargedAmount;
        if (isNaN(amountValue) || amountValue <= 0) {
          throw new Error('Invalid order amount');
        }

        const requestBody = {
          intent: 'CAPTURE',
          purchase_units: [{
            reference_id: order._id.toString(),
            description: `Order #${order._id} - ${orderItems.length} item(s)`,
            amount: {
              currency_code: currency.toUpperCase(),
              value: amountValue.toFixed(decimals)
            }
          }],
          application_context: {
            brand_name: 'NexaStyle',
            landing_page: 'BILLING',
            user_action: 'PAY_NOW',
            return_url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/orders`,
            cancel_url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/checkout?canceled=true&order_id=${order._id}`
          }
        };
        
        request.requestBody(requestBody);

        let client;
        try {
          client = paypalClient();
        } catch (clientError) {
          console.error('Error creating PayPal client:', clientError);
          throw new Error(`Failed to initialize PayPal client: ${clientError.message}`);
        }

        let response;
        try {
          response = await client.execute(request);
        } catch (executeError) {
          console.error('PayPal API execution error:', executeError);
          // Log full error details
          if (executeError.statusCode) {
            console.error('PayPal Error Status:', executeError.statusCode);
          }
          if (executeError.result) {
            console.error('PayPal Error Result:', JSON.stringify(executeError.result, null, 2));
          }
          if (executeError.message) {
            console.error('PayPal Error Message:', executeError.message);
          }
          throw executeError;
        }

        if (response.statusCode === 201) {
          // Store PayPal order ID in database
          order.paypalOrderId = response.result.id;
          order.paymentStatus = 'pending';
          order.orderStatus = 'pending'; // becomes 'processing' once PayPal payment is captured
          await order.save();

          // Find approval URL
          const approvalUrl = response.result.links.find(link => link.rel === 'approve')?.href;

          return res.json({
            order,
            paymentMethod: 'paypal',
            paypalOrderId: response.result.id,
            approvalUrl: approvalUrl,
            clientId: process.env.PAYPAL_CLIENT_ID
          });
        } else {
          throw new Error(`PayPal API returned status ${response.statusCode}: ${JSON.stringify(response.result || {})}`);
        }
      } catch (paypalError) {
        console.error('PayPal error details:', {
          message: paypalError.message,
          statusCode: paypalError.statusCode,
          details: paypalError.result || paypalError,
          stack: paypalError.stack
        });
        
        // Delete the order if PayPal order creation fails
        await Order.findByIdAndDelete(order._id);
        
        // Provide more detailed error message
        let errorMessage = 'Failed to create PayPal order';
        if (paypalError.result && paypalError.result.message) {
          errorMessage = paypalError.result.message;
        } else if (paypalError.message) {
          errorMessage = paypalError.message;
        } else if (typeof paypalError === 'string') {
          errorMessage = paypalError;
        }
        
        // Extract details from PayPal error
        let errorDetails = '';
        if (paypalError.result) {
          if (paypalError.result.details && Array.isArray(paypalError.result.details)) {
            errorDetails = paypalError.result.details.map(d => {
              if (typeof d === 'string') return d;
              return d.issue || d.description || d.field || JSON.stringify(d);
            }).join('; ');
          } else if (paypalError.result.name) {
            errorDetails = `${paypalError.result.name}: ${paypalError.result.message || ''}`;
          }
          // Log full error for debugging
          console.error('Full PayPal error result:', JSON.stringify(paypalError.result, null, 2));
        }
        
        return res.status(500).json({ 
          message: errorMessage,
          error: errorDetails || paypalError.message || JSON.stringify(paypalError.result || paypalError),
          hint: !process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET 
            ? 'PayPal credentials are missing. Please set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in your .env file'
            : 'Please check your PayPal credentials and request format. Check backend console for full error details.'
        });
      }
    }

    // For COD orders, clear cart and return order
    if (paymentMethod === 'cod') {
      cart.items = [];
      cart.total = 0;
      await cart.save();
      
      // Set order status for COD
      order.paymentStatus = 'pending';
      order.orderStatus = 'processing';
      await order.save();
    }

    res.json({ order });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Verify payment
router.post('/verify-payment', auth, async (req, res) => {
  try {
    const { orderId, paymentId, signature, razorpay_order_id } = req.body;

    // Razorpay signature verification requires: razorpay_order_id + '|' + razorpay_payment_id
    const crypto = require('crypto');
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
    hmac.update(razorpay_order_id + '|' + paymentId);
    const generatedSignature = hmac.digest('hex');

    if (generatedSignature === signature) {
      // Find order by MongoDB orderId (not Razorpay order ID)
      const order = await Order.findById(orderId);
      
      if (!order) {
        return res.status(404).json({ success: false, message: 'Order not found' });
      }

      // Verify the order belongs to the user
      if (order.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'Unauthorized' });
      }

      // Update order status
      order.paymentStatus = 'completed';
      order.paidAmount = order.totalAmount;
      order.paymentId = paymentId; // Store Razorpay payment ID
      if (order.orderStatus === 'pending') order.orderStatus = 'processing';
      await order.save();

      // Clear cart
      const cart = await Cart.findOne({ user: req.user._id });
      if (cart) {
        cart.items = [];
        cart.total = 0;
        await cart.save();
      }

      res.json({ success: true, message: 'Payment verified', order });
    } else {
      console.error('Signature mismatch:', {
        received: signature,
        generated: generatedSignature,
        razorpay_order_id,
        paymentId
      });
      res.status(400).json({ success: false, message: 'Payment verification failed - Invalid signature' });
    }
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get user orders
router.get('/my-orders', auth, async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user._id })
      .populate('items.product')
      .sort({ createdAt: -1 });
    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Razorpay webhook endpoint (no auth required - signature verification is the security)
// Note: Raw body middleware is applied in server.js for this route
router.post('/webhook', async (req, res) => {
  try {
    const crypto = require('crypto');
    const signature = req.headers['x-razorpay-signature'];
    
    if (!signature) {
      console.error('Webhook: Missing signature');
      return res.status(400).json({ error: 'Missing signature' });
    }

    // Verify webhook signature
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;
    const hmac = crypto.createHmac('sha256', webhookSecret);
    hmac.update(req.body);
    const generatedSignature = hmac.digest('hex');

    if (generatedSignature !== signature) {
      console.error('Webhook: Invalid signature', {
        received: signature,
        generated: generatedSignature
      });
      return res.status(400).json({ error: 'Invalid signature' });
    }

    const event = JSON.parse(req.body.toString());
    console.log('Webhook event received:', event.event, event.payload);

    // Handle payment.captured event (successful payment)
    if (event.event === 'payment.captured') {
      const payment = event.payload.payment.entity;
      const razorpayOrderId = payment.order_id;

      // Find order by Razorpay order ID
      const order = await Order.findOne({ razorpayOrderId: razorpayOrderId });
      
      if (!order) {
        console.error('Webhook: Order not found for Razorpay order ID:', razorpayOrderId);
        return res.status(404).json({ error: 'Order not found' });
      }

      // Only update if payment is not already completed
      if (order.paymentStatus !== 'completed') {
        order.paymentStatus = 'completed';
        // paidAmount is kept in the order's currency; Razorpay reports the charged currency (chargedAmount)
        order.paidAmount = order.currency && order.currency !== 'INR'
          ? order.totalAmount
          : payment.amount / 100;
        order.paymentId = payment.id; // Store Razorpay payment ID
        if (order.orderStatus === 'pending') order.orderStatus = 'processing';
        order.updatedAt = new Date();
        await order.save();

        // Clear cart for the user
        const cart = await Cart.findOne({ user: order.user });
        if (cart && cart.items.length > 0) {
          cart.items = [];
          cart.total = 0;
          await cart.save();
        }

        console.log('Webhook: Payment verified and order updated:', order._id);
      } else {
        console.log('Webhook: Payment already completed for order:', order._id);
      }
    }
    // Handle payment.failed event
    else if (event.event === 'payment.failed') {
      const payment = event.payload.payment.entity;
      const razorpayOrderId = payment.order_id;

      const order = await Order.findOne({ razorpayOrderId: razorpayOrderId });
      if (order && order.paymentStatus !== 'completed') {
        order.paymentStatus = 'failed';
        order.paymentFailureReason = payment.error_description || payment.error_reason || payment.error_code || 'Payment failed';
        if (!order.paymentStartedAt) order.paymentStartedAt = new Date();
        order.updatedAt = new Date();
        await order.save();
        console.log('Webhook: Payment failed for order:', order._id);
      }
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Check payment status (fallback endpoint for manual verification)
router.post('/check-payment-status', auth, async (req, res) => {
  try {
    const { orderId } = req.body;

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // Verify the order belongs to the user
    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    // If payment is already completed, return status
    if (order.paymentStatus === 'completed') {
      return res.json({ 
        success: true, 
        paymentStatus: 'completed',
        order 
      });
    }

    // If we have a Razorpay order ID, check with Razorpay API
    if (order.razorpayOrderId) {
      try {
        const razorpayOrder = await razorpay.orders.fetch(order.razorpayOrderId);
        
        // Check if payment was captured
        if (razorpayOrder.status === 'paid') {
          // Get payments for this order
          const payments = await razorpay.orders.fetchPayments(order.razorpayOrderId);
          
          if (payments.items && payments.items.length > 0) {
            const payment = payments.items.find(p => p.status === 'captured');
            
            if (payment) {
              // Update order status
              order.paymentStatus = 'completed';
              order.paidAmount = order.totalAmount;
              order.paymentId = payment.id;
              if (order.orderStatus === 'pending') order.orderStatus = 'processing';
              await order.save();

              // Clear cart
              const cart = await Cart.findOne({ user: req.user._id });
              if (cart) {
                cart.items = [];
                cart.total = 0;
                await cart.save();
              }

              return res.json({ 
                success: true, 
                paymentStatus: 'completed',
                message: 'Payment verified',
                order 
              });
            }
          }
        }
      } catch (razorpayError) {
        console.error('Razorpay API error:', razorpayError);
      }
    }

    res.json({ 
      success: false, 
      paymentStatus: order.paymentStatus || 'pending',
      message: 'Payment status checked',
      order 
    });
  } catch (error) {
    console.error('Check payment status error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Get single order
router.get('/:id', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate('items.product');
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied' });
    }

    res.json(order);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Capture PayPal payment
router.post('/capture-paypal/:orderId', auth, async (req, res) => {
  try {
    const { paypalOrderId } = req.body;
    const order = await Order.findById(req.params.orderId);
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Check if payment is already completed
    if (order.paymentStatus === 'completed') {
      return res.json({ 
        success: true, 
        order, 
        paymentStatus: 'completed',
        message: 'Payment already completed'
      });
    }

    // Use paypalOrderId from request body or from order
    const orderIdToCapture = paypalOrderId || order.paypalOrderId;
    
    if (!orderIdToCapture) {
      return res.status(400).json({ message: 'PayPal order ID is required' });
    }

    console.log('Capturing PayPal order:', orderIdToCapture);

    // Capture the PayPal order
    const request = new paypal.orders.OrdersCaptureRequest(orderIdToCapture);
    request.requestBody({});
    
    let client;
    try {
      client = paypalClient();
    } catch (clientError) {
      console.error('Error creating PayPal client:', clientError);
      return res.status(500).json({ 
        message: 'Failed to initialize PayPal client', 
        error: clientError.message 
      });
    }

    let response;
    try {
      response = await client.execute(request);
    } catch (captureError) {
      console.error('PayPal capture API error:', {
        message: captureError.message,
        statusCode: captureError.statusCode,
        details: captureError.result || captureError
      });
      
      // If order is already captured, check status
      if (captureError.statusCode === 422 || captureError.statusCode === 400) {
        // Try to get order status instead
        try {
          const getRequest = new paypal.orders.OrdersGetRequest(orderIdToCapture);
          const getResponse = await client.execute(getRequest);
          
          if (getResponse.statusCode === 200) {
            const paypalOrder = getResponse.result;
            if (paypalOrder.status === 'COMPLETED') {
              order.paymentStatus = 'completed';
              order.paidAmount = order.totalAmount;
              order.paymentId = paypalOrder.purchase_units[0]?.payments?.captures?.[0]?.id;
              if (order.orderStatus === 'pending') order.orderStatus = 'processing';
              await order.save();

              // Clear cart
              const cart = await Cart.findOne({ user: req.user._id });
              if (cart) {
                cart.items = [];
                cart.total = 0;
                await cart.save();
              }

              return res.json({ 
                success: true, 
                order, 
                paymentStatus: 'completed',
                message: 'Payment was already completed'
              });
            }
          }
        } catch (getError) {
          console.error('Error getting PayPal order status:', getError);
        }
      }
      
      return res.status(500).json({ 
        message: 'Failed to capture PayPal payment', 
        error: captureError.message || JSON.stringify(captureError.result || captureError)
      });
    }

    if (response.statusCode === 201) {
      const capture = response.result;
      
      if (capture.status === 'COMPLETED') {
        order.paymentStatus = 'completed';
        order.paidAmount = order.totalAmount;
        order.paymentId = capture.id;
        if (order.orderStatus === 'pending') order.orderStatus = 'processing';
        await order.save();

        // Clear cart
        const cart = await Cart.findOne({ user: req.user._id });
        if (cart) {
          cart.items = [];
          cart.total = 0;
          await cart.save();
        }

        return res.json({ 
          success: true, 
          order, 
          paymentStatus: 'completed' 
        });
      }
    }

    res.json({ success: false, message: 'Payment not completed', status: response.result?.status });
  } catch (error) {
    console.error('PayPal capture error:', {
      message: error.message,
      stack: error.stack
    });
    res.status(500).json({ 
      message: 'Server error', 
      error: error.message 
    });
  }
});

// Record what happened at the payment gateway, so the admin can see why an online
// order is still unpaid: 'started' (gateway opened), 'cancelled' (customer closed
// or cancelled it) or 'failed' (gateway declined it, with its message).
router.post('/:id/payment-event', auth, async (req, res) => {
  try {
    const { type, reason } = req.body;
    if (!['started', 'cancelled', 'failed'].includes(type)) {
      return res.status(400).json({ message: 'Invalid payment event' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized' });
    }
    // Nothing to record for paid or cash-on-delivery orders
    if (order.paymentMethod === 'cod' || order.paymentStatus === 'completed') {
      return res.json({ success: true, paymentStatus: order.paymentStatus });
    }

    const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 300) : '';
    if (!order.paymentStartedAt) order.paymentStartedAt = new Date();

    if (type === 'started') {
      // A fresh attempt: back to pending (clears an earlier cancel/failure)
      order.paymentStatus = 'pending';
      order.paymentStartedAt = new Date();
      order.paymentFailureReason = undefined;
    } else if (type === 'failed') {
      order.paymentStatus = 'failed';
      order.paymentFailureReason = cleanReason || 'Payment failed';
    } else if (type === 'cancelled' && order.paymentStatus !== 'failed') {
      // Closing the window after a failure keeps the (more useful) failure reason
      order.paymentStatus = 'cancelled';
      order.paymentFailureReason = cleanReason || 'Customer cancelled the payment';
    }
    order.updatedAt = new Date();
    await order.save();

    res.json({ success: true, paymentStatus: order.paymentStatus });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Verify PayPal payment status
router.get('/verify-paypal/:orderId', auth, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (order.paypalOrderId) {
      const request = new paypal.orders.OrdersGetRequest(order.paypalOrderId);
      const client = paypalClient();
      const response = await client.execute(request);

      if (response.statusCode === 200) {
        const paypalOrder = response.result;
        
        if (paypalOrder.status === 'COMPLETED') {
          order.paymentStatus = 'completed';
          order.paidAmount = order.totalAmount;
          order.paymentId = paypalOrder.purchase_units[0]?.payments?.captures?.[0]?.id;
          if (order.orderStatus === 'pending') order.orderStatus = 'processing';
          await order.save();

          // Clear cart
          const cart = await Cart.findOne({ user: req.user._id });
          if (cart) {
            cart.items = [];
            cart.total = 0;
            await cart.save();
          }
        }
      }
    }

    res.json({ order, paymentStatus: order.paymentStatus });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

module.exports = router;


