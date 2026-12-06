import React, { useEffect, useState, useRef } from 'react';
import PageTitle from '../components/PageTitle';
import { useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../hooks/useAuth';
import { toast } from 'react-toastify';
import { FiPlus, FiMinus, FiLock } from 'react-icons/fi';
import { getOptimizedImageUrl } from '../utils/config';
import { getUserCurrency, getUserCountry, formatPrice, getSizePriceForCountry, getProductPriceForCountry, getBundlePriceForCountry, localizeCoupon, convertFromINR, convertCurrency, applyGeoCurrency } from '../utils/currency';
import './Checkout.css';

// Currencies Razorpay charges cards in directly (UPI is always INR).
// Keep in step with backend/utils/razorpayCurrencies.js
const RAZORPAY_CARD_CURRENCIES = [
  'INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'SGD', 'AED', 'CHF', 'HKD',
  'SEK', 'NOK', 'DKK', 'CNY', 'MYR', 'SAR', 'QAR', 'ZAR', 'THB', 'PHP', 'MXN'
];
const getRazorpayChargeCurrency = (method, currency) =>
  method === 'card' && RAZORPAY_CARD_CURRENCIES.includes(currency) ? currency : 'INR';

// Tell the server what happened at the payment gateway (started / cancelled / failed)
// so the admin can see why an order is still unpaid. Never blocks or breaks checkout.
const reportPaymentEvent = (orderId, type, reason) =>
  api.post(`/api/orders/${orderId}/payment-event`, { type, reason }, {
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
  }).catch(() => {});

// Color name to hex mapping (same as ProductDetail and Cart)
const getColorValue = (colorName) => {
  // Handle null, undefined, or empty values
  if (!colorName || typeof colorName !== 'string') {
    return '#cccccc'; // Default gray color
  }
  
  const colorMap = {
    'red': '#ff0000',
    'blue': '#0000ff',
    'green': '#008000',
    'yellow': '#ffff00',
    'black': '#000000',
    'white': '#ffffff',
    'gray': '#808080',
    'grey': '#808080',
    'orange': '#ffa500',
    'purple': '#800080',
    'pink': '#ffc0cb',
    'brown': '#a52a2a',
    'navy': '#000080',
    'navy blue': '#000080',
    'maroon': '#800000',
    'teal': '#008080',
    'cyan': '#00ffff',
    'lime': '#00ff00',
    'magenta': '#ff00ff',
    'silver': '#c0c0c0',
    'gold': '#ffd700',
    'golden yellow': '#ffd700',
    'beige': '#f5f5dc',
    'tan': '#d2b48c',
    'olive': '#808000',
    'olive green': '#808000',
    'coral': '#ff7f50',
    'salmon': '#fa8072',
    'turquoise': '#40e0d0',
    'violet': '#ee82ee',
    'indigo': '#4b0082',
    'khaki': '#f0e68c',
    'lavender': '#e6e6fa',
    'plum': '#dda0dd',
    'crimson': '#dc143c',
    'azure': '#f0ffff',
    'ivory': '#fffff0',
    'cream': '#fffdd0',
    'royal blue': '#4169e1',
    'petrol blue': '#008080',
    'steel blue': '#4682b4',
    'sky blue light': '#87ceeb',
    'grey melange': '#a0a0a0',
    'light yellow': '#ffffe0',
    'mustard yellow': '#ffdb58',
    'pista': '#90ee90',
    'coffee brown': '#6f4e37',
    'flamingo': '#fc8eac',
    'slate grey': '#708090',
    'baby pink': '#f4c2c2',
    'charcoal melange': '#36454f',
    'aqua blue': '#00ffff',
    'parrot green': '#50c878',
    'peach': '#ffdab9'
  };
  
  const normalized = colorName.toLowerCase().trim();
  // Try exact match first
  if (colorMap[normalized]) {
    return colorMap[normalized];
  }
  // Try partial match for compound colors
  for (const [key, value] of Object.entries(colorMap)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return value;
    }
  }
  return colorName; // Return original if not found
};

const Checkout = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [cart, setCart] = useState(null);
  const fetchingBundleOffersRef = useRef(false);
  // Determine default payment method based on country/currency
  const getDefaultPaymentMethod = () => {
    const selectedCurrency = localStorage.getItem('selectedCurrency') || getUserCurrency();
    const userCountry = getUserCountry();
    const country = userCountry.country || 'India';
    
    const paypalCountries = ['United States', 'USA', 'US', 'United Kingdom', 'UK', 'Canada', 'CA', 'Europe', 'EU'];
    const showPaypal = paypalCountries.some(c => 
      country.toLowerCase().includes(c.toLowerCase()) || 
      c.toLowerCase().includes(country.toLowerCase()) ||
      ['USD', 'GBP', 'CAD', 'EUR'].includes(selectedCurrency)
    );
    
    return showPaypal ? 'paypal' : 'card';
  };
  const [paymentMethod, setPaymentMethod] = useState(getDefaultPaymentMethod());
  const [codCharges, setCodCharges] = useState(0);
  
  // Initialize country from selected currency or detected country
  const getInitialCountry = () => {
    const selectedCurrency = localStorage.getItem('selectedCurrency');
    const currencyToCountry = {
      'USD': 'USA',
      'GBP': 'UK',
      'CAD': 'Canada',
      'EUR': 'Europe',
      'INR': 'India'
    };
    
    if (selectedCurrency && currencyToCountry[selectedCurrency]) {
      return currencyToCountry[selectedCurrency];
    }
    
    // Map detected country to our country values
    const userCountry = getUserCountry();
    const countryName = userCountry?.country || 'India';
    const countryMapping = {
      'United States': 'USA',
      'USA': 'USA',
      'US': 'USA',
      'United Kingdom': 'UK',
      'UK': 'UK',
      'Canada': 'Canada',
      'Europe': 'Europe',
      'Germany': 'Europe',
      'France': 'Europe',
      'Italy': 'Europe',
      'Spain': 'Europe',
      'India': 'India'
    };
    
    return countryMapping[countryName] || 'India';
  };

  const [shippingAddress, setShippingAddress] = useState({
    firstName: '',
    lastName: '',
    streetAddress: '',
    phone: '',
    state: '',
    townCity: '',
    postcode: '',
    country: getInitialCountry()
  });
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [offers, setOffers] = useState([]);
  const [dismissedOffers, setDismissedOffers] = useState([]);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  // appliedCoupon holds the coupon as it came from the API; these give its
  // discount and the COD charge (stored in INR) in the currency being shown,
  // so they stay right when the shopper switches currency
  const getLocalCoupon = () => (appliedCoupon ? localizeCoupon(appliedCoupon) : null);
  const getLocalCodCharges = () => (codCharges > 0 ? convertFromINR(codCharges) || 0 : 0);
  const [bundleOffers, setBundleOffers] = useState([]);
  const [appliedBundleOffer, setAppliedBundleOffer] = useState(null);
  // Countries enabled by admin (active CountryCurrency records)
  const [countryOptions, setCountryOptions] = useState([]);
  const countryOptionsRef = useRef([]);

  // Find the enabled country record for a currency code
  const findCountryByCurrency = (currency, list = countryOptionsRef.current) =>
    list.find(c => c.currency === currency);

  // Find the enabled country record matching a country name or code
  const findCountryByName = (name, list = countryOptionsRef.current) => {
    if (!name) return undefined;
    const lower = name.toLowerCase();
    return list.find(c =>
      c.country.toLowerCase() === lower || (c.countryCode && c.countryCode.toLowerCase() === lower)
    );
  };

  const fetchCountryOptions = async () => {
    try {
      const res = await api.get('/api/settings/currencies');
      const list = (res.data && res.data.currencies) || [];
      // Geolocation mode: list holds only the visitor's country; make it the selection
      applyGeoCurrency(res.data);
      countryOptionsRef.current = list;
      setCountryOptions(list);
      if (list.length === 0) return;

      // Make sure the selected country is one of the enabled countries
      setShippingAddress(prev => {
        const selectedCurrency = localStorage.getItem('selectedCurrency');
        const current = findCountryByName(prev.country, list);
        // Keep the current country if it already uses the navbar currency
        // (e.g. Germany vs France for EUR); normalise to the stored name
        if (current && (!selectedCurrency || current.currency === selectedCurrency)) {
          return { ...prev, country: current.country };
        }
        // Otherwise follow the currency chosen in the navbar (e.g. CNY -> China)
        const match =
          findCountryByCurrency(selectedCurrency, list) ||
          current ||
          findCountryByName(getUserCountry()?.country, list) ||
          list[0];
        if (current && match.country === current.country) {
          return { ...prev, country: current.country };
        }
        return {
          ...prev,
          country: match.country,
          state: match.country === 'India' ? prev.state : ''
        };
      });
    } catch (error) {
      console.error('Error fetching enabled countries:', error);
    }
  };

  // Determine which payment methods to show based on selected currency/country
  const getAvailablePaymentMethods = (countryName = shippingAddress.country) => {
    const selectedCurrency = localStorage.getItem('selectedCurrency') || getUserCurrency();

    // Use the methods the admin enabled for this country (Admin > Countries)
    const record = findCountryByName(countryName) || findCountryByCurrency(selectedCurrency);
    if (record && record.paymentMethods) {
      const pm = record.paymentMethods;
      const configured = [];
      if (pm.paypal) configured.push({ value: 'paypal', label: 'PayPal (Credit/Debit Card)' });
      if (pm.card) configured.push({ value: 'card', label: 'Credit/Debit Card' });
      if (pm.upi) configured.push({ value: 'upi', label: 'UPI' });
      if (pm.cod) configured.push({ value: 'cod', label: 'Cash on Delivery (COD)' });
      return configured;
    }

    // Country list not loaded yet / country not configured: previous behaviour
    const userCountry = getUserCountry();
    const country = userCountry.country || 'India';
    
    // PayPal is available for US, UK, Canada, and Europe
    const paypalCountries = ['United States', 'USA', 'US', 'United Kingdom', 'UK', 'Canada', 'CA', 'Europe', 'EU', 'Germany', 'France', 'Italy', 'Spain'];
    const showPaypal = paypalCountries.some(c => 
      country.toLowerCase().includes(c.toLowerCase()) || 
      c.toLowerCase().includes(country.toLowerCase()) ||
      ['USD', 'GBP', 'CAD', 'EUR'].includes(selectedCurrency)
    );
    
    // Check if country is India
    const isIndia = country.toLowerCase().includes('india') || 
                    country.toLowerCase() === 'in' ||
                    selectedCurrency === 'INR';
    
    const methods = [];
    
    if (showPaypal) {
      methods.push({ value: 'paypal', label: 'PayPal (Credit/Debit Card)' });
    } else {
      // For India and other countries, show card/upi
      methods.push({ value: 'card', label: 'Credit/Debit Card' });
      methods.push({ value: 'upi', label: 'UPI' });
    }
    
    // COD is only available for India
    if (isIndia) {
      methods.push({ value: 'cod', label: 'Cash on Delivery (COD)' });
    }
    
    return methods;
  };

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    
    // Check if payment was canceled
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('canceled') === 'true') {
      toast.info('Payment was canceled. You can try again.');
      const canceledOrderId = urlParams.get('order_id');
      if (canceledOrderId) reportPaymentEvent(canceledOrderId, 'cancelled', 'Customer cancelled on PayPal');
      // Remove canceled parameter from URL
      window.history.replaceState({}, '', '/checkout');
    }
    
    fetchCart();
    fetchCodCharges();
    fetchOffers();
    fetchCountryOptions();

    // Analytics: record that this user reached checkout (server snapshots the cart,
    // and repeat loads within 30 min count as the same session). Never blocks checkout.
    api.post('/api/analytics/track-checkout',
      { clientCountryCode: localStorage.getItem('userCountryCode') || null },
      { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
    ).catch(() => {});
    
    // Detect mobile device safely
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
      setIsMobile(/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent));
    }
    
    // Listen for cart updates from other pages
    const handleCartUpdate = () => {
      fetchCart(false); // Don't show empty message on refresh
    };
    
    // Listen for cart update events
    window.addEventListener('cartUpdated', handleCartUpdate);
    
    // Also refresh when page regains focus (in case cart was modified in another tab)
    const handleFocus = () => {
      fetchCart(false); // Don't show empty message on refresh
    };
    window.addEventListener('focus', handleFocus);
    
    return () => {
      window.removeEventListener('cartUpdated', handleCartUpdate);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isAuthenticated]);

  // Update payment method and country when currency changes
  useEffect(() => {
    const handleCurrencyChange = () => {
      const availableMethods = getAvailablePaymentMethods();
      const currentMethod = paymentMethod;
      
      // If current payment method is not available, switch to first available method
      if (!availableMethods.find(m => m.value === currentMethod)) {
        // If COD was selected but not available (user changed from India to other country), switch to first available method
        if (currentMethod === 'cod') {
          setPaymentMethod(availableMethods[0]?.value || 'card');
        } else {
          setPaymentMethod(availableMethods[0]?.value || 'card');
        }
      }
      
      // Update country field based on selected currency
      const selectedCurrency = localStorage.getItem('selectedCurrency');
      const matchedCountry = selectedCurrency && findCountryByCurrency(selectedCurrency);

      if (matchedCountry) {
        const country = matchedCountry.country;
        setShippingAddress(prev => {
          // Keep the current country if it already uses this currency (e.g. Germany vs France for EUR)
          const current = findCountryByName(prev.country);
          if (current && current.currency === selectedCurrency) return prev;
          return {
            ...prev,
            country: country,
            state: country === 'India' ? prev.state : ''
          };
        });
        localStorage.setItem('userCountry', country);
        // Mark that the user manually selected country/currency
        localStorage.setItem('userCountryManual', 'true');
      }
      
      // Note: Prices are calculated dynamically using getItemPrice() which reads from localStorage
      // So we don't need to update cart state - the component will re-render naturally
    };

    // Listen for currency change events
    window.addEventListener('currencyChanged', handleCurrencyChange);
    
    // Listen for storage changes (currency selection)
    const handleStorageChange = (e) => {
      if (e.key === 'selectedCurrency' || e.key === 'userCountry') {
        handleCurrencyChange();
      }
    };
    window.addEventListener('storage', handleStorageChange);
    
    // Also check on mount
    handleCurrencyChange();

    return () => {
      window.removeEventListener('currencyChanged', handleCurrencyChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [paymentMethod]);

  // Keep the selected payment method valid for the shipping country once the
  // admin-configured country list has loaded, or when the country changes
  useEffect(() => {
    if (countryOptions.length === 0) return;
    const availableMethods = getAvailablePaymentMethods(shippingAddress.country);
    if (availableMethods.length && !availableMethods.find(m => m.value === paymentMethod)) {
      setPaymentMethod(availableMethods[0].value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countryOptions, shippingAddress.country]);

  useEffect(() => {
    if (cart && cart.items && cart.items.length > 0) {
      // Only fetch if cart has items and we haven't fetched recently
      fetchBundleOffers();
    } else {
      setBundleOffers([]);
      setAppliedBundleOffer(null);
      // If cart becomes empty, redirect to cart page
      if (cart && (!cart.items || cart.items.length === 0)) {
        toast.info('Your cart is empty');
        navigate('/cart');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart?.items?.length, navigate]);

  const fetchCart = async (showEmptyMessage = true) => {
    try {
      const res = await api.get('/api/cart', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setCart(res.data);
      if (!res.data || res.data.items.length === 0) {
        if (showEmptyMessage) {
          toast.info('Your cart is empty');
          navigate('/cart');
        }
      }
      // Return the cart data for chaining if needed
      return res.data;
    } catch (error) {
      toast.error('Error loading cart');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const fetchCodCharges = async () => {
    try {
      const res = await api.get('/api/settings/cod-charges');
      setCodCharges(parseFloat(res.data.codCharges) || 0);
    } catch (error) {
      console.error('Error fetching COD charges:', error);
      // Set default to 0 if error
      setCodCharges(0);
    }
  };

  const fetchOffers = async () => {
    try {
      // Fetch all active coupon offers for checkout (not filtered by showOnHomePage)
      const res = await api.get('/api/settings/offers/checkout');
      const allOffers = res.data.offers || [];
      
      // Filter to only show active coupon offers
      const activeOffers = allOffers.filter(offer => offer.isActive && offer.offerType === 'coupon');
      setOffers(activeOffers);
      
      // Auto-apply coupon code from localStorage if available (silently)
      const pendingCouponCode = localStorage.getItem('pendingCouponCode');
      if (pendingCouponCode && activeOffers.length > 0) {
        const coupon = activeOffers.find(
          offer => offer.code.toUpperCase() === pendingCouponCode.toUpperCase()
        );
        if (coupon) {
          setAppliedCoupon(coupon);
          setCouponCode(coupon.code);
          // Keep in localStorage so Home page can show "Applied" status
          // Don't show toast - coupon was already applied from another page
          window.dispatchEvent(new Event('couponApplied'));
        } else {
          localStorage.removeItem('pendingCouponCode'); // Clear if invalid
        }
      }
    } catch (error) {
      console.error('Error fetching offers:', error);
    }
  };

  const fetchBundleOffers = async () => {
    // Prevent multiple simultaneous calls
    if (fetchingBundleOffersRef.current) {
      return;
    }
    
    fetchingBundleOffersRef.current = true;
    try {
      const userCountry = getUserCountry();
      const selectedCurrency = localStorage.getItem('selectedCurrency') || getUserCurrency();
      const res = await api.get('/api/cart/bundle-offers', {
        params: {
          country: userCountry.country,
          currency: selectedCurrency
        },
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      // Backend already filters by country and validates country-specific pricing exists
      // Trust the backend results - if it returns an offer, it means country-specific pricing exists
      const applicableOffers = res.data.applicableOffers || [];
      console.log('📦 Bundle offers received from backend:', applicableOffers.length, 'for country:', userCountry.country);
      if (applicableOffers.length > 0) {
        console.log('📦 Offer codes:', applicableOffers.map(o => o.offer?.code));
      }
      // Removed console.log to prevent spam - uncomment for debugging if needed
      // console.log('Fetched applicable offers:', applicableOffers.length, applicableOffers);
      // console.log('Offer types:', applicableOffers.map(o => ({ code: o.offer?.code, type: o.offer?.offerType })));
      setBundleOffers(applicableOffers);
      
      // Check if currently applied bundle offer is still valid
      if (appliedBundleOffer) {
        const stillValid = applicableOffers.find(
          offer => offer.offer._id === appliedBundleOffer.offer._id
        );
        // Also verify country-specific pricing exists
        const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
        
        if (!stillValid || countryBundlePricing === null) {
          // Offer is no longer valid or doesn't have country-specific pricing, clear it
          setAppliedBundleOffer(null);
          if (countryBundlePricing === null) {
            toast.info('Bundle offer is not available for your country');
          } else {
            toast.info('Bundle offer is no longer applicable');
          }
        } else {
          // Update the applied offer with latest data
          setAppliedBundleOffer(stillValid);
          // Debug logging
          console.log('Updated bundle offer:', {
            bundleProducts: stillValid.bundleProducts,
            originalPriceProducts: stillValid.originalPriceProducts,
            totalBundlePrice: stillValid.totalBundlePrice || stillValid.bundlePrice,
            numberOfBundles: stillValid.numberOfBundles
          });
        }
      } else {
        // Auto-apply the first applicable bundle offer if available
        if (applicableOffers.length > 0) {
          setAppliedBundleOffer(applicableOffers[0]);
          const offerType = applicableOffers[0].offer?.offerType === 'carousel' ? 'Carousel' : 'Bundle';
          const savings = (applicableOffers[0].originalTotal - (applicableOffers[0].totalBundlePrice || applicableOffers[0].bundlePrice)).toFixed(2);
          toast.success(`${offerType} offer applied! Save ${formatPrice(parseFloat(savings))}`);
          // Debug logging
          console.log('Applied bundle offer:', {
            bundleProducts: applicableOffers[0].bundleProducts,
            originalPriceProducts: applicableOffers[0].originalPriceProducts,
            totalBundlePrice: applicableOffers[0].totalBundlePrice || applicableOffers[0].bundlePrice,
            numberOfBundles: applicableOffers[0].numberOfBundles
          });
        }
      }
    } catch (error) {
      console.error('Error fetching bundle offers:', error);
    } finally {
      fetchingBundleOffersRef.current = false;
    }
  };

  const handleDismissOffer = (offerId) => {
    setDismissedOffers([...dismissedOffers, offerId]);
  };

  // Color gradients for offer cards
  const offerColors = [
    'linear-gradient(135deg, #ff4f3a 0%, #ff7b3c 100%)',
    'linear-gradient(135deg, #1b2140 0%, #2a3366 100%)',
    'linear-gradient(135deg, #f59e0b 0%, #ffb627 100%)',
    'linear-gradient(135deg, #e0245e 0%, #ff5a7a 100%)',
    'linear-gradient(135deg, #5a1e24 0%, #8f2d3a 100%)',
    'linear-gradient(135deg, #0e9384 0%, #14b8a6 100%)',
    'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)',
    'linear-gradient(135deg, #ff5a3c 0%, #ffb627 100%)'
  ];

  const getOfferColor = (index) => {
    return offerColors[index % offerColors.length];
  };

  // Filter to show only active coupon offers (already filtered in fetchOffers, but double-check)
  const visibleOffers = offers.filter(
    offer => offer.isActive && offer.offerType === 'coupon' && !dismissedOffers.includes(offer._id)
  );

  const handleApplyCoupon = (code = null) => {
    setCouponError('');
    const codeToApply = code || couponCode.trim();
    
    if (!codeToApply) {
      setCouponError('Please enter a coupon code');
      return;
    }

    const coupon = offers.find(
      offer => offer.isActive && offer.code.toUpperCase() === codeToApply.toUpperCase()
    );

    if (coupon) {
      // Check if already applied - toggle it off
      if (appliedCoupon && appliedCoupon.code.toUpperCase() === coupon.code.toUpperCase()) {
        // Remove the coupon
        setAppliedCoupon(null);
        setCouponCode('');
        localStorage.removeItem('pendingCouponCode');
        window.dispatchEvent(new Event('couponApplied'));
        toast.info(`Coupon ${coupon.code} removed`);
        return;
      }
      
      // Apply the coupon
      setAppliedCoupon(coupon);
      setCouponCode(coupon.code);
      // Store in localStorage so Home page can show "Applied" status
      localStorage.setItem('pendingCouponCode', coupon.code);
      window.dispatchEvent(new Event('couponApplied'));
      // Show minimal toast
      toast.success(`Coupon ${coupon.code} applied!`);
    } else {
      setCouponError('Invalid coupon code');
      toast.error('Invalid coupon code');
    }
  };

  const handleApplyOffer = (offer) => {
    handleApplyCoupon(offer.code);
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
    setCouponError('');
    localStorage.removeItem('pendingCouponCode');
    window.dispatchEvent(new Event('couponApplied'));
    toast.info('Coupon removed');
  };

  // Helper function to get recalculated price for a cart item
  const getItemPrice = (item) => {
    const product = item.product;
    if (!product) return item.price;
    
    if (item.size) {
      // Get size-specific pricing
      const sizePricing = getSizePriceForCountry(product, item.size);
      return sizePricing.discountPrice || sizePricing.price;
    } else {
      // Get product-level pricing
      const countryPricing = getProductPriceForCountry(product);
      return countryPricing.discountPrice || countryPricing.price;
    }
  };

  // Calculate subtotal with bundle pricing applied (before coupon and COD charges)
  // Example: 2 products at ₹399 each, bundle offer: 2 products at ₹499
  // - cart.total = ₹798 (all at original price)
  // - bundleProductsTotal = ₹798 (2 products that get bundle price)
  // - bundlePriceToApply = ₹499 (bundle price for 2 products)
  // - subtotal = ₹798 - ₹798 + ₹499 = ₹499 ✓
  //
  // Example: 3 products at ₹399 each, bundle offer: 2 products at ₹499
  // - cart.total = ₹1197 (all at original price)
  // - bundleProductsTotal = ₹798 (2 products that get bundle price)
  // - bundlePriceToApply = ₹499 (bundle price for 2 products)
  // - subtotal = ₹1197 - ₹798 + ₹499 = ₹898 ✓ (₹499 bundle + ₹399 original)
  //
  // Example: 4 products at ₹399 each, bundle offer: 2 products at ₹499
  // - cart.total = ₹1596 (all at original price)
  // - bundleProductsTotal = ₹1596 (4 products that get bundle price)
  // - bundlePriceToApply = ₹998 (2 bundles: ₹499 + ₹499)
  // - subtotal = ₹1596 - ₹1596 + ₹998 = ₹998 ✓ (₹499 + ₹499)
  const calculateSubtotal = () => {
    if (!cart) return 0;
    
    // Recalculate total based on current currency
    let subtotal = 0;
    cart.items.forEach(item => {
      subtotal += getItemPrice(item) * item.quantity;
    });
    
    // Apply bundle pricing if applicable
    if (appliedBundleOffer && cart.items) {
      // Get matching product IDs from the offer
      const matchingProductIds = (appliedBundleOffer.matchingProducts || []).map(m => m.productId?.toString());
      
      // Calculate total for matching products at original price
      const matchingProductsTotal = cart.items.reduce((sum, item) => {
        const itemProductId = item.product?._id?.toString() || item.product?.toString();
        if (matchingProductIds.includes(itemProductId)) {
          return sum + (getItemPrice(item) * item.quantity);
        }
        return sum;
      }, 0);
      
      // Calculate total for products that get bundle pricing (at original price)
      const bundleProductsTotal = (appliedBundleOffer.bundleProducts || []).reduce((sum, bundleProduct) => {
        return sum + (bundleProduct.price * bundleProduct.quantity);
      }, 0);
      
      // Calculate total for products that stay at original price (excess quantities)
      const originalPriceProductsTotal = (appliedBundleOffer.originalPriceProducts || []).reduce((sum, origProduct) => {
        return sum + (origProduct.price * origProduct.quantity);
      }, 0);
      
      // Get country-specific bundle price
      const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
      
      // If country-specific pricing doesn't exist, don't apply bundle offer
      if (countryBundlePricing === null) {
        // Recalculate without bundle pricing
        return cart.items.reduce((sum, item) => {
          return sum + (getItemPrice(item) * item.quantity);
        }, 0);
      }
      
      // Get total bundle price to apply
      const bundlePriceToApply = appliedBundleOffer.totalBundlePrice || (countryBundlePricing.bundlePrice * (appliedBundleOffer.numberOfBundles || 1)) || 0;
      
      // Verify the breakdown is correct
      const breakdownTotal = bundleProductsTotal + originalPriceProductsTotal;
      if (Math.abs(breakdownTotal - matchingProductsTotal) > 0.01) {
        console.warn('Bundle breakdown mismatch!', {
          matchingProductsTotal,
          bundleProductsTotal,
          originalPriceProductsTotal,
          breakdownTotal
        });
      }
      
      // Formula: cart.total - bundleProductsTotal + bundlePriceToApply
      // 
      // Explanation:
      // - cart.total includes ALL products (matching + non-matching) at original price
      // - bundleProductsTotal = original price of products that get bundle pricing
      // - bundlePriceToApply = bundle price(s) to replace bundleProductsTotal
      // - originalPriceProductsTotal is already in cart.total, so it stays
      // - Non-matching products are also already in cart.total, so they stay
      //
      // Example: 3 products at ₹399 each, bundle offer: 2 products at ₹499
      // - cart.total = ₹1197 (all 3 at original price)
      // - matchingProductsTotal = ₹1197 (all 3 are matching)
      // - bundleProductsTotal = ₹798 (2 products × ₹399 that get bundle price)
      // - originalPriceProductsTotal = ₹399 (1 product × ₹399 that stays at original)
      // - bundlePriceToApply = ₹499 (bundle price for 2 products)
      // - subtotal = ₹1197 - ₹798 + ₹499 = ₹898 ✓ (₹499 bundle + ₹399 original)
      
      // Debug logging BEFORE calculation
      console.log('=== Subtotal Calculation Debug ===');
      console.log('Cart total:', cart.total);
      console.log('Matching products total:', matchingProductsTotal);
      console.log('Bundle products (from backend):', JSON.stringify(appliedBundleOffer.bundleProducts, null, 2));
      console.log('Original price products (from backend):', JSON.stringify(appliedBundleOffer.originalPriceProducts, null, 2));
      console.log('Bundle products total (to subtract):', bundleProductsTotal);
      console.log('Original price products total:', originalPriceProductsTotal);
      console.log('Bundle price to apply:', bundlePriceToApply);
      console.log('Number of bundles:', appliedBundleOffer.numberOfBundles);
      
      // The key issue: We need to ensure bundleProductsTotal only includes products that get bundle pricing
      // If bundleProducts contains all products, we need to recalculate based on numberOfBundles
      const requiredQuantity = appliedBundleOffer.bundleQuantity || 1;
      const numberOfBundles = appliedBundleOffer.numberOfBundles || 1;
      
      // Recalculate bundleProductsTotal to ensure it's correct
      // Only count the products that actually get bundle pricing (numberOfBundles * requiredQuantity)
      let recalculatedBundleProductsTotal = 0;
      let remainingForBundle = numberOfBundles * requiredQuantity;
      
      // Iterate through cart items and calculate which quantities get bundle pricing
      for (const item of cart.items) {
        const itemProductId = item.product?._id?.toString() || item.product?.toString();
        if (matchingProductIds.includes(itemProductId) && remainingForBundle > 0) {
          const quantityForBundle = Math.min(item.quantity, remainingForBundle);
          recalculatedBundleProductsTotal += getItemPrice(item) * quantityForBundle;
          remainingForBundle -= quantityForBundle;
        }
      }
      
      console.log('Recalculated bundle products total:', recalculatedBundleProductsTotal);
      console.log('Remaining for bundle after calculation:', remainingForBundle);
      
      // Use recalculated value (it's more accurate as it uses actual cart item prices)
      const finalBundleProductsTotal = recalculatedBundleProductsTotal > 0 ? recalculatedBundleProductsTotal : bundleProductsTotal;
      
      // Calculate subtotal: cart.total - products that get bundle pricing + bundle price
      // This ensures original price products (excess) remain in the total
      subtotal = subtotal - finalBundleProductsTotal + bundlePriceToApply;
      
      console.log('Final subtotal calculation:', {
        cartTotal: cart.total,
        finalBundleProductsTotal,
        bundlePriceToApply,
        calculatedSubtotal: subtotal
      });
      
      console.log('Final calculation:', {
        cartTotal: cart.total,
        finalBundleProductsTotal,
        bundlePriceToApply,
        calculatedSubtotal: subtotal
      });
      console.log('================================');
    }
    
    return subtotal;
  };

  // Calculate cart total with coupon discount and bundle pricing
  const calculateCartTotal = () => {
    if (!cart) return 0;
    
    let total = calculateSubtotal();
    
    // Ensure total is a valid number
    if (isNaN(total) || !isFinite(total)) {
      total = cart.total || 0;
    }
    
    // Apply coupon discount if applicable (on top of bundle pricing)
    const localCoupon = getLocalCoupon();
    if (localCoupon) {
      if (localCoupon.discountType === 'percentage') {
        const discount = (total * localCoupon.discount) / 100;
        total = Math.max(0, total - discount);
      } else {
        total = Math.max(0, total - localCoupon.discount);
      }
    }

    if (paymentMethod === 'cod') {
      total += getLocalCodCharges();
    }
    total = Math.round(total * 100) / 100;
    
    console.log('=== Final Total Calculation ===');
    console.log('Subtotal after bundle:', calculateSubtotal());
    console.log('Coupon discount:', localCoupon ? (localCoupon.discountType === 'percentage' ? `${localCoupon.discount}%` : formatPrice(localCoupon.discount)) : 'None');
    console.log('COD charges:', paymentMethod === 'cod' ? getLocalCodCharges() : 0);
    console.log('Final total:', total);
    console.log('================================');
    
    return total || 0;
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    // If country is changed, clear state if not India and update currency
    if (name === 'country') {
      setShippingAddress({
        ...shippingAddress,
        [name]: value,
        state: value === 'India' ? shippingAddress.state : ''
      });
      
      // Use the currency configured by admin for this country
      const countryRecord = findCountryByName(value);
      const selectedCurrency = countryRecord?.currency || getUserCurrency();
      if (countryRecord?.countryCode) {
        localStorage.setItem('userCountryCode', countryRecord.countryCode);
      }
      localStorage.setItem('userCountryManual', 'true');
      
      // Update currency in localStorage
      localStorage.setItem('selectedCurrency', selectedCurrency);
      localStorage.setItem('userCountry', value);
      
      // Dispatch event to update currency across the app
      window.dispatchEvent(new Event('currencyChanged'));
      
      // Force re-render to update prices
      if (cart) {
        setCart({ ...cart });
      }
      
      // Update payment methods based on new currency
      const availableMethods = getAvailablePaymentMethods(value);
      const currentMethod = paymentMethod;
      if (availableMethods.length && !availableMethods.find(m => m.value === currentMethod)) {
        setPaymentMethod(availableMethods[0].value);
      }
    } else {
      // Update shipping address for all other fields
      setShippingAddress({
        ...shippingAddress,
        [name]: value
      });
    }
  };

  const updateQuantity = async (itemId, newQuantity) => {
    if (newQuantity < 1) return;
    try {
      await api.put(
        `/api/cart/update/${itemId}`,
        { quantity: newQuantity },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      // Refresh cart data
      const updatedCart = await fetchCart(false);
      // Manually trigger bundle offers refresh to ensure state updates immediately
      if (updatedCart && updatedCart.items && updatedCart.items.length > 0) {
        await fetchBundleOffers();
      }
      // Dispatch event to update cart count in navbar
      window.dispatchEvent(new Event('cartUpdated'));
    } catch (error) {
      toast.error('Error updating cart');
    }
  };

  // Lazy load Razorpay script ONLY when user clicks pay
  const loadRazorpay = () => {
    return new Promise((resolve, reject) => {
      // Guard window access
      if (typeof window === 'undefined') {
        reject(new Error('Window not available'));
        return;
      }

      // If already loaded, resolve immediately
      if (window.Razorpay && typeof window.Razorpay === 'function') {
        resolve(true);
        return;
      }

      // Check if script already exists
      const existingScript = document.querySelector('script[src*="razorpay.com"]');
      if (existingScript) {
        // Wait for it to load
        existingScript.onload = () => resolve(true);
        existingScript.onerror = () => reject(new Error('Script load failed'));
        return;
      }

      // Create and load script
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true; // Async for non-blocking
      script.crossOrigin = 'anonymous';
      
      script.onload = () => {
        // Wait a bit for Razorpay to initialize
        setTimeout(() => {
          if (window.Razorpay && typeof window.Razorpay === 'function') {
            resolve(true);
          } else {
            reject(new Error('Razorpay not initialized'));
          }
        }, 100);
      };
      
      script.onerror = () => {
        reject(new Error('Failed to load Razorpay script'));
      };
      
      document.body.appendChild(script);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setProcessing(true);

    try {
      const res = await api.post(
        '/api/orders/create',
        {
          shippingAddress,
          paymentMethod,
          bundleOfferId: appliedBundleOffer?.offer._id,
          // Subtotal after bundle pricing, before coupon/COD: the server applies
          // the coupon and COD charge itself and checks it gets adjustedTotal
          subtotal: calculateSubtotal(),
          adjustedTotal: calculateCartTotal(),
          currency: getUserCurrency(), // both amounts above are in this currency
          couponCode: appliedCoupon?.code
        },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );

      // Handle PayPal payments (US/UK/Canada/Europe)
      if (paymentMethod === 'paypal') {
        if (res.data.approvalUrl) {
          // Redirect to PayPal Checkout (after recording that payment started)
          await reportPaymentEvent(res.data.order._id, 'started');
          window.location.href = res.data.approvalUrl;
        } else {
          toast.error('Failed to create PayPal payment session');
          setProcessing(false);
        }
        return;
      }

      // Handle Razorpay payments (India - card/upi)
      if (paymentMethod === 'card' || paymentMethod === 'upi') {
        try {
          // Load Razorpay ONLY when user clicks pay (lazy loading)
          await loadRazorpay();
          
          // Guard window access
          if (typeof window === 'undefined' || !window.Razorpay) {
            throw new Error('Razorpay not available');
          }

          // Initialize Razorpay with mobile-optimized configuration
          const options = {
            key: res.data.razorpayKeyId,
            // Server picks the charge currency: cards pay in the shopper's currency when
            // Razorpay supports it ($5.00 stays $5.00); UPI/unsupported currencies are converted to INR
            amount: res.data.razorpayAmount ?? Math.round(res.data.order.totalAmount * 100),
            currency: res.data.razorpayCurrency || 'INR',
            name: 'NexaStyle',
            description: 'Order Payment',
            order_id: res.data.razorpayOrderId,
            handler: async (response) => {
              try {
                const verifyRes = await api.post(
                  '/api/orders/verify-payment',
                  {
                    orderId: res.data.order._id,
                    paymentId: response.razorpay_payment_id,
                    signature: response.razorpay_signature,
                    razorpay_order_id: response.razorpay_order_id
                  },
                  {
                    headers: {
                      Authorization: `Bearer ${localStorage.getItem('token')}`
                    }
                  }
                );
                
                if (verifyRes.data.success) {
                  toast.success('Payment successful! Order placed.');
                  navigate('/orders');
                } else {
                  toast.error(verifyRes.data.message || 'Payment verification failed');
                }
              } catch (error) {
                console.error('Payment verification error:', error);
                const errorMessage = error.response?.data?.message || error.message || 'Payment verification failed';
                toast.error(errorMessage);
              }
            },
            modal: {
              ondismiss: () => {
                toast.info('Payment cancelled');
                reportPaymentEvent(res.data.order._id, 'cancelled', 'Customer closed the payment window');
                setProcessing(false);
              },
              escape: true,
              animation: true
            },
            prefill: {
              name: `${shippingAddress.firstName} ${shippingAddress.lastName}`.trim(),
              email: '',
              contact: shippingAddress.phone
            },
            theme: {
              color: '#ff5a3c'
            },
            // Mobile-specific optimizations
            ...(isMobile && {
              config: {
                display: {
                  blocks: {
                    banks: {
                      name: "All payment methods",
                      instruments: [
                        {
                          method: "card"
                        },
                        {
                          method: "netbanking"
                        },
                        {
                          method: "wallet"
                        },
                        {
                          method: "upi"
                        }
                      ]
                    }
                  },
                  sequence: ["block.banks"],
                  preferences: {
                    show_default_blocks: true
                  }
                }
              },
              retry: {
                enabled: true,
                max_count: 4
              }
            })
          };

          const razorpay = new window.Razorpay(options);
          
          // Add event listeners for better error handling
          razorpay.on('payment.failed', function (response) {
            console.error('Payment failed:', response);
            const failReason = response.error?.description || response.error?.reason || 'Unknown error';
            toast.error(`Payment failed: ${failReason}`);
            reportPaymentEvent(res.data.order._id, 'failed', failReason);
            setProcessing(false);
          });
          
          razorpay.on('payment.authorized', function (response) {
            console.log('Payment authorized:', response);
          });
          
          reportPaymentEvent(res.data.order._id, 'started');

          // Open Razorpay modal with small delay on mobile
          if (isMobile) {
            setTimeout(() => {
              razorpay.open();
            }, 100);
          } else {
            razorpay.open();
          }
        } catch (error) {
          console.error('Razorpay error:', error);
          reportPaymentEvent(res.data.order._id, 'failed', `Payment gateway didn't load: ${error.message || 'unknown error'}`);
          toast.error(error.message || 'Failed to initialize payment gateway. Please try again.');
          setProcessing(false);
        }
      } else if (paymentMethod === 'cod') {
        // For COD orders, clear cart and navigate to orders
        toast.success('Order placed successfully! You will pay on delivery.');
        navigate('/orders');
      } else {
        toast.success('Order placed successfully!');
        navigate('/orders');
      }
    } catch (error) {
      console.error('Error placing order:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error || error.message || 'Error placing order';
      const errorHint = error.response?.data?.hint || '';
      toast.error(errorHint ? `${errorMessage}. ${errorHint}` : errorMessage);
      console.error('Full error response:', error.response?.data);
      setProcessing(false);
    }
  };

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  return (
    <div className="checkout-page">
      <div className="checkout-container">
        <PageTitle>Checkout</PageTitle>
        <div className="checkout-content">
          <form onSubmit={handleSubmit} className="checkout-form">
            <div className="form-section">
              <h2>Shipping Address</h2>
              <div className="form-row">
                <div className="form-group">
                  <label>First Name *</label>
                  <input
                    type="text"
                    name="firstName"
                    value={shippingAddress.firstName}
                    onChange={handleInputChange}
                    placeholder="Enter your first name"
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Last Name *</label>
                  <input
                    type="text"
                    name="lastName"
                    value={shippingAddress.lastName}
                    onChange={handleInputChange}
                    placeholder="Enter your last name"
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label>Street Address *</label>
                <textarea
                  name="streetAddress"
                  value={shippingAddress.streetAddress}
                  onChange={handleInputChange}
                  placeholder="Enter your complete street address"
                  required
                  rows="3"
                />
              </div>
              {shippingAddress.country === 'India' ? (
                <div className="form-row">
                  <div className="form-group">
                    <label>State *</label>
                    <select
                      name="state"
                      value={shippingAddress.state}
                      onChange={handleInputChange}
                      required
                    >
                      <option value="">Select State</option>
                      <option value="Andhra Pradesh">Andhra Pradesh</option>
                      <option value="Arunachal Pradesh">Arunachal Pradesh</option>
                      <option value="Assam">Assam</option>
                      <option value="Bihar">Bihar</option>
                      <option value="Chhattisgarh">Chhattisgarh</option>
                      <option value="Goa">Goa</option>
                      <option value="Gujarat">Gujarat</option>
                      <option value="Haryana">Haryana</option>
                      <option value="Himachal Pradesh">Himachal Pradesh</option>
                      <option value="Jharkhand">Jharkhand</option>
                      <option value="Karnataka">Karnataka</option>
                      <option value="Kerala">Kerala</option>
                      <option value="Madhya Pradesh">Madhya Pradesh</option>
                      <option value="Maharashtra">Maharashtra</option>
                      <option value="Manipur">Manipur</option>
                      <option value="Meghalaya">Meghalaya</option>
                      <option value="Mizoram">Mizoram</option>
                      <option value="Nagaland">Nagaland</option>
                      <option value="Odisha">Odisha</option>
                      <option value="Punjab">Punjab</option>
                      <option value="Rajasthan">Rajasthan</option>
                      <option value="Sikkim">Sikkim</option>
                      <option value="Tamil Nadu">Tamil Nadu</option>
                      <option value="Telangana">Telangana</option>
                      <option value="Tripura">Tripura</option>
                      <option value="Uttar Pradesh">Uttar Pradesh</option>
                      <option value="Uttarakhand">Uttarakhand</option>
                      <option value="West Bengal">West Bengal</option>
                      <option value="Andaman and Nicobar Islands">Andaman and Nicobar Islands</option>
                      <option value="Chandigarh">Chandigarh</option>
                      <option value="Dadra and Nagar Haveli and Daman and Diu">Dadra and Nagar Haveli and Daman and Diu</option>
                      <option value="Delhi">Delhi</option>
                      <option value="Jammu and Kashmir">Jammu and Kashmir</option>
                      <option value="Ladakh">Ladakh</option>
                      <option value="Lakshadweep">Lakshadweep</option>
                      <option value="Puducherry">Puducherry</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Town / City *</label>
                    <input
                      type="text"
                      name="townCity"
                      value={shippingAddress.townCity}
                      onChange={handleInputChange}
                      placeholder="Enter your city"
                      required
                    />
                  </div>
                </div>
              ) : (
                <div className="form-group">
                  <label>Town / City *</label>
                  <input
                    type="text"
                    name="townCity"
                    value={shippingAddress.townCity}
                    onChange={handleInputChange}
                    placeholder="Enter your city"
                    required
                  />
                </div>
              )}
              <div className="form-group">
                <label>Country *</label>
                <select
                  name="country"
                  value={shippingAddress.country}
                  onChange={handleInputChange}
                  required
                >
                  {countryOptions.length > 0 ? (
                    countryOptions.map(c => (
                      <option key={c._id || c.countryCode} value={c.country}>
                        {c.country}
                      </option>
                    ))
                  ) : (
                    // Until enabled countries load, show only the current selection
                    <option value={shippingAddress.country}>{shippingAddress.country}</option>
                  )}
                </select>
              </div>
              <div className="form-group">
                <label>Postcode / ZIP *</label>
                <input
                  type="text"
                  name="postcode"
                  value={shippingAddress.postcode}
                  onChange={handleInputChange}
                  placeholder="Enter postal code"
                  required
                />
              </div>
              <div className="form-group">
                <label>Phone *</label>
                <input
                  type="tel"
                  name="phone"
                  value={shippingAddress.phone}
                  onChange={handleInputChange}
                  placeholder="Enter your phone number"
                  required
                />
              </div>
            </div>

            {/* Bundle & Carousel Offers Section */}
            {bundleOffers.length > 0 && (
              <div className="form-section offers-section-checkout">
                <h2>📦 Bundle & Carousel Offers</h2>
                <div className="offers-container-checkout">
                  {bundleOffers.map((bundleOffer, index) => (
                    <div
                      key={bundleOffer.offer._id}
                      className={`offer-card-checkout ${appliedBundleOffer?.offer._id === bundleOffer.offer._id ? 'applied' : ''}`}
                      style={{ background: 'linear-gradient(135deg, #ff4f3a 0%, #ff7b3c 100%)' }}
                    >
                      <div className="offer-content-checkout">
                        <div className="offer-code-checkout">{bundleOffer.offer.code}</div>
                        <div className="offer-discount-checkout">
                          <span>
                            {bundleOffer.offer.carouselDisplayText || bundleOffer.offer.bundleDisplayText || (() => {
                              const countryBundlePricing = getBundlePriceForCountry(bundleOffer.offer);
                              const bundlePricePerBundle = countryBundlePricing?.bundlePrice || bundleOffer.bundlePrice || 0;
                              return `${bundleOffer.bundleQuantity || bundleOffer.offer.bundleQuantity || 'X'} products at ${formatPrice(bundlePricePerBundle, countryBundlePricing?.currency || getUserCurrency())}`;
                            })()}
                          </span>
                          <div style={{ fontSize: '12px', marginTop: '4px' }}>
                            {(() => {
                              const countryBundlePricing = getBundlePriceForCountry(bundleOffer.offer);
                              const bundlePricePerBundle = countryBundlePricing?.bundlePrice || bundleOffer.bundlePrice || 0;
                              const numberOfBundles = bundleOffer.numberOfBundles || 1;
                              const totalBundlePrice = bundlePricePerBundle * numberOfBundles;
                              return `Save ${formatPrice(bundleOffer.originalTotal - totalBundlePrice, countryBundlePricing?.currency || getUserCurrency())} on ${bundleOffer.matchingProducts.length} product(s)`;
                            })()}
                          </div>
                        </div>
                        {bundleOffer.offer.description && (
                          <div className="offer-description-checkout">{bundleOffer.offer.description}</div>
                        )}
                        <button
                          className={`offer-apply-btn-checkout ${appliedBundleOffer?.offer._id === bundleOffer.offer._id ? 'applied' : ''}`}
                          onClick={() => {
                            if (appliedBundleOffer?.offer._id === bundleOffer.offer._id) {
                              setAppliedBundleOffer(null);
                              toast.info('Bundle offer removed');
                            } else {
                              setAppliedBundleOffer(bundleOffer);
                              const countryBundlePricing = getBundlePriceForCountry(bundleOffer.offer);
                              const bundlePricePerBundle = countryBundlePricing?.bundlePrice || bundleOffer.bundlePrice || 0;
                              const numberOfBundles = bundleOffer.numberOfBundles || 1;
                              const totalBundlePrice = bundlePricePerBundle * numberOfBundles;
                              toast.success(`Bundle offer applied! Save ${formatPrice(bundleOffer.originalTotal - totalBundlePrice, countryBundlePricing?.currency || getUserCurrency())}`);
                            }
                          }}
                        >
                          {appliedBundleOffer?.offer._id === bundleOffer.offer._id ? 'Remove' : 'Apply'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Coupon Offers Section */}
            {visibleOffers.length > 0 && (
              <div className="form-section offers-section-checkout">
                <h2>🎉 Special Offers</h2>
                <div className="offers-container-checkout">
                  {visibleOffers.map((offer, index) => (
                    <div
                      key={offer._id}
                      className="offer-card-checkout"
                      style={{ background: getOfferColor(index) }}
                    >
                      <div className="offer-content-checkout">
                        <div className="offer-code-checkout">{offer.code}</div>
                        <div className="offer-discount-checkout">
                          <span>
                            {offer.couponDisplayText || 
                             (offer.discountType === 'percentage' 
                               ? `${offer.discount}% OFF` 
                               : `${formatPrice(convertFromINR(offer.discount))} OFF`)}
                          </span>
                        </div>
                        {offer.description && (
                          <div className="offer-description-checkout">{offer.description}</div>
                        )}
                        <button
                          className={`offer-apply-btn-checkout ${appliedCoupon?.code === offer.code ? 'applied' : ''}`}
                          onClick={() => handleApplyOffer(offer)}
                        >
                          {appliedCoupon?.code === offer.code ? 'Remove' : 'Apply'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="form-section">
              <h2>Payment Method</h2>
              <div className="payment-options">
                {getAvailablePaymentMethods().map((method) => (
                  <label key={method.value} className="payment-option">
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method.value}
                      checked={paymentMethod === method.value}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    />
                    <span>{method.label}</span>
                    {method.value === 'cod' && paymentMethod === 'cod' && getLocalCodCharges() > 0 && (
                      <span className="cod-charge-badge">+ {formatPrice(getLocalCodCharges())} extra charges</span>
                    )}
                  </label>
                ))}
              </div>
              {(paymentMethod === 'card' || paymentMethod === 'upi') && getRazorpayChargeCurrency(paymentMethod, getUserCurrency()) !== getUserCurrency() && (
                <p className="payment-currency-note">
                  {paymentMethod === 'upi' ? 'UPI payments are' : `Card payments in ${getUserCurrency()} are`} charged in Indian Rupees: about{' '}
                  <strong>{formatPrice(convertCurrency(calculateCartTotal(), getUserCurrency(), 'INR'), 'INR')}</strong>{' '}
                  for your {formatPrice(calculateCartTotal())} order. Your bank may add a conversion fee.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="place-order-btn"
              disabled={processing}
            >
              {processing ? 'Processing...' : `Place Order · ${formatPrice(calculateCartTotal())}`}
            </button>
            <p className="checkout-secure-note">
              <FiLock aria-hidden="true" /> Your details are sent securely
            </p>
          </form>

          <div className="order-summary">
            <div className="checkout-summary-head">
              <h2>Order Summary</h2>
              <button type="button" className="checkout-edit-cart" onClick={() => navigate('/cart')}>
                Edit cart
              </button>
            </div>
            <div className="cart-summary-lines">
              {cart?.items.map((item) => {
                // Recalculate price based on selected currency and size
                const itemPrice = getItemPrice(item);
                const product = item.product;
                let itemCurrency = getUserCurrency();
                
                if (product) {
                  if (item.size) {
                    // Get size-specific pricing for currency
                    const sizePricing = getSizePriceForCountry(product, item.size);
                    itemCurrency = sizePricing.currency;
                  } else {
                    // Get product-level pricing for currency
                    const countryPricing = getProductPriceForCountry(product);
                    itemCurrency = countryPricing.currency;
                  }
                }
                
                const imageToShow = item.selectedImage || (item.product?.images?.[0]);

                return (
                  <div key={item._id} className="cart-summary-line">
                    <div className="cart-summary-thumb">
                      {imageToShow ? (
                        <img
                          src={getOptimizedImageUrl(imageToShow, 120)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          width="48"
                          height="48"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.style.visibility = 'hidden';
                          }}
                        />
                      ) : null}
                    </div>
                    <div className="cart-summary-line-info">
                      <span className="cart-summary-line-name" title={item.product?.name}>
                        {item.product?.name}
                      </span>
                      <span className="cart-summary-line-meta">
                        {item.size}
                        {item.size && item.color && ' · '}
                        {item.color && (
                          <>
                            <span
                              className="checkout-line-swatch"
                              style={{ backgroundColor: getColorValue(item.color) }}
                              aria-hidden="true"
                            ></span>
                            {item.color}
                          </>
                        )}
                      </span>
                      <div className="checkout-line-qty">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item._id, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          aria-label="Decrease quantity"
                        >
                          <FiMinus />
                        </button>
                        <span aria-live="polite">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item._id, item.quantity + 1)}
                          aria-label="Increase quantity"
                        >
                          <FiPlus />
                        </button>
                      </div>
                    </div>
                    <span className="cart-summary-line-price">
                      {formatPrice(itemPrice * item.quantity, itemCurrency)}
                    </span>
                  </div>
                );
              })}
            </div>
            
            {/* Order Summary Calculations */}
            {(() => {
              if (!cart) return null;
              
              // Calculate bundle price and original price products separately
              let bundlePriceDisplay = 0;
              let originalPriceProductsTotal = 0;
              let nonMatchingProductsTotal = 0;
              
              if (appliedBundleOffer && cart.items) {
                // Get country-specific bundle price
                const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
                
                // If country-specific pricing doesn't exist, don't show bundle offer
                if (countryBundlePricing === null) {
                  bundlePriceDisplay = 0;
                } else {
                  const bundlePricePerBundle = countryBundlePricing.bundlePrice || 0;
                  const numberOfBundles = appliedBundleOffer.numberOfBundles || 1;
                  const bundlePriceToApply = bundlePricePerBundle * numberOfBundles;
                  bundlePriceDisplay = bundlePriceToApply || 0;
                }
                
                // Get matching product IDs
                const matchingProductIds = (appliedBundleOffer.matchingProducts || []).map(m => m.productId?.toString());
                
                // Calculate original price products total (products not in bundle but matching the offer)
                const originalPriceProducts = appliedBundleOffer.originalPriceProducts || [];
                originalPriceProductsTotal = originalPriceProducts.reduce((sum, origProduct) => {
                  return sum + (origProduct.price * origProduct.quantity);
                }, 0);
                
                // Calculate non-matching products total (products not in the offer at all)
                nonMatchingProductsTotal = cart.items.reduce((sum, item) => {
                  const itemProductId = item.product?._id?.toString() || item.product?.toString();
                  if (!matchingProductIds.includes(itemProductId)) {
                    return sum + (getItemPrice(item) * item.quantity);
                  }
                  return sum;
                }, 0);
              } else {
                // No bundle offer, recalculate total based on current currency
                nonMatchingProductsTotal = cart.items.reduce((sum, item) => {
                  return sum + (getItemPrice(item) * item.quantity);
                }, 0);
              }
              
              // Calculate coupon discount for display
              const subtotalAfterBundle = calculateSubtotal();
              let couponDiscountDisplay = 0;
              const localCoupon = getLocalCoupon();
              if (localCoupon) {
                if (localCoupon.discountType === 'percentage') {
                  couponDiscountDisplay = (subtotalAfterBundle * localCoupon.discount) / 100;
                } else {
                  couponDiscountDisplay = Math.min(localCoupon.discount, subtotalAfterBundle);
                }
              }
              
              return (
                <>
                  {appliedBundleOffer && bundlePriceDisplay > 0 && (() => {
                    // Double-check that country-specific pricing exists
                    const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
                    if (countryBundlePricing === null) {
                      return null; // Don't show if no country-specific pricing
                    }
                    return (
                      <div className="summary-bundle-price">
                        <span>
                          Bundle Offer ({appliedBundleOffer.offer.code}): 
                          <span style={{ fontSize: '12px', display: 'block', color: '#666' }}>
                            {(() => {
                              const bundleQty = (appliedBundleOffer.bundleProducts || []).reduce((sum, p) => sum + p.quantity, 0);
                              const originalQty = (appliedBundleOffer.originalPriceProducts || []).reduce((sum, p) => sum + p.quantity, 0);
                              const numberOfBundles = appliedBundleOffer.numberOfBundles || 1;
                              if (originalQty > 0) {
                                return `${numberOfBundles} bundle(s) - ${bundleQty} product(s) at bundle price`;
                              }
                              return `${numberOfBundles} bundle(s) - ${bundleQty} product(s) at bundle price`;
                            })()}
                          </span>
                        </span>
                        <span>{formatPrice(bundlePriceDisplay, countryBundlePricing.currency || getUserCurrency())}</span>
                      </div>
                    );
                  })()}
                  
                  {appliedBundleOffer && originalPriceProductsTotal > 0 && (
                    <div className="summary-original-price-products">
                      <span>
                        Products at Original Price: 
                        <span style={{ fontSize: '12px', display: 'block', color: '#666' }}>
                          {(() => {
                            const originalQty = (appliedBundleOffer.originalPriceProducts || []).reduce((sum, p) => sum + p.quantity, 0);
                            return `${originalQty} product(s) at original price`;
                          })()}
                        </span>
                      </span>
                      <span>{formatPrice(originalPriceProductsTotal)}</span>
                    </div>
                  )}
                  
                  {appliedBundleOffer && nonMatchingProductsTotal > 0 && (
                    <div className="summary-non-matching-products">
                      <span>
                        Other Products: 
                        <span style={{ fontSize: '12px', display: 'block', color: '#666' }}>
                          Products not in offer
                        </span>
                      </span>
                      <span>{formatPrice(nonMatchingProductsTotal)}</span>
                    </div>
                  )}
                  
                  {!appliedBundleOffer && (
                    <div className="summary-subtotal">
                      <span>Subtotal:</span>
                      <span>{formatPrice(calculateSubtotal())}</span>
                    </div>
                  )}
                  
                  {localCoupon && couponDiscountDisplay > 0 && (
                    <div className="summary-coupon-discount">
                      <span>
                        Discount ({localCoupon.code}):
                        {localCoupon.discountType === 'percentage'
                          ? ` -${localCoupon.discount}%`
                          : ` -${formatPrice(localCoupon.discount)}`}
                      </span>
                      <span>-{formatPrice(couponDiscountDisplay)}</span>
                    </div>
                  )}

                  {paymentMethod === 'cod' && getLocalCodCharges() > 0 && (
                    <div className="summary-cod-charges">
                      <span>COD Charges:</span>
                      <span>{formatPrice(getLocalCodCharges())}</span>
                    </div>
                  )}
                  
                  <div className="summary-shipping">
                    <span>Shipping:</span>
                    <span className="summary-free">Free</span>
                  </div>

                  <div className="summary-place-order-price">
                    <span>Total</span>
                    <span>{formatPrice(calculateCartTotal())}</span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Checkout;


