import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../hooks/useAuth';
import { toast } from 'react-toastify';
import HeaderCarousel from '../components/HeaderCarousel';
import { getOptimizedImageUrl } from '../utils/config';
import { getProductPriceForCountry, formatPrice, getUserCountry, isGeoCurrencyLocked } from '../utils/currency';
import { buildAutoGiftSection, resolveTileProducts, getTileImage } from '../utils/giftSection';
import './Home.css';

// Color name to hex mapping
const getColorValue = (colorName) => {
  if (!colorName || typeof colorName !== 'string') {
    return '#cccccc';
  }
  
  const colorMap = {
    'red': '#ff0000', 'blue': '#0000ff', 'green': '#008000', 'yellow': '#ffff00',
    'black': '#000000', 'white': '#ffffff', 'gray': '#808080', 'grey': '#808080',
    'orange': '#ffa500', 'purple': '#800080', 'pink': '#ffc0cb', 'brown': '#a52a2a',
    'navy': '#000080', 'navy blue': '#000080', 'maroon': '#800000', 'teal': '#008080',
    'cyan': '#00ffff', 'lime': '#00ff00', 'magenta': '#ff00ff', 'silver': '#c0c0c0',
    'gold': '#ffd700', 'golden yellow': '#ffd700', 'beige': '#f5f5dc', 'tan': '#d2b48c',
    'olive': '#808000', 'olive green': '#808000', 'coral': '#ff7f50', 'salmon': '#fa8072',
    'turquoise': '#40e0d0', 'violet': '#ee82ee', 'indigo': '#4b0082', 'khaki': '#f0e68c',
    'lavender': '#e6e6fa', 'plum': '#dda0dd', 'crimson': '#dc143c', 'azure': '#f0ffff',
    'ivory': '#fffff0', 'cream': '#fffdd0', 'royal blue': '#4169e1', 'petrol blue': '#008080',
    'steel blue': '#4682b4', 'sky blue light': '#87ceeb', 'grey melange': '#a0a0a0',
    'light yellow': '#ffffe0', 'mustard yellow': '#ffdb58', 'pista': '#90ee90',
    'coffee brown': '#6f4e37', 'flamingo': '#fc8eac', 'slate grey': '#708090',
    'baby pink': '#f4c2c2', 'charcoal melange': '#36454f', 'aqua blue': '#00ffff',
    'parrot green': '#50c878', 'peach': '#ffdab9', 'dark grey': '#a9a9a9', 'dark gray': '#a9a9a9'
  };
  
  const normalized = colorName.toLowerCase().trim();
  if (colorMap[normalized]) {
    return colorMap[normalized];
  }
  for (const [key, value] of Object.entries(colorMap)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return value;
    }
  }
  return '#cccccc';
};

// How many products each home section shows; the rest are behind "View all"
const HOME_SECTION_LIMIT = 8;
const MAX_SWATCHES = 5;

const IMAGE_FALLBACK = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em"%3ENo Image%3C/text%3E%3C/svg%3E';

// Keep hyphenated words like "T-Shirt" on one line so titles never break as "T-" / "Shirt"
const renderProductName = (name = '') =>
  name.split(/(\S+-\S+)/).map((part, i) =>
    /\S-\S/.test(part) ? <span key={i} className="nowrap">{part}</span> : part
  );

const getProductColors = (product) =>
  (product.colors || [])
    .map((colorItem) => (typeof colorItem === 'string' ? colorItem : (colorItem?.color || '')))
    .filter((color) => color && color.trim() !== '');

const ProductCard = ({ product, onAddToCart }) => {
  const countryPricing = getProductPriceForCountry(product);
  const productPrice = countryPricing.price;
  const productDiscountPrice = countryPricing.discountPrice;
  const discountPercent = productDiscountPrice
    ? Math.round(((productPrice - productDiscountPrice) / productPrice) * 100)
    : 0;
  const colors = getProductColors(product);
  const extraColors = colors.length - MAX_SWATCHES;
  const [primaryImage, hoverImage] = product.images || [];

  return (
    <div className="product-card">
      <Link to={`/product/${product._id}`} className="product-card-link">
        <div className="product-image">
          {discountPercent > 0 ? (
            <div className="offer-badge sale-badge">-{discountPercent}%</div>
          ) : product.hasOffer && (
            <div className="offer-badge">OFFER</div>
          )}
          {primaryImage ? (
            <>
              <img
                className="product-image-primary"
                src={getOptimizedImageUrl(primaryImage, 'product-list')}
                alt={product.name}
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = IMAGE_FALLBACK;
                }}
              />
              {hoverImage && (
                <img
                  className="product-image-hover"
                  src={getOptimizedImageUrl(hoverImage, 'product-list')}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  decoding="async"
                />
              )}
            </>
          ) : (
            <div className="placeholder-image">No Image</div>
          )}
        </div>
        <div className="product-info">
          {colors.length > 0 && (
            <div className="color-swatches">
              {colors.slice(0, MAX_SWATCHES).map((color, index) => (
                <span
                  key={color || index}
                  className="color-swatch"
                  style={{ backgroundColor: getColorValue(color) }}
                  title={color}
                />
              ))}
              {extraColors > 0 && <span className="color-swatch-more">+{extraColors}</span>}
            </div>
          )}
          <h3 className="product-name" title={product.name}>{renderProductName(product.name)}</h3>
          <div className="product-price-section">
            {productDiscountPrice ? (
              <>
                <span className="current-price">{formatPrice(productDiscountPrice, countryPricing.currency)}</span>
                <span className="mrp-price">{formatPrice(productPrice, countryPricing.currency)}</span>
                <span className="discount-percent">{discountPercent}% off</span>
              </>
            ) : (
              <span className="current-price">{formatPrice(productPrice, countryPricing.currency)}</span>
            )}
          </div>
          <div className="free-delivery-text">Free Delivery</div>
          <button
            className="add-to-cart-btn-card"
            onClick={(e) => onAddToCart(e, product)}
          >
            Add to cart
          </button>
        </div>
      </Link>
    </div>
  );
};

const ProductSection = ({ className, title, products, emptyMessage, viewAllUrl, onAddToCart }) => (
  <section className={className}>
    <div className="section-header">
      <h2>{title}</h2>
      {products.length > 0 && (
        <Link to={viewAllUrl} className="section-view-all">
          View all <span aria-hidden="true">→</span>
        </Link>
      )}
    </div>
    {products.length === 0 ? (
      <p className="no-products-message">{emptyMessage}</p>
    ) : (
      <div className="products-grid">
        {products.slice(0, HOME_SECTION_LIMIT).map((product) => (
          <ProductCard key={product._id} product={product} onAddToCart={onAddToCart} />
        ))}
      </div>
    )}
  </section>
);

// ---------- Gift niches ----------
// Tiles and their products are edited in Admin → Gifts (GET /api/settings/gift-section).
// Until an admin saves them, tiles are picked automatically (see utils/giftSection.js).
const getFromPrice = (products) => {
  let best = null;
  products.forEach((p) => {
    const pricing = getProductPriceForCountry(p);
    const value = pricing.discountPrice || pricing.price;
    if (value && (!best || value < best.value)) best = { value, currency: pricing.currency };
  });
  return best ? formatPrice(best.value, best.currency) : null;
};

const GiftSection = ({ config, allProducts, trendingProducts, getViewAllUrl }) => {
  if (config === undefined) return null; // wait for admin settings so tiles don't swap after load
  const isAuto = !config;
  const section = config || buildAutoGiftSection(allProducts, trendingProducts);
  if (section.enabled === false) return null;

  const productsById = new Map([...allProducts, ...trendingProducts].map((p) => [p._id, p]));
  const tiles = (section.tiles || []).map((tile, i) => {
    const products = resolveTileProducts(tile, productsById);
    if (products.length === 0) return null;
    return {
      ...tile,
      key: tile.id || `${i}-${tile.title}`,
      image: getTileImage(tile, products),
      fromPrice: getFromPrice(products),
      // Saved tiles open their own page (server reads the admin's product list);
      // automatic tiles (nothing saved yet) pass the matched product ids in the URL
      url: !isAuto && tile.id
        ? `/products?gift=${encodeURIComponent(tile.id)}&name=${encodeURIComponent(tile.title)}`
        : getViewAllUrl(products, tile.title),
    };
  }).filter(Boolean);

  // Automatic mode needs at least 2 tiles to look intentional; admin-picked tiles always show
  if (tiles.length === 0 || (isAuto && tiles.length < 2)) return null;

  return (
    <section id="gifts" className="gift-section" aria-labelledby="gift-heading">
      <div className="section-header">
        <div>
          <h2 id="gift-heading">{section.heading}</h2>
          {section.subtitle && <p className="section-subtitle">{section.subtitle}</p>}
        </div>
      </div>
      <div className="gift-grid">
        {tiles.map((tile) => (
          <Link key={tile.key} to={tile.url} className="gift-tile">
            {tile.image && (
              <img
                src={getOptimizedImageUrl(tile.image, 'product-list')}
                alt={`${tile.title}: gift T-shirts at NexaStyle`}
                loading="lazy"
                decoding="async"
              />
            )}
            <div className="gift-tile-overlay">
              {tile.eyebrow && <span className="gift-tile-eyebrow">{tile.eyebrow}</span>}
              <h3 className="gift-tile-title">{tile.title}</h3>
              {tile.tagline && <p className="gift-tile-tagline">{tile.tagline}</p>}
              <span className="gift-tile-cta">
                {tile.fromPrice ? `Shop from ${tile.fromPrice}` : 'Shop now'} <span aria-hidden="true">→</span>
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};

// ---------- Gift strip: one slim band saying "you can also gift these" (holds the page's single <h1>) ----------
// Content is edited in Admin → Gift Strip (GET /api/settings/gift-strip); these defaults render
// until it loads and if the request fails, so the heading never flashes empty.
const DEFAULT_GIFT_STRIP = {
  enabled: true,
  icon: '🎁',
  title: 'Oversized Tees to Wear, Match & Gift',
  subtitle: 'Love a design? It makes a great gift too.',
  occasions: [
    { icon: '💑', label: 'Couples' },
    { icon: '🎂', label: 'Birthdays' },
    { icon: '💕', label: 'Anniversaries' },
    { icon: '🤝', label: 'Best Friends' },
    { icon: '🎄', label: 'Christmas' },
  ],
  moreText: '& more',
  buttonText: 'Find a Gift',
  buttonLink: '#gifts',
};

const HomeIntro = ({ strip = DEFAULT_GIFT_STRIP }) => {
  // Hidden from shoppers, but keep the page's <h1> for SEO / screen readers
  if (strip.enabled === false) {
    return <h1 className="sr-only">{strip.title}</h1>;
  }

  const link = strip.buttonLink || '#gifts';
  const isAnchor = link.startsWith('#');
  const scrollToTarget = () => {
    const target = document.getElementById(link.slice(1));
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const ctaContent = <>{strip.buttonText} <span aria-hidden="true">→</span></>;
  const occasions = Array.isArray(strip.occasions) ? strip.occasions : [];

  return (
    <section className="home-intro">
      {strip.icon && <div className="gift-strip-icon" aria-hidden="true">{strip.icon}</div>}
      <div className="gift-strip-text">
        <h1>{strip.title}</h1>
        {strip.subtitle && <p>{strip.subtitle}</p>}
      </div>
      {(occasions.length > 0 || strip.moreText) && (
        <ul className="gift-strip-occasions" aria-label="Perfect for">
          {occasions.map((occasion, i) => (
            <li key={`${occasion.label}-${i}`}>
              {occasion.icon && <span aria-hidden="true">{occasion.icon}</span>} {occasion.label}
            </li>
          ))}
          {strip.moreText && <li className="gift-strip-more">{strip.moreText}</li>}
        </ul>
      )}
      {strip.buttonText && (isAnchor ? (
        <button type="button" className="gift-strip-cta" onClick={scrollToTarget}>{ctaContent}</button>
      ) : (
        <Link to={link} className="gift-strip-cta">{ctaContent}</Link>
      ))}
    </section>
  );
};

// ---------- FAQ (answers must match the policy pages) ----------
const HOME_FAQS = [
  {
    q: 'Do you sell matching couple T-shirts?',
    a: 'Yes. Our couple tees come as pairs of designs that complete each other. Order one of each design in each person\'s size. They make a great anniversary, Valentine\'s or birthday gift.',
  },
  {
    q: 'What size should I buy as a gift?',
    a: 'Our tees are an oversized fit, cut loose and relaxed. If you are unsure, choose the person\'s usual size; the oversized cut already adds extra room. Check the size options on each product page before ordering.',
  },
  {
    q: 'How long does delivery take?',
    a: 'Standard delivery takes 7–15 business days depending on the location. Faster 12–24 hour dispatch is available for an extra charge. For birthdays and holidays, order early so the gift arrives on time.',
  },
  {
    q: 'Can I return or exchange a T-shirt?',
    a: 'All sales are final, so please check the size and colour before ordering. If an item arrives damaged, defective or wrong, contact us within 48 hours of delivery and we will review it for a replacement.',
  },
  {
    q: 'Which payment methods do you accept?',
    a: 'You can pay securely with Razorpay or PayPal. Cash on Delivery is available for orders in India.',
  },
];

const FaqSection = () => (
  <section className="faq-section" aria-labelledby="faq-heading">
    <div className="section-header">
      <h2 id="faq-heading">Frequently Asked Questions</h2>
    </div>
    <div className="faq-list">
      {HOME_FAQS.map((item) => (
        <details key={item.q} className="faq-item">
          <summary>{item.q}</summary>
          <p>{item.a}</p>
        </details>
      ))}
    </div>
  </section>
);

// ---------- SEO: title, meta description and structured data for the home page ----------
const HOME_TITLE = 'NexaStyle | Oversized Graphic T-Shirts, Couple Tees & Gift T-Shirts';
const HOME_DESCRIPTION = 'Shop oversized graphic T-shirts for men and women, matching couple tees and gift-ready streetwear at NexaStyle. Free delivery, secure payments and Cash on Delivery in India.';

const setMetaTag = (attr, key, content) => {
  let tag = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
};

const useHomeSeo = () => {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = HOME_TITLE;
    setMetaTag('name', 'description', HOME_DESCRIPTION);
    setMetaTag('property', 'og:title', HOME_TITLE);
    setMetaTag('property', 'og:description', HOME_DESCRIPTION);
    setMetaTag('property', 'og:url', window.location.origin + '/');

    const origin = window.location.origin;
    const structuredData = [
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'NexaStyle',
        url: origin,
        logo: `${origin}/logo.svg`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'NexaStyle',
        url: origin,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${origin}/products?search={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: HOME_FAQS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ];
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'home-structured-data';
    script.textContent = JSON.stringify(structuredData);
    document.head.appendChild(script);

    return () => {
      document.title = previousTitle;
      script.remove();
    };
  }, []);
};

const Home = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  useHomeSeo();
  const [trendingProducts, setTrendingProducts] = useState([]);
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [headerImages, setHeaderImages] = useState([]);
  const [headerImagesLoaded, setHeaderImagesLoaded] = useState(false);
  const [hasCartItems, setHasCartItems] = useState(false);
  const [offers, setOffers] = useState([]);
  const [dismissedOffers, setDismissedOffers] = useState([]);
  const [appliedCouponCode, setAppliedCouponCode] = useState(null);
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [selectedOffer, setSelectedOffer] = useState(null);
  const [giftStrip, setGiftStrip] = useState(DEFAULT_GIFT_STRIP);
  const [giftSection, setGiftSection] = useState(undefined); // undefined = loading, null = automatic tiles

  useEffect(() => {
    let cancelled = false;
    api.get('/api/settings/gift-strip')
      .then((res) => {
        if (!cancelled && res.data && res.data.giftStrip) {
          setGiftStrip({ ...DEFAULT_GIFT_STRIP, ...res.data.giftStrip });
        }
      })
      .catch(() => {}); // keep defaults
    api.get('/api/settings/gift-section')
      .then((res) => { if (!cancelled) setGiftSection(res.data?.giftSection || null); })
      .catch(() => { if (!cancelled) setGiftSection(null); }); // fall back to automatic tiles
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    fetchTrendingProducts();
    fetchFeaturedProducts();
    fetchHeaderImages();
    fetchOffers();
    trackVisitor();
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
    // Listen for currency/country changes to refetch carousel items with correct filtering
    const handleCurrencyChange = () => {
      fetchHeaderImages();
    };
    window.addEventListener('cartUpdated', handleCartUpdate);
    window.addEventListener('couponApplied', handleCouponUpdate);
    window.addEventListener('storage', handleCouponUpdate);
    window.addEventListener('currencyChanged', handleCurrencyChange);
    return () => {
      window.removeEventListener('cartUpdated', handleCartUpdate);
      window.removeEventListener('couponApplied', handleCouponUpdate);
      window.removeEventListener('storage', handleCouponUpdate);
      window.removeEventListener('currencyChanged', handleCurrencyChange);
    };
  }, [isAuthenticated]);


  // Add class to body when offer banner is visible and set its height for navbar positioning
  useEffect(() => {
    const currentActiveOffer = offers.find(
      offer => offer.isActive && !dismissedOffers.includes(offer._id)
    );
    if (currentActiveOffer) {
      document.body.classList.add('has-offer-banner');
      // Calculate actual offer banner height and set CSS variable
      const offerBanner = document.querySelector('.home-offer-banner');
      if (offerBanner) {
        const height = offerBanner.offsetHeight;
        document.documentElement.style.setProperty('--offer-banner-height', `${height}px`);
      }
    } else {
      document.body.classList.remove('has-offer-banner');
      document.documentElement.style.removeProperty('--offer-banner-height');
    }
    return () => {
      document.body.classList.remove('has-offer-banner');
      document.documentElement.style.removeProperty('--offer-banner-height');
    };
  }, [offers, dismissedOffers]);

  // Update offer banner height on window resize
  useEffect(() => {
    const updateOfferBannerHeight = () => {
      const offerBanner = document.querySelector('.home-offer-banner');
      if (offerBanner && document.body.classList.contains('has-offer-banner')) {
        const height = offerBanner.offsetHeight;
        document.documentElement.style.setProperty('--offer-banner-height', `${height}px`);
      }
    };

    window.addEventListener('resize', updateOfferBannerHeight);
    // Also update after a short delay to ensure DOM is ready
    const timeoutId = setTimeout(updateOfferBannerHeight, 100);

    return () => {
      window.removeEventListener('resize', updateOfferBannerHeight);
      clearTimeout(timeoutId);
    };
  }, [offers, dismissedOffers]);

  const fetchHeaderImages = async () => {
    try {
      const res = await api.get('/api/settings/header-images');
      console.log('Header images API response:', res.data);
      
      // Use carouselItems if available (new format), otherwise fallback to headerImages
      if (res.data.carouselItems && res.data.carouselItems.length > 0) {
        console.log('Found carouselItems:', res.data.carouselItems.length);
        console.log('Raw carouselItems:', res.data.carouselItems);
        
        const userCountry = getUserCountry();
        // Also check if user manually selected a country from currency dropdown
        const selectedCurrency = localStorage.getItem('selectedCurrency');
        let userCountryCode = userCountry?.code || null;
        
        // If user manually selected a currency, try to get country code from currency
        if (selectedCurrency && !userCountryCode) {
          // Try to infer country code from selected currency
          const currencyToCountryCode = {
            'USD': 'US', 'GBP': 'GB', 'CAD': 'CA', 'EUR': 'EU', 'INR': 'IN', 'CNY': 'CN'
          };
          userCountryCode = currencyToCountryCode[selectedCurrency] || null;
        }
        
        // Also check localStorage for manually set country code
        const storedCountryCode = localStorage.getItem('userCountryCode');
        if (storedCountryCode) {
          userCountryCode = storedCountryCode;
        }

        console.log('=== CAROUSEL FILTERING DEBUG ===');
        console.log('User country code:', userCountryCode);
        console.log('Selected currency:', selectedCurrency);
        console.log('User country object:', userCountry);
        console.log('Total carousel items received:', res.data.carouselItems.length);

        // Format carouselItems to ensure productIds are properly formatted and filter by country (if set)
        const formattedCarouselItems = res.data.carouselItems
          .filter(item => {
            console.log(`\nChecking carousel item: "${item.name}"`);
            console.log('  - Item countries array:', item.countries);
            console.log('  - Item countries type:', typeof item.countries, 'isArray:', Array.isArray(item.countries));
            
            // Country filter: if item.countries is set, ONLY show for matching country
            // If item.countries is empty, show for all countries (backward compatibility)
            if (Array.isArray(item.countries) && item.countries.length > 0) {
              // This item has country restrictions
              console.log('  - Item HAS country restrictions:', item.countries);
              if (!userCountryCode) {
                // User country not detected, don't show country-restricted items
                console.log('  - ❌ HIDING: User country not detected, but item has country restrictions');
                return false;
              }
              const normalizedCodes = item.countries.map(c => (c || '').toUpperCase().trim()).filter(Boolean);
              const userCodeUpper = userCountryCode.toUpperCase().trim();
              console.log('  - Normalized item countries:', normalizedCodes);
              console.log('  - User country code (normalized):', userCodeUpper);
              
              if (!normalizedCodes.includes(userCodeUpper)) {
                console.log('  - ❌ HIDING: Country mismatch - user is', userCodeUpper, 'but item is for', normalizedCodes);
                return false;
              }
              console.log('  - ✅ SHOWING: Country match!');
            } else {
              // No country restrictions, show for all
              console.log('  - ✅ SHOWING: No country restrictions (shows for all countries)');
            }
            // Filter out items without imageUrl
            if (!item.imageUrl || !item.imageUrl.trim()) {
              console.warn('Carousel item missing imageUrl:', item);
              return false;
            }
            const url = item.imageUrl.trim();
            // Accept any non-empty URL - let the image loading handle validation
            // This allows Cloudinary URLs, http/https URLs, and relative paths
            if (url.length > 0) {
              console.log('Carousel item has valid URL:', url.substring(0, 100));
              return true;
            }
            console.warn('Carousel item has empty imageUrl:', item);
            return false;
          })
          .map(item => {
            const formattedItem = {
              imageUrl: item.imageUrl.trim(),
              name: item.name || 'Carousel Item',
              buttonText: item.buttonText || 'Shop Now', // Use item's buttonText or default
              // Preserve countries selection so HeaderCarousel could use it later if needed
              countries: Array.isArray(item.countries) ? item.countries : [],
              productIds: item.productIds ? item.productIds.map(p => {
                // Handle both populated objects and ID strings
                if (typeof p === 'object' && p._id) {
                  return p._id.toString();
                }
                return p.toString();
              }).filter(id => id) : [],
              _id: item._id
            };
            console.log('Formatted item buttonText:', formattedItem.name, '->', formattedItem.buttonText);
            return formattedItem;
          });
        console.log('Formatted carousel items:', formattedCarouselItems);
        console.log('Setting headerImages with', formattedCarouselItems.length, 'items');
        if (formattedCarouselItems.length === 0) {
          console.warn('WARNING: No valid carousel items after filtering! Check image URLs.');
          console.warn('Raw carouselItems that were filtered:', res.data.carouselItems);
        } else {
          // Log the image URLs to help debug
          formattedCarouselItems.forEach((item, index) => {
            console.log(`Carousel item ${index + 1}:`, {
              name: item.name,
              buttonText: item.buttonText,
              imageUrl: item.imageUrl,
              productIdsCount: item.productIds.length
            });
          });
        }
        setHeaderImages(formattedCarouselItems);
      } else if (res.data.headerImages && res.data.headerImages.length > 0) {
        console.log('Using fallback headerImages:', res.data.headerImages.length);
        // Convert old format (array of strings) to new format (array of objects)
        const oldImages = res.data.headerImages || [];
        const formattedImages = oldImages
          .filter(img => {
            const url = typeof img === 'string' ? img : (img.imageUrl || img);
            return url && url.trim() !== '';
          })
          .map(img => ({
            imageUrl: typeof img === 'string' ? img : (img.imageUrl || img),
            name: typeof img === 'string' ? 'Carousel Item' : (img.name || 'Carousel Item'),
            buttonText: typeof img === 'string' ? 'Shop Now' : (img.buttonText || 'Shop Now'),
            productIds: typeof img === 'string' ? [] : (img.productIds || [])
          }));
        console.log('Formatted header images:', formattedImages);
        setHeaderImages(formattedImages);
      } else {
        console.warn('No carousel items or header images found in response');
        setHeaderImages([]);
      }
    } catch (error) {
      console.error('Error fetching header images:', error);
      console.error('Error details:', error.response?.data || error.message);
      setHeaderImages([]);
    } finally {
      setHeaderImagesLoaded(true);
    }
  };

  const fetchOffers = async () => {
    try {
      const res = await api.get('/api/settings/offers');
      setOffers(res.data.offers || []);
      checkAppliedCoupon();
    } catch (error) {
      console.error('Error fetching offers:', error);
    }
  };

  const checkAppliedCoupon = () => {
    const pendingCoupon = localStorage.getItem('pendingCouponCode');
    if (pendingCoupon) {
      setAppliedCouponCode(pendingCoupon);
    } else {
      setAppliedCouponCode(null);
    }
  };

  const handleDismissOffer = (offerId) => {
    setDismissedOffers([...dismissedOffers, offerId]);
  };

  const handleApplyOffer = (offer, e) => {
    // Prevent event bubbling if clicked from close button
    if (e) {
      e.stopPropagation();
    }
    
    // Check if already applied - toggle it off (allow removal even if not logged in)
    if (appliedCouponCode && appliedCouponCode.toUpperCase() === offer.code.toUpperCase()) {
      // Remove the coupon
      localStorage.removeItem('pendingCouponCode');
      setAppliedCouponCode(null);
      window.dispatchEvent(new Event('couponApplied'));
      toast.info(`Coupon ${offer.code} removed`);
      return;
    }
    
    // Show modal popup when clicking apply
    setSelectedOffer(offer);
    setShowOfferModal(true);
  };

  const handleConfirmApplyOffer = () => {
    if (!selectedOffer) return;
    
    // Check if user is authenticated before applying offer
    if (!isAuthenticated) {
      setShowOfferModal(false);
      toast.info('Please login to apply this offer');
      navigate('/login');
      return;
    }
    
    // Apply the coupon (only if authenticated)
    localStorage.setItem('pendingCouponCode', selectedOffer.code);
    setAppliedCouponCode(selectedOffer.code);
    window.dispatchEvent(new Event('couponApplied'));
    setShowOfferModal(false);
    
    // Check if user has items in cart
    if (hasCartItems) {
      navigate('/checkout');
      // Don't show toast - will be applied silently in checkout
    } else {
      // Store coupon for when items are added to cart - show minimal feedback
      toast.success(`Coupon ${selectedOffer.code} saved!`);
    }
  };

  const trackVisitor = async () => {
    try {
      // Try to get country from browser's timezone (more accurate than locale)
      let clientCountryCode = null;
      
      try {
        // Method 1: Use timezone to infer country (most accurate)
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        console.log('Browser timezone:', timezone);
        
        // Timezone to country mapping (common timezones)
        const timezoneToCountry = {
          // India
          'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN',
          // United States
          'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
          'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'America/Anchorage': 'US',
          'America/Detroit': 'US', 'America/Indianapolis': 'US', 'America/Louisville': 'US',
          // Other countries
          'Europe/London': 'GB', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE',
          'Asia/Tokyo': 'JP', 'Asia/Shanghai': 'CN', 'Asia/Dubai': 'AE',
          'Australia/Sydney': 'AU', 'America/Toronto': 'CA', 'America/Mexico_City': 'MX',
          'America/Sao_Paulo': 'BR', 'Europe/Moscow': 'RU', 'Asia/Singapore': 'SG',
          'Asia/Bangkok': 'TH', 'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH',
          'Asia/Kuala_Lumpur': 'MY', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Dhaka': 'BD',
          'Asia/Karachi': 'PK', 'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP'
        };
        
        if (timezone && timezoneToCountry[timezone]) {
          clientCountryCode = timezoneToCountry[timezone];
          console.log('✅ Country detected from timezone:', clientCountryCode);
        } else {
          // Try to extract from timezone string (fallback)
          if (timezone.includes('Asia/Kolkata') || timezone.includes('Asia/Calcutta')) {
            clientCountryCode = 'IN';
          } else if (timezone.startsWith('America/')) {
            // Most America timezones are US, but could be Canada/Mexico
            // We'll use locale as additional check
            const locale = navigator.language || navigator.userLanguage;
            if (locale && locale.includes('en-CA')) {
              clientCountryCode = 'CA';
            } else if (locale && locale.includes('es-MX')) {
              clientCountryCode = 'MX';
            } else {
              clientCountryCode = 'US'; // Default for America timezones
            }
          } else if (timezone.startsWith('Europe/')) {
            // Try to get more specific from locale
            const locale = navigator.language || navigator.userLanguage;
            if (locale) {
              const parts = locale.split('-');
              if (parts.length > 1) {
                clientCountryCode = parts[parts.length - 1].toUpperCase();
              }
            }
          } else if (timezone.startsWith('Asia/')) {
            // For Asia, try locale first, then timezone
            const locale = navigator.language || navigator.userLanguage;
            if (locale) {
              const parts = locale.split('-');
              if (parts.length > 1) {
                const code = parts[parts.length - 1].toUpperCase();
                // Only use if it's an Asian country code
                const asianCodes = ['IN', 'CN', 'JP', 'KR', 'SG', 'MY', 'TH', 'ID', 'PH', 'VN', 'BD', 'PK', 'LK', 'NP', 'MM', 'KH', 'LA'];
                if (asianCodes.includes(code)) {
                  clientCountryCode = code;
                }
              }
            }
          }
        }
        
        // Method 2: Fallback to locale if timezone method didn't work
        if (!clientCountryCode) {
          const locale = navigator.language || navigator.userLanguage;
          console.log('Browser locale:', locale);
          if (locale) {
            const parts = locale.split('-');
            if (parts.length > 1) {
              clientCountryCode = parts[parts.length - 1].toUpperCase();
              console.log('Using country code from locale:', clientCountryCode);
            }
          }
        }
        
        console.log('🌍 Final detected client country code:', clientCountryCode);
      } catch (e) {
        console.log('Error getting client country:', e);
      }

      // Send the login token (if any) so the visit is linked to the signed-in user
      const authToken = localStorage.getItem('token');
      const response = await api.post('/api/analytics/track-visitor', {
        page: 'home',
        clientCountryCode: clientCountryCode || null // Send as hint to backend
      }, authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : undefined);
      console.log('✅ Visitor tracked successfully:', response.data);
      console.log('Country in response:', response.data?.country, 'Code:', response.data?.countryCode);
      
      // Store country in localStorage for currency utility
      // Do NOT override if user has manually selected a country/currency
      // Geolocation mode (admin) also locks the country, so treat it like a manual choice
      const userCountryManual = localStorage.getItem('userCountryManual') === 'true' || isGeoCurrencyLocked();
      if (!userCountryManual && response.data && response.data.country && response.data.country !== 'Unknown' && response.data.country !== 'Local') {
        localStorage.setItem('userCountry', response.data.country);
        if (response.data.countryCode) {
          localStorage.setItem('userCountryCode', response.data.countryCode);
        }
      } else if (!userCountryManual && clientCountryCode) {
        // Fallback: use client-detected country code
        const countryCodeToName = {
          'US': 'United States',
          'GB': 'United Kingdom',
          'CA': 'Canada',
          'DE': 'Germany',
          'FR': 'France',
          'IN': 'India'
        };
        const countryName = countryCodeToName[clientCountryCode] || 'United States';
        localStorage.setItem('userCountry', countryName);
        localStorage.setItem('userCountryCode', clientCountryCode || 'US');
      }
      
      // If backend returned Unknown/Local and we have client country code, log it
      if (response.data && (response.data.country === 'Unknown' || response.data.country === 'Local') && clientCountryCode) {
        console.warn('⚠️ Client country code available:', clientCountryCode, 'but backend returned:', response.data.country);
      }
    } catch (error) {
      console.error('❌ Error tracking visitor:', error.response?.data || error.message);
      if (error.response) {
        console.error('Response status:', error.response.status);
        console.error('Response data:', error.response.data);
      }
      // Don't show error to user, just log it
    }
  };

  const fetchTrendingProducts = async () => {
    try {
      const res = await api.get('/api/products?trending=true&limit=1000');
      setTrendingProducts(res.data.products || []);
    } catch (error) {
      console.error('Error fetching trending products:', error);
    }
  };

  const fetchFeaturedProducts = async () => {
    try {
      const res = await api.get('/api/products?limit=1000');
      setFeaturedProducts(res.data.products || []);
    } catch (error) {
      console.error('Error fetching products:', error);
    }
  };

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

  const handleAddToCart = async (e, product) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!isAuthenticated) {
      toast.info('Please login to add items to cart');
      navigate('/login');
      return;
    }

    // Get default size and color if available
    let defaultSize = null;
    let defaultColor = null;

    if (product.sizes && product.sizes.length > 0) {
      const firstSize = typeof product.sizes[0] === 'string' 
        ? product.sizes[0] 
        : product.sizes[0].size;
      defaultSize = firstSize;
    }

    if (product.colors && product.colors.length > 0) {
      // Filter out empty colors and get first valid color
      const validColors = product.colors
        .map((colorItem) => {
          const color = typeof colorItem === 'string' ? colorItem : (colorItem?.color || '');
          return color;
        })
        .filter(color => color && color.trim() !== '');
      
      if (validColors.length > 0) {
        defaultColor = validColors[0];
      }
    }

    // Build request payload
    const payload = {
      productId: product._id,
      quantity: 1
    };

    if (defaultSize) {
      payload.size = defaultSize;
    }

    if (defaultColor) {
      payload.color = defaultColor;
    }

    try {
      await api.post(
        '/api/cart/add',
        payload,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Product added to cart!');
      
      // Check if there's a pending coupon code
      const pendingCouponCode = localStorage.getItem('pendingCouponCode');
      if (pendingCouponCode) {
        toast.info(`Coupon ${pendingCouponCode} is saved! It will be applied at checkout.`);
      }
      
      // Dispatch event to update cart count in navbar
      window.dispatchEvent(new Event('cartUpdated'));
      // Check cart items to show View Cart button
      checkCartItems();
    } catch (error) {
      if (error.response?.status === 401) {
        toast.info('Please login to add items to cart');
        navigate('/login');
      } else if (error.response?.status === 400) {
        // If backend requires size/color, navigate to product detail page
        toast.info('Please select size and color on product page');
        navigate(`/product/${product._id}`);
      } else {
        toast.error('Error adding to cart');
      }
    }
  };

  // "View all" link for a home section: reuses the Products page's ?carousel=<ids>&name=<title> filter
  const getViewAllUrl = (products, title) =>
    `/products?carousel=${products.map(p => p._id).join(',')}&name=${encodeURIComponent(title)}`;

  // Get the first active offer that hasn't been dismissed
  const activeOffer = offers.find(
    offer => offer.isActive && !dismissedOffers.includes(offer._id)
  );

  // Check if the active offer is applied
  const isOfferApplied = activeOffer && appliedCouponCode && 
    appliedCouponCode.toUpperCase() === activeOffer.code.toUpperCase();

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

  return (
    <div className="home-page-wrapper">
      {/* Offer Modal Popup */}
      {showOfferModal && selectedOffer && (
        <div 
          className="offer-modal-overlay" 
          onClick={() => setShowOfferModal(false)}
        >
          <div 
            className="offer-modal-content" 
            onClick={(e) => e.stopPropagation()}
            style={{ background: getOfferColor(offers.indexOf(selectedOffer)) }}
          >
            <div className="offer-modal-header">
              <h3>🎉 Special Offer</h3>
              <button 
                className="offer-modal-close"
                onClick={() => setShowOfferModal(false)}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>
            <div className="offer-modal-body">
              <div className="offer-modal-discount">
                {selectedOffer.offerType === 'bundle' ? (
                  selectedOffer.bundleDisplayText || `${selectedOffer.bundleQuantity || 'X'} products at ₹${selectedOffer.bundlePrice || '0'}`
                ) : (
                  selectedOffer.couponDisplayText || 
                  (selectedOffer.discountType === 'percentage' 
                    ? `${selectedOffer.discount}% OFF` 
                    : `₹${selectedOffer.discount} OFF`)
                )}
              </div>
              <div className="offer-modal-code-section">
                <span className="offer-modal-code-label">Use Code:</span>
                <span className="offer-modal-code">{selectedOffer.code}</span>
              </div>
              {selectedOffer.description && (
                <div className="offer-modal-description">{selectedOffer.description}</div>
              )}
              {!isAuthenticated && (
                <div className="offer-modal-login-prompt">
                  <p>🔒 Please login to apply this offer</p>
                </div>
              )}
            </div>
            <div className="offer-modal-footer">
              <button 
                className="offer-modal-cancel-btn"
                onClick={() => setShowOfferModal(false)}
              >
                Cancel
              </button>
              <button 
                className="offer-modal-apply-btn"
                onClick={handleConfirmApplyOffer}
              >
                {isAuthenticated ? 'Apply Offer' : 'Login to Apply'}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Offer Card Banner at the top */}
      {activeOffer && (
        <div 
          className="home-offer-banner"
          style={{ background: getOfferColor(offers.indexOf(activeOffer)) }}
        >
          <div className="home-offer-sparkles">
            <span className="sparkle sparkle-1">✨</span>
            <span className="sparkle sparkle-2">⭐</span>
            <span className="sparkle sparkle-3">💫</span>
          </div>
          <div className="home-offer-content" onClick={() => handleApplyOffer(activeOffer)}>
            <div className="home-offer-icon-wrapper">
              <div className={`home-offer-icon ${isOfferApplied ? 'applied' : ''}`}>
                {isOfferApplied ? '✓' : '🎁'}
              </div>
            </div>
            <div className="home-offer-main">
              <div className="home-offer-discount-wrapper">
                <span className="home-offer-discount">
                  {activeOffer.offerType === 'bundle' ? (
                    activeOffer.bundleDisplayText || `${activeOffer.bundleQuantity || 'X'} products at ₹${activeOffer.bundlePrice || '0'}`
                  ) : (
                    activeOffer.couponDisplayText || 
                    (activeOffer.discountType === 'percentage' 
                      ? `${activeOffer.discount}% OFF` 
                      : `₹${activeOffer.discount} OFF`)
                  )}
                </span>
                <div className="home-offer-code-container">
                  <span className="home-offer-code-label">CODE:</span>
                  <span className="home-offer-code">{activeOffer.code}</span>
                </div>
              </div>
            </div>
          </div>
          <div className="home-offer-actions">
            <button 
              className={`home-offer-apply-btn ${isOfferApplied ? 'applied' : ''}`}
              onClick={(e) => handleApplyOffer(activeOffer, e)}
              aria-label={isOfferApplied ? "Remove offer" : "Apply offer"}
            >
              <span className="btn-text">{isOfferApplied ? '✓ Applied' : 'Apply Now'}</span>
              {!isOfferApplied && <span className="btn-arrow">→</span>}
            </button>
            <button 
              className="home-offer-close"
              onClick={(e) => {
                e.stopPropagation();
                handleDismissOffer(activeOffer._id);
              }}
              aria-label="Close offer"
            >
              ×
            </button>
          </div>
        </div>
      )}
      {/* Always render carousel container to reserve space, even when loading */}
      {console.log('Passing headerImages to HeaderCarousel:', headerImages)}
      <HeaderCarousel images={headerImages} loading={!headerImagesLoaded} />
      <div className="home">
        <HomeIntro strip={giftStrip} />
        <ProductSection
          className="trending-section"
          title="Now Trending"
          products={trendingProducts}
          emptyMessage="No trending products at the moment"
          viewAllUrl={getViewAllUrl(trendingProducts, 'Now Trending')}
          onAddToCart={handleAddToCart}
        />
        <GiftSection
          config={giftSection}
          allProducts={featuredProducts}
          trendingProducts={trendingProducts}
          getViewAllUrl={getViewAllUrl}
        />
        <ProductSection
          className="featured-section"
          title="Featured Products"
          products={featuredProducts}
          emptyMessage="No featured products at the moment"
          viewAllUrl={getViewAllUrl(featuredProducts, 'Featured Products')}
          onAddToCart={handleAddToCart}
        />
        <FaqSection />
      </div>
      {hasCartItems && (
        <div className="fixed-view-cart-container">
          <button
            className="fixed-view-cart-btn"
            onClick={() => navigate('/cart')}
          >
            View Cart
          </button>
        </div>
      )}
    </div>
  );
};

export default Home;


