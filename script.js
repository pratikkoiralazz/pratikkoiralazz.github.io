let postsData = [];

document.addEventListener('DOMContentLoaded', async () => {
  initializeInteractions();
  restoreTheme();
  try {
    await loadPostsData();
    renderPostsList();
  } catch (err) {
    console.error('Unable to load posts.', err);
    const container = document.getElementById('articles-list');
    if (container) container.textContent = 'Posts are temporarily unavailable.';
  }
  const hasArticleRoute = new URLSearchParams(window.location.search).has('post') ||
    window.location.hash.startsWith('#post=');
  if (hasArticleRoute) openArticleFromHash();
  else showPage(isPostsRoute() ? 'posts' : 'home');
  initializePoemProtection();
  updateClock();
  setTimeout(() => {
    updateClock();
    setInterval(updateClock, 1000);
  }, 1000 - (Date.now() % 1000));
  fetchTodayCommits();
});

function initializeInteractions() {
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest('[data-action]');
    if (!control) return;

    switch (control.dataset.action) {
      case 'show-page':
        showPage(control.dataset.page);
        break;
      case 'open-palette':
        openPalette();
        break;
      case 'cycle-theme':
        cycleTheme();
        break;
      case 'toggle-drawer':
        toggleDrawer();
        break;
      case 'close-drawer':
        closeDrawer(event);
        break;
      case 'focus-typing':
        focusEngine();
        break;
      case 'close-typing':
        closeWidget('box-typing');
        break;
      case 'set-typing-mode':
        setTypingMode(Number(control.dataset.duration), control);
        break;
      case 'restart-typing':
        resetEngine();
        break;
      case 'filter-projects':
        filterProjects(control.dataset.tag, control);
        break;
      case 'filter-articles':
        filterArticles(control.dataset.tag, control);
        break;
      case 'copy-article-link':
        copyArticleLink();
        break;
      case 'close-palette':
        if (event.target === control) closePalette();
        break;
      case 'execute-command':
        execCmd(control.dataset.command);
        break;
    }
  });

  document.addEventListener('change', event => {
    if (event.target.id === 'bug-lang-select') updateBugLanguagePreference();
  });

  document.addEventListener('input', event => {
    if (event.target.id === 'engine-input') handleEngineInput(event);
    if (event.target.id === 'palette-search') searchPalette();
  });

  document.getElementById('bug-code-block').addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const line = event.target.closest('.code-line[data-bug-line]');
    if (line) checkBugLine(Number(line.dataset.bugLine));
  });
}

async function loadPostsData() {
  const response = await fetch('posts.json');
  if (!response.ok) throw new Error(`Post index request returned ${response.status}`);
  const posts = await response.json();
  if (!Array.isArray(posts) || posts.some(post =>
    !post || typeof post.file !== 'string' || typeof post.slug !== 'string' ||
    typeof post.title !== 'string' || typeof post.desc !== 'string' ||
    typeof post.date !== 'string' || typeof post.tag !== 'string'
  )) {
    throw new Error('Post index has an invalid format');
  }
  postsData = posts;
}

function renderPostsList() {
  const container = document.getElementById('articles-list');
  if (!container) return;

  const fragment = document.createDocumentFragment();
  postsData.forEach(post => {
    const link = document.createElement('a');
    link.className = 'project-item article-item';
    link.dataset.tag = post.tag;
    link.href = `posts/${encodeURIComponent(post.slug)}.html`;
    link.addEventListener('click', event => {
      event.preventDefault();
      openFullArticle(post.file, post.title, post.date, true, post.slug);
    });

    const details = document.createElement('div');
    const title = document.createElement('span');
    title.textContent = post.title;
    const description = document.createElement('div');
    description.className = 'project-desc';
    description.textContent = post.desc;
    details.append(title, description);

    const date = document.createElement('span');
    date.className = 'project-desc';
    date.style.whiteSpace = 'nowrap';
    date.textContent = post.date;
    link.append(details, date);
    fragment.appendChild(link);
  });
  container.replaceChildren(fragment);
}

function clearArticleUrl() {
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete('post');
  if (cleanUrl.hash.startsWith('#post=')) cleanUrl.hash = '';
  try {
    window.history.replaceState(null, '', cleanUrl);
  } catch (err) {
    window.location.hash = '';
  }
}

function isPostsRoute() {
  return /^\/post\/?$/.test(window.location.pathname);
}

function showPage(pageId = 'home') {
  if (pageId !== 'article-reader' &&
      (new URLSearchParams(window.location.search).has('post') || window.location.hash.startsWith('#post='))) {
    clearArticleUrl();
  }

  const pagePath = pageId === 'posts' ? '/post/' : pageId === 'home' ? '/' : null;
  if (pagePath && window.location.pathname !== pagePath) {
    const pageUrl = new URL(window.location.href);
    pageUrl.pathname = pagePath;
    pageUrl.search = '';
    pageUrl.hash = '';
    window.history.pushState(null, '', pageUrl);
  }

  if (pageId !== 'home') {
    document.querySelectorAll('.game-box').forEach(box => {
      box.style.display = 'none';
    });
    stopWidgetTimers();
  }

  document.querySelectorAll('main').forEach(m => m.classList.remove('active'));
  document.querySelectorAll('.sidebar-nav .nav-link').forEach(n => n.classList.remove('active'));

  const targetPage = document.getElementById(`page-${pageId}`);
  if (targetPage) {
    targetPage.classList.add('active');
  }

  const navItem = document.getElementById(`nav-${pageId}`);
  if (navItem) {
    navItem.classList.add('active');
  }

}

function updateClock() {
  const clockEl = document.getElementById('live-time');
  if (clockEl) {
    clockEl.textContent = new Date().toLocaleString('en-US', {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
    });
  }
}

async function fetchTodayCommits() {
  const countElement = document.getElementById('commit-count');
  if (!countElement) return;

  const cacheKey = 'github-daily-commits';
  const cacheTtl = 60 * 1000;
  let cachedCount = null;
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
    if (cached && typeof cached.count === 'number' && typeof cached.fetchedAt === 'number') {
      cachedCount = cached.count;
      countElement.textContent = cachedCount;
      if (Date.now() - cached.fetchedAt < cacheTtl) return;
    }
  } catch (err) {
    console.warn('Unable to read cached commit count.', err);
  }

  try {
    const controller = new AbortController();
    const requestTimeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try {
      response = await fetch('https://api.github.com/users/pratikkoiralazz/events/public', {
        signal: controller.signal
      });
    } finally {
      clearTimeout(requestTimeout);
    }
    if (!response.ok) throw new Error(`GitHub API returned ${response.status}`);
    const events = await response.json();
    const startOfToday = new Date().setHours(0, 0, 0, 0);
    let total = 0;

    events.forEach(event => {
      if (event.type === 'PushEvent' && new Date(event.created_at).getTime() >= startOfToday) {
        total += (event.payload && event.payload.commits) ? event.payload.commits.length : 1;
      }
    });
    countElement.textContent = total;
    sessionStorage.setItem(cacheKey, JSON.stringify({count: total, fetchedAt: Date.now()}));
  } catch (err) {
    console.warn('Unable to update GitHub commit count.', err);
    if (cachedCount === null) countElement.textContent = '—';
  }
}

function showWidget(id) {
  showPage('home');
  const widgetIds = ['box-snake', 'box-bug', 'box-typing'];
  const target = document.getElementById(id);
  const shouldOpen = target && target.style.display !== 'block';

  widgetIds.forEach(boxId => {
    const box = document.getElementById(boxId);
    if (!box) return;
    box.style.display = boxId === id && shouldOpen ? 'block' : 'none';
  });

  stopWidgetTimers();
  if (!shouldOpen) return;
  if (id === 'box-snake') startSnakeGame();
  if (id === 'box-bug') loadBugChallenge();
  if (id === 'box-typing') resetEngine();
}

function closeWidget(id) {
  const box = document.getElementById(id);
  if (box) {
    box.style.display = 'none';
    if (id === 'box-snake') clearInterval(snakeInterval);
    if (id === 'box-typing') clearInterval(timerInterval);
  }
}

function stopWidgetTimers() {
  clearInterval(snakeInterval);
  clearInterval(timerInterval);
  clearTimeout(bugAdvanceTimeout);
}

function toggleDrawer() {
  const drawer = document.getElementById('system-drawer');
  if (drawer) drawer.style.display = drawer.style.display === 'block' ? 'none' : 'block';
}

function closeDrawer(e) {
  if (e) e.preventDefault();
  const drawer = document.getElementById('system-drawer');
  if (drawer) drawer.style.display = 'none';
}

const themes = ['white', 'dark', 'solarized', 'oled'];
let currentThemeIndex = 0;
function restoreTheme() {
  const savedTheme = localStorage.getItem('siteTheme');
  const savedIndex = themes.indexOf(savedTheme);
  if (savedIndex >= 0) currentThemeIndex = savedIndex;
  if (savedTheme && savedTheme !== 'white') {
    document.documentElement.setAttribute('data-theme', savedTheme);
  }
}

function cycleTheme() {
  currentThemeIndex = (currentThemeIndex + 1) % themes.length;
  const theme = themes[currentThemeIndex];
  if (theme === 'white') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('siteTheme', theme);
}

document.addEventListener('keydown', (e) => {
  const target = e.target;
  const isEditing = target instanceof HTMLElement
    && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  if (e.key.toLowerCase() === 't' && !isEditing) {
    cycleTheme();
  }
});

function filterProjects(tag, btn) {
  document.querySelectorAll('#page-home .tag-filters .tag-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('.project-item:not(.article-item)').forEach(item => {
    item.style.display = (tag === 'all' || item.getAttribute('data-tag') === tag) ? 'flex' : 'none';
  });
}

function filterArticles(tag, btn) {
  document.querySelectorAll('#page-posts .tag-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('#articles-list .article-item').forEach(item => {
    item.style.display = (tag === 'all' || item.getAttribute('data-tag') === tag) ? 'flex' : 'none';
  });
}

async function openFullArticle(filename, title, date, updateUrl = true, slug = getPostSlug(filename)) {
  if (updateUrl) {
    const articleUrl = new URL(window.location.href);
    articleUrl.searchParams.set('post', slug);
    articleUrl.hash = '';
    window.history.pushState(null, '', articleUrl);
  }

  const titleEl = document.getElementById('reader-title');
  const dateEl = document.getElementById('reader-date');
  const bodyEl = document.getElementById('reader-body');

  currentArticle = {filename, title, slug};
  titleEl.textContent = title;
  dateEl.textContent = date;
  updateArticleShareLinks();
  document.getElementById('article-action-status').textContent = '';
  bodyEl.innerHTML = '<p style="color: var(--muted-dark);">Loading article...</p>';
  showPage('article-reader');

  const requestId = ++articleRequestId;
  try {
    if (!articleCache.has(filename)) {
      articleCache.set(filename, fetch(`posts/${encodeURIComponent(filename)}`)
        .then(response => {
          if (!response.ok) throw new Error(`Post request returned ${response.status}`);
          return response.text();
        }));
    }
    const markdownText = await articleCache.get(filename);
    if (requestId !== articleRequestId) return;

    if (!markdownText.trim()) {
      bodyEl.innerHTML = '<p style="color: var(--muted-dark);">This article is empty.</p>';
    } else {
      const renderer = await loadMarkdownRenderer();
      if (requestId !== articleRequestId) return;
      bodyEl.innerHTML = renderer.parse(markdownText);
    }
  } catch (err) {
    articleCache.delete(filename);
    if (requestId !== articleRequestId) return;
    console.warn('Unable to load article.', err);
    bodyEl.innerHTML = '<p style="color: var(--muted-dark);">Article content unavailable.</p>';
  }
}

const articleCache = new Map();
let articleRequestId = 0;
let markdownRendererPromise = null;
let currentArticle = null;

function getPostSlug(filename) {
  return filename.replace(/\.md$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function openArticleFromHash() {
  const slug = new URLSearchParams(window.location.search).get('post');
  const match = /^#post=(.+)$/.exec(window.location.hash);
  if (!slug && !match) {
    const reader = document.getElementById('page-article-reader');
    const pageId = isPostsRoute() ? 'posts' : 'home';
    if (reader && reader.classList.contains('active')) showPage(pageId);
    else if (!document.getElementById(`page-${pageId}`).classList.contains('active')) showPage(pageId);
    return;
  }

  let post = slug ? postsData.find(item => item.slug === slug) : null;
  if (match) {
    let filename;
    try {
      filename = decodeURIComponent(match[1]);
    } catch (err) {
      showPage('posts');
      return;
    }
    post = postsData.find(item => item.file === filename);
  }
  if (post) openFullArticle(post.file, post.title, post.date, false, post.slug);
  else showPage('posts');
}

function updateArticleShareLinks() {
  if (!currentArticle) return;

  const articleUrl = new URL(`posts/${encodeURIComponent(currentArticle.slug)}.html`, document.baseURI).href;
  const encodedUrl = encodeURIComponent(articleUrl);
  const encodedTitle = encodeURIComponent(currentArticle.title);
  document.getElementById('share-x').href = `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`;
  document.getElementById('share-facebook').href = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
  document.getElementById('share-linkedin').href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
  document.getElementById('share-whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`${currentArticle.title} ${articleUrl}`)}`;
}

async function copyArticleLink() {
  const status = document.getElementById('article-action-status');
  const articleUrl = new URL(`posts/${encodeURIComponent(currentArticle.slug)}.html`, document.baseURI).href;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(articleUrl);
      } catch (clipboardError) {
        copyTextWithSelection(articleUrl, clipboardError);
      }
    } else {
      copyTextWithSelection(articleUrl);
    }
    status.textContent = 'Article link copied.';
  } catch (err) {
    console.warn('Unable to copy article link.', err);
    status.textContent = 'Copy failed. Use the share buttons to share this article.';
  }
}

function copyTextWithSelection(text, clipboardError) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    if (!document.execCommand('copy')) {
      throw clipboardError || new Error('Clipboard copy was rejected');
    }
  } finally {
    textarea.remove();
  }
}

function initializePoemProtection() {
  const poem = document.getElementById('reader-body');
  poem.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('copy', event => {
    const selection = window.getSelection();
    if (selection && (
      poem.contains(selection.anchorNode) ||
      poem.contains(selection.focusNode)
    )) {
      event.preventDefault();
    }
  });
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'c') return;
    const selection = window.getSelection();
    const targetIsPoem = event.target instanceof Node && poem.contains(event.target);
    const selectionIsPoem = selection && (
      poem.contains(selection.anchorNode) ||
      poem.contains(selection.focusNode)
    );
    if (targetIsPoem || selectionIsPoem) event.preventDefault();
  });
}

window.addEventListener('hashchange', openArticleFromHash);
window.addEventListener('popstate', openArticleFromHash);

function loadMarkdownRenderer() {
  if (typeof marked !== 'undefined') return Promise.resolve(marked);
  if (!markdownRendererPromise) {
    markdownRendererPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/marked/marked.min.js';
      script.onload = () => {
        if (typeof marked === 'undefined') {
          reject(new Error('Markdown renderer did not initialize'));
          return;
        }
        resolve(marked);
      };
      script.onerror = () => reject(new Error('Unable to load Markdown renderer'));
      document.head.appendChild(script);
    }).catch(err => {
      markdownRendererPromise = null;
      throw err;
    });
  }
  return markdownRendererPromise;
}

let snakeInterval = null;
let snake = [{x: 150, y: 100}];
let snakeDir = {x: 10, y: 0};
let bugFood = {x: 50, y: 50};
let snakeScore = 0;
let snakeHighScore = localStorage.getItem('snakeHighScore') || 0;

const snakeHighEl = document.getElementById('snake-high');
if (snakeHighEl) snakeHighEl.textContent = snakeHighScore;

function startSnakeGame() {
  resetSnakeGame();
  clearInterval(snakeInterval);
  snakeInterval = setInterval(snakeGameLoop, 90);
}

function resetSnakeGame() {
  snake = [{x: 150, y: 100}, {x: 140, y: 100}];
  snakeDir = {x: 10, y: 0};
  snakeScore = 0;
  const scoreEl = document.getElementById('snake-score');
  if (scoreEl) scoreEl.textContent = snakeScore;
  spawnBug();
}

function spawnBug() {
  for (let attempt = 0; attempt < 600; attempt++) {
    bugFood.x = Math.floor(Math.random() * 30) * 10;
    bugFood.y = Math.floor(Math.random() * 20) * 10;
    if (!snake.some(part => part.x === bugFood.x && part.y === bugFood.y)) return;
  }
}

function snakeGameLoop() {
  const canvas = document.getElementById('snake-board');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const head = {x: snake[0].x + snakeDir.x, y: snake[0].y + snakeDir.y};
  const isEating = head.x === bugFood.x && head.y === bugFood.y;
  const bodyToCheck = isEating ? snake : snake.slice(0, -1);

  if (head.x < 0 || head.x >= 300 || head.y < 0 || head.y >= 200 || bodyToCheck.some(p => p.x === head.x && p.y === head.y)) {
    if (snakeScore > snakeHighScore) {
      snakeHighScore = snakeScore;
      localStorage.setItem('snakeHighScore', snakeHighScore);
      if (snakeHighEl) snakeHighEl.textContent = snakeHighScore;
    }
    resetSnakeGame();
    return;
  }

  snake.unshift(head);

  if (isEating) {
    snakeScore += 10;
    const scoreEl = document.getElementById('snake-score');
    if (scoreEl) scoreEl.textContent = snakeScore;
    spawnBug();
  } else {
    snake.pop();
  }

  ctx.fillStyle = '#050a0e';
  ctx.fillRect(0, 0, 300, 200);

  ctx.fillStyle = '#ef4444';
  ctx.fillRect(bugFood.x + 1, bugFood.y + 1, 8, 8);

  snake.forEach((part, index) => {
    ctx.fillStyle = index === 0 ? '#22c55e' : '#00a3ff';
    ctx.fillRect(part.x + 1, part.y + 1, 8, 8);
  });
}

document.addEventListener('keydown', (e) => {
  const snakeBox = document.getElementById('box-snake');
  if (snakeBox && snakeBox.style.display === 'block') {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
    }
    if (e.key === 'ArrowUp' && snakeDir.y === 0) snakeDir = {x: 0, y: -10};
    if (e.key === 'ArrowDown' && snakeDir.y === 0) snakeDir = {x: 0, y: 10};
    if (e.key === 'ArrowLeft' && snakeDir.x === 0) snakeDir = {x: -10, y: 0};
    if (e.key === 'ArrowRight' && snakeDir.x === 0) snakeDir = {x: 10, y: 0};
  }
});

const bugChallenges = [
  {
    lang: 'javascript',
    code: [
      "async function fetchUser(id) {",
      "  const res = fetch(`/api/users/${id}`);",
      "  const data = await res.json();",
      "  return data.name;",
      "}"
    ],
    bugLine: 1,
    reason: "Missing 'await' keyword on fetch promise call."
  },
  {
    lang: 'javascript',
    code: [
      "function calculateAverage(nums) {",
      "  let sum = 0;",
      "  for (let i = 0; i <= nums.length; i++) {",
      "    sum += nums[i];",
      "  }",
      "  return sum / nums.length;",
      "}"
    ],
    bugLine: 2,
    reason: "Off-by-one array boundary error (i <= nums.length causes NaN)."
  },
  {
    lang: 'python',
    code: [
      "def add_item(item, target=[]):",
      "    target.append(item)",
      "    return target"
    ],
    bugLine: 0,
    reason: "Mutable default argument persists state across function calls."
  },
  {
    lang: 'sql',
    code: [
      "SELECT user_id, COUNT(*)",
      "FROM orders",
      "WHERE COUNT(*) > 5",
      "GROUP BY user_id;"
    ],
    bugLine: 2,
    reason: "Aggregate functions like COUNT(*) must be used in HAVING, not WHERE."
  }
];

let filteredBugChallenges = [...bugChallenges];
let currentBugIndex = 0;
let bugStreak = 0;
let currentBugAnswered = false;
let bugAdvanceTimeout = null;

function updateBugLanguagePreference() {
  clearTimeout(bugAdvanceTimeout);
  const selectEl = document.getElementById('bug-lang-select');
  const bugBox = document.getElementById('box-bug');
  const val = selectEl ? selectEl.value : 'all';

  if (val === 'off') {
    if (bugBox) bugBox.style.display = 'none';
    clearTimeout(bugAdvanceTimeout);
    return;
  }

  if (bugBox) bugBox.style.display = 'block';

  if (val === 'all') {
    filteredBugChallenges = [...bugChallenges];
  } else {
    filteredBugChallenges = bugChallenges.filter(item => item.lang === val);
  }

  currentBugIndex = 0;
  loadBugChallenge();
}

function loadBugChallenge() {
  const bugBox = document.getElementById('box-bug');
  if (bugBox && bugBox.style.display === 'none') return;

  if (filteredBugChallenges.length === 0) return;

  const challenge = filteredBugChallenges[currentBugIndex];
  const blockEl = document.getElementById('bug-code-block');
  if (!blockEl) return;

  blockEl.innerHTML = challenge.code.map((line, idx) => `
    <div class="code-line" data-bug-line="${idx}">${idx + 1}. ${line}</div>
  `).join('');
  currentBugAnswered = false;
  document.getElementById('bug-feedback').textContent = "Click on the line containing the bug";
  document.getElementById('bug-feedback').style.color = "var(--muted)";
}

function checkBugLine(idx) {
  if (filteredBugChallenges.length === 0 || currentBugAnswered) return;

  const challenge = filteredBugChallenges[currentBugIndex];
  const feedback = document.getElementById('bug-feedback');
  if (!feedback) return;
  if (idx === challenge.bugLine) {
    currentBugAnswered = true;
    bugStreak++;
    feedback.textContent = `Correct! ${challenge.reason}`;
    feedback.style.color = "var(--correct)";
    document.getElementById('bug-streak').textContent = bugStreak;
    clearTimeout(bugAdvanceTimeout);
    bugAdvanceTimeout = setTimeout(() => {
      currentBugIndex = (currentBugIndex + 1) % filteredBugChallenges.length;
      loadBugChallenge();
    }, 1500);
  } else {
    bugStreak = 0;
    document.getElementById('bug-streak').textContent = 0;
    feedback.textContent = "Wrong line! Look closely for syntax, logic, or type issues.";
    feedback.style.color = "var(--incorrect)";
  }
}

const devDict = ['react', 'nextjs', 'postgres', 'express', 'node', 'civic', 'pipeline', 'async', 'await', 'git', 'push', 'commit', 'deploy', 'rest', 'api', 'schema', 'query', 'function'];
let timeLimit = 15;
let timeRemaining = 15;
let words = [];
let activeWordIndex = 0;
let typedHistory = [];
let testActive = false;
let testFinished = false;
let timerInterval = null;

function setTypingMode(val, el) {
  timeLimit = val;
  timeRemaining = val;
  document.querySelectorAll('.config-opt').forEach(opt => opt.classList.remove('active'));
  el.classList.add('active');
  document.getElementById('timer-val').textContent = val;
  resetEngine();
}

function focusEngine() {
  if (!testFinished) document.getElementById('engine-input').focus();
}

function appendWords(count = 30) {
  const newBatch = Array.from({length: count}, () => devDict[Math.floor(Math.random() * devDict.length)]);
  const startIndex = words.length;
  words.push(...newBatch);
  const wordsInner = document.getElementById('words-inner');
  if (!wordsInner) return;
  const batchHTML = newBatch.map((w, i) => {
    const wi = startIndex + i;
    return `<div class="word" id="w-${wi}">${w.split('').map((c, ci) => `<span class="char" id="c-${wi}-${ci}">${c}</span>`).join('')}</div>`;
  }).join('');
  wordsInner.insertAdjacentHTML('beforeend', batchHTML);
}

function resetEngine() {
  clearInterval(timerInterval);
  testActive = false;
  testFinished = false;
  activeWordIndex = 0;
  typedHistory = [];
  timeRemaining = timeLimit;

  document.getElementById('timer-val').textContent = timeLimit;
  document.getElementById('results-card').style.display = 'none';
  document.getElementById('words-container').style.display = 'block';
  document.getElementById('config-bar').style.display = 'flex';
  document.getElementById('engine-input').value = '';

  words = [];
  document.getElementById('words-inner').innerHTML = '';
  appendWords(40);
  document.getElementById('caret').style.display = 'block';
  focusEngine();
  updateCaret();
}

function handleEngineInput(e) {
  if (testFinished) return;
  const input = e.target.value;

  if (!testActive && input.length > 0) {
    testActive = true;
    const deadline = Date.now() + timeLimit * 1000;
    timerInterval = setInterval(() => {
      timeRemaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      document.getElementById('timer-val').textContent = timeRemaining;
      if (timeRemaining <= 0) finishEngine();
    }, 200);
  }

  let currentInput = input;
  if (/\s/.test(input)) {
    const parts = input.split(/\s+/);
    const hasTrailingSpace = /\s$/.test(input);
    const completedWords = hasTrailingSpace ? parts.filter(Boolean) : parts.slice(0, -1).filter(Boolean);
    completedWords.forEach(typedWord => {
      typedHistory[activeWordIndex] = typedWord;
      activeWordIndex++;
    });
    currentInput = hasTrailingSpace ? '' : parts[parts.length - 1];
    e.target.value = currentInput;
    if (activeWordIndex + 15 >= words.length) appendWords(30);
  }

  typedHistory[activeWordIndex] = currentInput;
  const wordEl = document.getElementById(`w-${activeWordIndex}`);
  if (wordEl) {
    const currentWord = words[activeWordIndex];
    const charSpans = wordEl.querySelectorAll('.char');
    charSpans.forEach((span, i) => {
      if (i < currentInput.length) {
        span.className = (currentInput[i] === currentWord[i]) ? 'char correct' : 'char incorrect';
      } else {
        span.className = 'char';
      }
    });
  }
  updateCaret();
}

function updateCaret() {
  const activeWordEl = document.getElementById(`w-${activeWordIndex}`);
  if (!activeWordEl) return;
  const inputVal = document.getElementById('engine-input').value;
  const charEl = activeWordEl.querySelectorAll('.char')[inputVal.length];
  const caret = document.getElementById('caret');

  if (charEl) {
    caret.style.left = `${charEl.offsetLeft}px`;
    caret.style.top = `${charEl.offsetTop}px`;
  } else {
    const lastChar = activeWordEl.lastElementChild;
    if (lastChar) {
      caret.style.left = `${lastChar.offsetLeft + lastChar.offsetWidth}px`;
      caret.style.top = `${lastChar.offsetTop}px`;
    }
  }
}

function finishEngine() {
  clearInterval(timerInterval);
  testFinished = true;
  testActive = false;

  const currentVal = document.getElementById('engine-input').value.trim();
  if (currentVal.length > 0) typedHistory[activeWordIndex] = currentVal;

  let totalTypedChars = 0;
  let correctChars = 0;

  typedHistory.forEach((typed, idx) => {
    const target = words[idx];
    if (!typed || !target) return;
    totalTypedChars += typed.length + 1;
    for (let i = 0; i < typed.length; i++) {
      if (i < target.length && typed[i] === target[i]) correctChars++;
    }
    if (typed === target) correctChars++;
  });

  const elapsedMinutes = timeLimit / 60;
  const wpm = Math.round((correctChars / 5) / elapsedMinutes) || 0;
  const accuracy = totalTypedChars > 0 ? Math.min(100, Math.round((correctChars / totalTypedChars) * 100)) : 100;

  document.getElementById('caret').style.display = 'none';
  document.getElementById('words-container').style.display = 'none';
  document.getElementById('config-bar').style.display = 'none';
  
  document.getElementById('res-wpm').textContent = wpm;
  document.getElementById('res-acc').textContent = `${accuracy}%`;
  document.getElementById('res-type').innerHTML = `time ${timeLimit}<br>english`;
  document.getElementById('results-card').style.display = 'flex';
}

function openPalette() {
  document.getElementById('palette-modal').style.display = 'flex';
  document.getElementById('palette-search').value = '';
  document.getElementById('palette-search').focus();
  searchPalette();
}

function closePalette(e) {
  document.getElementById('palette-modal').style.display = 'none';
}

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openPalette();
  } else if (e.key === 'Escape') {
    closePalette();
  }
});

function searchPalette() {
  const query = document.getElementById('palette-search').value.toLowerCase();
  document.querySelectorAll('.modal-item').forEach(item => {
    item.style.display = item.textContent.toLowerCase().includes(query) ? 'flex' : 'none';
  });
}

function execCmd(action) {
  closePalette();
  if (action === 'game-snake') showWidget('box-snake');
  if (action === 'game-bug') showWidget('box-bug');
  if (action === 'game-typing') showWidget('box-typing');
  if (action === 'nav-posts') showPage('posts');
  if (action === 'github') window.open('https://github.com/pratikkoiralazz', '_blank');
  if (action === 'linkedin') window.open('https://www.linkedin.com/in/pratikkoiralazz/', '_blank');
  if (action === 'theme') cycleTheme();
  if (action === 'drawer') toggleDrawer();
  if (action === 'matrix') triggerMatrix(); 
  if (action === 'nepal-disaster-archive') window.open('https://pratik-koirala.com.np/', '_blank');
 if (action === 'cipher-pad') window.open('https://pratikkoiralazz.github.io/CipherPad/', '_blank');

}

const konamiCode = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
let konamiIndex = 0;

document.addEventListener('keydown', (e) => {
  if (e.key === konamiCode[konamiIndex] || e.key.toLowerCase() === konamiCode[konamiIndex]) {
    konamiIndex++;
    if (konamiIndex === konamiCode.length) {
      triggerMatrix();
      konamiIndex = 0;
    }
  } else {
    konamiIndex = 0;
  }
});

function triggerMatrix() {
  const canvas = document.getElementById('matrix-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.style.display = 'block';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const binaryTokens = ['1', '0', '00', '11', '01', '10'];
  const fontSize = 14;
  const columns = canvas.width / fontSize;
  const drops = Array(Math.floor(columns)).fill(1);

  function draw() {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#16a34a';
    ctx.font = fontSize + 'px ui-monospace, SFMono-Regular, monospace';

    for (let i = 0; i < drops.length; i++) {
      const text = binaryTokens[Math.floor(Math.random() * binaryTokens.length)];
      ctx.fillText(text, i * fontSize, drops[i] * fontSize);
      if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) drops[i] = 0;
      drops[i]++;
    }
  }

  clearInterval(matrixInterval);
  clearTimeout(matrixTimeout);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  matrixInterval = setInterval(draw, 33);
  matrixTimeout = setTimeout(() => {
    clearInterval(matrixInterval);
    canvas.style.display = 'none';
  }, 5000);
}

let matrixInterval = null;
let matrixTimeout = null;