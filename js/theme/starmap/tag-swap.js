/*
  ============================================
  标签 → 右栏数据流切换
  文件：themes/butterfly/source/js/theme/starmap/tag-swap.js
  作用：点侧栏「星芒热榜 / 星云标签」时，不跳页也不弹小窗，把右侧数据流卡片
        换成该标签的文章清单；左栏坐标矩阵从此只读，不再被整块替换。
        头部（标题 / 计数 / 返回）单独更新，内容区只换列表，布局高度恒定。
  依赖：scripts/cat-index.js 生成的 /cat-index.json（按二级技术分类索引）；页面里带 data-tag-swap 的容器
  最后修改：2026-12-04
  ============================================
*/
(function () {
  'use strict';
  /* 侧栏与页面可能各绑一次点击，重复加载直接退出 */
  if (window.StarmapTagSwap) return;

  var cache = null;
  var currentName = '';
  var currentMeta = '';
  var loading = false;
  var waiting = [];

  function load(cb) {
    if (cache) { cb(cache); return; }
    waiting.push(cb);
    if (loading) return;
    loading = true;
    /* 请求万一挂住（预览服务在重建、网络抖动），不能让 loading 永久为 true：
       否则之后每次点标签都只往 waiting 里排队，页面表现为「点什么都没反应」 */
    var settled = false;
    var timer = window.setTimeout(function () {
      if (settled) return;
      settled = true;
      loading = false;
      /* 不写 cache，下次点击还能重试 */
      waiting.splice(0).forEach(function (fn) { fn({}); });
    }, 5000);
    fetch('/cat-index.json', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (json) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        cache = json || {};
        loading = false;
        waiting.splice(0).forEach(function (fn) { fn(cache); });
      })
      .catch(function () {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        cache = {};
        loading = false;
        waiting.splice(0).forEach(function (fn) { fn(cache); });
      });
  }

  function host() {
    return document.querySelector('[data-tag-swap]');
  }

  /* 右栏头部三件套：标题 / 计数 / 返回。切换只改文案，不动结构 */
  function parts() {
    return {
      title: document.getElementById('feedTitle'),
      count: document.getElementById('feedCount'),
      back: document.getElementById('feedBack')
    };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* 展示名：分类 slug / 标签名统一成正式写法（js → JavaScript、面试 → Interview），
     映射表由 scripts/display-name.js 注入到 window.STAR_DISPLAY */
  function disp(name) {
    var m = window.STAR_DISPLAY || {};
    if (m[name]) return m[name];
    var low = String(name || '').toLowerCase();
    var keys = Object.keys(m);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === low) return m[keys[i]];
    }
    return name;
  }

  function render(el, title, list) {
    /* 首次切换前把「上一视图」的内容与头部文案存下来：返回时原样还原，
       所以从热榜点进标签、再返回，回到的是热榜而不是默认的最近更新 */
    if (!el.dataset.swapOrigin) {
      el.dataset.swapOrigin = el.innerHTML;
      var prev = parts();
      el.dataset.prevTitle = prev.title ? prev.title.textContent : '';
      el.dataset.prevCount = prev.count ? prev.count.textContent : '';
      el.dataset.prevBack = prev.back && !prev.back.hidden ? '1' : '';
    }
    var p = parts();
    if (p.title) p.title.textContent = title;
    if (p.count) p.count.textContent = list.length + ' 篇';
    if (p.back) p.back.hidden = false;
    currentMeta = title;

    var html = '<div class="feed-list">';
    list.forEach(function (post) {
      html += '<a class="feed-item" data-swap-item="1" href="' + esc(post.u) + '">';
      html += '<span class="feed-dot"></span>';
      html += '<span class="feed-item-title tagswap-title">' + esc(post.s || post.t) + '</span>';
      html += '<span class="feed-item-date tagswap-date">' + esc(post.d) + '</span>';
      html += '</a>';
    });
    html += '</div>';
    var apply = function () {
      el.innerHTML = html;
      el.classList.add('is-tagswap');
      el.scrollTop = 0;
      /* 结果铺到视口底部为止：够高就全显示，不够才在栏内滚动，绝不撑破右栏被裁掉 */
      var top = el.getBoundingClientRect().top;
      var avail = window.innerHeight - top - 26;
      el.style.maxHeight = (avail > 240 ? avail : 240) + 'px';
      el.style.overflowY = 'auto';
    };
    if (window.StarryBlinds) window.StarryBlinds.swap(el, apply);
    else apply();
  }

  function reset(el) {
    if (!el || !el.dataset.swapOrigin) return;
    var html = el.dataset.swapOrigin;
    var p = parts();
    var apply = function () {
      el.innerHTML = html;
      delete el.dataset.swapOrigin;
      el.classList.remove('is-tagswap');
      el.scrollTop = 0;
      el.style.maxHeight = '';
      el.style.overflowY = '';
      currentName = '';
      if (p.title && el.dataset.prevTitle) p.title.textContent = el.dataset.prevTitle;
      if (p.count && el.dataset.prevCount) p.count.textContent = el.dataset.prevCount;
      if (p.back) p.back.hidden = !el.dataset.prevBack;
      delete el.dataset.prevTitle;
      delete el.dataset.prevCount;
      delete el.dataset.prevBack;
      /* 默认列表是模板渲染的，不需要重挂事件；保留事件兼容旧页面 */
      document.dispatchEvent(new CustomEvent('starmap:tagswap-reset'));
    };
    if (window.StarryBlinds) window.StarryBlinds.swap(el, apply);
    else apply();
  }

  var lastOpen = { name: '', at: 0 };

  /* done(ok)：清单铺开后回报，调用方据此决定「打开了」还是「该换条路」 */
  function open(name, done) {
    var el = host();
    if (!el || !name) { if (done) done(false); return false; }
    /* 同一标签在 400ms 内被两个监听器各调一次，只认第一次，否则会叠两层过渡 */
    var now = Date.now();
    if (name === lastOpen.name && now - lastOpen.at < 400) { if (done) done(true); return true; }
    lastOpen = { name: name, at: now };
    load(function (map) {
      var list = map[name] || [];
      /* 大小写/空格差异兜底 */
      if (!list.length) {
        var norm = function (s) { return String(s).toLowerCase().replace(/[\s\-_]/g, ''); };
        Object.keys(map).forEach(function (k) {
          if (list.length) return;
          if (norm(k) === norm(name)) list = map[k];
        });
      }
      if (!list.length) {
        /* 没有清单：保持原样，不把用户甩去 404 —— 调用方多半还有别的话要说 */
        if (done) done(false);
        return;
      }
      render(el, '技术 · ' + disp(name), list);
      currentName = name;
      if (done) done(true);
    });
    return true;
  }

  /* 任意清单铺到右栏（侧栏终端搜索用）：标题自定义，条目点击仍走页内阅读器 */
  function openList(title, list) {
    var el = host();
    if (!el || !title || !list || !list.length) return false;
    render(el, title, list);
    currentName = title;
    return true;
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var resetBtn = t.closest('#feedBack');
    if (resetBtn) {
      e.preventDefault();
      reset(host());
      return;
    }

    /* 清单里的文章行：走页内阅读器（保留原来的过渡动画），不再整页跳转 */
    var item = t.closest('[data-swap-item]');
    if (item) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      var url = item.getAttribute('href') || '';
      var titleEl = item.querySelector('.tagswap-title');
      var dateEl = item.querySelector('.tagswap-date');
      if (window.StarmapReader && url) {
        window.StarmapReader.open({
          url: url,
          title: titleEl ? titleEl.textContent.trim() : '',
          meta: (currentMeta || 'TAGGED · ' + (currentName || '')) + (dateEl ? ' · ' + dateEl.textContent.trim() : '')
        });
      } else if (url) {
        location.href = url;
      }
      return;
    }

    var a = t.closest('.tag-link, .tag-lexicon-row');
    if (!a) return;
    /* 标签名：优先 data-tag，其次链接 hash（/tags/#名字），最后用文本 */
    var name = a.dataset ? (a.dataset.tag || '') : '';
    if (!name) {
      var href = a.getAttribute('href') || '';
      var h = href.indexOf('#') >= 0 ? href.slice(href.indexOf('#') + 1) : '';
      if (h) { try { name = decodeURIComponent(h); } catch (err) { name = h; } }
    }
    if (!name) name = (a.textContent || '').trim();
    if (!name) return;
    if (!host()) return; /* 没有数据流容器就交给原链接跳 /tags/#标签 */
    e.preventDefault();
    open(name);
  });

  /* 点击时才开始 fetch 会让百叶窗晚 100ms 以上才开始，看起来像「没有过渡」。
     页面有数据流容器就预取标签清单，点下去直接播动画。 */
  if (host()) load(function () {});

  window.StarmapTagSwap = {
    open: open,
    load: load,
    openList: openList,
    /* 右栏是否正停在某个标签的清单上（矩阵要展开时用来判断是否需要退回默认视图） */
    isTagView: function () { var el = host(); return !!(el && el.dataset.swapOrigin); },
    reset: function () { reset(host()); }
  };
})();
