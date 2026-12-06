import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  FiChevronLeft,
  FiChevronRight,
  FiCheck,
  FiCopy,
  FiMinus,
  FiPlus,
  FiShield,
  FiShoppingBag,
  FiTag,
  FiTruck
} from 'react-icons/fi';
import { FaStar, FaStarHalfAlt, FaRegStar } from 'react-icons/fa';
import api from '../api/api';
import { useAuth } from '../hooks/useAuth';
import { toast } from 'react-toastify';
import Reviews from '../components/Reviews';
import BackButton from '../components/BackButton';
import { getOptimizedImageUrl } from '../utils/config';
import { getProductPriceForCountry, getSizePriceForCountry, formatPrice } from '../utils/currency';
import './ProductDetail.css';

const NO_IMAGE_SVG =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em"%3ENo Image%3C/text%3E%3C/svg%3E';

const BULLET_PREFIX = /^[-•*✔✓▪●]\s*/;

// Turn the admin's plain-text description into headings, paragraphs and bullet lists.
// "Key Features:" style lines become headings; the short lines after them become a list.
const parseDescription = (text) => {
  if (!text) return [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const blocks = [];
  let currentList = null;
  let afterHeading = false;

  lines.forEach((line) => {
    if (line.endsWith(':') && line.length <= 60) {
      blocks.push({ type: 'heading', text: line.slice(0, -1) });
      currentList = null;
      afterHeading = true;
      return;
    }
    const isBullet =
      BULLET_PREFIX.test(line) || (afterHeading && line.length <= 80 && !/[.!?]$/.test(line));
    if (isBullet) {
      if (!currentList) {
        currentList = { type: 'list', items: [] };
        blocks.push(currentList);
      }
      currentList.items.push(line.replace(BULLET_PREFIX, ''));
      return;
    }
    currentList = null;
    afterHeading = false;
    blocks.push({ type: 'paragraph', text: line });
  });
  return blocks;
};

// Color name to hex mapping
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

const getContrastColor = (colorValue) => {
  // If it's a hex color, calculate brightness
  if (colorValue.startsWith('#')) {
    const hex = colorValue.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness > 128 ? '#000' : '#fff';
  }
  
  // For color names, use predefined dark colors
  const darkColors = ['black', 'navy', 'darkblue', 'darkgreen', 'maroon', 'purple', 'darkred', 'brown'];
  const normalized = colorValue.toLowerCase();
  return darkColors.some(dc => normalized.includes(dc)) ? '#fff' : '#000';
};

const ProductDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [product, setProduct] = useState(null);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [isImageZoomed, setIsImageZoomed] = useState(false);
  const [hasCartItems, setHasCartItems] = useState(false);
  const [offers, setOffers] = useState([]);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [addingToCart, setAddingToCart] = useState(false);
  const mainImageRef = useRef(null);
  const lastPointerType = useRef('mouse');

  // Point the zoom at the cursor/tap position. Written straight to the DOM so
  // mouse movement doesn't re-render the whole page.
  const setZoomOrigin = (e) => {
    const img = mainImageRef.current;
    if (!img) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    img.style.transformOrigin = `${x}% ${y}%`;
  };

  useEffect(() => {
    fetchProduct();
    fetchOffers();
    checkAppliedCoupon();
    if (isAuthenticated) {
      checkCartItems();
    }
    // Listen for cart updates
    const handleCartUpdate = () => {
      if (isAuthenticated) {
        checkCartItems();
      }
    };
    // Listen for coupon updates
    const handleCouponUpdate = () => {
      checkAppliedCoupon();
    };
    window.addEventListener('cartUpdated', handleCartUpdate);
    window.addEventListener('couponApplied', handleCouponUpdate);
    window.addEventListener('storage', handleCouponUpdate);
    return () => {
      window.removeEventListener('cartUpdated', handleCartUpdate);
      window.removeEventListener('couponApplied', handleCouponUpdate);
      window.removeEventListener('storage', handleCouponUpdate);
    };
  }, [id, isAuthenticated]);

  useEffect(() => {
    // Update images when color changes
    if (product && selectedColor) {
      // Find color-specific images
      const colorObj = product.colors?.find(c => {
        const colorName = typeof c === 'string' ? c : c.color;
        return colorName === selectedColor;
      });
      
      if (colorObj && typeof colorObj === 'object' && colorObj.images && colorObj.images.length > 0) {
        // Use color-specific images
        setSelectedImageIndex(0);
      } else {
        // Use general images
        setSelectedImageIndex(0);
      }
    }
  }, [selectedColor, product]);

  const checkCartItems = async () => {
    try {
      const res = await api.get('/api/cart', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setHasCartItems(res.data && res.data.items && res.data.items.length > 0);
    } catch (error) {
      // If error (e.g., not authenticated), hide button
      setHasCartItems(false);
    }
  };

  const fetchProduct = async () => {
    try {
      const res = await api.get(`/api/products/${id}`);
      const productData = res.data;
      
      // Handle both old format (array of strings) and new format (array of objects)
      if (productData.sizes && productData.sizes.length > 0) {
        const firstSize = typeof productData.sizes[0] === 'string' 
          ? productData.sizes[0] 
          : productData.sizes[0].size;
        setSelectedSize(firstSize);
      }
      
      if (productData.colors && productData.colors.length > 0) {
        const firstColor = typeof productData.colors[0] === 'string' 
          ? productData.colors[0] 
          : productData.colors[0].color;
        setSelectedColor(firstColor);
      }
      
      setProduct(productData);
      setSelectedImageIndex(0);
    } catch (error) {
      toast.error('Error loading product');
    } finally {
      setLoading(false);
    }
  };

  const fetchOffers = async () => {
    try {
      // Fetch all active offers including bundle/carousel offers
      const res = await api.get('/api/settings/offers?includeAll=true');
      setOffers(res.data.offers || []);
      checkAppliedCoupon();
    } catch (error) {
      console.error('Error fetching offers:', error);
      // Fallback to regular offers endpoint
      try {
        const res = await api.get('/api/settings/offers');
        setOffers(res.data.offers || []);
        checkAppliedCoupon();
      } catch (fallbackError) {
        console.error('Error fetching offers (fallback):', fallbackError);
      }
    }
  };

  const checkAppliedCoupon = () => {
    const pendingCouponCode = localStorage.getItem('pendingCouponCode');
    if (pendingCouponCode && offers.length > 0) {
      const coupon = offers.find(
        offer => offer.isActive && offer.code.toUpperCase() === pendingCouponCode.toUpperCase()
      );
      if (coupon) {
        setAppliedCoupon(coupon);
        setCouponCode(coupon.code);
      } else {
        setAppliedCoupon(null);
        setCouponCode('');
      }
    } else if (!pendingCouponCode) {
      setAppliedCoupon(null);
      setCouponCode('');
    }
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

  // Filter to get only carousel offers for this product
  const carouselOffers = offers.filter(offer => {
    if (!offer.isActive || offer.offerType !== 'carousel') {
      return false;
    }
    
    // Check if product is in this carousel offer
    if (!product || !product._id) {
      return false;
    }
    
    const productIdStr = product._id.toString();
    
    // Check if product is in the carousel's productIds
    if (offer.carouselId && offer.carouselId.productIds) {
      const productIds = Array.isArray(offer.carouselId.productIds) 
        ? offer.carouselId.productIds 
        : [];
      
      return productIds.some(pId => {
        const id = pId._id ? pId._id.toString() : pId.toString();
        return id === productIdStr;
      });
    }
    
    // Also check if product is in the offer's products array (fallback)
    if (offer.products && Array.isArray(offer.products)) {
      return offer.products.some(pId => pId.toString() === productIdStr);
    }
    
    return false;
  });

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
      // Store in localStorage so it syncs across all pages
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

  // Calculate price with coupon discount
  const calculatePriceWithCoupon = (basePrice) => {
    if (!appliedCoupon) return basePrice;

    if (appliedCoupon.discountType === 'percentage') {
      const discount = (basePrice * appliedCoupon.discount) / 100;
      return Math.max(0, basePrice - discount);
    } else {
      return Math.max(0, basePrice - appliedCoupon.discount);
    }
  };

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Code ${code} copied – use it at checkout`);
      setTimeout(() => setCopiedCode(''), 2000);
    } catch (error) {
      toast.info(`Use code ${code} at checkout`);
    }
  };

  const handleAddToCart = async ({ buyNow = false } = {}) => {
    if (!isAuthenticated) {
      toast.info('Please log in to add items to your cart');
      navigate('/login');
      return;
    }

    const needsSize = product.sizes && product.sizes.length > 0;
    const needsColor = product.colors && product.colors.length > 0;
    if ((needsSize && !selectedSize) || (needsColor && !selectedColor)) {
      toast.error('Please choose a size and colour');
      return;
    }

    setAddingToCart(true);
    try {
      await api.post(
        '/api/cart/add',
        {
          productId: id,
          quantity,
          size: selectedSize,
          color: selectedColor
        },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      // Dispatch event to update cart count in navbar
      window.dispatchEvent(new Event('cartUpdated'));
      if (buyNow) {
        navigate('/checkout');
        return;
      }
      toast.success('Added to your cart');
      // Check cart items to show View Cart button
      checkCartItems();
    } catch (error) {
      toast.error('Could not add to cart. Please try again.');
    } finally {
      setAddingToCart(false);
    }
  };

  if (loading) {
    return (
      <div className="product-detail product-detail--state">
        <div className="pd-spinner" aria-hidden="true" />
        <p>Loading product…</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="product-detail product-detail--state">
        <h2>Product not found</h2>
        <p>This product may have been removed or the link is incorrect.</p>
        <div className="pd-state-actions">
          <BackButton fallback="/products" />
          <Link to="/products" className="pd-link-btn">Browse all products</Link>
        </div>
      </div>
    );
  }

  // ---------- Images ----------
  // All general images + every colour's images, with the selected colour's images first
  const allImages = [...(product.images || [])];
  (product.colors || []).forEach((colorItem) => {
    if (typeof colorItem === 'object' && colorItem?.images?.length) {
      colorItem.images.forEach((img) => {
        if (!allImages.includes(img)) allImages.push(img);
      });
    }
  });
  let imagesToShow = allImages;
  const selectedColorObj = (product.colors || []).find(
    (c) => (typeof c === 'string' ? c : c?.color) === selectedColor
  );
  if (selectedColorObj && typeof selectedColorObj === 'object' && selectedColorObj.images?.length) {
    const colorImages = selectedColorObj.images;
    imagesToShow = [...colorImages, ...allImages.filter((img) => !colorImages.includes(img))];
  }
  const activeImageIndex = selectedImageIndex < imagesToShow.length ? selectedImageIndex : 0;
  const showImage = (index) => {
    const count = imagesToShow.length;
    setSelectedImageIndex((index + count) % count);
    setIsImageZoomed(false);
  };

  // ---------- Pricing ----------
  const countryPricing = getProductPriceForCountry(product);
  const sizePricing = selectedSize ? getSizePriceForCountry(product, selectedSize) : null;
  const currency = sizePricing ? sizePricing.currency : countryPricing.currency;
  const originalPrice = sizePricing ? sizePricing.price : countryPricing.price;
  const salePrice = sizePricing
    ? (sizePricing.discountPrice || countryPricing.discountPrice)
    : countryPricing.discountPrice;
  const basePrice = salePrice && salePrice > 0 && salePrice < originalPrice ? salePrice : originalPrice;
  const finalPrice = appliedCoupon ? calculatePriceWithCoupon(basePrice) : basePrice;
  const showMrp = originalPrice > finalPrice;
  const percentOff = showMrp ? Math.round(((originalPrice - finalPrice) / originalPrice) * 100) : 0;
  const couponDiscountText = appliedCoupon
    ? (appliedCoupon.discountType === 'percentage'
        ? `${appliedCoupon.discount}%`
        : formatPrice(appliedCoupon.discount, currency))
    : '';

  // ---------- Sizes & stock ----------
  const sizeList = (product.sizes || []).map((sizeItem) => {
    const size = typeof sizeItem === 'string' ? sizeItem : sizeItem.size;
    const stock = typeof sizeItem === 'object' && typeof sizeItem.stock === 'number' ? sizeItem.stock : null;
    const pricing = getSizePriceForCountry(product, size);
    const price = pricing.discountPrice || pricing.price;
    return { size, stock, price, currency: pricing.currency };
  });
  // Only show a price under each size when sizes are priced differently
  const sizesHaveDifferentPrices = new Set(sizeList.map((s) => s.price).filter(Boolean)).size > 1;
  const selectedSizeInfo = sizeList.find((s) => s.size === selectedSize);
  const selectedStock = selectedSizeInfo ? selectedSizeInfo.stock : null;
  const isOutOfStock = selectedStock === 0;
  const isLowStock = selectedStock !== null && selectedStock > 0 && selectedStock <= 5;
  const maxQuantity = selectedStock && selectedStock > 0 ? selectedStock : 10;

  const colorNames = (product.colors || [])
    .map((c) => (typeof c === 'string' ? c : c?.color || ''))
    .filter((c) => c && c.trim() !== '');

  // ---------- Rating ----------
  const rating = Number(product.rating) || 0;
  const numReviews = product.numReviews || 0;

  const descriptionBlocks = parseDescription(product.description);
  const isLongDescription = (product.description || '').length > 420;

  return (
    <div className="product-detail">
      <div className="pd-topbar">
        <BackButton fallback={product.category ? `/products/${product.category}` : '/products'} />
        <nav className="pd-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <FiChevronRight aria-hidden="true" />
          {product.category && (
            <>
              <Link to={`/products/${product.category}`}>{product.category}</Link>
              <FiChevronRight aria-hidden="true" />
            </>
          )}
          <span aria-current="page">{product.name}</span>
        </nav>
      </div>

      <div className="product-detail-container">
        {/* ---------- Gallery ---------- */}
        <div className="product-images">
          {carouselOffers.length > 0 && (
            <div className="offers-section-product-image">
              <div className="offers-container-product-image">
                {carouselOffers.map((offer, index) => (
                  <div
                    key={offer._id}
                    className="offer-card-product-image"
                    style={{ background: getOfferColor(index) }}
                  >
                    <FiTag className="offer-icon-product-image" aria-hidden="true" />
                    <div className="offer-discount-product-image">
                      {offer.carouselDisplayText || 'Special offer'}
                    </div>
                    <button
                      type="button"
                      className="offer-code-product-image"
                      onClick={() => handleCopyCode(offer.code)}
                      title="Copy code"
                    >
                      <span>{offer.code}</span>
                      {copiedCode === offer.code ? <FiCheck aria-hidden="true" /> : <FiCopy aria-hidden="true" />}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {imagesToShow.length > 0 ? (
            <>
              <div className="main-image-wrap">
                <div
                  className={`main-image ${isImageZoomed ? 'zoomed' : ''}`}
                  onPointerEnter={(e) => {
                    // Desktop: zoom while the mouse is over the image
                    if (e.pointerType === 'mouse') {
                      setZoomOrigin(e);
                      setIsImageZoomed(true);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType === 'mouse') setZoomOrigin(e);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setIsImageZoomed(false);
                  }}
                  onPointerDown={(e) => {
                    lastPointerType.current = e.pointerType;
                  }}
                  onClick={(e) => {
                    // Touch: tap to zoom into the tapped spot, tap again to zoom out
                    if (lastPointerType.current !== 'mouse') {
                      setZoomOrigin(e);
                      setIsImageZoomed(!isImageZoomed);
                    }
                  }}
                >
                  <img
                    ref={mainImageRef}
                    src={getOptimizedImageUrl(imagesToShow[activeImageIndex], 'product-detail')}
                    alt={`${product.name} (${activeImageIndex + 1} of ${imagesToShow.length})`}
                    loading="eager"
                    decoding="async"
                    width="800"
                    height="1000"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = NO_IMAGE_SVG;
                    }}
                  />
                </div>
                {imagesToShow.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="gallery-nav gallery-nav--prev"
                      onClick={() => showImage(activeImageIndex - 1)}
                      aria-label="Previous image"
                    >
                      <FiChevronLeft />
                    </button>
                    <button
                      type="button"
                      className="gallery-nav gallery-nav--next"
                      onClick={() => showImage(activeImageIndex + 1)}
                      aria-label="Next image"
                    >
                      <FiChevronRight />
                    </button>
                    <span className="gallery-counter">
                      {activeImageIndex + 1} / {imagesToShow.length}
                    </span>
                  </>
                )}
              </div>
              {imagesToShow.length > 1 && (
                <div className="image-thumbnails">
                  {imagesToShow.map((image, index) => (
                    <button
                      type="button"
                      key={image + index}
                      className={`thumbnail ${activeImageIndex === index ? 'active' : ''}`}
                      onClick={() => showImage(index)}
                      aria-label={`Show image ${index + 1}`}
                    >
                      <img
                        src={getOptimizedImageUrl(image, 'thumbnail')}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        width="150"
                        height="150"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = NO_IMAGE_SVG;
                        }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="placeholder-image">No image available</div>
          )}
        </div>

        {/* ---------- Buy box ---------- */}
        <div className="product-info">
          {product.subcategory && (
            <div className="pd-eyebrow">
              {product.category ? `${product.category} · ` : ''}
              {String(product.subcategory).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()}
            </div>
          )}
          <h1>{product.name}</h1>

          <button
            type="button"
            className="product-rating"
            onClick={() => document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' })}
          >
            <span className="pd-stars" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => {
                if (rating >= n) return <FaStar key={n} />;
                if (rating >= n - 0.5) return <FaStarHalfAlt key={n} />;
                return <FaRegStar key={n} />;
              })}
            </span>
            {numReviews > 0 ? (
              <span>
                <strong>{rating.toFixed(1)}</strong> · {numReviews} {numReviews === 1 ? 'review' : 'reviews'}
              </span>
            ) : (
              <span>No reviews yet</span>
            )}
          </button>

          {/* Price */}
          <div className="pd-price-block">
            <div className="product-price-section">
              <span className="discount-price">{formatPrice(finalPrice, currency)}</span>
              {showMrp && (
                <>
                  <span className="original-price">{formatPrice(originalPrice, currency)}</span>
                  <span className="discount-percent">{percentOff}% OFF</span>
                </>
              )}
            </div>
            <div className="pd-price-note">Inclusive of all taxes · Free delivery</div>
            {appliedCoupon && (
              <div className="coupon-applied-badge">
                <FiTag aria-hidden="true" />
                <span>
                  Coupon <strong>{appliedCoupon.code}</strong> applied – {couponDiscountText} off
                </span>
                <button type="button" onClick={handleRemoveCoupon} aria-label="Remove coupon">
                  Remove
                </button>
              </div>
            )}
          </div>

          {/* Colour */}
          {colorNames.length > 0 && (
            <div className="product-options">
              <div className="pd-option-label">
                <span>Colour</span>
                <strong>{selectedColor}</strong>
              </div>
              <div className="options-group color-options">
                {colorNames.map((color, index) => (
                  <button
                    type="button"
                    key={color || index}
                    onClick={() => {
                      setSelectedColor(color);
                      setSelectedImageIndex(0);
                      setIsImageZoomed(false);
                    }}
                    className={`color-option-circle ${selectedColor === color ? 'active' : ''}`}
                    style={{ backgroundColor: getColorValue(color) }}
                    title={color}
                    aria-label={`Colour ${color}`}
                    aria-pressed={selectedColor === color}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Size */}
          {sizeList.length > 0 && (
            <div className="product-options">
              <div className="pd-option-label">
                <span>Size</span>
                {selectedSize && <strong>{selectedSize}</strong>}
              </div>
              <div className="options-group size-options">
                {sizeList.map(({ size, stock, price, currency: sizeCurrency }) => (
                  <button
                    type="button"
                    key={size}
                    onClick={() => {
                      setSelectedSize(size);
                      if (stock && quantity > stock) setQuantity(stock);
                    }}
                    className={selectedSize === size ? 'active' : ''}
                    disabled={stock === 0}
                    title={stock === 0 ? 'Out of stock' : size}
                    aria-pressed={selectedSize === size}
                  >
                    {size}
                    {sizesHaveDifferentPrices && price && (
                      <span className="size-price-badge">{formatPrice(price, sizeCurrency)}</span>
                    )}
                  </button>
                ))}
              </div>
              {isOutOfStock && <p className="pd-stock-note pd-stock-note--out">This size is out of stock</p>}
              {isLowStock && <p className="pd-stock-note">Hurry, only {selectedStock} left in this size</p>}
            </div>
          )}

          {/* Quantity */}
          <div className="product-quantity">
            <div className="pd-option-label">
              <span>Quantity</span>
            </div>
            <div className="quantity-controls">
              <button
                type="button"
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
                disabled={quantity <= 1}
                aria-label="Decrease quantity"
              >
                <FiMinus />
              </button>
              <span aria-live="polite">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity(Math.min(maxQuantity, quantity + 1))}
                disabled={quantity >= maxQuantity}
                aria-label="Increase quantity"
              >
                <FiPlus />
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="pd-actions">
            <button
              type="button"
              onClick={() => handleAddToCart()}
              className="add-to-cart-btn"
              disabled={isOutOfStock || addingToCart}
            >
              <FiShoppingBag aria-hidden="true" />
              {isOutOfStock ? 'Out of stock' : 'Add to cart'}
            </button>
            <button
              type="button"
              onClick={() => handleAddToCart({ buyNow: true })}
              className="buy-now-btn"
              disabled={isOutOfStock || addingToCart}
            >
              Buy now
            </button>
          </div>

          {/* Trust row */}
          <ul className="pd-trust">
            <li>
              <FiTruck aria-hidden="true" />
              <span>
                <strong>Free delivery</strong>
                <small>7–15 business days</small>
              </span>
            </li>
            <li>
              <FiShield aria-hidden="true" />
              <span>
                <strong>Secure payment</strong>
                <small>100% protected checkout</small>
              </span>
            </li>
          </ul>

          {/* Description */}
          {descriptionBlocks.length > 0 && (
            <div className="product-description-section">
              <h2 className="pd-section-title">Product details</h2>
              <div
                className={`product-description ${
                  isLongDescription && !isDescriptionExpanded ? 'collapsed' : ''
                }`}
              >
                {descriptionBlocks.map((block, i) => {
                  if (block.type === 'heading') return <h3 key={i}>{block.text}</h3>;
                  if (block.type === 'list') {
                    return (
                      <ul key={i}>
                        {block.items.map((item, j) => (
                          <li key={j}>{item}</li>
                        ))}
                      </ul>
                    );
                  }
                  return <p key={i}>{block.text}</p>;
                })}
              </div>
              {isLongDescription && (
                <button
                  type="button"
                  className="pd-read-more"
                  onClick={() => setIsDescriptionExpanded(!isDescriptionExpanded)}
                  aria-expanded={isDescriptionExpanded}
                >
                  {isDescriptionExpanded ? 'Show less' : 'Read more'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div id="reviews">
        <Reviews productId={id} />
      </div>

      {hasCartItems && (
        <div className="fixed-view-cart-container">
          <button className="fixed-view-cart-btn" onClick={() => navigate('/cart')}>
            <FiShoppingBag aria-hidden="true" />
            View cart
          </button>
        </div>
      )}
    </div>
  );
};

export default ProductDetail;
