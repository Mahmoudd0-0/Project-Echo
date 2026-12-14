/* Project Echo frontend. Talks to the Express API:
     GET    /api/auth/me        -> current signed-in user (with role)
     POST   /api/auth/login     -> sign in
     POST   /api/auth/register  -> create account
     POST   /api/auth/logout    -> sign out
     GET    /api/movies         -> movies with current user's watchlist & watched state
     POST   /api/movies         -> add movie (admin only)
     PUT    /api/movies/:id     -> update current user's { inWatchlist, watched }
     DELETE /api/movies/:id     -> delete movie (admin only) */

var API = '/api/movies';
var TRAILER_API = '/api/trailer';
var AUTH_API = '/api/auth';
var TICKETS_API = '/api/tickets';
var CHAT_API = '/api/chat';
var PAGE = 24;
var MOTIFS = ['circle', 'stripes', 'tri', 'sun', 'waves', 'grid', 'arch', 'split'];

/* ---------- helpers ---------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}
function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
function hm(min) { return Math.floor(min / 60) + 'h ' + (min % 60) + 'm'; }

function wrapTitle(t) {
  var out = [], cur = '';
  t.split(' ').forEach(function (w) {
    if (cur && (cur + ' ' + w).length > 12) { out.push(cur); cur = w; }
    else { cur = cur ? cur + ' ' + w : w; }
  });
  if (cur) out.push(cur);
  if (out.length > 4) { out = out.slice(0, 4); out[3] = out[3].replace(/\s+\S*$/, '') + '…'; }
  return out;
}

function motif(m, a, b, bg) {
  switch (m) {
    case 'circle':
      return '<circle cx="100" cy="110" r="72" fill="' + a + '"/><circle cx="138" cy="82" r="30" fill="' + b + '"/>';
    case 'stripes':
      var s = '<g transform="rotate(-20 100 150)">';
      for (var i = 0; i < 9; i++) s += '<rect x="' + (-70 + i * 40) + '" y="-120" width="20" height="560" fill="' + (i % 2 ? a : b) + '"/>';
      return s + '</g>';
    case 'tri':
      return '<polygon points="16,225 100,40 184,225" fill="' + a + '"/><polygon points="100,40 184,225 100,225" fill="' + b + '" opacity=".85"/>';
    case 'sun':
      return '<circle cx="100" cy="132" r="64" fill="' + a + '"/><rect x="0" y="132" width="200" height="100" fill="' + bg + '"/>' +
        '<rect x="30" y="140" width="140" height="5" fill="' + b + '"/><rect x="48" y="156" width="104" height="4" fill="' + b + '"/><rect x="66" y="170" width="68" height="3" fill="' + b + '"/>';
    case 'waves':
      return '<path d="M0 110 Q50 70 100 110 T200 110 V300 H0Z" fill="' + a + '"/><path d="M0 150 Q50 110 100 150 T200 150 V300 H0Z" fill="' + b + '" opacity=".9"/><path d="M0 190 Q50 150 100 190 T200 190 V300 H0Z" fill="' + bg + '" opacity=".6"/>';
    case 'grid':
      var g = '';
      for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
        var k = (r + c) % 3;
        if (k === 2) continue;
        g += '<rect x="' + (24 + c * 56) + '" y="' + (30 + r * 56) + '" width="48" height="48" fill="' + (k ? b : a) + '"/>';
      }
      return g;
    case 'arch':
      return '<path d="M36 232 V118 A64 64 0 0 1 164 118 V232Z" fill="' + a + '"/><path d="M66 232 V122 A34 34 0 0 1 134 122 V232Z" fill="' + b + '"/>';
    default:
      return '<rect x="0" y="0" width="100" height="232" fill="' + a + '"/><circle cx="100" cy="116" r="56" fill="' + b + '"/>';
  }
}

/* Generated poster art. It sits under the real poster image and shows when a movie has no poster or it fails to load. */
function posterSvg(f) {
  var bg = f.c[0], a = f.c[1], b = f.c[2];
  var lines = wrapTitle(f.title);
  var longest = lines.reduce(function (n, l) { return Math.max(n, l.length); }, 1);
  var fs = lines.length <= 2 ? 22 : lines.length === 3 ? 18 : 15;
  fs = Math.min(fs, Math.floor(170 / (longest * 0.62)));
  var lh = fs * 1.12;
  var bandH = lines.length * lh + 34;
  var y0 = 300 - bandH;
  var text = lines.map(function (l, i) {
    return '<text class="pt" x="12" y="' + (y0 + 14 + fs + i * lh).toFixed(1) + '" font-size="' + fs + '">' + esc(l) + '</text>';
  }).join('');
  return '<svg class="poster" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + esc(f.title) + ' poster" xmlns="http://www.w3.org/2000/svg">' +
    '<rect width="200" height="300" fill="' + bg + '"/>' + motif(f.m, a, b, bg) +
    '<rect x="0" y="' + y0.toFixed(1) + '" width="200" height="' + bandH.toFixed(1) + '" fill="#012b3c" opacity=".72"/>' +
    text + '<text class="py" x="12" y="291" font-size="9">' + esc(f.year || '') + '</text></svg>';
}

function toList(v) {
  if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
  if (!v) return [];
  v = String(v).trim();
  if (v.charAt(0) === '[') {
    try {
      var a = JSON.parse(v.replace(/'/g, '"'));
      if (Array.isArray(a)) return a.map(function (x) { return typeof x === 'string' ? x : (x && x.name) || ''; }).filter(Boolean);
    } catch (e) {}
    v = v.replace(/[\[\]'"]/g, '');
  }
  return v.split(/[|,;]/).map(function (s) { return s.trim(); }).filter(Boolean);
}

function posterUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (u.charAt(0) === '/') u = 'https://image.tmdb.org/t/p/w342' + u;
  return /^https?:\/\//i.test(u) ? u : '';
}

/* Let the browser pick the smallest TMDB poster size that still looks sharp. */
function posterSrcset(raw, widths, sizes) {
  var base = String(raw || '').trim();
  if (!/^https?:\/\/image\.tmdb\.org\/t\/p\/[^/]+\//i.test(base)) return '';
  var set = widths.map(function (w) {
    return base.replace(/\/t\/p\/[^/]+\//, '/t/p/w' + w + '/') + ' ' + w + 'w';
  }).join(', ');
  // sizes must precede srcset: the preload scanner reads attributes in order
  // and would otherwise assume 100vw and fetch the largest poster.
  return ' sizes="' + esc(sizes) + '" srcset="' + esc(set) + '"';
}

/* One API document -> the shape the page uses. */
var ECHO_POSTER_PALETTES = [
  ['#012b3c', '#5a8a93', '#a5c1c4'],
  ['#012b3c', '#5a8a93', '#c7dfe1'],
  ['#012b3c', '#a5c1c4', '#c7dfe1']
];
function normalize(d) {
  var title = d.title != null && String(d.title).trim() !== '' ? String(d.title) : 'Untitled';
  var year = d.release_year ? Math.round(d.release_year) : '';
  var h = hash(title + year);
  var director = toList(d.director).join(', ');
  var genres = toList(d.genres);
  var searchText = (title + ' ' + director + (year ? ' ' + year : '') + ' ' + genres.join(' ')).toLowerCase();
  return {
    id: String(d._id),
    title: title,
    year: year,
    director: director,
    runtime: d.runtime > 0 ? Math.round(d.runtime) : 0,
    genres: genres,
    rating: d.vote_average > 0 ? Number(d.vote_average) : 0,
    overview: d.overview != null ? String(d.overview) : '',
    poster: posterUrl(d.poster_url),
    posterRaw: d.poster_url != null ? String(d.poster_url) : '',
    searchText: searchText,
    inWatchlist: !!d.inWatchlist,
    watched: !!d.watched,
    liked: !!(d.watched && d.liked),
    disliked: !!(d.watched && !d.liked && d.disliked),
    c: ECHO_POSTER_PALETTES[h % ECHO_POSTER_PALETTES.length],
    m: MOTIFS[h % MOTIFS.length]
  };
}

function matchesQuery(m, rawQuery) {
  var q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;
  if (m.searchText) return m.searchText.indexOf(q) !== -1;
  if (String(m.title || '').toLowerCase().indexOf(q) !== -1) return true;
  if (m.director && String(m.director).toLowerCase().indexOf(q) !== -1) return true;
  if (m.year && String(m.year).indexOf(q) !== -1) return true;
  if (m.genres && m.genres.length && m.genres.join(', ').toLowerCase().indexOf(q) !== -1) return true;
  return false;
}

/* ---------- state ---------- */
var currentUser = null;
var authMode = 'login';
var movies = [];
var index = {};
var status = 'loading';   // 'loading' | 'ready' | 'error'
var view = 'films', page = 1;
var catalogQuery = '';
var sortKey = 'default';
var catalogSearchTimer = null;
var SORT_KEYS = {
  'default': true,
  'rating-desc': true,
  'rating-asc': true,
  'year-desc': true,
  'year-asc': true,
  'title-asc': true,
  'title-desc': true
};
var recState = {
  status: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
  dirty: true,
  recStatus: 'empty',
  likedCount: 0,
  dislikedCount: 0,
  results: []
};

var selectedMovieId = null;
var confirmDeleteId = null;
var editingMovieId = null;
var adminQuery = '';
var tickets = [];
var ticketStatus = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
var ticketFilter = 'pending';
var editingTicketId = null;
var rejectingTicketId = null;

var navTabs = document.getElementById('navTabs');
var adminTab = document.getElementById('adminTab');
var accountBar = document.getElementById('accountBar');
var adminBadge = document.getElementById('adminBadge');
var accountName = document.getElementById('accountName');
var logoutBtn = document.getElementById('logoutBtn');

var authSection = document.getElementById('authSection');
var appSection = document.getElementById('appSection');
var tabLogin = document.getElementById('tabLogin');
var tabRegister = document.getElementById('tabRegister');
var authTitle = document.getElementById('authTitle');
var authSub = document.getElementById('authSub');
var authForm = document.getElementById('authForm');
var authUser = document.getElementById('authUser');
var authPass = document.getElementById('authPass');
var authConfirmRow = document.getElementById('authConfirmRow');
var authPassConfirm = document.getElementById('authPassConfirm');
var authError = document.getElementById('authError');
var authSubmit = document.getElementById('authSubmit');

var intro = document.getElementById('intro');
var catalogToolbar = document.getElementById('catalogToolbar');
var catalogSearch = document.getElementById('catalogSearch');
var catalogSearchClear = document.getElementById('catalogSearchClear');
var catalogSearchCount = document.getElementById('catalogSearchCount');
var catalogSortWrap = document.getElementById('catalogSortWrap');
var catalogSort = document.getElementById('catalogSort');
var toolbarRequestBtn = document.getElementById('toolbarRequestBtn');
var grid = document.getElementById('grid');
var searchRequestBar = document.getElementById('searchRequestBar');
var searchRequestBtn = document.getElementById('searchRequestBtn');
var pager = document.getElementById('pager');

var adminPanel = document.getElementById('adminPanel');
var adminTotal = document.getElementById('adminTotal');
var cInbox = document.getElementById('cInbox');
var inboxPendingBadge = document.getElementById('inboxPendingBadge');
var ticketFilters = document.getElementById('ticketFilters');
var refreshTicketsBtn = document.getElementById('refreshTicketsBtn');
var adminTicketList = document.getElementById('adminTicketList');
var addMovieForm = document.getElementById('addMovieForm');
var addMovieError = document.getElementById('addMovieError');
var addMovieSubmit = document.getElementById('addMovieSubmit');
var mTitleInput = document.getElementById('mTitle');
var mDirectorInput = document.getElementById('mDirector');
var mYearInput = document.getElementById('mYear');
var mRuntimeInput = document.getElementById('mRuntime');
var mRatingInput = document.getElementById('mRating');
var mGenresInput = document.getElementById('mGenres');
var mPosterInput = document.getElementById('mPoster');
var mOverviewInput = document.getElementById('mOverview');
var adminTmdbAutocomplete = document.getElementById('adminTmdbAutocomplete');
var adminTmdbSearchBtn = document.getElementById('adminTmdbSearchBtn');
var adminTmdbStatusEl = document.getElementById('adminTmdbStatus');
var adminTmdbResultsEl = document.getElementById('adminTmdbResults');
var adminSearch = document.getElementById('adminSearch');
var adminMatchCount = document.getElementById('adminMatchCount');
var selectedMovieBox = document.getElementById('selectedMovieBox');
var adminMovieList = document.getElementById('adminMovieList');

var ticketModal = document.getElementById('ticketModal');
var ticketModalClose = document.getElementById('ticketModalClose');
var ticketForm = document.getElementById('ticketForm');
var ticketError = document.getElementById('ticketError');
var ticketCancel = document.getElementById('ticketCancel');
var ticketSubmit = document.getElementById('ticketSubmit');
var tTitleInput = document.getElementById('tTitle');
var tDirectorInput = document.getElementById('tDirector');
var tYearInput = document.getElementById('tYear');
var tRuntimeInput = document.getElementById('tRuntime');
var tRatingInput = document.getElementById('tRating');
var tGenresInput = document.getElementById('tGenres');
var tPosterInput = document.getElementById('tPoster');
var tOverviewInput = document.getElementById('tOverview');
var tmdbAutocomplete = document.getElementById('tmdbAutocomplete');
var tmdbSearchBtn = document.getElementById('tmdbSearchBtn');
var tmdbStatusEl = document.getElementById('tmdbStatus');
var tmdbResultsEl = document.getElementById('tmdbResults');
var tmdbDetailsCache = {};
var ticketTmdb = null;
var adminTmdb = null;

var movieModal = document.getElementById('movieModal');
var movieModalClose = document.getElementById('movieModalClose');
var movieModalTitle = document.getElementById('movieModalTitle');
var movieModalMeta = document.getElementById('movieModalMeta');
var movieModalPoster = document.getElementById('movieModalPoster');
var movieModalFacts = document.getElementById('movieModalFacts');
var movieModalGenres = document.getElementById('movieModalGenres');
var movieModalPlot = document.getElementById('movieModalPlot');
var movieModalActions = document.getElementById('movieModalActions');
var watchTrailerBtn = document.getElementById('watchTrailerBtn');
var trailerLink = document.getElementById('trailerLink');
var trailerNote = document.getElementById('trailerNote');
var trailerFrame = document.getElementById('trailerFrame');
var movieAiForm = document.getElementById('movieAiForm');
var movieAiInput = document.getElementById('movieAiInput');
var movieAiBtn = document.getElementById('movieAiBtn');
var movieAiAnswer = document.getElementById('movieAiAnswer');
var movieSimilar = document.getElementById('movieSimilar');
var similarGrid = document.getElementById('similarGrid');
var modalMovieId = null;
var trailerStatus = 'idle';
var pendingMovieId = null;
var movieModalReturnFocus = null;
var movieAi = { movieId: null, busy: false, interactionId: null };
var similarState = { movieId: null, status: 'idle' };

var chatHistory = [];
var chatInteractionId = null;
var chatBusy = false;
var chatFab = document.getElementById('chatFab');
var chatPopup = document.getElementById('chatPopup');
var chatClearBtn = document.getElementById('chatClearBtn');
var chatPopupClose = document.getElementById('chatPopupClose');
var chatMessages = document.getElementById('chatMessages');
var chatError = document.getElementById('chatError');
var chatForm = document.getElementById('chatForm');
var chatInput = document.getElementById('chatInput');
var chatSendBtn = document.getElementById('chatSendBtn');

var toastEl = document.getElementById('toast');
var toastTimer = null;

function isAdmin() {
  return !!(currentUser && currentUser.role === 'admin');
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2200);
}

/* ---------- URL state: shareable search, sort and movie deep links ---------- */
function readCatalogParams() {
  try {
    var params = new URLSearchParams(location.search);
    if (params.has('q')) catalogQuery = params.get('q') || '';
    var sort = params.get('sort');
    if (sort && SORT_KEYS[sort]) sortKey = sort;
  } catch (e) {}
}

function syncCatalogUrl() {
  try {
    var params = new URLSearchParams(location.search);
    var q = catalogQuery.trim();
    if (q) params.set('q', catalogQuery); else params.delete('q');
    if (sortKey && sortKey !== 'default') params.set('sort', sortKey); else params.delete('sort');
    var qs = params.toString();
    var next = location.pathname + (qs ? '?' + qs : '') + location.hash;
    if (next !== location.pathname + location.search + location.hash) {
      history.replaceState(null, '', next);
    }
  } catch (e) {}
}

function applyCatalogInputs() {
  if (catalogSearch) catalogSearch.value = catalogQuery;
  if (catalogSort) catalogSort.value = sortKey;
  if (catalogSearchClear) catalogSearchClear.hidden = catalogQuery.trim() === '';
}

function viewHash() {
  return '#' + view + (page > 1 ? '-' + page : '');
}

function movieHash(id) {
  return '#movie/' + id;
}

function replaceHash(hash) {
  try {
    history.replaceState(null, '', location.pathname + location.search + hash);
  } catch (e) {
    location.hash = hash;
  }
}

/* ---------- auth UI ---------- */
function setAuthError(msg) {
  if (msg) {
    authError.textContent = msg;
    authError.hidden = false;
  } else {
    authError.textContent = '';
    authError.hidden = true;
  }
}

function setAuthMode(mode) {
  authMode = mode === 'register' ? 'register' : 'login';
  var isReg = authMode === 'register';
  tabLogin.setAttribute('aria-selected', isReg ? 'false' : 'true');
  tabRegister.setAttribute('aria-selected', isReg ? 'true' : 'false');
  authTitle.textContent = isReg ? 'Create your account' : 'Sign in to Project Echo';
  authSub.textContent = isReg
    ? 'Pick a username and password to keep your own watchlist and watched films.'
    : 'Your watchlist and watched films are saved to your account.';
  authConfirmRow.hidden = !isReg;
  authPassConfirm.required = isReg;
  authPass.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
  authSubmit.textContent = isReg ? 'Create account' : 'Sign in';
  setAuthError('');
}

function showAuthGate(message) {
  currentUser = null;
  movies = [];
  index = {};
  status = 'loading';
  selectedMovieId = null;
  confirmDeleteId = null;
  catalogQuery = '';
  sortKey = 'default';
  adminQuery = '';
  tickets = [];  ticketStatus = 'idle';
  ticketFilter = 'pending';
  editingTicketId = null;
  rejectingTicketId = null;
  chatHistory = [];
  chatInteractionId = null;
  chatBusy = false;
  closeTicketModal();
  closeMovieModal();
  closeChatPopup();
  if (chatFab) chatFab.hidden = true;
  if (cInbox) cInbox.hidden = true;
  recState = {
    status: 'idle',
    dirty: true,
    recStatus: 'empty',
    likedCount: 0,
    dislikedCount: 0,
    results: []
  };
  if (catalogSearch) catalogSearch.value = '';
  if (catalogSort) catalogSort.value = 'default';
  if (adminSearch) adminSearch.value = '';
  if (catalogToolbar) catalogToolbar.hidden = true;
  addMovieForm.reset();
  setAddMovieError('');
  if (adminTmdb) adminTmdb.reset();
  updateCounts();
  grid.innerHTML = '';
  pager.hidden = true;
  adminPanel.hidden = true;
  if (adminTmdb) adminTmdb.closeDropdown();
  adminTab.hidden = true;
  adminBadge.hidden = true;
  navTabs.hidden = true;
  accountBar.hidden = true;
  appSection.hidden = true;
  authSection.hidden = false;
  setAuthError(message || '');
  authUser.focus();
}

function enterApp(user, fromLogin) {
  currentUser = user;
  var admin = isAdmin();
  accountName.textContent = user.username;
  adminTab.hidden = !admin;
  adminBadge.hidden = !admin;
  navTabs.hidden = false;
  accountBar.hidden = false;
  authSection.hidden = true;
  appSection.hidden = false;
  if (chatFab) chatFab.hidden = false;
  authForm.reset();
  setAuthError('');
  readCatalogParams();
  applyCatalogInputs();

  if (admin && (fromLogin || !location.hash || location.hash === '#films')) {
    history.replaceState(null, '', '#admin');
  } else if (!admin && location.hash === '#admin') {
    history.replaceState(null, '', '#films');
  }

  route();
  loadMovies();
  if (admin) loadTickets();
}

tabLogin.addEventListener('click', function () { setAuthMode('login'); });
tabRegister.addEventListener('click', function () { setAuthMode('register'); });

authForm.addEventListener('submit', function (e) {
  e.preventDefault();
  setAuthError('');

  var username = authUser.value.trim();
  var password = authPass.value;

  if (!/^[a-zA-Z0-9_-]{3,30}$/.test(username)) {
    setAuthError('Username must be 3–30 characters (letters, numbers, _ or -).');
    authUser.focus();
    return;
  }
  if (password.length < 6) {
    setAuthError('Password must be at least 6 characters.');
    authPass.focus();
    return;
  }
  if (authMode === 'register' && password !== authPassConfirm.value) {
    setAuthError('Passwords do not match.');
    authPassConfirm.focus();
    return;
  }

  authSubmit.disabled = true;
  authSubmit.textContent = authMode === 'register' ? 'Creating account…' : 'Signing in…';

  fetch(AUTH_API + '/' + (authMode === 'register' ? 'register' : 'login'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username, password: password })
  }).then(function (res) {
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) throw new Error(data.message || 'Authentication failed.');
      return data;
    });
  }).then(function (data) {
    var wasReg = authMode === 'register';
    setAuthMode('login');
    enterApp(data.user, true);
    toast(wasReg ? 'Account created. Welcome, ' + data.user.username + '!' : 'Signed in as ' + data.user.username);
  }).catch(function (err) {
    setAuthError(err.message || 'Could not reach the server.');
  }).finally(function () {
    authSubmit.disabled = false;
    authSubmit.textContent = authMode === 'register' ? 'Create account' : 'Sign in';
  });
});

logoutBtn.addEventListener('click', function () {
  fetch(AUTH_API + '/logout', {
    method: 'POST',
    credentials: 'same-origin'
  }).finally(function () {
    if (location.hash && location.hash !== '#films') {
      history.replaceState(null, '', '#films');
    }
    view = 'films';
    page = 1;
    setAuthMode('login');
    showAuthGate('');
    toast('Signed out');
  });
});

/* Sort catalog lists by rating, release year or title. Missing values count as lowest. */
function sortMovies(list, key) {
  if (!key || key === 'default') return list;
  var parts = key.split('-');
  var field = parts[0];
  var dir = parts[1] === 'asc' ? 1 : -1;
  return list.slice().sort(function (a, b) {
    var av, bv;
    if (field === 'title') {
      av = String(a.title || '').toLowerCase();
      bv = String(b.title || '').toLowerCase();
    } else {
      av = Number(a[field]) || 0;
      bv = Number(b[field]) || 0;
    }
    if (av < bv) return -1 * dir;
    if (av > bv) return 1 * dir;
    // Keep ties in a predictable alphabetical order
    var at = String(a.title || '').toLowerCase();
    var bt = String(b.title || '').toLowerCase();
    return at < bt ? -1 : at > bt ? 1 : 0;
  });
}

function itemsFor(v) {
  var list = movies;
  if (v === 'watchlist') list = movies.filter(function (m) { return m.inWatchlist; });
  else if (v === 'watched') list = movies.filter(function (m) { return m.watched; });
  else if (v === 'recommendations') {
    list = recState.results.map(function (r) {
      return index[r.movie.id] ? Object.assign({}, r, { movie: index[r.movie.id] }) : r;
    });
    if (catalogQuery.trim()) {
      list = list.filter(function (r) { return matchesQuery(r.movie, catalogQuery); });
    }
    return list;
  }
  if (catalogQuery.trim()) {
    list = list.filter(function (m) { return matchesQuery(m, catalogQuery); });
  }
  return sortMovies(list, sortKey);
}

/* ---------- admin dashboard ---------- */
function setAddMovieError(msg) {
  if (msg) {
    addMovieError.textContent = msg;
    addMovieError.hidden = false;
  } else {
    addMovieError.textContent = '';
    addMovieError.hidden = true;
  }
}

function getFilteredAdminMovies() {
  return movies.filter(function (m) { return matchesQuery(m, adminQuery); });
}

function editMovieFieldsHTML(m) {
  return '<div class="field">' +
      '<label for="eTitle">Title *</label>' +
      '<input id="eTitle" name="title" type="text" required value="' + esc(m.title) + '">' +
    '</div>' +
    '<div class="field-row">' +
      '<div class="field"><label for="eDirector">Director</label><input id="eDirector" name="director" type="text" value="' + esc(m.director) + '"></div>' +
      '<div class="field"><label for="eYear">Release Year</label><input id="eYear" name="release_year" type="number" min="1888" max="2100" value="' + esc(m.year || '') + '"></div>' +
    '</div>' +
    '<div class="field-row">' +
      '<div class="field"><label for="eRuntime">Runtime (minutes)</label><input id="eRuntime" name="runtime" type="number" min="1" max="1500" value="' + esc(m.runtime || '') + '"></div>' +
      '<div class="field"><label for="eRating">Rating (0–10)</label><input id="eRating" name="vote_average" type="number" min="0" max="10" step="0.1" value="' + esc(m.rating || '') + '"></div>' +
    '</div>' +
    '<div class="field"><label for="eGenres">Genres (comma-separated)</label><input id="eGenres" name="genres" type="text" value="' + esc(m.genres.join(', ')) + '"></div>' +
    '<div class="field"><label for="ePoster">Poster URL</label><input id="ePoster" name="poster_url" type="url" value="' + esc(m.posterRaw) + '"></div>' +
    '<div class="field"><label for="eOverview">Overview</label><textarea id="eOverview" name="overview" rows="3">' + esc(m.overview) + '</textarea></div>';
}

function renderSelectedMovieBox() {
  var m = selectedMovieId ? index[selectedMovieId] : null;
  if (!m) {
    selectedMovieId = null;
    confirmDeleteId = null;
    editingMovieId = null;
    selectedMovieBox.innerHTML = '<p class="selected-empty">Select a movie from the list below to inspect, edit or delete it.</p>';
    return;
  }

  if (editingMovieId === m.id) {
    selectedMovieBox.innerHTML =
      '<div class="selected-title">Edit "' + esc(m.title) + '"</div>' +
      '<form class="admin-edit-form" id="editMovieForm">' +
        editMovieFieldsHTML(m) +
        '<div class="auth-error" id="editMovieError" role="alert" hidden></div>' +
        '<div class="selected-actions">' +
          '<button type="submit" class="btn-approve" id="saveMovieBtn">Save changes</button>' +
          '<button type="button" class="btn-ghost" id="cancelEditMovieBtn">Cancel</button>' +
        '</div>' +
      '</form>';
    return;
  }

  var meta = [];
  if (m.year) meta.push(m.year);
  if (m.runtime) meta.push(hm(m.runtime));
  if (m.rating) meta.push('★ ' + m.rating.toFixed(1));
  if (m.director) meta.push('Dir. ' + m.director);
  if (m.genres.length) meta.push(m.genres.join(', '));

  var actionsHtml;
  if (confirmDeleteId === m.id) {
    actionsHtml = '<button type="button" class="btn-danger" id="confirmDeleteBtn">Confirm delete</button>' +
      '<button type="button" class="btn-ghost" id="cancelDeleteBtn">Cancel</button>';
  } else {
    actionsHtml = '<button type="button" class="btn-ghost" id="editSelectedBtn">Edit details</button>' +
      '<button type="button" class="btn-danger" id="deleteSelectedBtn">Delete selected movie</button>' +
      '<button type="button" class="btn-ghost" id="clearSelectionBtn">Clear selection</button>';
  }

  selectedMovieBox.innerHTML =
    '<div class="selected-title">' + esc(m.title) + '</div>' +
    (meta.length ? '<div class="selected-meta">' + esc(meta.join(' · ')) + '</div>' : '') +
    (m.overview ? '<p class="selected-overview">' + esc(m.overview) + '</p>' : '') +
    '<div class="selected-actions">' + actionsHtml + '</div>';
}

function renderAdminMovies() {
  if (!isAdmin()) return;
  adminTotal.textContent = movies.length.toLocaleString() + (movies.length === 1 ? ' film' : ' films') + ' in database';

  if (status === 'loading') {
    adminMatchCount.textContent = 'Loading…';
    adminMovieList.innerHTML = '<p class="selected-empty">Loading films…</p>';
    renderSelectedMovieBox();
    return;
  }
  if (status === 'error') {
    adminMatchCount.textContent = 'Error';
    adminMovieList.innerHTML = '<p class="selected-empty">Could not load films from the server.</p>';
    renderSelectedMovieBox();
    return;
  }

  var filtered = getFilteredAdminMovies();
  adminMatchCount.textContent = filtered.length.toLocaleString() + (filtered.length === 1 ? ' match' : ' matches');

  if (!filtered.length) {
    adminMovieList.innerHTML = '<p class="selected-empty">No matching movies found.</p>';
  } else {
    adminMovieList.innerHTML = filtered.map(function (m) {
      var sub = [m.director, m.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ') || 'No metadata';
      var isSel = selectedMovieId === m.id;
      return '<button type="button" class="admin-item" role="option" aria-selected="' + (isSel ? 'true' : 'false') + '" data-id="' + esc(m.id) + '">' +
        '<div class="admin-item-main">' +
          '<div class="admin-item-title">' + esc(m.title) + '</div>' +
          '<div class="admin-item-sub">' + esc(sub) + '</div>' +
        '</div>' +
        '<span class="admin-item-year">' + esc(m.year || '—') + '</span>' +
      '</button>';
    }).join('');
  }

  renderSelectedMovieBox();
}

function renderAdminPanel() {
  if (!isAdmin()) return;
  renderAdminMovies();
  renderAdminTickets();
}

/* ---------- movie request tickets & admin inbox ---------- */
function setTicketError(msg) {
  if (msg) {
    ticketError.textContent = msg;
    ticketError.hidden = false;
  } else {
    ticketError.textContent = '';
    ticketError.hidden = true;
  }
}

function createTmdbAutocomplete(opts) {
  var fields = opts.fields;
  var state = {
    timer: null,
    searchSeq: 0,
    detailSeq: 0,
    controller: null,
    matches: [],
    dropdownOpen: false,
    lastQuery: '',
    selectedId: null
  };

  function setStatus(msg, tone) {
    if (!opts.statusEl) return;
    opts.statusEl.textContent = msg || '';
    opts.statusEl.hidden = !msg;
    opts.statusEl.classList.remove('success', 'error');
    if (tone === 'success' || tone === 'error') {
      opts.statusEl.classList.add(tone);
    }
  }

  function closeDropdown() {
    state.dropdownOpen = false;
    if (opts.resultsEl) opts.resultsEl.hidden = true;
    if (fields.title) fields.title.setAttribute('aria-expanded', 'false');
  }

  function renderResults() {
    if (!opts.resultsEl) return;
    if (!state.matches.length || !state.dropdownOpen) {
      opts.resultsEl.hidden = true;
      opts.resultsEl.innerHTML = '';
      if (fields.title) fields.title.setAttribute('aria-expanded', 'false');
      return;
    }

    opts.resultsEl.innerHTML = state.matches.slice(0, 3).map(function (item) {
      var isSelected = Number(item.tmdbId) === Number(state.selectedId);
      var thumbUrl = item.poster_url
        ? item.poster_url.replace(/\/t\/p\/[^/]+\//, '/t/p/w92/')
        : '';
      var thumbHtml = thumbUrl
        ? '<img class="tmdb-result-thumb" src="' + esc(thumbUrl) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">'
        : '<span class="tmdb-result-placeholder" aria-hidden="true">Film</span>';
      var yearText = item.release_year ? String(item.release_year) : 'Year unknown';
      var dirText = item.director ? ('Dir. ' + item.director) : 'Director unknown';
      var subText = yearText + ' · ' + dirText;
      return '<button type="button" class="tmdb-result" role="option" aria-selected="' + (isSelected ? 'true' : 'false') + '" data-tmdb-id="' + esc(item.tmdbId) + '">' +
        thumbHtml +
        '<span class="tmdb-result-main">' +
          '<span class="tmdb-result-title">' + esc(item.title) + '</span>' +
          '<span class="tmdb-result-meta">' + esc(subText) + '</span>' +
        '</span>' +
        '<span class="tmdb-result-pick">' + (isSelected ? 'Selected' : 'Autofill') + '</span>' +
      '</button>';
    }).join('');
    opts.resultsEl.hidden = false;
    if (fields.title) fields.title.setAttribute('aria-expanded', 'true');
  }

  function openDropdown() {
    if (!state.matches.length) return;
    state.dropdownOpen = true;
    renderResults();
  }

  function applyDetails(details) {
    if (!details) return;
    if (details.title) {
      fields.title.value = details.title;
    }
    fields.director.value = details.director || '';
    fields.year.value = details.release_year != null ? String(details.release_year) : '';
    fields.runtime.value = details.runtime != null ? String(details.runtime) : '';
    fields.rating.value = details.vote_average != null ? String(details.vote_average) : '';
    fields.genres.value = Array.isArray(details.genres) ? details.genres.join(', ') : (details.genres || '');
    fields.poster.value = details.poster_url || '';
    fields.overview.value = details.overview || '';

    state.selectedId = details.tmdbId || null;
    state.lastQuery = (details.title || '').trim().toLowerCase();
    if (details.tmdbId) {
      tmdbDetailsCache[details.tmdbId] = details;
    }

    closeDropdown();
    if (opts.onApply) opts.onApply(details);

    var label = details.title + (details.release_year ? ' (' + details.release_year + ')' : '');
    if (details.director) label += ' · Dir. ' + details.director;
    setStatus('Auto-filled from TMDB: ' + label + '.', 'success');
  }

  function reset() {
    clearTimeout(state.timer);
    state.timer = null;
    state.searchSeq++;
    state.detailSeq++;
    if (state.controller) {
      try { state.controller.abort(); } catch (e) {}
      state.controller = null;
    }
    state.matches = [];
    state.dropdownOpen = false;
    state.lastQuery = '';
    state.selectedId = null;
    if (opts.searchBtn) {
      opts.searchBtn.disabled = false;
      opts.searchBtn.textContent = 'Autofill with TMDB';
    }
    setStatus('', '');
    renderResults();
  }

  function selectMatch(tmdbId) {
    if (!tmdbId) return;
    if (tmdbDetailsCache[tmdbId]) {
      applyDetails(tmdbDetailsCache[tmdbId]);
      return;
    }

    var detailSeq = ++state.detailSeq;
    state.selectedId = tmdbId;
    renderResults();
    setStatus('Loading movie details from TMDB…', '');

    fetch(opts.apiBase + '/movie/' + encodeURIComponent(tmdbId), {
      credentials: 'same-origin'
    }).then(function (res) {
      if (res.status === 401) {
        var err = new Error('Session expired');
        err.auth = true;
        throw err;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.message || 'Could not load TMDB movie details.');
        return data;
      });
    }).then(function (data) {
      if (detailSeq !== state.detailSeq || !opts.isActive()) return;
      if (!data || !data.details) throw new Error('Could not load TMDB movie details.');
      applyDetails(data.details);
    }).catch(function (err) {
      if (err && err.auth) {
        if (opts.onAuthExpired) opts.onAuthExpired();
        return;
      }
      if (detailSeq !== state.detailSeq || !opts.isActive()) return;
      setStatus(err.message || 'Could not load movie details from TMDB.', 'error');
    });
  }

  function lookup(rawQuery) {
    var query = String(rawQuery || '').trim();
    if (state.controller) {
      try { state.controller.abort(); } catch (e) {}
      state.controller = null;
    }
    var searchSeq = ++state.searchSeq;
    state.detailSeq++;

    if (!query || query.length < 2) {
      state.matches = [];
      state.dropdownOpen = false;
      state.lastQuery = '';
      state.selectedId = null;
      if (opts.searchBtn) {
        opts.searchBtn.disabled = false;
        opts.searchBtn.textContent = 'Autofill with TMDB';
      }
      setStatus('', '');
      renderResults();
      return;
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    state.controller = controller;
    state.lastQuery = query.toLowerCase();
    if (opts.searchBtn) {
      opts.searchBtn.disabled = true;
      opts.searchBtn.textContent = 'Searching…';
    }
    setStatus('Searching TMDB for "' + query + '"…', '');

    var fetchOpts = { credentials: 'same-origin' };
    if (controller) fetchOpts.signal = controller.signal;

    fetch(opts.apiBase + '/search?q=' + encodeURIComponent(query), fetchOpts).then(function (res) {
      if (res.status === 401) {
        var err = new Error('Session expired');
        err.auth = true;
        throw err;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.message || 'Could not search TMDB.');
        return data;
      });
    }).then(function (data) {
      if (searchSeq !== state.searchSeq || !opts.isActive()) return;
      var results = Array.isArray(data && data.results) ? data.results.slice(0, 3) : [];
      if (!results.length) {
        state.matches = [];
        state.dropdownOpen = false;
        state.selectedId = null;
        renderResults();
        setStatus('No matching movie found on TMDB. You can fill in the details manually.', '');
        return;
      }
      results.forEach(function (item) {
        if (item && item.tmdbId) {
          tmdbDetailsCache[item.tmdbId] = item;
        }
      });
      state.matches = results;
      state.selectedId = null;
      openDropdown();
      setStatus('Select a movie from the TMDB dropdown to autofill.', '');
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      if (err && err.auth) {
        if (opts.onAuthExpired) opts.onAuthExpired();
        return;
      }
      if (searchSeq !== state.searchSeq || !opts.isActive()) return;
      setStatus(err.message || 'Could not search TMDB.', 'error');
    }).finally(function () {
      if (searchSeq !== state.searchSeq) return;
      state.controller = null;
      if (opts.searchBtn) {
        opts.searchBtn.disabled = false;
        opts.searchBtn.textContent = 'Autofill with TMDB';
      }
    });
  }

  if (fields.title) {
    fields.title.addEventListener('input', function () {
      clearTimeout(state.timer);
      var q = fields.title.value.trim();
      if (q.length < 2) {
        lookup(q);
        return;
      }
      state.timer = setTimeout(function () {
        lookup(fields.title.value);
      }, 380);
    });
  }

  if (opts.searchBtn) {
    opts.searchBtn.addEventListener('click', function () {
      clearTimeout(state.timer);
      var q = fields.title ? fields.title.value.trim() : '';
      if (!q) {
        setStatus('Enter a movie title first.', 'error');
        if (fields.title) fields.title.focus();
        return;
      }
      if (state.matches.length && state.lastQuery === q.toLowerCase()) {
        if (state.dropdownOpen) closeDropdown();
        else openDropdown();
        return;
      }
      lookup(q);
    });
  }

  if (opts.resultsEl) {
    opts.resultsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.tmdb-result');
      if (!btn) return;
      var tmdbId = Number(btn.dataset.tmdbId);
      if (tmdbId) selectMatch(tmdbId);
    });

    opts.resultsEl.addEventListener('error', function (e) {
      if (e.target.tagName !== 'IMG') return;
      var placeholder = document.createElement('span');
      placeholder.className = 'tmdb-result-placeholder';
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.textContent = 'Film';
      e.target.replaceWith(placeholder);
    }, true);
  }

  document.addEventListener('click', function (e) {
    if (state.dropdownOpen && opts.containerEl && !opts.containerEl.contains(e.target)) {
      closeDropdown();
    }
  });

  if (opts.closeOnEscape) {
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.dropdownOpen && opts.isActive()) {
        e.preventDefault();
        closeDropdown();
      }
    });
  }

  return {
    reset: reset,
    lookup: lookup,
    closeDropdown: closeDropdown,
    isDropdownOpen: function () { return state.dropdownOpen; }
  };
}

ticketTmdb = createTmdbAutocomplete({
  containerEl: tmdbAutocomplete,
  searchBtn: tmdbSearchBtn,
  statusEl: tmdbStatusEl,
  resultsEl: tmdbResultsEl,
  apiBase: TICKETS_API + '/tmdb',
  fields: {
    title: tTitleInput,
    director: tDirectorInput,
    year: tYearInput,
    runtime: tRuntimeInput,
    rating: tRatingInput,
    genres: tGenresInput,
    poster: tPosterInput,
    overview: tOverviewInput
  },
  isActive: function () { return !ticketModal.hidden; },
  onApply: function () { setTicketError(''); },
  onAuthExpired: function () {
    closeTicketModal();
    showAuthGate('Your session expired. Please sign in again.');
  }
});

adminTmdb = createTmdbAutocomplete({
  containerEl: adminTmdbAutocomplete,
  searchBtn: adminTmdbSearchBtn,
  statusEl: adminTmdbStatusEl,
  resultsEl: adminTmdbResultsEl,
  apiBase: API + '/tmdb',
  fields: {
    title: mTitleInput,
    director: mDirectorInput,
    year: mYearInput,
    runtime: mRuntimeInput,
    rating: mRatingInput,
    genres: mGenresInput,
    poster: mPosterInput,
    overview: mOverviewInput
  },
  closeOnEscape: true,
  isActive: function () { return !adminPanel.hidden; },
  onApply: function () { setAddMovieError(''); },
  onAuthExpired: function () {
    showAuthGate('Your session expired. Please sign in again.');
  }
});

function openTicketModal(prefillTitle) {
  ticketTmdb.reset();
  ticketForm.reset();
  setTicketError('');
  var cleanTitle = typeof prefillTitle === 'string' ? prefillTitle.trim() : '';
  if (cleanTitle) tTitleInput.value = cleanTitle;
  ticketModal.hidden = false;
  tTitleInput.focus();
  if (cleanTitle.length >= 2) {
    ticketTmdb.lookup(cleanTitle);
  }
}

function closeTicketModal() {
  if (!ticketModal) return;
  ticketTmdb.reset();
  ticketModal.hidden = true;
  setTicketError('');
}

/* ---------- movie details modal + YouTube trailer ---------- */
function movieFactsHTML(m) {
  var facts = [];
  if (m.year) facts.push(String(m.year));
  if (m.runtime) facts.push(hm(m.runtime));
  if (m.rating) facts.push('★ ' + m.rating.toFixed(1));
  return facts.map(function (f) { return '<span class="movie-fact">' + esc(f) + '</span>'; }).join('');
}

function modalActionsHTML(m) {
  var rated = m.watched ? '' : ' disabled title="Mark the film as watched first"';
  return '<button class="btn wl" type="button" data-act="inWatchlist" data-id="' + esc(m.id) + '" aria-pressed="' + (m.inWatchlist ? 'true' : 'false') + '">' +
      (m.inWatchlist ? '✓ On watchlist' : 'Add to watchlist') + '</button>' +
    '<button class="btn wd" type="button" data-act="watched" data-id="' + esc(m.id) + '" aria-pressed="' + (m.watched ? 'true' : 'false') + '">' +
      (m.watched ? '✓ Watched' : 'Mark as watched') + '</button>' +
    '<button class="btn lk" type="button" data-act="liked" data-id="' + esc(m.id) + '" aria-pressed="' + (m.liked ? 'true' : 'false') + '"' + rated + '>👍 ' +
      (m.liked ? 'Liked' : 'Like') + '</button>' +
    '<button class="btn dk" type="button" data-act="disliked" data-id="' + esc(m.id) + '" aria-pressed="' + (m.disliked ? 'true' : 'false') + '"' + rated + '>👎 ' +
      (m.disliked ? 'Disliked' : 'Dislike') + '</button>';
}

function syncMovieModal() {
  var m = modalMovieId ? index[modalMovieId] : null;
  if (!m) return;
  movieModalTitle.textContent = m.title;
  movieModalMeta.textContent = m.director ? 'Directed by ' + m.director : '';
  if (m.poster) {
    movieModalPoster.innerHTML = '<img src="' + esc(m.poster) + '"' + posterSrcset(m.posterRaw, [185, 342], '146px') + ' alt="' + esc(m.title) + ' poster" decoding="async" referrerpolicy="no-referrer">';
    var img = movieModalPoster.querySelector('img');
    if (img) img.addEventListener('error', function () { movieModalPoster.innerHTML = posterSvg(m); });
  } else {
    movieModalPoster.innerHTML = posterSvg(m);
  }
  movieModalFacts.innerHTML = movieFactsHTML(m);
  movieModalGenres.textContent = m.genres.length ? m.genres.join(' · ') : '';
  movieModalPlot.textContent = m.overview || 'No plot summary available for this film yet.';
  movieModalActions.innerHTML = modalActionsHTML(m);
}

function resetTrailerPanel() {
  trailerStatus = 'idle';
  trailerFrame.hidden = true;
  trailerFrame.innerHTML = '';
  trailerLink.hidden = true;
  trailerLink.textContent = 'Open on YouTube ↗';
  trailerNote.hidden = true;
  trailerNote.textContent = '';
  watchTrailerBtn.disabled = false;
  watchTrailerBtn.textContent = '▶ Watch trailer';
}

function youtubeSearchUrl(m) {
  return 'https://www.youtube.com/results?search_query=' +
    encodeURIComponent(m.title + (m.year ? ' ' + m.year : '') + ' trailer');
}

/* ---------- ask AI about the open film ---------- */
function resetMovieAi() {
  movieAi = { movieId: modalMovieId, busy: false, interactionId: null };
  if (movieAiInput) {
    movieAiInput.value = '';
    movieAiInput.disabled = false;
  }
  if (movieAiBtn) {
    movieAiBtn.disabled = false;
    movieAiBtn.textContent = 'Ask';
  }
  if (movieAiAnswer) {
    movieAiAnswer.hidden = true;
    movieAiAnswer.textContent = '';
    movieAiAnswer.classList.remove('error');
  }
}

function setMovieAiAnswer(text, isError) {
  if (!movieAiAnswer) return;
  movieAiAnswer.textContent = text || '';
  movieAiAnswer.hidden = !text;
  movieAiAnswer.classList.toggle('error', !!isError);
}

/* ---------- more like this ---------- */
function resetSimilar() {
  similarState = { movieId: null, status: 'idle' };
  if (similarGrid) similarGrid.innerHTML = '';
  if (movieSimilar) movieSimilar.hidden = true;
}

function similarCardHTML(m, matchPercent) {
  var img = m.poster
    ? '<img src="' + esc(m.poster) + '"' + posterSrcset(m.posterRaw, [185, 342], '96px') + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">'
    : '';
  return '<button type="button" class="similar-card" data-movie-id="' + esc(m.id) + '" aria-label="Open ' + esc(m.title) + '">' +
    '<span class="similar-poster">' + posterSvg(m) + img + '</span>' +
    '<span class="similar-title">' + esc(m.title) + '</span>' +
    '<span class="similar-match">' + (matchPercent || 0) + '% match</span>' +
  '</button>';
}

function renderSimilar(items) {
  if (!movieSimilar || !similarGrid) return;
  if (!items.length) {
    movieSimilar.hidden = true;
    similarGrid.innerHTML = '';
    return;
  }
  similarGrid.innerHTML = items.map(function (item) {
    var m = index[item.id] || normalize(item.raw);
    return similarCardHTML(m, item.matchPercent);
  }).join('');
  movieSimilar.hidden = false;
}

function loadSimilar(id) {
  if (!movieSimilar || !similarGrid) return;
  similarState = { movieId: id, status: 'loading' };
  movieSimilar.hidden = false;
  similarGrid.innerHTML = '<p class="similar-loading">Finding similar films…</p>';

  fetch(API + '/' + encodeURIComponent(id) + '/similar?limit=6', { credentials: 'same-origin' })
    .then(function (res) {
      if (res.status === 401) {
        var err = new Error('Session expired');
        err.auth = true;
        throw err;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.message || 'Could not load similar films.');
        return data;
      });
    })
    .then(function (data) {
      if (similarState.movieId !== id) return;
      var results = (data && data.results) || [];
      results.forEach(function (r) {
        var mid = r && r._id != null ? String(r._id) : '';
        if (mid && !index[mid]) index[mid] = normalize(r);
      });
      similarState.status = 'ready';
      renderSimilar(results.map(function (r) {
        return { id: String(r._id), matchPercent: r.matchPercent || 0, raw: r };
      }));
    })
    .catch(function (err) {
      if (err && err.auth) {
        showAuthGate('Your session expired. Please sign in again.');
        return;
      }
      if (similarState.movieId !== id) return;
      similarState.status = 'error';
      movieSimilar.hidden = true;
    });
}

function openMovieModal(id, opts) {
  var m = index[id];
  if (!m) {
    if (opts && opts.fromHash) {
      replaceHash(viewHash());
      if (currentUser && status === 'ready') toast('That film is not in your library.');
    }
    pendingMovieId = null;
    return;
  }
  var fromHash = !!(opts && opts.fromHash);
  var wasHidden = movieModal.hidden;
  if (wasHidden) movieModalReturnFocus = document.activeElement;
  modalMovieId = id;
  resetTrailerPanel();
  resetMovieAi();
  resetSimilar();
  syncMovieModal();
  movieModal.hidden = false;
  if (!fromHash && location.hash !== movieHash(id)) replaceHash(movieHash(id));
  movieModalClose.focus();
  loadSimilar(id);
}

function closeMovieModal(opts) {
  if (!movieModal || movieModal.hidden) return;
  movieModal.hidden = true;
  trailerFrame.innerHTML = '';
  modalMovieId = null;
  trailerStatus = 'idle';
  resetMovieAi();
  resetSimilar();
  if (!(opts && opts.keepHash) && location.hash.indexOf('#movie/') === 0) {
    replaceHash(viewHash());
  }
  var target = movieModalReturnFocus;
  movieModalReturnFocus = null;
  if (target && document.contains(target)) {
    try { target.focus(); } catch (e) {}
  }
}

function setTrailerNote(msg) {
  trailerNote.textContent = msg || '';
  trailerNote.hidden = !msg;
}

function loadTrailer() {
  var m = modalMovieId ? index[modalMovieId] : null;
  if (!m || trailerStatus === 'loading') return;
  var requestedId = m.id;
  trailerStatus = 'loading';
  watchTrailerBtn.disabled = true;
  watchTrailerBtn.textContent = 'Searching YouTube…';
  setTrailerNote('');
  trailerFrame.hidden = true;
  trailerFrame.innerHTML = '';
  trailerLink.hidden = true;

  var params = '?title=' + encodeURIComponent(m.title) + (m.year ? '&year=' + encodeURIComponent(m.year) : '');

  fetch(TRAILER_API + params, { credentials: 'same-origin' }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) throw new Error(data.message || 'No trailer found.');
      return data;
    });
  }).then(function (data) {
    if (modalMovieId !== requestedId) return;
    if (!data || !data.videoId) throw new Error('No trailer found.');
    trailerStatus = 'ready';
    watchTrailerBtn.disabled = false;
    watchTrailerBtn.textContent = '▶ Watch trailer';
    trailerFrame.innerHTML = '<iframe src="https://www.youtube.com/embed/' + encodeURIComponent(data.videoId) +
      '?autoplay=1&rel=0" title="' + esc(m.title) + ' trailer" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
    trailerFrame.hidden = false;
    trailerLink.href = data.url || youtubeSearchUrl(m);
    trailerLink.textContent = 'Open on YouTube ↗';
    trailerLink.hidden = false;
    setTrailerNote(data.title ? 'Now playing: ' + data.title : 'Playing the first matching trailer.');
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    if (modalMovieId !== requestedId) return;
    trailerStatus = 'error';
    watchTrailerBtn.disabled = false;
    watchTrailerBtn.textContent = '▶ Try again';
    setTrailerNote(err.message || 'Could not find a trailer.');
    trailerLink.href = youtubeSearchUrl(m);
    trailerLink.textContent = 'Search on YouTube ↗';
    trailerLink.hidden = false;
  });
}

movieModalClose.addEventListener('click', function () { closeMovieModal(); });
movieModal.addEventListener('click', function (e) {
  if (e.target === movieModal) {
    closeMovieModal();
    return;
  }
  var similar = e.target.closest('.similar-card');
  if (similar) {
    openMovieModal(similar.dataset.movieId);
    return;
  }
  var btn = e.target.closest('.btn[data-act]');
  if (!btn) return;
  toggle(btn.dataset.act, btn.dataset.id);
  syncMovieModal();
});
watchTrailerBtn.addEventListener('click', loadTrailer);

similarGrid.addEventListener('load', function (e) {
  if (e.target.tagName === 'IMG') e.target.classList.add('ok');
}, true);
similarGrid.addEventListener('error', function (e) {
  if (e.target.tagName === 'IMG') e.target.remove();
}, true);

movieAiForm.addEventListener('submit', function (e) {
  e.preventDefault();
  if (!modalMovieId || movieAi.busy) return;
  var text = movieAiInput.value.trim();
  if (!text) {
    movieAiInput.focus();
    return;
  }

  var requestedId = modalMovieId;
  movieAi.busy = true;
  movieAiInput.value = '';
  movieAiInput.disabled = true;
  movieAiBtn.disabled = true;
  movieAiBtn.textContent = 'Thinking…';
  setMovieAiAnswer('Thinking…', false);

  fetch(CHAT_API + '/movie/' + encodeURIComponent(requestedId), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: text, previousInteractionId: movieAi.interactionId })
  }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) throw new Error(data.message || 'Could not get an AI answer.');
      return data;
    });
  }).then(function (data) {
    if (modalMovieId !== requestedId) return;
    if (data.interactionId) movieAi.interactionId = data.interactionId;
    setMovieAiAnswer(data.reply || 'The AI returned an empty answer.', false);
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    if (modalMovieId !== requestedId) return;
    setMovieAiAnswer(err.message || 'Could not reach the AI assistant.', true);
  }).finally(function () {
    if (modalMovieId !== requestedId) return;
    movieAi.busy = false;
    movieAiInput.disabled = false;
    movieAiBtn.disabled = false;
    movieAiBtn.textContent = 'Ask';
    movieAiInput.focus();
  });
});

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && !movieModal.hidden) closeMovieModal();
});

/* Keep keyboard focus inside whichever modal is open. */
function focusableIn(root) {
  var selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.prototype.filter.call(root.querySelectorAll(selector), function (el) {
    return el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement;
  });
}

function trapFocus(e, root) {
  var items = focusableIn(root);
  if (!items.length) {
    e.preventDefault();
    return;
  }
  var first = items[0];
  var last = items[items.length - 1];
  if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

document.addEventListener('keydown', function (e) {
  if (e.key !== 'Tab') return;
  if (!ticketModal.hidden) {
    trapFocus(e, ticketModal);
    return;
  }
  if (!movieModal.hidden) trapFocus(e, movieModal);
});

function updateInboxBadge() {
  var pendingCount = tickets.filter(function (t) { return t.status === 'pending'; }).length;
  if (cInbox) {
    cInbox.textContent = pendingCount;
    cInbox.hidden = pendingCount === 0;
  }
  if (inboxPendingBadge) {
    inboxPendingBadge.textContent = pendingCount + ' pending';
    inboxPendingBadge.hidden = pendingCount === 0;
  }
}

function loadTickets() {
  if (!isAdmin()) return;
  ticketStatus = 'loading';
  if (view === 'admin') renderAdminTickets();

  fetch(TICKETS_API, { credentials: 'same-origin' }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) throw new Error(data.message || 'Could not load tickets.');
      return data;
    });
  }).then(function (list) {
    tickets = Array.isArray(list) ? list : [];
    ticketStatus = 'ready';
    updateInboxBadge();
    if (view === 'admin') renderAdminTickets();
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    ticketStatus = 'error';
    if (view === 'admin') renderAdminTickets();
  });
}

function readInlineTicketForm(cardEl) {
  var title = cardEl.querySelector('[data-field="title"]').value.trim();
  if (!title) {
    throw new Error('Movie title is required.');
  }
  var payload = {
    title: title,
    director: cardEl.querySelector('[data-field="director"]').value.trim(),
    genres: cardEl.querySelector('[data-field="genres"]').value.trim(),
    poster_url: cardEl.querySelector('[data-field="poster_url"]').value.trim(),
    overview: cardEl.querySelector('[data-field="overview"]').value.trim(),
    notes: cardEl.querySelector('[data-field="notes"]').value.trim(),
    adminNote: cardEl.querySelector('[data-field="adminNote"]').value.trim()
  };
  var yearVal = cardEl.querySelector('[data-field="release_year"]').value.trim();
  var runtimeVal = cardEl.querySelector('[data-field="runtime"]').value.trim();
  var ratingVal = cardEl.querySelector('[data-field="vote_average"]').value.trim();
  if (yearVal !== '') payload.release_year = Number(yearVal);
  if (runtimeVal !== '') payload.runtime = Number(runtimeVal);
  if (ratingVal !== '') payload.vote_average = Number(ratingVal);
  return payload;
}

function renderAdminTickets() {
  if (!isAdmin() || !adminTicketList) return;
  updateInboxBadge();

  var counts = { pending: 0, approved: 0, rejected: 0, all: tickets.length };
  tickets.forEach(function (t) {
    if (counts[t.status] !== undefined) counts[t.status]++;
  });

  ticketFilters.querySelectorAll('.inbox-filter').forEach(function (btn) {
    var f = btn.dataset.filter;
    btn.setAttribute('aria-selected', f === ticketFilter ? 'true' : 'false');
    var label = f.charAt(0).toUpperCase() + f.slice(1);
    btn.textContent = label + ' (' + (counts[f] || 0) + ')';
  });

  if (ticketStatus === 'loading' || ticketStatus === 'idle') {
    adminTicketList.innerHTML = '<p class="selected-empty">Loading movie tickets…</p>';
    return;
  }
  if (ticketStatus === 'error') {
    adminTicketList.innerHTML = '<p class="selected-empty">Could not load movie tickets from the server.</p>';
    return;
  }

  var visible = ticketFilter === 'all'
    ? tickets
    : tickets.filter(function (t) { return t.status === ticketFilter; });

  if (!visible.length) {
    adminTicketList.innerHTML = '<p class="selected-empty">No ' + (ticketFilter === 'all' ? '' : ticketFilter + ' ') + 'movie tickets in the inbox.</p>';
    return;
  }

  adminTicketList.innerHTML = visible.map(function (t) {
    var id = String(t._id);
    var meta = [];
    if (t.release_year) meta.push(t.release_year);
    if (t.runtime) meta.push(hm(t.runtime));
    if (t.vote_average > 0) meta.push('★ ' + Number(t.vote_average).toFixed(1));
    if (t.director) meta.push('Dir. ' + t.director);
    if (Array.isArray(t.genres) && t.genres.length) meta.push(t.genres.join(', '));
    var dateStr = t.createdAt ? new Date(t.createdAt).toLocaleDateString() : '';
    var reqInfo = 'Requested by ' + (t.requestedByUsername || 'user') + (dateStr ? ' on ' + dateStr : '');

    var safePosterHref = /^https?:\/\/|^\//i.test(t.poster_url || '') ? t.poster_url : '';
    var posterLine = t.poster_url
      ? '<div class="ticket-meta">Poster: ' + (safePosterHref
        ? '<a href="' + esc(safePosterHref) + '" target="_blank" rel="noopener noreferrer">' + esc(t.poster_url) + '</a>'
        : esc(t.poster_url)) + '</div>'
      : '';

    var bodyHtml =
      '<div class="ticket-top">' +
        '<div class="ticket-title">' + esc(t.title) + '</div>' +
        '<span class="ticket-status ' + esc(t.status) + '">' + esc(t.status) + '</span>' +
      '</div>' +
      '<div class="ticket-meta">' + esc(reqInfo) + (meta.length ? ' · ' + esc(meta.join(' · ')) : '') + '</div>' +
      (t.overview ? '<p class="ticket-overview">' + esc(t.overview) + '</p>' : '') +
      (t.notes ? '<p class="ticket-notes"><strong>User note:</strong> ' + esc(t.notes) + '</p>' : '') +
      posterLine;

    if (t.status !== 'pending') {
      var rev = t.reviewedByUsername ? ('Reviewed by ' + t.reviewedByUsername) : 'Reviewed';
      if (t.reviewedAt) rev += ' on ' + new Date(t.reviewedAt).toLocaleDateString();
      return '<div class="ticket-card" data-ticket-id="' + esc(id) + '">' +
        bodyHtml +
        '<div class="ticket-meta">' + esc(rev) + (t.adminNote ? ' · Note: ' + esc(t.adminNote) : '') + '</div>' +
      '</div>';
    }

    if (editingTicketId === id) {
      return '<div class="ticket-card" data-ticket-id="' + esc(id) + '">' +
        bodyHtml +
        '<div class="ticket-edit-form">' +
          '<div class="field"><label>Title *</label><input type="text" data-field="title" value="' + esc(t.title || '') + '" required></div>' +
          '<div class="field-row">' +
            '<div class="field"><label>Director</label><input type="text" data-field="director" value="' + esc(t.director || '') + '"></div>' +
            '<div class="field"><label>Release Year</label><input type="number" min="1888" max="2100" data-field="release_year" value="' + esc(t.release_year != null ? t.release_year : '') + '"></div>' +
          '</div>' +
          '<div class="field-row">' +
            '<div class="field"><label>Runtime (minutes)</label><input type="number" min="1" max="1500" data-field="runtime" value="' + esc(t.runtime != null ? t.runtime : '') + '"></div>' +
            '<div class="field"><label>Rating (0–10)</label><input type="number" min="0" max="10" step="0.1" data-field="vote_average" value="' + esc(t.vote_average != null ? t.vote_average : '') + '"></div>' +
          '</div>' +
          '<div class="field"><label>Genres (comma-separated)</label><input type="text" data-field="genres" value="' + esc(Array.isArray(t.genres) ? t.genres.join(', ') : '') + '"></div>' +
          '<div class="field"><label>Poster URL</label><input type="url" data-field="poster_url" value="' + esc(t.poster_url || '') + '"></div>' +
          '<div class="field"><label>Overview</label><textarea rows="2" data-field="overview">' + esc(t.overview || '') + '</textarea></div>' +
          '<div class="field"><label>User Notes</label><textarea rows="2" data-field="notes">' + esc(t.notes || '') + '</textarea></div>' +
          '<div class="field"><label>Admin Note (optional)</label><input type="text" data-field="adminNote" value="' + esc(t.adminNote || '') + '" placeholder="Reason or note..."></div>' +
          '<div class="auth-error" data-ticket-error role="alert" hidden></div>' +
          '<div class="ticket-actions">' +
            '<button type="button" class="btn-approve" data-ticket-act="approve-edit">Approve &amp; add movie</button>' +
            '<button type="button" class="btn-ghost" data-ticket-act="save-edit">Save edits</button>' +
            '<button type="button" class="btn-ghost" data-ticket-act="cancel-edit">Cancel</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    if (rejectingTicketId === id) {
      return '<div class="ticket-card" data-ticket-id="' + esc(id) + '">' +
        bodyHtml +
        '<div class="ticket-edit-form">' +
          '<div class="field"><label>Rejection reason (optional)</label><input type="text" data-field="rejectNote" placeholder="e.g. Duplicate or insufficient info..."></div>' +
          '<div class="ticket-actions">' +
            '<button type="button" class="btn-danger" data-ticket-act="confirm-reject">Confirm reject</button>' +
            '<button type="button" class="btn-ghost" data-ticket-act="cancel-reject">Cancel</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    return '<div class="ticket-card" data-ticket-id="' + esc(id) + '">' +
      bodyHtml +
      '<div class="ticket-actions">' +
        '<button type="button" class="btn-approve" data-ticket-act="approve">Approve &amp; add movie</button>' +
        '<button type="button" class="btn-ghost" data-ticket-act="edit">Edit</button>' +
        '<button type="button" class="btn-danger" data-ticket-act="reject">Reject</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

ticketModalClose.addEventListener('click', closeTicketModal);
ticketCancel.addEventListener('click', closeTicketModal);
ticketModal.addEventListener('click', function (e) {
  if (e.target === ticketModal) {
    closeTicketModal();
  }
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && !ticketModal.hidden) {
    if (ticketTmdb && ticketTmdb.isDropdownOpen()) {
      e.preventDefault();
      ticketTmdb.closeDropdown();
      return;
    }
    closeTicketModal();
  }
});

ticketForm.addEventListener('submit', function (e) {
  e.preventDefault();
  setTicketError('');

  var title = document.getElementById('tTitle').value.trim();
  if (!title) {
    setTicketError('Movie title is required.');
    document.getElementById('tTitle').focus();
    return;
  }

  var payload = {
    title: title,
    director: document.getElementById('tDirector').value.trim(),
    genres: document.getElementById('tGenres').value.trim(),
    poster_url: document.getElementById('tPoster').value.trim(),
    overview: document.getElementById('tOverview').value.trim(),
    notes: document.getElementById('tNotes').value.trim(),
    searchQuery: catalogQuery.trim()
  };
  var yearVal = document.getElementById('tYear').value.trim();
  var runtimeVal = document.getElementById('tRuntime').value.trim();
  var ratingVal = document.getElementById('tRating').value.trim();
  if (yearVal !== '') payload.release_year = Number(yearVal);
  if (runtimeVal !== '') payload.runtime = Number(runtimeVal);
  if (ratingVal !== '') payload.vote_average = Number(ratingVal);

  ticketSubmit.disabled = true;
  ticketSubmit.textContent = 'Submitting…';

  fetch(TICKETS_API, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) {
        if (res.status === 404 && !data.message) {
          throw new Error('Ticket endpoint not found (404). Please restart the server and try again.');
        }
        throw new Error(data.message || ('Could not submit movie ticket (HTTP ' + res.status + ').'));
      }
      return data;
    });
  }).then(function () {
    closeTicketModal();
    toast('Movie ticket submitted to the admin inbox!');
    if (isAdmin()) loadTickets();
  }).catch(function (err) {
    if (err && err.auth) {
      closeTicketModal();
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    setTicketError(err.message || 'Could not submit movie ticket.');
  }).finally(function () {
    ticketSubmit.disabled = false;
    ticketSubmit.textContent = 'Submit movie ticket';
  });
});

ticketFilters.addEventListener('click', function (e) {
  var btn = e.target.closest('.inbox-filter');
  if (!btn) return;
  ticketFilter = btn.dataset.filter;
  editingTicketId = null;
  rejectingTicketId = null;
  renderAdminTickets();
});

refreshTicketsBtn.addEventListener('click', function () {
  loadTickets();
});

adminTicketList.addEventListener('click', function (e) {
  var actBtn = e.target.closest('[data-ticket-act]');
  if (!actBtn) return;
  var cardEl = actBtn.closest('.ticket-card');
  if (!cardEl) return;
  var id = cardEl.dataset.ticketId;
  var act = actBtn.dataset.ticketAct;

  if (act === 'edit') {
    editingTicketId = id;
    rejectingTicketId = null;
    renderAdminTickets();
    return;
  }
  if (act === 'cancel-edit') {
    editingTicketId = null;
    renderAdminTickets();
    return;
  }
  if (act === 'reject') {
    rejectingTicketId = id;
    editingTicketId = null;
    renderAdminTickets();
    return;
  }
  if (act === 'cancel-reject') {
    rejectingTicketId = null;
    renderAdminTickets();
    return;
  }

  function replaceTicket(updated) {
    tickets = tickets.map(function (t) { return String(t._id) === id ? updated : t; });
  }

  function showInlineErr(msg) {
    var errBox = cardEl.querySelector('[data-ticket-error]');
    if (errBox) {
      errBox.textContent = msg;
      errBox.hidden = false;
    } else {
      toast(msg);
    }
  }

  if (act === 'save-edit' || act === 'approve-edit') {
    var payload;
    try {
      payload = readInlineTicketForm(cardEl);
    } catch (err) {
      showInlineErr(err.message);
      return;
    }
    actBtn.disabled = true;
    var isApprove = act === 'approve-edit';
    var url = TICKETS_API + '/' + encodeURIComponent(id) + (isApprove ? '/approve' : '');
    var method = isApprove ? 'POST' : 'PUT';

    fetch(url, {
      method: method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (res.status === 401) {
        var err = new Error('Session expired');
        err.auth = true;
        throw err;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.message || 'Action failed.');
        return data;
      });
    }).then(function (data) {
      editingTicketId = null;
      if (isApprove && data.movie) {
        replaceTicket(data.ticket);
        var m = normalize(data.movie);
        movies.unshift(m);
        index[m.id] = m;
        recState.dirty = true;
        updateCounts();
        renderAdminPanel();
        toast('Approved "' + m.title + '" and added to catalog');
      } else {
        replaceTicket(data);
        renderAdminTickets();
        toast('Saved changes to movie ticket');
      }
    }).catch(function (err) {
      actBtn.disabled = false;
      if (err && err.auth) {
        showAuthGate('Your session expired. Please sign in again.');
        return;
      }
      showInlineErr(err.message || 'Could not update ticket.');
    });
    return;
  }

  if (act === 'approve') {
    actBtn.disabled = true;
    actBtn.textContent = 'Approving…';
    fetch(TICKETS_API + '/' + encodeURIComponent(id) + '/approve', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    }).then(function (res) {
      if (res.status === 401) {
        var err = new Error('Session expired');
        err.auth = true;
        throw err;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.message || 'Could not approve ticket.');
        return data;
      });
    }).then(function (data) {
      replaceTicket(data.ticket);
      var m = normalize(data.movie);
      movies.unshift(m);
      index[m.id] = m;
      recState.dirty = true;
      updateCounts();
      renderAdminPanel();
      toast('Approved "' + m.title + '" and added to catalog');
    }).catch(function (err) {
      actBtn.disabled = false;
      actBtn.textContent = 'Approve & add movie';
      if (err && err.auth) {
        showAuthGate('Your session expired. Please sign in again.');
        return;
      }
      toast(err.message || 'Could not approve ticket.');
    });
    return;
  }

  if (act === 'confirm-reject') {
    var noteInput = cardEl.querySelector('[data-field="rejectNote"]');
    var adminNote = noteInput ? noteInput.value.trim() : '';
    actBtn.disabled = true;
    actBtn.textContent = 'Rejecting…';
    fetch(TICKETS_API + '/' + encodeURIComponent(id) + '/reject', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminNote: adminNote })
    }).then(function (res) {
      if (res.status === 401) {
        var err = new Error('Session expired');
        err.auth = true;
        throw err;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.message || 'Could not reject ticket.');
        return data;
      });
    }).then(function (data) {
      rejectingTicketId = null;
      replaceTicket(data.ticket);
      renderAdminTickets();
      toast('Movie ticket rejected');
    }).catch(function (err) {
      actBtn.disabled = false;
      actBtn.textContent = 'Confirm reject';
      if (err && err.auth) {
        showAuthGate('Your session expired. Please sign in again.');
        return;
      }
      toast(err.message || 'Could not reject ticket.');
    });
  }
});

adminSearch.addEventListener('input', function () {
  adminQuery = adminSearch.value;
  renderAdminMovies();
});

catalogSearch.addEventListener('input', function () {
  catalogQuery = catalogSearch.value;
  page = 1;
  clearTimeout(catalogSearchTimer);
  catalogSearchTimer = setTimeout(function () {
    syncCatalogUrl();
    render();
  }, 90);
});

catalogSearchClear.addEventListener('click', function () {
  catalogQuery = '';
  catalogSearch.value = '';
  page = 1;
  clearTimeout(catalogSearchTimer);
  syncCatalogUrl();
  render();
  catalogSearch.focus();
});

catalogSort.addEventListener('change', function () {
  sortKey = catalogSort.value;
  page = 1;
  clearTimeout(catalogSearchTimer);
  syncCatalogUrl();
  render();
});

if (toolbarRequestBtn) {
  toolbarRequestBtn.addEventListener('click', function () {
    openTicketModal(catalogQuery.trim());
  });
}
if (searchRequestBtn) {
  searchRequestBtn.addEventListener('click', function () {
    openTicketModal(catalogQuery.trim());
  });
}

adminMovieList.addEventListener('click', function (e) {
  var item = e.target.closest('.admin-item');
  if (!item) return;
  selectedMovieId = item.dataset.id;
  confirmDeleteId = null;
  editingMovieId = null;
  renderAdminMovies();
});

selectedMovieBox.addEventListener('click', function (e) {
  if (e.target.id === 'clearSelectionBtn') {
    selectedMovieId = null;
    confirmDeleteId = null;
    editingMovieId = null;
    renderAdminMovies();
    return;
  }
  if (e.target.id === 'editSelectedBtn' && selectedMovieId) {
    confirmDeleteId = null;
    editingMovieId = selectedMovieId;
    renderSelectedMovieBox();
    var titleInput = document.getElementById('eTitle');
    if (titleInput) titleInput.focus();
    return;
  }
  if (e.target.id === 'cancelEditMovieBtn') {
    editingMovieId = null;
    renderSelectedMovieBox();
    return;
  }
  if (e.target.id === 'deleteSelectedBtn' && selectedMovieId) {
    editingMovieId = null;
    confirmDeleteId = selectedMovieId;
    renderSelectedMovieBox();
    return;
  }
  if (e.target.id === 'cancelDeleteBtn') {
    confirmDeleteId = null;
    renderSelectedMovieBox();
    return;
  }
  if (e.target.id === 'confirmDeleteBtn' && selectedMovieId) {
    var targetId = selectedMovieId;
    var targetMovie = index[targetId];
    var btn = e.target;
    btn.disabled = true;
    btn.textContent = 'Deleting…';

    fetch(API + '/' + encodeURIComponent(targetId), {
      method: 'DELETE',
      credentials: 'same-origin'
    }).then(function (res) {
      if (res.status === 401) {
        var err = new Error('Session expired');
        err.auth = true;
        throw err;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.message || 'Could not delete movie.');
        return data;
      });
    }).then(function () {
      movies = movies.filter(function (m) { return m.id !== targetId; });
      delete index[targetId];
      selectedMovieId = null;
      confirmDeleteId = null;
      updateCounts();
      renderAdminMovies();
      toast('Deleted "' + (targetMovie ? targetMovie.title : 'movie') + '" from the database');
    }).catch(function (err) {
      if (err && err.auth) {
        showAuthGate('Your session expired. Please sign in again.');
        return;
      }
      confirmDeleteId = null;
      renderSelectedMovieBox();
      toast(err.message || 'Could not delete movie.');
    });
  }
});

selectedMovieBox.addEventListener('submit', function (e) {
  if (!e.target || e.target.id !== 'editMovieForm') return;
  e.preventDefault();

  var targetId = editingMovieId;
  var targetMovie = targetId ? index[targetId] : null;
  if (!targetId || !targetMovie) return;

  var errBox = document.getElementById('editMovieError');
  function showEditError(msg) {
    if (!errBox) return;
    errBox.textContent = msg;
    errBox.hidden = false;
  }
  if (errBox) errBox.hidden = true;

  var titleInput = document.getElementById('eTitle');
  var title = titleInput ? titleInput.value.trim() : '';
  if (!title) {
    showEditError('Movie title is required.');
    if (titleInput) titleInput.focus();
    return;
  }

  var payload = {
    title: title,
    director: document.getElementById('eDirector').value.trim(),
    genres: document.getElementById('eGenres').value.trim(),
    poster_url: document.getElementById('ePoster').value.trim(),
    overview: document.getElementById('eOverview').value.trim()
  };
  var yearVal = document.getElementById('eYear').value.trim();
  var runtimeVal = document.getElementById('eRuntime').value.trim();
  var ratingVal = document.getElementById('eRating').value.trim();
  if (yearVal !== '') payload.release_year = Number(yearVal);
  if (runtimeVal !== '') payload.runtime = Number(runtimeVal);
  if (ratingVal !== '') payload.vote_average = Number(ratingVal);

  var saveBtn = document.getElementById('saveMovieBtn');
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
  }

  fetch(API + '/' + encodeURIComponent(targetId), {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) throw new Error(data.message || 'Could not update movie.');
      return data;
    });
  }).then(function (doc) {
    if (!doc || doc._id == null) throw new Error('Unexpected server response.');
    var m = normalize(doc);
    movies = movies.map(function (item) { return item.id === m.id ? m : item; });
    index[m.id] = m;
    editingMovieId = null;
    updateCounts();
    renderAdminMovies();
    if (modalMovieId === m.id) syncMovieModal();
    toast('Updated "' + m.title + '"');
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save changes';
    }
    showEditError(err.message || 'Could not update movie.');
  });
});

addMovieForm.addEventListener('submit', function (e) {
  e.preventDefault();
  setAddMovieError('');
  if (adminTmdb) adminTmdb.closeDropdown();

  var title = mTitleInput.value.trim();
  if (!title) {
    setAddMovieError('Movie title is required.');
    mTitleInput.focus();
    return;
  }

  var payload = {
    title: title,
    director: mDirectorInput.value.trim(),
    genres: mGenresInput.value.trim(),
    poster_url: mPosterInput.value.trim(),
    overview: mOverviewInput.value.trim()
  };

  var yearVal = mYearInput.value.trim();
  var runtimeVal = mRuntimeInput.value.trim();
  var ratingVal = mRatingInput.value.trim();
  if (yearVal !== '') payload.release_year = Number(yearVal);
  if (runtimeVal !== '') payload.runtime = Number(runtimeVal);
  if (ratingVal !== '') payload.vote_average = Number(ratingVal);

  addMovieSubmit.disabled = true;
  addMovieSubmit.textContent = 'Adding movie…';

  fetch(API, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) throw new Error(data.message || 'Could not add movie.');
      return data;
    });
  }).then(function (doc) {
    var m = normalize(doc);
    movies.unshift(m);
    index[m.id] = m;
    addMovieForm.reset();
    if (adminTmdb) adminTmdb.reset();
    selectedMovieId = m.id;
    confirmDeleteId = null;
    recState.dirty = true;
    updateCounts();
    renderAdminMovies();
    toast('Added "' + m.title + '" to the database');
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    setAddMovieError(err.message || 'Could not add movie.');
  }).finally(function () {
    addMovieSubmit.disabled = false;
    addMovieSubmit.textContent = 'Add movie to database';
  });
});

/* ---------- rendering ---------- */
function buildCardHTML(m, includeReact) {
  var meta = [];
  if (m.year) meta.push(m.year);
  if (m.runtime) meta.push(hm(m.runtime));
  if (m.rating) meta.push('★ ' + m.rating.toFixed(1));
  var img = m.poster ? '<img class="art" src="' + esc(m.poster) + '"' + posterSrcset(m.posterRaw, [342, 500], '200px') + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '';
  var reactHtml = includeReact
    ? '<div class="react-row">' +
        '<button class="btn lk" type="button" data-act="liked" data-id="' + esc(m.id) + '" aria-pressed="false">👍 Like</button>' +
        '<button class="btn dk" type="button" data-act="disliked" data-id="' + esc(m.id) + '" aria-pressed="false">👎 Dislike</button>' +
      '</div>'
    : '';
  return '<div class="card" tabindex="0" role="group" aria-label="' + esc(m.title) + (m.year ? ', ' + m.year : '') + '" data-id="' + esc(m.id) + '">' +
    posterSvg(m) + img +
    '<span class="flag fw">Watchlist</span><span class="flag fd">Watched</span>' +
    '<span class="flag fl">Liked</span><span class="flag fk">Disliked</span>' +
    '<div class="info">' +
      '<h3>' + esc(m.title) + '</h3>' +
      (meta.length ? '<div class="meta">' + esc(meta.join(' · ')) + '</div>' : '') +
      (m.genres.length ? '<div class="meta">' + esc(m.genres.join(', ')) + '</div>' : '') +
      (m.director ? '<div class="dir">Directed by ' + esc(m.director) + '</div>' : '') +
      '<button class="btn wl" type="button" data-act="inWatchlist" data-id="' + esc(m.id) + '" aria-pressed="false">Add to watchlist</button>' +
      '<button class="btn wd" type="button" data-act="watched" data-id="' + esc(m.id) + '" aria-pressed="false">Mark as watched</button>' +
      reactHtml +
    '</div></div>';
}

function cardHTML(m) {
  return buildCardHTML(m, true);
}

function watchedCardHTML(m) {
  return '<div class="watched-item" data-id="' + esc(m.id) + '">' +
    buildCardHTML(m, false) +
    '<div class="watched-bar">' +
      '<button class="btn lk" type="button" data-act="liked" data-id="' + esc(m.id) + '" aria-pressed="false">👍 Like</button>' +
      '<button class="btn dk" type="button" data-act="disliked" data-id="' + esc(m.id) + '" aria-pressed="false">👎 Dislike</button>' +
    '</div>' +
  '</div>';
}

function recCardHTML(rec) {
  var badgeText = rec.matchPercent > 0 ? (rec.matchPercent + '% match') : 'Suggested';
  var because = rec.becauseOf ? ('Because you liked ' + rec.becauseOf) : 'Avoids your disliked traits';
  var reasonText = rec.reasons && rec.reasons.length
    ? rec.reasons.map(function (r) { return r.label + ': ' + r.items.join(', '); }).join(' · ')
    : (rec.movie.genres.length ? ('Plot similarity · ' + rec.movie.genres.slice(0, 3).join(', ')) : 'Plot similarity');
  return '<div class="rec-item" data-id="' + esc(rec.movie.id) + '">' +
    cardHTML(rec.movie) +
    '<div class="rec-meta">' +
      '<div class="rec-top">' +
        '<span class="rec-badge">' + esc(badgeText) + '</span>' +
      '</div>' +
      '<div class="rec-because" title="' + esc(because) + '">' + esc(because) + '</div>' +
      (reasonText ? '<div class="rec-reasons">' + esc(reasonText) + '</div>' : '') +
    '</div>' +
  '</div>';
}

function updateCounts() {
  document.getElementById('cWl').textContent = movies.filter(function (m) { return m.inWatchlist; }).length;
  document.getElementById('cWd').textContent = movies.filter(function (m) { return m.watched; }).length;
}

function updateStates() {
  updateCounts();
  grid.querySelectorAll('.card').forEach(function (card) {
    var m = index[card.dataset.id];
    if (!m) return;
    card.classList.toggle('inwl', m.inWatchlist);
    card.classList.toggle('seen', m.watched);
    card.classList.toggle('liked', m.watched && m.liked);
    card.classList.toggle('disliked', m.watched && m.disliked);
    var b1 = card.querySelector('.btn.wl'), b2 = card.querySelector('.btn.wd');
    b1.setAttribute('aria-pressed', m.inWatchlist ? 'true' : 'false');
    b1.textContent = m.inWatchlist ? '✓ On watchlist' : 'Add to watchlist';
    b2.setAttribute('aria-pressed', m.watched ? 'true' : 'false');
    b2.textContent = m.watched ? '✓ Watched' : 'Mark as watched';
  });
  grid.querySelectorAll('.btn.lk').forEach(function (b3) {
    var m = index[b3.dataset.id];
    if (!m) return;
    b3.setAttribute('aria-pressed', m.liked ? 'true' : 'false');
    b3.textContent = m.liked ? '✓ Liked' : '👍 Like';
  });
  grid.querySelectorAll('.btn.dk').forEach(function (b4) {
    var m = index[b4.dataset.id];
    if (!m) return;
    b4.setAttribute('aria-pressed', m.disliked ? 'true' : 'false');
    b4.textContent = m.disliked ? '✓ Disliked' : '👎 Dislike';
  });
}

function loadRecommendations() {
  recState.status = 'loading';
  recState.dirty = false;
  if (view === 'recommendations') render();

  fetch(API + '/recommendations?limit=24', { credentials: 'same-origin' }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }).then(function (data) {
    recState.status = 'ready';
    recState.recStatus = data.status || 'empty';
    recState.likedCount = data.likedCount || 0;
    recState.dislikedCount = data.dislikedCount || 0;
    recState.results = (data.results || []).map(function (item) {
      var norm = normalize(item);
      if (index[norm.id]) {
        index[norm.id].inWatchlist = norm.inWatchlist;
        index[norm.id].watched = norm.watched;
        index[norm.id].liked = norm.liked;
        index[norm.id].disliked = norm.disliked;
      }
      return {
        movie: index[norm.id] || norm,
        matchPercent: item.matchPercent || 0,
        becauseOf: item.becauseOf || null,
        reasons: Array.isArray(item.reasons) ? item.reasons : []
      };
    });
    if (view === 'recommendations') render();
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    recState.status = 'error';
    if (view === 'recommendations') render();
  });
}

function render() {
  if (!currentUser) return;
  document.querySelectorAll('.tabs a').forEach(function (a) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  if (view === 'admin' && isAdmin()) {
    intro.hidden = true;
    catalogToolbar.hidden = true;
    grid.hidden = true;
    if (searchRequestBar) searchRequestBar.hidden = true;
    pager.hidden = true;
    adminPanel.hidden = false;
    renderAdminPanel();
    return;
  }

  adminPanel.hidden = true;
  if (adminTmdb) adminTmdb.closeDropdown();
  intro.hidden = false;
  grid.hidden = false;
  if (searchRequestBar) searchRequestBar.hidden = true;

  var titles = {
    films: 'Films',
    watchlist: 'Watchlist',
    watched: 'Watched',
    recommendations: 'Recommendations'
  };
  pager.hidden = true; pager.innerHTML = '';

  if (status === 'loading' || (view === 'recommendations' && recState.status === 'loading')) {
    catalogToolbar.hidden = true;
    intro.innerHTML = '<h1>' + titles[view] + '</h1><p>' +
      (view === 'recommendations' ? 'Analyzing your liked and disliked films…' : 'Loading films…') + '</p>';
    grid.innerHTML = '';
    return;
  }
  if (status === 'error' || (view === 'recommendations' && recState.status === 'error')) {
    catalogToolbar.hidden = true;
    intro.innerHTML = '<h1>' + titles[view] + '</h1>';
    grid.innerHTML = '<div class="empty"><strong>Could not load ' +
      (view === 'recommendations' ? 'recommendations' : 'the films') +
      '</strong>Check that the server and MongoDB are running (<code>npm start</code>), then reload this page.</div>';
    return;
  }

  catalogToolbar.hidden = (view === 'recommendations' && recState.recStatus === 'empty');
  var hasQuery = catalogQuery.trim() !== '';
  catalogSearchClear.hidden = !hasQuery;
  if (catalogSortWrap) catalogSortWrap.hidden = view === 'recommendations';

  var items = itemsFor(view);
  if (hasQuery && !catalogToolbar.hidden) {
    catalogSearchCount.textContent = items.length.toLocaleString() + (items.length === 1 ? ' matching film' : ' matching films');
    catalogSearchCount.hidden = false;
  } else {
    catalogSearchCount.hidden = true;
  }

  var pages = Math.max(1, Math.ceil(items.length / PAGE));
  if (page > pages) page = pages;
  if (page < 1) page = 1;
  var start = (page - 1) * PAGE;
  var slice = items.slice(start, start + PAGE);

  var sub;
  if (view === 'recommendations') {
    if (recState.recStatus === 'empty') {
      sub = 'Personalized picks based on the films you like or dislike.';
    } else {
      sub = 'Based on ' + recState.likedCount + ' liked and ' + recState.dislikedCount +
        ' disliked ' + (recState.likedCount + recState.dislikedCount === 1 ? 'film' : 'films') +
        ' in your watched list.';
    }
  } else if (view === 'films') sub = items.length
    ? 'Showing ' + (start + 1) + '–' + (start + slice.length) + ' of ' + items.length.toLocaleString() + '. Hover a poster for details, or tap one on a phone.'
    : '';
  else if (view === 'watched') sub = items.length
    ? items.length + (items.length === 1 ? ' film' : ' films') + '. Hover a poster to Like or Dislike it for better recommendations.'
    : 'Films you have seen.';
  else if (!items.length) sub = 'Films you want to see.';
  else sub = items.length + (items.length === 1 ? ' film' : ' films') + (pages > 1 ? ', showing ' + (start + 1) + '–' + (start + slice.length) : '') + '.';
  intro.innerHTML = '<h1>' + titles[view] + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '');

  if (!slice.length) {
    var msg;
    if (hasQuery && !catalogToolbar.hidden) {
      var hasCatalogMatch = view !== 'films' && movies.some(function (m) { return matchesQuery(m, catalogQuery); });
      msg = '<strong>No matching films</strong>No films matched "' + esc(catalogQuery.trim()) + '"' +
        (view === 'films' ? '.' : ' in your ' + view + '.') +
        (hasCatalogMatch
          ? ' Matching films exist in <a href="#films">Films</a>, or you can still request a missing movie below.'
          : ' Can\'t find the movie you are looking for? Submit a movie ticket with its details so an admin can review and add it.') +
        '<div class="empty-actions"><button type="button" class="btn-ticket" id="openTicketModalBtn">Request movie</button></div>';
    } else if (view === 'recommendations') {
      msg = '<strong>No recommendations yet</strong>Go to <a href="#watched">Watched</a> (or mark films as watched on <a href="#films">Films</a>) and press <strong>Like</strong> or <strong>Dislike</strong> so we can learn your taste.';
    } else {
      msg = view === 'watchlist'
        ? '<strong>Your watchlist is empty</strong>Hover a poster on <a href="#films">Films</a> and press Add to watchlist.'
        : view === 'watched'
          ? '<strong>Nothing marked as watched yet</strong>Hover a poster on <a href="#films">Films</a> and press Mark as watched.'
          : '<strong>No movies in the database yet</strong>Add some from the Admin Dashboard or import your dataset, then reload.';
    }
    grid.innerHTML = '<div class="empty">' + msg + '</div>';
  } else if (view === 'recommendations') {
    grid.innerHTML = slice.map(recCardHTML).join('');
  } else if (view === 'watched') {
    grid.innerHTML = slice.map(watchedCardHTML).join('');
  } else {
    grid.innerHTML = slice.map(cardHTML).join('');
  }

  if (pages > 1) {
    pager.innerHTML = '<button class="pg" type="button" data-dir="-1" aria-label="Previous page"' + (page <= 1 ? ' disabled' : '') + '>← Previous</button>' +
      '<span class="pn">Page ' + page + ' of ' + pages.toLocaleString() + '</span>' +
      '<button class="pg" type="button" data-dir="1" aria-label="Next page"' + (page >= pages ? ' disabled' : '') + '>Next →</button>';
    pager.hidden = false;
  }
  if (searchRequestBar) {
    searchRequestBar.hidden = !(hasQuery && !catalogToolbar.hidden && slice.length > 0);
  }
  updateStates();
}

/* ---------- routing: #admin, #films, #films-2, #watchlist, #watched-3, #recommendations, #movie/<id> ---------- */
function route() {
  var h = location.hash.replace(/^#/, '');

  // Deep link: #movie/<id> opens the detail modal over the current view.
  var movieMatch = /^movie\/([^/]+)$/.exec(h);
  if (movieMatch) {
    var deepId = movieMatch[1];
    if (currentUser && status === 'ready') {
      openMovieModal(deepId, { fromHash: true });
    } else {
      pendingMovieId = deepId;
    }
    return;
  }

  var m = /^(admin|films|watchlist|watched|recommendations)(?:-(\d+))?$/.exec(h);
  view = m ? m[1] : 'films';
  if (view === 'admin' && !isAdmin()) {
    view = 'films';
  }
  page = m && m[2] ? parseInt(m[2], 10) : 1;
  if (!movieModal.hidden) closeMovieModal({ keepHash: true });
  if (view === 'recommendations' && status === 'ready' && (recState.dirty || recState.status === 'idle')) {
    loadRecommendations();
    return;
  }
  render();
}
function go(v, p) { location.hash = v + (p > 1 ? '-' + p : ''); }
window.addEventListener('hashchange', function () {
  route();
  if (location.hash.indexOf('#movie/') !== 0) window.scrollTo(0, 0);
});
navTabs.addEventListener('click', function (e) {
  var link = e.target.closest('a[data-view]');
  if (!link) return;
  var targetHash = '#' + link.dataset.view;
  if (location.hash === targetHash) {
    e.preventDefault();
    route();
  }
});

/* ---------- saving ---------- */
/* A movie is on the watchlist or watched, never both. Liked/disliked apply only to watched movies. */
function toggle(field, id) {
  var m = index[id];
  if (!m) return;
  if ((field === 'liked' || field === 'disliked') && !m.watched) {
    toast('Mark "' + m.title + '" as watched before rating it');
    return;
  }

  var before = {
    inWatchlist: m.inWatchlist,
    watched: m.watched,
    liked: m.liked,
    disliked: m.disliked
  };
  var turnOn = !m[field];

  if (field === 'inWatchlist' || field === 'watched') {
    var other = field === 'inWatchlist' ? 'watched' : 'inWatchlist';
    m[field] = turnOn;
    if (turnOn) m[other] = false;
    if (!m.watched) {
      m.liked = false;
      m.disliked = false;
    }
  } else if (field === 'liked' || field === 'disliked') {
    var otherReact = field === 'liked' ? 'disliked' : 'liked';
    m[field] = turnOn;
    if (turnOn) m[otherReact] = false;
  }

  if (field === 'watched' || field === 'liked' || field === 'disliked' || (field === 'inWatchlist' && before.watched)) {
    recState.dirty = true;
  }

  var body = {
    inWatchlist: m.inWatchlist,
    watched: m.watched,
    liked: m.liked,
    disliked: m.disliked
  };

  if (view === 'films' || view === 'recommendations') updateStates(); else render();

  if (field === 'inWatchlist') {
    toast(turnOn ? 'Added ' + m.title + ' to your watchlist' : 'Removed ' + m.title + ' from your watchlist');
  } else if (field === 'watched') {
    toast(turnOn ? 'Marked ' + m.title + ' as watched' : 'Removed ' + m.title + ' from watched');
  } else if (field === 'liked') {
    toast(turnOn ? 'Liked ' + m.title : 'Removed like from ' + m.title);
  } else {
    toast(turnOn ? 'Disliked ' + m.title : 'Removed dislike from ' + m.title);
  }

  fetch(API + '/' + encodeURIComponent(id), {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (recState.dirty && view === 'recommendations') {
      loadRecommendations();
    }
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    m.inWatchlist = before.inWatchlist;
    m.watched = before.watched;
    m.liked = before.liked;
    m.disliked = before.disliked;
    if (view === 'films' || view === 'recommendations') updateStates(); else render();
    toast('Could not save that change. Is the server running?');
  });
}

/* ---------- events ---------- */
grid.addEventListener('click', function (e) {
  if (e.target.closest('#openTicketModalBtn')) {
    openTicketModal(catalogQuery.trim());
    return;
  }
  var btn = e.target.closest('.btn');
  if (btn) {
    toggle(btn.dataset.act, btn.dataset.id);
    return;
  }
  var card = e.target.closest('.card');
  if (!card) return;
  openMovieModal(card.dataset.id);
});

grid.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  if (e.target.closest('.btn')) return;
  var card = e.target.closest('.card');
  if (!card) return;
  e.preventDefault();
  openMovieModal(card.dataset.id);
});

pager.addEventListener('click', function (e) {
  var b = e.target.closest('.pg');
  if (!b || b.disabled) return;
  go(view, page + parseInt(b.dataset.dir, 10));
});

/* Poster images: show them once loaded, drop them when missing so the generated art stays. */
grid.addEventListener('load', function (e) {
  if (e.target.tagName === 'IMG') e.target.classList.add('ok');
}, true);
grid.addEventListener('error', function (e) {
  if (e.target.tagName === 'IMG') e.target.remove();
}, true);

/* ---------- Gemini chatbot ---------- */
var CHAT_GREETING = 'Which movie would you like to chat about? I can help with plots, cast, trivia, or recommendations.';

function chatGreetingMessage() {
  return { role: 'model', text: CHAT_GREETING };
}

function setChatError(msg) {
  if (msg) {
    chatError.textContent = msg;
    chatError.hidden = false;
  } else {
    chatError.textContent = '';
    chatError.hidden = true;
  }
}

function updateChatControls() {
  var hasUserMessages = chatHistory.some(function (msg) { return msg.role === 'user'; });
  chatClearBtn.hidden = !hasUserMessages;
  chatClearBtn.disabled = chatBusy;
  chatInput.disabled = false;
  chatSendBtn.disabled = chatBusy;
}

function renderChatMessages() {
  if (!chatHistory.length && !chatBusy) {
    chatMessages.innerHTML = '<div class="chat-bubble model">' + esc(CHAT_GREETING) + '</div>';
    return;
  }

  var html = chatHistory.map(function (msg) {
    return '<div class="chat-bubble ' + (msg.role === 'model' ? 'model' : 'user') + '">' + esc(msg.text) + '</div>';
  }).join('');

  if (chatBusy) {
    html += '<div class="chat-bubble model pending">Thinking…</div>';
  }

  chatMessages.innerHTML = html;
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function openChatPopup() {
  chatBusy = false;
  setChatError('');
  if (!chatHistory.length) chatHistory.push(chatGreetingMessage());
  chatPopup.hidden = false;
  if (chatFab) chatFab.hidden = true;
  updateChatControls();
  renderChatMessages();
  chatInput.focus();
}

function closeChatPopup() {
  if (!chatPopup) return;
  chatPopup.hidden = true;
  chatBusy = false;
  setChatError('');
  if (chatFab && currentUser) chatFab.hidden = false;
}

function sendChatMessage(rawText) {
  if (chatBusy) return;
  var text = String(rawText || '').trim();
  if (!text) return;

  chatHistory.push({ role: 'user', text: text });
  setChatError('');
  chatInput.value = '';
  chatBusy = true;
  updateChatControls();
  renderChatMessages();

  var payload = {
    message: text,
    previousInteractionId: chatInteractionId
  };

  fetch(CHAT_API, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) {
        if (res.status === 404 && !data.message) {
          throw new Error('Chat API endpoint not found (404). Please restart the server.');
        }
        throw new Error(data.message || ('Could not get AI reply (HTTP ' + res.status + ').'));
      }
      return data;
    });
  }).then(function (data) {
    if (data.interactionId) chatInteractionId = data.interactionId;
    chatHistory.push({ role: 'model', text: data.reply || '' });
  }).catch(function (err) {
    chatHistory.pop();
    if (err && err.auth) {
      closeChatPopup();
      showAuthGate('Your session expired. Please sign in again.');
      return;
    }
    setChatError(err.message || 'Could not reach the AI assistant.');
  }).finally(function () {
    chatBusy = false;
    updateChatControls();
    renderChatMessages();
    if (!chatPopup.hidden) chatInput.focus();
  });
}

chatFab.addEventListener('click', openChatPopup);
chatPopupClose.addEventListener('click', closeChatPopup);
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && !chatPopup.hidden) closeChatPopup();
});
chatClearBtn.addEventListener('click', function () {
  if (chatBusy) return;
  chatHistory = [chatGreetingMessage()];
  chatInteractionId = null;
  setChatError('');
  updateChatControls();
  renderChatMessages();
  chatInput.focus();
});
chatForm.addEventListener('submit', function (e) {
  e.preventDefault();
  sendChatMessage(chatInput.value);
});

/* ---------- data loading & startup ---------- */
function loadMovies() {
  status = 'loading';
  movies = [];
  index = {};
  updateCounts();
  render();

  fetch(API, { credentials: 'same-origin' }).then(function (res) {
    if (res.status === 401) {
      var err = new Error('Session expired');
      err.auth = true;
      throw err;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }).then(function (docs) {
    movies = docs.map(normalize);
    index = {};
    movies.forEach(function (m) { index[m.id] = m; });
    status = 'ready';
    updateCounts();
    if (view === 'recommendations') {
      loadRecommendations();
    } else {
      render();
    }
    if (pendingMovieId) {
      var deepId = pendingMovieId;
      pendingMovieId = null;
      openMovieModal(deepId, { fromHash: true });
    }
  }).catch(function (err) {
    if (err && err.auth) {
      showAuthGate('Please sign in to view your movies.');
      return;
    }
    status = 'error';
    render();
  });
}

setAuthMode('login');
fetch(AUTH_API + '/me', { credentials: 'same-origin' }).then(function (res) {
  if (res.status === 401) {
    showAuthGate('');
    return null;
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}).then(function (data) {
  if (data && data.user) {
    enterApp(data.user, false);
  }
}).catch(function () {
  showAuthGate('Could not connect to the server. Make sure it is running.');
});
