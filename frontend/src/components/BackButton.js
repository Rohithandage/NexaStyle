import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FiArrowLeft } from 'react-icons/fi';
import { PageTitleSlot } from './PageTitle';
import './BackButton.css';

// Routes where the global back bar is not shown.
// Product pages render their own back button next to the breadcrumb,
// and the admin dashboard renders one inside its header.
const HIDDEN_EXACT = ['/', '/login-success', '/admin'];
const HIDDEN_PREFIXES = ['/product/', '/auth/', '/admin/'];

export const shouldShowGlobalBack = (pathname) =>
  !HIDDEN_EXACT.includes(pathname) &&
  !HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix));

// Where to go when the user landed directly on a page (no in-app history).
const getFallbackPath = (pathname) => {
  if (pathname === '/checkout') return '/cart';
  if (pathname.startsWith('/product/')) return '/products';
  return '/';
};

const BackButton = ({ fallback, label = 'Back', className = '' }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const handleBack = () => {
    // React Router stores the history index in window.history.state.idx.
    // idx > 0 means there is a previous page inside the app to return to.
    const idx = window.history.state && window.history.state.idx;
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1);
    } else {
      navigate(fallback || getFallbackPath(pathname), { replace: true });
    }
  };

  return (
    <button
      type="button"
      className={`back-button ${className}`.trim()}
      onClick={handleBack}
      aria-label="Go back to the previous page"
    >
      <FiArrowLeft aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
};

// Full-width bar used on every page from App.js
export const GlobalBackBar = () => {
  const { pathname } = useLocation();
  if (!shouldShowGlobalBack(pathname)) return null;

  return (
    <div className="global-back-bar">
      <BackButton />
      <PageTitleSlot />
      <span className="global-back-bar-spacer" aria-hidden="true" />
    </div>
  );
};

export default BackButton;
