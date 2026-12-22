/* ============================================
   星图控制台动态层脚本
   文件：source/js/theme/starmap-live.js
   适用终端：电脑端（星图手记 / 星迹索引 / 秘境主人）
   作用：按页面已有文章数据动态生成雷达标题星群、K 线频谱、
        滚动日志、轨道带小星星，并按访问次数重排侧栏星芒热榜
   依赖：source/css/theme/starmap-live.css、_components/InplaceReader.njk
   最后修改：2026-11-11
   ============================================ */
(function () {
  'use strict';

  var PALETTE = ['#00eeff', '#8f7dff', '#ffd166', '#ff6fae', '#5dffa8', '#ff9d5c', '#7fd6ff'];
  var SHAPES = ['star', 'planet', 'orbit', 'sparkle', 'diamond', 'hex'];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* 去掉文章标题里的「一、」「十二、」「１、」这类序号前缀，只渲染标题本体 */
  function stripPrefix(t) {
    if (!t) return '';
    return t
      .replace(/^[\s　]*[一二三四五六七八九十百零〇两]+[\s　]*[、.．·:：)）][\s　]*/, '')
      .replace(/^[\s　]*\d+[\s　]*[、.．·:：)）][\s　]*/, '')
      .replace(/^[\s　]*[（(][\s　]*[一二三四五六七八九十百零〇两\d]+[\s　]*[)）][\s　]*/, '')
      .trim();
  }

  /* ---------- 采集页面数据：坐标矩阵里已有的文章 ---------- */
  function collectPosts() {
    var out = [];
    var seen = {};
    /* data-title 已从坐标行上摘掉（省 HTML 体积）：标题回落到行内 <a> 的文本。
       选择器改为按容器类名取，覆盖归档坐标行 / 子菜单 / 索引页数据流 / 星屿乐园列表 */
    document.querySelectorAll('.coord-item[data-url], .coord-child[data-url], .feed-item[data-url], .fun-post[data-url]').forEach(function (el) {
      var u = el.dataset.url;
      var t = el.dataset.title || (el.querySelector('a') ? el.querySelector('a').textContent.trim() : '');
      if (!t || !u || seen[u]) return;
      seen[u] = 1;
      out.push({ title: t, url: u, date: el.dataset.date || '' });
    });

    /* 秘境主人这类没有文章清单的页面，退化为用页面里的坐标行标题 */
    if (!out.length) {
      document.querySelectorAll('.coord-item').forEach(function (el) {
        var text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) out.push({ title: text.slice(0, 24), url: '', date: '' });
      });
    }
    if (!out.length) out.push({ title: '星图待索引', url: '', date: '' });
    return out;
  }

  /* ---------- 1. 雷达区：随机标题星群 ---------- */
  function buildRadarTitles(posts) {
    var radar = document.getElementById('radarView') || document.querySelector('.radar-view');
    if (!radar || !posts.length) return;

    var layer = radar.querySelector('.radar-titles');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'radar-titles';
      radar.appendChild(layer);
    } else {
      layer.innerHTML = '';
    }

    var total = Math.min(30, Math.max(14, Math.round(posts.length / 6)));
    var gold = Math.PI * (3 - Math.sqrt(5));

    for (var i = 0; i < total; i++) {
      var item = posts[Math.floor(Math.random() * posts.length)];
      var color = pick(PALETTE);
      var shape = pick(SHAPES);

      var ring = i < total / 2 ? 1 : 2;
      var radiusPct = ring === 1 ? rnd(0.42, 0.66) : rnd(0.7, 0.94);
      var angle = i * gold + rnd(-0.08, 0.08);

      var node = document.createElement('div');
      node.className = 'rt-node';
      node.style.left = (50 + Math.cos(angle) * radiusPct * 46) + '%';
      node.style.top = (50 + Math.sin(angle) * radiusPct * 46) + '%';
      node.style.setProperty('--rt-c', color);
      node.style.animationDuration = rnd(5.5, 11).toFixed(2) + 's';
      node.style.animationDelay = (-rnd(0, 6)).toFixed(2) + 's';
      node.title = item.title + (item.date ? ' · ' + item.date : '');
      /* 把来源文章信息挂到节点上：radar-core.js 靠它把星点吸附到对应轨道 / 标签 */
      node.setAttribute('data-url', item.url || '');
      node.setAttribute('data-date', item.date || '');

      var glyph = document.createElement('span');
      glyph.className = 'rt-shape rt-shape-' + shape;

      var label = document.createElement('span');
      label.className = 'rt-label';
      var shown = stripPrefix(item.title);
      label.textContent = shown.length > 9 ? shown.slice(0, 9) + '…' : shown;

      node.appendChild(glyph);
      node.appendChild(label);
      layer.appendChild(node);

      (function (data) {
        // click：雷达图上的文章标题点一下 → 调 StarmapReader 就地打开正文（不跳页）。
        // 只认左键；stopPropagation 是为了拦住外层雷达容器的点击，避免弹出别的面板
        node.addEventListener('click', function (e) {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          if (data.url && window.StarmapReader) {
            window.StarmapReader.open({
              url: data.url,
              title: data.title,
              meta: data.date ? ('ARCHIVED ' + data.date) : ''
            });
          }
        });
      })(item);
    }
  }

  /* ---------- 2. 星图频谱：K 线图 + 标题随烛滚动 ---------- */
  function buildKline(posts) {
    var box = document.querySelector('.spectrum-box');
    if (!box) return;
    box.innerHTML = '';

    var sample = posts.slice();
    if (sample.length > 22) {
      sample = [];
      var step = posts.length / 22;
      for (var s = 0; s < 22; s++) sample.push(posts[Math.floor(s * step)]);
    }
    if (!sample.length) {
      sample = [{ title: '星图待索引', date: '' }];
    }

    var track = document.createElement('div');
    track.className = 'kline-track';
    track.style.animationDuration = Math.max(26, sample.length * 1.7).toFixed(1) + 's';

    var price = 50;
    function buildRun() {
      sample.forEach(function (p, idx) {
        var open = price;
        price = Math.max(8, Math.min(94, price + rnd(-16, 16)));
        var close = price;
        var up = close >= open;
        var top = Math.min(open, close);
        var bodyH = Math.max(3, Math.abs(close - open));
        var wickTop = Math.max(2, top - rnd(2, 8));
        var wickH = Math.min(96 - wickTop, bodyH + rnd(4, 14));

        /* 标题沉到底部，K 线主体在区域正中上下居中，整体按区域高度等比放大 */
        var boxH = box.clientHeight || 108;
        var titleSpace = 22;                       /* 底部标题占位 */
        var padTop = 8;
        var area = Math.max(30, boxH - padTop - titleSpace);
        var bodyPx = Math.max(10, Math.round(area * (0.42 + (bodyH / 100) * 0.40)));
        var centerY = titleSpace + area / 2;       /* 距区域底部的中心线 */
        var bodyBottom = Math.max(0, Math.round(centerY - bodyPx / 2));
        var wickPx = Math.max(bodyPx + 6, Math.round(area * (0.55 + (wickH / 100) * 0.35)));
        var wickBottom = Math.max(0, Math.round(centerY - wickPx / 2));

        var item = document.createElement('div');
        item.className = 'kline-item';

        var label = document.createElement('span');
        label.className = 'kline-title';
        var shown = stripPrefix(p.title);
        label.textContent = shown.length > 6 ? shown.slice(0, 6) : shown;
        label.title = p.title;

        var wick = document.createElement('span');
        wick.className = 'kline-wick';
        wick.style.bottom = wickBottom + 'px';
        wick.style.height = wickPx + 'px';

        var body = document.createElement('span');
        body.className = 'kline-body ' + (up ? 'up' : 'down');
        body.style.height = bodyPx + 'px';
        body.style.marginBottom = bodyBottom + 'px';

        item.appendChild(label);
        item.appendChild(wick);
        item.appendChild(body);
        track.appendChild(item);
      });
    }

    buildRun();
    buildRun(); /* 复制一份，配合 translateX(-50%) 无缝循环 */

    box.appendChild(track);

    // mouseenter / mouseleave：鼠标进入频谱区就暂停自动滚动（.is-paused 由 CSS 停掉 animation），
    // 移出即恢复——否则用户想看清某根蜡烛时内容一直在走
    box.addEventListener('mouseenter', function () { box.classList.add('is-paused'); });
    box.addEventListener('mouseleave', function () { box.classList.remove('is-paused'); });
  }

  /* ---------- 3. 信息日志：向下生长，顶部淡出 ----------
     不再用 translateY 无限循环（插入真实操作时内容高度一变就跳一下）。
     现在整块就是一个可滚动列：定时把队首那一条复制一份接到队尾，
     并平滑滚到底，视觉上就是「上面的往下走、下面不断接上」；
     用户操作日志直接追加到队尾并平滑滚底，不会出现断层。 */
  function buildLog(posts) {
    var list = document.querySelector('.log-list');
    if (!list) return;

    var seeds = Array.prototype.slice.call(list.querySelectorAll('.log-item'));
    if (!seeds.length) return;

    var scroller = document.createElement('div');
    scroller.className = 'log-scroller';
    list.innerHTML = '';
    list.appendChild(scroller);

    seeds.forEach(function (el) { scroller.appendChild(el); });

    var box = list.closest('.log-box');
    if (box) {
      box.addEventListener('mouseenter', function () { box.classList.add('is-hovering'); });
      box.addEventListener('mouseleave', function () { box.classList.remove('is-hovering'); });
    }

    function p(n) { return n < 10 ? '0' + n : '' + n; }

    /* 单行打时间戳：行尾写成 HH:mm:ss，完整时间留在 title 与 dataset */
    function stampRow(row, offsetSec) {
      if (!row) return;
      var d = new Date(Date.now() - (offsetSec || 0) * 1000);
      var full = d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) +
        ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
      var short = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
      row.dataset.ts = full;
      var t = row.querySelector('.log-time');
      if (t) { t.textContent = short; t.title = full; t.dataset.full = full; }
      var dateEl = row.querySelector('.log-date');
      if (dateEl) { dateEl.textContent = short; dateEl.title = full; }
    }

    var all = scroller.querySelectorAll('.log-item');
    Array.prototype.forEach.call(all, function (row, i) { stampRow(row, i * 4); });

    /* 底部跟着最新一条走；用户悬停时暂停，方便读 */
    function toBottom(smooth) {
      if (box && box.classList.contains('is-hovering')) return;
      if (smooth && scroller.scrollTo) {
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      } else {
        scroller.scrollTop = scroller.scrollHeight;
      }
    }
    toBottom(false);

    var cursor = 0;

    /* 级别配比：正常 70% / 警告 20% / 严重 10%
       模板里只备了 normal 与少量 warn，fatal 无种子，这里按级别补文案池。 */
    var pools = { normal: [], warn: [], fatal: [] };
    seeds.forEach(function (el) {
      var lv = el.classList.contains('log-item-fatal') ? 'fatal'
        : el.classList.contains('log-item-warn') ? 'warn' : 'normal';
      pools[lv].push(el);
    });
    var LV_TAG = { normal: 'NORMAL', warn: 'WARN', fatal: 'FATAL' };
    var LV_TEXT = {
      warn: ['检测到时间轴断点', '时间锚点漂移 0.3s', '缓存占用偏高', '链路重试一次', '节点延迟波动'],
      fatal: ['索引偏移超限冻结', '归档写入失败', '时间轴校验不通过']
    };
    function pickLevel() {
      var r = Math.random();
      return r < 0.7 ? 'normal' : r < 0.9 ? 'warn' : 'fatal';
    }
    function makeRow(lv, idx) {
      var src;
      if (lv === 'normal' && typeof idx === 'number') {
        src = seeds[idx % seeds.length];
      } else {
        var pool = pools[lv].length ? pools[lv] : (pools.normal.length ? pools.normal : seeds);
        src = pool[Math.floor(Math.random() * pool.length)];
      }
      var row = src.cloneNode(true);
      row.classList.remove('is-fresh', 'log-item-normal', 'log-item-warn', 'log-item-fatal');
      row.classList.add('log-item', 'log-item-' + lv);
      var tag = row.querySelector('.log-tag');
      if (tag) tag.textContent = LV_TAG[lv];
      var text = row.querySelector('.log-text');
      if (text && lv !== 'normal') {
        var list = LV_TEXT[lv];
        text.textContent = list[Math.floor(Math.random() * list.length)];
      }
      return row;
    }

    var timer = setInterval(function () {
      if (box && box.classList.contains('is-hovering')) return;
      if (document.hidden) return;
      cursor++;
      var clone = makeRow(pickLevel());
      clone.classList.remove('is-fresh');
      stampRow(clone, 0);
      scroller.appendChild(clone);
      /* 太长就丢最上面那一条，队列长度恒定 */
      if (scroller.children.length > 42) scroller.removeChild(scroller.firstElementChild);
      toBottom(true);
    }, 2600);

    /* 首屏也按 7:2:1 上色，一进来就能看到三级 */
    var seq0 = ['normal', 'normal', 'normal', 'warn', 'normal', 'normal', 'fatal',
      'normal', 'normal', 'warn', 'normal', 'normal', 'normal', 'warn', 'normal', 'fatal'];
    scroller.innerHTML = '';
    seq0.forEach(function (lv, i) {
      var row = makeRow(lv, i);
      stampRow(row, (seq0.length - i) * 4);
      scroller.appendChild(row);
    });
    toBottom(false);

    window.addEventListener('pagehide', function () { clearInterval(timer); });

    /* 暴露给 radar-core：真实操作直接接在队尾 */
    window.StarmapLogAppend = function (row) {
      if (!row) return;
      row.classList.add('is-fresh');
      scroller.appendChild(row);
      if (scroller.children.length > 42) scroller.removeChild(scroller.firstElementChild);
      if (box) box.classList.remove('is-hovering');
      toBottom(true);
    };
  }

  /* ---------- 4. 轨道数据带：小圆球改小星星 + 按篇数比例标注标题 ---------- */
  function buildOrbital(posts) {
    var track = document.querySelector('.orbital-track');
    if (!track) return;

    track.querySelectorAll('.orbital-star').forEach(function (el) { el.remove(); });

    var rails = [20, 40, 60, 80];
    var count = Math.min(20, Math.max(10, Math.round(posts.length / 7)));
    var hasPos = window.getComputedStyle(track).position;
    if (hasPos === 'static') track.style.position = 'relative';

    for (var i = 0; i < count; i++) {
      var item = posts[Math.floor(Math.random() * posts.length)];
      var rail = rails[i % rails.length];
      var dur = rnd(20, 34);
      var color = pick(PALETTE);

      var star = document.createElement('div');
      star.className = 'orbital-star';
      star.style.top = rail + '%';
      star.style.animationDuration = dur.toFixed(1) + 's';
      star.style.animationDelay = (-rnd(0, dur)).toFixed(1) + 's';
      star.style.setProperty('--os-c', color);

      var shape = document.createElement('span');
      shape.className = 'orbital-star-shape';

      var label = document.createElement('span');
      label.className = 'orbital-star-label';
      var shown = stripPrefix(item.title);
      label.textContent = shown.length > 8 ? shown.slice(0, 8) : shown;

      star.appendChild(shape);
      star.appendChild(label);
      track.appendChild(star);

      (function (data) {
        star.style.pointerEvents = 'auto';
        star.style.cursor = 'pointer';
        // click：轨道星点上的文章名点一下 → 交给 StarmapReader 就地打开（与雷达标题同一套行为）。
        // 星点本身只做视觉，靠这里显式打开 pointerEvents，否则会被 .orbital-track 的遮罩挡住
        star.addEventListener('click', function (e) {
          if (e.button !== 0) return;
          e.preventDefault();
          if (data.url && window.StarmapReader) {
            window.StarmapReader.open({
              url: data.url,
              title: data.title,
              meta: data.date ? ('ARCHIVED ' + data.date) : ''
            });
          }
        });
      })(item);
    }
  }

  /* ---------- 5. 侧栏星芒热榜 ----------
     排序与点击计数已统一挪到 source/js/theme/sidebar.js（Sidebar.njk 全站引入），
     这里不再重复绑定，避免同一页面点击被计两次。 */

  // DOMContentLoaded：等整份 HTML 解析完再收集文章卡片（collectPosts 依赖 .post-item 上的 data-*），
  // 然后依次搭出雷达标题、K 线频谱、日志流、轨道星点四个面板
  document.addEventListener('DOMContentLoaded', function () {
    var posts = collectPosts();
    buildRadarTitles(posts);
    buildKline(posts);
    buildLog(posts);
    buildOrbital(posts);
  });
})();