// Home page gift tiles section ("Gift a Tee They'll Actually Wear").
// Stored as JSON in Settings under key 'gift_section'; edited from Admin → Gifts.
// When nothing is saved the storefront picks tiles automatically.

const GIFT_SECTION_KEY = 'gift_section';
const MAX_TILES = 8;
const MAX_PRODUCTS_PER_TILE = 200;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const TILE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Returns a clean gift section object, or throws an Error with a user-facing message.
const sanitizeGiftSection = (input = {}) => {
  const heading = str(input.heading, 120);
  if (!heading) throw new Error('Section heading is required.');

  const rawTiles = Array.isArray(input.tiles) ? input.tiles : [];
  if (rawTiles.length > MAX_TILES) throw new Error(`At most ${MAX_TILES} tiles are allowed.`);

  const usedIds = new Set();
  const tiles = rawTiles.map((t, i) => {
    const title = str(t && t.title, 80);
    if (!title) throw new Error(`Tile ${i + 1} needs a title.`);
    const productIds = [...new Set((Array.isArray(t.productIds) ? t.productIds : [])
      .map((id) => String(id))
      .filter((id) => OBJECT_ID.test(id)))];
    if (productIds.length > MAX_PRODUCTS_PER_TILE) {
      throw new Error(`Tile "${title}" has more than ${MAX_PRODUCTS_PER_TILE} products.`);
    }
    const coverProductId = productIds.includes(String(t.coverProductId)) ? String(t.coverProductId) : '';
    // Stable id used in the tile's link (/products?gift=<id>); kept across edits and reorders
    let id = str(t.id, 40).toLowerCase();
    if (!TILE_ID.test(id) || usedIds.has(id)) {
      const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'tile';
      id = base;
      for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
    }
    usedIds.add(id);
    // Optional uploaded tile image; falls back to a product photo when empty
    const image = str(t.image, 500);
    if (image && !/^https?:\/\//i.test(image) && !/^\/uploads\//.test(image)) {
      throw new Error(`Tile "${title}" has an invalid image URL.`);
    }
    return {
      id,
      image,
      eyebrow: str(t.eyebrow, 40),
      title,
      tagline: str(t.tagline, 160),
      productIds,
      coverProductId
    };
  });

  return {
    enabled: input.enabled !== false,
    heading,
    subtitle: str(input.subtitle, 200),
    tiles
  };
};

// The saved section, or null when the admin has never saved one (storefront then uses automatic tiles).
const readGiftSection = async (Settings) => {
  const setting = await Settings.findOne({ key: GIFT_SECTION_KEY });
  if (!setting) return null;
  try {
    // Re-run validation so data saved before tile ids/images existed gets stable ids (from titles)
    return sanitizeGiftSection(JSON.parse(setting.value));
  } catch {
    return null;
  }
};

module.exports = { GIFT_SECTION_KEY, sanitizeGiftSection, readGiftSection };
