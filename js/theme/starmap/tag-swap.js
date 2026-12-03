/*
  ============================================
  标签 → 矩阵区整块替换
  文件：themes/butterfly/source/js/theme/starmap/tag-swap.js
  作用：点侧栏「星芒热榜 / 星云标签」时，不跳页也不弹小窗，直接把当前页的
        坐标矩阵区整块换成该标签的文章清单；该页没有矩阵区时退回 /tags/#标签。
  依赖：scripts/tag-index.js 生成的 /tag-index.json；页面里带 data-tag-swap 的容器
  最后修改：2026-12-03
  ============================================
*/
(function () {
  'use strict';
  /* 侧栏与页面可能各绑一次点击，重复加载直接退出 */
  if (window.StarmapTagSwap) return;

  var cache = null;
  var currentName = '';
  var loading = false;
  var waiting = [];

  function load(cb) {
    if (cache) { cb(cache); return; }
    waiting.push(cb);
    if (loading) return;
    loading = true;
    fetch('/tag-index.json', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (json) {
        cache = json || {};
        loading = false;
        waiting.splice(0).forEach(function (fn) { fn(cache); });
      })
      .catch(function () {
        cache = {};
        loading = false;
        waiting.splice(0).forEach(function (fn) { fn(cache); });
      });
  }

  function host() {
    var el = document.querySelector('[data-tag-swap]');
    if (!el) return null;
    /* 已经被阅读态等场景隐藏时不再顶替 */
    return el;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* 月度归档页（/archives/2026/05/）被替换的是「该月文章列表」，
     按钮文案跟着改成「返回月份列表」，其它页面仍是「返回矩阵」 */
  function backLabel() {
    return /^\/archives\/\d{4}\/\d{2}\/?$/.test(location.pathname) ? '返回月份列表' : '返回矩阵';
  }

  function render(el, name, list) {
    if (!el.dataset.swapOrigin) el.dataset.swapOrigin = el.innerHTML;
    var html = '';
    html += '<div class="tagswap-head">';
    html += '<span class="tagswap-name">标签 · ' + esc(name) + '</span>';
    html += '<span class="tagswap-count">' + list.length + ' 篇</span>';
    html += '<button type="button" class="tagswap-reset">' + backLabel() + '</button>';
    html += '</div>';
    html += '<div class="tagswap-list">';
    list.forEach(function (p) {
      html += '<a class="tagswap-item" href="' + esc(p.u) + '">';
      html += '<span class="tagswap-dot"></span>';
      html += '<span class="tagswap-title">' + esc(p.t) + '</span>';
      html += '<span class="tagswap-date">' + esc(p.d) + '</span>';
      html += '</a>';
    });
    html += '</div>';
    var apply = function () {
      el.innerHTML = html;
      el.classList.add('is-tagswap');
      el.scrollTop = 0;
    };
    if (window.StarryBlinds) window.StarryBlinds.swap(el, apply);
    else apply();
  }

  function reset(el) {
    if (!el || !el.dataset.swapOrigin) return;
    var html = el.dataset.swapOrigin;
    var apply = function () {
      el.innerHTML = html;
      delete el.dataset.swapOrigin;
      el.classList.remove('is-tagswap');
      /* 恢复后矩阵行的事件监听已经随 DOM 重建丢失，通知页面重新绑定 */
      document.dispatchEvent(new CustomEvent('starmap:tagswap-reset'));
    };
    if (window.StarryBlinds) window.StarryBlinds.swap(el, apply);
    else apply();
  }

  var lastOpen = { name: '', at: 0 };

  function open(name) {
    var el = host();
    if (!el || !name) return false;
    /* 同一标签在 400ms 内被两个监听器各调一次，只认第一次，否则会叠两层过渡 */
    var now = Date.now();
    if (name === lastOpen.name && now - lastOpen.at < 400) return true;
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
        /* 没有清单：按站点 404 处理 */
        location.href = '/404.html';
        return;
      }
      render(el, name, list);
      currentName = name;
    });
    return true;
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var resetBtn = t.closest('.tagswap-reset');
    if (resetBtn) {
      e.preventDefault();
      reset(resetBtn.closest('[data-tag-swap]'));
      return;
    }

    /* 清单里的文章行：走页内阅读器（保留原来的过渡动画），不再整页跳转 */
    var item = t.closest('.tagswap-item');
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
          meta: 'TAGGED · ' + (currentName || '') + (dateEl ? ' · ' + dateEl.textContent.trim() : '')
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
    if (!host()) return; /* 没有矩阵区就交给原链接跳 /tags/#标签 */
    e.preventDefault();
    open(name);
  });

  /* 点击时才开始 fetch 会让百叶窗晚 100ms 以上才开始，看起来像「没有过渡」。
     页面有矩阵区就预取标签清单，点下去直接播动画。 */
  if (host()) load(function () {});

  window.StarmapTagSwap = { open: open, load: load };
})();
