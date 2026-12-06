import React, { useEffect, useState } from 'react';
import PageTitle from '../components/PageTitle';
import { useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../hooks/useAuth';
import { toast } from 'react-toastify';
import { FiTrash2, FiPlus, FiMinus, FiArrowRight, FiLock, FiTruck, FiShoppingBag } from 'react-icons/fi';
import { getOptimizedImageUrl } from '../utils/config';
import { formatPrice, getUserCurrency, getSizePriceForCountry, getProductPriceForCountry, getBundlePriceForCountry, getUserCountry, localizeCoupon } from '../utils/currency';
import './Cart.css';
import './Checkout.css';

// Color name to hex mapping (same as ProductDetail)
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

const Cart = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [offers, setOffers] = useState([]);
  const [bundleOffers, setBundleOffers] = useState([]);
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [appliedBundleOffer, setAppliedBundleOffer] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    fetchCart();
    fetchOffers();
    
    // Listen for coupon updates from other pages
    const handleCouponUpdate = () => {
      fetchOffers();
    };
    
    // Listen for currency changes
    const handleCurrencyChange = () => {
      // When currency/country changes, just refetch bundle offers
      fetchBundleOffers();
    };

    const handleStorageChange = (e) => {
      if (e.key === 'selectedCurrency' || e.key === 'userCountry') {
        handleCurrencyChange();
      } else {
        handleCouponUpdate();
      }
    };
    
    window.addEventListener('couponApplied', handleCouponUpdate);
    window.addEventListener('currencyChanged', handleCurrencyChange);
    window.addEventListener('storage', handleStorageChange);
    
    return () => {
      window.removeEventListener('couponApplied', handleCouponUpdate);
      window.removeEventListener('currencyChanged', handleCurrencyChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (cart && cart.items && cart.items.length > 0) {
      fetchBundleOffers();
    } else {
      setBundleOffers([]);
      setAppliedBundleOffer(null);
    }
  }, [cart]);

  const fetchCart = async () => {
    try {
      const res = await api.get('/api/cart', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setCart(res.data);
    } catch (error) {
      toast.error('Error loading cart');
    } finally {
      setLoading(false);
    }
  };

  const fetchOffers = async () => {
    try {
      const res = await api.get('/api/settings/offers');
      setOffers(res.data.offers || []);
      
      // Check for applied coupon from localStorage
      const pendingCouponCode = localStorage.getItem('pendingCouponCode');
      if (pendingCouponCode && res.data.offers) {
        const coupon = res.data.offers.find(
          offer => offer.isActive && offer.code.toUpperCase() === pendingCouponCode.toUpperCase()
        );
        if (coupon) {
          setAppliedCoupon(localizeCoupon(coupon));
        }
      }
    } catch (error) {
      console.error('Error fetching offers:', error);
    }
  };

  const fetchBundleOffers = async () => {
    try {
      const userCountry = getUserCountry();
      const selectedCurrency = localStorage.getItem('selectedCurrency') || getUserCurrency();
      console.log('🔍 Fetching bundle offers - Country:', userCountry.country, 'Currency:', selectedCurrency);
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
      } else {
        console.log('⚠️ No bundle offers found for country:', userCountry.country, 'currency:', selectedCurrency);
      }
      setBundleOffers(applicableOffers);
      
      // Check if currently applied bundle offer is still valid
      if (appliedBundleOffer) {
        const stillValid = applicableOffers.find(
          offer => offer.offer._id === appliedBundleOffer.offer._id
        );
        // Also verify country-specific pricing exists for current country/currency
        const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
        
        if (!stillValid || countryBundlePricing === null) {
          // Offer is no longer valid or doesn't have country-specific pricing, clear it
          setAppliedBundleOffer(null);
          if (countryBundlePricing === null) {
            console.log('Bundle offer cleared - no country-specific pricing available');
            toast.info('Bundle offer is not available for your country');
          }
        } else {
          // Update the applied offer with latest data (important for quantity changes)
          setAppliedBundleOffer(stillValid);
        }
      } else {
        // Auto-apply the first applicable bundle offer if available
        // Backend already filters to only return offers with country-specific pricing
        if (applicableOffers.length > 0) {
          // Double-check frontend validation before applying
          const firstOffer = applicableOffers[0];
          const countryBundlePricing = getBundlePriceForCountry(firstOffer.offer);
          if (countryBundlePricing !== null) {
            setAppliedBundleOffer(firstOffer);
          } else {
            console.log('Skipping auto-apply - no country-specific pricing found');
          }
        }
      }
    } catch (error) {
      console.error('Error fetching bundle offers:', error);
    }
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

  // Calculate subtotal with bundle pricing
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
      
      // Calculate total for products that get bundle pricing (at original price)
      const bundleProductsTotal = (appliedBundleOffer.bundleProducts || []).reduce((sum, bundleProduct) => {
        return sum + (bundleProduct.price * bundleProduct.quantity);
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
      
      const bundlePricePerBundle = countryBundlePricing.bundlePrice || 0;
      const requiredQuantity = appliedBundleOffer.bundleQuantity || 1;
      const numberOfBundles = appliedBundleOffer.numberOfBundles || 1;
      const bundlePriceToApply = bundlePricePerBundle * numberOfBundles;
      
      // Recalculate bundleProductsTotal to ensure it's correct
      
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
      
      const finalBundleProductsTotal = recalculatedBundleProductsTotal > 0 ? recalculatedBundleProductsTotal : bundleProductsTotal;
      
      // Calculate subtotal: recalculated total - products that get bundle pricing + bundle price
      subtotal = subtotal - finalBundleProductsTotal + bundlePriceToApply;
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
    if (appliedCoupon) {
      if (appliedCoupon.discountType === 'percentage') {
        const discount = (total * appliedCoupon.discount) / 100;
        total = Math.max(0, total - discount);
      } else {
        total = Math.max(0, total - appliedCoupon.discount);
      }
    }
    
    return total || 0;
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
      await fetchCart();
      // Refresh bundle offers to update breakdown (important when quantity changes affect bundles)
      await fetchBundleOffers();
      // Dispatch event to update cart count in navbar
      window.dispatchEvent(new Event('cartUpdated'));
    } catch (error) {
      toast.error('Error updating cart');
    }
  };

  const removeItem = async (itemId) => {
    try {
      await api.delete(`/api/cart/remove/${itemId}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      toast.success('Item removed from cart');
      fetchCart();
      // Dispatch event to update cart count in navbar
      window.dispatchEvent(new Event('cartUpdated'));
    } catch (error) {
      toast.error('Error removing item');
    }
  };

  if (loading) {
    return <div className="loading">Loading cart...</div>;
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="cart-empty">
        <FiShoppingBag className="cart-empty-icon" aria-hidden="true" />
        <h2>Your cart is empty</h2>
        <p>Looks like you haven't added anything yet.</p>
        <button onClick={() => navigate('/products')}>Start Shopping</button>
      </div>
    );
  }

  const totalQuantity = cart.items.reduce((sum, item) => sum + (item.quantity || 0), 0);

  return (
    <div className="cart-page">
      <div className="cart-container">
        <div className="cart-heading">
          <PageTitle>Shopping Cart</PageTitle>
          <span className="cart-heading-count">
            {totalQuantity} {totalQuantity === 1 ? 'item' : 'items'}
          </span>
        </div>

        {/* Bundle & Carousel Offers - Compact Cards */}
        {bundleOffers.length > 0 && (
          <div className="offers-section-cart">
            <h2>📦 Bundle & Carousel Offers</h2>
            <div className="offers-container-cart">
              {bundleOffers.map((bundleOffer) => {
                const countryBundlePricing = getBundlePriceForCountry(bundleOffer.offer);
                const bundlePricePerBundle = countryBundlePricing?.bundlePrice || bundleOffer.bundlePrice || 0;
                const numberOfBundles = bundleOffer.numberOfBundles || 1;
                const totalBundlePrice = bundlePricePerBundle * numberOfBundles;
                const saving = (bundleOffer.originalTotal - totalBundlePrice) || 0;

                const mainText =
                  bundleOffer.offer.carouselDisplayText ||
                  bundleOffer.offer.bundleDisplayText ||
                  `${bundleOffer.bundleQuantity || bundleOffer.offer.bundleQuantity || 'X'} products at ${formatPrice(
                    bundlePricePerBundle,
                    countryBundlePricing?.currency || getUserCurrency()
                  )}`;

                return (
                  <div
                    key={bundleOffer.offer._id}
                    className={`offer-card-cart ${appliedBundleOffer?.offer._id === bundleOffer.offer._id ? 'applied' : ''}`}
                    title={bundleOffer.offer.description || mainText}
                  >
                    <span className="offer-tag-cart">
                      {bundleOffer.offer.offerType === 'carousel' ? 'Carousel' : 'Bundle'}
                    </span>
                    <span className="offer-code-cart">{bundleOffer.offer.code}</span>
                    <span className="offer-main-text-cart">{mainText}</span>
                    {saving > 0 && (
                      <span className="offer-saving-cart">
                        Save {formatPrice(saving, countryBundlePricing?.currency || getUserCurrency())}
                      </span>
                    )}
                    <button
                      className={`offer-apply-btn-cart ${appliedBundleOffer?.offer._id === bundleOffer.offer._id ? 'applied' : ''}`}
                      onClick={() => {
                        if (appliedBundleOffer?.offer._id === bundleOffer.offer._id) {
                          setAppliedBundleOffer(null);
                          toast.info('Bundle offer removed');
                        } else {
                          setAppliedBundleOffer(bundleOffer);
                          if (saving > 0) {
                            toast.success(
                              `Bundle offer applied! Save ${formatPrice(saving, countryBundlePricing?.currency || getUserCurrency())}`
                            );
                          } else {
                            toast.success('Bundle offer applied!');
                          }
                        }
                      }}
                    >
                      {appliedBundleOffer?.offer._id === bundleOffer.offer._id ? 'Remove' : 'Apply'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="cart-content">
          <div className="cart-items">
            {cart.items.map((item) => {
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
              
              const productId = item.product?._id;
              const goToProduct = () => productId && navigate(`/product/${productId}`);

              return (
                <div key={item._id} className="cart-item">
                  <div
                    className="cart-item-image"
                    onClick={goToProduct}
                    role={productId ? 'link' : undefined}
                  >
                    {(() => {
                      // Use selectedImage if available (color-specific), otherwise fall back to first product image
                      const imageToShow = item.selectedImage || (item.product?.images?.[0]);
                      return imageToShow ? (
                        <img 
                          src={getOptimizedImageUrl(imageToShow, 300)} 
                          alt={item.product?.name}
                          loading="lazy"
                          decoding="async"
                          width="300"
                          height="300"
                          style={{
                            width: "100%",
                            aspectRatio: "1 / 1",
                            objectFit: "cover",
                            backgroundColor: "var(--surface-alt)"
                          }}
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em"%3ENo Image%3C/text%3E%3C/svg%3E';
                          }}
                        />
                      ) : (
                        <div className="placeholder-image">No Image</div>
                      );
                    })()}
                  </div>
                  <div className="cart-item-info">
                    <h3 onClick={goToProduct} title={item.product?.name}>{item.product?.name}</h3>
                    <div className="cart-item-meta">
                      {item.size && (
                        <span className="cart-item-chip">
                          <span className="cart-item-chip-label">Size</span> {item.size}
                        </span>
                      )}
                      {item.color && (
                        <span className="cart-item-chip cart-item-color">
                          <span
                            className="cart-color-swatch"
                            style={{ backgroundColor: getColorValue(item.color) }}
                            title={item.color}
                          ></span>
                          {item.color}
                        </span>
                      )}
                    </div>
                    <p className="cart-item-price">
                      {formatPrice(itemPrice, itemCurrency)}
                      {item.quantity > 1 && <span className="cart-item-each"> each</span>}
                    </p>
                  </div>
                  <div className="cart-item-actions">
                    <div className="cart-item-quantity">
                      <button
                        onClick={() => updateQuantity(item._id, item.quantity - 1)}
                        disabled={item.quantity <= 1}
                        aria-label="Decrease quantity"
                      >
                        <FiMinus />
                      </button>
                      <span aria-live="polite">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item._id, item.quantity + 1)}
                        aria-label="Increase quantity"
                      >
                        <FiPlus />
                      </button>
                    </div>
                    <div className="cart-item-total">
                      {formatPrice(itemPrice * item.quantity, itemCurrency)}
                    </div>
                  </div>
                  <button
                    onClick={() => removeItem(item._id)}
                    className="remove-item-btn"
                    aria-label={`Remove ${item.product?.name || 'item'} from cart`}
                    title="Remove"
                  >
                    <FiTrash2 />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="order-summary">
            <h2>Order Summary</h2>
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
                const meta = [item.size, item.color].filter(Boolean).join(' · ');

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
                      <span className="cart-summary-qty" aria-label={`Quantity ${item.quantity}`}>
                        {item.quantity}
                      </span>
                    </div>
                    <div className="cart-summary-line-info">
                      <span className="cart-summary-line-name" title={item.product?.name}>
                        {item.product?.name}
                      </span>
                      {meta && <span className="cart-summary-line-meta">{meta}</span>}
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
              
              // Get currency from first cart item
              const getCurrency = () => {
                if (cart?.items?.length > 0) {
                  const firstItem = cart.items[0];
                  if (firstItem.product) {
                    if (firstItem.size) {
                      const sizePricing = getSizePriceForCountry(firstItem.product, firstItem.size);
                      return sizePricing.currency;
                    } else {
                      const countryPricing = getProductPriceForCountry(firstItem.product);
                      return countryPricing.currency;
                    }
                  }
                }
                return getUserCurrency();
              };
              const currency = getCurrency();
              // This will be overridden for bundle prices when we know the exact bundle currency
              let bundleCurrency = currency;
              
              // Calculate bundle price and original price products separately
              let bundlePriceDisplay = 0;
              let originalPriceProductsTotal = 0;
              let nonMatchingProductsTotal = 0;
              
              if (appliedBundleOffer && cart.items) {
                // Get country-specific bundle price (includes correct currency for this bundle)
                const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
                
                // If country-specific pricing doesn't exist, don't show bundle offer
                if (countryBundlePricing === null) {
                  bundlePriceDisplay = 0;
                } else {
                  const bundlePricePerBundle = countryBundlePricing.bundlePrice || 0;
                  const numberOfBundles = appliedBundleOffer.numberOfBundles || 1;
                  const bundlePriceToApply = bundlePricePerBundle * numberOfBundles;
                  bundlePriceDisplay = bundlePriceToApply || 0;
                  // Use the bundle's own currency for displaying the bundle price
                  if (countryBundlePricing.currency) {
                    bundleCurrency = countryBundlePricing.currency;
                  }
                }
                
                // Get matching product IDs
                const matchingProductIds = (appliedBundleOffer.matchingProducts || []).map(m => m.productId?.toString());
                
                // Calculate original price products total (products not in bundle but matching the offer)
                // Recalculate using country-specific pricing
                const originalPriceProducts = appliedBundleOffer.originalPriceProducts || [];
                originalPriceProductsTotal = originalPriceProducts.reduce((sum, origProduct) => {
                  // Find the corresponding cart item to get country-specific price
                  const cartItem = cart.items.find(item => {
                    const itemProductId = item.product?._id?.toString() || item.product?.toString();
                    return itemProductId === origProduct.productId;
                  });
                  if (cartItem) {
                    // Use getItemPrice to get country-specific price
                    return sum + (getItemPrice(cartItem) * origProduct.quantity);
                  }
                  // Fallback to original price if cart item not found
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
              if (appliedCoupon) {
                if (appliedCoupon.discountType === 'percentage') {
                  couponDiscountDisplay = (subtotalAfterBundle * appliedCoupon.discount) / 100;
                } else {
                  couponDiscountDisplay = appliedCoupon.discount;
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
                              const numberOfBundles = appliedBundleOffer.numberOfBundles || 1;
                              return `${numberOfBundles} bundle(s) - ${bundleQty} product(s) at bundle price`;
                            })()}
                          </span>
                        </span>
                        {/* Always show bundle price in the bundle's own currency */}
                        <span>{formatPrice(bundlePriceDisplay, bundleCurrency)}</span>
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
                      <span>{formatPrice(originalPriceProductsTotal, currency)}</span>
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
                      <span>{formatPrice(nonMatchingProductsTotal, currency)}</span>
                    </div>
                  )}
                  
                  {!appliedBundleOffer && (
                    <div className="summary-subtotal">
                      <span>Subtotal:</span>
                      <span>{formatPrice(calculateSubtotal(), currency)}</span>
                    </div>
                  )}
                  
                  {appliedCoupon && couponDiscountDisplay > 0 && (
                    <div className="summary-coupon-discount">
                      <span>
                        Discount ({appliedCoupon.code}): 
                        {appliedCoupon.discountType === 'percentage' 
                          ? ` -${appliedCoupon.discount}%` 
                          : ` -${formatPrice(appliedCoupon.discount, currency)}`}
                      </span>
                      <span>-{formatPrice(couponDiscountDisplay, currency)}</span>
                    </div>
                  )}
                  
                  <div className="summary-shipping">
                    <span>Shipping:</span>
                    <span className="summary-free">Free</span>
                  </div>

                  <div className="summary-place-order-price">
                    <span>Total</span>
                    <span>{formatPrice(calculateCartTotal(), currency)}</span>
                  </div>

                  <button
                    onClick={() => navigate('/checkout')}
                    className="checkout-btn"
                  >
                    Proceed to Checkout
                    <FiArrowRight aria-hidden="true" />
                  </button>

                  <ul className="cart-trust">
                    <li><FiLock aria-hidden="true" /> Secure checkout</li>
                    <li><FiTruck aria-hidden="true" /> Free shipping on this order</li>
                  </ul>

                  <button
                    type="button"
                    className="cart-continue-link"
                    onClick={() => navigate('/products')}
                  >
                    Continue shopping
                  </button>
                </>
              );
            })()}
          </div>
          {/* <div className="cart-summary">
            <h2>Order Summary</h2>
            
            {/* Applied Offers Section */}
            {/* {(appliedCoupon || appliedBundleOffer) && (
              <div className="cart-applied-offers" style={{ 
                marginBottom: '1rem', 
                padding: '1rem', 
                backgroundColor: '#f0f9ff', 
                borderRadius: '8px',
                border: '1px solid #bae6fd'
              }}>
                <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1rem', color: '#0369a1' }}>Applied Offers</h3>
                
                {appliedBundleOffer && (
                  <div style={{ 
                    marginBottom: '0.5rem', 
                    padding: '0.75rem', 
                    backgroundColor: 'white', 
                    borderRadius: '6px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <div>
                      <div style={{ fontWeight: '600', color: '#059669' }}>
                        📦 {(() => {
                          const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
                          const bundlePricePerBundle = countryBundlePricing?.bundlePrice || appliedBundleOffer.bundlePrice || 0;
                          return appliedBundleOffer.offer.bundleDisplayText || 
                                 `${appliedBundleOffer.bundleQuantity || appliedBundleOffer.offer.bundleQuantity || 'X'} products at ${formatPrice(bundlePricePerBundle, countryBundlePricing?.currency || getUserCurrency())}`;
                        })()}
                      </div>
                      <div style={{ fontSize: '0.85rem', color: '#666', marginTop: '0.25rem' }}>
                        Code: {appliedBundleOffer.offer.code}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setAppliedBundleOffer(null);
                        toast.info('Bundle offer removed');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#dc2626',
                        cursor: 'pointer',
                        fontSize: '1.2rem',
                        padding: '0.25rem 0.5rem'
                      }}
                      title="Remove bundle offer"
                    >
                      ×
                    </button>
                  </div>
                )}
                
                {appliedCoupon && (
                  <div style={{ 
                    padding: '0.75rem', 
                    backgroundColor: 'white', 
                    borderRadius: '6px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <div>
                      <div style={{ fontWeight: '600', color: '#059669' }}>
                        🎟️ {appliedCoupon.code} - {appliedCoupon.couponDisplayText || 
                          (appliedCoupon.discountType === 'percentage' 
                            ? `${appliedCoupon.discount}% OFF` 
                            : `${formatPrice(appliedCoupon.discount)} OFF`)}
                      </div>
                      {appliedCoupon.description && (
                        <div style={{ fontSize: '0.85rem', color: '#666', marginTop: '0.25rem' }}>
                          {appliedCoupon.description}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => {
                        setAppliedCoupon(null);
                        localStorage.removeItem('pendingCouponCode');
                        window.dispatchEvent(new Event('couponApplied'));
                        toast.info('Coupon removed');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#dc2626',
                        cursor: 'pointer',
                        fontSize: '1.2rem',
                        padding: '0.25rem 0.5rem'
                      }}
                      title="Remove coupon"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="summary-row">
              <span>Subtotal:</span>
              <span>{(() => {
                const subtotal = calculateSubtotal();
                const currency = cart?.items?.length > 0 ? (() => {
                  const firstItem = cart.items[0];
                  if (firstItem.product) {
                    if (firstItem.size) {
                      const sizePricing = getSizePriceForCountry(firstItem.product, firstItem.size);
                      return sizePricing.currency;
                    } else {
                      const countryPricing = getProductPriceForCountry(firstItem.product);
                      return countryPricing.currency;
                    }
                  }
                })() : getUserCurrency();
                return formatPrice(subtotal, currency);
              })()}</span>
            </div>
            
            {appliedBundleOffer && (
              <div className="summary-row" style={{ color: '#059669', fontSize: '0.9rem' }}>
                <span>
                  Bundle Offer ({appliedBundleOffer.offer.code}): 
                  <span style={{ fontSize: '0.85rem', display: 'block', color: '#666', marginTop: '0.25rem' }}>
                    {appliedBundleOffer.matchingProducts.length} product(s) at bundle price
                  </span>
                </span>
                <span>
                  -{formatPrice(() => {
                    // Get country-specific bundle price
                    const countryBundlePricing = getBundlePriceForCountry(appliedBundleOffer.offer);
                    const bundlePricePerBundle = countryBundlePricing?.bundlePrice || appliedBundleOffer.bundlePrice || 0;
                    const numberOfBundles = appliedBundleOffer.numberOfBundles || 1;
                    const totalBundlePrice = bundlePricePerBundle * numberOfBundles;
                    
                    const bundleProductsTotal = appliedBundleOffer.matchingProducts.reduce((sum, match) => {
                      const cartItem = cart.items.find(item => 
                        item.product._id === match.productId || item.product._id.toString() === match.productId
                      );
                      if (cartItem) {
                        return sum + (getItemPrice(cartItem) * cartItem.quantity);
                      }
                      return sum;
                    }, 0);
                    return bundleProductsTotal - totalBundlePrice;
                  }(), getCurrency())}
                </span>
              </div>
            )}
            
            {appliedCoupon && (
              <div className="summary-row" style={{ color: '#059669', fontSize: '0.9rem' }}>
                <span>
                  Discount ({appliedCoupon.code}): 
                  {appliedCoupon.discountType === 'percentage' 
                    ? ` -${appliedCoupon.discount}%` 
                    : ` -${formatPrice(appliedCoupon.discount)}`}
                </span>
                <span>
                  -{formatPrice(() => {
                    let totalForDiscount = cart?.total || 0;
                    if (appliedBundleOffer) {
                      const bundleProductsTotal = appliedBundleOffer.matchingProducts.reduce((sum, match) => {
                        const cartItem = cart.items.find(item => 
                          item.product._id === match.productId || item.product._id.toString() === match.productId
                        );
                        return sum + (cartItem ? cartItem.price * cartItem.quantity : 0);
                      }, 0);
                      totalForDiscount = totalForDiscount - bundleProductsTotal + appliedBundleOffer.bundlePrice;
                    }
                    const discount = appliedCoupon.discountType === 'percentage'
                      ? (totalForDiscount * appliedCoupon.discount) / 100
                      : appliedCoupon.discount;
                    return discount;
                  }())}
                </span>
              </div>
            )}
            
            <div className="summary-row">
              <span>Shipping:</span>
              <span>Free</span>
            </div>
            <div className="summary-row total">
              <span>Total:</span>
              <span>{formatPrice(calculateCartTotal())}</span>
            </div>
            <button
              onClick={() => navigate('/checkout')}
              className="checkout-btn"
            >
              Proceed to Checkout
            </button>
          </div> */}
        </div>
      </div>
    </div>
  );
};

export default Cart;


