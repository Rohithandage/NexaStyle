import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  FiAlertTriangle, FiChevronRight, FiClock, FiEye, FiMapPin, FiRefreshCw,
  FiSearch, FiShoppingBag, FiUsers, FiX, FiLogIn, FiMonitor, FiUserPlus,
  FiShoppingCart, FiCheckCircle, FiXCircle
} from 'react-icons/fi';
import api from '../api/api';
import BackButton from '../components/BackButton';
import ActivityFeed, { formatPlace } from '../components/ActivityFeed';
import './AdminDashboard.css';
import './CountryInsights.css';

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' }
];

const VISITS_PAGE = 50;

const formatDateTime = (d) => {
  if (!d) return '—';
  return new Date(d).toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
  });
};

const formatRelative = (d) => {
  if (!d) return '';
  const diff = Date.now() - new Date(d).getTime();
  const day = 86400000;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < day) return `${Math.floor(diff / 3600000)} h ago`;
  if (diff < 30 * day) return `${Math.floor(diff / day)} d ago`;
  return '';
};

// "1 Dec 2026, 5:42 PM" with "(3 h ago)" alongside when recent
const DateTime = ({ value, className = '' }) => {
  if (!value) return <span className={className}>—</span>;
  const rel = formatRelative(value);
  return (
    <time className={`ci-time ${className}`} dateTime={new Date(value).toISOString()}>
      {formatDateTime(value)}
      {rel && <small>{rel}</small>}
    </time>
  );
};

const methodLabel = (m) => (m === 'google' ? 'Google' : m === 'register' ? 'Signed up' : m === 'email' ? 'Email' : m || '');

const CountryInsights = () => {
  const { code: rawCode } = useParams();
  const code = String(rawCode || '').toUpperCase();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const period = PERIODS.some(p => p.key === searchParams.get('period')) ? searchParams.get('period') : 'all';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState(() => new Set());
  const [peopleSearch, setPeopleSearch] = useState('');
  const [peopleTab, setPeopleTab] = useState('all'); // new | loggedIn | all
  const [checkoutFilter, setCheckoutFilter] = useState('all'); // all | ordered | abandoned | in_progress
  const [visitFilter, setVisitFilter] = useState('all'); // all | users | guests
  const [visitCount, setVisitCount] = useState(VISITS_PAGE);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get(`/api/analytics/country/${encodeURIComponent(code)}`, {
      params: { period },
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    })
      .then(res => { if (!cancelled) setData(res.data); })
      .catch(() => { if (!cancelled) { setData(null); toast.error('Could not load country details'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [code, period, reloadKey]);

  useEffect(() => { setVisitCount(VISITS_PAGE); }, [period, visitFilter]);

  const setPeriod = (p) => {
    const next = new URLSearchParams(searchParams);
    if (p === 'all') next.delete('period'); else next.set('period', p);
    setSearchParams(next, { replace: true });
  };

  // One row per user: sign-up + login info (members) merged with signed-in visit info
  const people = useMemo(() => {
    if (!data) return [];
    const visitsByUser = {};
    (data.signedInVisitors || []).forEach(s => { visitsByUser[s.userId] = s; });
    return (data.members || []).map(m => {
      const v = visitsByUser[m.userId];
      return {
        ...m,
        visits: v ? v.visits : 0,
        lastSeen: v ? v.lastSeen : null,
        seenAt: v ? formatPlace(v.city, v.regionName, data.country || '') : ''
      };
    });
  }, [data]);

  // "Logged in" = a recorded login, or seen browsing while signed in
  const isLoggedIn = (p) => p.loginsInPeriod > 0 || p.signedInVisits > 0 || p.visits > 0;
  const lastActive = (p) => Math.max(new Date(p.lastLoginAt || 0), new Date(p.lastSeen || 0));

  const peopleCounts = {
    new: people.filter(p => p.isNew).length,
    loggedIn: people.filter(isLoggedIn).length,
    all: people.length
  };

  const filteredPeople = people.filter(p => {
    if (peopleTab === 'new' && !p.isNew) return false;
    if (peopleTab === 'loggedIn' && !isLoggedIn(p)) return false;
    const q = peopleSearch.trim().toLowerCase();
    return !q || [p.name, p.email, p.signupPlace, p.lastLoginPlace, p.shippingPlace, p.seenAt]
      .filter(Boolean).join(' ').toLowerCase().includes(q);
  }).sort((a, b) => (peopleTab === 'new'
    ? new Date(b.joinedAt || 0) - new Date(a.joinedAt || 0)
    : lastActive(b) - lastActive(a)));

  const visits = (data?.recentVisits || []).filter(v =>
    visitFilter === 'all' || (visitFilter === 'users' ? !!v.email : !v.email));

  const toggleRegion = (key) => setExpanded(prev => {
    const n = new Set(prev);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });

  const countryName = data?.country || searchParams.get('name') || code;
  const t = data?.totals;
  const maxRegion = Math.max(1, ...(data?.regions || []).map(r => r.visits));
  const maxOrderState = Math.max(1, ...(data?.orderStates || []).map(s => s.orders));

  return (
    <div className="admin-dashboard ci-page">
      <div className="admin-container">
        <header className="ci-header">
          <BackButton fallback="/admin" />
          <div className="ci-title">
            {/^[A-Z]{2}$/.test(code) && (
              <img src={`https://flagcdn.com/w80/${code.toLowerCase()}.png`} alt="" width="48" height="36" />
            )}
            <div>
              <h1>{countryName}</h1>
              <p>Where visitors come from, who is signed in, and when</p>
            </div>
          </div>
          <div className="ci-controls">
            <div className="an-periods" role="radiogroup" aria-label="Period">
              {PERIODS.map(p => (
                <button key={p.key} type="button" role="radio" aria-checked={period === p.key}
                  className={period === p.key ? 'active' : ''} onClick={() => setPeriod(p.key)}>
                  {p.label}
                </button>
              ))}
            </div>
            <button type="button" className="an-refresh" onClick={() => setReloadKey(k => k + 1)} aria-label="Refresh" title="Refresh" disabled={loading}>
              <FiRefreshCw className={loading ? 'spin' : ''} />
            </button>
          </div>
        </header>

        {loading && !data ? (
          <div className="ci-card"><div className="dashboard-loading"><span className="dashboard-spinner" aria-hidden="true" /> Loading {countryName}…</div></div>
        ) : !data ? (
          <div className="ci-card">
            <div className="pm-empty">
              <FiAlertTriangle />
              <p>Couldn't load details for this country.</p>
              <button type="button" className="pm-link-btn" onClick={() => navigate('/admin')}>Back to dashboard</button>
            </div>
          </div>
        ) : (
          <div className={`ci-content ${loading ? 'is-loading' : ''}`}>
            {/* KPIs */}
            <div className="ci-kpis">
              <div className="ci-kpi"><span><FiEye /> Visits</span><strong>{t.visits}</strong></div>
              <div className="ci-kpi"><span><FiMonitor /> Unique IPs</span><strong>{t.uniqueVisitors}</strong></div>
              <button type="button" className="ci-kpi ci-kpi-btn" onClick={() => setPeopleTab('new')}>
                <span><FiUserPlus /> New sign-ups</span><strong>{peopleCounts.new}</strong>
              </button>
              <button type="button" className="ci-kpi ci-kpi-btn" onClick={() => setPeopleTab('loggedIn')}>
                <span><FiLogIn /> Logged in</span><strong>{peopleCounts.loggedIn}</strong>
              </button>
              <button type="button" className="ci-kpi ci-kpi-btn" onClick={() => document.getElementById('ci-checkout')?.scrollIntoView({ behavior: 'smooth' })}>
                <span><FiShoppingCart /> Reached checkout</span>
                <strong>{data.checkoutStats?.sessions || 0}</strong>
              </button>
              <div className="ci-kpi"><span><FiShoppingBag /> Orders</span><strong>{t.orders}</strong></div>
            </div>

            {t.visits > 0 && t.withRegion < t.visits && (
              <p className="cd-note">
                <FiAlertTriangle /> {t.visits - t.withRegion} older visit{t.visits - t.withRegion === 1 ? ' was' : 's were'} recorded
                before state/city tracking was added and appear as “Unknown”. New visits include state and city.
              </p>
            )}

            <div className="ci-grid">
              {/* States & cities */}
              <section className="ci-card">
                <div className="ci-card-head">
                  <h2>Visitors by state</h2>
                  <span className="cc-count-badge">{data.regions.length} states</span>
                </div>
                {data.regions.length === 0 ? (
                  <p className="an-empty">No visits in this period.</p>
                ) : (
                  <ul className="cd-regions">
                    {data.regions.map(r => {
                      const key = r.regionName;
                      const open = expanded.has(key);
                      return (
                        <li key={key} className={open ? 'open' : ''}>
                          <button type="button" className="cd-region-row" aria-expanded={open} onClick={() => toggleRegion(key)}>
                            <FiChevronRight className="cd-caret" />
                            <span className={`cd-region-name ${r.regionName === 'Unknown' ? 'muted' : ''}`}>
                              {r.regionName}
                              <small>{r.cities.length} {r.cities.length === 1 ? 'city' : 'cities'} · {r.uniqueVisitors} unique IPs</small>
                            </span>
                            <span className="cd-bar"><span style={{ width: `${(r.visits / maxRegion) * 100}%` }} /></span>
                            <span className="cd-num">{r.visits}</span>
                          </button>
                          {open && (
                            <ul className="cd-cities">
                              {r.cities.map(c => (
                                <li key={c.city}><FiMapPin /> <span>{c.city}</span><span className="cd-num">{c.visits}</span></li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Orders by state */}
              <section className="ci-card">
                <div className="ci-card-head">
                  <h2>Orders by shipping state</h2>
                  <span className="cc-count-badge">{t.orders} orders</span>
                </div>
                {data.orderStates.length === 0 ? (
                  <p className="an-empty">No orders shipped to {countryName} in this period.</p>
                ) : (
                  <ul className="cd-regions">
                    {data.orderStates.map(s => (
                      <li key={s.state}>
                        <div className="cd-region-row static">
                          <FiShoppingBag className="cd-caret" />
                          <span className="cd-region-name">
                            {s.state}
                            {s.topCities.length > 0 && <small>{s.topCities.map(c => `${c.city} (${c.orders})`).join(', ')}</small>}
                          </span>
                          <span className="cd-bar"><span className="orders" style={{ width: `${(s.orders / maxOrderState) * 100}%` }} /></span>
                          <span className="cd-num">{s.orders}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Event log: every sign-up and login, with exact time and location */}
            <section className="ci-card">
              <div className="ci-card-head">
                <h2>Sign-up &amp; login activity</h2>
                <span className="ci-muted ci-head-note">Times in your local timezone · location from IP address</span>
              </div>
              <ActivityFeed
                events={data.events || []}
                pageSize={25}
                emptyText={`No sign-ups or logins from ${countryName} in this period yet.`}
              />
            </section>

            {/* Checkout: who reached checkout and whether they ordered */}
            {(() => {
              const cs = data.checkoutStats || { sessions: 0, users: 0, ordered: 0, abandoned: 0, inProgress: 0, abandonedValue: 0 };
              const rowsAll = data.checkouts || [];
              const rows = rowsAll.filter(c => checkoutFilter === 'all' || c.status === checkoutFilter);
              const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
              const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
              const funnel = [
                { label: 'Unique visitors', value: t.uniqueVisitors, note: 'by IP' },
                { label: 'Reached checkout', value: cs.users, note: `${cs.sessions} session${cs.sessions === 1 ? '' : 's'}` },
                { label: 'Ordered', value: cs.ordered, note: `${pct(cs.ordered, cs.sessions)} of checkouts` }
              ];
              const maxF = Math.max(1, ...funnel.map(f => f.value));
              return (
                <section className="ci-card" id="ci-checkout">
                  <div className="ci-card-head">
                    <h2>Checkout <span className="cc-count-badge">{cs.sessions}</span></h2>
                    <span className="ci-muted ci-head-note">Checkout needs login, so every row is a known customer</span>
                  </div>

                  <div className="ck-top">
                    <div className="ck-funnel" aria-label="Checkout funnel">
                      {funnel.map((f, i) => (
                        <div key={f.label} className="ck-step">
                          <div className="ck-step-head">
                            <span>{f.label}</span>
                            <strong>{f.value}</strong>
                          </div>
                          <div className="ck-bar"><span className={`s${i}`} style={{ width: `${(f.value / maxF) * 100}%` }} /></div>
                          <small>{f.note}</small>
                        </div>
                      ))}
                    </div>
                    <div className="ck-stats">
                      <div className="ck-stat ok"><strong>{cs.ordered}</strong><span>ordered</span></div>
                      <div className="ck-stat warn"><strong>{cs.abandoned}</strong><span>abandoned</span></div>
                      <div className="ck-stat"><strong>{cs.inProgress}</strong><span>on checkout now</span></div>
                      <div className="ck-stat warn"><strong>{inr(cs.abandonedValue)}</strong><span>left in abandoned carts</span></div>
                    </div>
                  </div>

                  <div className="af-filters">
                    {[['all', 'All', cs.sessions], ['ordered', 'Ordered', cs.ordered], ['abandoned', 'Abandoned', cs.abandoned], ['in_progress', 'On checkout now', cs.inProgress]].map(([k, l, n]) => (
                      <button key={k} type="button" className={`af-filter ${checkoutFilter === k ? 'active' : ''}`} onClick={() => setCheckoutFilter(k)}>
                        {l} <span>{n}</span>
                      </button>
                    ))}
                  </div>

                  {rows.length === 0 ? (
                    <p className="af-empty">
                      {rowsAll.length === 0
                        ? `Nobody from ${countryName} has reached checkout in this period yet. Checkout tracking starts from now.`
                        : 'No checkouts match this filter.'}
                    </p>
                  ) : (
                    <div className="ci-table-wrap">
                      <table className="ci-table">
                        <thead>
                          <tr>
                            <th><FiClock /> Opened checkout</th>
                            <th>Customer</th>
                            <th>Location</th>
                            <th>Cart</th>
                            <th>Result</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map(c => (
                            <tr key={c.id}>
                              <td>
                                <time className="af-time" dateTime={c.at}>
                                  <strong>{new Date(c.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</strong>
                                  <span>{new Date(c.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                  {formatRelative(c.at) && <small>{formatRelative(c.at)}</small>}
                                </time>
                                {c.views > 1 && <span className="ci-sub">opened {c.views}× in session</span>}
                              </td>
                              <td>
                                <div className="ci-user">
                                  <span className="rv-avatar" aria-hidden="true">{(c.name || c.email || '?').trim().charAt(0).toUpperCase()}</span>
                                  <div>
                                    <strong>{c.name || 'Unnamed user'}</strong>
                                    <a href={`mailto:${c.email}`}>{c.email}</a>
                                  </div>
                                </div>
                              </td>
                              <td>
                                {formatPlace(c.city, c.regionName, countryName) ? (
                                  <>
                                    <span className="ci-place"><FiMapPin /> {formatPlace(c.city, c.regionName, countryName)}</span>
                                    <span className="ci-sub">{c.device}</span>
                                  </>
                                ) : (
                                  <>
                                    <span className="ci-muted">{countryName}</span>
                                    <span className="ci-sub">{c.device}</span>
                                  </>
                                )}
                              </td>
                              <td>
                                <strong className="ck-cart-total">{inr(c.cartTotal)}</strong>
                                <span className="ci-sub">{c.itemsCount} item{c.itemsCount === 1 ? '' : 's'}</span>
                                {c.productNames.length > 0 && (
                                  <span className="ci-sub ck-products" title={c.productNames.join(', ')}>{c.productNames.join(', ')}</span>
                                )}
                              </td>
                              <td>
                                {c.status === 'ordered' ? (
                                  <>
                                    <span className="ck-status ordered"><FiCheckCircle /> Ordered</span>
                                    <span className="ci-sub">
                                      {inr(c.orderAmount)} · {new Date(c.orderAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                                      {c.paymentMethod ? ` · ${c.paymentMethod === 'cod' ? 'COD' : c.paymentMethod.toUpperCase()}` : ''}
                                    </span>
                                  </>
                                ) : c.status === 'in_progress' ? (
                                  <span className="ck-status live"><FiClock /> On checkout now</span>
                                ) : (
                                  <>
                                    <span className="ck-status abandoned"><FiXCircle /> Abandoned</span>
                                    <span className="ci-sub">no order within 24 h</span>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              );
            })()}

            {/* People: sign-ups & logins */}
            <section className="ci-card">
              <div className="ci-card-head">
                <h2>Users</h2>
                {people.length > 0 && (
                  <div className="pm-search ci-search">
                    <FiSearch className="pm-search-icon" />
                    <input type="search" value={peopleSearch} onChange={(e) => setPeopleSearch(e.target.value)}
                      placeholder="Search name, email, city…" aria-label="Search users" />
                    {peopleSearch && (
                      <button type="button" className="pm-search-clear" onClick={() => setPeopleSearch('')} aria-label="Clear search"><FiX /></button>
                    )}
                  </div>
                )}
              </div>

              <div className="rv-tabs ci-tabs" role="tablist" aria-label="User type">
                {[
                  ['new', 'New sign-ups', peopleCounts.new, FiUserPlus],
                  ['loggedIn', 'Logged in', peopleCounts.loggedIn, FiLogIn],
                  ['all', 'All users', peopleCounts.all, FiUsers]
                ].map(([k, l, n, Icon]) => (
                  <button key={k} type="button" role="tab" aria-selected={peopleTab === k}
                    className={`rv-tab ${peopleTab === k ? 'active' : ''}`} onClick={() => setPeopleTab(k)}>
                    <Icon /> {l} <span className="rv-tab-count">{n}</span>
                  </button>
                ))}
              </div>

              {t.usersWithoutLocation > 0 && (
                <p className="cd-note ci-note-info">
                  <FiAlertTriangle />
                  {t.usersWithoutLocation} account{t.usersWithoutLocation === 1 ? ' has' : 's have'} no login location yet
                  (created before tracking started). They appear here once they log in again, or right away if they've
                  ordered to {countryName} (marked “via shipping address”).
                </p>
              )}

              {filteredPeople.length === 0 ? (
                <div className="pm-empty">
                  {peopleTab === 'new' ? <FiUserPlus /> : peopleTab === 'loggedIn' ? <FiLogIn /> : <FiUsers />}
                  <p>
                    {peopleSearch
                      ? `No users match “${peopleSearch}”.`
                      : peopleTab === 'new'
                        ? `No new sign-ups from ${countryName} in this period.`
                        : peopleTab === 'loggedIn'
                          ? `Nobody has logged in from ${countryName} in this period yet.`
                          : `No users linked to ${countryName} in this period.`}
                  </p>
                </div>
              ) : (
                <div className="ci-table-wrap">
                  <table className="ci-table">
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Signed up</th>
                        <th>Signed up from</th>
                        <th>Last login</th>
                        <th>Logged in from</th>
                        <th className="num">Orders</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPeople.map(p => (
                        <tr key={p.userId}>
                          <td>
                            <div className="ci-user">
                              <span className="rv-avatar" aria-hidden="true">{(p.name || p.email || '?').trim().charAt(0).toUpperCase()}</span>
                              <div>
                                <strong>
                                  {p.name || 'Unnamed user'}
                                  {p.isNew && period !== 'all' && <span className="ci-badge new">New</span>}
                                </strong>
                                <a href={`mailto:${p.email}`}>{p.email}</a>
                              </div>
                            </div>
                          </td>
                          <td>
                            <DateTime value={p.joinedAt} />
                            <span className="ci-sub">
                              <span className={`ci-badge ${p.signupMethod === 'google' ? 'google' : 'email'}`}>
                                {p.signupMethod === 'google' ? 'Google' : 'Email'}
                              </span>
                            </span>
                          </td>
                          <td>
                            {p.signupPlace ? (
                              <>
                                <span className="ci-place"><FiMapPin /> {p.signupPlace}</span>
                                {p.signupDevice && <span className="ci-sub">{p.signupDevice}</span>}
                              </>
                            ) : p.source === 'shipping' && p.shippingPlace ? (
                              <>
                                <span className="ci-place"><FiShoppingBag /> {p.shippingPlace}</span>
                                <span className="ci-sub">via shipping address</span>
                              </>
                            ) : <span className="ci-muted">Not recorded<span className="ci-sub">joined before tracking</span></span>}
                          </td>
                          <td>
                            {p.lastLoginAt ? (
                              <>
                                <DateTime value={p.lastLoginAt} />
                                <span className="ci-sub">
                                  {methodLabel(p.lastLoginMethod)}
                                  {p.loginsInPeriod > 1 ? ` · ${p.loginsInPeriod} logins` : ''}
                                </span>
                              </>
                            ) : p.lastSeen ? (
                              <>
                                <DateTime value={p.lastSeen} />
                                <span className="ci-sub">
                                  <span className="ci-badge active">Signed in</span> seen browsing · {p.visits} visit{p.visits === 1 ? '' : 's'}
                                </span>
                              </>
                            ) : <span className="ci-muted">No login recorded</span>}
                          </td>
                          <td>
                            {p.lastLoginPlace ? (
                              <>
                                <span className="ci-place"><FiMapPin /> {p.lastLoginPlace}</span>
                                {p.lastLoginDevice && <span className="ci-sub">{p.lastLoginDevice}</span>}
                              </>
                            ) : p.lastSeen ? (
                              <>
                                <span className="ci-place"><FiEye /> {p.seenAt || formatPlace('', '', countryName)}</span>
                                <span className="ci-sub">last visit</span>
                              </>
                            ) : <span className="ci-muted">—</span>}
                          </td>
                          <td className="num">{p.orders || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Visit log */}
            <section className="ci-card">
              <div className="ci-card-head">
                <h2>Visit log <span className="cc-count-badge">{data.recentVisits.length}</span></h2>
                <div className="an-periods" role="radiogroup" aria-label="Visitor type">
                  {[['all', 'Everyone'], ['users', 'Signed in'], ['guests', 'Guests']].map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={visitFilter === k}
                      className={visitFilter === k ? 'active' : ''} onClick={() => setVisitFilter(k)}>{l}</button>
                  ))}
                </div>
              </div>
              {visits.length === 0 ? (
                <p className="an-empty">No visits to show.</p>
              ) : (
                <>
                  <div className="ci-table-wrap">
                    <table className="ci-table">
                      <thead>
                        <tr>
                          <th><FiClock /> Date &amp; time</th>
                          <th>Location</th>
                          <th>Visitor</th>
                          <th>Device</th>
                          <th>Page</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visits.slice(0, visitCount).map((v, i) => (
                          <tr key={i}>
                            <td><DateTime value={v.at} /></td>
                            <td><span className="ci-place"><FiMapPin /> {formatPlace(v.city, v.regionName, countryName)}</span></td>
                            <td>{v.email ? <a href={`mailto:${v.email}`} className="ci-email">{v.email}</a> : <span className="ci-muted">Guest</span>}</td>
                            <td className="ci-muted">{v.device}</td>
                            <td className="ci-muted">{v.page || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {visits.length > visitCount && (
                    <div className="pm-load-more">
                      <button type="button" onClick={() => setVisitCount(c => c + VISITS_PAGE)}>
                        Load {Math.min(VISITS_PAGE, visits.length - visitCount)} more
                      </button>
                    </div>
                  )}
                  {data.recentVisits.length >= 500 && (
                    <p className="ci-footnote">Showing the latest 500 visits. Pick a shorter period to see older ones in detail.</p>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

export default CountryInsights;
