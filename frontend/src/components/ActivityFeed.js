import React, { useMemo, useState } from 'react';
import { FiLogIn, FiMapPin, FiShoppingBag, FiUserPlus } from 'react-icons/fi';
import './ActivityFeed.css';

// "Pune, Maharashtra, India" | "Maharashtra, India" | "Pune, India" | "India" | ''
export const formatPlace = (city, regionName, country) => {
  const parts = [city, regionName, country]
    .map(s => (s || '').trim())
    .filter(Boolean)
    .filter((part, index, all) =>
      all.findIndex(other => other.toLowerCase() === part.toLowerCase()) === index
    );
  return parts.join(', ');
};

const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
};

const dayLabel = (d) => {
  const x = new Date(d);
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  if (dayKey(x) === dayKey(today)) return 'Today';
  if (dayKey(x) === dayKey(yest)) return 'Yesterday';
  return x.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const relative = (d) => {
  const diff = Date.now() - new Date(d).getTime();
  if (diff < 0) return '';
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} h ago`;
  return '';
};

/**
 * events: [{ type: 'signup'|'login', at, userId, name, email, method, city, regionName, country,
 *            countryCode?, device?, source?: 'ip'|'shipping', located?: boolean }]
 */
const ActivityFeed = ({ events = [], onRowClick, showCountry = false, pageSize = 25, emptyText }) => {
  const [filter, setFilter] = useState('all');
  const [count, setCount] = useState(pageSize);

  const counts = useMemo(() => ({
    all: events.length,
    signup: events.filter(e => e.type === 'signup').length,
    login: events.filter(e => e.type === 'login').length
  }), [events]);

  const list = useMemo(() => events
    .filter(e => filter === 'all' || e.type === filter)
    .sort((a, b) => new Date(b.at) - new Date(a.at)), [events, filter]);

  const shown = list.slice(0, count);

  // Build rows with day separators
  const rows = [];
  let lastDay = null;
  shown.forEach((e, i) => {
    const k = dayKey(e.at);
    if (k !== lastDay) {
      rows.push({ kind: 'day', key: `d-${k}`, label: dayLabel(e.at) });
      lastDay = k;
    }
    rows.push({ kind: 'event', key: `${e.userId}-${e.type}-${e.at}-${i}`, e });
  });

  return (
    <div className="af">
      <div className="af-filters" role="radiogroup" aria-label="Activity type">
        {[
          ['all', 'All activity', null],
          ['signup', 'Sign-ups', FiUserPlus],
          ['login', 'Logins', FiLogIn]
        ].map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={filter === k}
            className={`af-filter ${filter === k ? 'active' : ''} af-filter-${k}`}
            onClick={() => { setFilter(k); setCount(pageSize); }}
          >
            {Icon && <Icon />} {label} <span>{counts[k]}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="af-empty">
          {emptyText || (filter === 'signup' ? 'No sign-ups yet.' : filter === 'login' ? 'No logins recorded yet.' : 'No sign-ups or logins yet.')}
        </p>
      ) : (
        <div className="af-table-wrap">
          <table className="af-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Time</th>
                <th>User</th>
                <th>Location</th>
                <th>Device</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                if (r.kind === 'day') {
                  return (
                    <tr key={r.key} className="af-day"><td colSpan={5}>{r.label}</td></tr>
                  );
                }
                const e = r.e;
                const place = formatPlace(e.city, e.regionName, showCountry ? '' : e.country);
                const hasCityOrState = !!(e.city || e.regionName);
                const cc = e.countryCode && /^[A-Z]{2}$/.test(e.countryCode) ? e.countryCode : null;
                const clickable = !!(onRowClick && cc);
                const t = new Date(e.at);
                const rel = relative(e.at);
                return (
                  <tr
                    key={r.key}
                    className={`af-row ${clickable ? 'clickable' : ''}`}
                    onClick={clickable ? () => onRowClick(e) : undefined}
                    title={clickable ? `Open ${e.country} details` : undefined}
                  >
                    <td>
                      <span className={`af-type ${e.type}`}>
                        {e.type === 'signup' ? <FiUserPlus /> : <FiLogIn />}
                        {e.type === 'signup' ? 'Signed up' : 'Logged in'}
                      </span>
                      <span className={`af-method ${e.method === 'google' ? 'google' : ''}`}>
                        {e.method === 'google' ? 'Google' : 'Email'}
                      </span>
                    </td>
                    <td>
                      <time className="af-time" dateTime={t.toISOString()} title={t.toString()}>
                        <strong>{t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</strong>
                        <span>{t.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                        {rel && <small>{rel}</small>}
                      </time>
                    </td>
                    <td>
                      <div className="af-user">
                        <span className="af-avatar" aria-hidden="true">{(e.name || e.email || '?').trim().charAt(0).toUpperCase()}</span>
                        <div>
                          <strong>{e.name || 'Unnamed user'}</strong>
                          {e.email && <a href={`mailto:${e.email}`} onClick={(ev) => ev.stopPropagation()}>{e.email}</a>}
                        </div>
                      </div>
                    </td>
                    <td>
                      {place || (showCountry && e.country) ? (
                        <span className="af-place">
                          {cc && showCountry ? (
                            <img src={`https://flagcdn.com/w40/${cc.toLowerCase()}.png`} alt="" width="20" height="15" loading="lazy" />
                          ) : e.source === 'shipping' ? <FiShoppingBag /> : <FiMapPin />}
                          <span>
                            <strong>{place || e.country}</strong>
                            {showCountry && hasCityOrState && e.country && <small>{e.country}</small>}
                            {e.source === 'shipping' && <small>from shipping address</small>}
                            {!hasCityOrState && e.source !== 'shipping' && <small>city/state not available</small>}
                          </span>
                        </span>
                      ) : (
                        <span className="af-muted">
                          Not recorded
                          {e.type === 'signup' && e.located === false && <small>joined before tracking</small>}
                        </span>
                      )}
                    </td>
                    <td className="af-muted">{e.device || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {list.length > count && (
        <div className="af-more">
          <button type="button" onClick={() => setCount(c => c + pageSize)}>
            Load {Math.min(pageSize, list.length - count)} more
          </button>
        </div>
      )}
    </div>
  );
};

export default ActivityFeed;
