import React, { useEffect, useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import api from '../api/api';
import { toast } from 'react-toastify';
import { getImageUrl, getBackendUrl } from '../utils/config';
import { getCurrencyForCountry, formatPrice, getCurrencySymbol, convertCurrency } from '../utils/currency';
import {
  FiGrid, FiFolder, FiShoppingCart, FiStar, FiImage, FiPackage, FiList,
  FiTrendingUp, FiEdit3, FiTruck, FiGlobe, FiTag, FiRefreshCw, FiShoppingBag, FiUsers,
  FiPlus, FiEdit2, FiTrash2, FiPause, FiPlay, FiX, FiCheck,
  FiSearch, FiCopy, FiAlertTriangle, FiEyeOff,
  FiUploadCloud, FiCheckCircle, FiLayers, FiMaximize2, FiAward, FiEye,
  FiDownload, FiClock, FiXCircle, FiChevronDown, FiMapPin, FiPhone, FiCreditCard,
  FiTrendingDown, FiChevronRight, FiGift
} from 'react-icons/fi';
import BackButton from '../components/BackButton';
import ActivityFeed from '../components/ActivityFeed';
import GiftStripEditor from '../components/GiftStripEditor';
import GiftTilesEditor from '../components/GiftTilesEditor';
import './AdminDashboard.css';
import './CountryInsights.css';

const PRODUCTS_PAGE_SIZE = 24;
const LOW_STOCK_THRESHOLD = 5;

// An online order whose payment hasn't gone through is still at checkout, not a real
// order yet: show it as "Checkout" instead of Pending/Processing. (Older PayPal orders
// were marked processing before payment, hence processing is included.)
const isCheckoutOrder = (o) =>
  o.paymentMethod !== 'cod' &&
  o.paymentStatus !== 'completed' &&
  (o.orderStatus === 'pending' || o.orderStatus === 'processing');

// Status used for tiles, filters and badges: 'checkout' or the order's own status
const getDisplayStatus = (o) => (isCheckoutOrder(o) ? 'checkout' : o.orderStatus);

// Why a checkout order isn't paid yet: { key, label, detail }
const getCheckoutReason = (o) => {
  if (o.paymentStatus === 'failed') {
    return { key: 'failed', label: 'Payment failed', detail: o.paymentFailureReason || 'The payment gateway declined the payment' };
  }
  if (o.paymentStatus === 'cancelled') {
    return { key: 'cancelled', label: 'Payment cancelled', detail: o.paymentFailureReason || 'Customer cancelled the payment' };
  }
  // paypalOrderId: older PayPal orders always redirected to PayPal straight away
  if (o.paymentStartedAt || o.paypalOrderId) {
    return { key: 'started', label: 'Payment not completed', detail: 'Customer opened the payment page but did not finish paying' };
  }
  return { key: 'not_started', label: 'Payment not started', detail: 'Customer placed the order but never opened the payment page' };
};

const OFFER_TYPES = [
  { value: 'coupon', label: 'Coupon', desc: 'Code for a % or flat discount', Icon: FiTag },
  { value: 'bundle', label: 'Bundle', desc: 'N products from subcategories for a fixed price', Icon: FiPackage },
  { value: 'carousel', label: 'Carousel', desc: 'N products from a carousel for a fixed price', Icon: FiImage }
];

const ADMIN_TABS = [
  { id: 'dashboard', label: 'Dashboard', Icon: FiGrid, group: 'Overview' },
  { id: 'orders', label: 'Orders', Icon: FiShoppingCart, group: 'Sales' },
  { id: 'offers', label: 'Offers', Icon: FiTag, group: 'Sales' },
  { id: 'reviews', label: 'Reviews', Icon: FiStar, group: 'Sales' },
  { id: 'products', label: 'Products', Icon: FiPackage, group: 'Catalogue' },
  { id: 'allProducts', label: 'All Products', Icon: FiList, group: 'Catalogue' },
  { id: 'categories', label: 'Categories', Icon: FiFolder, group: 'Catalogue' },
  { id: 'trending', label: 'Trending', Icon: FiTrendingUp, group: 'Catalogue' },
  { id: 'images', label: 'Images', Icon: FiImage, group: 'Catalogue' },
  { id: 'giftStrip', label: 'Gifts', Icon: FiGift, group: 'Catalogue' },
  { id: 'cod', label: 'COD', Icon: FiTruck, group: 'Settings' },
  { id: 'country-currency', label: 'Countries', Icon: FiGlobe, group: 'Settings' },
  { id: 'notes', label: 'Notes', Icon: FiEdit3, group: 'Settings' }
];

// Payment methods that can be switched on/off per country (Countries tab)
const PAYMENT_METHOD_OPTIONS = [
  { key: 'upi', label: 'UPI' },
  { key: 'card', label: 'Card' },
  { key: 'paypal', label: 'PayPal' },
  { key: 'cod', label: 'COD' }
];

// Same defaults the server applies to a country that has never been configured
const getDefaultPaymentMethods = ({ currency, countryCode, country } = {}) => {
  const cur = (currency || '').toUpperCase();
  const paypal = ['USD', 'GBP', 'CAD', 'EUR'].includes(cur);
  const india = cur === 'INR' || (countryCode || '').toUpperCase() === 'IN' || /india/i.test(country || '');
  return { upi: !paypal, card: !paypal, paypal, cod: india };
};

const getInitialAdminTab = () => {
  try {
    const fromHash = window.location.hash.replace(/^#/, '');
    return ADMIN_TABS.some(t => t.id === fromHash) ? fromHash : 'dashboard';
  } catch {
    return 'dashboard';
  }
};

const formatINR = (value) => {
  const num = Number(value) || 0;
  return '\u20B9' + num.toLocaleString('en-IN', { maximumFractionDigits: Number.isInteger(num) ? 0 : 2 });
};

const AdminDashboard = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [userActivity, setUserActivity] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  // Live shopping carts: { summary, products, carts } from /api/admin/carts
  const [cartData, setCartData] = useState(null);
  const [cartsShowAll, setCartsShowAll] = useState(false);
  const [expandedCarts, setExpandedCarts] = useState(() => new Set());
  const [pendingReviews, setPendingReviews] = useState([]);
  const [allReviews, setAllReviews] = useState([]);
  const [reviewsEnabled, setReviewsEnabled] = useState(true);
  // Geolocation currency mode (Countries tab)
  const [geoCurrencyEnabled, setGeoCurrencyEnabled] = useState(false);
  const [geoCurrencyPreview, setGeoCurrencyPreview] = useState(null);
  const [activeTab, setActiveTab] = useState(getInitialAdminTab);
  const [newSubcategory, setNewSubcategory] = useState({ categoryId: '', name: '', colors: '' });
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [colorSearchTerm, setColorSearchTerm] = useState('');
  const [editingSubcategoryColors, setEditingSubcategoryColors] = useState(null); // { categoryId, subcategoryId, colors }
  const [uploadedImages, setUploadedImages] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [products, setProducts] = useState([]);
  const [showProductForm, setShowProductForm] = useState(false);
  const [pfActiveSection, setPfActiveSection] = useState('basics');
  const pfBodyRef = useRef(null);
  // Product form: start at the first section and stop the page behind from scrolling
  useEffect(() => {
    if (!showProductForm) return undefined;
    setPfActiveSection('basics');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, [showProductForm]);
  const [editingProduct, setEditingProduct] = useState(null);
  const [headerImages, setHeaderImages] = useState([]);
  const [carouselItems, setCarouselItems] = useState([]);
  const [editingCarouselItem, setEditingCarouselItem] = useState(null);
  const [showCarouselItemForm, setShowCarouselItemForm] = useState(false);
  const [selectedProductsForCarousel, setSelectedProductsForCarousel] = useState([]);
  const [selectedCountriesForCarouselItem, setSelectedCountriesForCarouselItem] = useState([]);
  const [logo, setLogo] = useState(null);
  const [productForm, setProductForm] = useState({
    name: '',
    description: '',
    price: '',
    discountPrice: '',
    category: '',
    subcategory: '',
    images: [],
    sizes: [],
    colors: [],
    getPrintName: '',
    isTrending: false,
    pricingByCountry: [],
    alsoInCategories: []
  });
  const [notes, setNotes] = useState('');
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [originalNotes, setOriginalNotes] = useState('');
  const [codCharges, setCodCharges] = useState(0);
  const [isEditingCodCharges, setIsEditingCodCharges] = useState(false);
  const [originalCodCharges, setOriginalCodCharges] = useState(0);
  const [allProducts, setAllProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedSubcategory, setSelectedSubcategory] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [offers, setOffers] = useState([]);
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [editingOffer, setEditingOffer] = useState(null);
  const [countryCurrencies, setCountryCurrencies] = useState([]);
  const [showCountryCurrencyForm, setShowCountryCurrencyForm] = useState(false);
  const [editingCountryCurrency, setEditingCountryCurrency] = useState(null);
  const [countryCurrencyForm, setCountryCurrencyForm] = useState({
    country: '',
    countryCode: '',
    currency: '',
    currencySymbol: '',
    isActive: true,
    order: 0,
    priceAdjustment: 0,
    paymentMethods: null // null = follow defaults for the currency until the admin changes one
  });
  const [savingPaymentMethod, setSavingPaymentMethod] = useState(null);
  const [offerForm, setOfferForm] = useState({
    code: '',
    offerType: 'coupon',
    discount: '',
    discountType: 'percentage',
    description: '',
    couponDisplayText: '',
    isActive: true,
    showOnHomePage: true,
    // Bundle offer fields
    category: '',
    subcategories: [],
    products: [],
    bundlePrice: '',
    bundleQuantity: '',
    bundleDisplayText: '',
    // Carousel offer fields
    carouselId: '',
    carouselDisplayText: '',
    // Country-specific pricing
    pricingByCountry: [],
    discountByCountry: []
  });
  const [selectedCategoryForOffer, setSelectedCategoryForOffer] = useState('');
  const [selectedSubcategoriesForOffer, setSelectedSubcategoriesForOffer] = useState([]);
  const [selectedProductsForOffer, setSelectedProductsForOffer] = useState([]);

  useEffect(() => {
    fetchDashboardData();
    fetchCategories();
    fetchOrders();
    fetchPendingReviews();
    if (activeTab === 'reviews') {
      fetchAllReviews();
      fetchReviewsEnabled();
    }
    if (activeTab === 'images') {
      fetchImages();
      fetchProducts(); // Fetch products to filter out product images
      fetchHeaderImages();
      fetchCarouselItems();
      fetchLogo();
      fetchCountryCurrencies(); // Fetch country currencies for carousel country selection
    }
    if (activeTab === 'products') {
      fetchProducts();
      fetchImages();
      fetchCategories(); // Refresh categories to get latest subcategory colors
      fetchCountryCurrencies(); // Fetch country currencies for product pricing
    }
    if (activeTab === 'trending') {
      fetchProducts();
    }
    if (activeTab === 'notes') {
      fetchNotes();
    }
    if (activeTab === 'cod') {
      fetchCodCharges();
    }
    if (activeTab === 'allProducts') {
      fetchAllProducts();
      fetchCategories();
    }
    if (activeTab === 'offers') {
      fetchOffers();
      fetchAllProducts();
      fetchCategories();
      fetchCountryCurrencies(); // Fetch country currencies for offer pricing
    }
    if (activeTab === 'country-currency') {
      fetchCountryCurrencies();
      fetchGeoCurrencySetting();
    }
    if (activeTab === 'categories') {
      fetchProducts(); // for per-subcategory product counts
    }
  }, [activeTab]);

  // Keep the open tab in the URL hash so a refresh / shared link reopens it
  useEffect(() => {
    try {
      const target = activeTab === 'dashboard' ? window.location.pathname + window.location.search : `#${activeTab}`;
      if (window.location.hash.replace(/^#/, '') !== (activeTab === 'dashboard' ? '' : activeTab)) {
        window.history.replaceState(null, '', target);
      }
    } catch { /* ignore */ }
  }, [activeTab]);

  // Auto-refresh dashboard data every 30 seconds when on dashboard tab
  useEffect(() => {
    if (activeTab === 'dashboard') {
      fetchCarts();
      const interval = setInterval(() => {
        fetchDashboardData();
        fetchCarts();
      }, 30000); // Refresh every 30 seconds

      return () => clearInterval(interval);
    }
  }, [activeTab]);

  // Fetch products and categories when offer form is opened
  useEffect(() => {
    if (showOfferForm && (offerForm.offerType === 'bundle' || offerForm.offerType === 'carousel')) {
      if (allProducts.length === 0) {
        fetchAllProducts();
      }
      if (categories.length === 0) {
        fetchCategories();
      }
      if (offerForm.offerType === 'carousel' && carouselItems.length === 0) {
        fetchCarouselItems();
      }
    }
  }, [showOfferForm, offerForm.offerType]);

  // Fetch products and country currencies when carousel item form is opened
  useEffect(() => {
    if (showCarouselItemForm) {
      if (allProducts.length === 0) {
        fetchAllProducts();
      }
      // Fetch country currencies for country selection
      if (countryCurrencies.length === 0) {
        fetchCountryCurrencies();
      }
    }
  }, [showCarouselItemForm]);

  // Auto-select products when subcategories change or products are loaded
  useEffect(() => {
    if (showOfferForm && offerForm.offerType === 'bundle' && selectedSubcategoriesForOffer.length > 0 && allProducts.length > 0) {
      // Filter products from any category that match the selected subcategories
      const productsFromSubcategories = allProducts.filter(p => {
        return selectedSubcategoriesForOffer.includes(p.subcategory);
      });
      const productIds = productsFromSubcategories.map(p => p._id);
      // Only update if the selection has changed (avoid infinite loop)
      const currentIds = selectedProductsForOffer.map(id => id.toString()).sort();
      const newIds = productIds.map(id => id.toString()).sort();
      if (JSON.stringify(currentIds) !== JSON.stringify(newIds)) {
        setSelectedProductsForOffer(productIds);
      }
    } else if (showOfferForm && offerForm.offerType === 'bundle' && selectedSubcategoriesForOffer.length === 0) {
      // Clear products if no subcategories selected
      setSelectedProductsForOffer([]);
    }
  }, [selectedSubcategoriesForOffer, allProducts.length]);

  // Auto-populate products when carousel is selected
  useEffect(() => {
    if (showOfferForm && offerForm.offerType === 'carousel' && offerForm.carouselId && carouselItems.length > 0) {
      const selectedCarousel = carouselItems.find(item => item._id === offerForm.carouselId);
      if (selectedCarousel && selectedCarousel.productIds) {
        // Extract product IDs from carousel item
        let productIds = selectedCarousel.productIds || [];
        if (productIds.length > 0 && typeof productIds[0] === 'object' && productIds[0]._id) {
          productIds = productIds.map(p => p._id || p);
        }
        // Convert to strings for comparison
        const productIdStrings = productIds.map(id => id.toString());
        setSelectedProductsForOffer(productIdStrings);
      } else {
        setSelectedProductsForOffer([]);
      }
    } else if (showOfferForm && offerForm.offerType === 'carousel' && !offerForm.carouselId) {
      setSelectedProductsForOffer([]);
    }
  }, [showOfferForm, offerForm.offerType, offerForm.carouselId, carouselItems]);
  
  // Refresh categories when product form opens
  useEffect(() => {
    if (showProductForm) {
      fetchCategories();
    }
  }, [showProductForm]);

  const fetchHeaderImages = async () => {
    try {
      const res = await api.get('/api/admin/settings/header-images', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setHeaderImages(res.data.headerImages || []);
    } catch (error) {
      console.error('Error fetching header images:', error);
    }
  };

  const fetchCarouselItems = async () => {
    try {
      const res = await api.get('/api/admin/carousel-items/all', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      const items = res.data.carouselItems || [];
      console.log('Fetched carousel items for offer:', items.length, items);
      setCarouselItems(items);
    } catch (error) {
      console.error('Error fetching carousel items:', error);
      toast.error('Error loading carousel items');
    }
  };

  const fetchLogo = async () => {
    try {
      const res = await api.get('/api/admin/settings/logo', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setLogo(res.data.logo || null);
    } catch (error) {
      console.error('Error fetching logo:', error);
    }
  };

  const handleSetLogo = async (imageUrl) => {
    try {
      await api.post(
        '/api/admin/settings/logo',
        { logoUrl: imageUrl },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json'
          }
        }
      );
      toast.success('Logo updated successfully!');
      fetchLogo();
    } catch (error) {
      console.error('Error setting logo:', error);
      const errorMessage = error.response?.data?.message || 'Error setting logo';
      toast.error(errorMessage);
    }
  };

  const handleRemoveLogo = async () => {
    try {
      await api.delete('/api/admin/settings/logo', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      toast.success('Logo removed successfully!');
      setLogo(null);
    } catch (error) {
      console.error('Error removing logo:', error);
      const errorMessage = error.response?.data?.message || 'Error removing logo';
      toast.error(errorMessage);
    }
  };

  // Validate carousel image dimensions (16:9 aspect ratio, ideally 1920x1080)
  const validateCarouselImage = (imageUrl) => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      
      // Try with CORS first, fallback without if needed
      img.crossOrigin = 'anonymous';
      
      img.onload = () => {
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        
        // If dimensions are 0, image might not have loaded properly
        if (width === 0 || height === 0) {
          reject({ message: 'Could not determine image dimensions. Please ensure the image is accessible.' });
          return;
        }
        
        const aspectRatio = width / height;
        const targetAspectRatio = 16 / 9; // 1.777...
        const aspectRatioTolerance = 0.05; // Allow 5% tolerance (1.69 to 1.87)
        
        // Check aspect ratio (must be close to 16:9)
        if (Math.abs(aspectRatio - targetAspectRatio) > aspectRatioTolerance) {
          const currentRatio = `${Math.round(width / aspectRatio)}:${Math.round(height / aspectRatio)}`;
          reject({
            message: `❌ Image aspect ratio must be 16:9. Current: ${width}×${height}px (${currentRatio})`,
            width,
            height,
            aspectRatio
          });
          return;
        }
        
        // Check minimum size (should be at least 1200x675)
        if (width < 1200 || height < 675) {
          reject({
            message: `❌ Image too small. Minimum: 1200×675px. Current: ${width}×${height}px`,
            width,
            height
          });
          return;
        }
        
        // Warn if not optimal size (1920x1080 recommended)
        if (width !== 1920 || height !== 1080) {
          toast.warning(`ℹ️ Recommended size: 1920×1080px. Current: ${width}×${height}px`, {
            autoClose: 5000
          });
        } else {
          toast.success(`✅ Perfect size! 1920×1080px (16:9)`, {
            autoClose: 3000
          });
        }
        
        resolve({ width, height, aspectRatio });
      };
      
      img.onerror = (error) => {
        // If CORS fails, try without CORS
        if (img.crossOrigin === 'anonymous') {
          const img2 = new Image();
          img2.onload = img.onload;
          img2.onerror = () => {
            reject({ message: 'Failed to load image for validation. Please check the image URL is accessible.' });
          };
          img2.src = imageUrl;
        } else {
          reject({ message: 'Failed to load image for validation. Please check the image URL is accessible.' });
        }
      };
      
      img.src = imageUrl;
    });
  };

  const handleAddHeaderImage = async (imageUrl) => {
    try {
      const fullImageUrl = getImageUrl(imageUrl);
      
      // Validate image dimensions before adding
      try {
        await validateCarouselImage(fullImageUrl);
      } catch (validationError) {
        toast.error(validationError.message || 'Image validation failed');
        return;
      }
      
      await api.post(
        '/api/admin/settings/header-images',
        { imageUrl: fullImageUrl },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Image added to header carousel!');
      fetchHeaderImages();
    } catch (error) {
      if (error.message && error.message.includes('aspect ratio') || error.message && error.message.includes('too small')) {
        // Validation error already shown
        return;
      }
      toast.error('Error adding header image');
    }
  };

  const handleRemoveHeaderImage = async (imageUrl) => {
    try {
      // Normalize the URL to match what's stored in the database
      const normalizedUrl = getImageUrl(imageUrl);
      
      await api.delete(
        '/api/admin/settings/header-images',
        {
          data: { imageUrl: normalizedUrl },
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json'
          }
        }
      );
      toast.success('Image removed from header carousel!');
      fetchHeaderImages();
    } catch (error) {
      console.error('Error removing header image:', error);
      const errorMessage = error.response?.data?.message || 'Error removing header image';
      toast.error(errorMessage);
    }
  };

  const handleCreateCarouselItem = async (imageUrl) => {
    try {
      const fullImageUrl = getImageUrl(imageUrl);
      
      // Validate image dimensions before adding
      try {
        await validateCarouselImage(fullImageUrl);
      } catch (validationError) {
        toast.error(validationError.message || 'Image validation failed');
        return;
      }
      
      setEditingCarouselItem(null);
      setSelectedProductsForCarousel([]);
      setSelectedCountriesForCarouselItem([]);
      setShowCarouselItemForm(true);
      // Store the image URL temporarily
      setEditingCarouselItem({ imageUrl: fullImageUrl, name: '', buttonText: 'Shop Now', productIds: [], countries: [] });
    } catch (error) {
      if (error.message && error.message.includes('aspect ratio') || error.message && error.message.includes('too small')) {
        return;
      }
      toast.error('Error preparing carousel item');
    }
  };

  const handleSaveCarouselItem = async () => {
    try {
      if (!editingCarouselItem || !editingCarouselItem.imageUrl) {
        toast.error('Image URL is required');
        return;
      }

      const carouselItemData = {
        imageUrl: editingCarouselItem.imageUrl,
        name: editingCarouselItem.name || 'Carousel Item',
        buttonText: editingCarouselItem.buttonText || 'Shop Now',
        productIds: selectedProductsForCarousel,
        order: editingCarouselItem.order || carouselItems.length,
        countries: selectedCountriesForCarouselItem
      };

      if (editingCarouselItem._id) {
        // Update existing
        await api.put(
          `/api/admin/carousel-items/${editingCarouselItem._id}`,
          carouselItemData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        toast.success('Carousel item updated successfully!');
      } else {
        // Create new
        await api.post(
          '/api/admin/carousel-items',
          carouselItemData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        toast.success('Carousel item created successfully!');
      }

      setShowCarouselItemForm(false);
      setEditingCarouselItem(null);
      setSelectedProductsForCarousel([]);
      fetchCarouselItems();
      fetchHeaderImages();
    } catch (error) {
      console.error('Error saving carousel item:', error);
      toast.error('Error saving carousel item');
    }
  };

  const handleEditCarouselItem = (item) => {
    setEditingCarouselItem({
      ...item,
      buttonText: item.buttonText || 'Shop Now' // Ensure buttonText is set
    });
    // Handle both cases: array of strings (IDs) or array of objects with _id
    let productIds = item.productIds || [];
    if (productIds.length > 0 && typeof productIds[0] === 'object' && productIds[0]._id) {
      productIds = productIds.map(p => p._id || p);
    }
    setSelectedProductsForCarousel(productIds);
    setSelectedCountriesForCarouselItem(Array.isArray(item.countries) ? item.countries : []);
    setShowCarouselItemForm(true);
  };

  const handleDeleteCarouselItem = async (itemId) => {
    if (!window.confirm('Are you sure you want to delete this carousel item?')) {
      return;
    }

    try {
      await api.delete(
        `/api/admin/carousel-items/${itemId}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Carousel item deleted successfully!');
      fetchCarouselItems();
      fetchHeaderImages();
    } catch (error) {
      console.error('Error deleting carousel item:', error);
      toast.error('Error deleting carousel item');
    }
  };

  const fetchDashboardData = async () => {
    setStatsLoading(true);
    try {
      const res = await api.get('/api/analytics/dashboard', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setStats(res.data);
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Error loading dashboard data:', error);
      toast.error('Error loading dashboard data');
    } finally {
      setStatsLoading(false);
    }
    // Sign-ups & logins card (separate so a failure here never hides analytics)
    try {
      const ua = await api.get('/api/analytics/user-activity', {
        params: { limit: 30 },
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setUserActivity(ua.data);
    } catch (error) {
      console.error('Error loading user activity:', error);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await api.get('/api/admin/categories', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setCategories(res.data);
    } catch (error) {
      toast.error('Error loading categories');
    }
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

  // Get available colors list
  const getAvailableColors = () => {
    return [
      'Black', 'White', 'Olive Green', 'Navy Blue', 'Maroon', 'Golden Yellow', 
      'Royal Blue', 'Red', 'Lavender', 'Petrol Blue', 'Steel Blue', 'Beige', 
      'Sky Blue Light', 'Grey Melange', 'Light Yellow', 'Mustard Yellow', 
      'Pista', 'Purple', 'Coffee Brown', 'Flamingo', 'Orange', 'Slate Grey', 
      'Baby Pink', 'Charcoal Melange', 'Aqua Blue', 'Parrot Green', 'Peach',
      // Additional common colors
      'Blue', 'Green', 'Yellow', 'Gray', 'Grey', 'Pink', 'Brown', 'Teal', 'Cyan',
      'Lime', 'Magenta', 'Silver', 'Gold', 'Tan', 'Coral', 'Salmon', 'Turquoise', 
      'Violet', 'Indigo', 'Khaki', 'Plum', 'Crimson', 'Azure', 'Ivory', 'Cream', 
      'Charcoal', 'Mint', 'Rose', 'Amber', 'Emerald', 'Ruby', 'Sapphire', 'Bronze', 'Copper'
    ];
  };

  // Helper function to get contrast color for text
  const getContrastColor = (colorName) => {
    const colorValue = getColorValue(colorName);
    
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
    const normalized = colorName.toLowerCase();
    return darkColors.some(dc => normalized.includes(dc)) ? '#fff' : '#000';
  };

  const fetchOrders = async () => {
    try {
      const res = await api.get('/api/admin/orders', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setOrders(res.data);
    } catch (error) {
      toast.error('Error loading orders');
    }
  };

  const fetchCarts = async () => {
    try {
      const res = await api.get('/api/admin/carts', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setCartData(res.data);
    } catch (error) {
      console.error('Error loading carts:', error);
    }
  };

  const toggleCartExpanded = (id) => setExpandedCarts(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const fetchPendingReviews = async () => {
    try {
      const res = await api.get('/api/reviews/admin/pending', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setPendingReviews(res.data);
    } catch (error) {
      console.error('Error loading reviews:', error);
    }
  };

  const fetchAllReviews = async () => {
    try {
      const res = await api.get('/api/reviews/admin/all', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      const reviews = res.data || [];
      // Ensure isDisabled field exists for all reviews
      const reviewsWithDefaults = reviews.map(review => ({
        ...review,
        isDisabled: review.isDisabled === true
      }));
      setAllReviews(reviewsWithDefaults);
    } catch (error) {
      console.error('Error loading all reviews:', error);
      toast.error('Error loading reviews');
      setAllReviews([]);
    }
  };

  const fetchReviewsEnabled = async () => {
    try {
      const res = await api.get('/api/admin/settings/reviews-enabled');
      setReviewsEnabled(res.data.reviewsEnabled !== false); // Default to true
    } catch (error) {
      console.error('Error loading reviews enabled setting:', error);
      setReviewsEnabled(true); // Default to enabled
    }
  };

  const handleToggleReviewsEnabled = async () => {
    try {
      const newValue = !reviewsEnabled;
      await api.post(
        '/api/admin/settings/reviews-enabled',
        { reviewsEnabled: newValue },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      setReviewsEnabled(newValue);
      toast.success(`Reviews ${newValue ? 'enabled' : 'disabled'} successfully`);
    } catch (error) {
      console.error('Error toggling reviews enabled:', error);
      toast.error('Error updating reviews setting');
    }
  };

  const handleAddSubcategory = async (e) => {
    e.preventDefault();
    try {
      const colors = newSubcategory.colors
        ? newSubcategory.colors.split(',').map(c => c.trim()).filter(c => c !== '')
        : [];
      
      await api.post(
        `/api/admin/categories/${newSubcategory.categoryId}/subcategories`,
        { 
          name: newSubcategory.name,
          colors: colors
        },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Subcategory added successfully');
      setNewSubcategory(prev => ({ categoryId: prev.categoryId, name: '', colors: '' }));
      fetchCategories();
    } catch (error) {
      toast.error('Error adding subcategory');
    }
  };

  const handleUpdateSubcategory = async (categoryId, subcategoryId, updates) => {
    try {
      await api.put(
        `/api/admin/categories/${categoryId}/subcategories/${subcategoryId}`,
        updates,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Subcategory updated');
      fetchCategories();
    } catch (error) {
      toast.error('Error updating subcategory');
    }
  };

  const handleToggleCategory = async (categoryId, currentStatus) => {
    try {
      await api.put(
        `/api/admin/categories/${categoryId}`,
        { isActive: !currentStatus },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success(`Category ${!currentStatus ? 'enabled' : 'disabled'} successfully`);
      fetchCategories();
    } catch (error) {
      toast.error('Error updating category status');
    }
  };

  const handleDeleteSubcategory = async (categoryId, subcategoryId) => {
    if (!window.confirm('Are you sure you want to delete this subcategory?')) return;
    try {
      await api.delete(
        `/api/admin/categories/${categoryId}/subcategories/${subcategoryId}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Subcategory deleted');
      fetchCategories();
    } catch (error) {
      toast.error('Error deleting subcategory');
    }
  };

  const handleUpdateOrderStatus = async (orderId, status) => {
    try {
      await api.put(
        `/api/admin/orders/${orderId}/status`,
        { orderStatus: status },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Order status updated');
      fetchOrders();
    } catch (error) {
      toast.error('Error updating order status');
    }
  };

  const handleApproveReview = async (reviewId) => {
    try {
      await api.put(
        `/api/reviews/approve/${reviewId}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Review approved');
      fetchPendingReviews();
      fetchAllReviews();
    } catch (error) {
      toast.error('Error approving review');
    }
  };

  const handleToggleReview = async (reviewId) => {
    try {
      await api.put(
        `/api/reviews/toggle/${reviewId}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Review status updated');
      fetchAllReviews();
      fetchPendingReviews();
    } catch (error) {
      toast.error('Error updating review');
    }
  };

  const handleAddDemoReviews = async () => {
    if (!window.confirm('This will add 3-5 demo reviews to all active products. Each review will have a different user name and comment. Continue?')) {
      return;
    }

    try {
      const res = await api.post(
        '/api/admin/reviews/add-demo',
        {},
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success(res.data.message || `Successfully added ${res.data.totalReviewsCreated} demo reviews!`);
      fetchAllReviews();
      fetchPendingReviews();
    } catch (error) {
      console.error('Error adding demo reviews:', error);
      toast.error(error.response?.data?.message || 'Error adding demo reviews');
    }
  };

  const handleDeleteReview = async (reviewId) => {
    if (!window.confirm('Are you sure you want to delete this review? This action cannot be undone.')) {
      return;
    }

    try {
      await api.delete(
        `/api/reviews/${reviewId}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success('Review deleted successfully');
      fetchAllReviews();
      fetchPendingReviews();
    } catch (error) {
      console.error('Error deleting review:', error);
      toast.error(error.response?.data?.message || 'Error deleting review');
    }
  };

  const handleDeleteAllDemoReviews = async () => {
    if (!window.confirm('Are you sure you want to delete ALL demo reviews? This will remove all reviews from demo users. This action cannot be undone.')) {
      return;
    }

    try {
      const res = await api.delete(
        '/api/admin/reviews/demo',
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success(res.data.message || `Successfully deleted ${res.data.deletedCount} demo reviews!`);
      fetchAllReviews();
      fetchPendingReviews();
    } catch (error) {
      console.error('Error deleting demo reviews:', error);
      toast.error(error.response?.data?.message || 'Error deleting demo reviews');
    }
  };

  const fetchImages = async () => {
    try {
      const res = await api.get('/api/upload/all', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setUploadedImages(res.data.images || []);
    } catch (error) {
      toast.error('Error loading images');
    }
  };

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    // Validate file sizes
    const maxSize = 5 * 1024 * 1024; // 5MB
    const oversizedFiles = files.filter(file => file.size > maxSize);
    if (oversizedFiles.length > 0) {
      toast.error(`Some files exceed 5MB limit: ${oversizedFiles.map(f => f.name).join(', ')}`);
      e.target.value = ''; // Reset file input
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      if (files.length === 1) {
        formData.append('image', files[0]);
        const res = await api.post('/api/upload/single', formData, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
            // Don't set Content-Type - axios will set it automatically with boundary
          }
        });
        if (res.data.success) {
          toast.success('Image uploaded successfully');
        } else {
          throw new Error(res.data.message || 'Upload failed');
        }
      } else {
        files.forEach(file => {
          formData.append('images', file);
        });
        const res = await api.post('/api/upload/multiple', formData, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
            // Don't set Content-Type - axios will set it automatically with boundary
          }
        });
        if (res.data.success) {
          toast.success(`${files.length} images uploaded successfully`);
        } else {
          throw new Error(res.data.message || 'Upload failed');
        }
      }
      fetchImages();
      // Reset file input
      e.target.value = '';
    } catch (error) {
      console.error('Image upload error:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error || error.message || 'Error uploading images';
      toast.error(errorMessage);
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteImage = async (imageData) => {
    if (!window.confirm('Are you sure you want to delete this image?')) return;
    try {
      // Use publicId if available, otherwise use filename or URL
      const identifier = imageData.publicId || imageData.filename || imageData.url || imageData;
      
      // Encode the identifier if it's a URL or contains special characters
      const encodedIdentifier = encodeURIComponent(identifier);
      
      await api.delete(`/api/upload/${encodedIdentifier}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      toast.success('Image deleted successfully');
      fetchImages();
    } catch (error) {
      console.error('Error deleting image:', error);
      const errorMessage = error.response?.data?.message || 'Error deleting image';
      toast.error(errorMessage);
    }
  };

  const copyImageUrl = (url) => {
    // If it's already a full URL (Cloudinary), use as-is, otherwise prepend backend URL
    const fullUrl = url.startsWith('http') ? url : `${getBackendUrl()}${url}`;
    navigator.clipboard.writeText(fullUrl);
    toast.success('Image URL copied to clipboard!');
  };

  const fetchProducts = async () => {
    try {
      const res = await api.get('/api/admin/products', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setProducts(res.data);
    } catch (error) {
      toast.error('Error loading products');
    }
  };

  const fetchAllProducts = async () => {
    try {
      const res = await api.get('/api/admin/products', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setAllProducts(res.data);
    } catch (error) {
      toast.error('Error loading all products');
    }
  };

  const handleProductFormChange = (e) => {
    const { name, value } = e.target;
    
    // Handle subcategory change - reset colors if subcategory changes
    if (name === 'subcategory') {
      // When subcategory changes, remove only entries that match the old subcategory
      // Keep entries for other subcategories
      const oldSubcategory = productForm.subcategory;
      const newAlsoInCategories = productForm.alsoInCategories?.filter(item => 
        item.subcategory !== oldSubcategory
      ) || [];
      
      setProductForm({
        ...productForm,
        [name]: value,
        colors: [], // Reset colors when subcategory changes
        alsoInCategories: newAlsoInCategories // Only remove entries for the old subcategory
      });
    } else if (name === 'category') {
      // When category changes, remove all alsoInCategories entries for the old category
      const oldCategory = productForm.category;
      const newAlsoInCategories = productForm.alsoInCategories?.filter(item => 
        item.category !== oldCategory
      ) || [];
      
      setProductForm({
        ...productForm,
        [name]: value,
        subcategory: '', // Reset subcategory when category changes
        colors: [], // Reset colors when category changes
        alsoInCategories: newAlsoInCategories // Only remove entries for the old category
      });
    } else {
      setProductForm({
        ...productForm,
        [name]: value
      });
    }
    
    // Refresh categories to get latest subcategory colors
    if (name === 'category' || name === 'subcategory') {
      fetchCategories();
    }
  };

  const handleAddImageToProduct = (imageUrl) => {
    // If it's already a full URL (Cloudinary), use it as-is, otherwise prepend backend URL
    const fullUrl = imageUrl.startsWith('http') ? imageUrl : `${getBackendUrl()}${imageUrl}`;
    if (!productForm.images.includes(fullUrl)) {
      setProductForm({
        ...productForm,
        images: [...productForm.images, fullUrl]
      });
      toast.success('Image added to product');
    } else {
      toast.info('Image already added');
    }
  };

  const handleRemoveImageFromProduct = (imageUrl) => {
    setProductForm({
      ...productForm,
      images: productForm.images.filter(img => img !== imageUrl)
    });
  };

  const handleDownloadImage = async (imageUrl) => {
    try {
      const fullUrl = getImageUrl(imageUrl);
      // Fetch the image as a blob
      const response = await fetch(fullUrl);
      const blob = await response.blob();
      
      // Create a temporary URL for the blob
      const url = window.URL.createObjectURL(blob);
      
      // Create a temporary anchor element and trigger download
      const link = document.createElement('a');
      link.href = url;
      
      // Extract filename from URL or use a default name
      const urlParts = fullUrl.split('/');
      const filename = urlParts[urlParts.length - 1].split('?')[0] || 'product-image';
      link.download = filename;
      
      // Append to body, click, and remove
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      // Clean up the blob URL
      window.URL.revokeObjectURL(url);
      
      toast.success('Image downloaded successfully');
    } catch (error) {
      console.error('Error downloading image:', error);
      toast.error('Error downloading image');
    }
  };

  const handleUploadProductImage = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    setUploading(true);
    try {
      const formData = new FormData();
      if (files.length === 1) {
        formData.append('image', files[0]);
        const res = await api.post('/api/upload/single', formData, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'multipart/form-data'
          }
        });
        // Cloudinary returns full URLs, so use as-is if it's already a full URL
        const fullUrl = res.data.imageUrl.startsWith('http') 
          ? res.data.imageUrl 
          : `${getBackendUrl()}${res.data.imageUrl}`;
        if (!productForm.images.includes(fullUrl)) {
          setProductForm({
            ...productForm,
            images: [...productForm.images, fullUrl]
          });
          toast.success('Image uploaded and added to product');
        }
      } else {
        files.forEach(file => {
          formData.append('images', file);
        });
        const res = await api.post('/api/upload/multiple', formData, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'multipart/form-data'
          }
        });
        const newImages = res.data.images.map(img => getImageUrl(img.url));
        const uniqueNewImages = newImages.filter(img => !productForm.images.includes(img));
        setProductForm({
          ...productForm,
          images: [...productForm.images, ...uniqueNewImages]
        });
        toast.success(`${uniqueNewImages.length} images uploaded and added to product`);
      }
      fetchImages();
      // Reset file input
      e.target.value = '';
    } catch (error) {
      toast.error('Error uploading images');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitProduct = async (e) => {
    e.preventDefault();
    try {
      // Convert colors to proper format (handle both old string format and new object format)
      const formattedColors = productForm.colors.map(c => {
        if (typeof c === 'string') {
          return { color: c, images: [] };
        }
        return { color: c.color, images: c.images || [] };
      });

      // Collect all images from colors and general images
      const allImages = [
        ...productForm.images,
        ...formattedColors.flatMap(c => c.images || [])
      ];

      // Filter out invalid sizes (empty size or missing price)
      const validSizes = productForm.sizes.filter(sizeItem => 
        sizeItem.size && sizeItem.size.trim() !== '' && 
        sizeItem.price !== '' && sizeItem.price !== null && sizeItem.price !== undefined
      );

      // Filter out invalid country pricing entries
      const validCountryPricing = (productForm.pricingByCountry || []).filter(
        countryPricing => 
          countryPricing.country && 
          countryPricing.currency && 
          countryPricing.price !== '' && 
          countryPricing.price !== null && 
          countryPricing.price !== undefined
      ).map(countryPricing => ({
        ...countryPricing,
        price: parseFloat(countryPricing.price),
        discountPrice: countryPricing.discountPrice ? parseFloat(countryPricing.discountPrice) : undefined,
        sizes: (countryPricing.sizes || []).filter(sizeItem => 
          sizeItem.size && sizeItem.price !== '' && sizeItem.price !== null && sizeItem.price !== undefined
        ).map(sizeItem => ({
          ...sizeItem,
          price: parseFloat(sizeItem.price),
          discountPrice: sizeItem.discountPrice ? parseFloat(sizeItem.discountPrice) : undefined
        }))
      }));

      const productData = {
        ...productForm,
        price: parseFloat(productForm.price),
        discountPrice: productForm.discountPrice ? parseFloat(productForm.discountPrice) : undefined,
        colors: formattedColors,
        sizes: validSizes,
        images: allImages, // Include both general images and color-specific images
        pricingByCountry: validCountryPricing,
        alsoInCategories: productForm.alsoInCategories || []
      };

      let savedProduct;
      if (editingProduct) {
        const response = await api.put(
          `/api/admin/products/${editingProduct._id}`,
          productData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        savedProduct = response.data;
        toast.success('Product updated successfully');
      } else {
        const response = await api.post(
          '/api/admin/products',
          productData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        savedProduct = response.data;
        toast.success('Product created successfully');
      }
      
      // Close form and refresh products list
      setShowProductForm(false);
      setEditingProduct(null);
      setProductForm({
        name: '',
        description: '',
        price: '',
        discountPrice: '',
        category: '',
        subcategory: '',
        images: [],
        sizes: [],
        colors: [],
        getPrintName: '',
        isTrending: false,
        pricingByCountry: [],
        alsoInCategories: []
      });
      fetchProducts();
      
      // Log the saved product data for debugging
      if (savedProduct && savedProduct.alsoInCategories) {
        console.log('[PRODUCT SAVED] alsoInCategories:', JSON.stringify(savedProduct.alsoInCategories, null, 2));
      }
    } catch (error) {
      const errorMessage = error.response?.data?.message || error.response?.data?.error || error.message || 'Error saving product';
      toast.error(errorMessage);
      console.error('Error saving product:', error);
    }
  };

  const handleEditProduct = (product) => {
    setEditingProduct(product);
    
    // Handle both old format (array of strings) and new format (array of objects)
    let sizes = product.sizes || [];
    if (sizes.length > 0 && typeof sizes[0] === 'string') {
      // Convert old format to new format
      sizes = sizes.map(size => ({ 
        size, 
        price: product.price, 
        discountPrice: product.discountPrice, 
        stock: product.stock || 0 
      }));
    }
    
    // Handle colors - separate general images from color-specific images
    let colors = product.colors || [];
    let generalImages = product.images || [];
    
    if (colors.length > 0 && typeof colors[0] === 'string') {
      // Old format - convert to new format
      colors = colors.map(color => ({ color, images: [] }));
    } else if (colors.length > 0 && colors[0].images) {
      // New format with color-specific images - filter out color images from general images
      const colorImageUrls = colors.flatMap(c => c.images || []).map(img => 
        img.startsWith('http') ? img : getImageUrl(img)
      );
      generalImages = generalImages.filter(img => {
        const imgUrl = getImageUrl(img);
        return !colorImageUrls.includes(imgUrl);
      });
    }
    
    setProductForm({
      name: product.name,
      description: product.description,
      price: product.price,
      discountPrice: product.discountPrice || '',
      category: product.category,
      subcategory: product.subcategory,
      images: generalImages,
      sizes: sizes,
      colors: colors,
      getPrintName: product.getPrintName || '',
      isTrending: product.isTrending || false,
      pricingByCountry: product.pricingByCountry || [],
      alsoInCategories: product.alsoInCategories || []
    });
    setShowProductForm(true);
  };

  const handleDeleteProduct = async (productId) => {
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      await api.delete(`/api/admin/products/${productId}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      toast.success('Product deleted successfully');
      // Refresh both product lists so changes are visible in all tabs
      fetchProducts();
      fetchAllProducts();
    } catch (error) {
      toast.error('Error deleting product');
    }
  };

  const handleToggleTrending = async (productId, isTrending) => {
    try {
      await api.put(
        `/api/admin/products/${productId}`,
        { isTrending },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success(isTrending ? 'Product marked as trending' : 'Product removed from trending');
      fetchProducts();
    } catch (error) {
      toast.error('Error updating trending status');
    }
  };

  // Notes Management
  const fetchNotes = async () => {
    try {
      const res = await api.get('/api/admin/settings/notes', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      // Ensure notes is always a string
      const notesValue = (res.data.notes !== null && res.data.notes !== undefined) ? String(res.data.notes) : '';
      setNotes(notesValue);
      setOriginalNotes(notesValue);
      setIsEditingNotes(false);
    } catch (error) {
      console.error('Error fetching notes:', error);
      toast.error('Error loading notes');
    }
  };

  const saveNotes = async () => {
    try {
      // Ensure notes is always a string, even if empty
      const notesToSave = notes !== null && notes !== undefined ? String(notes) : '';
      
      await api.post(
        '/api/admin/settings/notes',
        { notes: notesToSave },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      setOriginalNotes(notesToSave);
      setNotes(notesToSave);
      setIsEditingNotes(false);
      toast.success('Notes saved successfully!');
    } catch (error) {
      console.error('Error saving notes:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error || 'Error saving notes';
      toast.error(errorMessage);
    }
  };

  const handleEditNotes = () => {
    setIsEditingNotes(true);
  };

  const handleCancelNotes = () => {
    setNotes(originalNotes);
    setIsEditingNotes(false);
  };

  // COD Charges Management
  const fetchCodCharges = async () => {
    try {
      const res = await api.get('/api/admin/settings/cod-charges', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      const charges = parseFloat(res.data.codCharges) || 0;
      setCodCharges(charges);
      setOriginalCodCharges(charges);
      setIsEditingCodCharges(false);
    } catch (error) {
      console.error('Error fetching COD charges:', error);
      toast.error('Error loading COD charges');
    }
  };

  const saveCodCharges = async () => {
    try {
      const chargesToSave = parseFloat(codCharges) || 0;
      
      if (chargesToSave < 0) {
        toast.error('COD charges cannot be negative');
        return;
      }
      
      await api.post(
        '/api/admin/settings/cod-charges',
        { codCharges: chargesToSave },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      setOriginalCodCharges(chargesToSave);
      setCodCharges(chargesToSave);
      setIsEditingCodCharges(false);
      toast.success('COD charges saved successfully!');
    } catch (error) {
      console.error('Error saving COD charges:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error || 'Error saving COD charges';
      toast.error(errorMessage);
    }
  };

  const handleEditCodCharges = () => {
    setIsEditingCodCharges(true);
  };

  const handleCancelCodCharges = () => {
    setCodCharges(originalCodCharges);
    setIsEditingCodCharges(false);
  };

  // Geolocation currency mode: storefront shows only the visitor's detected country
  const fetchGeoCurrencySetting = async () => {
    try {
      const res = await api.get('/api/admin/settings/geo-currency', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setGeoCurrencyEnabled(res.data.enabled === true);
      setGeoCurrencyPreview(res.data.preview || null);
    } catch (error) {
      console.error('Error loading geolocation setting:', error);
    }
  };

  const handleToggleGeoCurrency = async () => {
    const newValue = !geoCurrencyEnabled;
    try {
      await api.post(
        '/api/admin/settings/geo-currency',
        { enabled: newValue },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      setGeoCurrencyEnabled(newValue);
      toast.success(newValue
        ? "Geolocation on: shoppers see their own country's currency"
        : 'Geolocation off: shoppers choose from the countries below');
    } catch (error) {
      console.error('Error saving geolocation setting:', error);
      toast.error('Error updating geolocation setting');
    }
  };

  // Country Currency Management
  const fetchCountryCurrencies = async () => {
    try {
      const res = await api.get('/api/admin/country-currencies', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setCountryCurrencies(res.data || []);
    } catch (error) {
      console.error('Error fetching country currencies:', error);
      toast.error('Error loading country currencies');
    }
  };

  const handleCreateCountryCurrency = () => {
    setCountryCurrencyForm({
      country: '',
      countryCode: '',
      currency: '',
      currencySymbol: '',
      isActive: true,
      order: 0,
      priceAdjustment: 0,
      paymentMethods: null
    });
    setEditingCountryCurrency(null);
    setShowCountryCurrencyForm(true);
  };

  const handleEditCountryCurrency = (countryCurrency) => {
    setCountryCurrencyForm({
      country: countryCurrency.country || '',
      countryCode: countryCurrency.countryCode || '',
      currency: countryCurrency.currency || '',
      currencySymbol: countryCurrency.currencySymbol || '',
      isActive: countryCurrency.isActive !== undefined ? countryCurrency.isActive : true,
      order: countryCurrency.order || 0,
      priceAdjustment: countryCurrency.priceAdjustment || 0,
      paymentMethods: countryCurrency.paymentMethods
        ? { ...countryCurrency.paymentMethods }
        : getDefaultPaymentMethods(countryCurrency)
    });
    setEditingCountryCurrency(countryCurrency);
    setShowCountryCurrencyForm(true);
  };

  const handleSaveCountryCurrency = async () => {
    try {
      if (!countryCurrencyForm.country || !countryCurrencyForm.countryCode || !countryCurrencyForm.currency || !countryCurrencyForm.currencySymbol) {
        toast.error('Please fill in all required fields');
        return;
      }

      const countryCurrencyData = {
        country: countryCurrencyForm.country.trim(),
        countryCode: countryCurrencyForm.countryCode.trim().toUpperCase(),
        currency: countryCurrencyForm.currency.trim().toUpperCase(),
        currencySymbol: countryCurrencyForm.currencySymbol.trim(),
        isActive: countryCurrencyForm.isActive,
        order: parseInt(countryCurrencyForm.order) || 0,
        priceAdjustment: parseFloat(countryCurrencyForm.priceAdjustment) || 0,
        paymentMethods: countryCurrencyForm.paymentMethods || getDefaultPaymentMethods(countryCurrencyForm)
      };

      if (!Object.values(countryCurrencyData.paymentMethods).some(Boolean)) {
        toast.error('Enable at least one payment method, or shoppers from this country cannot check out');
        return;
      }

      if (editingCountryCurrency) {
        await api.put(
          `/api/admin/country-currencies/${editingCountryCurrency._id}`,
          countryCurrencyData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        toast.success('Country Currency updated successfully!');
      } else {
        await api.post(
          '/api/admin/country-currencies',
          countryCurrencyData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        toast.success('Country Currency created successfully!');
      }

      setShowCountryCurrencyForm(false);
      setEditingCountryCurrency(null);
      fetchCountryCurrencies();
    } catch (error) {
      console.error('Error saving country currency:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error || 'Error saving country currency';
      toast.error(errorMessage);
    }
  };

  const handleDeleteCountryCurrency = async (id) => {
    if (!window.confirm('Are you sure you want to delete this country currency?')) {
      return;
    }

    try {
      await api.delete(`/api/admin/country-currencies/${id}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      toast.success('Country Currency deleted successfully!');
      fetchCountryCurrencies();
    } catch (error) {
      console.error('Error deleting country currency:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error || 'Error deleting country currency';
      toast.error(errorMessage);
    }
  };

  const handleToggleCountryCurrency = async (countryCurrency) => {
    try {
      const updatedData = {
        ...countryCurrency,
        isActive: !countryCurrency.isActive
      };
      
      await api.put(
        `/api/admin/country-currencies/${countryCurrency._id}`,
        {
          country: updatedData.country,
          countryCode: updatedData.countryCode,
          currency: updatedData.currency,
          currencySymbol: updatedData.currencySymbol,
          isActive: updatedData.isActive,
          order: updatedData.order || 0,
          priceAdjustment: updatedData.priceAdjustment || 0
        },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
          }
        }
      );
      toast.success(`Country Currency ${updatedData.isActive ? 'enabled' : 'disabled'} successfully!`);
      fetchCountryCurrencies();
    } catch (error) {
      console.error('Error toggling country currency:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error || 'Error updating country currency';
      toast.error(errorMessage);
    }
  };

  // Switch one payment method on/off for a country straight from the table
  const handleTogglePaymentMethod = async (countryCurrency, methodKey) => {
    const current = countryCurrency.paymentMethods || getDefaultPaymentMethods(countryCurrency);
    const next = { ...current, [methodKey]: !current[methodKey] };
    const label = PAYMENT_METHOD_OPTIONS.find(m => m.key === methodKey)?.label || methodKey;

    if (!Object.values(next).some(Boolean)) {
      toast.error(`${countryCurrency.country} needs at least one payment method`);
      return;
    }

    setSavingPaymentMethod(`${countryCurrency._id}:${methodKey}`);
    // Optimistic update so the pill flips right away
    setCountryCurrencies(prev => prev.map(cc =>
      cc._id === countryCurrency._id ? { ...cc, paymentMethods: next } : cc
    ));
    try {
      await api.put(
        `/api/admin/country-currencies/${countryCurrency._id}`,
        { paymentMethods: next },
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      toast.success(`${label} ${next[methodKey] ? 'enabled' : 'disabled'} for ${countryCurrency.country}`);
    } catch (error) {
      console.error('Error updating payment methods:', error);
      setCountryCurrencies(prev => prev.map(cc =>
        cc._id === countryCurrency._id ? { ...cc, paymentMethods: current } : cc
      ));
      toast.error(error.response?.data?.message || 'Error updating payment methods');
    } finally {
      setSavingPaymentMethod(null);
    }
  };

  const initializeDefaultCountries = async () => {
    // Default countries from navbar currency selector
    const defaultCountries = [
      { country: 'United States', countryCode: 'US', currency: 'USD', currencySymbol: '$', order: 1 },
      { country: 'United Kingdom', countryCode: 'GB', currency: 'GBP', currencySymbol: '£', order: 2 },
      { country: 'Canada', countryCode: 'CA', currency: 'CAD', currencySymbol: 'C$', order: 3 },
      { country: 'Europe', countryCode: 'EU', currency: 'EUR', currencySymbol: '€', order: 4 },
      { country: 'India', countryCode: 'IN', currency: 'INR', currencySymbol: '₹', order: 5 }
    ];

    try {
      // Check which countries already exist
      const existingCurrencies = countryCurrencies.map(cc => cc.currency.toUpperCase());
      
      // Create missing countries
      for (const defaultCountry of defaultCountries) {
        if (!existingCurrencies.includes(defaultCountry.currency.toUpperCase())) {
          try {
            await api.post(
              '/api/admin/country-currencies',
              {
                ...defaultCountry,
                isActive: true
              },
              {
                headers: {
                  Authorization: `Bearer ${localStorage.getItem('token')}`
                }
              }
            );
          } catch (error) {
            // If country already exists (race condition), ignore
            if (error.response?.status !== 400 && error.response?.status !== 409) {
              console.error(`Error creating ${defaultCountry.country}:`, error);
            }
          }
        }
      }
      
      // Refresh the list
      fetchCountryCurrencies();
    } catch (error) {
      console.error('Error initializing default countries:', error);
    }
  };

  // Offers Management
  const fetchOffers = async () => {
    try {
      const res = await api.get('/api/admin/offers', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      setOffers(res.data || []);
    } catch (error) {
      console.error('Error fetching offers:', error);
      toast.error('Error loading offers');
    }
  };

  const handleCreateOffer = () => {
    setOfferForm({
      code: '',
      offerType: 'coupon',
      discount: '',
      discountType: 'percentage',
      description: '',
      couponDisplayText: '',
      isActive: true,
      showOnHomePage: true,
      category: '',
      subcategories: [],
      products: [],
      bundlePrice: '',
      bundleQuantity: '',
      bundleDisplayText: '',
      pricingByCountry: [],
      discountByCountry: []
    });
    setSelectedCategoryForOffer('');
    setSelectedSubcategoriesForOffer([]);
    setSelectedProductsForOffer([]);
    setEditingOffer(null);
    setShowOfferForm(true);
  };

  const handleEditOffer = async (offer) => {
    try {
      const offerType = offer.offerType || 'coupon';
      
      setOfferForm({
        code: offer.code || '',
        offerType: offerType,
        discount: offer.discount !== undefined ? offer.discount : '',
        discountType: offer.discountType || 'percentage',
        description: offer.description || '',
        couponDisplayText: offer.couponDisplayText || '',
        isActive: offer.isActive !== undefined ? offer.isActive : true,
        showOnHomePage: offer.showOnHomePage !== undefined ? offer.showOnHomePage : (offerType === 'coupon'),
        category: offer.category || '',
        subcategories: offer.subcategories || [],
        products: offer.products ? (Array.isArray(offer.products) ? offer.products.map(p => p._id || p) : []) : [],
        bundlePrice: offer.bundlePrice !== undefined ? offer.bundlePrice : '',
        bundleQuantity: offer.bundleQuantity !== undefined ? offer.bundleQuantity : '',
        bundleDisplayText: offer.bundleDisplayText || '',
        carouselId: offer.carouselId ? (offer.carouselId._id || offer.carouselId) : '',
        carouselDisplayText: offer.carouselDisplayText || '',
        pricingByCountry: offer.pricingByCountry || [],
        discountByCountry: offer.discountByCountry || []
      });
      
      // Only handle bundle-specific setup if it's a bundle offer
      if (offerType === 'bundle') {
        const category = offer.category || '';
        const subcategories = offer.subcategories || [];
        setSelectedCategoryForOffer(category);
        setSelectedSubcategoriesForOffer(subcategories);
        
        // Ensure products are loaded before auto-selecting
        if (allProducts.length === 0) {
          await fetchAllProducts();
        }
        
        // Auto-select products from subcategories when editing (will be handled by useEffect)
        setSelectedProductsForOffer([]); // Reset first, useEffect will populate
      } else if (offerType === 'carousel') {
        // For carousel offers, products will be auto-populated by the useEffect
        // Just ensure carousel items are loaded
        if (carouselItems.length === 0) {
          fetchCarouselItems();
        }
      } else {
        // Reset bundle-related state for coupon offers
        setSelectedCategoryForOffer('');
        setSelectedSubcategoriesForOffer([]);
        setSelectedProductsForOffer([]);
      }
      
      setEditingOffer(offer);
      setShowOfferForm(true);
      
      // Scroll to form after a brief delay to ensure it's rendered
      setTimeout(() => {
        const formSection = document.querySelector('.offer-form-section');
        if (formSection) {
          formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    } catch (error) {
      console.error('Error setting up edit offer:', error);
      toast.error('Error loading offer for editing');
    }
  };

  const handleSaveOffer = async () => {
    try {
      if (!offerForm.code) {
        toast.error('Please enter an offer code');
        return;
      }

      // Validate coupon offer
      if (offerForm.offerType === 'coupon') {
        if (!offerForm.discount) {
          toast.error('Please enter a discount value');
          return;
        }
        if (offerForm.discountType === 'percentage' && (offerForm.discount < 0 || offerForm.discount > 100)) {
          toast.error('Percentage discount must be between 0 and 100');
          return;
        }
        if (offerForm.discountType === 'fixed' && offerForm.discount < 0) {
          toast.error('Fixed discount cannot be negative');
          return;
        }
      }

      // Validate bundle offer
      if (offerForm.offerType === 'bundle') {
        if (selectedSubcategoriesForOffer.length === 0) {
          toast.error('Please select at least one subcategory from Men or Women categories for the bundle');
          return;
        }
        if (!offerForm.bundleQuantity || offerForm.bundleQuantity < 1) {
          toast.error('Please enter the number of products required for the bundle (minimum 1)');
          return;
        }
        if (!offerForm.bundlePrice || offerForm.bundlePrice < 0) {
          toast.error('Please enter a valid bundle price');
          return;
        }
        if (selectedProductsForOffer.length === 0) {
          toast.error('No products found in selected subcategories. Please add products first.');
          return;
        }
        if (parseInt(offerForm.bundleQuantity) > selectedProductsForOffer.length) {
          toast.error(`Bundle quantity (${offerForm.bundleQuantity}) cannot be greater than available products (${selectedProductsForOffer.length})`);
          return;
        }
      }

      // Validate carousel offer
      if (offerForm.offerType === 'carousel') {
        if (!offerForm.carouselId) {
          toast.error('Please select a carousel');
          return;
        }
        if (!offerForm.bundleQuantity || offerForm.bundleQuantity < 1) {
          toast.error('Please enter the number of products required for the offer (minimum 1)');
          return;
        }
        if (!offerForm.bundlePrice || offerForm.bundlePrice < 0) {
          toast.error('Please enter a valid offer price');
          return;
        }
        if (selectedProductsForOffer.length === 0) {
          toast.error('No products found in selected carousel. Please add products to the carousel first.');
          return;
        }
        if (parseInt(offerForm.bundleQuantity) > selectedProductsForOffer.length) {
          toast.error(`Offer quantity (${offerForm.bundleQuantity}) cannot be greater than available products (${selectedProductsForOffer.length})`);
          return;
        }
      }

      const offerData = {
        ...offerForm,
        category: offerForm.offerType === 'bundle' ? (selectedCategoryForOffer || undefined) : undefined,
        subcategories: offerForm.offerType === 'bundle' ? selectedSubcategoriesForOffer : undefined,
        products: (offerForm.offerType === 'bundle' || offerForm.offerType === 'carousel') ? selectedProductsForOffer : undefined,
        bundlePrice: (offerForm.offerType === 'bundle' || offerForm.offerType === 'carousel') ? parseFloat(offerForm.bundlePrice) : undefined,
        bundleQuantity: (offerForm.offerType === 'bundle' || offerForm.offerType === 'carousel') ? parseInt(offerForm.bundleQuantity) : undefined,
        bundleDisplayText: offerForm.offerType === 'bundle' ? offerForm.bundleDisplayText : undefined,
        carouselId: offerForm.offerType === 'carousel' ? offerForm.carouselId : undefined,
        carouselDisplayText: offerForm.offerType === 'carousel' ? offerForm.carouselDisplayText : undefined,
        discount: offerForm.offerType === 'coupon' ? parseFloat(offerForm.discount) : undefined,
        pricingByCountry: (offerForm.offerType === 'bundle' || offerForm.offerType === 'carousel') && offerForm.pricingByCountry && offerForm.pricingByCountry.length > 0
          ? offerForm.pricingByCountry
              .filter(p => p.country && p.currency && p.bundlePrice && p.bundlePrice !== '' && !isNaN(parseFloat(p.bundlePrice)))
              .map(p => ({
                country: p.country,
                currency: p.currency,
                bundlePrice: parseFloat(p.bundlePrice)
              }))
          : (offerForm.offerType === 'bundle' || offerForm.offerType === 'carousel') ? [] : undefined,
        discountByCountry: offerForm.offerType === 'coupon' && offerForm.discountByCountry && offerForm.discountByCountry.length > 0
          ? offerForm.discountByCountry
              .filter(d => d.country && d.currency && d.discount && d.discount !== '' && !isNaN(parseFloat(d.discount)))
              .map(d => ({
                country: d.country,
                currency: d.currency,
                discount: parseFloat(d.discount),
                discountType: d.discountType || 'percentage'
              }))
          : offerForm.offerType === 'coupon' ? [] : undefined
      };

      if (editingOffer) {
        await api.put(
          `/api/admin/offers/${editingOffer._id}`,
          offerData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        toast.success('Offer updated successfully!');
      } else {
        await api.post(
          '/api/admin/offers',
          offerData,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('token')}`
            }
          }
        );
        toast.success('Offer created successfully!');
      }

      setShowOfferForm(false);
      setEditingOffer(null);
      fetchOffers();
    } catch (error) {
      console.error('Error saving offer:', error);
      const errorMessage = error.response?.data?.message || 'Error saving offer';
      toast.error(errorMessage);
    }
  };

  const handleDeleteOffer = async (offerId) => {
    if (!window.confirm('Are you sure you want to delete this offer?')) {
      return;
    }

    try {
      await api.delete(`/api/admin/offers/${offerId}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      toast.success('Offer deleted successfully!');
      fetchOffers();
    } catch (error) {
      console.error('Error deleting offer:', error);
      toast.error('Error deleting offer');
    }
  };

  // Helper function to normalize image URLs for comparison
  const normalizeImageUrl = (url) => {
    if (!url) return '';
    
    // Handle objects (e.g., carousel items with imageUrl property)
    let imageUrl = url;
    if (typeof url === 'object') {
      imageUrl = url.imageUrl || url.url || url;
    }
    
    // Convert to string
    imageUrl = String(imageUrl);
    
    // Get the full URL using getImageUrl to ensure consistent format
    const fullUrl = getImageUrl(imageUrl);
    if (!fullUrl) return '';
    
    // Remove query parameters and fragments, convert to lowercase
    // Also remove protocol and www for more robust comparison
    let normalized = fullUrl.split('?')[0].split('#')[0].toLowerCase();
    // Remove http:// or https://
    normalized = normalized.replace(/^https?:\/\//, '');
    // Remove www.
    normalized = normalized.replace(/^www\./, '');
    return normalized;
  };

  // Filter uploaded images to only show carousel and logo images (exclude product images)
  // Also show images that are not used in products (so they can be selected for carousel)
  const filteredUploadedImages = useMemo(() => {
    if (!uploadedImages || uploadedImages.length === 0) return [];
    
    // Get all product images to exclude them
    const productImageUrls = new Set();
    products.forEach(product => {
      if (product.images && Array.isArray(product.images)) {
        product.images.forEach(img => {
          const imgUrl = typeof img === 'string' ? img : (img.url || img);
          if (imgUrl) {
            productImageUrls.add(normalizeImageUrl(imgUrl));
          }
        });
      }
      // Also check color-specific images
      if (product.colors && Array.isArray(product.colors)) {
        product.colors.forEach(colorItem => {
          if (typeof colorItem === 'object' && colorItem.images && Array.isArray(colorItem.images)) {
            colorItem.images.forEach(img => {
              const imgUrl = typeof img === 'string' ? img : (img.url || img);
              if (imgUrl) {
                productImageUrls.add(normalizeImageUrl(imgUrl));
              }
            });
          }
        });
      }
    });
    
    // Filter: Show all images that are NOT product images
    // This includes: carousel images, logo, and newly uploaded images (not yet used in products)
    return uploadedImages.filter(image => {
      const imageUrl = image.url || image;
      const normalizedImageUrl = normalizeImageUrl(imageUrl);
      
      // Exclude if it's a product image, include everything else
      return !productImageUrls.has(normalizedImageUrl);
    });
  }, [uploadedImages, products]);

  // ---------- Dashboard analytics: period filter ----------
  const ANALYTICS_PERIODS = [
    { key: 'today', label: 'Today', statsKey: 'today', prevLabel: 'yesterday' },
    { key: '7d', label: '7 days', statsKey: 'last7Days', prevLabel: 'previous 7 days' },
    { key: '30d', label: '30 days', statsKey: 'last30Days', prevLabel: 'previous 30 days' },
    { key: 'all', label: 'All time', statsKey: 'allTime', prevLabel: null }
  ];
  const [analyticsPeriod, setAnalyticsPeriod] = useState(() => {
    try { return localStorage.getItem('adminAnalyticsPeriod') || '7d'; } catch { return '7d'; }
  });
  const [hoveredBar, setHoveredBar] = useState(null);

  useEffect(() => {
    try { localStorage.setItem('adminAnalyticsPeriod', analyticsPeriod); } catch { /* ignore */ }
    setHoveredBar(null);
  }, [analyticsPeriod]);

  // Same rule the backend uses: paid card/UPI orders + non-cancelled COD orders
  const orderRevenue = (o) => {
    if ((o.paymentMethod === 'card' || o.paymentMethod === 'upi') && o.paymentStatus === 'completed') {
      return Number(o.paidAmount || o.totalAmount) || 0;
    }
    if (o.paymentMethod === 'cod' && o.orderStatus !== 'cancelled') return Number(o.totalAmount) || 0;
    return 0;
  };

  const dash = useMemo(() => {
    const DAY = 86400000;
    const now = Date.now();
    const todayUtc = new Date(); todayUtc.setUTCHours(0, 0, 0, 0);
    const t0 = todayUtc.getTime();
    const ts = (o) => new Date(o.createdAt || 0).getTime();

    let start = null; let prevStart = null; let prevEnd = null;
    if (analyticsPeriod === 'today') { start = t0; prevStart = t0 - DAY; prevEnd = t0; }
    if (analyticsPeriod === '7d') { start = t0 - 7 * DAY; prevStart = start - 7 * DAY; prevEnd = start; }
    if (analyticsPeriod === '30d') { start = t0 - 30 * DAY; prevStart = start - 30 * DAY; prevEnd = start; }

    const inPeriod = orders.filter(o => start === null || ts(o) >= start);
    const inPrev = prevStart === null ? [] : orders.filter(o => ts(o) >= prevStart && ts(o) < prevEnd);

    const summarize = (list) => {
      let revenue = 0; let online = 0; let cod = 0;
      list.forEach(o => {
        const r = orderRevenue(o);
        revenue += r;
        if (o.paymentMethod === 'cod') cod += r; else online += r;
      });
      return { revenue, online, cod, orders: list.length, aov: list.length ? revenue / list.length : 0 };
    };
    const cur = summarize(inPeriod);
    const prev = prevStart === null ? null : summarize(inPrev);

    // Awaiting payment / cancelled / items
    const awaiting = inPeriod.filter(o => o.paymentMethod !== 'cod' && o.paymentStatus !== 'completed' && o.orderStatus !== 'cancelled');
    const awaitingValue = awaiting.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
    const live = inPeriod.filter(o => o.orderStatus !== 'cancelled');
    const itemsSold = live.reduce((s, o) => s + (o.items || []).reduce((n, i) => n + (Number(i.quantity) || 0), 0), 0);

    // Status + payment method breakdown
    const statusCounts = {};
    ['checkout', 'pending', 'processing', 'shipped', 'delivered', 'cancelled'].forEach(st => { statusCounts[st] = 0; });
    inPeriod.forEach(o => { const st = getDisplayStatus(o); if (statusCounts[st] !== undefined) statusCounts[st]++; });
    const methods = {};
    inPeriod.forEach(o => {
      const m = o.paymentMethod || 'other';
      methods[m] = methods[m] || { count: 0, revenue: 0 };
      methods[m].count++;
      methods[m].revenue += orderRevenue(o);
    });

    // Top products by units (non-cancelled)
    const prod = {};
    live.forEach(o => (o.items || []).forEach(i => {
      const p = i.product && typeof i.product === 'object' ? i.product : null;
      const id = p?._id || i.product || i.name;
      if (!id) return;
      prod[id] = prod[id] || { name: i.name || p?.name || 'Unknown product', image: i.selectedImage || p?.images?.[0], units: 0, sales: 0 };
      prod[id].units += Number(i.quantity) || 0;
      prod[id].sales += (Number(i.price) || 0) * (Number(i.quantity) || 0);
    }));
    const topProducts = Object.values(prod).sort((a, b) => b.units - a.units || b.sales - a.sales).slice(0, 5);

    // Chart buckets
    const buckets = [];
    const fmtDay = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    if (analyticsPeriod === 'today') {
      for (let h = 0; h < 24; h++) {
        const s = t0 + h * 3600000;
        buckets.push({ start: s, end: s + 3600000, label: new Date(s).toLocaleTimeString([], { hour: 'numeric' }), short: h % 6 === 0 });
      }
    } else if (analyticsPeriod === '7d' || analyticsPeriod === '30d') {
      const days = analyticsPeriod === '7d' ? 8 : 31; // start .. today inclusive, matching the backend window
      for (let d = 0; d < days; d++) {
        const s = start + d * DAY;
        const date = new Date(s);
        buckets.push({
          start: s, end: s + DAY,
          label: analyticsPeriod === '7d' ? date.toLocaleDateString(undefined, { weekday: 'short' }) : fmtDay(date),
          full: fmtDay(date),
          short: analyticsPeriod === '7d' || d % 5 === 0 || d === days - 1
        });
      }
    } else {
      const first = orders.length ? Math.min(...orders.map(ts)) : now;
      const firstMonth = new Date(Math.max(first, now - 730 * DAY));
      let y = firstMonth.getUTCFullYear(); let m = firstMonth.getUTCMonth();
      const endY = new Date(now).getUTCFullYear(); const endM = new Date(now).getUTCMonth();
      while (y < endY || (y === endY && m <= endM)) {
        const s = Date.UTC(y, m, 1);
        const e = Date.UTC(m === 11 ? y + 1 : y, (m + 1) % 12, 1);
        const label = new Date(s).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' });
        buckets.push({ start: s, end: e, label, full: new Date(s).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }), short: true });
        m++; if (m > 11) { m = 0; y++; }
      }
      if (buckets.length > 12) buckets.forEach((b, i) => { b.short = i % Math.ceil(buckets.length / 8) === 0 || i === buckets.length - 1; });
    }
    buckets.forEach(b => {
      const list = orders.filter(o => ts(o) >= b.start && ts(o) < b.end);
      b.orders = list.length;
      b.revenue = list.reduce((s, o) => s + orderRevenue(o), 0);
    });

    const recent = [...inPeriod].sort((a, b) => ts(b) - ts(a)).slice(0, 5);

    return { cur, prev, awaiting: awaiting.length, awaitingValue, cancelled: statusCounts.cancelled, itemsSold, statusCounts, methods, topProducts, buckets, recent };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, analyticsPeriod]);

  const niceCeil = (v) => {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  };

  const renderDelta = (cur, prev, label) => {
    if (prev === null || prev === undefined) return null;
    if (prev === 0 && cur === 0) return <span className="an-delta flat">No change vs {label}</span>;
    if (prev === 0) return <span className="an-delta up"><FiTrendingUp /> New vs {label}</span>;
    const pct = ((cur - prev) / prev) * 100;
    const dir = Math.abs(pct) < 0.5 ? 'flat' : pct > 0 ? 'up' : 'down';
    return (
      <span className={`an-delta ${dir}`}>
        {dir === 'up' ? <FiTrendingUp /> : dir === 'down' ? <FiTrendingDown /> : null}
        {dir === 'flat' ? 'Same as' : `${pct > 0 ? '+' : ''}${Math.round(pct)}% vs`} {label}
      </span>
    );
  };

  // ---------- Country drill-down: opens its own page ----------
  const openCountryDrawer = (country) => {
    if (!country?.countryCode || !/^[A-Za-z]{2}$/.test(country.countryCode)) {
      toast.info('No location details for this entry');
      return;
    }
    navigate(`/admin/country/${country.countryCode.toUpperCase()}?name=${encodeURIComponent(country.country || '')}`);
  };

  // ---------- Categories tab ----------
  const [catSelectedId, setCatSelectedId] = useState(null);
  const [subSearch, setSubSearch] = useState('');
  const [subDrafts, setSubDrafts] = useState({});

  const selectedCat = categories.find(c => c._id === catSelectedId) || categories[0] || null;

  const selectedCatId = selectedCat?._id;
  useEffect(() => {
    if (selectedCatId) {
      setNewSubcategory(prev => (prev.categoryId === selectedCatId ? prev : { ...prev, categoryId: selectedCatId }));
    }
  }, [selectedCatId]);

  const subProductCounts = useMemo(() => {
    const counts = {};
    const bump = (cat, sub) => { if (cat && sub) counts[`${cat}|${sub}`] = (counts[`${cat}|${sub}`] || 0) + 1; };
    products.forEach(p => {
      bump(p.category, p.subcategory);
      (p.alsoInCategories || []).forEach(a => bump(a.category, a.subcategory));
    });
    return counts;
  }, [products]);

  const getSubProductCount = (cat, sub) =>
    subProductCounts[`${cat.name}|${sub.slug}`] ?? subProductCounts[`${cat.name}|${sub.name}`] ?? 0;

  const parseColorList = (str) => (str || '').split(',').map(c => c.trim()).filter(Boolean);

  const commitSubName = (cat, sub) => {
    const draft = subDrafts[sub._id];
    if (draft === undefined) return;
    setSubDrafts(prev => { const n = { ...prev }; delete n[sub._id]; return n; });
    const next = draft.trim();
    if (!next) { toast.error('Subcategory name cannot be empty'); return; }
    if (next !== sub.name) handleUpdateSubcategory(cat._id, sub._id, { name: next });
  };

  const removeSubColor = (cat, sub, color) =>
    handleUpdateSubcategory(cat._id, sub._id, { colors: (sub.colors || []).filter(c => c !== color) });

  const openColorPickerFor = (cat, sub) => {
    setEditingSubcategoryColors(sub
      ? { categoryId: cat._id, subcategoryId: sub._id, colors: (sub.colors || []).join(', ') }
      : null);
    setColorSearchTerm('');
    setShowColorPicker(true);
  };

  // ---------- Orders tab: stats, filters, export ----------
  const ORDERS_PAGE_SIZE = 25;
  const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState('all');
  const [orderDateFilter, setOrderDateFilter] = useState('all');
  const [orderSort, setOrderSort] = useState('newest');
  const [orderVisibleCount, setOrderVisibleCount] = useState(ORDERS_PAGE_SIZE);
  const [expandedOrders, setExpandedOrders] = useState(() => new Set());

  const getOrderCurrencyCode = (order) =>
    order.currency || (order.shippingAddress?.country ? getCurrencyForCountry(order.shippingAddress.country) : 'INR');

  const getOrderItemName = (item) =>
    item.name || (item.product && typeof item.product === 'object' ? item.product.name : null) || 'Unknown product';

  const getOrderItemImage = (item) => {
    const p = item.product && typeof item.product === 'object' ? item.product : null;
    return item.selectedImage || p?.images?.[0] || null;
  };

  const getOrderAddress = (addr) => {
    if (!addr) return null;
    const isNew = ['firstName', 'lastName', 'streetAddress', 'townCity', 'postcode'].some(k => addr[k] !== undefined);
    const name = isNew ? [addr.firstName, addr.lastName].filter(Boolean).join(' ') : addr.name;
    const street = isNew ? addr.streetAddress : addr.address;
    const city = isNew ? addr.townCity : addr.city;
    const postcode = isNew ? addr.postcode : addr.pincode;
    const country = addr.country || (addr.state ? 'India' : '');
    return {
      name: name || '',
      phone: addr.phone || '',
      lines: [street, [city, addr.state, postcode].filter(Boolean).join(', '), country].filter(Boolean)
    };
  };

  const orderStats = useMemo(() => {
    const s = { all: orders.length, cod: 0, unpaid: 0, checkout: 0 };
    ORDER_STATUSES.forEach(st => { s[st] = 0; });
    orders.forEach(o => {
      const st = getDisplayStatus(o);
      if (s[st] !== undefined) s[st]++;
      if (o.paymentMethod === 'cod') s.cod++;
      if (o.paymentStatus !== 'completed' && o.orderStatus !== 'cancelled') s.unpaid++;
    });
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders]);

  useEffect(() => {
    setOrderVisibleCount(ORDERS_PAGE_SIZE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderSearch, orderStatusFilter, orderPaymentFilter, orderDateFilter, orderSort]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase().replace(/^#/, '');
    const now = Date.now();
    const day = 86400000;
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const minDate = {
      today: startOfToday.getTime(),
      '7d': now - 7 * day,
      '30d': now - 30 * day,
      '90d': now - 90 * day
    }[orderDateFilter];

    const list = orders.filter(o => {
      if (orderStatusFilter !== 'all' && getDisplayStatus(o) !== orderStatusFilter) return false;
      switch (orderPaymentFilter) {
        case 'paid': if (o.paymentStatus !== 'completed') return false; break;
        case 'pending': if (o.paymentStatus !== 'pending') return false; break;
        case 'not_started': if (!isCheckoutOrder(o) || getCheckoutReason(o).key !== 'not_started') return false; break;
        case 'cancelled': if (o.paymentStatus !== 'cancelled') return false; break;
        case 'failed': if (o.paymentStatus !== 'failed') return false; break;
        case 'cod': if (o.paymentMethod !== 'cod') return false; break;
        case 'online': if (o.paymentMethod === 'cod') return false; break;
        default: break;
      }
      if (minDate && new Date(o.createdAt || 0).getTime() < minDate) return false;
      if (q) {
        const addr = getOrderAddress(o.shippingAddress);
        const hay = [
          o._id, o.user?.name, o.user?.email, o.couponCode, o.paymentId,
          addr?.name, addr?.phone, ...(addr?.lines || []),
          ...(o.items || []).flatMap(i => [getOrderItemName(i), i.product?.getPrintName, i.color, i.size])
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const date = (o) => new Date(o.createdAt || 0).getTime();
    const sorters = {
      newest: (a, b) => date(b) - date(a),
      oldest: (a, b) => date(a) - date(b),
      amountDesc: (a, b) => (b.totalAmount || 0) - (a.totalAmount || 0),
      amountAsc: (a, b) => (a.totalAmount || 0) - (b.totalAmount || 0)
    };
    return [...list].sort(sorters[orderSort] || sorters.newest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, orderSearch, orderStatusFilter, orderPaymentFilter, orderDateFilter, orderSort]);

  const orderFiltersActive = orderSearch || orderStatusFilter !== 'all' || orderPaymentFilter !== 'all' || orderDateFilter !== 'all';
  const resetOrderFilters = () => {
    setOrderSearch('');
    setOrderStatusFilter('all');
    setOrderPaymentFilter('all');
    setOrderDateFilter('all');
  };

  const toggleOrderExpanded = (id) => setExpandedOrders(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const handleOrderStatusChange = (order, status) => {
    if (status === order.orderStatus) return;
    if (status === 'cancelled' &&
        !window.confirm(`Cancel order #${order._id.slice(-8)}? The customer will see it as cancelled.`)) return;
    handleUpdateOrderStatus(order._id, status);
  };

  const copyText = (text, label = 'Copied') => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(label),
      () => toast.error('Could not copy')
    );
  };

  const exportOrdersCsv = () => {
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Order ID', 'Date', 'Customer', 'Email', 'Phone', 'Items', 'GetPrint names', 'Total', 'Currency',
      'Payment method', 'Payment status', 'Order status', 'Checkout reason', 'Coupon', 'Address'];
    const rows = filteredOrders.map(o => {
      const addr = getOrderAddress(o.shippingAddress);
      return [
        o._id,
        o.createdAt ? new Date(o.createdAt).toISOString() : '',
        o.user?.name || addr?.name || '',
        o.user?.email || '',
        addr?.phone || '',
        (o.items || []).map(i => `${getOrderItemName(i)} x${i.quantity}${i.size ? ` (${i.size}` : ''}${i.color ? `${i.size ? ', ' : ' ('}${i.color}` : ''}${i.size || i.color ? ')' : ''}`).join('; '),
        [...new Set((o.items || []).map(i => i.product?.getPrintName).filter(Boolean))].join('; '),
        o.totalAmount,
        getOrderCurrencyCode(o),
        o.paymentMethod,
        o.paymentStatus,
        getDisplayStatus(o),
        isCheckoutOrder(o) ? `${getCheckoutReason(o).label}: ${getCheckoutReason(o).detail}` : '',
        o.couponCode || '',
        addr ? [addr.name, ...addr.lines].filter(Boolean).join(', ') : ''
      ].map(esc).join(',');
    });
    const blob = new Blob(['﻿' + [header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredOrders.length} orders`);
  };

  // ---------- Reviews tab: stats, filters ----------
  const REVIEWS_PAGE_SIZE = 20;
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewStatusFilter, setReviewStatusFilter] = useState('all');
  const [reviewRatingFilter, setReviewRatingFilter] = useState('all');
  const [reviewSort, setReviewSort] = useState('newest');
  const [reviewVisibleCount, setReviewVisibleCount] = useState(REVIEWS_PAGE_SIZE);
  const [expandedReviews, setExpandedReviews] = useState(() => new Set());

  const isDemoReview = (r) => /@demo\.com$/i.test(r.user?.email || '');
  const getReviewStatus = (r) => (r.isDisabled === true ? 'hidden' : r.isApproved ? 'approved' : 'pending');

  const reviewStats = useMemo(() => {
    const s = { all: allReviews.length, pending: 0, approved: 0, hidden: 0, demo: 0, sum: 0, dist: [0, 0, 0, 0, 0] };
    allReviews.forEach(r => {
      s[getReviewStatus(r)]++;
      if (isDemoReview(r)) s.demo++;
      const rating = Math.min(5, Math.max(1, Math.round(r.rating || 0)));
      s.sum += r.rating || 0;
      s.dist[rating - 1]++;
    });
    s.avg = s.all ? s.sum / s.all : 0;
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allReviews]);

  useEffect(() => {
    setReviewVisibleCount(REVIEWS_PAGE_SIZE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewSearch, reviewStatusFilter, reviewRatingFilter, reviewSort]);

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    const list = allReviews.filter(r => {
      if (reviewStatusFilter === 'demo' ? !isDemoReview(r)
        : reviewStatusFilter !== 'all' && getReviewStatus(r) !== reviewStatusFilter) return false;
      if (reviewRatingFilter !== 'all' && Math.round(r.rating) !== Number(reviewRatingFilter)) return false;
      if (q) {
        const hay = [r.user?.name, r.user?.email, r.product?.name, r.comment].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const date = (r) => new Date(r.createdAt || 0).getTime();
    const sorters = {
      newest: (a, b) => date(b) - date(a),
      oldest: (a, b) => date(a) - date(b),
      highest: (a, b) => b.rating - a.rating || date(b) - date(a),
      lowest: (a, b) => a.rating - b.rating || date(b) - date(a),
      pendingFirst: (a, b) => (getReviewStatus(a) === 'pending' ? 0 : 1) - (getReviewStatus(b) === 'pending' ? 0 : 1) || date(b) - date(a)
    };
    return [...list].sort(sorters[reviewSort] || sorters.newest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allReviews, reviewSearch, reviewStatusFilter, reviewRatingFilter, reviewSort]);

  const reviewFiltersActive = reviewSearch || reviewStatusFilter !== 'all' || reviewRatingFilter !== 'all';
  const resetReviewFilters = () => {
    setReviewSearch('');
    setReviewStatusFilter('all');
    setReviewRatingFilter('all');
  };

  const formatRelativeDate = (d) => {
    if (!d) return '';
    const diff = Date.now() - new Date(d).getTime();
    const day = 86400000;
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < day) return `${Math.floor(diff / 3600000)}h ago`;
    if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
    return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const renderStars = (rating, size = 'sm') => (
    <span className={`rv-stars ${size}`} aria-label={`${rating} out of 5 stars`} title={`${rating} / 5`}>
      {[1, 2, 3, 4, 5].map(i => (
        <FiStar key={i} className={i <= Math.round(rating) ? 'on' : ''} aria-hidden="true" />
      ))}
    </span>
  );

  // ---------- Images tab: drag & drop, search, preview ----------
  const [imageDragOver, setImageDragOver] = useState(false);
  const [imageSearch, setImageSearch] = useState('');
  const [imageSort, setImageSort] = useState('newest');
  const [imageFilter, setImageFilter] = useState('all');
  const [previewImage, setPreviewImage] = useState(null);
  const [brokenImages, setBrokenImages] = useState(() => new Set());

  const markImageBroken = (key) =>
    setBrokenImages(prev => (prev.has(key) ? prev : new Set(prev).add(key)));

  const isCarouselReady = (img) => {
    if (!img?.width || !img?.height) return null; // unknown
    return Math.abs(img.width / img.height - 16 / 9) <= 0.05 && img.width >= 1200 && img.height >= 675;
  };

  const formatBytes = (b) => {
    if (!b && b !== 0) return '';
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
    return `${(b / 1024 / 1024).toFixed(1)} MB`;
  };

  const handleImageDrop = (e) => {
    e.preventDefault();
    setImageDragOver(false);
    if (uploading) return;
    const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
    if (files.length === 0) {
      toast.error('Please drop image files only');
      return;
    }
    handleImageUpload({ target: { files, value: '' } });
  };

  useEffect(() => {
    if (!previewImage) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setPreviewImage(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewImage]);

  const visibleLibraryImages = useMemo(() => {
    const q = imageSearch.trim().toLowerCase();
    let list = filteredUploadedImages.filter(img => {
      const name = (img.filename || img.url || String(img)).toLowerCase();
      if (q && !name.includes(q)) return false;
      if (imageFilter === 'carousel' && isCarouselReady(img) !== true) return false;
      return true;
    });
    const date = (i) => new Date(i.uploadDate || 0).getTime();
    const sorters = {
      newest: (a, b) => date(b) - date(a),
      oldest: (a, b) => date(a) - date(b),
      name: (a, b) => (a.filename || '').localeCompare(b.filename || ''),
      largest: (a, b) => (b.bytes || 0) - (a.bytes || 0)
    };
    return [...list].sort(sorters[imageSort] || sorters.newest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUploadedImages, imageSearch, imageSort, imageFilter]);

  // ---------- Products tab: search / filter / sort ----------
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [productSubcategoryFilter, setProductSubcategoryFilter] = useState('all');
  const [productQuickFilter, setProductQuickFilter] = useState('all');
  const [productSort, setProductSort] = useState('newest');
  const [productView, setProductView] = useState(() => {
    try { return localStorage.getItem('adminProductView') || 'grid'; } catch { return 'grid'; }
  });
  const [productVisibleCount, setProductVisibleCount] = useState(PRODUCTS_PAGE_SIZE);

  useEffect(() => {
    try { localStorage.setItem('adminProductView', productView); } catch { /* ignore */ }
  }, [productView]);

  useEffect(() => {
    setProductVisibleCount(PRODUCTS_PAGE_SIZE);
  }, [productSearch, productCategoryFilter, productSubcategoryFilter, productQuickFilter, productSort]);

  const getProductStock = (p) => {
    if (!Array.isArray(p.sizes) || p.sizes.length === 0 || typeof p.sizes[0] !== 'object') return null;
    return p.sizes.reduce((sum, s) => sum + (Number(s.stock) || 0), 0);
  };
  const getProductDiscountPct = (p) => {
    const price = Number(p.price);
    const dp = Number(p.discountPrice);
    return dp && price && dp < price ? Math.round((1 - dp / price) * 100) : 0;
  };
  const getProductImage = (p) =>
    p.images?.[0] || p.colors?.find(c => typeof c === 'object' && c.images?.length)?.images?.[0] || null;

  const productStats = useMemo(() => {
    const s = { all: products.length, trending: 0, onSale: 0, lowStock: 0, noImage: 0, inactive: 0 };
    products.forEach(p => {
      if (p.isTrending) s.trending++;
      if (getProductDiscountPct(p) > 0) s.onSale++;
      const stock = getProductStock(p);
      if (stock !== null && stock <= LOW_STOCK_THRESHOLD) s.lowStock++;
      if (!getProductImage(p)) s.noImage++;
      if (p.isActive === false) s.inactive++;
    });
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products]);

  const productSubcategoryOptions = useMemo(() => {
    const source = productCategoryFilter === 'all'
      ? products
      : products.filter(p => p.category === productCategoryFilter);
    return [...new Set(source.map(p => p.subcategory).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }, [products, productCategoryFilter]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    const list = products.filter(p => {
      if (productCategoryFilter !== 'all' &&
          p.category !== productCategoryFilter &&
          !(p.alsoInCategories || []).some(a => a.category === productCategoryFilter)) return false;
      if (productSubcategoryFilter !== 'all' &&
          p.subcategory !== productSubcategoryFilter &&
          !(p.alsoInCategories || []).some(a => a.subcategory === productSubcategoryFilter)) return false;
      switch (productQuickFilter) {
        case 'trending': if (!p.isTrending) return false; break;
        case 'onSale': if (!getProductDiscountPct(p)) return false; break;
        case 'lowStock': { const st = getProductStock(p); if (st === null || st > LOW_STOCK_THRESHOLD) return false; break; }
        case 'noImage': if (getProductImage(p)) return false; break;
        case 'inactive': if (p.isActive !== false) return false; break;
        default: break;
      }
      if (terms.length) {
        const hay = [p.name, p.getPrintName, p.description, p.category, p.subcategory, p._id,
          ...(p.colors || []).map(c => (typeof c === 'string' ? c : c.color))]
          .filter(Boolean).join(' ').toLowerCase();
        if (!terms.every(t => hay.includes(t))) return false;
      }
      return true;
    });

    const price = (p) => Number(p.discountPrice || p.price) || 0;
    const sorters = {
      newest: (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
      oldest: (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0),
      nameAsc: (a, b) => (a.name || '').localeCompare(b.name || ''),
      nameDesc: (a, b) => (b.name || '').localeCompare(a.name || ''),
      priceAsc: (a, b) => price(a) - price(b),
      priceDesc: (a, b) => price(b) - price(a),
      discount: (a, b) => getProductDiscountPct(b) - getProductDiscountPct(a),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0) || (b.numReviews || 0) - (a.numReviews || 0),
      stockAsc: (a, b) => (getProductStock(a) ?? Infinity) - (getProductStock(b) ?? Infinity)
    };
    return [...list].sort(sorters[productSort] || sorters.newest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, productSearch, productCategoryFilter, productSubcategoryFilter, productQuickFilter, productSort]);

  const productFiltersActive = productSearch || productCategoryFilter !== 'all' ||
    productSubcategoryFilter !== 'all' || productQuickFilter !== 'all';

  const resetProductFilters = () => {
    setProductSearch('');
    setProductCategoryFilter('all');
    setProductSubcategoryFilter('all');
    setProductQuickFilter('all');
  };

  const handleDuplicateProduct = (product) => {
    handleEditProduct(product);
    setEditingProduct(null);
    setProductForm(prev => ({ ...prev, name: `${product.name} (Copy)` }));
    toast.info('Duplicating product — review and save to create the copy');
  };

  return (
    <div className="admin-dashboard">
      <div className="admin-container">
        <header className="admin-header ah">
          <BackButton className="ah-back" />
          <span className="ah-divider" aria-hidden="true" />
          <div className="ah-title">
            <span className="ah-logo" aria-hidden="true"><FiGrid /></span>
            <div>
              <h1>Admin Dashboard</h1>
              <p className="admin-subtitle">Manage your store, orders and catalogue in one place</p>
            </div>
          </div>
          <div className="ah-attention">
            {(() => {
              const toProcess = (orderStats.pending || 0) + (orderStats.processing || 0);
              const items = [
                toProcess > 0 && {
                  key: 'orders', Icon: FiShoppingCart, text: `${toProcess} order${toProcess === 1 ? '' : 's'} to process`,
                  onClick: () => { setOrderStatusFilter(orderStats.pending ? 'pending' : 'processing'); setActiveTab('orders'); }
                },
                pendingReviews.length > 0 && {
                  key: 'reviews', Icon: FiStar, text: `${pendingReviews.length} review${pendingReviews.length === 1 ? '' : 's'} to approve`,
                  onClick: () => { setReviewStatusFilter('pending'); setActiveTab('reviews'); }
                }
              ].filter(Boolean);
              return items.length > 0 ? items.map(({ key, Icon, text, onClick }) => (
                <button key={key} type="button" className="ah-chip" onClick={onClick}>
                  <Icon /> {text} <FiChevronDown className="ah-chip-arrow" />
                </button>
              )) : (
                <span className="ah-chip ok"><FiCheckCircle /> All caught up</span>
              );
            })()}
          </div>
        </header>

        <nav className="admin-tabs at" role="tablist" aria-label="Admin sections">
          {ADMIN_TABS.map(({ id, label, Icon, group }, i) => {
            const badge = id === 'reviews' ? pendingReviews.length
              : id === 'orders' ? (orderStats.pending || 0) : 0;
            const newGroup = i === 0 || ADMIN_TABS[i - 1].group !== group;
            return (
              <React.Fragment key={id}>
                {newGroup && i > 0 && <span className="at-sep" aria-hidden="true" />}
                {newGroup && <span className="at-group">{group}</span>}
                <button
                  role="tab"
                  aria-selected={activeTab === id}
                  onClick={() => setActiveTab(id)}
                  className={activeTab === id ? 'active' : ''}
                  title={label}
                >
                  <Icon className="tab-icon" aria-hidden="true" />
                  <span>{label}</span>
                  {badge > 0 && <span className="tab-badge">{badge}</span>}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        {activeTab === 'dashboard' && !stats && (
          <div className="analytics-section">
            <div className="dashboard-loading">
              <span className="dashboard-spinner" aria-hidden="true" />
              Loading analytics…
            </div>
          </div>
        )}

        {activeTab === 'dashboard' && stats && (
          <>
            <section className="analytics-section an">
              <div className="an-header">
                <div>
                  <h2 className="an-title">Analytics</h2>
                  {lastUpdated && (
                    <p className="an-updated">
                      Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · auto-refreshes every 30s
                    </p>
                  )}
                </div>
                <div className="an-controls">
                  <div className="an-periods" role="radiogroup" aria-label="Time period">
                    {ANALYTICS_PERIODS.map(p => (
                      <button
                        key={p.key}
                        type="button"
                        role="radio"
                        aria-checked={analyticsPeriod === p.key}
                        className={analyticsPeriod === p.key ? 'active' : ''}
                        onClick={() => setAnalyticsPeriod(p.key)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => { fetchDashboardData(); fetchOrders(); fetchCarts(); }}
                    className="an-refresh"
                    title="Refresh dashboard data"
                    aria-label="Refresh dashboard data"
                    disabled={statsLoading}
                  >
                    <FiRefreshCw className={statsLoading ? 'spin' : ''} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {(() => {
                const period = ANALYTICS_PERIODS.find(p => p.key === analyticsPeriod) || ANALYTICS_PERIODS[1];
                const visitors = Number(stats?.[period.statsKey]?.visitors) || 0;
                const { cur, prev } = dash;
                const conversion = visitors > 0 ? (cur.orders / visitors) * 100 : null;
                const splitTotal = cur.online + cur.cod;
                const onlinePct = splitTotal > 0 ? (cur.online / splitTotal) * 100 : 0;

                const maxRevenue = Math.max(0, ...dash.buckets.map(b => b.revenue));
                const maxOrders = Math.max(0, ...dash.buckets.map(b => b.orders));
                const chartByRevenue = maxRevenue > 0;
                const chartMax = niceCeil(chartByRevenue ? maxRevenue : maxOrders);
                const chartVal = (b) => (chartByRevenue ? b.revenue : b.orders);
                const fmtAxis = (v) => (chartByRevenue ? formatINR(v) : String(Math.round(v)));

                const statusMeta = [
                  { key: 'checkout', label: 'Checkout (unpaid)' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'processing', label: 'Processing' },
                  { key: 'shipped', label: 'Shipped' },
                  { key: 'delivered', label: 'Delivered' },
                  { key: 'cancelled', label: 'Cancelled' }
                ];
                const methodLabel = { cod: 'Cash on delivery', card: 'Card', upi: 'UPI', paypal: 'PayPal' };
                const methodEntries = Object.entries(dash.methods).sort((a, b) => b[1].count - a[1].count);

                return (
                  <>
                    {/* KPI row */}
                    <div className="an-kpis">
                      <div className="an-kpi an-kpi-hero">
                        <span className="an-kpi-label">Revenue</span>
                        <strong className="an-kpi-value">{formatINR(cur.revenue)}</strong>
                        {renderDelta(cur.revenue, prev?.revenue, period.prevLabel)}
                        <div className="an-split">
                          <div className="an-split-bar" role="img" aria-label={`Online ${formatINR(cur.online)}, COD ${formatINR(cur.cod)}`}>
                            {splitTotal > 0 && (
                              <>
                                <span className="online" style={{ width: `${onlinePct}%` }} />
                                <span className="cod" style={{ width: `${100 - onlinePct}%` }} />
                              </>
                            )}
                          </div>
                          <div className="an-split-legend">
                            <span><i className="dot online" />Online <strong>{formatINR(cur.online)}</strong></span>
                            <span><i className="dot cod" />COD <strong>{formatINR(cur.cod)}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="an-kpi">
                        <span className="an-kpi-label"><FiShoppingBag /> Orders</span>
                        <strong className="an-kpi-value">{cur.orders}</strong>
                        {renderDelta(cur.orders, prev?.orders, period.prevLabel)}
                        <span className="an-kpi-sub">{dash.itemsSold} item{dash.itemsSold === 1 ? '' : 's'} sold</span>
                      </div>

                      <div className="an-kpi">
                        <span className="an-kpi-label"><FiTrendingUp /> Avg. order value</span>
                        <strong className="an-kpi-value">{cur.orders > 0 ? formatINR(cur.aov) : '—'}</strong>
                        {cur.orders > 0 && renderDelta(cur.aov, prev && prev.orders ? prev.aov : prev ? 0 : null, period.prevLabel)}
                      </div>

                      <div className="an-kpi">
                        <span className="an-kpi-label"><FiUsers /> Visitors</span>
                        <strong className="an-kpi-value">{visitors.toLocaleString()}</strong>
                        <span className="an-kpi-sub">
                          {conversion !== null ? <>Conversion <strong>{conversion.toFixed(1)}%</strong></> : 'No visitor data yet'}
                        </span>
                      </div>

                      <button
                        type="button"
                        className={`an-kpi an-kpi-action ${dash.awaiting > 0 ? 'warn' : ''}`}
                        onClick={() => { setOrderPaymentFilter('pending'); setOrderStatusFilter('all'); setActiveTab('orders'); }}
                        title="View orders awaiting payment"
                      >
                        <span className="an-kpi-label"><FiClock /> Awaiting payment</span>
                        <strong className="an-kpi-value">{formatINR(dash.awaitingValue)}</strong>
                        <span className="an-kpi-sub">
                          {dash.awaiting} online order{dash.awaiting === 1 ? '' : 's'} unpaid
                          {dash.cancelled > 0 && <> · {dash.cancelled} cancelled</>}
                        </span>
                        <FiChevronRight className="an-kpi-go" />
                      </button>
                    </div>

                    {/* Chart + breakdowns */}
                    <div className="an-row">
                      <div className="an-card an-chart-card">
                        <div className="an-card-head">
                          <h3>{chartByRevenue ? 'Revenue' : 'Orders'} {analyticsPeriod === 'today' ? 'by hour' : analyticsPeriod === 'all' ? 'by month' : 'by day'}</h3>
                          <span className="an-card-note">
                            {dash.buckets.reduce((s, b) => s + b.orders, 0)} orders · {formatINR(dash.buckets.reduce((s, b) => s + b.revenue, 0))}
                          </span>
                        </div>
                        <div className="an-chart" onMouseLeave={() => setHoveredBar(null)}>
                          <div className="an-chart-grid" aria-hidden="true">
                            {[1, 0.5, 0].map(f => (
                              <div key={f} className="an-grid-line" style={{ bottom: `${f * 100}%` }}>
                                <span>{fmtAxis(chartMax * f)}</span>
                              </div>
                            ))}
                          </div>
                          <div className="an-bars" style={{ '--cols': dash.buckets.length }}>
                            {dash.buckets.map((b, i) => {
                              const v = chartVal(b);
                              const h = chartMax > 0 ? (v / chartMax) * 100 : 0;
                              const active = hoveredBar === i;
                              return (
                                <div
                                  key={b.start}
                                  className={`an-col ${active ? 'active' : ''}`}
                                  tabIndex={0}
                                  onMouseEnter={() => setHoveredBar(i)}
                                  onFocus={() => setHoveredBar(i)}
                                  onBlur={() => setHoveredBar(null)}
                                  aria-label={`${b.full || b.label}: ${formatINR(b.revenue)}, ${b.orders} orders`}
                                >
                                  <div className="an-bar-track">
                                    {v > 0 && <span className="an-bar" style={{ height: `max(${h}%, 3px)` }} />}
                                  </div>
                                  <span className={`an-xlabel ${b.short ? '' : 'hide'}`}>{b.label}</span>
                                  {active && (
                                    <div className={`an-tip ${i > dash.buckets.length * 0.7 ? 'left' : i < dash.buckets.length * 0.3 ? 'right' : ''}`} role="tooltip">
                                      <strong>{b.full || b.label}</strong>
                                      <span>Revenue <b>{formatINR(b.revenue)}</b></span>
                                      <span>Orders <b>{b.orders}</b></span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          <table className="sr-only">
                            <caption>{chartByRevenue ? 'Revenue' : 'Orders'} per period</caption>
                            <thead><tr><th>Period</th><th>Revenue</th><th>Orders</th></tr></thead>
                            <tbody>
                              {dash.buckets.map(b => (
                                <tr key={b.start}><td>{b.full || b.label}</td><td>{formatINR(b.revenue)}</td><td>{b.orders}</td></tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="an-side">
                        <div className="an-card">
                          <div className="an-card-head"><h3>Order status</h3></div>
                          {cur.orders === 0 ? (
                            <p className="an-empty">No orders in this period.</p>
                          ) : (
                            <ul className="an-breakdown">
                              {statusMeta.map(({ key, label }) => {
                                const n = dash.statusCounts[key] || 0;
                                return (
                                  <li key={key}>
                                    <button type="button" onClick={() => { setOrderStatusFilter(key); setOrderPaymentFilter('all'); setActiveTab('orders'); }} title={`View ${label.toLowerCase()} orders`}>
                                      <span className={`an-status-dot st-${key}`} />
                                      <span className="an-b-label">{label}</span>
                                      <span className="an-b-bar"><span className={`st-${key}`} style={{ width: `${(n / cur.orders) * 100}%` }} /></span>
                                      <span className="an-b-val">{n}</span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>

                        <div className="an-card">
                          <div className="an-card-head"><h3>Payment methods</h3></div>
                          {methodEntries.length === 0 ? (
                            <p className="an-empty">No payments in this period.</p>
                          ) : (
                            <ul className="an-breakdown">
                              {methodEntries.map(([m, v]) => (
                                <li key={m}>
                                  <div>
                                    <span className="an-b-label">{methodLabel[m] || m.toUpperCase()}</span>
                                    <span className="an-b-bar"><span className="method" style={{ width: `${(v.count / cur.orders) * 100}%` }} /></span>
                                    <span className="an-b-val">{v.count}</span>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Top products + recent orders */}
                    <div className="an-row an-row-even">
                      <div className="an-card">
                        <div className="an-card-head">
                          <h3>Top products</h3>
                          <span className="an-card-note">by units sold</span>
                        </div>
                        {dash.topProducts.length === 0 ? (
                          <p className="an-empty">No products sold in this period.</p>
                        ) : (
                          <ol className="an-top">
                            {dash.topProducts.map((p, i) => (
                              <li key={`${p.name}-${i}`}>
                                <span className="an-rank">{i + 1}</span>
                                <span className="an-thumb">{p.image ? <img src={getImageUrl(p.image)} alt="" loading="lazy" /> : <FiPackage />}</span>
                                <span className="an-top-name" title={p.name}>{p.name}</span>
                                <span className="an-top-units">{p.units} sold</span>
                                <span className="an-top-sales">{formatINR(p.sales)}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>

                      <div className="an-card">
                        <div className="an-card-head">
                          <h3>Recent orders</h3>
                          <button type="button" className="pm-link-btn" onClick={() => { setOrderStatusFilter('all'); setOrderPaymentFilter('all'); setActiveTab('orders'); }}>
                            View all <FiChevronRight />
                          </button>
                        </div>
                        {dash.recent.length === 0 ? (
                          <p className="an-empty">No orders in this period.</p>
                        ) : (
                          <ul className="an-recent">
                            {dash.recent.map(o => (
                              <li key={o._id}>
                                <div className="an-recent-main">
                                  <strong>{o.user?.name || 'Guest'}</strong>
                                  <span>#{o._id.slice(-8)} · {formatRelativeDate(o.createdAt)}</span>
                                </div>
                                <span className={`od-pay-pill ${o.paymentStatus}`}>
                                  {o.paymentMethod === 'cod' ? 'COD' : o.paymentStatus === 'completed' ? 'Paid' : o.paymentStatus === 'failed' ? 'Failed' : o.paymentStatus === 'cancelled' ? 'Cancelled' : 'Unpaid'}
                                </span>
                                {isCheckoutOrder(o) ? (
                                  <span className="an-recent-status st-checkout" title={`${getCheckoutReason(o).label}: ${getCheckoutReason(o).detail}`}>checkout</span>
                                ) : (
                                  <span className={`an-recent-status st-${o.orderStatus}`}>{o.orderStatus}</span>
                                )}
                                <strong className="an-recent-amt">{formatPrice(o.totalAmount, getOrderCurrencyCode(o))}</strong>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Shopping carts: what customers have added but not bought yet */}
                    {cartData && (
                      <div className="an-row an-row-even">
                        <div className="an-card">
                          <div className="an-card-head">
                            <h3><FiShoppingCart /> In customers' carts</h3>
                            <span className="an-card-note">live, not yet ordered</span>
                          </div>
                          <div className="cart-kpis">
                            <div><strong>{cartData.summary.activeCarts}</strong><small>customers with items in cart</small></div>
                            <div><strong>{cartData.summary.totalItems}</strong><small>items in carts</small></div>
                            <div><strong>{formatINR(cartData.summary.totalValue)}</strong><small>cart value</small></div>
                          </div>
                          {cartData.products.length === 0 ? (
                            <p className="an-empty">No products in any cart right now.</p>
                          ) : (
                            <>
                              <h4 className="cart-subhead">Most added products</h4>
                              <ol className="an-top">
                                {cartData.products.slice(0, 8).map((p, i) => (
                                  <li key={`${p.productId || p.name}-${i}`}>
                                    <span className="an-rank">{i + 1}</span>
                                    <span className="an-thumb">{p.image ? <img src={getImageUrl(p.image)} alt="" loading="lazy" /> : <FiPackage />}</span>
                                    <span className="an-top-name" title={p.name}>{p.name}</span>
                                    <span className="an-top-units" title={`${p.quantity} unit${p.quantity === 1 ? '' : 's'} in total`}>
                                      in {p.carts} cart{p.carts === 1 ? '' : 's'}
                                    </span>
                                    <span className="an-top-sales">{p.quantity} pcs</span>
                                  </li>
                                ))}
                              </ol>
                            </>
                          )}
                        </div>

                        <div className="an-card">
                          <div className="an-card-head">
                            <h3>Carts by customer</h3>
                            <span className="an-card-note">{cartData.carts.length} active</span>
                          </div>
                          {cartData.carts.length === 0 ? (
                            <p className="an-empty">No one has items in their cart right now.</p>
                          ) : (
                            <>
                              <ul className="cart-list">
                                {(cartsShowAll ? cartData.carts : cartData.carts.slice(0, 6)).map(c => {
                                  const open = expandedCarts.has(c._id);
                                  return (
                                    <li key={c._id} className={open ? 'open' : ''}>
                                      <button type="button" className="cart-row" onClick={() => toggleCartExpanded(c._id)} aria-expanded={open}>
                                        <div className="an-recent-main">
                                          <strong>{c.user?.name || 'Unknown customer'}</strong>
                                          <span>{c.user?.email || ''}{c.updatedAt ? ` · updated ${formatRelativeDate(c.updatedAt)}` : ''}</span>
                                        </div>
                                        <span className="cart-count">{c.itemsCount} item{c.itemsCount === 1 ? '' : 's'}</span>
                                        <strong className="an-recent-amt">{formatINR(c.total)}</strong>
                                        <FiChevronDown className="cart-chevron" />
                                      </button>
                                      {open && (
                                        <ul className="cart-items">
                                          {c.items.map((item, i) => (
                                            <li key={i}>
                                              <span className="an-thumb">{item.image ? <img src={getImageUrl(item.image)} alt="" loading="lazy" /> : <FiPackage />}</span>
                                              <span className="cart-item-name">
                                                {item.name}
                                                {(item.size || item.color) && <small>{[item.size, item.color].filter(Boolean).join(' / ')}</small>}
                                              </span>
                                              <span className="cart-item-qty">{item.quantity} × {formatINR(item.price)}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                              {cartData.carts.length > 6 && (
                                <button type="button" className="pm-link-btn" onClick={() => setCartsShowAll(v => !v)}>
                                  {cartsShowAll ? 'Show fewer' : `Show all ${cartData.carts.length} carts`}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </section>

            {userActivity && (() => {
              const c = userActivity.counts;
              // Every sign-up and login as its own event (filters inside the feed)
              const activityEvents = [
                ...(userActivity.signups || []).map(s => ({
                  type: 'signup', at: s.joinedAt, userId: s.userId, name: s.name, email: s.email,
                  method: s.method, city: s.location?.city, regionName: s.location?.regionName,
                  country: s.location?.country, countryCode: s.location?.countryCode,
                  device: s.location?.device, located: !!s.location
                })),
                ...(userActivity.logins || []).map(l => ({
                  type: 'login', at: l.at, userId: l.userId, name: l.name, email: l.email,
                  method: l.method === 'google' ? 'google' : 'email', city: l.city, regionName: l.regionName,
                  country: l.country, countryCode: l.countryCode, device: l.device, located: true
                }))
              ];
              return (
                <section className="analytics-section ua">
                  <div className="ua-head">
                    <div>
                      <h2 className="an-title">Sign-ups &amp; logins</h2>
                      <p className="an-updated">Location comes from the visitor's IP address</p>
                    </div>
                    <div className="ua-counts">
                      <div><strong>{c.signupsToday}</strong><span>sign-ups today</span></div>
                      <div><strong>{c.signups7d}</strong><span>sign-ups · 7 days</span></div>
                      <div><strong>{c.loginsToday}</strong><span>logins today</span></div>
                      <div><strong>{c.uniqueLoggedIn7d}</strong><span>users logged in · 7 days</span></div>
                      <div><strong>{c.totalUsers}</strong><span>total customers</span></div>
                    </div>
                  </div>

                  <ActivityFeed
                    events={activityEvents}
                    showCountry
                    pageSize={10}
                    onRowClick={(ev) => navigate(`/admin/country/${ev.countryCode}?name=${encodeURIComponent(ev.country || '')}`)}
                  />
                  {c.usersWithoutLocation > 0 && (
                    <p className="ci-footnote">
                      {c.usersWithoutLocation} older account{c.usersWithoutLocation === 1 ? '' : 's'} joined before location tracking; their location is filled in at their next login.
                    </p>
                  )}
                </section>
              );
            })()}

            <section className="countries-section">
              <div className="countries-header">
                <h2 className="countries-title">Country-wise Analytics</h2>
                {stats.countries && stats.countries.length > 0 && (
                  <span className="countries-count">
                    {stats.countries.length} {stats.countries.length === 1 ? 'country' : 'countries'}
                  </span>
                )}
              </div>
              {stats.countries && stats.countries.length > 0 ? (
                <div className="countries-container">
                  <div className="countries-list">
                    {(() => {
                      const viewsOf = (c) => (c.views !== undefined ? c.views : (c.count || 0));
                      const maxViews = Math.max(1, ...stats.countries.map(viewsOf));
                      return stats.countries.map((country, index) => {
                        const views = viewsOf(country);
                        const revenue = parseFloat(country.revenue || 0);
                        const currencySymbol = country.currencySymbol || getCurrencySymbol(country.currency || 'USD');
                        return (
                          <div
                            key={country.countryCode || index}
                            className="country-item country-item-clickable"
                            role="button"
                            tabIndex={0}
                            title={`See states, cities and signed-in visitors from ${country.country}`}
                            onClick={() => openCountryDrawer(country)}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCountryDrawer(country); } }}
                          >
                            <div className="country-info">
                              <span className="country-rank">{index + 1}</span>
                              <span className="country-flag">
                                {/^[A-Za-z]{2}$/.test(country.countryCode || '') ? (
                                  <img
                                    src={`https://flagcdn.com/w40/${country.countryCode.toLowerCase()}.png`}
                                    srcSet={`https://flagcdn.com/w80/${country.countryCode.toLowerCase()}.png 2x`}
                                    alt={`${country.country} flag`}
                                    width="32"
                                    height="24"
                                    loading="lazy"
                                  />
                                ) : (
                                  <FiGlobe aria-hidden="true" />
                                )}
                              </span>
                              <div className="country-details">
                                <span className="country-name">
                                  {country.country}
                                  <span className="country-code">{country.countryCode}</span>
                                </span>
                                <div className="country-bar" aria-hidden="true">
                                  <span style={{ width: `${(views / maxViews) * 100}%` }} />
                                </div>
                              </div>
                            </div>
                            <div className="country-stats">
                              <div className="country-stat-item">
                                <span className="stat-value-small">{views}</span>
                                <span className="stat-label-small">Views</span>
                              </div>
                              <div className="country-stat-item">
                                <span className="stat-value-small">{country.orders || 0}</span>
                                <span className="stat-label-small">Orders</span>
                              </div>
                              <div className="country-stat-item revenue-stat">
                                <span className="stat-value-small revenue-value">
                                  {currencySymbol}{revenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                                <span className="stat-label-small">Revenue</span>
                              </div>
                              <FiChevronRight className="country-item-go" aria-hidden="true" />
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              ) : (
                <div className="no-countries-message">
                  <FiGlobe className="no-countries-icon" aria-hidden="true" />
                  <p>No country data available yet.</p>
                  <p className="no-countries-hint">
                    Country information will appear as new visitors access the site.
                    {stats.today.visitors > 0 && (
                      <span> You have {stats.today.visitors} visitors today — new visitors will be tracked with country data.</span>
                    )}
                  </p>
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'categories' && (
          <div className="categories-management cg">
            <div className="cg-header">
              <div>
                <h2>Categories</h2>
                <p className="cg-subtitle">Organise subcategories under Men, Women and Kids and set the colours each one offers.</p>
              </div>
            </div>

            {/* Category selector cards */}
            <div className="cg-cats" role="tablist" aria-label="Categories">
              {categories.map((cat) => {
                const subs = cat.subcategories || [];
                const activeSubs = subs.filter(s => s.isActive).length;
                const productCount = subs.reduce((n, s) => n + getSubProductCount(cat, s), 0);
                const selected = selectedCat?._id === cat._id;
                const catActive = cat.isActive !== false;
                return (
                  <div
                    key={cat._id}
                    role="tab"
                    tabIndex={0}
                    aria-selected={selected}
                    className={`cg-cat ${selected ? 'selected' : ''} ${catActive ? '' : 'inactive'}`}
                    onClick={() => { setCatSelectedId(cat._id); setSubSearch(''); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCatSelectedId(cat._id); } }}
                  >
                    <div className="cg-cat-top">
                      <span className="cg-cat-icon"><FiFolder /></span>
                      <strong>{cat.name}</strong>
                      {cat.name === 'Kids' ? (
                        <label className="cg-switch" onClick={(e) => e.stopPropagation()} title={catActive ? 'Hide Kids from the store' : 'Show Kids in the store'}>
                          <input
                            type="checkbox"
                            checked={catActive}
                            onChange={() => handleToggleCategory(cat._id, catActive)}
                            aria-label={`${cat.name} category visible in store`}
                          />
                          <span className="of-switch-track" aria-hidden="true" />
                        </label>
                      ) : null}
                    </div>
                    <div className="cg-cat-stats">
                      <span><strong>{subs.length}</strong> subcategories</span>
                      <span><strong>{activeSubs}</strong> active</span>
                      <span><strong>{productCount}</strong> products</span>
                    </div>
                    {!catActive && <span className="cg-cat-hidden"><FiEyeOff /> Hidden from store</span>}
                  </div>
                );
              })}
            </div>

            {selectedCat && (
              <section className="cg-panel">
                {/* Add subcategory */}
                <form className="cg-add" onSubmit={handleAddSubcategory}>
                  <div className="cg-add-title">
                    <FiPlus /> Add subcategory to <strong>{selectedCat.name}</strong>
                  </div>
                  <div className="cg-add-row">
                    <input
                      type="text"
                      className="cg-input"
                      placeholder="Subcategory name, e.g. Oversized T-Shirts"
                      value={newSubcategory.name}
                      onChange={(e) => setNewSubcategory({ ...newSubcategory, name: e.target.value })}
                      required
                      aria-label="New subcategory name"
                    />
                    <div className="cg-add-colors">
                      {parseColorList(newSubcategory.colors).length === 0 ? (
                        <span className="cg-placeholder">No colours yet</span>
                      ) : (
                        parseColorList(newSubcategory.colors).map(color => (
                          <span key={color} className="cg-color">
                            <span className="cg-swatch" style={{ background: getColorValue(color) }} />
                            {color}
                            <button
                              type="button"
                              aria-label={`Remove ${color}`}
                              onClick={() => setNewSubcategory({
                                ...newSubcategory,
                                colors: parseColorList(newSubcategory.colors).filter(c => c !== color).join(', ')
                              })}
                            >
                              <FiX />
                            </button>
                          </span>
                        ))
                      )}
                      <button type="button" className="cg-color-add" onClick={() => openColorPickerFor(selectedCat, null)}>
                        <FiPlus /> Colours
                      </button>
                    </div>
                    <button type="submit" className="cg-submit" disabled={!newSubcategory.name.trim()}>
                      Add
                    </button>
                  </div>
                </form>

                {/* Subcategory list */}
                <div className="cg-list-head">
                  <h3>
                    {selectedCat.name} subcategories
                    <span className="cc-count-badge">{(selectedCat.subcategories || []).length}</span>
                  </h3>
                  <div className="pm-search cg-search">
                    <FiSearch className="pm-search-icon" />
                    <input
                      type="search"
                      value={subSearch}
                      onChange={(e) => setSubSearch(e.target.value)}
                      placeholder="Search subcategories or colours…"
                      aria-label="Search subcategories"
                    />
                    {subSearch && (
                      <button type="button" className="pm-search-clear" onClick={() => setSubSearch('')} aria-label="Clear search">
                        <FiX />
                      </button>
                    )}
                  </div>
                </div>

                {(() => {
                  const q = subSearch.trim().toLowerCase();
                  const subs = (selectedCat.subcategories || []).filter(s =>
                    !q || s.name.toLowerCase().includes(q) || (s.colors || []).some(c => c.toLowerCase().includes(q))
                  );
                  if ((selectedCat.subcategories || []).length === 0) {
                    return (
                      <div className="pm-empty">
                        <FiFolder />
                        <p>No subcategories in {selectedCat.name} yet. Add the first one above.</p>
                      </div>
                    );
                  }
                  if (subs.length === 0) {
                    return (
                      <div className="pm-empty">
                        <FiSearch />
                        <p>No subcategories match “{subSearch}”.</p>
                      </div>
                    );
                  }
                  return (
                    <div className="cg-rows">
                      <div className="cg-row cg-row-head" aria-hidden="true">
                        <span>Name</span>
                        <span>Colours</span>
                        <span className="cg-center">Products</span>
                        <span className="cg-center">Active</span>
                        <span />
                      </div>
                      {subs.map((sub) => {
                        const draft = subDrafts[sub._id];
                        const count = getSubProductCount(selectedCat, sub);
                        return (
                          <div key={sub._id} className={`cg-row ${sub.isActive ? '' : 'inactive'}`}>
                            <div className="cg-name">
                              <input
                                type="text"
                                className="cg-inline-input"
                                value={draft !== undefined ? draft : sub.name}
                                onChange={(e) => setSubDrafts(prev => ({ ...prev, [sub._id]: e.target.value }))}
                                onBlur={() => commitSubName(selectedCat, sub)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.currentTarget.blur();
                                  if (e.key === 'Escape') {
                                    setSubDrafts(prev => { const n = { ...prev }; delete n[sub._id]; return n; });
                                    e.currentTarget.blur();
                                  }
                                }}
                                aria-label="Subcategory name"
                                title="Click to rename — Enter to save, Esc to cancel"
                              />
                              {sub.slug && <code className="cg-slug">{sub.slug}</code>}
                            </div>
                            <div className="cg-colors">
                              {(sub.colors || []).length === 0 && <span className="cg-placeholder">No colours</span>}
                              {(sub.colors || []).map(color => (
                                <span key={color} className="cg-color" title={color}>
                                  <span className="cg-swatch" style={{ background: getColorValue(color) }} />
                                  {color}
                                  <button type="button" aria-label={`Remove ${color}`} onClick={() => removeSubColor(selectedCat, sub, color)}>
                                    <FiX />
                                  </button>
                                </span>
                              ))}
                              <button type="button" className="cg-color-add icon" onClick={() => openColorPickerFor(selectedCat, sub)} title="Edit colours" aria-label={`Edit colours for ${sub.name}`}>
                                <FiPlus />
                              </button>
                            </div>
                            <div className="cg-center">
                              <span className={`pm-chip ${count === 0 ? '' : 'cg-count'}`}>{count}</span>
                            </div>
                            <div className="cg-center">
                              <label className="cg-switch" title={sub.isActive ? 'Hide from store' : 'Show in store'}>
                                <input
                                  type="checkbox"
                                  checked={!!sub.isActive}
                                  onChange={(e) => handleUpdateSubcategory(selectedCat._id, sub._id, { isActive: e.target.checked })}
                                  aria-label={`${sub.name} active`}
                                />
                                <span className="of-switch-track" aria-hidden="true" />
                              </label>
                            </div>
                            <div className="cg-actions">
                              <button
                                type="button"
                                className="cc-btn cc-btn-delete"
                                onClick={() => handleDeleteSubcategory(selectedCat._id, sub._id)}
                                title={count > 0 ? `Delete (${count} products use this subcategory)` : 'Delete subcategory'}
                                aria-label={`Delete ${sub.name}`}
                              >
                                <FiTrash2 />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </section>
            )}

            {/* Colour picker modal */}
            {showColorPicker && (() => {
              const currentColors = editingSubcategoryColors
                ? parseColorList(editingSubcategoryColors.colors)
                : parseColorList(newSubcategory.colors);
              const closePicker = () => { setShowColorPicker(false); setEditingSubcategoryColors(null); };
              const toggleColor = (color) => {
                const isSelected = currentColors.includes(color);
                const updated = isSelected ? currentColors.filter(c => c !== color) : [...currentColors, color];
                if (editingSubcategoryColors) {
                  setEditingSubcategoryColors({ ...editingSubcategoryColors, colors: updated.join(', ') });
                  handleUpdateSubcategory(editingSubcategoryColors.categoryId, editingSubcategoryColors.subcategoryId, { colors: updated });
                } else {
                  setNewSubcategory({ ...newSubcategory, colors: updated.join(', ') });
                }
              };
              const term = colorSearchTerm.trim();
              const available = getAvailableColors();
              const shown = available.filter(c => c.toLowerCase().includes(term.toLowerCase()));
              const canAddCustom = term && !available.some(c => c.toLowerCase() === term.toLowerCase())
                && !currentColors.some(c => c.toLowerCase() === term.toLowerCase());
              const editingSub = editingSubcategoryColors &&
                categories.find(c => c._id === editingSubcategoryColors.categoryId)?.subcategories
                  ?.find(s => s._id === editingSubcategoryColors.subcategoryId);
              return (
                <div className="color-picker-modal cg-picker" onClick={closePicker}>
                  <div className="color-picker-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Select colours">
                    <div className="cg-picker-head">
                      <div>
                        <h3>Select colours</h3>
                        <p>{editingSub ? <>For <strong>{editingSub.name}</strong> · changes save instantly</> : 'For the new subcategory'}</p>
                      </div>
                      <button type="button" className="of-close-btn" onClick={closePicker} aria-label="Close"><FiX /></button>
                    </div>
                    <div className="pm-search cg-picker-search">
                      <FiSearch className="pm-search-icon" />
                      <input
                        type="search"
                        placeholder="Search or type a custom colour…"
                        value={colorSearchTerm}
                        onChange={(e) => setColorSearchTerm(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && canAddCustom) { toggleColor(term); setColorSearchTerm(''); } }}
                        autoFocus
                      />
                    </div>
                    {currentColors.length > 0 && (
                      <div className="cg-picker-selected">
                        <span>Selected ({currentColors.length})</span>
                        <div>
                          {currentColors.map(color => (
                            <span key={color} className="cg-color">
                              <span className="cg-swatch" style={{ background: getColorValue(color) }} />
                              {color}
                              <button type="button" aria-label={`Remove ${color}`} onClick={() => toggleColor(color)}><FiX /></button>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="cg-picker-grid">
                      {canAddCustom && (
                        <button type="button" className="cg-pick custom" onClick={() => { toggleColor(term); setColorSearchTerm(''); }}>
                          <span className="cg-pick-swatch" style={{ background: getColorValue(term) }}><FiPlus /></span>
                          <span>Add “{term}”</span>
                        </button>
                      )}
                      {shown.map(color => {
                        const isSelected = currentColors.includes(color);
                        return (
                          <button
                            key={color}
                            type="button"
                            className={`cg-pick ${isSelected ? 'selected' : ''}`}
                            onClick={() => toggleColor(color)}
                            aria-pressed={isSelected}
                          >
                            <span className="cg-pick-swatch" style={{ background: getColorValue(color), color: getContrastColor(color) }}>
                              {isSelected && <FiCheck />}
                            </span>
                            <span>{color}</span>
                          </button>
                        );
                      })}
                      {shown.length === 0 && !canAddCustom && <p className="pm-muted">No colours match.</p>}
                    </div>
                    <div className="cg-picker-foot">
                      <button type="button" className="cg-submit" onClick={closePicker}>Done</button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="orders-management od">
            <div className="od-header">
              <div>
                <h2>Orders</h2>
                <p className="od-subtitle">Track, search and update every order. Click a row to see items, address and payment.</p>
              </div>
              <button type="button" className="od-export-btn" onClick={exportOrdersCsv} disabled={filteredOrders.length === 0}>
                <FiDownload /> Export CSV
              </button>
            </div>

            {/* Status tiles */}
            <div className="od-status-tiles" role="tablist" aria-label="Order status">
              {[
                { key: 'all', label: 'All orders', Icon: FiShoppingBag },
                { key: 'checkout', label: 'Checkout (unpaid)', Icon: FiCreditCard },
                { key: 'pending', label: 'Pending', Icon: FiClock },
                { key: 'processing', label: 'Processing', Icon: FiRefreshCw },
                { key: 'shipped', label: 'Shipped', Icon: FiTruck },
                { key: 'delivered', label: 'Delivered', Icon: FiCheckCircle },
                { key: 'cancelled', label: 'Cancelled', Icon: FiXCircle }
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={orderStatusFilter === key}
                  className={`od-tile st-${key} ${orderStatusFilter === key ? 'active' : ''}`}
                  onClick={() => setOrderStatusFilter(key)}
                >
                  <span className="od-tile-icon"><Icon /></span>
                  <span className="od-tile-text">
                    <strong>{orderStats[key]}</strong>
                    <small>{label}</small>
                  </span>
                </button>
              ))}
            </div>

            {/* Toolbar */}
            <div className="pm-toolbar od-toolbar">
              <div className="pm-search">
                <FiSearch className="pm-search-icon" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order ID, customer, phone, product, GetPrint, city, coupon…"
                  aria-label="Search orders"
                />
                {orderSearch && (
                  <button type="button" className="pm-search-clear" onClick={() => setOrderSearch('')} aria-label="Clear search">
                    <FiX />
                  </button>
                )}
              </div>
              <select className="pm-select" value={orderPaymentFilter} onChange={(e) => setOrderPaymentFilter(e.target.value)} aria-label="Filter by payment">
                <option value="all">All payments</option>
                <option value="paid">Paid</option>
                <option value="pending">Payment pending</option>
                <option value="not_started">Payment not started</option>
                <option value="cancelled">Payment cancelled</option>
                <option value="failed">Payment failed</option>
                <option value="cod">Cash on delivery</option>
                <option value="online">Online payment</option>
              </select>
              <select className="pm-select" value={orderDateFilter} onChange={(e) => setOrderDateFilter(e.target.value)} aria-label="Filter by date">
                <option value="all">Any time</option>
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
              </select>
              <select className="pm-select" value={orderSort} onChange={(e) => setOrderSort(e.target.value)} aria-label="Sort orders">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="amountDesc">Amount: high → low</option>
                <option value="amountAsc">Amount: low → high</option>
              </select>
            </div>

            <div className="pm-result-bar">
              <span>
                Showing <strong>{Math.min(orderVisibleCount, filteredOrders.length)}</strong> of <strong>{filteredOrders.length}</strong>
                {filteredOrders.length !== orders.length && <> (filtered from {orders.length})</>}
                {orderStats.cod > 0 && <span className="od-result-note"> · {orderStats.cod} COD</span>}
                {orderStats.unpaid > 0 && <span className="od-result-note"> · {orderStats.unpaid} awaiting payment</span>}
              </span>
              {orderFiltersActive && (
                <button type="button" className="pm-link-btn" onClick={resetOrderFilters}><FiX /> Clear filters</button>
              )}
            </div>

            {orders.length === 0 ? (
              <div className="pm-empty">
                <FiShoppingBag />
                <p>No orders yet. They'll show up here as soon as customers check out.</p>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="pm-empty">
                <FiSearch />
                <p>No orders match your filters.</p>
                <button type="button" className="pm-link-btn" onClick={resetOrderFilters}>Clear filters</button>
              </div>
            ) : (
              <div className="od-table-wrap">
                <table className="od-table">
                  <thead>
                    <tr>
                      <th className="od-col-toggle" aria-label="Expand" />
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Items</th>
                      <th className="num">Total</th>
                      <th>Payment</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.slice(0, orderVisibleCount).map((order) => {
                      const expanded = expandedOrders.has(order._id);
                      const currency = getOrderCurrencyCode(order);
                      const items = order.items || [];
                      const qty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
                      const addr = getOrderAddress(order.shippingAddress);
                      const shortId = order._id.slice(-8);
                      const isCod = order.paymentMethod === 'cod';
                      const payLabel = order.paymentStatus === 'completed' ? 'Paid' : order.paymentStatus === 'failed' ? 'Failed' : order.paymentStatus === 'cancelled' ? 'Cancelled' : 'Pending';
                      const atCheckout = isCheckoutOrder(order);
                      const checkoutReason = atCheckout ? getCheckoutReason(order) : null;
                      return (
                        <React.Fragment key={order._id}>
                          <tr
                            className={`od-row ${expanded ? 'expanded' : ''} st-${getDisplayStatus(order)}`}
                            onClick={() => toggleOrderExpanded(order._id)}
                          >
                            <td className="od-col-toggle">
                              <button
                                type="button"
                                className="od-chevron"
                                aria-expanded={expanded}
                                aria-label={expanded ? 'Collapse order' : 'Expand order'}
                                onClick={(e) => { e.stopPropagation(); toggleOrderExpanded(order._id); }}
                              >
                                <FiChevronDown />
                              </button>
                            </td>
                            <td>
                              <div className="od-id">
                                <span className="od-id-text">#{shortId}</span>
                                <time title={order.createdAt ? new Date(order.createdAt).toLocaleString() : ''}>
                                  {formatRelativeDate(order.createdAt)}
                                </time>
                              </div>
                            </td>
                            <td>
                              <div className="od-customer">
                                <strong>{order.user?.name || addr?.name || 'Guest'}</strong>
                                <span>{addr?.phone || order.user?.email || ''}</span>
                              </div>
                            </td>
                            <td>
                              <div className="od-items">
                                <div className="od-thumbs">
                                  {items.slice(0, 3).map((item, i) => {
                                    const img = getOrderItemImage(item);
                                    return (
                                      <span key={i} className="od-thumb">
                                        {img ? <img src={getImageUrl(img)} alt="" loading="lazy" /> : <FiPackage />}
                                      </span>
                                    );
                                  })}
                                </div>
                                <div className="od-items-text">
                                  <span className="od-item-name" title={items.map(getOrderItemName).join(', ')}>
                                    {items[0] ? getOrderItemName(items[0]) : 'No items'}
                                  </span>
                                  <small>
                                    {qty} item{qty === 1 ? '' : 's'}
                                    {items.length > 1 && ` · +${items.length - 1} more`}
                                    {items.length === 1 && (items[0].size || items[0].color) &&
                                      ` · ${[items[0].size, items[0].color].filter(Boolean).join(' / ')}`}
                                  </small>
                                </div>
                              </div>
                            </td>
                            <td className="num">
                              <strong className="od-amount">{formatPrice(order.totalAmount, currency)}</strong>
                            </td>
                            <td>
                              <div className="od-payment">
                                <span className={`od-pay-pill ${order.paymentStatus}`}>{payLabel}</span>
                                <span className={`od-method ${isCod ? 'cod' : ''}`}>{isCod ? 'COD' : (order.paymentMethod || '').toUpperCase()}</span>
                              </div>
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {atCheckout ? (
                                <div className="od-checkout">
                                  <span className="od-checkout-badge" title="Payment not done yet: the customer is still at checkout">Checkout</span>
                                  <span className={`od-checkout-reason r-${checkoutReason.key}`} title={checkoutReason.detail}>
                                    {checkoutReason.label}
                                  </span>
                                  <button
                                    type="button"
                                    className="pm-link-btn od-checkout-cancel"
                                    onClick={() => handleOrderStatusChange(order, 'cancelled')}
                                  >
                                    Cancel order
                                  </button>
                                </div>
                              ) : (
                              <select
                                className={`od-status-select st-${order.orderStatus}`}
                                value={order.orderStatus}
                                onChange={(e) => handleOrderStatusChange(order, e.target.value)}
                                aria-label={`Status for order ${shortId}`}
                              >
                                {ORDER_STATUSES.map(st => (
                                  <option key={st} value={st}>{st.charAt(0).toUpperCase() + st.slice(1)}</option>
                                ))}
                              </select>
                              )}
                            </td>
                          </tr>

                          {expanded && (
                            <tr className="od-detail-row">
                              <td colSpan={7}>
                                <div className="od-detail">
                                  <div className="od-detail-items">
                                    <h4>Items ({items.length})</h4>
                                    <ul>
                                      {items.map((item, i) => {
                                        const img = getOrderItemImage(item);
                                        const gp = item.product && typeof item.product === 'object' ? item.product.getPrintName : null;
                                        return (
                                          <li key={i}>
                                            <span className="od-detail-thumb">
                                              {img ? <img src={getImageUrl(img)} alt="" loading="lazy" /> : <FiPackage />}
                                            </span>
                                            <div className="od-detail-info">
                                              <strong>{getOrderItemName(item)}</strong>
                                              <div className="od-detail-chips">
                                                {item.size && <span className="pm-chip">Size {item.size}</span>}
                                                {item.color && <span className="pm-chip">{item.color}</span>}
                                                {gp && (
                                                  <button type="button" className="od-gp" onClick={() => copyText(gp, 'GetPrint name copied')} title="Copy GetPrint name">
                                                    <code>{gp}</code> <FiCopy />
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                            <div className="od-detail-price">
                                              <span>{item.quantity} × {formatPrice(item.price, currency)}</span>
                                              <strong>{formatPrice((item.price || 0) * (item.quantity || 0), currency)}</strong>
                                            </div>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  </div>

                                  <div className="od-detail-side">
                                    <div className="od-panel">
                                      <div className="od-panel-head">
                                        <h4><FiMapPin /> Shipping address</h4>
                                        {addr && (
                                          <button type="button" className="pm-link-btn" onClick={() =>
                                            copyText([addr.name, ...addr.lines, addr.phone].filter(Boolean).join('\n'), 'Address copied')}>
                                            <FiCopy /> Copy
                                          </button>
                                        )}
                                      </div>
                                      {addr ? (
                                        <address>
                                          {addr.name && <strong>{addr.name}</strong>}
                                          {addr.lines.map((l, i) => <span key={i}>{l}</span>)}
                                          {addr.phone && <a href={`tel:${addr.phone}`} onClick={(e) => e.stopPropagation()}><FiPhone /> {addr.phone}</a>}
                                        </address>
                                      ) : (
                                        <p className="pm-muted">No address on this order</p>
                                      )}
                                    </div>

                                    <div className="od-panel">
                                      <div className="od-panel-head">
                                        <h4><FiCreditCard /> Payment</h4>
                                      </div>
                                      <dl className="im-details">
                                        <dt>Method</dt><dd>{isCod ? 'Cash on delivery' : (order.paymentMethod || '—').toUpperCase()}</dd>
                                        <dt>Status</dt><dd><span className={`od-pay-pill ${order.paymentStatus}`}>{payLabel}</span></dd>
                                        {checkoutReason && (
                                          <><dt>Why unpaid</dt><dd><strong>{checkoutReason.label}</strong> — {checkoutReason.detail}</dd></>
                                        )}
                                        {!checkoutReason && order.paymentFailureReason && order.paymentStatus !== 'completed' && (
                                          <><dt>Reason</dt><dd>{order.paymentFailureReason}</dd></>
                                        )}
                                        {order.paymentStartedAt && order.paymentStatus !== 'completed' && (
                                          <><dt>Payment opened</dt><dd>{new Date(order.paymentStartedAt).toLocaleString()}</dd></>
                                        )}
                                        <dt>Total</dt><dd>{formatPrice(order.totalAmount, currency)}</dd>
                                        {order.paidAmount > 0 && <><dt>Paid</dt><dd>{formatPrice(order.paidAmount, currency)}</dd></>}
                                        {order.chargedCurrency && order.chargedCurrency !== currency && order.chargedAmount > 0 && (
                                          <><dt>Charged</dt><dd>{formatPrice(order.chargedAmount, order.chargedCurrency)} via gateway</dd></>
                                        )}
                                        {order.couponCode && <><dt>Coupon</dt><dd><code>{order.couponCode}</code></dd></>}
                                        {order.paymentId && <><dt>Payment ID</dt><dd className="od-mono">{order.paymentId}</dd></>}
                                      </dl>
                                    </div>

                                    <div className="od-meta-line">
                                      <span>Order ID</span>
                                      <button type="button" className="od-gp" onClick={() => copyText(order._id, 'Order ID copied')} title="Copy full order ID">
                                        <code>{order._id}</code> <FiCopy />
                                      </button>
                                    </div>
                                    {order.user?.email && (
                                      <div className="od-meta-line">
                                        <span>Email</span>
                                        <a href={`mailto:${order.user.email}`}>{order.user.email}</a>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {filteredOrders.length > orderVisibleCount && (
              <div className="pm-load-more">
                <button type="button" onClick={() => setOrderVisibleCount(c => c + ORDERS_PAGE_SIZE)}>
                  Load {Math.min(ORDERS_PAGE_SIZE, filteredOrders.length - orderVisibleCount)} more
                </button>
                <button type="button" className="pm-link-btn" onClick={() => setOrderVisibleCount(filteredOrders.length)}>
                  Show all
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'reviews' && (
          <div className="reviews-management rv">
            <div className="rv-header">
              <div>
                <h2>Reviews</h2>
                <p className="rv-subtitle">Moderate customer reviews and control whether they appear on the storefront.</p>
              </div>
              <label className={`rv-visibility ${reviewsEnabled ? 'on' : 'off'}`}>
                <input
                  type="checkbox"
                  checked={reviewsEnabled}
                  onChange={handleToggleReviewsEnabled}
                />
                <span className="of-switch-track" aria-hidden="true" />
                <span className="rv-visibility-text">
                  <strong>{reviewsEnabled ? 'Visible on storefront' : 'Hidden from storefront'}</strong>
                  <small>{reviewsEnabled ? 'Customers can see and write reviews' : 'Turn on to show reviews to customers'}</small>
                </span>
              </label>
            </div>

            {/* Overview */}
            <div className="rv-overview">
              <div className="rv-score">
                <div className="rv-score-num">{reviewStats.avg ? reviewStats.avg.toFixed(1) : '–'}</div>
                {renderStars(reviewStats.avg, 'md')}
                <div className="rv-score-sub">{reviewStats.all} review{reviewStats.all === 1 ? '' : 's'}</div>
              </div>
              <div className="rv-dist" aria-label="Rating distribution">
                {[5, 4, 3, 2, 1].map(n => {
                  const count = reviewStats.dist[n - 1];
                  const pct = reviewStats.all ? (count / reviewStats.all) * 100 : 0;
                  const active = reviewRatingFilter === String(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      className={`rv-dist-row ${active ? 'active' : ''}`}
                      onClick={() => setReviewRatingFilter(active ? 'all' : String(n))}
                      title={`Show ${n}-star reviews`}
                    >
                      <span className="rv-dist-label">{n}<FiStar /></span>
                      <span className="rv-dist-bar"><span style={{ width: `${pct}%` }} /></span>
                      <span className="rv-dist-count">{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="rv-demo-tools">
                <div className="rv-demo-head">
                  <strong>Demo data</strong>
                  <span className="pm-chip">{reviewStats.demo} demo reviews</span>
                </div>
                <p>Seed sample reviews for testing, or remove every review written by demo accounts.</p>
                <div className="rv-demo-actions">
                  <button type="button" className="cc-btn" onClick={handleAddDemoReviews} title="Add 3-5 demo reviews to all active products">
                    <FiPlus /> Add demo reviews
                  </button>
                  <button type="button" className="cc-btn cc-btn-delete im-text-danger rv-wide" onClick={handleDeleteAllDemoReviews} title="Delete all reviews from demo users" disabled={reviewStats.demo === 0}>
                    <FiTrash2 /> Delete demo reviews
                  </button>
                </div>
              </div>
            </div>

            {/* Status tabs */}
            <div className="rv-tabs" role="tablist" aria-label="Review status">
              {[
                { key: 'all', label: 'All' },
                { key: 'pending', label: 'Pending', tone: 'warn' },
                { key: 'approved', label: 'Approved' },
                { key: 'hidden', label: 'Hidden' },
                { key: 'demo', label: 'Demo' }
              ].map(({ key, label, tone }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={reviewStatusFilter === key}
                  className={`rv-tab ${reviewStatusFilter === key ? 'active' : ''}`}
                  onClick={() => setReviewStatusFilter(key)}
                >
                  {label}
                  <span className={`rv-tab-count ${tone && reviewStats[key] > 0 ? `tone-${tone}` : ''}`}>{reviewStats[key]}</span>
                </button>
              ))}
            </div>

            {/* Toolbar */}
            <div className="pm-toolbar rv-toolbar">
              <div className="pm-search">
                <FiSearch className="pm-search-icon" />
                <input
                  type="search"
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  placeholder="Search reviewer, email, product or comment…"
                  aria-label="Search reviews"
                />
                {reviewSearch && (
                  <button type="button" className="pm-search-clear" onClick={() => setReviewSearch('')} aria-label="Clear search">
                    <FiX />
                  </button>
                )}
              </div>
              <select className="pm-select" value={reviewRatingFilter} onChange={(e) => setReviewRatingFilter(e.target.value)} aria-label="Filter by rating">
                <option value="all">All ratings</option>
                {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}
              </select>
              <select className="pm-select" value={reviewSort} onChange={(e) => setReviewSort(e.target.value)} aria-label="Sort reviews">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="pendingFirst">Pending first</option>
                <option value="highest">Highest rated</option>
                <option value="lowest">Lowest rated</option>
              </select>
            </div>

            <div className="pm-result-bar">
              <span>
                Showing <strong>{Math.min(reviewVisibleCount, filteredReviews.length)}</strong> of <strong>{filteredReviews.length}</strong>
                {filteredReviews.length !== allReviews.length && <> (filtered from {allReviews.length})</>}
              </span>
              {reviewFiltersActive && (
                <button type="button" className="pm-link-btn" onClick={resetReviewFilters}><FiX /> Clear filters</button>
              )}
            </div>

            {allReviews.length === 0 ? (
              <div className="pm-empty">
                <FiStar />
                <p>No reviews yet. They'll appear here once customers start writing them.</p>
              </div>
            ) : filteredReviews.length === 0 ? (
              <div className="pm-empty">
                {reviewStatusFilter === 'pending' && !reviewSearch && reviewRatingFilter === 'all' ? (
                  <>
                    <FiCheckCircle />
                    <p>All caught up — no reviews waiting for approval.</p>
                  </>
                ) : (
                  <>
                    <FiSearch />
                    <p>No reviews match your filters.</p>
                    <button type="button" className="pm-link-btn" onClick={resetReviewFilters}>Clear filters</button>
                  </>
                )}
              </div>
            ) : (
              <div className="rv-list">
                {filteredReviews.slice(0, reviewVisibleCount).map((review) => {
                  const status = getReviewStatus(review);
                  const demo = isDemoReview(review);
                  const name = review.user?.name || 'Deleted user';
                  const expanded = expandedReviews.has(review._id);
                  const long = (review.comment || '').length > 260;
                  return (
                    <article key={review._id} className={`rv-card status-${status}`}>
                      <div className="rv-avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</div>
                      <div className="rv-main">
                        <div className="rv-top">
                          <div className="rv-who">
                            <strong>{name}</strong>
                            {demo && <span className="rv-demo-tag">Demo</span>}
                            {review.user?.email && <span className="rv-email">{review.user.email}</span>}
                          </div>
                          <span className={`rv-status ${status}`}>
                            {status === 'pending' ? 'Pending' : status === 'hidden' ? 'Hidden' : 'Approved'}
                          </span>
                        </div>
                        <div className="rv-sub">
                          {renderStars(review.rating)}
                          <span className="rv-dot">·</span>
                          <span className="rv-product" title={review.product?.name}><FiPackage /> {review.product?.name || 'Deleted product'}</span>
                          <span className="rv-dot">·</span>
                          <time dateTime={review.createdAt} title={review.createdAt ? new Date(review.createdAt).toLocaleString() : ''}>
                            {formatRelativeDate(review.createdAt)}
                          </time>
                        </div>
                        <p className={`rv-comment ${long && !expanded ? 'clamped' : ''}`}>{review.comment}</p>
                        {long && (
                          <button
                            type="button"
                            className="pm-link-btn rv-more"
                            onClick={() => setExpandedReviews(prev => {
                              const next = new Set(prev);
                              if (next.has(review._id)) next.delete(review._id); else next.add(review._id);
                              return next;
                            })}
                          >
                            {expanded ? 'Show less' : 'Show more'}
                          </button>
                        )}
                        <div className="rv-actions">
                          {!review.isApproved && (
                            <button type="button" className="cc-btn rv-approve" onClick={() => handleApproveReview(review._id)}>
                              <FiCheck /> Approve
                            </button>
                          )}
                          <button
                            type="button"
                            className={`cc-btn ${review.isDisabled === true ? 'cc-btn-enable' : 'cc-btn-disable'}`}
                            onClick={() => handleToggleReview(review._id)}
                          >
                            {review.isDisabled === true ? <><FiEye /> Show</> : <><FiEyeOff /> Hide</>}
                          </button>
                          <button
                            type="button"
                            className="cc-btn cc-btn-delete"
                            onClick={() => handleDeleteReview(review._id)}
                            title="Delete review"
                            aria-label={`Delete review by ${name}`}
                          >
                            <FiTrash2 />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {filteredReviews.length > reviewVisibleCount && (
              <div className="pm-load-more">
                <button type="button" onClick={() => setReviewVisibleCount(c => c + REVIEWS_PAGE_SIZE)}>
                  Load {Math.min(REVIEWS_PAGE_SIZE, filteredReviews.length - reviewVisibleCount)} more
                </button>
                <button type="button" className="pm-link-btn" onClick={() => setReviewVisibleCount(filteredReviews.length)}>
                  Show all
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'images' && (
          <div className="images-management im">
            <div className="im-header">
              <div>
                <h2>Image Library</h2>
                <p className="im-subtitle">Upload images, set the site logo and manage the home page carousel.</p>
              </div>
              <label htmlFor="image-upload" className={`im-primary-btn ${uploading ? 'disabled' : ''}`}>
                <FiUploadCloud /> {uploading ? 'Uploading…' : 'Upload images'}
              </label>
            </div>

            {/* Drop zone */}
            <div
              className={`im-dropzone ${imageDragOver ? 'drag-over' : ''} ${uploading ? 'uploading' : ''}`}
              onDragOver={(e) => { e.preventDefault(); if (!imageDragOver) setImageDragOver(true); }}
              onDragEnter={(e) => { e.preventDefault(); setImageDragOver(true); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setImageDragOver(false); }}
              onDrop={handleImageDrop}
            >
              <input
                type="file"
                id="image-upload"
                multiple
                accept="image/*"
                onChange={handleImageUpload}
                disabled={uploading}
                style={{ display: 'none' }}
              />
              <div className="im-drop-icon">
                {uploading ? <span className="im-spinner" aria-hidden="true" /> : <FiUploadCloud />}
              </div>
              <div className="im-drop-text">
                <strong>
                  {uploading ? 'Uploading images…' : imageDragOver ? 'Drop to upload' : 'Drag & drop images here'}
                </strong>
                {!uploading && (
                  <span>
                    or <label htmlFor="image-upload" className="im-link">browse your computer</label>
                  </span>
                )}
              </div>
              <div className="im-drop-hints">
                <span>JPG, PNG, WebP</span>
                <span>Max 5 MB each</span>
                <span>Multiple files OK</span>
              </div>
            </div>

            {/* Brand row: logo + carousel guide */}
            <div className="im-brand-row">
              <section className="im-card">
                <div className="im-card-head">
                  <h3>Website logo</h3>
                  {logo && (
                    <button type="button" className="cc-btn cc-btn-delete im-text-danger" onClick={handleRemoveLogo} title="Remove logo">
                      <FiTrash2 /> Remove
                    </button>
                  )}
                </div>
                <div className="im-logo-body">
                  <div className={`im-logo-preview ${logo ? '' : 'empty'}`}>
                    {logo ? (
                      <img src={getImageUrl(logo)} alt="Current logo" />
                    ) : (
                      <span><FiImage /> No logo set</span>
                    )}
                  </div>
                  <ul className="im-guide">
                    <li><FiCheckCircle /> 200–300 px wide</li>
                    <li><FiCheckCircle /> Transparent PNG recommended</li>
                    <li><FiCheckCircle /> Shown in the navigation bar</li>
                  </ul>
                </div>
                {!logo && <p className="im-help">Hover an image in the library below and choose <strong>Set as logo</strong>.</p>}
              </section>

              <section className="im-card">
                <div className="im-card-head">
                  <h3>Carousel image requirements</h3>
                </div>
                <div className="im-ratio-demo" aria-hidden="true">
                  <div className="im-ratio-box"><span>16 : 9</span></div>
                </div>
                <ul className="im-guide">
                  <li><FiCheckCircle /> Optimal 1920 × 1080 px</li>
                  <li><FiCheckCircle /> Minimum 1200 × 675 px</li>
                  <li><FiAlertTriangle className="warn" /> Images not close to 16:9 are rejected</li>
                </ul>
              </section>
            </div>

            {/* Carousel items */}
            <section className="im-section">
              <div className="im-section-head">
                <h3>Home page carousel</h3>
                <span className="cc-count-badge">{carouselItems.length} {carouselItems.length === 1 ? 'slide' : 'slides'}</span>
              </div>
              {carouselItems.length > 0 ? (
                <div className="im-carousel-grid">
                  {carouselItems.map((item, idx) => {
                    const key = `carousel-${item._id}`;
                    return (
                      <div key={item._id} className="im-slide">
                        <div className="im-slide-media">
                          {brokenImages.has(key) ? (
                            <div className="im-broken"><FiAlertTriangle /> Image not found</div>
                          ) : (
                            <img
                              src={getImageUrl(item.imageUrl)}
                              alt={item.name || 'Carousel item'}
                              loading="lazy"
                              onError={() => markImageBroken(key)}
                            />
                          )}
                          <span className="im-slide-index">#{idx + 1}</span>
                          <span className="im-slide-cta">{item.buttonText || 'Shop Now'}</span>
                        </div>
                        <div className="im-slide-body">
                          <strong className="im-slide-name" title={item.name}>{item.name || 'Unnamed'}</strong>
                          <div className="im-slide-meta">
                            <span className="pm-chip">{item.productIds?.length || 0} products</span>
                            {Array.isArray(item.countries) && item.countries.length > 0 ? (
                              <span className="pm-chip" title={item.countries.join(', ')}>
                                <FiGlobe /> {item.countries.length <= 2 ? item.countries.join(', ') : `${item.countries.length} countries`}
                              </span>
                            ) : (
                              <span className="pm-chip"><FiGlobe /> All countries</span>
                            )}
                          </div>
                        </div>
                        <div className="im-slide-actions">
                          <button type="button" className="cc-btn cc-btn-edit pm-grow" onClick={() => handleEditCarouselItem(item)}>
                            <FiEdit2 /> Edit
                          </button>
                          <button type="button" className="cc-btn cc-btn-delete" onClick={() => handleDeleteCarouselItem(item._id)} title="Delete slide" aria-label={`Delete slide ${item.name || ''}`}>
                            <FiTrash2 />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="pm-empty">
                  <FiLayers />
                  <p>No carousel slides yet. Hover a 16:9 image below and choose <strong>Add to carousel</strong>.</p>
                </div>
              )}
            </section>

            {/* Library */}
            <section className="im-section">
              <div className="im-section-head">
                <h3>All uploaded images</h3>
                <span className="cc-count-badge">{filteredUploadedImages.length} images</span>
              </div>

              <div className="pm-toolbar im-toolbar">
                <div className="pm-search">
                  <FiSearch className="pm-search-icon" />
                  <input
                    type="search"
                    value={imageSearch}
                    onChange={(e) => setImageSearch(e.target.value)}
                    placeholder="Search by file name…"
                    aria-label="Search images"
                  />
                  {imageSearch && (
                    <button type="button" className="pm-search-clear" onClick={() => setImageSearch('')} aria-label="Clear search">
                      <FiX />
                    </button>
                  )}
                </div>
                <div className="pm-view-toggle im-seg" role="radiogroup" aria-label="Filter images">
                  {[['all', 'All'], ['carousel', '16:9 ready']].map(([val, label]) => (
                    <button key={val} type="button" role="radio" aria-checked={imageFilter === val}
                      className={imageFilter === val ? 'active' : ''} onClick={() => setImageFilter(val)}>
                      {label}
                    </button>
                  ))}
                </div>
                <select className="pm-select" value={imageSort} onChange={(e) => setImageSort(e.target.value)} aria-label="Sort images">
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="name">Name A → Z</option>
                  <option value="largest">Largest file</option>
                </select>
              </div>

              {filteredUploadedImages.length === 0 ? (
                <div className="pm-empty">
                  <FiImage />
                  <p>No images uploaded yet. Drop some files above to get started.</p>
                </div>
              ) : visibleLibraryImages.length === 0 ? (
                <div className="pm-empty">
                  <FiSearch />
                  <p>No images match your search.</p>
                  <button type="button" className="pm-link-btn" onClick={() => { setImageSearch(''); setImageFilter('all'); }}>Clear filters</button>
                </div>
              ) : (
                <div className="im-grid">
                  {visibleLibraryImages.map((image, index) => {
                    const url = image.url || image;
                    const key = image.publicId || url;
                    const ready = isCarouselReady(image);
                    const isLogo = logo && getImageUrl(logo) === getImageUrl(url);
                    return (
                      <div key={key || index} className="im-tile">
                        <div className="im-tile-media" onClick={() => setPreviewImage(image)}>
                          {brokenImages.has(key) ? (
                            <div className="im-broken"><FiAlertTriangle /> Failed to load</div>
                          ) : (
                            <img
                              src={getImageUrl(url)}
                              alt={image.filename || `Image ${index + 1}`}
                              loading="lazy"
                              onError={() => markImageBroken(key)}
                            />
                          )}
                          <div className="im-tile-badges">
                            {isLogo && <span className="pm-badge im-badge-logo">Logo</span>}
                            {ready === true && <span className="pm-badge im-badge-ready">16:9</span>}
                          </div>
                          <div className="im-tile-overlay" onClick={(e) => e.stopPropagation()}>
                            <button type="button" onClick={() => setPreviewImage(image)} title="Preview" aria-label="Preview"><FiMaximize2 /></button>
                            <button type="button" onClick={() => copyImageUrl(url)} title="Copy URL" aria-label="Copy URL"><FiCopy /></button>
                            <button type="button" onClick={() => handleSetLogo(url)} title="Set as logo" aria-label="Set as logo" disabled={isLogo}><FiAward /></button>
                            <button type="button" onClick={() => handleCreateCarouselItem(url)} title={ready === false ? 'Not 16:9 — will be rejected' : 'Add to carousel'} aria-label="Add to carousel" className={ready === false ? 'dim' : ''}><FiLayers /></button>
                            <button type="button" onClick={() => handleDeleteImage(image)} title="Delete" aria-label="Delete" className="danger"><FiTrash2 /></button>
                          </div>
                        </div>
                        <div className="im-tile-info">
                          <span className="im-tile-name" title={image.filename}>{image.filename || 'Image'}</span>
                          <span className="im-tile-meta">
                            {image.width && image.height ? `${image.width}×${image.height}` : ''}
                            {image.bytes ? ` · ${formatBytes(image.bytes)}` : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Lightbox preview */}
            {previewImage && (() => {
              const url = previewImage.url || previewImage;
              const ready = isCarouselReady(previewImage);
              return (
                <div className="im-lightbox" onClick={() => setPreviewImage(null)} role="dialog" aria-modal="true" aria-label="Image preview">
                  <div className="im-lightbox-inner" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="im-lightbox-close" onClick={() => setPreviewImage(null)} aria-label="Close preview"><FiX /></button>
                    <div className="im-lightbox-media">
                      <img src={getImageUrl(url)} alt={previewImage.filename || 'Preview'} />
                    </div>
                    <div className="im-lightbox-side">
                      <h4 title={previewImage.filename}>{previewImage.filename || 'Image'}</h4>
                      <dl className="im-details">
                        {previewImage.width && <><dt>Dimensions</dt><dd>{previewImage.width} × {previewImage.height}px</dd></>}
                        {previewImage.bytes != null && <><dt>Size</dt><dd>{formatBytes(previewImage.bytes)}</dd></>}
                        {previewImage.format && <><dt>Format</dt><dd>{previewImage.format.toUpperCase()}</dd></>}
                        {previewImage.uploadDate && <><dt>Uploaded</dt><dd>{new Date(previewImage.uploadDate).toLocaleString()}</dd></>}
                        {ready !== null && (
                          <><dt>Carousel</dt><dd className={ready ? 'ok' : 'bad'}>{ready ? 'Ready (16:9)' : 'Not 16:9 / too small'}</dd></>
                        )}
                      </dl>
                      <div className="im-lightbox-actions">
                        <button type="button" className="cc-btn" onClick={() => copyImageUrl(url)}><FiCopy /> Copy URL</button>
                        <button type="button" className="cc-btn" onClick={() => handleSetLogo(url)}><FiAward /> Set as logo</button>
                        <button type="button" className="cc-btn" onClick={() => { setPreviewImage(null); handleCreateCarouselItem(url); }}><FiLayers /> Add to carousel</button>
                        <button type="button" className="cc-btn cc-btn-delete im-text-danger" onClick={() => { setPreviewImage(null); handleDeleteImage(previewImage); }}><FiTrash2 /> Delete</button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {activeTab === 'products' && (
          <div className="products-management">
            <div className="products-header">
              <div>
                <h2>Products Management</h2>
                <p className="pm-subtitle">Search, filter and manage every product in your catalogue.</p>
              </div>
              <button
                onClick={() => {
                  setShowProductForm(true);
                  setEditingProduct(null);
                  setProductForm({
                    name: '',
                    description: '',
                    price: '',
                    discountPrice: '',
                    category: '',
                    subcategory: '',
                    images: [],
                    sizes: [],
                    colors: [],
                    getPrintName: '',
                    isTrending: false,
                    pricingByCountry: [],
                    alsoInCategories: []
                  });
                }}
                className="add-product-btn"
              >
                <FiPlus /> Add New Product
              </button>
            </div>

            {showProductForm && (() => {
              const closeProductForm = () => {
                setShowProductForm(false);
                setEditingProduct(null);
              };

              const SIZE_OPTIONS = productForm.category === 'Kids'
                ? ['0-1 yr(20)', '1-2 yr(22)', '2-3 yr(24)', '3-4 yr(26)', '5-6 yr(28)', '7-8 yr(30)', '9-10 yr(32)', '11-12 yr(34)']
                : ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL'];
              const QUICK_SIZES = productForm.category === 'Kids' ? SIZE_OPTIONS : ['S', 'M', 'L', 'XL', '2XL'];

              // Pricing feedback
              const priceNum = parseFloat(productForm.price);
              const discountNum = parseFloat(productForm.discountPrice);
              const hasBothPrices = priceNum > 0 && discountNum > 0;
              const discountInvalid = hasBothPrices && discountNum >= priceNum;
              const discountPct = hasBothPrices && !discountInvalid
                ? Math.round((1 - discountNum / priceNum) * 100)
                : 0;

              // Category lookups
              const selectedCategoryObj = categories.find(cat => cat.name === productForm.category);
              const selectedSubcategoryObj = selectedCategoryObj?.subcategories?.find(
                sub => sub.slug === productForm.subcategory
              );
              const subcategoryColors = (selectedSubcategoryObj?.colors || []).filter(c => c && c.trim() !== '');

              // Cross-listing in the opposite gender's matching subcategory
              const otherGender = productForm.category === 'Men' ? 'Women' : productForm.category === 'Women' ? 'Men' : null;
              const otherSubcategory = otherGender && productForm.subcategory
                ? categories.find(cat => cat.name === otherGender)?.subcategories?.find(
                    sub => sub.slug === productForm.subcategory && sub.isActive
                  )
                : null;
              const crossListed = otherSubcategory
                ? (productForm.alsoInCategories || []).some(
                    item => item.category === otherGender && item.subcategory === productForm.subcategory
                  )
                : false;
              const toggleCrossListing = (checked) => {
                const currentAlsoIn = productForm.alsoInCategories || [];
                const without = currentAlsoIn.filter(
                  item => !(item.category === otherGender && item.subcategory === productForm.subcategory)
                );
                setProductForm({
                  ...productForm,
                  alsoInCategories: checked
                    ? [...without, { category: otherGender, subcategory: productForm.subcategory }]
                    : without
                });
              };

              // Sizes
              const totalStock = productForm.sizes.reduce((sum, s) => sum + (parseInt(s.stock) || 0), 0);
              const updateSize = (index, patch) => {
                const newSizes = [...productForm.sizes];
                newSizes[index] = { ...newSizes[index], ...patch };
                setProductForm({ ...productForm, sizes: newSizes });
              };
              const addQuickSizes = () => {
                const existing = new Set(productForm.sizes.map(s => s.size));
                const toAdd = QUICK_SIZES.filter(s => !existing.has(s)).map(size => ({ size, price: '', discountPrice: '', stock: 0 }));
                if (toAdd.length === 0) {
                  toast.info('All common sizes are already added');
                  return;
                }
                setProductForm({
                  ...productForm,
                  sizes: [...productForm.sizes.filter(s => s.size), ...toAdd]
                });
              };

              // Colours
              const colorName = (c) => (typeof c === 'string' ? c : (c?.color || ''));
              const selectedColorCount = productForm.colors.length;
              const imageCount = productForm.colors.reduce(
                (sum, c) => sum + (typeof c === 'object' ? (c.images || []).length : 0), 0
              );
              const toggleColor = (color, checked) => {
                const isSelected = productForm.colors.some(c => colorName(c) === color);
                if (checked && !isSelected) {
                  setProductForm({ ...productForm, colors: [...productForm.colors, { color, images: [] }] });
                } else if (!checked) {
                  setProductForm({ ...productForm, colors: productForm.colors.filter(c => colorName(c) !== color) });
                }
              };
              const addImagesToColor = (color, urls) => {
                // Functional update so edits made while an upload is in flight are not lost
                setProductForm(prev => ({
                  ...prev,
                  colors: prev.colors.map(c => {
                    if (colorName(c) !== color) return c;
                    return typeof c === 'object'
                      ? { ...c, images: [...(c.images || []), ...urls] }
                      : { color, images: urls };
                  })
                }));
              };
              const removeColorImage = (color, imgIndex) => {
                setProductForm({
                  ...productForm,
                  colors: productForm.colors.map(c =>
                    colorName(c) === color && typeof c === 'object'
                      ? { ...c, images: c.images.filter((_, i) => i !== imgIndex) }
                      : c
                  )
                });
              };
              const uploadColorImages = async (color, inputEl) => {
                const files = Array.from(inputEl.files || []);
                if (files.length === 0) return;
                setUploading(true);
                try {
                  const formData = new FormData();
                  const headers = {
                    Authorization: `Bearer ${localStorage.getItem('token')}`,
                    'Content-Type': 'multipart/form-data'
                  };
                  if (files.length === 1) {
                    formData.append('image', files[0]);
                    const res = await api.post('/api/upload/single', formData, { headers });
                    addImagesToColor(color, [getImageUrl(res.data.imageUrl)]);
                    toast.success('Image uploaded for ' + color);
                  } else {
                    files.forEach(file => formData.append('images', file));
                    const res = await api.post('/api/upload/multiple', formData, { headers });
                    const newImages = res.data.images.map(img => getImageUrl(img.url));
                    addImagesToColor(color, newImages);
                    toast.success(`${newImages.length} images uploaded for ${color}`);
                  }
                  fetchImages();
                } catch (error) {
                  toast.error('Error uploading images');
                } finally {
                  inputEl.value = '';
                  setUploading(false);
                }
              };

              // Country pricing
              const updateCountryPricing = (countryIndex, patch) => {
                const newPricing = [...productForm.pricingByCountry];
                newPricing[countryIndex] = { ...newPricing[countryIndex], ...patch };
                setProductForm({ ...productForm, pricingByCountry: newPricing });
              };
              const updateCountrySize = (countryIndex, sizeIndex, patch) => {
                const newSizes = [...(productForm.pricingByCountry[countryIndex].sizes || [])];
                newSizes[sizeIndex] = { ...newSizes[sizeIndex], ...patch };
                updateCountryPricing(countryIndex, { sizes: newSizes });
              };
              const sortedCountries = [...countryCurrencies].sort(
                (a, b) => (a.order || 0) - (b.order || 0) || a.country.localeCompare(b.country)
              );

              const descriptionLength = (productForm.description || '').length;

              // Section navigation (tab bar under the header)
              const countryCount = (productForm.pricingByCountry || []).length;
              const PF_SECTIONS = [
                { key: 'basics', label: 'Details', Icon: FiPackage,
                  status: productForm.name && productForm.getPrintName && productForm.description ? 'done' : 'todo' },
                { key: 'pricing', label: 'Pricing', Icon: FiTag,
                  status: discountInvalid ? 'error' : productForm.price ? 'done' : 'todo' },
                { key: 'category', label: 'Category', Icon: FiFolder,
                  status: productForm.category && productForm.subcategory ? 'done' : 'todo' },
                { key: 'sizes', label: 'Sizes', Icon: FiLayers,
                  count: productForm.sizes.length, status: productForm.sizes.length ? 'done' : 'optional' },
                { key: 'colors', label: 'Colours', Icon: FiImage,
                  count: selectedColorCount, status: selectedColorCount ? 'done' : 'optional' },
                { key: 'countries', label: 'Countries', Icon: FiGlobe,
                  count: countryCount, status: countryCount ? 'done' : 'optional' },
                { key: 'visibility', label: 'Visibility', Icon: FiTrendingUp,
                  status: 'optional' }
              ];
              const scrollToSection = (key) => {
                const body = pfBodyRef.current;
                const el = body?.querySelector(`[data-pf-section="${key}"]`);
                if (!body || !el) return;
                setPfActiveSection(key);
                body.scrollTo({ top: el.offsetTop - 12, behavior: 'smooth' });
              };
              const handleBodyScroll = (e) => {
                const body = e.currentTarget;
                const sections = body.querySelectorAll('[data-pf-section]');
                let current = sections[0]?.dataset.pfSection;
                // At the very bottom, the last section is active even if it is short
                if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) {
                  current = sections[sections.length - 1]?.dataset.pfSection;
                } else {
                  sections.forEach(sec => {
                    if (sec.offsetTop - 40 <= body.scrollTop) current = sec.dataset.pfSection;
                  });
                }
                if (current && current !== pfActiveSection) setPfActiveSection(current);
              };

              return createPortal(
                <div className="pf-overlay" role="dialog" aria-modal="true" aria-labelledby="pf-title">
                  <div className="pf">
                    {/* Header */}
                    <header className="pf-header">
                      <div className="pf-header-text">
                        <span className="pf-eyebrow">{editingProduct ? 'Edit product' : 'New product'}</span>
                        <h3 id="pf-title">{productForm.name?.trim() || (editingProduct ? 'Edit Product' : 'Add New Product')}</h3>
                        {(productForm.category || selectedSubcategoryObj) && (
                          <div className="pf-crumbs">
                            {productForm.category && <span>{productForm.category}</span>}
                            {selectedSubcategoryObj && (<><FiChevronRight /><span>{selectedSubcategoryObj.name}</span></>)}
                            {crossListed && <span className="pf-pill">+ {otherGender}</span>}
                          </div>
                        )}
                      </div>
                      <button type="button" className="pf-close" onClick={closeProductForm} aria-label="Close">
                        <FiX />
                      </button>
                    </header>

                    <nav className="pf-nav" aria-label="Form sections">
                      {PF_SECTIONS.map(({ key, label, Icon, status, count }) => (
                        <button
                          key={key}
                          type="button"
                          className={`pf-nav-item ${pfActiveSection === key ? 'is-active' : ''} is-${status}`}
                          onClick={() => scrollToSection(key)}
                          aria-current={pfActiveSection === key ? 'true' : undefined}
                        >
                          <Icon className="pf-nav-icon" />
                          <span>{label}</span>
                          {count > 0 ? (
                            <span className="pf-nav-count">{count}</span>
                          ) : status === 'done' ? (
                            <FiCheckCircle className="pf-nav-status" aria-label="Complete" />
                          ) : status === 'error' ? (
                            <FiAlertTriangle className="pf-nav-status" aria-label="Needs attention" />
                          ) : status === 'todo' ? (
                            <span className="pf-nav-dot" aria-label="Required" />
                          ) : null}
                        </button>
                      ))}
                    </nav>

                    <form onSubmit={handleSubmitProduct} className="pf-form">
                      <div className="pf-body" ref={pfBodyRef} onScroll={handleBodyScroll}>
                        {/* ---------- Basics ---------- */}
                        <section className="pf-section" data-pf-section="basics">
                          <div className="pf-section-head">
                            <span className="pf-section-icon"><FiPackage /></span>
                            <div>
                              <h4>Basic details</h4>
                              <p>Name shown to customers and the print reference used for fulfilment.</p>
                            </div>
                          </div>
                          <div className="pf-grid">
                            <div className="pf-field">
                              <label htmlFor="pf-name">Product name <span className="pf-req">*</span></label>
                              <input id="pf-name" type="text" name="name" value={productForm.name} onChange={handleProductFormChange} required placeholder="e.g. Together Heart Hands Oversized T-Shirt" />
                            </div>
                            <div className="pf-field">
                              <label htmlFor="pf-getprint">GetPrint name <span className="pf-req">*</span></label>
                              <input id="pf-getprint" type="text" name="getPrintName" value={productForm.getPrintName} onChange={handleProductFormChange} required placeholder="Design name at the print partner" />
                            </div>
                          </div>
                          <div className="pf-field">
                            <div className="pf-label-row">
                              <label htmlFor="pf-desc">Description <span className="pf-req">*</span></label>
                              <span className="pf-counter">{descriptionLength} characters</span>
                            </div>
                            <textarea id="pf-desc" name="description" value={productForm.description} onChange={handleProductFormChange} required rows="5" placeholder="Fabric, fit, print details, care instructions…" />
                          </div>
                        </section>

                        {/* ---------- Pricing ---------- */}
                        <section className="pf-section" data-pf-section="pricing">
                          <div className="pf-section-head">
                            <span className="pf-section-icon"><FiTag /></span>
                            <div>
                              <h4>Pricing</h4>
                              <p>Default price in ₹. Leave the sale price empty if the product isn’t discounted.</p>
                            </div>
                          </div>
                          <div className="pf-grid">
                            <div className="pf-field">
                              <label htmlFor="pf-price">Price <span className="pf-req">*</span></label>
                              <div className="pf-affix">
                                <span className="pf-affix-label">₹</span>
                                <input id="pf-price" type="number" name="price" value={productForm.price} onChange={handleProductFormChange} required min="0" step="0.01" placeholder="0.00" />
                              </div>
                            </div>
                            <div className="pf-field">
                              <div className="pf-label-row">
                                <label htmlFor="pf-discount">Sale price</label>
                                {discountPct > 0 && <span className="pf-badge pf-badge-good">{discountPct}% off</span>}
                              </div>
                              <div className={`pf-affix ${discountInvalid ? 'is-invalid' : ''}`}>
                                <span className="pf-affix-label">₹</span>
                                <input id="pf-discount" type="number" name="discountPrice" value={productForm.discountPrice} onChange={handleProductFormChange} min="0" step="0.01" placeholder="Optional" />
                              </div>
                              {discountInvalid && (
                                <small className="pf-error"><FiAlertTriangle /> Sale price should be lower than the price.</small>
                              )}
                            </div>
                          </div>
                        </section>

                        {/* ---------- Category ---------- */}
                        <section className="pf-section" data-pf-section="category">
                          <div className="pf-section-head">
                            <span className="pf-section-icon"><FiFolder /></span>
                            <div>
                              <h4>Category</h4>
                              <p>Where the product appears in the store.</p>
                            </div>
                          </div>
                          <div className="pf-grid">
                            <div className="pf-field">
                              <label htmlFor="pf-category">Category <span className="pf-req">*</span></label>
                              <select id="pf-category" name="category" value={productForm.category} onChange={handleProductFormChange} required>
                                <option value="">Select category</option>
                                {categories
                                  .filter(cat => cat.isActive !== false)
                                  .map(cat => (
                                    <option key={cat._id} value={cat.name}>{cat.name}</option>
                                  ))}
                              </select>
                            </div>
                            <div className="pf-field">
                              <label htmlFor="pf-subcategory">Subcategory <span className="pf-req">*</span></label>
                              <select id="pf-subcategory" name="subcategory" value={productForm.subcategory} onChange={handleProductFormChange} required disabled={!productForm.category}>
                                <option value="">{productForm.category ? 'Select subcategory' : 'Choose a category first'}</option>
                                {selectedCategoryObj?.subcategories
                                  ?.filter(sub => sub.isActive)
                                  .map(sub => (
                                    <option key={sub._id} value={sub.slug}>{sub.name}</option>
                                  ))}
                              </select>
                            </div>
                          </div>

                          {otherSubcategory && (
                            <label className={`pf-check-card ${crossListed ? 'is-on' : ''}`}>
                              <input type="checkbox" checked={crossListed} onChange={(e) => toggleCrossListing(e.target.checked)} />
                              <span className="pf-check-text">
                                <strong>Also list in {otherGender} → {otherSubcategory.name}</strong>
                                <small>Shows the same product in the matching {otherGender.toLowerCase()} subcategory.</small>
                              </span>
                            </label>
                          )}
                        </section>

                        {/* ---------- Sizes ---------- */}
                        <section className="pf-section" data-pf-section="sizes">
                          <div className="pf-section-head">
                            <span className="pf-section-icon"><FiLayers /></span>
                            <div>
                              <h4>Sizes &amp; stock</h4>
                              <p>Leave a size’s price empty to use the default price.</p>
                            </div>
                            {productForm.sizes.length > 0 && (
                              <span className="pf-head-meta">{productForm.sizes.length} sizes · {totalStock} in stock</span>
                            )}
                          </div>

                          {productForm.sizes.length > 0 ? (
                            <div className="pf-table">
                              <div className="pf-table-head pf-size-grid">
                                <span>Size</span><span>Price (₹)</span><span>Sale price (₹)</span><span>Stock</span><span aria-hidden="true" />
                              </div>
                              {productForm.sizes.map((sizeItem, index) => (
                                <div key={index} className="pf-table-row pf-size-grid">
                                  <select aria-label="Size" value={sizeItem.size || ''} onChange={(e) => updateSize(index, { size: e.target.value })}>
                                    <option value="">Size</option>
                                    {SIZE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                                  </select>
                                  <input aria-label="Price" type="number" placeholder={productForm.price || 'Default'} value={sizeItem.price || ''} onChange={(e) => updateSize(index, { price: parseFloat(e.target.value) || '' })} min="0" step="0.01" />
                                  <input aria-label="Sale price" type="number" placeholder={productForm.discountPrice || 'Optional'} value={sizeItem.discountPrice || ''} onChange={(e) => updateSize(index, { discountPrice: parseFloat(e.target.value) || '' })} min="0" step="0.01" />
                                  <input aria-label="Stock" type="number" placeholder="0" value={sizeItem.stock || ''} onChange={(e) => updateSize(index, { stock: parseInt(e.target.value) || 0 })} min="0" className={(parseInt(sizeItem.stock) || 0) === 0 ? 'is-zero' : ''} />
                                  <button type="button" className="pf-icon-btn pf-danger" onClick={() => setProductForm({ ...productForm, sizes: productForm.sizes.filter((_, i) => i !== index) })} aria-label={`Remove size ${sizeItem.size || index + 1}`} title="Remove size">
                                    <FiTrash2 />
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="pf-empty">No sizes yet. Add sizes one at a time, or add the common ones together.</div>
                          )}

                          <div className="pf-actions-row">
                            <button type="button" className="pf-btn-ghost" onClick={() => setProductForm({ ...productForm, sizes: [...productForm.sizes, { size: '', price: '', discountPrice: '', stock: 0 }] })}>
                              <FiPlus /> Add size
                            </button>
                            <button type="button" className="pf-btn-link" onClick={addQuickSizes}>
                              {productForm.category === 'Kids' ? 'Add all kids sizes' : 'Add S – 2XL'}
                            </button>
                          </div>
                        </section>

                        {/* ---------- Colours & images ---------- */}
                        <section className="pf-section" data-pf-section="colors">
                          <div className="pf-section-head">
                            <span className="pf-section-icon"><FiImage /></span>
                            <div>
                              <h4>Colours &amp; images</h4>
                              <p>
                                {selectedSubcategoryObj
                                  ? <>Colours available in <strong>{selectedSubcategoryObj.name}</strong>. Select a colour, then upload its photos.</>
                                  : 'Choose a subcategory to see its colours.'}
                              </p>
                            </div>
                            {selectedColorCount > 0 && (
                              <span className="pf-head-meta">{selectedColorCount} colours · {imageCount} images</span>
                            )}
                          </div>

                          {selectedSubcategoryObj && subcategoryColors.length === 0 && (
                            <div className="pf-empty">This subcategory has no colours set up. Add them under Categories first.</div>
                          )}

                          {subcategoryColors.length > 0 && (
                            <div className="pf-colors">
                              {subcategoryColors.map((color, index) => {
                                const colorItem = productForm.colors.find(c => colorName(c) === color);
                                const isSelected = !!colorItem;
                                const colorImages = colorItem && typeof colorItem === 'object' ? (colorItem.images || []) : [];
                                const inputId = `pf-color-image-${index}`;
                                return (
                                  <div key={color} className={`pf-color ${isSelected ? 'is-selected' : ''}`}>
                                    <div className="pf-color-top">
                                      <label className="pf-color-toggle">
                                        <input type="checkbox" checked={isSelected} onChange={(e) => toggleColor(color, e.target.checked)} />
                                        <span className="pf-swatch" style={{ backgroundColor: getColorValue(color) }} />
                                        <span className="pf-color-name">{color}</span>
                                        {isSelected && <FiCheck className="pf-color-check" />}
                                      </label>
                                      {isSelected && (
                                        <>
                                          <input type="file" id={inputId} multiple accept="image/*" disabled={uploading} onChange={(e) => uploadColorImages(color, e.target)} hidden />
                                          <label htmlFor={inputId} className={`pf-upload ${uploading ? 'is-busy' : ''}`}>
                                            <FiUploadCloud /> {uploading ? 'Uploading…' : 'Upload'}
                                          </label>
                                        </>
                                      )}
                                    </div>
                                    {isSelected && (
                                      colorImages.length > 0 ? (
                                        <div className="pf-thumbs">
                                          {colorImages.map((img, imgIndex) => (
                                            <div key={imgIndex} className="pf-thumb">
                                              <img src={getImageUrl(img)} alt={`${color} ${imgIndex + 1}`} />
                                              <div className="pf-thumb-actions">
                                                <button type="button" onClick={() => handleDownloadImage(img)} title="Download image" aria-label="Download image"><FiDownload /></button>
                                                <button type="button" onClick={() => removeColorImage(color, imgIndex)} title="Remove image" aria-label="Remove image"><FiX /></button>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <small className="pf-color-hint">No images yet</small>
                                      )
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </section>

                        {/* ---------- Country pricing ---------- */}
                        <section className="pf-section" data-pf-section="countries">
                          <div className="pf-section-head">
                            <span className="pf-section-icon"><FiGlobe /></span>
                            <div>
                              <h4>Country pricing <span className="pf-optional">Optional</span></h4>
                              <p>Set different prices for other countries. If you don’t, they use the default price.</p>
                            </div>
                          </div>

                          {(productForm.pricingByCountry || []).map((countryPricing, countryIndex) => (
                            <div key={countryIndex} className="pf-subcard">
                              <div className="pf-subcard-head">
                                <strong>{countryPricing.country || `Country #${countryIndex + 1}`}</strong>
                                <button
                                  type="button"
                                  className="pf-btn-link pf-danger-text"
                                  onClick={() => setProductForm({ ...productForm, pricingByCountry: productForm.pricingByCountry.filter((_, i) => i !== countryIndex) })}
                                >
                                  <FiTrash2 /> Remove
                                </button>
                              </div>
                              <div className="pf-grid pf-grid-4">
                                <div className="pf-field">
                                  <label>Country <span className="pf-req">*</span></label>
                                  <select
                                    value={countryPricing.country || ''}
                                    onChange={(e) => {
                                      const selectedCountry = e.target.value;
                                      const matchingCurrency = countryCurrencies.find(cc => cc.country === selectedCountry);
                                      updateCountryPricing(countryIndex, {
                                        country: selectedCountry,
                                        currency: matchingCurrency ? matchingCurrency.currency : countryPricing.currency
                                      });
                                    }}
                                    required
                                  >
                                    <option value="">Select country</option>
                                    {sortedCountries.map(cc => (
                                      <option key={cc._id} value={cc.country}>
                                        {cc.country} ({cc.countryCode}){!cc.isActive ? ' (Inactive)' : ''}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="pf-field">
                                  <label>Currency <span className="pf-req">*</span></label>
                                  <select value={countryPricing.currency || ''} onChange={(e) => updateCountryPricing(countryIndex, { currency: e.target.value })} required>
                                    <option value="">Select currency</option>
                                    {sortedCountries.map(cc => (
                                      <option key={cc._id} value={cc.currency}>
                                        {cc.currency} ({cc.currencySymbol}) – {cc.country}{!cc.isActive ? ' (Inactive)' : ''}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="pf-field">
                                  <label>Price <span className="pf-req">*</span></label>
                                  <input type="number" value={countryPricing.price || ''} onChange={(e) => updateCountryPricing(countryIndex, { price: e.target.value })} required min="0" step="0.01" placeholder="0.00" />
                                </div>
                                <div className="pf-field">
                                  <label>Sale price</label>
                                  <input type="number" value={countryPricing.discountPrice || ''} onChange={(e) => updateCountryPricing(countryIndex, { discountPrice: e.target.value })} min="0" step="0.01" placeholder="Optional" />
                                </div>
                              </div>

                              {(countryPricing.sizes || []).length > 0 && (
                                <div className="pf-table">
                                  <div className="pf-table-head pf-csize-grid">
                                    <span>Size</span><span>Price</span><span>Sale price</span><span aria-hidden="true" />
                                  </div>
                                  {countryPricing.sizes.map((sizeItem, sizeIndex) => (
                                    <div key={sizeIndex} className="pf-table-row pf-csize-grid">
                                      <select aria-label="Size" value={sizeItem.size || ''} onChange={(e) => updateCountrySize(countryIndex, sizeIndex, { size: e.target.value })}>
                                        <option value="">Size</option>
                                        {SIZE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                                      </select>
                                      <input aria-label="Price" type="number" placeholder="Price" value={sizeItem.price || ''} onChange={(e) => updateCountrySize(countryIndex, sizeIndex, { price: parseFloat(e.target.value) || '' })} min="0" step="0.01" />
                                      <input aria-label="Sale price" type="number" placeholder="Optional" value={sizeItem.discountPrice || ''} onChange={(e) => updateCountrySize(countryIndex, sizeIndex, { discountPrice: parseFloat(e.target.value) || '' })} min="0" step="0.01" />
                                      <button
                                        type="button"
                                        className="pf-icon-btn pf-danger"
                                        onClick={() => updateCountryPricing(countryIndex, { sizes: (countryPricing.sizes || []).filter((_, i) => i !== sizeIndex) })}
                                        aria-label="Remove size"
                                        title="Remove size"
                                      >
                                        <FiTrash2 />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <button
                                type="button"
                                className="pf-btn-link"
                                onClick={() => updateCountryPricing(countryIndex, { sizes: [...(countryPricing.sizes || []), { size: '', price: '', discountPrice: '' }] })}
                              >
                                <FiPlus /> Add size price for this country
                              </button>
                            </div>
                          ))}

                          <button
                            type="button"
                            className="pf-btn-ghost"
                            onClick={() => setProductForm({
                              ...productForm,
                              pricingByCountry: [...(productForm.pricingByCountry || []), { country: '', currency: '', price: '', discountPrice: '', sizes: [] }]
                            })}
                          >
                            <FiPlus /> Add country pricing
                          </button>
                        </section>

                        {/* ---------- Visibility ---------- */}
                        <section className="pf-section" data-pf-section="visibility">
                          <label className="pf-switch-row">
                            <span className="pf-section-icon"><FiTrendingUp /></span>
                            <span className="pf-check-text">
                              <strong>Trending product</strong>
                              <small>Shows the product in the Trending section on the home page.</small>
                            </span>
                            <span className="pf-switch">
                              <input
                                type="checkbox"
                                name="isTrending"
                                checked={productForm.isTrending}
                                onChange={(e) => setProductForm({ ...productForm, isTrending: e.target.checked })}
                              />
                              <span className="pf-switch-track" aria-hidden="true" />
                            </span>
                          </label>
                        </section>
                      </div>

                      {/* Footer */}
                      <footer className="pf-footer">
                        <div className="pf-footer-summary">
                          {productForm.price ? (
                            <>
                              <strong>₹{discountPct > 0 ? productForm.discountPrice : productForm.price}</strong>
                              {discountPct > 0 && <s>₹{productForm.price}</s>}
                              <span>·</span>
                            </>
                          ) : null}
                          <span>{productForm.sizes.length} sizes</span>
                          <span>·</span>
                          <span>{selectedColorCount} colours</span>
                        </div>
                        <div className="pf-footer-buttons">
                          <button type="button" className="pf-btn-secondary" onClick={closeProductForm}>Cancel</button>
                          <button type="submit" className="pf-btn-primary" disabled={uploading}>
                            <FiCheck /> {editingProduct ? 'Save changes' : 'Create product'}
                          </button>
                        </div>
                      </footer>
                    </form>
                  </div>
                </div>,
                document.body
              );
            })()}

            <div className="products-list pm">
              {/* Quick stats / filters */}
              <div className="pm-stats" role="tablist" aria-label="Quick filters">
                {[
                  { key: 'all', label: 'All products', Icon: FiPackage },
                  { key: 'trending', label: 'Trending', Icon: FiTrendingUp },
                  { key: 'onSale', label: 'On sale', Icon: FiTag },
                  { key: 'lowStock', label: `Low stock (≤${LOW_STOCK_THRESHOLD})`, Icon: FiAlertTriangle, tone: 'warn' },
                  { key: 'noImage', label: 'Missing image', Icon: FiImage, tone: 'warn' },
                  ...(productStats.inactive > 0 ? [{ key: 'inactive', label: 'Inactive', Icon: FiEyeOff }] : [])
                ].map(({ key, label, Icon, tone }) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={productQuickFilter === key}
                    className={`pm-stat ${productQuickFilter === key ? 'active' : ''} ${tone && productStats[key] > 0 ? `tone-${tone}` : ''}`}
                    onClick={() => setProductQuickFilter(productQuickFilter === key && key !== 'all' ? 'all' : key)}
                  >
                    <span className="pm-stat-icon"><Icon /></span>
                    <span className="pm-stat-text">
                      <strong>{productStats[key]}</strong>
                      <small>{label}</small>
                    </span>
                  </button>
                ))}
              </div>

              {/* Toolbar */}
              <div className="pm-toolbar">
                <div className="pm-search">
                  <FiSearch className="pm-search-icon" />
                  <input
                    type="search"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search name, GetPrint name, description, colour, ID…"
                    aria-label="Search products"
                  />
                  {productSearch && (
                    <button type="button" className="pm-search-clear" onClick={() => setProductSearch('')} aria-label="Clear search">
                      <FiX />
                    </button>
                  )}
                </div>

                <select
                  className="pm-select"
                  value={productCategoryFilter}
                  onChange={(e) => { setProductCategoryFilter(e.target.value); setProductSubcategoryFilter('all'); }}
                  aria-label="Filter by category"
                >
                  <option value="all">All categories</option>
                  {['Men', 'Women', 'Kids'].map(c => <option key={c} value={c}>{c}</option>)}
                </select>

                <select
                  className="pm-select"
                  value={productSubcategoryFilter}
                  onChange={(e) => setProductSubcategoryFilter(e.target.value)}
                  aria-label="Filter by subcategory"
                >
                  <option value="all">All subcategories</option>
                  {productSubcategoryOptions.map(s => <option key={s} value={s}>{s}</option>)}
                </select>

                <select
                  className="pm-select"
                  value={productSort}
                  onChange={(e) => setProductSort(e.target.value)}
                  aria-label="Sort products"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="nameAsc">Name A → Z</option>
                  <option value="nameDesc">Name Z → A</option>
                  <option value="priceAsc">Price: low → high</option>
                  <option value="priceDesc">Price: high → low</option>
                  <option value="discount">Biggest discount</option>
                  <option value="rating">Top rated</option>
                  <option value="stockAsc">Lowest stock</option>
                </select>

                <div className="pm-view-toggle" role="radiogroup" aria-label="View">
                  <button type="button" role="radio" aria-checked={productView === 'grid'}
                    className={productView === 'grid' ? 'active' : ''} onClick={() => setProductView('grid')} title="Grid view">
                    <FiGrid />
                  </button>
                  <button type="button" role="radio" aria-checked={productView === 'list'}
                    className={productView === 'list' ? 'active' : ''} onClick={() => setProductView('list')} title="List view">
                    <FiList />
                  </button>
                </div>
              </div>

              <div className="pm-result-bar">
                <span>
                  Showing <strong>{Math.min(productVisibleCount, filteredProducts.length)}</strong> of{' '}
                  <strong>{filteredProducts.length}</strong>
                  {filteredProducts.length !== products.length && <> (filtered from {products.length})</>}
                </span>
                {productFiltersActive && (
                  <button type="button" className="pm-link-btn" onClick={resetProductFilters}>
                    <FiX /> Clear filters
                  </button>
                )}
              </div>

              {products.length === 0 ? (
                <div className="pm-empty">
                  <FiPackage />
                  <p>No products yet. Add your first product!</p>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="pm-empty">
                  <FiSearch />
                  <p>No products match your filters.</p>
                  <button type="button" className="pm-link-btn" onClick={resetProductFilters}>Clear filters</button>
                </div>
              ) : productView === 'grid' ? (
                <div className="pm-grid">
                  {filteredProducts.slice(0, productVisibleCount).map((product) => {
                    const img = getProductImage(product);
                    const pct = getProductDiscountPct(product);
                    const stock = getProductStock(product);
                    const imageCount = (product.images?.length || 0);
                    const colorCount = product.colors?.length || 0;
                    return (
                      <div key={product._id} className={`pm-card ${product.isActive === false ? 'inactive' : ''}`}>
                        <div className="pm-card-media" onClick={() => handleEditProduct(product)}>
                          {img ? (
                            <img src={getImageUrl(img)} alt={product.name} loading="lazy" />
                          ) : (
                            <div className="pm-no-image"><FiImage /><span>No image</span></div>
                          )}
                          <div className="pm-badges">
                            {pct > 0 && <span className="pm-badge sale">-{pct}%</span>}
                            {product.isActive === false && <span className="pm-badge muted">Inactive</span>}
                            {stock === 0 && <span className="pm-badge danger">Out of stock</span>}
                          </div>
                          {imageCount > 1 && <span className="pm-img-count"><FiImage /> {imageCount}</span>}
                        </div>
                        <button
                          type="button"
                          className={`pm-trend-btn ${product.isTrending ? 'on' : ''}`}
                          onClick={() => handleToggleTrending(product._id, !product.isTrending)}
                          title={product.isTrending ? 'Remove from trending' : 'Mark as trending'}
                          aria-pressed={!!product.isTrending}
                        >
                          <FiStar />
                        </button>

                        <div className="pm-card-body">
                          <div className="pm-crumb">{product.category} › {product.subcategory}</div>
                          <h4 className="pm-name" title={product.name}>{product.name}</h4>
                          <div className="pm-price">
                            <span className="pm-price-now">₹{product.discountPrice || product.price}</span>
                            {pct > 0 && <span className="pm-price-was">₹{product.price}</span>}
                          </div>
                          <div className="pm-meta">
                            {stock !== null && (
                              <span className={`pm-chip ${stock === 0 ? 'danger' : stock <= LOW_STOCK_THRESHOLD ? 'warn' : ''}`}>
                                {stock} in stock
                              </span>
                            )}
                            {product.sizes?.length > 0 && <span className="pm-chip">{product.sizes.length} sizes</span>}
                            {colorCount > 0 && <span className="pm-chip">{colorCount} colours</span>}
                            {product.numReviews > 0 && (
                              <span className="pm-chip"><FiStar className="pm-star" /> {Number(product.rating || 0).toFixed(1)} ({product.numReviews})</span>
                            )}
                          </div>
                          <div className="pm-getprint" title="GetPrint name">
                            <span>GetPrint</span>
                            <code>{product.getPrintName || 'N/A'}</code>
                          </div>
                        </div>

                        <div className="pm-card-actions">
                          <button type="button" className="cc-btn cc-btn-edit pm-grow" onClick={() => handleEditProduct(product)}>
                            <FiEdit2 /> Edit
                          </button>
                          <button type="button" className="cc-btn pm-icon-btn" onClick={() => handleDuplicateProduct(product)} title="Duplicate" aria-label={`Duplicate ${product.name}`}>
                            <FiCopy />
                          </button>
                          <button type="button" className="cc-btn cc-btn-delete" onClick={() => handleDeleteProduct(product._id)} title="Delete" aria-label={`Delete ${product.name}`}>
                            <FiTrash2 />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="pm-table-wrap">
                  <table className="pm-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Category</th>
                        <th className="num">Price</th>
                        <th className="num">Stock</th>
                        <th className="num">Rating</th>
                        <th className="center">Trending</th>
                        <th className="actions">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProducts.slice(0, productVisibleCount).map((product) => {
                        const img = getProductImage(product);
                        const pct = getProductDiscountPct(product);
                        const stock = getProductStock(product);
                        return (
                          <tr key={product._id} className={product.isActive === false ? 'inactive' : ''}>
                            <td>
                              <div className="pm-row-product">
                                <div className="pm-thumb">
                                  {img ? <img src={getImageUrl(img)} alt="" loading="lazy" /> : <FiImage />}
                                </div>
                                <div className="pm-row-text">
                                  <span className="pm-row-name" title={product.name}>{product.name}</span>
                                  <code>{product.getPrintName || 'N/A'}</code>
                                </div>
                              </div>
                            </td>
                            <td className="pm-muted">{product.category} › {product.subcategory}</td>
                            <td className="num">
                              <div className="pm-price-cell">
                                <strong>₹{product.discountPrice || product.price}</strong>
                                {pct > 0 && <span className="pm-price-was">₹{product.price} · -{pct}%</span>}
                              </div>
                            </td>
                            <td className="num">
                              {stock === null ? <span className="pm-muted">—</span> : (
                                <span className={`pm-chip ${stock === 0 ? 'danger' : stock <= LOW_STOCK_THRESHOLD ? 'warn' : ''}`}>{stock}</span>
                              )}
                            </td>
                            <td className="num pm-muted">
                              {product.numReviews > 0 ? `★ ${Number(product.rating || 0).toFixed(1)} (${product.numReviews})` : '—'}
                            </td>
                            <td className="center">
                              <button
                                type="button"
                                className={`pm-trend-inline ${product.isTrending ? 'on' : ''}`}
                                onClick={() => handleToggleTrending(product._id, !product.isTrending)}
                                title={product.isTrending ? 'Remove from trending' : 'Mark as trending'}
                                aria-pressed={!!product.isTrending}
                              >
                                <FiStar />
                              </button>
                            </td>
                            <td className="actions">
                              <div className="pm-row-actions">
                                <button type="button" className="cc-btn cc-btn-edit" onClick={() => handleEditProduct(product)}>
                                  <FiEdit2 /> Edit
                                </button>
                                <button type="button" className="cc-btn pm-icon-btn" onClick={() => handleDuplicateProduct(product)} title="Duplicate" aria-label={`Duplicate ${product.name}`}>
                                  <FiCopy />
                                </button>
                                <button type="button" className="cc-btn cc-btn-delete" onClick={() => handleDeleteProduct(product._id)} title="Delete" aria-label={`Delete ${product.name}`}>
                                  <FiTrash2 />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {filteredProducts.length > productVisibleCount && (
                <div className="pm-load-more">
                  <button type="button" onClick={() => setProductVisibleCount(c => c + PRODUCTS_PAGE_SIZE)}>
                    Load {Math.min(PRODUCTS_PAGE_SIZE, filteredProducts.length - productVisibleCount)} more
                  </button>
                  <button type="button" className="pm-link-btn" onClick={() => setProductVisibleCount(filteredProducts.length)}>
                    Show all
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'allProducts' && (
          <div className="all-products-management">
            <h2>All Products by Category</h2>
            <p className="all-products-description">
              Browse all products organized by category (Men, Women, Kids) and subcategory.
            </p>
            
            <div className="search-bar-section">
              <div className="search-bar-container">
                <input
                  type="text"
                  placeholder="Search products by name, description, or GetPrint name..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="search-input"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="clear-search-btn"
                    title="Clear search"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
            
            <div className="category-filter-section">
              <div className="category-buttons">
                <button
                  onClick={() => {
                    setSelectedCategory(null);
                    setSelectedSubcategory(null);
                  }}
                  className={selectedCategory === null ? 'active' : ''}
                >
                  All Categories
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat._id}
                    onClick={() => {
                      setSelectedCategory(cat.name);
                      setSelectedSubcategory(null);
                    }}
                    className={selectedCategory === cat.name ? 'active' : ''}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
              
              {selectedCategory && (() => {
                const selectedCat = categories.find(cat => cat.name === selectedCategory);
                const subcategories = selectedCat?.subcategories?.filter(sub => sub.isActive) || [];
                
                if (subcategories.length > 0) {
                  return (
                    <div className="subcategory-filter-section">
                      <h4 className="subcategory-filter-title">Subcategories:</h4>
                      <div className="subcategory-buttons">
                        <button
                          onClick={() => setSelectedSubcategory(null)}
                          className={selectedSubcategory === null ? 'active' : ''}
                        >
                          All Subcategories
                        </button>
                        {subcategories.map((sub) => (
                          <button
                            key={sub._id}
                            onClick={() => setSelectedSubcategory(sub.slug)}
                            className={selectedSubcategory === sub.slug ? 'active' : ''}
                          >
                            {sub.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                }
                return null;
              })()}
            </div>

            <div className="products-by-category">
              {(() => {
                // Filter products by selected category and subcategory
                // Include products where category/subcategory matches OR appears in alsoInCategories
                let filteredProducts = allProducts;
                if (selectedCategory) {
                  filteredProducts = allProducts.filter(p => {
                    // Check primary category
                    if (p.category === selectedCategory) {
                      return true;
                    }
                    // Check alsoInCategories
                    if (p.alsoInCategories && Array.isArray(p.alsoInCategories)) {
                      return p.alsoInCategories.some(item => item.category === selectedCategory);
                    }
                    return false;
                  });
                }
                if (selectedSubcategory) {
                  filteredProducts = filteredProducts.filter(p => {
                    // Check primary subcategory
                    const primaryMatch = p.subcategory === selectedSubcategory || 
                      p.subcategory.toLowerCase() === selectedSubcategory.toLowerCase();
                    if (primaryMatch && (!selectedCategory || p.category === selectedCategory)) {
                      return true;
                    }
                    // Check alsoInCategories
                    if (p.alsoInCategories && Array.isArray(p.alsoInCategories)) {
                      return p.alsoInCategories.some(item => {
                        const subcategoryMatch = item.subcategory === selectedSubcategory ||
                          item.subcategory?.toLowerCase() === selectedSubcategory.toLowerCase();
                        const categoryMatch = !selectedCategory || item.category === selectedCategory;
                        return subcategoryMatch && categoryMatch;
                      });
                    }
                    return false;
                  });
                }
                
                // Filter by search term
                if (searchTerm.trim()) {
                  const searchLower = searchTerm.toLowerCase().trim();
                  filteredProducts = filteredProducts.filter(p => 
                    p.name?.toLowerCase().includes(searchLower) ||
                    p.description?.toLowerCase().includes(searchLower) ||
                    p.getPrintName?.toLowerCase().includes(searchLower) ||
                    p.category?.toLowerCase().includes(searchLower) ||
                    p.subcategory?.toLowerCase().includes(searchLower)
                  );
                }

                // Group products by category and subcategory
                const groupedProducts = {};
                filteredProducts.forEach(product => {
                  const category = product.category;
                  const subcategory = product.subcategory;
                  
                  if (!groupedProducts[category]) {
                    groupedProducts[category] = {};
                  }
                  if (!groupedProducts[category][subcategory]) {
                    groupedProducts[category][subcategory] = [];
                  }
                  groupedProducts[category][subcategory].push(product);
                });

                // Get categories to display
                const categoriesToShow = selectedCategory 
                  ? [selectedCategory] 
                  : ['Men', 'Women', 'Kids'];

                if (filteredProducts.length === 0) {
                  return (
                    <div className="no-products-message">
                      <p>No products found{
                        searchTerm 
                          ? ` matching "${searchTerm}"`
                          : selectedCategory 
                            ? selectedSubcategory 
                              ? ` in ${selectedCategory} - ${categories.find(cat => cat.name === selectedCategory)?.subcategories?.find(sub => sub.slug === selectedSubcategory)?.name || selectedSubcategory}`
                              : ` in ${selectedCategory}`
                            : ''
                      }.</p>
                    </div>
                  );
                }

                return categoriesToShow.map(categoryName => {
                  const categoryProducts = groupedProducts[categoryName] || {};
                  let subcategories = Object.keys(categoryProducts);
                  
                  // If a subcategory is selected, only show that subcategory
                  if (selectedSubcategory) {
                    subcategories = subcategories.filter(sub => 
                      sub === selectedSubcategory || sub.toLowerCase() === selectedSubcategory.toLowerCase()
                    );
                  }
                  
                  if (subcategories.length === 0) {
                    return null;
                  }

                  // Get the category object to map subcategory slugs to names
                  const categoryObj = categories.find(cat => cat.name === categoryName);

                  return (
                    <div key={categoryName} className="category-section">
                      <h3 className="category-title">{categoryName}</h3>
                      {subcategories.map(subcategorySlug => {
                        const products = categoryProducts[subcategorySlug];
                        // Find the subcategory name from the category object
                        const subcategoryObj = categoryObj?.subcategories?.find(
                          sub => sub.slug === subcategorySlug || sub.slug.toLowerCase() === subcategorySlug.toLowerCase()
                        );
                        const subcategoryName = subcategoryObj?.name || subcategorySlug;
                        
                        return (
                          <div key={subcategorySlug} className="subcategory-section">
                            <h4 className="subcategory-title">{subcategoryName}</h4>
                            <div className="products-grid-category">
                              {products.map(product => (
                                <div key={product._id} className="product-card-category">
                                  <div className="product-image-category">
                                    {product.images && product.images[0] ? (
                                      <img
                                        src={getImageUrl(product.images[0])}
                                        alt={product.name}
                                      />
                                    ) : (
                                      <div className="placeholder-image">No Image</div>
                                    )}
                                  </div>
                                  <div className="product-info-category">
                                    <h5>{product.name}</h5>
                                    <p className="product-price-category">
                                      ₹{product.discountPrice || product.price}
                                      {product.discountPrice && (
                                        <span className="original-price">₹{product.price}</span>
                                      )}
                                    </p>
                                    <p className="product-getprint-category">
                                      GetPrint: {product.getPrintName || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="product-actions-category">
                                    <button
                                      onClick={() => {
                                        handleEditProduct(product);
                                        // Switch to the main Products tab so the edit form is visible
                                        setActiveTab('products');
                                      }}
                                      className="edit-btn-small"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => handleDeleteProduct(product._id)}
                                      className="delete-btn-small"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        )}

        {activeTab === 'trending' && (
          <div className="trending-management">
            <h2>Trending Products Management</h2>
            <p className="trending-description">
              Select products to feature in the "Now Trending" section on the home page.
            </p>
            
            <div className="trending-products-list">
              <h3>All Products</h3>
              {products.length === 0 ? (
                <p>No products available. Create products first.</p>
              ) : (
                <div className="trending-products-grid">
                  {products.map((product) => (
                    <div key={product._id} className="trending-product-card">
                      <div className="trending-product-image">
                        {product.images && product.images[0] ? (
                          <img
                            src={getImageUrl(product.images[0])}
                            alt={product.name}
                          />
                        ) : (
                          <div className="placeholder-image">No Image</div>
                        )}
                      </div>
                      <div className="trending-product-info">
                        <h4>{product.name}</h4>
                        <p className="trending-product-category">{product.category} - {product.subcategory}</p>
                        <p className="trending-product-price">₹{product.discountPrice || product.price}</p>
                      </div>
                      <div className="trending-product-toggle">
                        <label className="trending-toggle-label">
                          <input
                            type="checkbox"
                            checked={product.isTrending || false}
                            onChange={() => handleToggleTrending(product._id, !product.isTrending)}
                          />
                          <span className={product.isTrending ? 'trending-active' : ''}>
                            {product.isTrending ? '🔥 Trending' : 'Mark as Trending'}
                          </span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="notes-management">
            <h2>Notes</h2>
            <p className="notes-description">
              Write and save your notes here. Use this space for reminders, ideas, or any information you want to keep track of.
            </p>
            
            <div className="notes-section">
              <div className="notes-header">
                <h3>My Notes</h3>
                <div className="notes-actions">
                  {!isEditingNotes ? (
                    <button
                      onClick={handleEditNotes}
                      className="edit-notes-btn"
                    >
                      ✏️ Edit
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={saveNotes}
                        className="save-notes-btn"
                      >
                        💾 Save
                      </button>
                      <button
                        onClick={handleCancelNotes}
                        className="cancel-notes-btn"
                      >
                        ❌ Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
              
              <textarea
                className="notes-textarea"
                value={notes || ''}
                onChange={(e) => setNotes(e.target.value || '')}
                disabled={!isEditingNotes}
                placeholder="Write your notes here..."
                rows={20}
              />
              
              {notes && !isEditingNotes && (
                <div className="notes-info">
                  <p>Last saved: {originalNotes === notes ? 'Just now' : 'Unsaved changes'}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'country-currency' && (
          <div className="country-currency-management">
            <div className="country-currency-header">
              <div>
                <h2>Country & Currency Management</h2>
                <p className="country-currency-subtitle">
                  Control which countries appear in the store navbar and how prices are shown in each currency.
                </p>
              </div>
              <div className="country-currency-header-actions">
                <button onClick={initializeDefaultCountries} className="initialize-countries-btn">
                  <FiRefreshCw /> Initialize Navbar Countries
                </button>
                <button onClick={handleCreateCountryCurrency} className="create-country-currency-btn">
                  <FiPlus /> Add Country & Currency
                </button>
              </div>
            </div>

            <div className={`geo-currency-panel ${geoCurrencyEnabled ? 'on' : 'off'}`}>
              <label className={`rv-visibility ${geoCurrencyEnabled ? 'on' : 'off'}`}>
                <input
                  type="checkbox"
                  checked={geoCurrencyEnabled}
                  onChange={handleToggleGeoCurrency}
                />
                <span className="of-switch-track" aria-hidden="true" />
                <span className="rv-visibility-text">
                  <strong>
                    <FiGlobe aria-hidden="true" /> Geolocation {geoCurrencyEnabled ? 'on' : 'off'}
                  </strong>
                  <small>
                    {geoCurrencyEnabled
                      ? "Each shopper sees only their own country and currency. India is used if their location can't be found or their country isn't in the list below."
                      : 'Shoppers pick from the active countries below in the navbar.'}
                  </small>
                </span>
              </label>
              {geoCurrencyEnabled && geoCurrencyPreview && (
                <p className="geo-currency-preview">
                  Your connection:{' '}
                  {geoCurrencyPreview.detectedCountryCode
                    ? `${geoCurrencyPreview.detectedCountry} (${geoCurrencyPreview.detectedCountryCode})`
                    : 'location not detected'}
                  {' → '}
                  <strong>
                    {geoCurrencyPreview.currencySymbol} {geoCurrencyPreview.currency} · {geoCurrencyPreview.country}
                  </strong>
                  {geoCurrencyPreview.usedFallback && ' (default)'}
                </p>
              )}
            </div>

            {showCountryCurrencyForm && (
              <div className="country-currency-form-section">
                <h3>{editingCountryCurrency ? 'Edit Country & Currency' : 'Add New Country & Currency'}</h3>
                <div className="country-currency-form">
                  <div className="form-group">
                    <label>Country Name *</label>
                    <input
                      type="text"
                      value={countryCurrencyForm.country}
                      onChange={(e) => setCountryCurrencyForm({ ...countryCurrencyForm, country: e.target.value })}
                      placeholder="e.g., India, USA, United Kingdom"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Country Code *</label>
                    <input
                      type="text"
                      value={countryCurrencyForm.countryCode}
                      onChange={(e) => setCountryCurrencyForm({ ...countryCurrencyForm, countryCode: e.target.value.toUpperCase() })}
                      placeholder="e.g., IN, US, GB"
                      maxLength="3"
                      required
                    />
                    <small>2-3 letter country code (ISO format)</small>
                  </div>
                  <div className="form-group">
                    <label>Currency Code *</label>
                    <input
                      type="text"
                      value={countryCurrencyForm.currency}
                      onChange={(e) => setCountryCurrencyForm({ ...countryCurrencyForm, currency: e.target.value.toUpperCase() })}
                      placeholder="e.g., INR, USD, GBP"
                      maxLength="3"
                      required
                    />
                    <small>3 letter currency code (ISO format)</small>
                  </div>
                  <div className="form-group">
                    <label>Currency Symbol *</label>
                    <input
                      type="text"
                      value={countryCurrencyForm.currencySymbol}
                      onChange={(e) => setCountryCurrencyForm({ ...countryCurrencyForm, currencySymbol: e.target.value })}
                      placeholder="e.g., ₹, $, £, €"
                      maxLength="5"
                      required
                    />
                    <small>The symbol to display for this currency</small>
                  </div>
                  <div className="form-group">
                    <label>Extra Amount Added to Every Product Price</label>
                    <input
                      type="number"
                      step="0.01"
                      value={countryCurrencyForm.priceAdjustment}
                      onChange={(e) => setCountryCurrencyForm({ ...countryCurrencyForm, priceAdjustment: e.target.value })}
                      placeholder="0"
                    />
                    <small>
                      Amount in {countryCurrencyForm.currency || "this country's currency"} added on top of the converted price of every product.
                      E.g. 2 for USD makes a $8.00 product show as $10.00. Use 0 for no change.
                    </small>
                  </div>
                  <div className="form-group">
                    <label>Payment Methods at Checkout</label>
                    <div className="cc-pm-checkboxes">
                      {PAYMENT_METHOD_OPTIONS.map(({ key, label }) => {
                        const methods = countryCurrencyForm.paymentMethods || getDefaultPaymentMethods(countryCurrencyForm);
                        return (
                          <label key={key} className="cc-pm-checkbox">
                            <input
                              type="checkbox"
                              checked={!!methods[key]}
                              onChange={(e) => setCountryCurrencyForm({
                                ...countryCurrencyForm,
                                paymentMethods: { ...methods, [key]: e.target.checked }
                              })}
                            />
                            {label}
                          </label>
                        );
                      })}
                    </div>
                    <small>Only the ticked methods are offered to shoppers from this country.</small>
                  </div>
                  <div className="form-group">
                    <label>Display Order</label>
                    <input
                      type="number"
                      value={countryCurrencyForm.order}
                      onChange={(e) => setCountryCurrencyForm({ ...countryCurrencyForm, order: parseInt(e.target.value) || 0 })}
                      placeholder="0"
                      min="0"
                    />
                    <small>Lower numbers appear first in lists</small>
                  </div>
                  <div className="form-group">
                    <label>
                      <input
                        type="checkbox"
                        checked={countryCurrencyForm.isActive}
                        onChange={(e) => setCountryCurrencyForm({ ...countryCurrencyForm, isActive: e.target.checked })}
                      />
                      Active
                    </label>
                  </div>
                  <div className="form-actions">
                    <button onClick={handleSaveCountryCurrency} className="save-btn">
                      {editingCountryCurrency ? 'Update' : 'Create'}
                    </button>
                    <button
                      onClick={() => {
                        setShowCountryCurrencyForm(false);
                        setEditingCountryCurrency(null);
                      }}
                      className="cancel-btn"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="country-currency-list">
              <div className="country-currency-list-header">
                <h3>All Countries & Currencies</h3>
                <span className="cc-count-badge">
                  {countryCurrencies.filter((c) => c.isActive).length} active · {countryCurrencies.length} total
                </span>
              </div>
              {countryCurrencies.length === 0 ? (
                <p className="no-country-currencies">No country currencies added yet. Add your first country currency!</p>
              ) : (
                <div className="country-currency-table">
                  <table>
                    <thead>
                      <tr>
                        <th className="cc-col-order">#</th>
                        <th>Country</th>
                        <th>Currency</th>
                        <th className="cc-col-num">Extra Amount</th>
                        <th>Payment Methods</th>
                        <th>Status</th>
                        <th className="cc-col-actions">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {countryCurrencies.map((cc) => (
                        <tr key={cc._id} className={!cc.isActive ? 'inactive' : ''}>
                          <td className="cc-col-order">{cc.order}</td>
                          <td>
                            <div className="cc-country">
                              <span className="cc-code">{cc.countryCode}</span>
                              <span className="cc-country-name">{cc.country}</span>
                            </div>
                          </td>
                          <td>
                            <div className="cc-currency">
                              <span className="cc-symbol">{cc.currencySymbol}</span>
                              <span>{cc.currency}</span>
                            </div>
                          </td>
                          <td className="cc-col-num">
                            {cc.priceAdjustment
                              ? `+${cc.currencySymbol}${Number(cc.priceAdjustment).toFixed(2)}`
                              : <span className="cc-muted">—</span>}
                          </td>
                          <td>
                            <div className="cc-pm-toggles">
                              {PAYMENT_METHOD_OPTIONS.map(({ key, label }) => {
                                const methods = cc.paymentMethods || getDefaultPaymentMethods(cc);
                                const on = !!methods[key];
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    className={`cc-pm-pill ${on ? 'is-on' : 'is-off'}`}
                                    onClick={() => handleTogglePaymentMethod(cc, key)}
                                    disabled={savingPaymentMethod === `${cc._id}:${key}`}
                                    aria-pressed={on}
                                    title={`${label} is ${on ? 'enabled' : 'disabled'} for ${cc.country}. Click to ${on ? 'disable' : 'enable'}.`}
                                  >
                                    {on ? <FiCheck /> : <FiX />} {label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td>
                            <span className={`cc-status ${cc.isActive ? 'is-active' : 'is-inactive'}`}>
                              {cc.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="cc-col-actions">
                            <div className="cc-actions">
                              <button
                                onClick={() => handleEditCountryCurrency(cc)}
                                className="cc-btn cc-btn-edit"
                                title="Edit"
                              >
                                <FiEdit2 /> Edit
                              </button>
                              <button
                                onClick={() => handleToggleCountryCurrency(cc)}
                                className={`cc-btn ${cc.isActive ? 'cc-btn-disable' : 'cc-btn-enable'}`}
                                title={cc.isActive ? 'Disable' : 'Enable'}
                              >
                                {cc.isActive ? <><FiPause /> Disable</> : <><FiPlay /> Enable</>}
                              </button>
                              <button
                                onClick={() => handleDeleteCountryCurrency(cc._id)}
                                className="cc-btn cc-btn-delete"
                                title="Delete"
                                aria-label={`Delete ${cc.country}`}
                              >
                                <FiTrash2 />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'giftStrip' && (
          <>
            <GiftStripEditor />
            <GiftTilesEditor />
          </>
        )}

        {activeTab === 'cod' && (
          <div className="cod-management">
            <h2>COD (Cash on Delivery) Settings</h2>
            <p className="cod-description">
              Configure the extra charges that will be applied when customers select Cash on Delivery as their payment method during checkout.
            </p>
            
            <div className="cod-section">
              <div className="cod-header">
                <h3>COD Charges</h3>
                <div className="cod-actions">
                  {!isEditingCodCharges ? (
                    <button
                      onClick={handleEditCodCharges}
                      className="edit-cod-btn"
                    >
                      ✏️ Edit
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={saveCodCharges}
                        className="save-cod-btn"
                      >
                        💾 Save
                      </button>
                      <button
                        onClick={handleCancelCodCharges}
                        className="cancel-cod-btn"
                      >
                        ❌ Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
              
              <div className="cod-input-section">
                <label htmlFor="cod-charges-input">Extra Charges (₹)</label>
                <div className="cod-input-wrapper">
                  <span className="currency-symbol">₹</span>
                  <input
                    id="cod-charges-input"
                    type="number"
                    min="0"
                    step="0.01"
                    className="cod-input"
                    value={codCharges}
                    onChange={(e) => setCodCharges(parseFloat(e.target.value) || 0)}
                    disabled={!isEditingCodCharges}
                    placeholder="Enter COD charges"
                  />
                </div>
                <p className="cod-info">
                  This amount will be added to the order total when customers select COD as their payment method.
                </p>
              </div>
              
              {!isEditingCodCharges && (
                <div className="cod-display">
                  <p><strong>Current COD Charges:</strong> ₹{codCharges.toFixed(2)}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'offers' && (
          <div className="offers-management">
            <div className="offers-header">
              <div>
                <h2>Discount Offers Management</h2>
                <p className="offers-subtitle">Create coupon codes and fixed-price bundles shown across the store.</p>
              </div>
              {!showOfferForm && (
                <button onClick={handleCreateOffer} className="create-offer-btn">
                  <FiPlus /> Create New Offer
                </button>
              )}
            </div>

            {showOfferForm && (
              <div className="offer-form-section">
                <div className="of-form-head">
                  <h3>{editingOffer ? 'Edit Offer' : 'Create New Offer'}</h3>
                  <button
                    type="button"
                    className="of-close-btn"
                    aria-label="Close form"
                    onClick={() => {
                      setShowOfferForm(false);
                      setEditingOffer(null);
                    }}
                  >
                    <FiX />
                  </button>
                </div>

                <div className="offer-form">
                  {/* ---- Offer type ---- */}
                  <section className="of-section">
                    <h4 className="of-section-title">Offer type</h4>
                    <div className="of-type-picker" role="radiogroup" aria-label="Offer type">
                      {OFFER_TYPES.map(({ value, label, desc, Icon }) => (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={offerForm.offerType === value}
                          className={`of-type-option ${offerForm.offerType === value ? 'selected' : ''}`}
                          onClick={() => {
                            if (offerForm.offerType === value) return;
                            setOfferForm({
                              ...offerForm,
                              offerType: value,
                              showOnHomePage: (value === 'bundle' || value === 'carousel') ? false : true
                            });
                          }}
                        >
                          <span className={`of-type-icon of-type-${value}`}><Icon /></span>
                          <span className="of-type-text">
                            <strong>{label}</strong>
                            <small>{desc}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* ---- Details ---- */}
                  <section className="of-section">
                    <h4 className="of-section-title">Offer details</h4>
                    <div className="of-grid">
                      <div className="form-group">
                        <label>Offer Code *</label>
                        <input
                          type="text"
                          className="of-code-input"
                          value={offerForm.code}
                          onChange={(e) => setOfferForm({ ...offerForm, code: e.target.value.toUpperCase() })}
                          placeholder="e.g., SAVE20 or BUNDLE1"
                          maxLength={20}
                        />
                        <small>Up to 20 characters. Customers enter this at checkout.</small>
                      </div>

                      {offerForm.offerType === 'coupon' && (
                        <>
                          <div className="form-group">
                            <label>Discount *</label>
                            <div className="of-discount-input">
                              <div className="of-segmented" role="radiogroup" aria-label="Discount type">
                                {[['percentage', '%'], ['fixed', '₹']].map(([val, sym]) => (
                                  <button
                                    key={val}
                                    type="button"
                                    role="radio"
                                    aria-checked={offerForm.discountType === val}
                                    className={offerForm.discountType === val ? 'active' : ''}
                                    onClick={() => setOfferForm({ ...offerForm, discountType: val })}
                                    title={val === 'percentage' ? 'Percentage' : 'Fixed amount'}
                                  >
                                    {sym}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="number"
                                value={offerForm.discount}
                                onChange={(e) => setOfferForm({ ...offerForm, discount: e.target.value })}
                                placeholder={offerForm.discountType === 'percentage' ? '0-100' : 'Amount'}
                                min="0"
                                max={offerForm.discountType === 'percentage' ? '100' : undefined}
                                step={offerForm.discountType === 'percentage' ? '1' : '0.01'}
                              />
                            </div>
                            <small>{offerForm.discountType === 'percentage' ? 'Percentage off the order' : 'Flat amount off (₹)'}</small>
                          </div>
                          <div className="form-group of-span-2">
                            <label>Coupon Display Text <span className="of-optional">Optional</span></label>
                            <input
                              type="text"
                              value={offerForm.couponDisplayText}
                              onChange={(e) => setOfferForm({ ...offerForm, couponDisplayText: e.target.value })}
                              placeholder="e.g., Get 20% OFF on all products"
                              maxLength={100}
                            />
                            <small>
                              Shown on the offer card. If empty: "{offerForm.discountType === 'percentage' ? `${offerForm.discount || 'X'}% OFF` : `₹${offerForm.discount || '0'} OFF`}"
                            </small>
                          </div>
                        </>
                      )}

                      {offerForm.offerType === 'carousel' && (() => {
                        const usableCarousels = (carouselItems || []).filter(item =>
                          item.isActive !== false && Array.isArray(item.productIds) && item.productIds.length > 0
                        );
                        return (
                          <>
                            <div className="form-group">
                              <label>Carousel *</label>
                              <select
                                value={offerForm.carouselId || ''}
                                onChange={(e) => setOfferForm({ ...offerForm, carouselId: e.target.value })}
                              >
                                <option value="">-- Select a Carousel --</option>
                                {!carouselItems || carouselItems.length === 0 ? (
                                  <option value="" disabled>No carousels available. Please create carousel items first.</option>
                                ) : usableCarousels.length === 0 ? (
                                  <option value="" disabled>No carousels with products found. Please add products to carousel items first.</option>
                                ) : (
                                  usableCarousels.map((item) => (
                                    <option key={item._id} value={item._id}>
                                      {item.name || 'Unnamed Carousel'} ({item.productIds.length} products)
                                    </option>
                                  ))
                                )}
                              </select>
                              <small>Products linked to this carousel are included in the offer.</small>
                            </div>
                            {offerForm.carouselId && (
                              <div className="form-group of-span-2">
                                <label>Products in offer <span className="of-optional">from carousel</span></label>
                                <div className="of-product-box">
                                  {selectedProductsForOffer.length > 0 ? (
                                    <>
                                      <div className="of-product-count">{selectedProductsForOffer.length} product(s) included</div>
                                      <div className="of-chip-list">
                                        {allProducts
                                          .filter(p => selectedProductsForOffer.includes(p._id))
                                          .map(product => (
                                            <span key={product._id} className="of-chip">{product.name}</span>
                                          ))}
                                      </div>
                                    </>
                                  ) : (
                                    <p className="of-empty">No products found in selected carousel</p>
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })()}

                      {offerForm.offerType === 'bundle' && (() => {
                        const groups = ['Men', 'Women', 'Kids'].map(name => ({
                          name,
                          subs: categories.find(cat => cat.name === name)?.subcategories?.filter(sub => sub.isActive) || []
                        })).filter(g => g.subs.length > 0);

                        const toggleSubcategory = (slug, checked) => {
                          const newSubcategories = checked
                            ? [...selectedSubcategoriesForOffer, slug]
                            : selectedSubcategoriesForOffer.filter(s => s !== slug);
                          setSelectedSubcategoriesForOffer(newSubcategories);
                          setSelectedProductsForOffer(
                            newSubcategories.length > 0
                              ? allProducts.filter(p => newSubcategories.includes(p.subcategory)).map(p => p._id)
                              : []
                          );
                        };

                        const bundleProducts = allProducts.filter(p => selectedSubcategoriesForOffer.includes(p.subcategory));

                        return (
                          <div className="form-group of-span-2">
                            <label>Subcategories *</label>
                            <div className="of-subcat-box">
                              {groups.length === 0 ? (
                                <p className="of-empty">No active subcategories found. Please add subcategories first.</p>
                              ) : (
                                groups.map(group => (
                                  <div key={group.name} className="of-subcat-group">
                                    <div className="of-subcat-title">{group.name}</div>
                                    <div className="of-chip-list">
                                      {group.subs.map(sub => {
                                        const checked = selectedSubcategoriesForOffer.includes(sub.slug);
                                        return (
                                          <label key={`${group.name}-${sub._id}`} className={`of-check-chip ${checked ? 'checked' : ''}`}>
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={(e) => toggleSubcategory(sub.slug, e.target.checked)}
                                            />
                                            {checked && <FiCheck />}
                                            {sub.name}
                                          </label>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                            <small>All products from the selected subcategories are included in the bundle.</small>

                            {selectedSubcategoriesForOffer.length > 0 && (
                              <div className="of-product-box">
                                {allProducts.length === 0 ? (
                                  <p className="of-empty">Loading products...</p>
                                ) : bundleProducts.length === 0 ? (
                                  <p className="of-empty">No products found in selected subcategories. Please add products first.</p>
                                ) : (
                                  <>
                                    <div className="of-product-count">{selectedProductsForOffer.length} product(s) included</div>
                                    <ul className="of-product-list">
                                      {bundleProducts.map(product => (
                                        <li key={product._id}>
                                          <span>{product.name}</span>
                                          <span className="of-product-meta">
                                            {product.subcategory && <em>{product.subcategory}</em>}
                                            ₹{product.price}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {(offerForm.offerType === 'bundle' || offerForm.offerType === 'carousel') && (
                        <>
                          <div className="form-group">
                            <label>{offerForm.offerType === 'bundle' ? 'Products in Bundle *' : 'Products Required *'}</label>
                            <input
                              type="number"
                              value={offerForm.bundleQuantity || ''}
                              onChange={(e) => setOfferForm({ ...offerForm, bundleQuantity: e.target.value })}
                              placeholder="e.g., 3"
                              min="1"
                              step="1"
                            />
                            <small>How many products the customer picks to get the offer price</small>
                          </div>
                          <div className="form-group">
                            <label>{offerForm.offerType === 'bundle' ? 'Bundle Price (₹) *' : 'Offer Price (₹) *'}</label>
                            <input
                              type="number"
                              value={offerForm.bundlePrice || ''}
                              onChange={(e) => setOfferForm({ ...offerForm, bundlePrice: e.target.value })}
                              placeholder="Enter price"
                              min="0"
                              step="0.01"
                            />
                            <small>
                              {offerForm.bundleQuantity && offerForm.bundlePrice
                                ? <span className="of-hint-good">{offerForm.bundleQuantity} products at ₹{offerForm.bundlePrice}</span>
                                : `Total price for ${offerForm.bundleQuantity || 'X'} product(s)`}
                            </small>
                          </div>
                          <div className="form-group of-span-2">
                            <label>Display Text <span className="of-optional">Optional</span></label>
                            <input
                              type="text"
                              value={(offerForm.offerType === 'bundle' ? offerForm.bundleDisplayText : offerForm.carouselDisplayText) || ''}
                              onChange={(e) => setOfferForm({
                                ...offerForm,
                                [offerForm.offerType === 'bundle' ? 'bundleDisplayText' : 'carouselDisplayText']: e.target.value
                              })}
                              placeholder={offerForm.offerType === 'bundle' ? 'e.g., 2 hip hop tshirts at 1299' : 'e.g., Special Collection Offer'}
                              maxLength={100}
                            />
                            <small>
                              Shown on the offer card. If empty: "{offerForm.bundleQuantity || 'X'} products at ₹{offerForm.bundlePrice || '0'}"
                            </small>
                          </div>
                        </>
                      )}
                    </div>
                  </section>

                  {/* ---- Country-specific pricing / discount ---- */}
                  {(() => {
                    const isCoupon = offerForm.offerType === 'coupon';
                    const listKey = isCoupon ? 'discountByCountry' : 'pricingByCountry';
                    const rows = offerForm[listKey] || [];
                    const sortedCountries = [...countryCurrencies].sort(
                      (a, b) => (a.order || 0) - (b.order || 0) || a.country.localeCompare(b.country)
                    );
                    const updateRow = (index, patch) => {
                      const updated = [...rows];
                      updated[index] = { ...updated[index], ...patch };
                      setOfferForm({ ...offerForm, [listKey]: updated });
                    };

                    // The default coupon discount is the India one: a percentage, or a fixed amount in ₹.
                    // These give its equivalent for another currency (fixed amounts converted at today's rate).
                    const defaultDiscount = parseFloat(offerForm.discount);
                    const hasDefaultDiscount = isCoupon && !isNaN(defaultDiscount) && defaultDiscount > 0;
                    const defaultType = offerForm.discountType || 'percentage';
                    const defaultFor = (currency) => {
                      if (!hasDefaultDiscount || !currency) return null;
                      if (defaultType === 'percentage') return defaultDiscount;
                      const converted = convertCurrency(defaultDiscount, 'INR', currency);
                      return typeof converted === 'number' && !isNaN(converted) ? converted : null;
                    };
                    const describeDefaultFor = (currency) => {
                      const value = defaultFor(currency);
                      if (value === null) return '';
                      return defaultType === 'percentage'
                        ? `${value}%`
                        : `${formatPrice(defaultDiscount, 'INR')} ≈ ${formatPrice(value, currency)}`;
                    };
                    const fillOtherCountries = () => {
                      const listed = new Set(rows.map(r => r.country));
                      const added = sortedCountries
                        .filter(cc => cc.currency !== 'INR' && !listed.has(cc.country))
                        .map(cc => ({
                          country: cc.country,
                          currency: cc.currency,
                          discountType: defaultType,
                          discount: defaultFor(cc.currency)
                        }))
                        .filter(r => r.discount !== null);
                      if (added.length === 0) {
                        toast.info('Every country already has a row. Edit the amounts below, or use Reset on a row.');
                        return;
                      }
                      setOfferForm({ ...offerForm, [listKey]: [...rows, ...added] });
                      toast.success(`Added ${added.length} ${added.length === 1 ? 'country' : 'countries'} from the default discount. Edit any amount below.`);
                    };
                    return (
                      <section className="of-section">
                        <div className="of-section-head">
                          <div>
                            <h4 className="of-section-title">
                              {isCoupon ? 'Country-specific discount' : 'Country-specific pricing'} <span className="of-optional">Optional</span>
                            </h4>
                            <p className="of-section-desc">
                              {isCoupon
                                ? 'The default discount above is for India (₹). Countries not listed here get it automatically, with fixed amounts converted to their currency. Add a row to set a different discount for a country.'
                                : 'Override the price for particular countries. Others use the default price.'}
                            </p>
                          </div>
                          <div className="of-section-actions">
                          {isCoupon && (
                            <button
                              type="button"
                              className="of-add-btn"
                              onClick={fillOtherCountries}
                              disabled={!hasDefaultDiscount}
                              title={hasDefaultDiscount
                                ? 'Add a row for every other country, pre-filled with the default discount converted to its currency'
                                : 'Enter the default discount first'}
                            >
                              <FiRefreshCw /> Fill other countries from default
                            </button>
                          )}
                          <button
                            type="button"
                            className="of-add-btn"
                            onClick={() => setOfferForm({
                              ...offerForm,
                              [listKey]: [
                                ...rows,
                                isCoupon
                                  ? { country: '', currency: '', discount: '', discountType: 'percentage' }
                                  : { country: '', currency: '', bundlePrice: '' }
                              ]
                            })}
                          >
                            <FiPlus /> {isCoupon ? 'Add country discount' : 'Add country pricing'}
                          </button>
                          </div>
                        </div>

                        {rows.length > 0 && (
                          <div className="of-country-rows">
                            {rows.map((row, index) => (
                              <div key={index} className={`of-country-row ${isCoupon ? 'coupon' : ''}`}>
                                <div className="of-field">
                                  <label>Country</label>
                                  <select
                                    value={row.country || ''}
                                    onChange={(e) => {
                                      const selectedCountry = e.target.value;
                                      const match = countryCurrencies.find(cc => cc.country === selectedCountry);
                                      updateRow(index, {
                                        country: selectedCountry,
                                        currency: match ? match.currency : row.currency
                                      });
                                    }}
                                  >
                                    <option value="">Select country</option>
                                    {sortedCountries.map((cc) => (
                                      <option key={cc._id} value={cc.country}>
                                        {cc.country} ({cc.countryCode}){!cc.isActive ? ' (Inactive)' : ''}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="of-field">
                                  <label>Currency</label>
                                  <select
                                    value={row.currency || ''}
                                    onChange={(e) => updateRow(index, { currency: e.target.value })}
                                  >
                                    <option value="">Select currency</option>
                                    {sortedCountries.map((cc) => (
                                      <option key={cc._id} value={cc.currency}>
                                        {cc.currency} ({cc.currencySymbol}) - {cc.country}{!cc.isActive ? ' (Inactive)' : ''}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                {isCoupon && (
                                  <div className="of-field">
                                    <label>Type</label>
                                    <select
                                      value={row.discountType || 'percentage'}
                                      onChange={(e) => updateRow(index, { discountType: e.target.value })}
                                    >
                                      <option value="percentage">Percentage (%)</option>
                                      <option value="fixed">Fixed Amount</option>
                                    </select>
                                  </div>
                                )}
                                <div className="of-field">
                                  <label>{isCoupon ? 'Discount' : 'Price'}</label>
                                  {isCoupon ? (
                                    <input
                                      type="number"
                                      value={row.discount || ''}
                                      onChange={(e) => updateRow(index, { discount: e.target.value })}
                                      placeholder={row.discountType === 'percentage' ? '0-100' : 'Amount'}
                                      min="0"
                                      max={row.discountType === 'percentage' ? '100' : undefined}
                                      step={row.discountType === 'percentage' ? '1' : '0.01'}
                                    />
                                  ) : (
                                    <input
                                      type="number"
                                      value={row.bundlePrice || ''}
                                      onChange={(e) => updateRow(index, { bundlePrice: e.target.value })}
                                      placeholder="Price"
                                      min="0"
                                      step="0.01"
                                    />
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="cc-btn cc-btn-delete"
                                  title="Remove"
                                  aria-label="Remove country row"
                                  onClick={() => setOfferForm({ ...offerForm, [listKey]: rows.filter((_, i) => i !== index) })}
                                >
                                  <FiTrash2 />
                                </button>
                                {isCoupon && row.currency && defaultFor(row.currency) !== null && (() => {
                                  const suggested = defaultFor(row.currency);
                                  const matchesDefault = (row.discountType || 'percentage') === defaultType &&
                                    Math.abs((parseFloat(row.discount) || 0) - suggested) < 0.005;
                                  return (
                                    <div className="of-row-hint">
                                      <span>Default for {row.currency}: {describeDefaultFor(row.currency)}</span>
                                      {matchesDefault ? (
                                        <span className="of-row-hint-tag">Same as default</span>
                                      ) : (
                                        <button
                                          type="button"
                                          className="of-row-reset"
                                          onClick={() => updateRow(index, { discountType: defaultType, discount: suggested })}
                                        >
                                          <FiRefreshCw /> Reset to default
                                        </button>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  })()}

                  {/* ---- Description & visibility ---- */}
                  <section className="of-section">
                    <h4 className="of-section-title">Description & visibility</h4>
                    <div className="form-group">
                      <label>Description <span className="of-optional">Optional</span></label>
                      <textarea
                        value={offerForm.description}
                        onChange={(e) => setOfferForm({ ...offerForm, description: e.target.value })}
                        placeholder="Internal note or short description for the offer"
                        rows="3"
                      />
                    </div>
                    <div className="of-toggles">
                      <label className="of-switch">
                        <input
                          type="checkbox"
                          checked={offerForm.isActive}
                          onChange={(e) => setOfferForm({ ...offerForm, isActive: e.target.checked })}
                        />
                        <span className="of-switch-track" aria-hidden="true" />
                        <span className="of-switch-text">
                          <strong>Active</strong>
                          <small>Customers can use this offer</small>
                        </span>
                      </label>
                      {offerForm.offerType === 'bundle' && (
                        <label className="of-switch">
                          <input
                            type="checkbox"
                            checked={offerForm.showOnHomePage}
                            onChange={(e) => setOfferForm({ ...offerForm, showOnHomePage: e.target.checked })}
                          />
                          <span className="of-switch-track" aria-hidden="true" />
                          <span className="of-switch-text">
                            <strong>Show on Home Page</strong>
                            <small>Bundle offers are hidden by default</small>
                          </span>
                        </label>
                      )}
                    </div>
                  </section>

                  <div className="form-actions">
                    <button
                      onClick={() => {
                        setShowOfferForm(false);
                        setEditingOffer(null);
                      }}
                      className="cancel-btn"
                    >
                      Cancel
                    </button>
                    <button onClick={handleSaveOffer} className="save-btn">
                      {editingOffer ? 'Update Offer' : 'Create Offer'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="offers-list">
              <div className="offers-list-header">
                <h3>All Offers</h3>
                <span className="cc-count-badge">
                  {offers.filter((o) => o.isActive).length} active · {offers.length} total
                </span>
              </div>
              {offers.length === 0 ? (
                <p className="no-offers">No offers created yet. Create your first offer!</p>
              ) : (
                <div className="offers-grid">
                  {offers.map((offer) => {
                    const type = OFFER_TYPES.find(t => t.value === offer.offerType) || OFFER_TYPES[0];
                    const TypeIcon = type.Icon;
                    const isCoupon = type.value === 'coupon';
                    return (
                      <div key={offer._id} className={`offer-card of-card-${type.value} ${!offer.isActive ? 'inactive' : ''}`}>
                        <div className="offer-card-header">
                          <span className={`of-type-badge of-type-${type.value}`}>
                            <TypeIcon /> {type.label}
                          </span>
                          <span className={`cc-status ${offer.isActive ? 'is-active' : 'is-inactive'}`}>
                            {offer.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>

                        <div className="offer-discount">
                          <span className="discount-value">
                            {isCoupon
                              ? (offer.couponDisplayText ||
                                (offer.discountType === 'percentage' ? `${offer.discount}% OFF` : `₹${offer.discount} OFF`))
                              : (offer.bundleDisplayText || offer.carouselDisplayText ||
                                `${offer.bundleQuantity || 'X'} products at ₹${offer.bundlePrice || '0'}`)}
                          </span>
                        </div>

                        <div className="offer-code"><FiTag /> {offer.code}</div>

                        {!isCoupon && (
                          <div className="of-card-meta">
                            <span>{offer.products?.length || 0} product(s)</span>
                            {offer.subcategories?.length > 0 && (
                              <span>{offer.subcategories.length} {offer.subcategories.length > 1 ? 'subcategories' : 'subcategory'}</span>
                            )}
                            {offer.offerType === 'bundle' && (
                              <span>{offer.showOnHomePage ? 'Shown on Home' : 'Hidden from Home'}</span>
                            )}
                          </div>
                        )}

                        {offer.description && (
                          <div className="offer-description">{offer.description}</div>
                        )}

                        <div className="offer-actions">
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleEditOffer(offer);
                            }}
                            className="cc-btn cc-btn-edit of-grow"
                            type="button"
                          >
                            <FiEdit2 /> Edit
                          </button>
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleDeleteOffer(offer._id);
                            }}
                            className="cc-btn cc-btn-delete"
                            type="button"
                            title="Delete"
                            aria-label={`Delete offer ${offer.code}`}
                          >
                            <FiTrash2 />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Carousel Item Form Modal */}
        {showCarouselItemForm && (
          <div className="address-modal-overlay" onClick={() => {
            setShowCarouselItemForm(false);
            setEditingCarouselItem(null);
            setSelectedProductsForCarousel([]);
          }}>
            <div className="address-modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto' }}>
              <div className="address-modal-header">
                <h3>{editingCarouselItem?._id ? 'Edit Carousel Item' : 'Create Carousel Item'}</h3>
                <button onClick={() => {
                  setShowCarouselItemForm(false);
                  setEditingCarouselItem(null);
                  setSelectedProductsForCarousel([]);
                }}>×</button>
              </div>
              <div style={{ padding: '20px' }}>
                {editingCarouselItem?.imageUrl && (
                  <div style={{ marginBottom: '20px', textAlign: 'center' }}>
                    <img 
                      src={editingCarouselItem.imageUrl} 
                      alt="Carousel preview" 
                      style={{ maxWidth: '100%', maxHeight: '200px', objectFit: 'contain' }}
                    />
                  </div>
                )}
                <div className="form-group">
                  <label>Carousel Item Name *</label>
                  <input
                    type="text"
                    value={editingCarouselItem?.name || ''}
                    onChange={(e) => setEditingCarouselItem({ ...editingCarouselItem, name: e.target.value })}
                    placeholder="e.g., Summer Collection, New Arrivals"
                    maxLength={100}
                  />
                  <small>This name will be used to identify this carousel item</small>
                </div>
                <div className="form-group">
                  <label>Button Text</label>
                  <input
                    type="text"
                    value={editingCarouselItem?.buttonText || ''}
                    onChange={(e) => {
                      setEditingCarouselItem({ ...editingCarouselItem, buttonText: e.target.value });
                    }}
                    placeholder="e.g., Shop Now, Explore, View Collection (default: Shop Now)"
                    maxLength={50}
                  />
                  <small>Text to display on the button overlay on the carousel image. Leave empty for default "Shop Now".</small>
                </div>
                <div className="form-group">
                  <label>Select Products</label>
                  <p style={{ fontSize: '12px', color: '#666', marginBottom: '10px' }}>
                    Select products that will be shown when users click on this carousel image
                  </p>
                  {allProducts.length === 0 ? (
                    <p>Loading products...</p>
                  ) : (
                    <div style={{ maxHeight: '300px', overflowY: 'auto', border: '1px solid #ddd', padding: '10px', borderRadius: '4px' }}>
                      <div style={{ marginBottom: '10px' }}>
                        <input
                          type="text"
                          placeholder="Search products..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          style={{ width: '100%', padding: '8px', marginBottom: '10px' }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const allProductIds = allProducts
                              .filter(p => !searchTerm || p.name.toLowerCase().includes(searchTerm.toLowerCase()))
                              .map(p => p._id);
                            setSelectedProductsForCarousel(allProductIds);
                          }}
                          style={{ marginRight: '10px', padding: '5px 10px', fontSize: '12px' }}
                        >
                          Select All (Filtered)
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedProductsForCarousel([])}
                          style={{ padding: '5px 10px', fontSize: '12px' }}
                        >
                          Clear All
                        </button>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '10px' }}>
                        {allProducts
                          .filter(p => !searchTerm || p.name.toLowerCase().includes(searchTerm.toLowerCase()))
                          .map((product) => (
                            <label
                              key={product._id}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                padding: '8px',
                                border: selectedProductsForCarousel.includes(product._id) ? '2px solid #4CAF50' : '1px solid #ddd',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                backgroundColor: selectedProductsForCarousel.includes(product._id) ? '#f0f8f0' : 'white'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                                <input
                                  type="checkbox"
                                  checked={selectedProductsForCarousel.includes(product._id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedProductsForCarousel([...selectedProductsForCarousel, product._id]);
                                    } else {
                                      setSelectedProductsForCarousel(selectedProductsForCarousel.filter(id => id !== product._id));
                                    }
                                  }}
                                  style={{ marginRight: '8px' }}
                                />
                                <span style={{ fontSize: '12px', flex: 1, fontWeight: '500' }}>{product.name}</span>
                              </div>
                              {selectedProductsForCarousel.includes(product._id) && (
                                <div style={{ marginLeft: '24px', fontSize: '11px', color: '#666' }}>
                                  <span style={{ color: '#4CAF50', fontWeight: '600' }}>
                                    ₹{product.discountPrice || product.price}
                                  </span>
                                  {product.discountPrice && (
                                    <span style={{ textDecoration: 'line-through', color: '#999', marginLeft: '6px' }}>
                                      ₹{product.price}
                                    </span>
                                  )}
                                </div>
                              )}
                            </label>
                          ))}
                      </div>
                      <p style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
                        {selectedProductsForCarousel.length} product(s) selected
                      </p>
                    </div>
                  )}
                </div>
                <div className="form-group">
                  <label>Show Carousel Item For Countries</label>
                  <p style={{ fontSize: '12px', color: '#666', marginBottom: '10px' }}>
                    Select the countries where this carousel image should be visible. If you don't select anything, it will be shown for all countries.
                  </p>
                  {countryCurrencies.length === 0 ? (
                    <p style={{ fontSize: '12px', color: '#999' }}>
                      {countryCurrencies.length === 0 ? 'Loading countries...' : 'No countries configured yet. Go to "Country &amp; Currency" tab to add countries.'}
                    </p>
                  ) : (
                    <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #ddd', padding: '10px', borderRadius: '4px' }}>
                      <div style={{ marginBottom: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => {
                            const activeCountries = countryCurrencies.filter(cc => cc.isActive !== false).map(c => c.countryCode);
                            setSelectedCountriesForCarouselItem(activeCountries);
                          }}
                          style={{ padding: '5px 10px', fontSize: '12px' }}
                        >
                          Select All Active
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedCountriesForCarouselItem([])}
                          style={{ padding: '5px 10px', fontSize: '12px' }}
                        >
                          Clear All (Show For All)
                        </button>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px' }}>
                        {countryCurrencies.filter(cc => cc.isActive !== false).map((cc) => (
                          <label
                            key={cc._id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              padding: '6px 8px',
                              border: selectedCountriesForCarouselItem.includes(cc.countryCode)
                                ? '2px solid #4CAF50'
                                : '1px solid #ddd',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              backgroundColor: selectedCountriesForCarouselItem.includes(cc.countryCode)
                                ? '#f0f8f0'
                                : 'white',
                              fontSize: '12px'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={selectedCountriesForCarouselItem.includes(cc.countryCode)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedCountriesForCarouselItem([
                                    ...selectedCountriesForCarouselItem,
                                    cc.countryCode
                                  ]);
                                } else {
                                  setSelectedCountriesForCarouselItem(
                                    selectedCountriesForCarouselItem.filter(code => code !== cc.countryCode)
                                  );
                                }
                              }}
                              style={{ marginRight: '8px' }}
                            />
                            <span style={{ flex: 1 }}>
                              {cc.country} ({cc.countryCode}) - {cc.currency}
                            </span>
                          </label>
                        ))}
                      </div>
                      <p style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
                        {selectedCountriesForCarouselItem.length > 0
                          ? `${selectedCountriesForCarouselItem.length} country(ies) selected`
                          : 'No country selected: this carousel item will be shown for all countries.'}
                      </p>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                  <button
                    onClick={handleSaveCarouselItem}
                    className="save-notes-btn"
                    style={{ flex: 1 }}
                  >
                    💾 Save
                  </button>
                  <button
                    onClick={() => {
                      setShowCarouselItemForm(false);
                      setEditingCarouselItem(null);
                      setSelectedProductsForCarousel([]);
                    }}
                    className="cancel-notes-btn"
                    style={{ flex: 1 }}
                  >
                    ❌ Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;


