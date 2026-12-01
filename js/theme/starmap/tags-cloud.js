/*
  ============================================
  诗云 · 小行星带（/tags/ 雷达区的 3D 飞行场）
  文件：source/js/theme/starmap/tags-cloud.js
  作用：把雷达区做成「一路向前飞」的小行星带 ——
        近处的岩石带拖尾扑面而来，远处的刚出现只是一个点；
        标签是小行星（带名字与篇数），每篇文章是碎屑，外圈还有深空尘埃；
        鼠标移动让整片星场轻微偏转（视差），滚轮调节飞行速度，
        悬停出环形高亮 + 名称气泡，点击才有冲击波并就地打开正文。
  依赖：无（纯 canvas 2D 手写透视投影，不引 three.js）
  数据：.stargate-node（标签：名称 / 计数 / 链接）
        .tag-dataset .tag-post-data（文章：标题 / 链接）
  ============================================
*/
(function () {
  var root = document.getElementById('radarView');
  if (!root || root.getAttribute('data-view') !== 'graph') return;

  var HUES = [186, 264, 44, 332, 152, 206, 20, 290];

  function hash32(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h = (h ^ (h >>> 16)) >>> 0;
    h = Math.imul(h, 2246822507) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 3266489909) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h >>> 0;
  }
  function hash01(str) { return hash32(str) / 4294967296; }

  /* ---------- 数据：标签 + 文章 ---------- */
  var tagEls = [].slice.call(root.querySelectorAll('.stargate-node[data-tag-name]'));
  if (!tagEls.length) return;

  var tags = tagEls.map(function (el) {
    var name = el.getAttribute('data-tag-name');
    return {
      name: name,
      label: (el.querySelector('.node-label') || {}).textContent || name,
      href: el.getAttribute('href') || '#',
      count: +el.getAttribute('data-count') || 1,
      hue: HUES[Math.floor(hash01(name + ':h') * HUES.length) % HUES.length]
    };
  });

  var tagIndex = {};
  tags.forEach(function (t) { tagIndex[t.name] = t; });

  var posts = [];
  var tagPosts = {};
  var ds = document.querySelector('.tag-dataset');
  if (ds) {
    ds.querySelectorAll('.tag-posts').forEach(function (box) {
      var tag = box.getAttribute('data-tag');
      var bucket = (tagPosts[tag] = tagPosts[tag] || []);
      box.querySelectorAll('.tag-post-data').forEach(function (p) {
        var url = p.getAttribute('data-url');
        if (!url) return;
        var item = {
          url: url,
          title: p.getAttribute('data-title') || '',
          date: p.getAttribute('data-date') || '',
          tag: tag,
          hue: (tagIndex[tag] || {}).hue != null ? tagIndex[tag].hue : 190
        };
        posts.push(item);
        bucket.push(item);
      });
    });
  }

  /* ---------- 画布 ---------- */
  var cv = document.createElement('canvas');
  cv.className = 'cloud-canvas';
  root.appendChild(cv);
  root.classList.add('rv-cloud');

  var ctx = cv.getContext('2d');
  var DPR = Math.min(2, window.devicePixelRatio || 1);
  var W = 1, H = 1, cx = 0, cy = 0, FOCAL = 500;

  /* 飞行场参数：z 从 FAR 一路减到 NEAR 就算「飞过去了」，回收再放远 */
  var FAR = 7.2, NEAR = 0.3;

  /* 面内坐标 x/y：比画面稍宽一点，远处的小行星才会从画框外缘飘进来 */
  function fieldPoint(seed) {
    return {
      x: (hash01(seed + ':x') * 2 - 1) * 0.86,
      y: (hash01(seed + ':y') * 2 - 1) * 0.8
    };
  }
  function fieldZ(seed) { return NEAR + hash01(seed + ':z') * (FAR - NEAR); }


  var bodies = [];
  var maxCount = 1;
  tags.forEach(function (t) { if (t.count > maxCount) maxCount = t.count; });

  tags.forEach(function (t) {
    var u = fieldPoint(t.name);
    var w = Math.sqrt(t.count) / Math.sqrt(maxCount);
    bodies.push({
      kind: 'tag',
      x: u.x, y: u.y, z: fieldZ(t.name),
      /* 世界半径：投影后近处光斑约 20px 直径，远处只是一颗亮点 */
      rs: 0.012 + w * 0.01 + hash01(t.name + ':r') * 0.003,
      speed: 0.86 + hash01(t.name + ':s') * 0.22,
      hue: t.hue,
      label: t.label,
      sub: t.count + ' 篇',
      tagName: t.name,
      href: t.href,
      tw: hash01(t.name + ':tw') * 6.28
    });
  });

  posts.forEach(function (p) {
    /* 细碎屑抽样：上千篇只留约四成，其余交给尘埃铺底 */
    if (hash01(p.url + ':keep') > 0.42) return;
    var u = fieldPoint(p.url);
    bodies.push({
      kind: 'post',
      x: u.x, y: u.y, z: fieldZ(p.url),
      rs: 0.006 + hash01(p.url + ':s') * 0.006,
      speed: 0.95 + hash01(p.url + ':sp') * 0.5,
      hue: p.hue,
      label: p.title,
      sub: '',
      href: p.url
    });
  });

  /* 深空尘埃：最底层，密度最高、跑得最快，负责「扑面」的速度感 */
  var dust = [];
  var DUST_N = 3200;
  for (var f = 0; f < DUST_N; f++) {
    var fu = fieldPoint('f' + f);
    var q0 = hash01('fq' + f);
    /* 尘埃配色偏青，掺少量暖色，贴近参考图那种彩色星尘 */
    var hueD = q0 < 0.62 ? 176 + Math.round(q0 * 20) : (q0 < 0.86 ? 24 : (q0 < 0.95 ? 330 : 265));
    dust.push({
      x: fu.x, y: fu.y, z: fieldZ('f' + f),
      rs: 0.0016 + hash01('fd' + f) * 0.0018,
      speed: 1.15 + hash01('fs' + f) * 0.9,
      a: 0.24 + hash01('fa' + f) * 0.24,
      hue: hueD
    });
  }

  /* ---------- 光晕贴图缓存 ---------- */
  var spriteCache = {};
  function sprite(hue) {
    var key = 'h' + hue;
    if (spriteCache[key]) return spriteCache[key];
    var s = 64, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'hsl(' + hue + ',100%,97%)');
    grd.addColorStop(0.16, 'hsla(' + hue + ',100%,78%,0.95)');
    grd.addColorStop(0.42, 'hsla(' + hue + ',96%,62%,0.42)');
    grd.addColorStop(1, 'hsla(' + hue + ',96%,58%,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    spriteCache[key] = c;
    return c;
  }

  /* ---------- 交互状态 ---------- */
  var st = {
    speed: 1, speedTarget: 1,
    px: 0, py: 0, inside: false,
    down: false, dragged: false,
    lx: 0, ly: 0, lz: 0,
    hover: null,
    mouseX: -999, mouseY: -999,
    panelOpen: false
  };

  var ripples = [];
  var flashes = [];

  function measure() {
    var w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) return;
    W = w; H = h; cx = w / 2; cy = h / 2;
    cv.width = Math.round(w * DPR);
    cv.height = Math.round(h * DPR);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    /* 焦距：让 z=FAR 的物体落在画面边缘附近，z=NEAR 的基本铺满 */
    FOCAL = Math.max(240, Math.min(W * 0.62, H * 0.92));
  }

  /* 世界坐标 → 屏幕坐标（透视：越近偏得越开、长得越大） */
  function project(b) {
    var z = Math.max(NEAR * 0.8, b.z);
    var k = FOCAL / z;
    return {
      x: cx + b.x * k + st.px * 26,
      y: cy + b.y * k + st.py * 20,
      k: k,
      z: z
    };
  }

  /* 回收：飞过去了就从远处再来一颗，横向位置做一点抖动，避免固定轨迹重复 */
  function recycle(b, seed) {
    b.z = FAR + hash01(seed + ':re') * 0.6;
    b.x = (hash01(seed + ':rx') * 2 - 1);
    b.y = (hash01(seed + ':ry') * 2 - 1) * 0.86;
  }

  var last = 0, lastDrawn = 0;

  function frame(ts) {
    requestAnimationFrame(frame);
    step(ts);
  }

  function step(ts) {
    if (document.hidden) { last = 0; return; }
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;

    /* 只有真正把鼠标压在行星上时才冻结；鼠标移到左右菜单上就恢复飞行 */
    var frozen = !!st.hover;

    st.speed += (st.speedTarget - st.speed) * Math.min(1, dt * 6);

    if (!frozen) {
      var d;
      for (d = 0; d < dust.length; d++) {
        var dp = dust[d];
        dp.z -= dp.speed * st.speed * dt;
        if (dp.z < NEAR) recycle(dp, 'f' + d);
      }
      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i];
        b.z -= b.speed * st.speed * dt;
        if (b.z < NEAR) recycle(b, (b.href || '') + ':' + i);
      }
    }

    render(ts);
  }

  function render(ts) {
    var t = ts / 1000;
    lastDrawn = performance.now();

    ctx.clearRect(0, 0, W, H);

    /* 1) 深空尘埃：只画点 + 短拖尾，负责速度感 */
    for (var d = 0; d < dust.length; d++) {
      var dp = dust[d];
      var pr = project(dp);
      if (pr.x < -60 || pr.x > W + 60 || pr.y < -60 || pr.y > H + 60) continue;
      /* 远景淡入、近景淡出，避免「凭空出现 / 突然消失」 */
      var fade = Math.min(1, (FAR - dp.z) / 1.6) * Math.min(1, (dp.z - NEAR) / 0.6);
      if (fade <= 0.02) continue;
      var rr = Math.min(2.6, Math.max(0.4, dp.rs * pr.k));
      ctx.globalAlpha = dp.a * fade;
      ctx.fillStyle = 'hsl(' + dp.hue + ',40%,86%)';
      if (rr > 1.6) {
        /* 近处拉一条与飞行方向一致的短拖尾 */
        var tail = Math.min(80, rr * 7);
        ctx.strokeStyle = 'hsla(' + dp.hue + ',60%,82%,' + (0.34 * fade) + ')';
        ctx.lineWidth = Math.min(1.4, rr * 0.5);
        ctx.beginPath();
        ctx.moveTo(pr.x, pr.y);
        ctx.lineTo(pr.x - (pr.x - cx) * (tail / Math.max(1, pr.k * 40)), pr.y - (pr.y - cy) * (tail / Math.max(1, pr.k * 40)));
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, rr, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 2) 小行星与碎屑：按 z 远到近排序，近的压在上面 */
    var list = [];
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      var p2 = project(b);
      list.push({ b: b, x: p2.x, y: p2.y, k: p2.k, z: p2.z });
    }
    list.sort(function (m, n) { return n.z - m.z; });

    var hover = null;
    for (var k2 = 0; k2 < list.length; k2++) {
      var it = list[k2];
      var fade2 = Math.min(1, (FAR - it.z) / 2.2) * Math.min(1, (it.z - NEAR) / 0.5);
      if (fade2 <= 0.02) continue;
      var radius = it.b.rs * it.k;

      if (it.b.kind === 'tag') {
        drawAsteroid(it, radius, fade2, t);
      } else {
        var pr2 = Math.min(2.6, Math.max(0.7, radius));
        ctx.globalAlpha = fade2 * 0.5;
        ctx.fillStyle = 'hsl(' + it.b.hue + ', 45%, 82%)';
        ctx.beginPath();
        ctx.arc(it.x, it.y, pr2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (st.mouseX > -900 && it.z < FAR - 1.2) {
        var mt = Math.max(14, radius * 1.4);
        var dx = it.x - st.mouseX, dy = it.y - st.mouseY;
        if (dx * dx + dy * dy < mt * mt) {
          if (!hover || it.z < hover.z) hover = it;
        }
      }
    }

    st.hover = hover;

    /* 3) 悬停：环形高亮 + 名称气泡（与诗云一致） */
    if (hover) {
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.strokeStyle = 'hsla(' + hover.b.hue + ',100%,80%,0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, Math.max(12, hover.b.rs * hover.k * 1.5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawTip(hover);
    }

    /* 4) 点击冲击波 + 闪光 */
    drawEffects();
    ctx.globalAlpha = 1;
  }

  /* 星点：一颗发光的小光斑（柔光晕 + 彩色核心 + 近处白心） */
  function drawAsteroid(it, radius, fade, t) {
    var b = it.b;
    var r = Math.max(1.1, radius);
    /* 轻微闪烁，避免一片点死板 */
    var twk = 0.82 + 0.18 * Math.sin(t * 1.6 + (b.tw || 0));

    /* 外层柔光晕：远处也靠它撑着亮度 */
    var halo = Math.max(r * 3.4, 3);
    ctx.globalAlpha = fade * 0.5 * twk;
    ctx.drawImage(sprite(b.hue), it.x - halo, it.y - halo, halo * 2, halo * 2);

    /* 彩色核心 */
    ctx.globalAlpha = fade * 0.9 * twk;
    var grd = ctx.createRadialGradient(it.x, it.y, 0, it.x, it.y, Math.max(1, r));
    grd.addColorStop(0, 'hsl(' + b.hue + ', 100%, 96%)');
    grd.addColorStop(0.45, 'hsl(' + b.hue + ', 95%, 78%)');
    grd.addColorStop(1, 'hsla(' + b.hue + ', 92%, 62%, 0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(it.x, it.y, Math.max(1, r), 0, Math.PI * 2);
    ctx.fill();

    /* 白心：近处才有，像参考图里的大星点 */
    if (r > 3.2) {
      ctx.globalAlpha = fade * 0.92;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(it.x, it.y, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawEffects() {
    var now = performance.now();
    for (var i = ripples.length - 1; i >= 0; i--) {
      var r = ripples[i];
      var age = (now - r.t0) / 1000;
      if (age > 0.9) { ripples.splice(i, 1); continue; }
      var q = age / 0.9;
      ctx.globalAlpha = (1 - q) * 0.9;
      ctx.strokeStyle = 'hsla(' + r.hue + ',100%,78%,1)';
      ctx.lineWidth = 1.6 * (1 - q) + 0.4;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + q * r.grow, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (var j = flashes.length - 1; j >= 0; j--) {
      var f = flashes[j];
      var a2 = (now - f.t0) / 1000;
      if (a2 > 0.6) { flashes.splice(j, 1); continue; }
      var q2 = 1 - a2 / 0.6;
      var rad = f.r * (1 + (1 - q2) * 2.4);
      ctx.globalAlpha = q2 * 0.85;
      ctx.drawImage(sprite(f.hue), f.x - rad * 3, f.y - rad * 3, rad * 6, rad * 6);
    }
    ctx.globalAlpha = 1;
  }

  function drawTip(hit) {
    var txt = hit.b.label || '';
    var sub = hit.b.sub || '';
    ctx.font = '600 12px "Noto Sans SC","PingFang SC",system-ui,sans-serif';
    var tw = ctx.measureText(txt).width;
    var padX = 8, padY = 6, hgt = sub ? 30 : 20;
    var bx = Math.min(W - tw - 26, Math.max(6, hit.x - tw / 2 - padX));
    var by = Math.max(6, hit.y - hit.b.rs * hit.k - 16 - hgt);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(4, 16, 28, 0.82)';
    ctx.beginPath();
    ctx.roundRect(bx, by, tw + padX * 2, hgt, 7);
    ctx.fill();
    ctx.strokeStyle = 'hsla(' + hit.b.hue + ',96%,66%,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'hsl(' + hit.b.hue + ',100%,86%)';
    ctx.textBaseline = 'top';
    ctx.fillText(txt, bx + padX, by + padY);
    if (sub) {
      ctx.font = '11px "Noto Sans SC","PingFang SC",system-ui,sans-serif';
      ctx.fillStyle = 'rgba(190, 232, 255, 0.75)';
      ctx.fillText(sub, bx + padX, by + padY + 15);
    }
  }

  /* ---------- 星轨菜单：把某一栏（左栏 / 右栏）换成文章清单 ---------- */
  var rightPanel = document.querySelector('.tags-main .right-panel') || document.querySelector('.right-panel');
  var leftPanel = document.querySelector('.tags-main .left-panel') || document.querySelector('.left-panel');
  var openPanelEl = null;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderItems(list, items, compact) {
    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = '<div class="rain-empty">这个节点上没有可降落的内容</div>';
      return;
    }
    items.forEach(function (it, i) {
      var a = document.createElement('a');
      a.className = 'rain-item' + (compact ? ' is-compact' : '');
      a.href = it.url;
      a.style.animationDelay = 40 + Math.min(560, i * (compact ? 22 : 28)) + 'ms';
      a.innerHTML =
        '<span class="rain-name">' + escapeHtml(it.title || '') + '</span>' +
        '<span class="rain-date">' + escapeHtml(it.date || '') + '</span>';
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        if (window.StarmapReader) {
          window.StarmapReader.open({ url: it.url, title: it.title || '', meta: it.date || '' });
        } else {
          location.href = it.url;
        }
      });
      list.appendChild(a);
    });
  }

  function openPanel(el, opts) {
    if (!el) return null;

    /* 同一时间只开一栏：另一栏若有开着的先收掉 */
    if (openPanelEl && openPanelEl !== el) closePanel(openPanelEl);
    var old = el.querySelector('.rain-panel');
    if (old) el.removeChild(old);

    el.classList.add('is-rained');
    openPanelEl = el;

    var wrap = document.createElement('div');
    wrap.className = 'rain-panel' + (opts.compact ? ' is-compact' : '');
    wrap.style.setProperty('--rain-hue', opts.hue == null ? 190 : opts.hue);

    var head = document.createElement('div');
    head.className = 'rain-head';
    head.innerHTML =
      '<div class="rain-title-wrap">' +
        '<span class="rain-dot"></span>' +
        '<span class="rain-title">' + escapeHtml(opts.title || '') + '</span>' +
        '<span class="rain-count">' + (opts.count == null ? '…' : opts.count + ' 篇') + '</span>' +
      '</div>' +
      '<button type="button" class="rain-back"><span>←</span> ' + escapeHtml(opts.backText || '返回星迹索引') + '</button>';

    var list = document.createElement('div');
    list.className = 'rain-list';

    var scan = document.createElement('div');
    scan.className = 'rain-scan';

    wrap.appendChild(head);
    wrap.appendChild(list);
    wrap.appendChild(scan);
    el.appendChild(wrap);

    var api = {
      wrap: wrap,
      isAlive: function () { return wrap.parentNode === el; },
      setItems: function (items) {
        if (!api.isAlive()) return;
        renderItems(list, items, opts.compact);
        var badge = head.querySelector('.rain-count');
        if (badge) badge.textContent = items.length + ' 篇';
      },
      setLoading: function (text) {
        if (!api.isAlive()) return;
        list.innerHTML = '';
        var tip = document.createElement('div');
        tip.className = 'rain-loading';
        tip.innerHTML = '<span class="rain-loading-dot"></span>' + escapeHtml(text || '扫描节点中');
        list.appendChild(tip);
        for (var s = 0; s < 6; s++) {
          var sk = document.createElement('div');
          sk.className = 'rain-item is-skeleton';
          sk.style.animationDelay = s * 60 + 'ms';
          sk.innerHTML = '<span class="rain-name"></span><span class="rain-date"></span>';
          list.appendChild(sk);
        }
      }
    };

    head.querySelector('.rain-back').addEventListener('click', function () { closePanel(el); });

    if (opts.loading) api.setLoading(opts.loadingText);
    else api.setItems(opts.items || []);

    st.panelOpen = true;
    return api;
  }

  function closePanel(el) {
    var panelEl = el || openPanelEl;
    if (!panelEl) return;
    var wrap = panelEl.querySelector('.rain-panel');
    if (wrap) {
      wrap.classList.add('is-out');
      setTimeout(function () {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }, 260);
    }
    panelEl.classList.remove('is-rained');
    if (openPanelEl === panelEl) openPanelEl = null;
    if (!openPanelEl) st.panelOpen = false;
  }

  /* 行星上的标签 → 右栏 */
  function openRainPanel(b) {
    var items = tagPosts[b.tagName] || [];
    openPanel(rightPanel, {
      title: b.label || b.tagName,
      hue: b.hue,
      items: items,
      count: items.length
    });
  }

  /* 侧栏星芒热榜 → 左栏（替换坐标矩阵），文章清单按需从对应的标签页取 */
  var hotCache = {};
  var hotCloud = document.querySelector('.tag-cloud');
  if (hotCloud) {
    hotCloud.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('.tag-link') : null;
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      openHotTag(a);
    }, true);
  }

  function openHotTag(a) {
    var name = a.getAttribute('data-tag') || (a.textContent || '').trim();
    var href = a.getAttribute('href') || '';
    var hue = HUES[Math.floor(hash01(name + ':h') * HUES.length) % HUES.length];
    var cached = hotCache[href];

    var api = openPanel(leftPanel, {
      title: name,
      hue: hue,
      count: cached ? cached.length : null,
      compact: true,
      backText: '返回索引矩阵',
      loading: !cached,
      loadingText: '扫描节点 · 读取文章轨道'
    });
    if (!api) return;
    if (cached) { api.setItems(cached); return; }

    fetch(href, { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var items = [];
        doc.querySelectorAll('.post-item').forEach(function (el) {
          var link = el.querySelector('a[href]');
          if (!link) return;
          var dateEl = el.querySelector('span');
          items.push({
            url: link.getAttribute('href'),
            title: (link.textContent || '').trim(),
            date: dateEl ? (dateEl.textContent || '').trim() : ''
          });
        });
        hotCache[href] = items;
        api.setItems(items);
      })
      .catch(function () {
        if (!api.isAlive()) return;
        api.setItems([]);
      });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openPanelEl) closePanel(openPanelEl);
  });

  /* ---------- 指针交互 ---------- */
  function localXY(e) {
    var rect = cv.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  cv.addEventListener('pointermove', function (e) {
    var m = localXY(e);
    st.mouseX = m.x; st.mouseY = m.y;
    st.px = (m.x - cx) / (W / 2 || 1);
    st.py = (m.y - cy) / (H / 2 || 1);
    st.inside = true;
    if (st.down) {
      if (Math.abs(m.x - st.lx) + Math.abs(m.y - st.ly) > 4) st.dragged = true;
    }
  });

  cv.addEventListener('pointerleave', function () {
    st.inside = false;
    st.mouseX = -999; st.mouseY = -999;
    st.hover = null;
    st.px = 0; st.py = 0;
  });

  cv.addEventListener('pointerdown', function (e) {
    st.down = true;
    st.dragged = false;
    var m = localXY(e);
    st.lx = m.x; st.ly = m.y;
    cv.setPointerCapture(e.pointerId);
  });

  cv.addEventListener('pointerup', function (e) {
    st.down = false;
    var m = localXY(e);
    if (!st.dragged) {
      var hit = pick(m.x, m.y);
      if (hit) {
        burst(hit);
        var b = hit.b;
        /* 行星（标签）：展开右侧星轨菜单；碎屑（文章）：直接进阅读器 */
        if (b.kind === 'tag') {
          openRainPanel(b);
        } else if (b.href && b.href !== '#') {
          if (window.StarmapReader) {
            window.StarmapReader.open({ url: b.href, title: b.label || '', meta: b.sub || '' });
          } else {
            setTimeout(function () { location.href = b.href; }, 240);
          }
        }
      }
    }
    try { cv.releasePointerCapture(e.pointerId); } catch (err) {}
  });

  /* 滚轮：调飞行速度（上滚加速、下滚减速），继续保持「扑面」的节奏感 */
  cv.addEventListener('wheel', function (e) {
    e.preventDefault();
    st.speedTarget = Math.max(0.45, Math.min(2.4, st.speedTarget - e.deltaY * 0.0014));
  }, { passive: false });

  /* 点击拾取：即时投影，只挑「还没飞出去、且在近处」的那颗 */
  function pick(mx, my) {
    var best = null;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      if (b.z > FAR - 1.6) continue;
      var p = project(b);
      var rad = Math.max(14, b.rs * p.k * 1.5);
      var dx = p.x - mx, dy = p.y - my;
      if (dx * dx + dy * dy > rad * rad) continue;
      if (!best || p.z < best.z) best = { b: b, z: p.z, k: p.k, x: p.x, y: p.y };
    }
    return best;
  }

  function burst(hit) {
    var now = performance.now();
    var hue = hit.b.hue;
    for (var i = 0; i < 3; i++) {
      ripples.push({ x: hit.x, y: hit.y, t0: now + i * 90, r0: 6, grow: 58 + i * 26, hue: hue });
    }
    flashes.push({ x: hit.x, y: hit.y, t0: now, r: Math.max(6, hit.b.rs * hit.k), hue: hue });
  }

  /* ---------- 启动 ---------- */
  measure();
  window.addEventListener('resize', measure);
  requestAnimationFrame(frame);

  /* 深链：#rain-<标签> 直接展开该标签的星轨菜单，方便分享与回看 */
  function openByHash() {
    var h = location.hash;
    if (h.indexOf('#hot-') === 0) {
      var hotName = decodeURIComponent(h.slice(5));
      var link = hotCloud && hotCloud.querySelector('.tag-link[data-tag="' + hotName.replace(/"/g, '\\"') + '"]');
      if (link) openHotTag(link);
      return;
    }
    if (h.indexOf('#rain-') !== 0) return;
    var name = decodeURIComponent(h.slice(6));
    for (var i = 0; i < bodies.length; i++) {
      if (bodies[i].kind === 'tag' && bodies[i].tagName === name) { openRainPanel(bodies[i]); return; }
    }
  }
  openByHash();
  window.addEventListener('hashchange', openByHash);

  /* 兜底：窗口被挡住 / 后台时浏览器会挂起 rAF，用定时器补帧，否则切回来画面是僵的 */
  setInterval(function () {
    if (performance.now() - lastDrawn > 380) step(performance.now());
  }, 220);

  window.__cloud = st;   /* 调试口子：看速度 / 悬停状态 */
})();
