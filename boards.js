(() => {
  const githubTrending = 'https://github.com/trending?since=';
  const boards = {
    daily: ['GitHub Trending · 日榜', '按 GitHub 官方顺序展示，标注今日新增 Star。', githubTrending + 'daily'],
    weekly: ['GitHub Trending · 周榜', '按 GitHub 官方顺序展示，标注本周新增 Star。', githubTrending + 'weekly'],
    hn: ['Hacker News Top 30', '浏览社区热门文章、工程讨论和故障复盘。', 'https://news.ycombinator.com/'],
    show: ['Show HN', '看看开发者最近发布的工具、项目和实验。', 'https://news.ycombinator.com/show'],
    models: ['Hugging Face Trending', '按 Hugging Face 趋势热度排列，点击进入模型卡。', 'https://huggingface.co/models?sort=trending'],
    updates: ['官方更新', '直达团队发布日志和变更说明。'],
  };
  const updates = [
    { name: 'Anthropic', desc: 'Claude API、SDK 与控制台', url: 'https://platform.claude.com/docs/en/release-notes/overview' },
    { name: 'OpenAI', desc: 'API、模型与开发工具', url: 'https://developers.openai.com/api/docs/changelog' },
    { name: 'Vercel', desc: '部署平台与开发框架', url: 'https://vercel.com/changelog' },
    { name: 'Cloudflare', desc: 'Workers、网络与安全产品', url: 'https://developers.cloudflare.com/changelog/' },
    { name: 'Supabase', desc: '数据库、认证与存储', url: 'https://supabase.com/changelog' },
  ];
  const nav = [...document.querySelectorAll('.board-nav a')];
  const periodNav = document.getElementById('periods');
  const discovery = document.getElementById('discovery');
  const rows = document.getElementById('boardRows');
  const search = document.getElementById('searchInput');
  const awesomeList = document.getElementById('listWrap');
  const awesomeSort = document.getElementById('sortGroup');
  const snapshots = new Map([['updates', { items: updates }]]);
  let board;

  function link(url, label) {
    const anchor = document.createElement('a');
    let address;
    try { address = new URL(url); } catch { /* Keep an invalid link as plain text. */ }
    if (address && ['http:', 'https:'].includes(address.protocol)) {
      anchor.href = address.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.textContent = label;
    return anchor;
  }

  function render() {
    const snapshot = snapshots.get(board);
    if (!snapshot) return;
    const keyword = search.value.trim().toLowerCase();
    rows.replaceChildren();
    snapshot.items.forEach((item, index) => {
      if (!`${item.name} ${item.desc}`.toLowerCase().includes(keyword)) return;
      const row = document.createElement('article');
      row.className = 'row board-entry';
      row.innerHTML = '<div class="rank"></div><div class="repo-main"><div class="repo-name"></div><div class="repo-desc"></div></div><div class="repo-meta"></div>';
      row.querySelector('.rank').textContent = board === 'updates' ? '↗' : index + 1;
      row.querySelector('.repo-name').append(link(item.url, item.name));
      row.querySelector('.repo-desc').textContent = item.desc;
      row.querySelector('.repo-meta').textContent = item.metric || '';
      if (item.discussion) {
        const discussion = link(item.discussion, `${item.comments} 条评论 ↗`);
        discussion.className = 'discussion';
        row.querySelector('.repo-main').append(discussion);
      }
      rows.append(row);
    });
    if (!rows.childElementCount) showStatus('没有匹配的结果。');
  }

  function showStatus(message, source) {
    rows.innerHTML = '<div class="status-state" role="status"></div>';
    rows.firstElementChild.textContent = message;
    if (source) rows.firstElementChild.append(' ', link(source, '查看官方榜单 ↗'));
  }

  function markCurrent(anchor, current) {
    if (current) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }

  async function selectBoard() {
    const hash = location.hash.slice(1);
    const selected = Object.hasOwn(boards, hash) ? hash : 'awesome';
    if (selected === board) return;
    board = selected;
    search.value = '';
    // Keep the original Awesome filter in sync when switching boards.
    search.dispatchEvent(new Event('input'));
    const awesome = selected === 'awesome';
    const trending = selected === 'daily' || selected === 'weekly';
    awesomeList.hidden = awesomeSort.hidden = !awesome;
    discovery.hidden = awesome;
    periodNav.hidden = !trending;
    nav.forEach(anchor => markCurrent(anchor, anchor.hash === '#' + selected || (trending && anchor.hasAttribute('data-trending'))));
    Array.from(periodNav.children).forEach(anchor => markCurrent(anchor, anchor.hash === '#' + selected));
    if (awesome) return;

    const [title, hint, source] = boards[selected];
    document.getElementById('boardTitle').textContent = title;
    const description = document.getElementById('boardHint');
    description.textContent = hint;
    if (source) description.append(' ', link(source, '官方来源 ↗'));
    try {
      if (!snapshots.has(selected)) {
        showStatus('正在加载榜单…');
        snapshots.set(selected, await loadSnapshot(`data/board-${selected}.json`));
      }
      if (selected !== board) return;
      const { generated_at } = snapshots.get(selected);
      if (generated_at) description.append(` · 更新于 ${new Date(generated_at).toLocaleDateString('zh-CN')}`);
      render();
    } catch {
      if (selected === board) showStatus('榜单暂时无法加载。', source);
    }
  }

  async function readSnapshot(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const snapshot = await response.json();
    if (!Array.isArray(snapshot.items)) throw new Error('Invalid snapshot');
    return snapshot;
  }

  async function loadSnapshot(path) {
    if (['awesome.yiqiqq.com', 'roger-wang-2026.github.io'].includes(location.hostname)) {
      // A GITHUB_TOKEN push can update main without rebuilding branch-based Pages.
      const latest = 'https://raw.githubusercontent.com/roger-wang-2026/awesome-index-project/main/' + path;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        return await readSnapshot(latest, { signal: controller.signal });
      } catch {
        // The bundled snapshot is available even if the raw host is unreachable.
      } finally {
        clearTimeout(timer);
      }
    }
    return readSnapshot(path);
  }

  window.addEventListener('hashchange', () => {
    if (location.hash !== '#top') selectBoard();
  });
  search.addEventListener('input', render);
  document.querySelector('.footer-links a[href="#top"]').addEventListener('click', event => {
    event.preventDefault();
    document.body.scrollIntoView();
  });
  selectBoard();
})();
