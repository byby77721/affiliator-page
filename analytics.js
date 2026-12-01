(() => {
  const ANALYTICS_API_URL = 'https://script.google.com/macros/s/AKfycbyEmJFD_WoD3VYgj2quTGRE9HGre2JOy3a7X2eT4G8yqvGNiyVcmjARe2gRTkg7rIPJ/exec';
  const $ = selector => document.querySelector(selector);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  let events = [];
  let loadToken = 0;
  let selectedVisitor = '';
  const ANALYTICS_CACHE_KEY = 'fieldnoteAnalyticsEvents';
  const PRODUCT_CLICK_CACHE_KEY = 'fieldnoteProductClickTotals';
  window.fieldnoteProductClickCounts = window.fieldnoteProductClickCounts || {};
  window.fieldnoteProductClickCountsByName = window.fieldnoteProductClickCountsByName || {};
  try {
    const cachedCounts = JSON.parse(localStorage.getItem(PRODUCT_CLICK_CACHE_KEY) || 'null');
    if (cachedCounts && typeof cachedCounts === 'object') {
      window.fieldnoteProductClickCounts = cachedCounts.byId || window.fieldnoteProductClickCounts;
      window.fieldnoteProductClickCountsByName = cachedCounts.byName || window.fieldnoteProductClickCountsByName;
    }
  } catch (_) {}
  function cacheProductClickCounts() {
    try { localStorage.setItem(PRODUCT_CLICK_CACHE_KEY, JSON.stringify({ byId: window.fieldnoteProductClickCounts, byName: window.fieldnoteProductClickCountsByName })); } catch (_) {}
  }
  const todayString = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`; };
  const localDate = value => { const [year, month, day] = value.split('-').map(Number); return new Date(year, month - 1, day); };
  const shiftDate = (date, days) => { const next = new Date(date); next.setDate(next.getDate() + days); return next; };
  function dateBounds() {
    const period = $('#analyticsPeriod').value;
    let start, end;
    if (period === 'today' || period === 'date') {
      const value = period === 'today' ? todayString() : $('#analyticsDate').value;
      if (!value) return null;
      start = localDate(value); end = shiftDate(start, 1);
    } else if (period === 'range') {
      const from = $('#analyticsStartDate').value, to = $('#analyticsEndDate').value;
      if (!from || !to) return null;
      start = localDate(from); end = shiftDate(localDate(to), 1);
      if (end <= start) return { invalid: true };
    } else if (period === 'month') {
      const value = $('#analyticsMonth').value;
      if (!value) return null;
      const [year, month] = value.split('-').map(Number);
      start = new Date(year, month - 1, 1); end = new Date(year, month, 1);
    } else {
      const year = Number($('#analyticsYear').value);
      if (!year || year < 2000 || year > 2100) return null;
      start = new Date(year, 0, 1); end = new Date(year + 1, 0, 1);
    }
    return { from: start.toISOString(), to: end.toISOString() };
  }
  function showDateControls() {
    const period = $('#analyticsPeriod').value;
    document.querySelectorAll('[data-period-control]').forEach(control => { control.hidden = control.dataset.periodControl !== period; });
  }
  function socialSource(referrer) {
    if (!referrer) return 'others';
    let hostname = '';
    try { hostname = new URL(referrer).hostname.toLowerCase().replace(/^www\./, ''); } catch (_) { return 'others'; }
    const isDomain = domain => hostname === domain || hostname.endsWith(`.${domain}`);
    if (isDomain('facebook.com') || isDomain('fb.com') || isDomain('fb.watch')) return 'facebook';
    if (isDomain('instagram.com')) return 'instagram';
    if (isDomain('tiktok.com') || isDomain('tiktokv.com')) return 'tiktok';
    if (isDomain('youtube.com') || isDomain('youtu.be') || isDomain('youtube-nocookie.com')) return 'youtube';
    if (isDomain('threads.net')) return 'threads';
    return 'others';
  }
  function deviceSource(platform) {
    const value = String(platform || '').toLowerCase();
    if (/ios|iphone|ipad|ipod/.test(value)) return 'ios';
    if (/android/.test(value)) return 'android';
    if (/windows/.test(value)) return 'windows';
    if (/mac|osx|macintosh/.test(value)) return 'osx';
    return 'others';
  }
  function visitorGroups() {
    const map = new Map();
    events.forEach(item => {
      if (!item.visitorId) return;
      if (!map.has(item.visitorId)) map.set(item.visitorId, []);
      map.get(item.visitorId).push(item);
    });
    return [...map.entries()].map(([id, activity]) => {
      activity.sort((a,b) => Date.parse(a.timestamp)-Date.parse(b.timestamp));
      const firstReferrer = activity.find(item => item.referrer)?.referrer || '';
      const firstPlatform = activity.find(item => item.platform)?.platform || '';
      return { id, activity, latest: activity[activity.length-1], source: socialSource(firstReferrer), device: deviceSource(firstPlatform) };
    })
      .sort((a,b) => Date.parse(b.latest.timestamp)-Date.parse(a.latest.timestamp));
  }
  function eventText(item) {
    if (item.eventType === 'product_click') return t('eventProductClick', item.eventLabel || 'produk');
    if (item.eventType === 'social_click') return t('eventSocialClick', item.eventLabel || 'social media');
    if (item.eventType === 'search') return t('eventSearch', item.searchQuery || item.eventLabel || '');
    return t('eventVisit');
  }
  function updateProductClickBadges(root = document) {
    root.querySelectorAll('[data-product-click-badge]').forEach(badge => {
      const card = badge.closest('[data-product-id]');
      const name = card?.querySelector('h3')?.textContent?.trim().toLowerCase() || '';
      const count = (window.fieldnoteProductClickCounts[badge.dataset.productClickBadge] || 0) + (window.fieldnoteProductClickCountsByName[name] || 0);
      const label = t('productClickBadge', new Intl.NumberFormat().format(count));
      if (badge.textContent !== label) badge.textContent = label;
    });
  }
  async function loadProductClickCounts() {
    if (!ANALYTICS_API_URL || ANALYTICS_API_URL.startsWith('PASTE_')) return;
    try {
      const response = await fetch(`${ANALYTICS_API_URL}?action=productClicks`);
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || 'Analytics request failed');
      window.fieldnoteProductClickCounts = result.counts || {};
      window.fieldnoteProductClickCountsByName = result.legacyCounts || {};
      cacheProductClickCounts();
      updateProductClickBadges();
    } catch (error) {
      try {
        const from = new Date(0).toISOString(), to = new Date(Date.now() + 86400000).toISOString();
        const params = new URLSearchParams({ action: 'analytics', from, to });
        const response = await fetch(`${ANALYTICS_API_URL}?${params}`);
        const result = await response.json();
        if (!response.ok || result.error) throw new Error(result.error || 'Analytics request failed');
        const counts = {}, legacyCounts = {};
        (result.events || []).filter(item => item.eventType === 'product_click').forEach(item => {
          if (item.productId) counts[item.productId] = (counts[item.productId] || 0) + 1;
          else {
            const name = String(item.eventLabel || '').trim().toLowerCase();
            if (name) legacyCounts[name] = (legacyCounts[name] || 0) + 1;
          }
        });
        window.fieldnoteProductClickCounts = counts;
        window.fieldnoteProductClickCountsByName = legacyCounts;
        cacheProductClickCounts();
        updateProductClickBadges();
      } catch (fallbackError) {
        console.error('Unable to load product click totals:', error, fallbackError);
      }
    }
  }
  function renderVisitors() {
    const groups = visitorGroups();
    $('#visitorCount').textContent = new Intl.NumberFormat().format(groups.length);
    $('#visitorList').innerHTML = groups.length ? groups.map(visitor => `<button type="button" class="visitor-row" data-visitor-id="${escapeHtml(visitor.id)}"><span class="visitor-id">${escapeHtml(visitor.id)}</span><span class="visitor-row-meta">${escapeHtml(visitor.latest.timezone || t('unknownValue'))} · ${new Date(visitor.latest.timestamp).toLocaleString()}</span><span class="visitor-row-arrow" aria-hidden="true">›</span></button>`).join('') : `<p class="analytics-empty">${t('noVisitors')}</p>`;
    if (selectedVisitor && !groups.some(visitor => visitor.id === selectedVisitor)) closeDetails();
    renderSocialTraffic(groups);
    renderDeviceTraffic(groups);
    renderTopProducts();
  }
  function renderSocialTraffic(groups) {
    const counts = { facebook: 0, instagram: 0, tiktok: 0, youtube: 0, threads: 0, others: 0 };
    groups.forEach(visitor => { counts[visitor.source] = (counts[visitor.source] || 0) + 1; });
    Object.entries(counts).forEach(([source, count]) => {
      const card = document.querySelector(`[data-social-source="${source}"]`);
      const value = document.querySelector(`[data-social-count="${source}"]`);
      if (card) card.classList.toggle('is-active', count > 0);
      if (value) value.textContent = new Intl.NumberFormat().format(count);
    });
  }
  function renderDeviceTraffic(groups) {
    const counts = { ios: 0, android: 0, windows: 0, osx: 0, others: 0 };
    groups.forEach(visitor => { counts[visitor.device] = (counts[visitor.device] || 0) + 1; });
    Object.entries(counts).forEach(([device, count]) => {
      const card = document.querySelector(`[data-device-source="${device}"]`);
      const value = document.querySelector(`[data-device-count="${device}"]`);
      if (card) card.classList.toggle('is-active', count > 0);
      if (value) value.textContent = new Intl.NumberFormat().format(count);
    });
  }
  function renderTopProducts() {
    const counts = new Map();
    events.filter(item => item.eventType === 'product_click').forEach(item => counts.set(item.eventLabel || t('unknownProduct'), (counts.get(item.eventLabel || t('unknownProduct')) || 0) + 1));
    const top = [...counts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,7);
    $('#topProducts').innerHTML = top.length ? top.map(([name,count]) => `<li><span>${escapeHtml(name)}</span><strong>${new Intl.NumberFormat().format(count)}</strong></li>`).join('') : `<li class="analytics-empty">${t('noProductClicks')}</li>`;
  }
  function showDetails(id) {
    const visitor = visitorGroups().find(item => item.id === id);
    if (!visitor) return;
    selectedVisitor = id;
    const latest = visitor.latest;
    $('#visitorDetailTitle').textContent = id;
    $('#visitorIdentity').innerHTML = [
      [t('timezoneLabel'), latest.timezone], [t('refererLabel'), latest.referrer || t('directVisit')],
      [t('platformLabel'), latest.platform], [t('browserLabel'), latest.browser], [t('viewportLabel'), latest.viewport]
    ].map(([label,value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || t('unknownValue'))}</strong></div>`).join('');
    $('#visitorActivity').innerHTML = visitor.activity.map(item => `<li><span>${escapeHtml(eventText(item))}</span><time>${new Date(item.timestamp).toLocaleString()}</time></li>`).join('');
    $('#visitorDetailPanel').hidden = false;
    $('#visitorDetailPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function closeDetails() { selectedVisitor = ''; $('#visitorDetailPanel').hidden = true; }
  async function loadAnalytics() {
    const bounds = dateBounds();
    if (bounds?.invalid) { $('#analyticsStatus').textContent = t('invalidDateRange'); return; }
    if (!bounds) { $('#analyticsStatus').textContent = t('selectPeriodDates'); return; }
    const token = ++loadToken;
    const rangeKey = `${bounds.from}|${bounds.to}`;
    let cachedRange = null;
    try { cachedRange = JSON.parse(localStorage.getItem(ANALYTICS_CACHE_KEY) || 'null'); } catch (_) {}
    const hasCachedRange = cachedRange?.rangeKey === rangeKey && Array.isArray(cachedRange.events);
    if (hasCachedRange) {
      events = cachedRange.events;
      renderVisitors();
      $('#analyticsStatus').textContent = events.length ? t('analyticsEventCount', events.length) : t('noEventsForPeriod');
    }
    $('#analyticsStatus').textContent = t('loadingAnalytics');
    try {
      if (!ANALYTICS_API_URL || ANALYTICS_API_URL.startsWith('PASTE_')) throw new Error(t('analyticsEndpointNotSet'));
      const params = new URLSearchParams({ action: 'analytics', from: bounds.from, to: bounds.to });
      const response = await fetch(`${ANALYTICS_API_URL}?${params}`);
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || t('analyticsLoadFailed'));
      if (token !== loadToken) return;
      events = Array.isArray(result.events) ? result.events : [];
      try { localStorage.setItem(ANALYTICS_CACHE_KEY, JSON.stringify({ rangeKey, events })); } catch (_) {}
      renderVisitors();
      $('#analyticsStatus').textContent = events.length ? t('analyticsEventCount', events.length) : t('noEventsForPeriod');
    } catch (error) {
      if (token !== loadToken) return;
      if (!hasCachedRange) events = [];
      renderVisitors();
      $('#analyticsStatus').textContent = `${t('analyticsLoadFailed')} ${error.message}`;
    }
  }
  $('#analyticsPeriod').addEventListener('change', () => { showDateControls(); closeDetails(); loadAnalytics(); });
  ['#analyticsDate', '#analyticsStartDate', '#analyticsEndDate', '#analyticsMonth', '#analyticsYear'].forEach(selector => $(selector).addEventListener('change', loadAnalytics));
  $('#visitorCountCard').addEventListener('click', () => {
    const panel = $('#visitorListPanel'), show = panel.hidden;
    panel.hidden = !show;
    $('#visitorCountCard').setAttribute('aria-expanded', String(show));
  });
  $('#visitorList').addEventListener('click', event => { const row = event.target.closest('[data-visitor-id]'); if (row) showDetails(row.dataset.visitorId); });
  $('#closeVisitorDetails').addEventListener('click', closeDetails);
  document.querySelector('[data-view-link="analytics"]').addEventListener('click', () => { setTimeout(loadAnalytics, 0); loadProductClickCounts(); });
  const productGridObserver = new MutationObserver(() => updateProductClickBadges());
  productGridObserver.observe($('#productGrid'), { childList: true, subtree: true });
  window.addEventListener('languagechange', updateProductClickBadges);
  const today = todayString();
  $('#analyticsDate').value = today;
  $('#analyticsStartDate').value = today;
  $('#analyticsEndDate').value = today;
  $('#analyticsMonth').value = today.slice(0,7);
  $('#analyticsYear').value = today.slice(0,4);
  showDateControls();
  updateProductClickBadges();
  loadProductClickCounts();
})();
