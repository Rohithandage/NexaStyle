// Home page "Gift a Tee They'll Actually Wear" section.
// Edited in Admin → Gifts and stored as Settings key 'gift_section'. Until an admin saves it,
// tiles are picked automatically with the keyword/category rules below (also used to pre-fill the editor).

export const DEFAULT_GIFT_SECTION_TEXT = {
  enabled: true,
  heading: "Gift a Tee They'll Actually Wear",
  subtitle: "Pick who it's for. We'll show you the designs that fit.",
};

const productText = (p) =>
  `${p.name || ''} ${p.description || ''} ${p.subcategory || ''}`.toLowerCase();
const hasKeyword = (keywords) => (p) => keywords.some((k) => productText(p).includes(k));
const inCategory = (category) => (p) =>
  p.category === category || (p.alsoInCategories || []).some((c) => c.category === category);

const AUTO_NICHES = [
  {
    id: 'couples',
    eyebrow: 'Best for anniversaries',
    title: 'Matching Couple Tees',
    tagline: 'Designs that complete each other, one for each of you.',
    match: hasKeyword(['couple', 'together', 'matching', 'his and her', 'his & her', 'valentine', 'pair']),
  },
  {
    id: 'for-him',
    eyebrow: 'Gifts for him',
    title: 'Oversized Streetwear',
    tagline: 'Relaxed hip-hop fits he will wear on repeat.',
    match: inCategory('Men'),
  },
  {
    id: 'for-her',
    eyebrow: 'Gifts for her',
    title: 'Statement Graphic Tees',
    tagline: 'Easy oversized style with art she will love.',
    match: inCategory('Women'),
  },
  {
    id: 'holiday',
    eyebrow: 'Holiday season',
    title: 'Holiday Gift Picks',
    tagline: 'Our trending tees, ready to wrap.',
    match: hasKeyword(['christmas', 'xmas', 'holiday', 'santa', 'winter', 'new year']),
    fallbackToTrending: true,
  },
];

// The section as the automatic rules would build it, in the same shape the admin saves.
export const buildAutoGiftSection = (allProducts = [], trendingProducts = []) => ({
  ...DEFAULT_GIFT_SECTION_TEXT,
  tiles: AUTO_NICHES.map(({ match, fallbackToTrending, ...text }) => {
    let matches = allProducts.filter(match);
    if (matches.length === 0 && fallbackToTrending) matches = trendingProducts;
    return { ...text, image: '', productIds: matches.map((p) => p._id), coverProductId: '' };
  }),
});

// Products of a tile, in the admin's order, skipping ones that are gone or inactive.
export const resolveTileProducts = (tile, productsById) =>
  (tile.productIds || []).map((id) => productsById.get(id)).filter(Boolean);

// The product whose first image is the tile background.
export const getTileCover = (tile, products) => {
  const chosen = products.find((p) => p._id === tile.coverProductId && p.images && p.images[0]);
  return chosen || products.find((p) => p.images && p.images[0]) || null;
};

// Tile background: the uploaded tile image, else the cover product's first photo.
export const getTileImage = (tile, products) => {
  if (tile.image) return tile.image;
  const cover = getTileCover(tile, products);
  return cover ? cover.images[0] : null;
};

// A new, unique tile id for the editor (the server keeps it once saved).
export const newTileId = (tiles = []) => {
  let id;
  do { id = `tile-${Math.random().toString(36).slice(2, 8)}`; } while (tiles.some((t) => t.id === id));
  return id;
};
