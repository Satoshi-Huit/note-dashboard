// ===== Configuration =====
const SPREADSHEET_ID = '1JtBk6RkUk565_GxwT2YRjbtK0HY6xODIi4GEntvN79A';

const CATEGORY_SHEETS = [
  'X運用', 'Threads運用', 'Instagram運用', 'その他SNS運用',
  '占い・スピリチュアル', '心理学・メンタル', '子育て・育児', '美容・健康',
  '恋愛・マッチングアプリ', 'ビジネス・マーケティング', '夫婦・パートナー',
  'キャリア・転職', '投資・金融', 'AI・テクノロジー', '副業・稼ぎ方・note', 'その他'
];

const SPECIAL_SHEETS = ['新着一覧', '追跡中一覧', '著者一覧', 'マガジン', 'メンバーシップ'];

// ===== State =====
let allArticles = [];       // All articles across categories
let categoryData = {};      // category name -> articles[]
let trackingData = [];       // 追跡中一覧
let authorListData = [];     // 著者一覧
let currentView = 'dashboard';
let currentCategory = null;
let searchQuery = '';
let charts = {};

// ===== Data Fetching (JSONP to avoid CORS) =====
let jsonpCounter = 0;

function fetchSheetData(sheetName) {
  return new Promise((resolve) => {
    const callbackName = `__sheetCallback_${jsonpCounter++}`;
    const sheetEncoded = encodeURIComponent(sheetName);
    const url = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=responseHandler:${callbackName}&sheet=${sheetEncoded}`;

    window[callbackName] = function(data) {
      // Cleanup
      delete window[callbackName];
      const script = document.getElementById(callbackName);
      if (script) script.remove();

      try {
        if (!data.table || !data.table.rows) { resolve([]); return; }
        const cols = data.table.cols.map(c => c.label || '');
        const rows = data.table.rows.map(row => {
          const obj = {};
          row.c.forEach((cell, i) => {
            if (i < cols.length) {
              if (cell && cell.v !== null && cell.v !== undefined) {
                obj[cols[i]] = cell.f || cell.v;
                obj[`_raw_${cols[i]}`] = cell.v;
              } else {
                obj[cols[i]] = '';
                obj[`_raw_${cols[i]}`] = null;
              }
            }
          });
          return obj;
        });
        resolve(rows);
      } catch (err) {
        console.error(`Failed to parse ${sheetName}:`, err);
        resolve([]);
      }
    };

    const script = document.createElement('script');
    script.id = callbackName;
    script.src = url;
    script.onerror = () => {
      delete window[callbackName];
      script.remove();
      console.error(`Failed to fetch ${sheetName}`);
      resolve([]);
    };
    document.head.appendChild(script);

    // Timeout after 15 seconds
    setTimeout(() => {
      if (window[callbackName]) {
        delete window[callbackName];
        script.remove();
        console.warn(`Timeout fetching ${sheetName}`);
        resolve([]);
      }
    }, 15000);
  });
}

async function loadAllData() {
  const loading = document.getElementById('loading');
  loading.classList.remove('hidden');

  // Fetch all category sheets in parallel
  const promises = CATEGORY_SHEETS.map(async (name) => {
    const rows = await fetchSheetData(name);
    return { name, rows };
  });

  // Also fetch tracking and author data
  const trackingPromise = fetchSheetData('追跡中一覧');
  const newArrivalsPromise = fetchSheetData('新着一覧');

  const results = await Promise.all([...promises, trackingPromise, newArrivalsPromise]);

  // Process category data
  allArticles = [];
  categoryData = {};

  for (let i = 0; i < CATEGORY_SHEETS.length; i++) {
    const { name, rows } = results[i];
    const articles = rows.map(r => ({ ...r, _category: name }));
    categoryData[name] = articles;
    allArticles.push(...articles);
  }

  // Tracking data
  trackingData = results[CATEGORY_SHEETS.length] || [];

  // Update nav badges
  updateNavBadges();

  loading.classList.add('hidden');
  document.getElementById('last-update').textContent =
    '最終更新: ' + new Date().toLocaleString('ja-JP', { hour: '2-digit', minute: '2-digit' });

  // Render current view
  renderCurrentView();
}

function updateNavBadges() {
  document.querySelectorAll('.nav-item[data-category]').forEach(item => {
    const cat = item.dataset.category;
    const count = (categoryData[cat] || []).length;
    let badge = item.querySelector('.badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'badge';
      item.appendChild(badge);
    }
    badge.textContent = count;
  });
}

// ===== Utility =====
function parseNum(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return val;
  return parseFloat(String(val).replace(/[,¥円]/g, '')) || 0;
}

function formatNum(n) {
  if (n >= 10000) return (n / 10000).toFixed(1) + '万';
  return n.toLocaleString('ja-JP');
}

function formatYen(n) {
  if (n >= 100000000) return '¥' + (n / 100000000).toFixed(1) + '億';
  if (n >= 10000) return '¥' + (n / 10000).toFixed(0) + '万';
  return '¥' + n.toLocaleString('ja-JP');
}

// ===== Navigation =====
document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    item.classList.add('active');

    if (item.dataset.view) {
      currentView = item.dataset.view;
      currentCategory = null;
    } else if (item.dataset.category) {
      currentView = 'category';
      currentCategory = item.dataset.category;
    }
    renderCurrentView();
  });
});

function renderCurrentView() {
  // Hide all views
  document.querySelectorAll('.view').forEach(v => v.style.display = 'none');

  switch (currentView) {
    case 'dashboard':
      document.getElementById('view-dashboard').style.display = '';
      document.getElementById('page-title').textContent = 'ダッシュボード';
      renderDashboard();
      break;
    case 'all':
      document.getElementById('view-articles').style.display = '';
      document.getElementById('page-title').textContent = '全記事一覧';
      renderArticles(allArticles);
      break;
    case 'category':
      document.getElementById('view-articles').style.display = '';
      document.getElementById('page-title').textContent = currentCategory;
      renderArticles(categoryData[currentCategory] || []);
      break;
    case 'authors':
      document.getElementById('view-authors').style.display = '';
      document.getElementById('page-title').textContent = '著者ランキング';
      renderAuthors();
      break;
    case 'tracking':
      document.getElementById('view-tracking').style.display = '';
      document.getElementById('page-title').textContent = '追跡中一覧';
      renderTracking();
      break;
  }
}

// ===== Dashboard =====
function renderDashboard() {
  const articles = allArticles;

  // KPIs
  const totalArticles = articles.length;
  const prices = articles.map(a => parseNum(a['_raw_価格'] ?? a['価格'])).filter(p => p > 0);
  const avgPrice = prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;
  const likes = articles.map(a => parseNum(a['_raw_スキ数'] ?? a['スキ数']));
  const avgLikes = likes.length ? Math.round(likes.reduce((a, b) => a + b, 0) / likes.length) : 0;

  const sales = articles.map(a => parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']));
  const totalSales = sales.reduce((a, b) => a + b, 0);

  const authorSet = new Set(articles.map(a => a['著者']).filter(Boolean));

  document.getElementById('kpi-total').textContent = formatNum(totalArticles);
  document.getElementById('kpi-avg-price').textContent = formatYen(avgPrice);
  document.getElementById('kpi-total-sales').textContent = formatYen(totalSales);
  document.getElementById('kpi-avg-likes').textContent = formatNum(avgLikes);
  document.getElementById('kpi-authors').textContent = formatNum(authorSet.size);
  document.getElementById('kpi-categories').textContent = CATEGORY_SHEETS.length;

  // Charts
  renderCategoryChart();
  renderPriceChart();
  renderTopLikesChart();
  renderTopSalesChart();
  renderTopArticlesTable();
}

function renderCategoryChart() {
  const labels = [];
  const data = [];
  const colors = [
    '#4f46e5', '#7c3aed', '#ec4899', '#f43f5e', '#f97316',
    '#eab308', '#84cc16', '#22c55e', '#14b8a6', '#06b6d4',
    '#3b82f6', '#8b5cf6', '#d946ef', '#f472b6', '#fb923c', '#a3e635'
  ];

  CATEGORY_SHEETS.forEach((name, i) => {
    const count = (categoryData[name] || []).length;
    if (count > 0) {
      labels.push(name.replace('・', '\n'));
      data.push(count);
    }
  });

  if (charts.categories) charts.categories.destroy();
  charts.categories = new Chart(document.getElementById('chart-categories'), {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors.slice(0, labels.length),
        borderWidth: 0,
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'right', labels: { font: { size: 11 }, padding: 8 } }
      }
    }
  });
}

function renderPriceChart() {
  const ranges = [
    { label: '〜500円', min: 0, max: 500 },
    { label: '500〜1000', min: 500, max: 1000 },
    { label: '1000〜3000', min: 1000, max: 3000 },
    { label: '3000〜5000', min: 3000, max: 5000 },
    { label: '5000〜1万', min: 5000, max: 10000 },
    { label: '1万〜3万', min: 10000, max: 30000 },
    { label: '3万円〜', min: 30000, max: Infinity },
  ];

  const counts = ranges.map(r => {
    return allArticles.filter(a => {
      const p = parseNum(a['_raw_価格'] ?? a['価格']);
      return p > 0 && p >= r.min && p < r.max;
    }).length;
  });

  if (charts.prices) charts.prices.destroy();
  charts.prices = new Chart(document.getElementById('chart-prices'), {
    type: 'bar',
    data: {
      labels: ranges.map(r => r.label),
      datasets: [{
        label: '記事数',
        data: counts,
        backgroundColor: '#4f46e5',
        borderRadius: 6,
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  });
}

function renderTopLikesChart() {
  const sorted = [...allArticles]
    .sort((a, b) => parseNum(b['_raw_スキ数'] ?? b['スキ数']) - parseNum(a['_raw_スキ数'] ?? a['スキ数']))
    .slice(0, 10);

  const labels = sorted.map(a => {
    const t = a['タイトル'] || '';
    return t.length > 25 ? t.slice(0, 25) + '...' : t;
  });
  const data = sorted.map(a => parseNum(a['_raw_スキ数'] ?? a['スキ数']));

  if (charts.topLikes) charts.topLikes.destroy();
  charts.topLikes = new Chart(document.getElementById('chart-top-likes'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'スキ数',
        data,
        backgroundColor: '#ec4899',
        borderRadius: 6,
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true } }
    }
  });
}

function renderTopSalesChart() {
  const sorted = [...allArticles]
    .sort((a, b) => parseNum(b['_raw_最低売上推定'] ?? b['最低売上推定']) - parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']))
    .slice(0, 10);

  const labels = sorted.map(a => {
    const t = a['タイトル'] || '';
    return t.length > 25 ? t.slice(0, 25) + '...' : t;
  });
  const data = sorted.map(a => parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']));

  if (charts.topSales) charts.topSales.destroy();
  charts.topSales = new Chart(document.getElementById('chart-top-sales'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: '推定売上',
        data,
        backgroundColor: '#f59e0b',
        borderRadius: 6,
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true } }
    }
  });
}

function renderTopArticlesTable() {
  const sorted = [...allArticles]
    .sort((a, b) => parseNum(b['_raw_最低売上推定'] ?? b['最低売上推定']) - parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']))
    .slice(0, 20);

  const tbody = document.getElementById('top-articles-body');
  tbody.innerHTML = sorted.map((a, i) => {
    const url = a['URL'] || '#';
    const authorUrl = a['著者URL'] || '#';
    const likes = parseNum(a['_raw_スキ数'] ?? a['スキ数']);
    const price = parseNum(a['_raw_価格'] ?? a['価格']);
    const sales = parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']);

    return `<tr>
      <td class="num">${i + 1}</td>
      <td class="title-cell"><a href="${escHtml(url)}" target="_blank">${escHtml(a['タイトル'] || '')}</a></td>
      <td class="author-cell"><a href="${escHtml(authorUrl)}" target="_blank">${escHtml(a['著者'] || '')}</a></td>
      <td><span class="tag">${escHtml(a['_category'] || '')}</span></td>
      <td class="num">${formatNum(likes)}</td>
      <td class="num price">${formatYen(price)}</td>
      <td class="num sales">${formatYen(sales)}</td>
    </tr>`;
  }).join('');
}

// ===== Articles Table =====
function renderArticles(articles) {
  let filtered = filterArticles(articles);
  filtered = sortArticles(filtered);

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(a =>
      (a['タイトル'] || '').toLowerCase().includes(q) ||
      (a['著者'] || '').toLowerCase().includes(q) ||
      (a['タグ'] || '').toLowerCase().includes(q)
    );
  }

  document.getElementById('article-count').textContent = filtered.length + '件';

  const tbody = document.getElementById('articles-body');
  tbody.innerHTML = filtered.map((a, i) => {
    const url = a['URL'] || '#';
    const authorUrl = a['著者URL'] || '#';
    const likes = parseNum(a['_raw_スキ数'] ?? a['スキ数']);
    const reviews = parseNum(a['_raw_高評価数'] ?? a['高評価数']);
    const price = parseNum(a['_raw_価格'] ?? a['価格']);
    const sales = parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']);
    const tags = (a['タグ'] || '').split(',').filter(Boolean).slice(0, 3);

    return `<tr>
      <td class="num">${i + 1}</td>
      <td class="title-cell"><a href="${escHtml(url)}" target="_blank">${escHtml(a['タイトル'] || '')}</a></td>
      <td class="author-cell"><a href="${escHtml(authorUrl)}" target="_blank">${escHtml(a['著者'] || '')}</a></td>
      <td class="num">${formatNum(likes)}</td>
      <td class="num">${formatNum(reviews)}</td>
      <td class="num price">${price > 0 ? formatYen(price) : '-'}</td>
      <td class="num sales">${sales > 0 ? formatYen(sales) : '-'}</td>
      <td><div class="tags">${tags.map(t => `<span class="tag">${escHtml(t.trim())}</span>`).join('')}</div></td>
    </tr>`;
  }).join('');
}

function filterArticles(articles) {
  const priceFilter = document.getElementById('filter-price').value;
  if (!priceFilter) return [...articles];

  const [min, max] = priceFilter.split('-').map(Number);
  return articles.filter(a => {
    const p = parseNum(a['_raw_価格'] ?? a['価格']);
    if (max) return p >= min && p < max;
    return p >= min;
  });
}

function sortArticles(articles) {
  const sortVal = document.getElementById('filter-sort').value;
  const [field, dir] = sortVal.split('-');
  const mult = dir === 'desc' ? 1 : -1;

  return articles.sort((a, b) => {
    let va, vb;
    switch (field) {
      case 'likes':
        va = parseNum(a['_raw_スキ数'] ?? a['スキ数']);
        vb = parseNum(b['_raw_スキ数'] ?? b['スキ数']);
        break;
      case 'price':
        va = parseNum(a['_raw_価格'] ?? a['価格']);
        vb = parseNum(b['_raw_価格'] ?? b['価格']);
        break;
      case 'sales':
        va = parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']);
        vb = parseNum(b['_raw_最低売上推定'] ?? b['最低売上推定']);
        break;
      case 'date':
        va = a['_raw_記録日時'] || a['記録日時'] || '';
        vb = b['_raw_記録日時'] || b['記録日時'] || '';
        break;
      default:
        va = 0; vb = 0;
    }
    return (va < vb ? 1 : va > vb ? -1 : 0) * mult;
  });
}

function applyFilters() {
  if (currentView === 'category') {
    renderArticles(categoryData[currentCategory] || []);
  } else {
    renderArticles(allArticles);
  }
}

// ===== Authors View =====
function renderAuthors() {
  // Aggregate by author
  const authorMap = {};
  allArticles.forEach(a => {
    const name = a['著者'] || '';
    if (!name) return;
    if (!authorMap[name]) {
      authorMap[name] = {
        name,
        url: a['著者URL'] || '',
        articles: [],
        totalLikes: 0,
        totalSales: 0,
        totalPrice: 0,
        categories: new Set(),
      };
    }
    const entry = authorMap[name];
    entry.articles.push(a);
    entry.totalLikes += parseNum(a['_raw_スキ数'] ?? a['スキ数']);
    entry.totalSales += parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']);
    entry.totalPrice += parseNum(a['_raw_価格'] ?? a['価格']);
    entry.categories.add(a['_category']);
  });

  let authors = Object.values(authorMap);

  // Sort
  const sortVal = document.getElementById('author-sort').value;
  switch (sortVal) {
    case 'articles-desc':
      authors.sort((a, b) => b.articles.length - a.articles.length);
      break;
    case 'total-sales-desc':
      authors.sort((a, b) => b.totalSales - a.totalSales);
      break;
    case 'avg-likes-desc':
      authors.sort((a, b) => (b.totalLikes / b.articles.length) - (a.totalLikes / a.articles.length));
      break;
    case 'avg-price-desc':
      authors.sort((a, b) => (b.totalPrice / b.articles.length) - (a.totalPrice / a.articles.length));
      break;
  }

  document.getElementById('author-count').textContent = authors.length + '名';

  const grid = document.getElementById('authors-grid');
  grid.innerHTML = authors.slice(0, 50).map((author, i) => {
    const avgLikes = Math.round(author.totalLikes / author.articles.length);
    const avgPrice = Math.round(author.totalPrice / author.articles.length);
    const rankClass = i < 3 ? ` top-${i + 1}` : '';
    const cats = Array.from(author.categories).slice(0, 3);

    return `<div class="author-card">
      <div class="author-card-header">
        <div class="author-rank${rankClass}">${i + 1}</div>
        <div class="author-name">
          <a href="${escHtml(author.url)}" target="_blank">${escHtml(author.name)}</a>
        </div>
      </div>
      <div class="author-stats">
        <div class="author-stat">
          <div class="author-stat-value">${author.articles.length}</div>
          <div class="author-stat-label">記事数</div>
        </div>
        <div class="author-stat">
          <div class="author-stat-value">${formatNum(avgLikes)}</div>
          <div class="author-stat-label">平均スキ</div>
        </div>
        <div class="author-stat">
          <div class="author-stat-value">${formatYen(author.totalSales)}</div>
          <div class="author-stat-label">推定総売上</div>
        </div>
        <div class="author-stat">
          <div class="author-stat-value">${formatYen(avgPrice)}</div>
          <div class="author-stat-label">平均価格</div>
        </div>
      </div>
      <div class="author-categories">${cats.map(c => `<span class="tag">${escHtml(c)}</span>`).join('')}</div>
    </div>`;
  }).join('');
}

// ===== Tracking View =====
function renderTracking() {
  const tbody = document.getElementById('tracking-body');
  tbody.innerHTML = trackingData.map((a, i) => {
    const url = a['URL'] || '#';
    const authorUrl = a['著者URL'] || '#';
    const likes = parseNum(a['_raw_スキ数'] ?? a['スキ数']);
    const reviews = parseNum(a['_raw_高評価数'] ?? a['高評価数']);
    const price = parseNum(a['_raw_価格'] ?? a['価格']);
    const sales = parseNum(a['_raw_最低売上推定'] ?? a['最低売上推定']);
    const days = a['経過日数'] || '';

    return `<tr>
      <td class="num">${i + 1}</td>
      <td class="title-cell"><a href="${escHtml(url)}" target="_blank">${escHtml(a['タイトル'] || '')}</a></td>
      <td class="author-cell"><a href="${escHtml(authorUrl)}" target="_blank">${escHtml(a['著者'] || '')}</a></td>
      <td class="num">${formatNum(likes)}</td>
      <td class="num">${formatNum(reviews)}</td>
      <td class="num price">${price > 0 ? formatYen(price) : '-'}</td>
      <td class="num sales">${sales > 0 ? formatYen(sales) : '-'}</td>
      <td class="num">${days}</td>
    </tr>`;
  }).join('');
}

// ===== Search =====
function handleSearch(val) {
  searchQuery = val;
  if (currentView === 'category') {
    renderArticles(categoryData[currentCategory] || []);
  } else if (currentView === 'all') {
    renderArticles(allArticles);
  } else if (currentView === 'dashboard' && val) {
    // Switch to all articles view for search
    currentView = 'all';
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelector('[data-view="all"]').classList.add('active');
    renderCurrentView();
  }
}

// ===== UI Helpers =====
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('collapsed');
  document.getElementById('sidebar').classList.toggle('open');
}

function escHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function refreshData() {
  loadAllData();
}

// ===== Init =====
loadAllData();
