import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
// Storefront theme – must be imported after App so it loads after the page stylesheets
import './theme.css';
// Colour palette – every storefront colour token; loaded last so it wins
import './palette.css';

const root = ReactDOM.createRoot(document.getElementById('root'));

// Disable StrictMode in production to avoid double renders on mobile
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction) {
  root.render(<App />);
} else {
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}


