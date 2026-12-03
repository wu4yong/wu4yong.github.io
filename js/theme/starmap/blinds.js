/*
  ============================================
  统一过渡：与「雷达 hover 打开文章面板」同一套动效
  文件：themes/butterfly/source/js/theme/starmap/blinds.js（文件名沿用，避免动模板）
  参考样式：radar-view.css 里 .rain-panel 的 rain-panel-in / rain-panel-out / rain-scan
    - 进场：0.44s cubic-bezier(.2,.8,.2,1)，opacity 0 + translateX(22px) scale(.985) + blur(7px) → 归位
    - 退场：0.24s ease-in，translateX(14px) scale(.99) + blur(4px) + opacity 0
    - 扫光：一条 42% 高的青色光带自上而下扫过，1.05s
  作用：1) 区内替换（月份 / 星云标签 / 热榜 / 面板 / 行展开）走这套；
        2) 站内导航：整屏同款扫光＋压暗，扫起来就跳
  依赖：无（Web Animations API）
  最后修改：2026-12-03
  ============================================
*/
(function () {
  'use strict';
  if (window.StarryBlinds) return;

  var OUT_MS = 340;    /* 退场（原 240，放慢） */
  var IN_MS = 720;     /* 进场（原 440，放慢） */
  var SCAN_MS = 1500;  /* 扫光（原 1050，放慢） */
  var IN_EASE = 'cubic-bezier(.2, .8, .2, 1)';

  function cancelAll(el) {
    if (el && el.getAnimations) {
      el.getAnimations().forEach(function (a) { try { a.cancel(); } catch (e) {} });
    }
  }

  function clearFx(el) {
    cancelAll(el);
    el.style.opacity = '';
    el.style.transform = '';
    el.style.filter = '';
    el.style.willChange = '';
    el.style.transformOrigin = '';
  }

  function outFrames() {
    return [
      { opacity: 1, transform: 'none', filter: 'none' },
      { opacity: 0, transform: 'translateX(14px) scale(.99)', filter: 'blur(4px)' }
    ];
  }

  function inFrames() {
    return [
      { opacity: 0, transform: 'translateX(22px) scale(.985)', filter: 'blur(7px)' },
      { opacity: 1, transform: 'none', filter: 'none' }
    ];
  }

  /* 自上而下的加载光带（rain-scan 同款） */
  function scan(parent, left, top, width, height, z) {
    var box = document.createElement('div');
    box.setAttribute('data-swap-scan', '1');
    box.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden;border-radius:13px;' +
      'left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height + 'px;z-index:' + (z || 69);
    var band = document.createElement('div');
    band.style.cssText = 'position:absolute;left:0;right:0;height:42%;top:-45%;pointer-events:none;' +
      'background:linear-gradient(180deg,rgba(56,189,248,0) 0%,rgba(56,189,248,0.10) 42%,rgba(140,230,255,0.30) 88%,rgba(56,189,248,0) 100%)';
    box.appendChild(band);
    parent.appendChild(box);
    if (band.animate) {
      band.animate(
        [
          { top: '-45%', opacity: 0 },
          { opacity: 1, offset: 0.18 },
          { top: '108%', opacity: 0 }
        ],
        { duration: SCAN_MS, easing: 'cubic-bezier(.3, .6, .4, 1)', fill: 'both' }
      );
    }
    window.setTimeout(function () {
      if (box.parentNode) box.parentNode.removeChild(box);
    }, SCAN_MS + 60);
    return box;
  }

  function sweepOldScans() {
    Array.prototype.slice.call(document.querySelectorAll('[data-swap-scan]')).forEach(function (b) {
      if (b.parentNode) b.parentNode.removeChild(b);
    });
  }

  /* 整块替换：退场 → 换内容 → 进场＋扫光 */
  function swap(el, apply, done) {
    if (!el) { if (apply) apply(); return; }
    if (el._swapTimer) { window.clearTimeout(el._swapTimer); el._swapTimer = 0; }
    clearFx(el);

    el.style.willChange = 'opacity, transform, filter';
    el.style.transformOrigin = 'center center';
    if (el.animate) {
      el.animate(outFrames(), { duration: OUT_MS, easing: 'ease-in', fill: 'forwards' });
    } else {
      el.style.transition = 'opacity ' + OUT_MS + 'ms ease-in';
      el.style.opacity = '0';
    }

    el._swapTimer = window.setTimeout(function () {
      el._swapTimer = 0;
      try {
        if (apply) apply();
      } finally {
        cancelAll(el);
        sweepOldScans();
        el.style.opacity = '0';
        el.style.transform = 'translateX(22px) scale(.985)';
        el.style.filter = 'blur(7px)';
        void el.offsetHeight;

        if (el.animate) {
          el.animate(inFrames(), { duration: IN_MS, easing: IN_EASE, fill: 'forwards' });
        } else {
          el.style.transition = 'opacity ' + IN_MS + 'ms ease-out, transform ' + IN_MS + 'ms ease-out';
          el.style.opacity = '1';
          el.style.transform = 'none';
        }

        var parent = el.parentNode || document.body;
        if (window.getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
        var er = el.getBoundingClientRect();
        var pr = parent.getBoundingClientRect();
        scan(parent, er.left - pr.left + parent.scrollLeft, er.top - pr.top + parent.scrollTop, er.width, er.height, 69);

        window.setTimeout(function () {
          clearFx(el);
          if (done) done();
        }, IN_MS + 20);
      }
    }, OUT_MS);
  }

  /* 内容已就位，只播进场＋扫光（就地插入的列表用） */
  function reveal(el, done) {
    if (!el) return;
    sweepOldScans();
    el.style.opacity = '0';
    el.style.transform = 'translateX(22px) scale(.985)';
    el.style.filter = 'blur(7px)';
    void el.offsetHeight;
    if (el.animate) {
      el.animate(inFrames(), { duration: IN_MS, easing: IN_EASE, fill: 'forwards' });
    } else {
      el.style.transition = 'opacity ' + IN_MS + 'ms ease-out, transform ' + IN_MS + 'ms ease-out, filter ' + IN_MS + 'ms ease-out';
      el.style.opacity = '1';
      el.style.transform = 'none';
      el.style.filter = 'none';
    }

    var parent = el.parentNode || document.body;
    if (window.getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    var er = el.getBoundingClientRect();
    var pr = parent.getBoundingClientRect();
    scan(parent, er.left - pr.left + parent.scrollLeft, er.top - pr.top + parent.scrollTop, er.width, er.height, 69);

    window.setTimeout(function () {
      clearFx(el);
      if (done) done();
    }, IN_MS + 20);
  }

  /* ---------- 通用清单面板：给没有 tags-cloud.js 的页面（如 /archives/）
       也能把「年鉴月份 / 标签 / 热榜」的文章清单铺进左栏矩阵，
       进场沿用 reveal / swap，与雷达面板完全一致 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function paintPanel(wrap, opt) {
    var items = opt.items || [];
    wrap.classList.remove('is-out');
    wrap.innerHTML =
      '<div class="rain-head">' +
        '<div class="rain-title-wrap">' +
          '<span class="rain-dot"></span>' +
          '<span class="rain-title">' + esc(opt.title) + '</span>' +
          '<span class="rain-count">' + items.length + ' 篇</span>' +
        '</div>' +
        '<button type="button" class="rain-back"><span>←</span> ' + esc(opt.backText || '返回索引矩阵') + '</button>' +
      '</div>' +
      '<div class="rain-list"></div>' +
      '<div class="rain-scan"></div>';

    var list = wrap.querySelector('.rain-list');
    if (!items.length) {
      list.innerHTML = '<div class="rain-empty">这个节点上没有可降落的内容</div>';
      return;
    }
    items.forEach(function (it, i) {
      var a = document.createElement('a');
      a.className = 'rain-item is-compact';
      a.href = it.url;
      a.style.animationDelay = 40 + Math.min(560, i * 22) + 'ms';
      a.innerHTML = '<span class="rain-name">' + esc(it.title) + '</span>' +
                    '<span class="rain-date">' + esc(it.date) + '</span>';
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        if (window.StarmapReader) window.StarmapReader.open({ url: it.url, title: it.title || '', meta: it.date || '' });
        else location.href = it.url;
      });
      list.appendChild(a);
    });
  }

  function closeList(host, wrap) {
    if (!wrap) return;
    wrap.classList.add('is-out');
    window.setTimeout(function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      if (host) host.classList.remove('is-rained');
    }, 280);
  }

  function openList(opt) {
    var host = (opt && opt.host) ||
      document.querySelector('.starmap-panel.left-panel') ||
      document.querySelector('.left-panel');
    if (!host || !opt || !opt.title) return false;

    var old = host.querySelector('.rain-panel');
    host.classList.add('is-rained');

    if (old) {
      /* 已经开着：走一遍退场 → 换内容 → 进场，和标签切换同手感 */
      swap(old, function () { paintPanel(old, opt); });
      return true;
    }

    var wrap = document.createElement('div');
    wrap.className = 'rain-panel is-compact';
    paintPanel(wrap, opt);
    host.appendChild(wrap);
    /* 返回按钮走事件委托：swap 重绘 innerHTML 后依然有效 */
    wrap.addEventListener('click', function (e) {
      var back = e.target && e.target.closest ? e.target.closest('.rain-back') : null;
      if (!back || !wrap.contains(back)) return;
      e.preventDefault();
      e.stopPropagation();
      closeList(host, wrap);
    });
    reveal(wrap);
    return true;
  }

  /* ---------- 站内导航：2026-12-03 按要求去掉过渡，直接跳 ---------- */
  function navTo(url) {
    if (url) location.href = url;
  }

  window.StarryBlinds = { reveal: reveal, swap: swap, navTo: navTo, openList: openList };
})();
