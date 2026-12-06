import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { FiPlus, FiTrash2, FiChevronUp, FiChevronDown, FiRotateCcw, FiSave, FiX } from 'react-icons/fi';
import api from '../api/api';
import './GiftStripEditor.css';

// Admin editor for the home page gift strip (band under the hero carousel).
const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const MAX_OCCASIONS = 12;

const GiftStripEditor = () => {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/api/admin/settings/gift-strip', authHeaders())
      .then((res) => {
        setForm(res.data.giftStrip);
        setSaved(res.data.giftStrip);
        setDefaults(res.data.defaults);
      })
      .catch((error) => {
        console.error('Error loading gift strip:', error);
        toast.error('Error loading gift strip');
      });
  }, []);

  if (!form) return <div className="gse"><p className="gse-loading">Loading gift strip…</p></div>;

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setOccasion = (i, field, value) =>
    set('occasions', form.occasions.map((o, idx) => (idx === i ? { ...o, [field]: value } : o)));
  const moveOccasion = (i, dir) => {
    const next = [...form.occasions];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    set('occasions', next);
  };
  const removeOccasion = (i) => set('occasions', form.occasions.filter((_, idx) => idx !== i));
  const addOccasion = () => set('occasions', [...form.occasions, { icon: '', label: '' }]);

  const save = async () => {
    if (!form.title.trim()) {
      toast.error('Title is required');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/api/admin/settings/gift-strip', { giftStrip: form }, authHeaders());
      setForm(res.data.giftStrip);
      setSaved(res.data.giftStrip);
      toast.success('Gift strip saved. It is live on the home page.');
    } catch (error) {
      console.error('Error saving gift strip:', error);
      toast.error(error.response?.data?.message || 'Error saving gift strip');
    } finally {
      setSaving(false);
    }
  };

  const isAnchor = (form.buttonLink || '').startsWith('#');

  return (
    <div className="gse">
      <div className="gse-head">
        <div>
          <h2>Home Gift Strip</h2>
          <p>The band under the hero carousel on the home page. Its title is the page's main heading (H1), so keep it descriptive.</p>
        </div>
        <label className="gse-toggle">
          <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
          <span>{form.enabled ? 'Shown on home page' : 'Hidden'}</span>
        </label>
      </div>

      <div className="gse-preview-wrap">
        <span className="gse-label">Preview</span>
        {form.enabled ? (
          <div className="gse-preview">
            {form.icon && <div className="gse-p-icon">{form.icon}</div>}
            <div className="gse-p-text">
              <strong>{form.title || 'Title…'}</strong>
              {form.subtitle && <span>{form.subtitle}</span>}
            </div>
            <ul className="gse-p-chips">
              {form.occasions.filter((o) => o.label.trim()).map((o, i) => (
                <li key={i}>{o.icon} {o.label}</li>
              ))}
              {form.moreText && <li className="more">{form.moreText}</li>}
            </ul>
            {form.buttonText && <span className="gse-p-cta">{form.buttonText} →</span>}
          </div>
        ) : (
          <div className="gse-preview gse-preview-off">Hidden: shoppers won't see this band. The title stays in the page for search engines.</div>
        )}
      </div>

      <div className="gse-grid">
        <section className="gse-card">
          <h3>Text</h3>
          <div className="gse-row">
            <label className="gse-field gse-icon-field">
              <span>Icon</span>
              <input value={form.icon} maxLength={16} onChange={(e) => set('icon', e.target.value)} placeholder="🎁" />
            </label>
            <label className="gse-field">
              <span>Title (H1) *</span>
              <input value={form.title} maxLength={120} onChange={(e) => set('title', e.target.value)} />
            </label>
          </div>
          <label className="gse-field">
            <span>Subtitle</span>
            <input value={form.subtitle} maxLength={200} onChange={(e) => set('subtitle', e.target.value)} />
          </label>

          <h3>Button</h3>
          <div className="gse-row">
            <label className="gse-field">
              <span>Button text</span>
              <input value={form.buttonText} maxLength={40} onChange={(e) => set('buttonText', e.target.value)} placeholder="Leave empty to hide" />
            </label>
            <label className="gse-field">
              <span>Button goes to</span>
              <select
                value={isAnchor ? form.buttonLink : '__custom'}
                onChange={(e) => set('buttonLink', e.target.value === '__custom' ? '/products' : e.target.value)}
              >
                <option value="#gifts">Gift section on home page</option>
                <option value="__custom">A page on the site…</option>
              </select>
            </label>
          </div>
          {!isAnchor && (
            <label className="gse-field">
              <span>Page path</span>
              <input value={form.buttonLink} maxLength={300} onChange={(e) => set('buttonLink', e.target.value)} placeholder="/products?category=..." />
              <small>Must start with /, e.g. /products or a copied link path from your site.</small>
            </label>
          )}
        </section>

        <section className="gse-card">
          <h3>Occasion chips <small>{form.occasions.length}/{MAX_OCCASIONS}</small></h3>
          <ul className="gse-occasions">
            {form.occasions.map((o, i) => (
              <li key={i}>
                <input className="gse-occ-icon" value={o.icon} maxLength={16} placeholder="🎂" onChange={(e) => setOccasion(i, 'icon', e.target.value)} aria-label="Chip icon" />
                <input className="gse-occ-label" value={o.label} maxLength={40} placeholder="Label" onChange={(e) => setOccasion(i, 'label', e.target.value)} aria-label="Chip label" />
                <button type="button" onClick={() => moveOccasion(i, -1)} disabled={i === 0} title="Move up"><FiChevronUp /></button>
                <button type="button" onClick={() => moveOccasion(i, 1)} disabled={i === form.occasions.length - 1} title="Move down"><FiChevronDown /></button>
                <button type="button" className="danger" onClick={() => removeOccasion(i)} title="Remove"><FiTrash2 /></button>
              </li>
            ))}
          </ul>
          <button type="button" className="gse-add" onClick={addOccasion} disabled={form.occasions.length >= MAX_OCCASIONS}>
            <FiPlus /> Add occasion
          </button>
          <label className="gse-field">
            <span>Text after chips</span>
            <input value={form.moreText} maxLength={40} onChange={(e) => set('moreText', e.target.value)} placeholder="Leave empty to hide" />
          </label>
          <small className="gse-hint">Chips with an empty label are not shown. Tip: on Windows press Win + . to pick an emoji.</small>
        </section>
      </div>

      <div className="gse-actions">
        {defaults && (
          <button type="button" className="gse-btn ghost" onClick={() => setForm(defaults)} title="Fill the form with the original content (you still need to save)">
            <FiRotateCcw /> Reset to default
          </button>
        )}
        <span className="gse-spacer" />
        {dirty && <span className="gse-unsaved">Unsaved changes</span>}
        <button type="button" className="gse-btn ghost" onClick={() => setForm(saved)} disabled={!dirty || saving}>
          <FiX /> Discard
        </button>
        <button type="button" className="gse-btn primary" onClick={save} disabled={!dirty || saving}>
          <FiSave /> {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
};

export default GiftStripEditor;
