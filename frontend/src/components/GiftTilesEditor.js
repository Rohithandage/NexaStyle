import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import {
  FiPlus, FiTrash2, FiChevronUp, FiChevronDown, FiSave, FiX, FiSearch, FiStar, FiRotateCcw, FiUploadCloud, FiImage
} from 'react-icons/fi';
import api from '../api/api';
import { getOptimizedImageUrl } from '../utils/config';
import { buildAutoGiftSection, resolveTileProducts, getTileCover, getTileImage, newTileId } from '../utils/giftSection';
import './GiftTilesEditor.css';

// Admin editor for the home page gift tiles ("Gift a Tee They'll Actually Wear").
// Each tile links to a products page showing exactly the products picked here.
const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const MAX_TILES = 8;
const thumb = (p) => (p && p.images && p.images[0] ? getOptimizedImageUrl(p.images[0], 'product-list') : '');

// ---------- Products shown when a tile is clicked ----------
// One grid: browse all products and tick the ones this card shows; "Selected" view to reorder them.
const matchesFilter = (p, query, category) =>
  (!category || p.category === category || (p.alsoInCategories || []).some((c) => c.category === category)) &&
  (!query || `${p.name} ${p.subcategory || ''}`.toLowerCase().includes(query));

const TileProductSelector = ({ tile, allProducts, products, cover, onChange }) => {
  const [view, setView] = useState(products.length > 0 ? 'selected' : 'all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const selected = useMemo(() => new Set(tile.productIds), [tile.productIds]);
  const categories = useMemo(
    () => [...new Set(allProducts.map((p) => p.category).filter(Boolean))].sort(),
    [allProducts]
  );

  const q = query.trim().toLowerCase();
  const filtering = Boolean(q || category);
  const source = view === 'selected' ? products : allProducts;
  const shown = source.filter((p) => matchesFilter(p, q, category));

  const setIds = (ids) => onChange({
    productIds: ids,
    coverProductId: ids.includes(tile.coverProductId) ? tile.coverProductId : '',
  });
  const toggle = (id) => setIds(selected.has(id) ? tile.productIds.filter((x) => x !== id) : [...tile.productIds, id]);
  const selectAllShown = () => setIds([...tile.productIds, ...shown.map((p) => p._id).filter((id) => !selected.has(id))]);
  const unselectAllShown = () => {
    const drop = new Set(shown.map((p) => p._id));
    setIds(tile.productIds.filter((id) => !drop.has(id)));
  };
  const move = (id, dir) => {
    const ids = [...tile.productIds];
    const from = ids.indexOf(id);
    // Step over ids of products that no longer exist so the visible order changes
    let to = from + dir;
    while (to >= 0 && to < ids.length && !products.some((p) => p._id === ids[to])) to += dir;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    setIds(ids);
  };
  const allShownSelected = shown.length > 0 && shown.every((p) => selected.has(p._id));

  return (
    <div className="gte-products">
      <div className="gte-products-head">
        <strong>Products shown when this card is clicked</strong>
        <span className="gte-count">{products.length} selected</span>
        <span className="gte-spacer" />
        <div className="gte-seg" role="tablist" aria-label="Which products to list">
          <button type="button" role="tab" aria-selected={view === 'selected'} className={view === 'selected' ? 'on' : ''} onClick={() => setView('selected')}>
            Selected ({products.length})
          </button>
          <button type="button" role="tab" aria-selected={view === 'all'} className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>
            <FiPlus /> Add from all products ({allProducts.length})
          </button>
        </div>
      </div>

      <div className="gte-picker-bar">
        <label className="gte-search">
          <FiSearch aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by product name…" />
        </label>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {shown.length > 0 && (allShownSelected ? (
          <button type="button" className="gte-link-btn" onClick={unselectAllShown}>
            Unselect {filtering ? `these ${shown.length}` : 'all'}
          </button>
        ) : (
          <button type="button" className="gte-link-btn" onClick={selectAllShown}>
            Select {filtering ? `these ${shown.length}` : `all ${shown.length}`}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="gte-muted gte-empty">
          {view === 'selected' && products.length === 0
            ? 'Nothing selected yet. This card is hidden on the home page until you select products. Click "Add from all products".'
            : 'No products match.'}
        </p>
      ) : (
        <ul className="gte-chosen">
          {shown.map((p) => {
            const isOn = selected.has(p._id);
            const isCover = !tile.image && cover && cover._id === p._id;
            const idx = products.indexOf(p);
            return (
              <li key={p._id} className={`${isOn ? 'on' : ''} ${isCover ? 'cover' : ''}`}>
                <label className="gte-pick" title={isOn ? 'Shown when the card is clicked. Click to remove.' : 'Click to show this product when the card is clicked'}>
                  <input type="checkbox" checked={isOn} onChange={() => toggle(p._id)} />
                  {thumb(p) ? <img src={thumb(p)} alt="" loading="lazy" /> : <span className="gte-noimg" />}
                  <span className="gte-pname" title={p.name}>{p.name}</span>
                </label>
                {isOn && view === 'selected' && (
                  <div className="gte-chip-actions">
                    {!tile.image && (
                      <button type="button" onClick={() => onChange({ coverProductId: p._id })} disabled={!thumb(p)}
                        title={isCover ? 'This photo is the card image' : 'Use this photo as the card image'} className={isCover ? 'star on' : 'star'}>
                        <FiStar />
                      </button>
                    )}
                    {!filtering && (
                      <>
                        <button type="button" onClick={() => move(p._id, -1)} disabled={idx === 0} title="Move earlier"><FiChevronUp /></button>
                        <button type="button" onClick={() => move(p._id, 1)} disabled={idx === products.length - 1} title="Move later"><FiChevronDown /></button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <small className="gte-muted">
        Tick products to show them when this card is clicked on the home page{view === 'selected' && !filtering ? ', in this order' : ''}.
        {!tile.image && products.length > 0 && ' ★ picks the card photo (or upload a tile image above).'}
      </small>
    </div>
  );
};

// ---------- Main editor ----------
const GiftTilesEditor = () => {
  const [allProducts, setAllProducts] = useState([]);
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null); // JSON of last saved form, for dirty check
  const [isAuto, setIsAuto] = useState(false); // nothing saved yet: storefront uses automatic tiles
  const [saving, setSaving] = useState(false);
  const [uploadingTile, setUploadingTile] = useState(null); // tile index whose image is uploading

  useEffect(() => {
    (async () => {
      try {
        const [productsRes, trendingRes, sectionRes] = await Promise.all([
          api.get('/api/products?limit=1000'),
          api.get('/api/products?trending=true&limit=1000'),
          api.get('/api/admin/settings/gift-section', authHeaders()),
        ]);
        const products = productsRes.data.products || [];
        const stored = sectionRes.data.giftSection;
        const initial = stored || buildAutoGiftSection(products, trendingRes.data.products || []);
        setAllProducts(products);
        setIsAuto(!stored);
        setForm(initial);
        setSaved(JSON.stringify(initial));
      } catch (error) {
        console.error('Error loading gift section:', error);
        toast.error('Error loading gift section');
      }
    })();
  }, []);

  const productsById = useMemo(() => new Map(allProducts.map((p) => [p._id, p])), [allProducts]);

  if (!form) return <div className="gte"><p className="gte-muted">Loading gift tiles…</p></div>;

  const dirty = JSON.stringify(form) !== saved;
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setTile = (i, patch) =>
    setForm((f) => ({ ...f, tiles: f.tiles.map((t, idx) => (idx === i ? { ...t, ...patch } : t)) }));
  const moveTile = (i, dir) => {
    const tiles = [...form.tiles];
    [tiles[i], tiles[i + dir]] = [tiles[i + dir], tiles[i]];
    set('tiles', tiles);
  };
  const removeTile = (i) => {
    if (!window.confirm(`Remove the "${form.tiles[i].title || 'untitled'}" tile?`)) return;
    set('tiles', form.tiles.filter((_, idx) => idx !== i));
  };
  const addTile = () => {
    set('tiles', [...form.tiles, { id: newTileId(form.tiles), image: '', eyebrow: '', title: '', tagline: '', productIds: [], coverProductId: '' }]);
  };

  const uploadTileImage = async (i, file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) return toast.error('Use a JPEG, PNG, GIF or WebP image');
    setUploadingTile(i);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await api.post('/api/upload/single', formData, authHeaders());
      if (!res.data.success || !res.data.imageUrl) throw new Error(res.data.message || 'Upload failed');
      setTile(i, { image: res.data.imageUrl });
      toast.success('Tile image uploaded. Save to publish it.');
    } catch (error) {
      console.error('Error uploading tile image:', error);
      toast.error(error.response?.data?.message || error.message || 'Image upload failed');
    } finally {
      setUploadingTile(null);
    }
  };

  const save = async () => {
    const untitled = form.tiles.findIndex((t) => !t.title.trim());
    if (!form.heading.trim()) return toast.error('Section heading is required');
    if (untitled >= 0) return toast.error(`Tile ${untitled + 1} needs a title`);
    setSaving(true);
    try {
      const res = await api.post('/api/admin/settings/gift-section', { giftSection: form }, authHeaders());
      setForm(res.data.giftSection);
      setSaved(JSON.stringify(res.data.giftSection));
      setIsAuto(false);
      toast.success('Gift tiles saved. They are live on the home page.');
    } catch (error) {
      console.error('Error saving gift section:', error);
      toast.error(error.response?.data?.message || 'Error saving gift tiles');
    } finally {
      setSaving(false);
    }
  };

  const resetToAuto = async () => {
    if (!window.confirm('Go back to automatic tiles? Your custom tiles and product picks will be deleted.')) return;
    try {
      await api.delete('/api/admin/settings/gift-section', authHeaders());
      const trendingRes = await api.get('/api/products?trending=true&limit=1000');
      const auto = buildAutoGiftSection(allProducts, trendingRes.data.products || []);
      setForm(auto);
      setSaved(JSON.stringify(auto));
      setIsAuto(true);
      toast.success('Gift tiles are back to automatic.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error resetting gift tiles');
    }
  };

  return (
    <div className="gte">
      <div className="gte-head">
        <div>
          <h2>Home Gift Tiles</h2>
          <p>
            The &ldquo;{form.heading || 'Gift'}&rdquo; section on the home page. Each tile opens a page showing exactly the
            products you pick for it. The tile shows the lowest price of its products.
          </p>
        </div>
        <label className="gte-toggle">
          <input type="checkbox" checked={form.enabled !== false} onChange={(e) => set('enabled', e.target.checked)} />
          <span>{form.enabled !== false ? 'Shown on home page' : 'Hidden'}</span>
        </label>
      </div>

      {isAuto && (
        <div className="gte-notice">
          These tiles are currently <strong>picked automatically</strong> (by keywords and Men/Women category). Edit anything
          and save to take control. Products are pre-filled with what the automatic rules pick today.
        </div>
      )}

      <div className="gte-row">
        <label className="gte-field">
          <span>Section heading *</span>
          <input value={form.heading} maxLength={120} onChange={(e) => set('heading', e.target.value)} />
        </label>
        <label className="gte-field">
          <span>Subtitle</span>
          <input value={form.subtitle} maxLength={200} onChange={(e) => set('subtitle', e.target.value)} />
        </label>
      </div>

      <div className="gte-tiles">
        {form.tiles.map((tile, i) => {
          const products = resolveTileProducts(tile, productsById);
          const cover = getTileCover(tile, products);
          const tileImage = getTileImage(tile, products);
          const previewSrc = tile.image ? getOptimizedImageUrl(tile.image, 'product-list') : thumb(cover);
          return (
            <section key={tile.id || i} className="gte-tile">
              <div className="gte-tile-main">
                {/* Mini preview, same layout as the storefront tile */}
                <div className="gte-preview" style={tileImage ? { backgroundImage: `url(${previewSrc})` } : undefined}>
                  <div className="gte-preview-overlay">
                    {tile.eyebrow && <span className="gte-p-eyebrow">{tile.eyebrow}</span>}
                    <strong>{tile.title || 'Tile title'}</strong>
                    {tile.tagline && <small>{tile.tagline}</small>}
                  </div>
                  {products.length === 0 && <span className="gte-p-warn">No products: hidden on site</span>}
                </div>

                <div className="gte-tile-fields">
                  <div className="gte-tile-top">
                    <span className="gte-tile-num">Tile {i + 1}</span>
                    <div className="gte-icon-btns">
                      <button type="button" onClick={() => moveTile(i, -1)} disabled={i === 0} title="Move up (further left on the site)"><FiChevronUp /></button>
                      <button type="button" onClick={() => moveTile(i, 1)} disabled={i === form.tiles.length - 1} title="Move down (further right on the site)"><FiChevronDown /></button>
                      <button type="button" className="danger" onClick={() => removeTile(i)} title="Remove tile"><FiTrash2 /></button>
                    </div>
                  </div>
                  <label className="gte-field">
                    <span>Badge</span>
                    <input value={tile.eyebrow} maxLength={40} placeholder="e.g. Gifts for him" onChange={(e) => setTile(i, { eyebrow: e.target.value })} />
                  </label>
                  <label className="gte-field">
                    <span>Title *</span>
                    <input value={tile.title} maxLength={80} placeholder="e.g. Oversized Streetwear" onChange={(e) => setTile(i, { title: e.target.value })} />
                  </label>
                  <label className="gte-field">
                    <span>Tagline</span>
                    <input value={tile.tagline} maxLength={160} onChange={(e) => setTile(i, { tagline: e.target.value })} />
                  </label>
                  <div className="gte-field">
                    <span>Tile image</span>
                    <div className="gte-image-row">
                      {tile.image
                        ? <img src={getOptimizedImageUrl(tile.image, 'product-list')} alt="" className="gte-image-thumb" />
                        : <span className="gte-image-thumb empty"><FiImage /></span>}
                      <label className={`gte-btn ghost sm${uploadingTile === i ? ' disabled' : ''}`}>
                        <FiUploadCloud /> {uploadingTile === i ? 'Uploading…' : tile.image ? 'Replace image' : 'Upload image'}
                        <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden disabled={uploadingTile !== null}
                          onChange={(e) => { uploadTileImage(i, e.target.files[0]); e.target.value = ''; }} />
                      </label>
                      {tile.image && (
                        <button type="button" className="gte-link-btn" onClick={() => setTile(i, { image: '' })}>Remove</button>
                      )}
                    </div>
                    <small className="gte-muted">
                      {tile.image
                        ? 'This image is used for the tile, separate from the products.'
                        : 'No tile image: the ★ product photo is used. Portrait images (about 3:4) look best.'}
                    </small>
                  </div>
                </div>
              </div>

              <TileProductSelector
                tile={tile}
                allProducts={allProducts}
                products={products}
                cover={cover}
                onChange={(patch) => setTile(i, patch)}
              />
            </section>
          );
        })}
      </div>

      <button type="button" className="gte-add" onClick={addTile} disabled={form.tiles.length >= MAX_TILES}>
        <FiPlus /> Add tile {form.tiles.length >= MAX_TILES && `(max ${MAX_TILES})`}
      </button>

      <div className="gte-actions">
        {!isAuto && (
          <button type="button" className="gte-btn ghost" onClick={resetToAuto} title="Delete custom tiles and use automatic picks">
            <FiRotateCcw /> Use automatic tiles
          </button>
        )}
        <span className="gte-spacer" />
        {dirty && <span className="gte-unsaved">Unsaved changes</span>}
        <button type="button" className="gte-btn ghost" onClick={() => setForm(JSON.parse(saved))} disabled={!dirty || saving}>
          <FiX /> Discard
        </button>
        <button type="button" className="gte-btn primary" onClick={save} disabled={(!dirty && !isAuto) || saving}>
          <FiSave /> {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
};

export default GiftTilesEditor;
