/*
  ============================================
  侧栏交互脚本
  文件：sidebar.js
  适用终端：电脑端
  作用：侧栏折叠/展开、滚动行为；全局搜索（/search.json 索引 → 雷达区结果面板，无结果播「内容走丢 → 404」动画）
  最后修改：2026-11-11
  ============================================
*/document.addEventListener('DOMContentLoaded', function () {
  /* ===== 全局搜索：侧栏输入 → 雷达区结果面板 / 无结果 404 动画 =====
     索引 /search.json 由 hexo-generator-searchdb 在构建期生成，文章新增即生效，不写死数据 */
  var spPanel = document.getElementById('searchPanel');
  var spMask = document.getElementById('searchMask');
  var spCloseBtn = document.getElementById('searchPanelClose');
  var spList = document.getElementById('spList');
  var spEmpty = document.getElementById('spEmpty');
  var spLoading = document.getElementById('spLoading');
  var spMeta = document.getElementById('spMeta');
  var searchInput = document.getElementById('search-input');
  var searchBtn = document.getElementById('searchModalOpen');
  var searchIndex = null;
  var indexLoading = null;
  var searchTimer = 0;

  function spEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* 文章日期优先取索引里的 date 字段；URL 已去日期，仅作旧数据兜底 */
  function spDateOf(url) {
    var m = /^\/?(\d{4})\/(\d{2})\/(\d{2})\//.exec(url || '');
    return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
  }

  function spHighlight(text, terms) {
    var out = spEsc(text);
    terms.forEach(function (t) {
      if (!t) return;
      var safe = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp('(' + safe + ')', 'gi'), '<mark>$1</mark>');
    });
    return out;
  }

  function loadIndex() {
    if (searchIndex) return Promise.resolve(searchIndex);
    if (indexLoading) return indexLoading;
    indexLoading = fetch('/search.json', { cache: 'force-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('index ' + res.status);
        return res.json();
      })
      .then(function (list) {
        searchIndex = (list || []).map(function (p) {
          var plain = String(p.content || '')
            .replace(/<[^>]*>/g, ' ')
            .replace(/&[a-z#0-9]+;/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          return {
            title: p.title || '',
            url: p.url || '#',
            date: p.date || spDateOf(p.url),
            titleL: String(p.title || '').toLowerCase(),
            textL: plain.toLowerCase()
          };
        });
        indexLoading = null;
        return searchIndex;
      })
      .catch(function () {
        indexLoading = null;
        return null;
      });
    return indexLoading;
  }

  function spShowEmpty() {
    spList.innerHTML = '';
    spEmpty.hidden = false;
    spEmpty.classList.remove('is-play');
    void spEmpty.offsetWidth; /* 强制回流，重复搜索时动画能重播 */
    spEmpty.classList.add('is-play');
  }

  function spReset() {
    spList.innerHTML = '';
    spEmpty.hidden = true;
    spEmpty.classList.remove('is-play');
    spMeta.textContent = '';
    spLoading.hidden = false;
    spLoading.textContent = '输入关键词开始检索（支持空格分词）';
  }

  function spSearch(q) {
    var terms = String(q || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return;
    if (searchTimer) { window.clearTimeout(searchTimer); searchTimer = 0; }
    spList.innerHTML = '';
    spEmpty.hidden = true;
    spEmpty.classList.remove('is-play');
    spMeta.textContent = '';
    spLoading.hidden = !searchIndex;
    spLoading.textContent = '正在扫描星图索引…';
    loadIndex().then(function (idx) {
      if (!idx) {
        spLoading.hidden = false;
        spLoading.textContent = '索引加载失败，请刷新页面后重试';
        spMeta.textContent = '0 篇';
        return;
      }
      spLoading.hidden = true;
      var hits = [];
      idx.forEach(function (d) {
        var score = 0;
        for (var i = 0; i < terms.length; i++) {
          var t = terms[i];
          var ti = d.titleL.indexOf(t);
          var xi = d.textL.indexOf(t);
          if (ti < 0 && xi < 0) return; /* 少一个词就不算命中 */
          if (ti >= 0) score += 8 + (ti === 0 ? 5 : 0);
          if (xi >= 0) score += 2;
        }
        hits.push({ d: d, score: score });
      });
      hits.sort(function (a, b) {
        return b.score - a.score || (b.d.date > a.d.date ? 1 : -1);
      });
      spMeta.textContent = hits.length ? '命中 ' + hits.length + ' 篇 / 共 ' + idx.length + ' 篇' : '0 篇';
      if (!hits.length) { spShowEmpty(); return; }
      spList.innerHTML = hits.slice(0, 30).map(function (h, i) {
        return '<li class="sp-item">' +
          '<span class="sp-date">' + spEsc(h.d.date || '—') + '</span>' +
          '<a class="sp-link" href="' + spEsc(h.d.url) + '">' +
          '<span class="sp-no">' + (i + 1) + '.</span>' +
          '<span class="sp-name">' + spHighlight(h.d.title, terms) + '</span>' +
          '</a></li>';
      }).join('');
    });
  }

  /* ---------- 弹窗开合转场：百叶窗 / 电影幕布 / 淡入，三种轮换，关闭为同一效果的逆播 ---------- */
  var DOCK_FX = ['blinds', 'cinema', 'fade'];
  var dockFxIdx = 0;

  function dockFxPlay(panel, dir) {
    var fx = panel.querySelector('.dock-fx');
    if (!fx) return 320;
    if (dir === 'in') {
      panel._fxName = DOCK_FX[dockFxIdx % DOCK_FX.length];
      dockFxIdx++;
    }
    var name = panel._fxName || DOCK_FX[0];
    fx.className = 'dock-fx is-on fx-' + dir + '-' + name;
    if (panel._fxTimer) window.clearTimeout(panel._fxTimer);
    panel._fxTimer = window.setTimeout(function () {
      panel._fxTimer = 0;
      fx.className = 'dock-fx';
    }, dir === 'in' ? 760 : 640);
    // 返回关闭时要等的时间（等逆播动画铺满整块面板）
    return name === 'fade' ? 480 : 560;
  }

  /* ---------- 雷达区弹窗通用外壳：搜索 / 星语传书 / 星芒赠礼共用 ---------- */
  function mountPanel(panel) {
    var host = document.querySelector('.starmap-center') || document.querySelector('.article-panel');
    // 雷达区太矮时放不下整块面板，退化为屏幕居中浮层，避免内容被压成一小条
    // 传书/赠礼内容更高，要求更高的雷达区高度
    var need = panel.classList.contains('dock-panel') ? 640 : 460;
    if (host && host.getBoundingClientRect().height < need) host = null;
    if (host) {
      if (panel.parentNode !== host) host.appendChild(panel);
      panel.classList.add('sp-in-radar');
    } else {
      if (panel.parentNode !== document.body) document.body.appendChild(panel);
      panel.classList.remove('sp-in-radar');
    }
  }

  function openDock(panel) {
    if (!panel) return;
    if (panel._closeTimer) { window.clearTimeout(panel._closeTimer); panel._closeTimer = 0; }
    mountPanel(panel);
    panel.hidden = false;
    void panel.offsetWidth;
    panel.classList.add('is-open');
    if (panel.classList.contains('dock-panel')) dockFxPlay(panel, 'in');
  }

  function closeDock(panel) {
    if (!panel || panel.hidden) return;
    if (panel._closeTimer) { window.clearTimeout(panel._closeTimer); panel._closeTimer = 0; }
    var isDock = panel.classList.contains('dock-panel');
    var wait = 320;
    if (isDock) {
      wait = dockFxPlay(panel, 'out');
    } else {
      panel.classList.remove('is-open');
    }
    panel._closeTimer = window.setTimeout(function () {
      panel._closeTimer = 0;
      panel.classList.remove('is-open');
      panel.hidden = true;
    }, wait);
  }

  /* 面板落到雷达区（无雷达的详情页 / 独立页退化为屏幕居中） */
  function spOpen() {
    openDock(spPanel);
  }

  function spClose() {
    closeDock(spPanel);
  }

  function spSubmit() {
    if (!searchInput) return;
    var q = searchInput.value.trim();
    if (!q) { searchInput.focus(); return; }
    spOpen();
    spSearch(q);
  }

  // 搜索按钮：click → 打开面板并立刻搜当前输入值（空值则把焦点留在输入框，不弹空面板）
  if (searchBtn) {
    searchBtn.addEventListener('click', function (e) {
      e.preventDefault();
      spSubmit();
    });
  }
  if (searchInput) {
    // 输入框 keydown：只接 Enter 提交；isComposing 判掉中文输入法「回车选词」那一刻，否则选字会误触发整段搜索
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); spSubmit(); }
    });
    /* 面板已开时继续编辑就实时重搜（220ms 防抖） */
    searchInput.addEventListener('input', function () {
      if (!spPanel || spPanel.hidden) return;
      var v = searchInput.value;
      if (searchTimer) window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(function () {
        if (v.trim()) spSearch(v);
        else spReset();
      }, 220);
    });
  }
  // 两个关闭入口：面板右上 ✕ 与背后遮罩，点哪个都走同一个 spClose（关面板 + 清结果）
  if (spCloseBtn) spCloseBtn.addEventListener('click', spClose);
  if (spMask) spMask.addEventListener('click', spClose);

  // ========== 星语传书 / 星芒赠礼：同一套雷达区弹窗 ==========
  [
    ['.contact-trigger', 'contactModal'],
    ['.donate-trigger', 'donateModal']
  ].forEach(function (pair) {
    var trigger = document.querySelector(pair[0]);
    var panel = document.getElementById(pair[1]);
    if (!trigger || !panel) return;
    // 触发按钮 click：打开对应雷达区弹窗（星语传书 / 星芒赠礼共用 openDock）
    trigger.addEventListener('click', function (e) {
      e.preventDefault();
      openDock(panel);
    });
    // 面板内所有带 data-dock-close 的元素（关闭按钮、底部「知道了」之类）click → 关同一个面板
    panel.querySelectorAll('[data-dock-close]').forEach(function (el) {
      el.addEventListener('click', function () {
        closeDock(panel);
      });
    });
  });

  // ===== 带锚点直达：#contact / #donate 自动打开对应面板（首页公告里的「星语传书」走这里） =====
  function openByHash() {
    var h = (location.hash || '').replace('#', '');
    var map = { contact: 'contactModal', donate: 'donateModal', search: 'searchPanel' };
    var id = map[h];
    if (!id) return;
    var panel = document.getElementById(id);
    if (!panel) return;
    if (id === 'searchPanel') { spOpen(); return; }
    openDock(panel);
  }
  openByHash();
  window.addEventListener('hashchange', openByHash);

  // ===== ESC 一键关闭全部弹窗 =====
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      spClose();
      closeDock(document.getElementById('contactModal'));
      closeDock(document.getElementById('donateModal'));
    }
  });

  // ===== 粉丝数：由「粉丝」统计块承担关注操作，起点 1088，不落存储（刷新即还原） =====
  var fansEl = document.getElementById('fans-count');
  var fansItem = document.getElementById('fansItem');
  if (fansEl && fansItem) {
    var baseFans = parseInt(fansEl.getAttribute('data-base'), 10) || 1088;
    var fansLabel = fansItem.querySelector('.stat-label');
    var isFollowing = false;
    fansEl.textContent = baseFans;
    var toggleFollow = function () {
      isFollowing = !isFollowing;
      fansEl.textContent = baseFans + (isFollowing ? 1 : 0);
      /* 数字只闪一下，不把粉光留住 */
      fansEl.classList.remove('is-bump');
      void fansEl.offsetWidth;
      fansEl.classList.add('is-bump');
      setTimeout(function () { fansEl.classList.remove('is-bump'); }, 420);
      fansItem.classList.toggle('is-following', isFollowing);
      fansItem.setAttribute('aria-pressed', isFollowing ? 'true' : 'false');
      if (fansLabel) fansLabel.textContent = isFollowing ? '已关注' : '粉丝';
    };
    fansItem.addEventListener('click', toggleFollow);
    fansItem.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFollow(); }
    });
  }

  // ===== 关注数点击 +1（起始 66） =====
  var followEl = document.getElementById('follow-count');
  if (followEl) {
    followEl.addEventListener('click', function () {
      var current = parseInt(this.textContent);
      this.textContent = current + 1;
      this.style.transform = 'scale(1.3)';
      this.style.color = '#ff6b6b';
      setTimeout(function () {
        followEl.style.transform = 'scale(1)';
        followEl.style.color = '#00eeff';
      }, 300);
    });
  }


  // ===== 连点保护：切换途中再点侧栏菜单只认第一次 =====
  // 猛点同一条菜单会连续发起多次导航，每次导航都会重新抓一次首帧画面，
  // 叠在一起看起来就是「跳一下」。这里 400ms 内只放行第一次点击；
  // 时间戳存 sessionStorage，所以跳到新页之后紧接着的连点同样会被挡掉。
  // 2026-12-04 修正：旧版是 400ms 全局锁，点完 Redis 紧接着点 MySQL 会被吞掉。
  // 现在只比较 href —— 同一目标 400ms 内才拦，不同目标一律放行。
  (function guardRapidNav() {
    var KEY = 'sb_nav_last';
    var WIN = 400;
    function readLast() {
      try {
        var raw = sessionStorage.getItem(KEY) || '';
        var i = raw.lastIndexOf('|');
        if (i < 0) return { href: '', ts: 0 };
        return { href: raw.slice(0, i), ts: parseInt(raw.slice(i + 1), 10) || 0 };
      } catch (e) { return { href: '', ts: 0 }; }
    }
    function remember(href) {
      try { sessionStorage.setItem(KEY, href + '|' + Date.now()); } catch (e) { /* 忽略 */ }
    }
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('#sidebar a[href]') : null;
      if (!a) return;
      var href = a.getAttribute('href') || '';
      if (href.indexOf('javascript:') === 0 || href.charAt(0) === '#') return; // 弹窗类跳过
      var last = readLast();
      if (last.href === href && Date.now() - last.ts < WIN) { e.preventDefault(); return; }
      remember(href);
    }, true);
  })();

  // ===== 侧栏自己的滚动位置：换页后恢复，避免每次点菜单侧栏都跳回顶部 =====
  (function rememberSidebarScroll() {
    var sb = document.getElementById('sidebar');
    if (!sb) return;
    try {
      var saved = sessionStorage.getItem('sidebarScrollTop');
      if (saved) sb.scrollTop = parseInt(saved, 10) || 0;
    } catch (e) { /* 忽略隐私模式报错 */ }
    // scroll：rAF 节流后每帧最多写一次 sessionStorage
    var rafId = 0;
    sb.addEventListener('scroll', function () {
      if (rafId) return;
      rafId = window.requestAnimationFrame(function () {
        rafId = 0;
        try { sessionStorage.setItem('sidebarScrollTop', String(sb.scrollTop)); } catch (e) { /* 忽略 */ }
      });
    }, { passive: true });
  })();

  // ===== 站内链接预取：鼠标悬停时就把目标页拉进缓存，点下去是秒开 =====
  // 加了 6 条上限与「同一链接内移动不重算」，避免胶囊带流动时指针扫过触发一堆预取
  (function prefetchLinks() {
    var seen = {};
    var MAX = 6;
    var count = 0;
    function prefetch(raw) {
      if (!raw || raw.indexOf('javascript:') === 0 || raw.charAt(0) === '#') return;
      if (count >= MAX) return;
      var abs;
      try { abs = new URL(raw, location.href); } catch (e) { return; }
      if (abs.origin !== location.origin) return;         // 只预取本站
      if (abs.pathname === location.pathname) return;     // 当前页不用预取
      var key = abs.pathname;
      if (seen[key]) return;
      seen[key] = 1;
      count++;
      var l = document.createElement('link');
      l.rel = 'prefetch';
      l.as = 'document';
      l.href = abs.href;
      document.head.appendChild(l);
    }
    // mouseover 会冒泡，pointerenter 不会，所以用 mouseover 统一兜住
    document.addEventListener('mouseover', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      if (a.contains(e.relatedTarget)) return; // 仍在同一链接内移动
      prefetch(a.getAttribute('href'));
    }, { passive: true });
  })();

  // =========头像星空徽标：三颗小星随机闪烁=========
  // 页面里的 .orb-star 拿不到「真随机」的 CSS 动画，这里给每颗星单独写入随机周期与相位（负延迟即从周期中段起播），
  // 每次进站/刷新节奏都不一样，三颗星永不同步
  (function randomizeOrbStars() {
    var stars = document.querySelectorAll('.avatar-orb .orb-star');
    if (!stars.length) return;
    for (var i = 0; i < stars.length; i++) {
      var dur = 1.5 + Math.random() * 2.7;        // 1.50s ~ 4.20s
      var delay = -Math.random() * 3.2;           // -3.20s ~ 0s（负值 = 直接跳到周期中段）
      stars[i].style.setProperty('--tw-dur', dur.toFixed(2) + 's');
      stars[i].style.setProperty('--tw-delay', delay.toFixed(2) + 's');
    }
    var main = document.querySelector('.avatar-orb .orb-star-main');
    if (main) main.style.animationDuration = (4.2 + Math.random() * 2.4).toFixed(2) + 's';
  })();

  // =========侧边栏折叠展开逻辑=========
  const toggleBtn = document.getElementById('sidebarToggle');
  const sidebar = document.getElementById('sidebar');
  const mainContent = document.querySelector('.main-content');
  if (!toggleBtn || !sidebar || !mainContent) {
    return;
  }
  let isCollapsed = localStorage.getItem('sidebarCollapsed') === '1';
  function setUi(collapsed) {
    if (collapsed) {
      document.body.classList.add('sidebar-collapsed');
    } else {
      document.body.classList.remove('sidebar-collapsed');
    }
    localStorage.setItem('sidebarCollapsed', collapsed ? '1' : '0');
  }
  /* 折叠只是 .main-content 的 margin-left 过渡，不会触发 window resize；
     但星云 / 雷达 / 星轨都只监听 resize 重排。这里在过渡中与结束各派发一次，
     让场景按最终容器尺寸重算，避免点云挤在一侧、右侧留空。 */
  function notifySceneResize() {
    window.dispatchEvent(new Event('resize'));
    setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 320);
  }
  setUi(isCollapsed);
  // 进站若记忆为折叠，场景脚本测量时容器可能已是折叠态，兜底再重排一次
  if (isCollapsed) notifySceneResize();
  // click：折叠/展开侧栏，状态写 localStorage（下次进站保持上次选择）；
  // stopPropagation 拦住 document 上的连点保护，避免「折叠」这种非导航操作被当成换页点击
  toggleBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    isCollapsed = !isCollapsed;
    setUi(isCollapsed);
    notifySceneResize();
  });
});
