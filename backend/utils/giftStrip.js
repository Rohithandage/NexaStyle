// Home page gift strip (the slim band under the hero that holds the page's <h1>).
// Stored as JSON in Settings under key 'gift_strip'; edited from Admin → Gift Strip.

const GIFT_STRIP_KEY = 'gift_strip';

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
    { icon: '🎄', label: 'Christmas' }
  ],
  moreText: '& more',
  buttonText: 'Find a Gift',
  buttonLink: '#gifts'
};

const MAX_OCCASIONS = 12;

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Returns a clean gift strip object, or throws an Error with a user-facing message.
const sanitizeGiftStrip = (input = {}) => {
  const title = str(input.title, 120);
  if (!title) throw new Error('Title is required (it is the home page heading).');

  const occasions = (Array.isArray(input.occasions) ? input.occasions : [])
    .map((o) => ({ icon: str(o && o.icon, 16), label: str(o && o.label, 40) }))
    .filter((o) => o.label);
  if (occasions.length > MAX_OCCASIONS) {
    throw new Error(`At most ${MAX_OCCASIONS} occasions are allowed.`);
  }

  const buttonLink = str(input.buttonLink, 300) || DEFAULT_GIFT_STRIP.buttonLink;
  // Only in-page anchors (#gifts) or site paths (/products?...) — no external/javascript: URLs
  if (!/^#[A-Za-z][\w-]*$/.test(buttonLink) && !/^\/(?!\/)/.test(buttonLink)) {
    throw new Error('Button link must be a section anchor like #gifts or a site path like /products.');
  }

  return {
    enabled: input.enabled !== false,
    icon: str(input.icon, 16),
    title,
    subtitle: str(input.subtitle, 200),
    occasions,
    moreText: str(input.moreText, 40),
    buttonText: str(input.buttonText, 40),
    buttonLink
  };
};

// Reads the stored strip merged over defaults (so new fields always have a value).
const readGiftStrip = async (Settings) => {
  const setting = await Settings.findOne({ key: GIFT_STRIP_KEY });
  if (!setting) return { ...DEFAULT_GIFT_STRIP };
  try {
    return { ...DEFAULT_GIFT_STRIP, ...JSON.parse(setting.value) };
  } catch {
    return { ...DEFAULT_GIFT_STRIP };
  }
};

module.exports = { GIFT_STRIP_KEY, DEFAULT_GIFT_STRIP, sanitizeGiftStrip, readGiftStrip };
