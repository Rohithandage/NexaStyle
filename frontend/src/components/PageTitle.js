import React, { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import './PageTitle.css';

// Pages render their <h1> with <PageTitle>. When the global back bar is on
// screen, the heading is portalled into the bar's centre slot so every page
// title sits on the same row as the Back button, centred. When the bar is
// hidden on a route, the heading renders in place, still centred.
//
// `eyebrow` is an optional small label shown above the title, e.g. the parent
// category ("Women") above a subcategory title ("Half Sleeves T-Shirts").

const PageTitleContext = createContext(null);

export const PageTitleProvider = ({ children }) => {
  const [slot, setSlot] = useState(null);
  return (
    <PageTitleContext.Provider value={{ slot, setSlot }}>
      {children}
    </PageTitleContext.Provider>
  );
};

// Rendered by the global back bar.
export const PageTitleSlot = () => {
  const ctx = useContext(PageTitleContext);
  return <div className="page-title-slot" ref={ctx ? ctx.setSlot : undefined} />;
};

const PageTitle = ({ children, eyebrow, className = '' }) => {
  const ctx = useContext(PageTitleContext);
  const heading = (
    <div className="page-title-group">
      {eyebrow && <span className="page-title-eyebrow">{eyebrow}</span>}
      <h1 className={`page-title ${className}`.trim()}>{children}</h1>
    </div>
  );

  if (ctx && ctx.slot) return createPortal(heading, ctx.slot);
  return <div className="page-title-inline">{heading}</div>;
};

export default PageTitle;
