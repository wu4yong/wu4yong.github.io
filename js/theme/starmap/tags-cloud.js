/*
  ============================================
  诗云 · 星迹索引（/tags/ 雷达区的飞行星场）
  文件：source/js/theme/starmap/tags-cloud.js
  作用：雷达区做成「一路向前飘」的星场 ——
        几千粒暖金细尘从远处缓缓涌来、越近越亮越散，飞过去就从远处重来；
        标签是比细尘大一圈的光点（带名字与篇数），每篇文章是小碎屑；
        鼠标移动给整片星场一点视差，滚轮调节飞行速度，
        悬停出细环 + 名称气泡，点击才有冲击波并就地打开正文。
  依赖：无（纯 canvas 2D 手写 1/z 透视，不引 three.js）
  性能口径：每粒只算一次 1/z 投影 + 一次 fillRect / 贴缓存 sprite，
            不做每帧渐变、不建临时对象；帧耗时偏高时自动隔粒抽样。
  数据：.stargate-node（标签：名称 / 计数 / 链接）
        .tag-dataset .tag-post-data（文章：标题 / 链接）
  ============================================
*/
(function () {
  var root = document.getElementById('radarView');
  if (!root || root.getAttribute('data-view') !== 'graph') return;

  /* 2026-12-03 改版：整片星场向「诗云」靠 —— 暖金是主调，松绿 / 淡青做过渡，
     冷紫只点缀；饱和度收下来，颜色只做极微弱的区分，不再让每个标签炸成一团艳色 */
  var HUES = [42, 36, 48, 158, 168, 190, 210, 276];

  /* 速度总系数：1 = 屏幕上匀速下落的基准速度 */
  var FLY = 1;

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
  /* DPR 收到 1.5：粒子都只有 1~2px，2 倍屏的像素质感提升有限，但每帧填充像素多八成，
     低配机器上会直接掉帧 —— 这里优先保渲染性能 */
  var DPR = Math.min(1.5, window.devicePixelRatio || 1);
  var W = 1, H = 1, cx = 0, cy = 0, FOCAL = 520;

  /* 星雨：从上往下匀速落，跟诗云一样。
     每颗只记「横向位置 + 纵向位置」，一帧就一个加法，没有透视、没有三角函数周期。 */
  var FALL = 0.2;                     /* 每秒下落多少个屏高（约 5 秒穿完一屏，匀速） */
  var SWAY = 2.4;                      /* 极轻的横向摆动幅度（px），防止看成竖条纹 */

  var rnd = (function () {
    var s = 20261203;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  })();

  function spawn() {
    return { x: rnd(), y: rnd() * 1.08 - 0.04, ph: rnd() * 6.283 };
  }

  function respawn(p) {
    p.x = rnd();
    p.y = -0.02 - rnd() * 0.12;        /* 从画框上方外面落进来 */
    p.ph = rnd() * 6.283;
  }

  /* ---------- 云气：几千粒细尘，负责「涌来」的主体 ---------- */
  var dust = [];
  var DUST_N = 4200;
  for (var f = 0; f < DUST_N; f++) {
    var d0 = spawn();
    var q = rnd();
    var hueD = q < 0.5 ? 30 + Math.round(rnd() * 18)
      : (q < 0.72 ? 152 + Math.round(rnd() * 22)
      : (q < 0.9 ? 186 + Math.round(rnd() * 20)
      : 262 + Math.round(rnd() * 16)));
    dust.push({
      x: d0.x, y: d0.y, ph: d0.ph,
      sm: 0.7 + rnd() * 0.9,                       /* 恒定像素尺寸 */
      hue: hueD,
      c: 'hsl(' + hueD + ',' + Math.round(46 + rnd() * 16) + '%,' +
        Math.round(62 + rnd() * 16) + '%)',        /* 颜色字符串预拼好，渲染时只赋值 */
      al: 0.3 + rnd() * 0.34
    });
  }

  /* ---------- 星点：比细尘亮一档，带极小光晕，会轻轻闪 ---------- */
  var motes = [];
  for (var m0 = 0; m0 < 150; m0++) {
    var s0 = spawn();
    var q2 = rnd();
    var hueS = q2 < 0.62 ? 34 + Math.round(rnd() * 18)
      : (q2 < 0.82 ? 154 + Math.round(rnd() * 24)
      : 192 + Math.round(rnd() * 26));
    motes.push({
      x: s0.x, y: s0.y, ph: s0.ph,
      hue: hueS,
      sm: 0.8 + rnd() * 0.7,
      al: 0.3 + rnd() * 0.4,
      tw: rnd() * 6.283,
      tws: 0.5 + rnd() * 1.4
    });
  }

  /* ---------- 标签光点 + 文章碎屑 ---------- */
  var bodies = [];
  var maxCount = 1;
  tags.forEach(function (t) { if (t.count > maxCount) maxCount = t.count; });

  tags.forEach(function (t) {
    var b0 = spawn();
    bodies.push({
      kind: 'tag',
      x: b0.x, y: b0.y, ph: b0.ph,
      /* 篇数多的稍微大一圈，但上限也就 5px，不许长成球 */
      sm: 1.5 + Math.sqrt(t.count / maxCount) * 1.5,
      hue: t.hue,
      label: t.label,
      sub: t.count + ' 篇',
      tagName: t.name,
      href: t.href,
      tw: rnd() * 6.283
    });
  });

  posts.forEach(function (p) {
    /* 碎屑抽样：上千篇只留四成，其余交给细尘铺底 */
    if (hash01(p.url + ':keep') > 0.42) return;
    var p0 = spawn();
    bodies.push({
      kind: 'post',
      x: p0.x, y: p0.y, ph: p0.ph,
      sm: 0.5 + rnd() * 0.5,
      al: 0.2 + rnd() * 0.24,
      hue: p.hue,
      label: p.title,
      sub: '',
      href: p.url
    });
  });

  /* ---------- 飞机大战：底部一架小机自动开火，敌机从上往下压 ----------
     纯背景演出，不接管鼠标；数量控制在 11 架敌机 + 十几发子弹，开销可忽略 */
  var gameT = 0;
  var ship = { x: 0.5, fire: 0.2, hit: 0 };
  var bullets = [], foes = [];
  var GAME_FIRE = 0.1, GAME_BSPD = 1.0, GAME_FSPD = 0.26;

  function newFoe(seeded) {
    return {
      x: 0.07 + rnd() * 0.86,
      y: seeded ? rnd() * 0.92 - 0.02 : -0.05 - rnd() * 0.12,
      s: 3.2 + rnd() * 2.0,
      v: 0.7 + rnd() * 0.6,             /* 敌机各自快慢不同，但都在 0.26 屏/秒上下 */
      sw: rnd() * 6.283,
      hue: 2 + Math.round(rnd() * 12)
    };
  }
  for (var gi = 0; gi < 11; gi++) foes.push(newFoe(true));

  /* ---------- 光晕贴图缓存 ---------- */
  var spriteCache = {};
  function sprite(hue) {
    var key = 'h' + hue;
    if (spriteCache[key]) return spriteCache[key];
    var s = 64, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'hsl(' + hue + ',100%,96%)');
    grd.addColorStop(0.14, 'hsla(' + hue + ',92%,76%,0.9)');
    grd.addColorStop(0.36, 'hsla(' + hue + ',84%,62%,0.32)');
    grd.addColorStop(1, 'hsla(' + hue + ',84%,58%,0)');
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
    if (!w || !h) return false;
    W = w; H = h; cx = w / 2; cy = h / 2;
    cv.width = Math.round(w * DPR);
    cv.height = Math.round(h * DPR);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return true;
  }

  /* 投影：两个乘法。cross = 这颗星此刻在屏幕上的位置，只叠一点横向摆动 */
  function project(p, t) {
    return {
      x: p.x * W + Math.sin(t * 0.35 + p.ph) * SWAY + st.px * 6,
      y: p.y * H + st.py * 4
    };
  }

  var last = 0, lastDrawn = 0;
  /* 自适应降级：帧耗时长期偏高就把细尘隔一粒画一粒（肉眼几乎看不出），
     先把帧率保住，别让这块背景拖慢整页 */
  var frameEma = 0.016, dustSkip = 1;
  /* 帧率封顶 60fps：144Hz 屏上 rAF 一秒回 144 次，星尘这种匀速慢飘的画面
     60fps 与 144fps 肉眼无差，但每帧都重画整块 621×428 画布，CPU 差 2.4 倍 */
  var FRAME_MS = 1000 / 60;

  function frame(ts) {
    requestAnimationFrame(frame);
    if (ts - lastDrawn < FRAME_MS - 1) return;
    lastDrawn = ts;
    step(ts);
  }

  function step(ts) {
    if (document.hidden || !onScreen) { last = 0; return; }
    /* 阅读器打开时 InplaceReader 只是把 .radar-view 设成 visibility:hidden：
       尺寸还在、IntersectionObserver 也仍判为可见，不挡这一下就会在你读文章时
       继续满速重绘（实测常驻 1.3 个核） */
    if (root.style.visibility === 'hidden' || !root.getClientRects().length) { last = 0; return; }
    /* 首帧时机不巧（父级 grid 还没量出高度）时画布会是 0 尺寸，这里先等一等，
       等 ResizeObserver 报出真实尺寸再动 */
    if (W <= 2 || H <= 2) { if (!measure()) return; }
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;

    frameEma = frameEma * 0.9 + dt * 0.1;
    dustSkip = frameEma > 0.03 ? 2 : 1;

    advance(dt);
    render(ts);
  }

  /* 只推进状态、不画：主循环和诊断都用它 */
  function advance(dt) {
    st.speed += (st.speedTarget - st.speed) * Math.min(1, dt * 4);
    var step0 = dt * st.speed * FALL;   /* 匀速下落，全场同一个速度 */

    /* 鼠标压在光点上时冻结，方便点开；移开立刻恢复 */
    if (st.hover) return;
    var d, dp;
    for (d = 0; d < dust.length; d++) {
      dp = dust[d];
      dp.y += step0;
      if (dp.y > 1.03) respawn(dp);        /* 落出画框就从顶上再来一颗 */
    }
    for (var i = 0; i < motes.length; i++) {
      var mo = motes[i];
      mo.y += step0;
      if (mo.y > 1.03) respawn(mo);
    }
    for (var j = 0; j < bodies.length; j++) {
      var b = bodies[j];
      /* 标签是能点的目标，落得比星尘慢一截，不然还没瞄准就出去了 */
      b.y += step0 * (b.kind === 'tag' ? 0.22 : 0.9);
      if (b.y > 1.03) respawn(b);
    }

    updateGame(dt, step0);
  }

  /* 飞机大战的状态推进：小机左右巡航、定时双管点射、子弹与敌机对撞 */
  function updateGame(dt, step0) {
    gameT += dt;
    if (ship.hit > 0) ship.hit -= dt;

    /* 小机在自己一侧横着游走，速度很慢，不抢星场的主角感 */
    ship.x = 0.5 + 0.2 * Math.sin(gameT * 0.34);

    ship.fire -= dt;
    if (ship.fire <= 0 && bullets.length < 26) {
      ship.fire = GAME_FIRE;
      var sx = ship.x;
      bullets.push({ x: sx - 0.006, y: 0.965 });
      bullets.push({ x: sx + 0.006, y: 0.965 });
    }

    var i, bb;
    for (i = bullets.length - 1; i >= 0; i--) {
      bb = bullets[i];
      bb.y -= dt * GAME_BSPD;
      if (bb.y < -0.04) bullets.splice(i, 1);
    }

    var f, ff, hit;
    for (f = 0; f < foes.length; f++) {
      ff = foes[f];
      ff.y += dt * GAME_FSPD * ff.v;
      ff.sw += dt * 1.1;
      /* 撞弹：归一化坐标里按宽高换算距离，命中就炸一下并重新从顶上放一架 */
      for (i = bullets.length - 1; i >= 0; i--) {
        bb = bullets[i];
        var dx = (bb.x - ff.x) * W, dy = (bb.y - ff.y) * H;
        if (dx * dx + dy * dy < (ff.s + 3) * (ff.s + 3)) {
          bullets.splice(i, 1);
          boom(ff.x, ff.y, ff.hue);
          foes[f] = newFoe(false);
          break;
        }
      }
      /* 撞到小机脚下：炸一下，敌机重来 */
      if (ff.y > 0.93 && Math.abs(ff.x - ship.x) < 0.03) {
        boom(ff.x, 0.965, 6);
        ship.hit = 0.45;
        foes[f] = newFoe(false);
        continue;
      }
      if (ff.y > 1.05) foes[f] = newFoe(false);
    }
  }

  /* 爆炸：一圈涟漪 + 一下闪光，复用已有的特效池，不再新开数组 */
  function boom(nx, ny, hue) {
    var x = nx * W, y = ny * H, now = performance.now();
    ripples.push({ x: x, y: y, t0: now, r0: 2, grow: 22 + rnd() * 10, hue: hue });
    flashes.push({ x: x, y: y, t0: now, r: 4 + rnd() * 2, hue: hue });
  }

  /* 飞机大战的画面：敌机（下压的小三角）、点射弹道、底部小机 */
  function drawGame(t) {
    var i, f, ff, fx, fy, s;

    /* 1) 子弹：短竖条，越往上越淡 */
    ctx.fillStyle = 'hsla(48,88%,92%,0.92)';
    for (i = 0; i < bullets.length; i++) {
      ctx.globalAlpha = 0.9;
      ctx.fillRect(bullets[i].x * W - 0.9, bullets[i].y * H - 8, 1.8, 8);
    }

    /* 2) 敌机：朝下的小三角 + 身后一点尾焰，颜色压暗免得抢标签 */
    for (f = 0; f < foes.length; f++) {
      ff = foes[f];
      fx = (ff.x + Math.sin(ff.sw) * 0.012) * W;
      fy = ff.y * H;
      if (fy < -30 || fy > H + 30) continue;
      s = ff.s;
      ctx.globalAlpha = 0.32;
      ctx.strokeStyle = 'hsla(' + ff.hue + ',62%,60%,1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx, fy - s * 2.4);
      ctx.lineTo(fx, fy - s * 0.6);
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'hsla(' + ff.hue + ',60%,58%,1)';
      ctx.beginPath();
      ctx.moveTo(fx, fy + s);
      ctx.lineTo(fx - s * 0.85, fy - s * 0.75);
      ctx.lineTo(fx + s * 0.85, fy - s * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = 'rgba(12,8,10,.9)';
      ctx.beginPath();
      ctx.arc(fx, fy - s * 0.1, s * 0.28, 0, 6.283185307);
      ctx.fill();
    }

    /* 3) 小机：乳白机体 + 暖金光晕 + 引擎闪烁；被撞时闪两下红光 */
    var sx = ship.x * W, sy = H - 26;
    var hurt = ship.hit > 0 && (Math.floor(ship.hit * 16) % 2 === 0);
    var hg = 20 + Math.sin(t * 12) * 2.5;
    ctx.globalAlpha = hurt ? 0.5 : 0.34;
    ctx.drawImage(sprite(hurt ? 6 : 48), sx - hg, sy - hg, hg * 2, hg * 2);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = hurt ? 'rgba(255,196,196,.95)' : 'rgba(255,246,228,.96)';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 13);
    ctx.lineTo(sx - 3.2, sy + 2);
    ctx.lineTo(sx - 9, sy + 7);
    ctx.lineTo(sx - 2.4, sy + 6);
    ctx.lineTo(sx, sy + 9);
    ctx.lineTo(sx + 2.4, sy + 6);
    ctx.lineTo(sx + 9, sy + 7);
    ctx.lineTo(sx + 3.2, sy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(t * 14));
    ctx.fillStyle = 'hsla(48,92%,86%,1)';
    ctx.fillRect(sx - 1.2, sy + 8, 2.4, 5 + (t * 9 % 3));
  }

  function render(ts) {
    var t = ts / 1000;
    lastDrawn = performance.now();

    ctx.clearRect(0, 0, W, H);

    /* 1) 细尘：从上往下匀速落，靠尾迹表现速度感（不是靠大小） */
    var d, dp, p2, size, tw0;
    for (d = 0; d < dust.length; d += dustSkip) {
      dp = dust[d];
      p2 = project(dp, t);
      if (p2.x < -40 || p2.x > W + 40 || p2.y < -40 || p2.y > H + 40) continue;
      size = dp.sm;
      ctx.globalAlpha = dp.al;
      ctx.fillStyle = dp.c;
      ctx.fillRect(p2.x, p2.y, size, size);
      /* 尾迹只给一部分粒子（约 1/4，上限 1000 条描边），负责速度感 */
      if ((d % 4) === 0) {
        tw0 = size * (5 + (d % 5) * 2.6);
        ctx.strokeStyle = dp.c;
        ctx.globalAlpha = dp.al * 0.5;
        ctx.lineWidth = Math.min(1.1, size * 0.6);
        ctx.beginPath();
        ctx.moveTo(p2.x, p2.y);
        ctx.lineTo(p2.x, p2.y - tw0);          /* 尾迹拖在上方，看起来是往下落 */
        ctx.stroke();
      }
    }

    /* 2) 星点：小光晕 + 一点点闪烁 */
    var m, mo, mp, tw2, halo2, msize;
    for (m = 0; m < motes.length; m++) {
      mo = motes[m];
      mp = project(mo, t);
      if (mp.x < -30 || mp.x > W + 30 || mp.y < -30 || mp.y > H + 30) continue;
      msize = mo.sm;
      tw2 = 0.72 + 0.28 * Math.sin(t * mo.tws + mo.tw);
      halo2 = msize * 3.6;
      ctx.globalAlpha = mo.al * 0.22 * tw2;
      ctx.drawImage(sprite(mo.hue), mp.x - halo2, mp.y - halo2, halo2 * 2, halo2 * 2);
      ctx.globalAlpha = mo.al * tw2;
      ctx.fillStyle = 'hsla(' + mo.hue + ',52%,92%,1)';
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, msize * 0.5, 0, 6.283185307);
      ctx.fill();
    }

    /* 2.5) 飞机大战这一层：压在星尘之上，标签之下 */
    drawGame(t);

    /* 3) 标签光点与文章碎屑：屏上位置顺手记到对象上，供悬停 / 点击拾取 */
    var hover = null, i, b, bp, bsize;
    for (i = 0; i < bodies.length; i++) {
      b = bodies[i];
      bp = project(b, t);
      b._x = bp.x; b._y = bp.y;
      bsize = b.sm;
      b._s = bsize;
      if (bp.x < -40 || bp.x > W + 40 || bp.y < -40 || bp.y > H + 40) continue;

      if (b.kind === 'post') {
        ctx.globalAlpha = b.al;
        ctx.fillStyle = 'hsl(' + b.hue + ',38%,84%)';
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, bsize * 0.5, 0, 6.283185307);
        ctx.fill();
      } else {
        var twk = 0.82 + 0.18 * Math.sin(t * 1.1 + b.tw);
        var halo3 = bsize * 3;
        ctx.globalAlpha = 0.2 * twk;
        ctx.drawImage(sprite(b.hue), bp.x - halo3, bp.y - halo3, halo3 * 2, halo3 * 2);
        ctx.globalAlpha = 0.8 * twk;
        ctx.drawImage(sprite(b.hue), bp.x - bsize, bp.y - bsize, bsize * 2, bsize * 2);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = 'rgba(255, 250, 238, 0.9)';
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, Math.min(1.1, bsize * 0.3), 0, 6.283185307);
        ctx.fill();
      }

      if (st.mouseX > -900) {
        var hitR = Math.max(14, bsize * 2.8);
        var dx = bp.x - st.mouseX, dy = bp.y - st.mouseY;
        if (dx * dx + dy * dy < hitR * hitR) {
          if (!hover || bsize > hover.k) hover = { b: b, x: bp.x, y: bp.y, k: bsize };
        }
      }
    }

    st.hover = hover ? hover.b : null;

    /* 4) 悬停：细环 + 名称气泡 */
    if (hover) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'hsla(' + hover.b.hue + ',58%,84%,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, Math.min(12, Math.max(6, hover.b._s * 1.8)), 0, 6.283185307);
      ctx.stroke();
      drawTip(hover);
    }

    /* 5) 点击冲击波 + 闪光 */
    drawEffects();
    ctx.globalAlpha = 1;
  }

  function drawEffects() {
    var now = performance.now();
    for (var i = ripples.length - 1; i >= 0; i--) {
      var r = ripples[i];
      var age = (now - r.t0) / 1000;
      if (age > 0.9) { ripples.splice(i, 1); continue; }
      var q = age / 0.9;
      ctx.globalAlpha = (1 - q) * 0.8;
      ctx.strokeStyle = 'hsla(' + r.hue + ',72%,84%,1)';
      ctx.lineWidth = 1.4 * (1 - q) + 0.3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + q * r.grow, 0, 6.283185307);
      ctx.stroke();
    }
    for (var j = flashes.length - 1; j >= 0; j--) {
      var f = flashes[j];
      var a2 = (now - f.t0) / 1000;
      if (a2 > 0.6) { flashes.splice(j, 1); continue; }
      var q2 = 1 - a2 / 0.6;
      var rad = f.r * (1 + (1 - q2) * 2.2);
      ctx.globalAlpha = q2 * 0.7;
      ctx.drawImage(sprite(f.hue), f.x - rad * 3, f.y - rad * 3, rad * 6, rad * 6);
    }
    ctx.globalAlpha = 1;
  }

  function drawTip(hit) {
    var txt = hit.b.label || '';
    var sub = hit.b.sub || '';
    /* 标签名统一成「07-多租户…」这种连字符，气泡里换成「·」更好读 */
    txt = txt.replace(/^(\d+)-/, '$1·');
    ctx.font = '500 12px "Noto Serif SC","Songti SC","Noto Sans SC",serif';
    var tw = ctx.measureText(txt).width;
    var padX = 9, padY = 6, hgt = sub ? 30 : 21;
    var bx = Math.min(W - tw - 26, Math.max(6, hit.x - tw / 2 - padX));
    var by = Math.max(6, hit.y - Math.min(14, hit.b._s || 4) - 14 - hgt);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = 'rgba(6, 11, 18, 0.86)';
    ctx.beginPath();
    ctx.roundRect(bx, by, tw + padX * 2, hgt, 7);
    ctx.fill();
    ctx.strokeStyle = 'hsla(' + hit.b.hue + ',48%,74%,0.34)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'hsl(' + hit.b.hue + ',42%,88%)';
    ctx.textBaseline = 'top';
    ctx.fillText(txt, bx + padX, by + padY);
    if (sub) {
      ctx.font = '11px "Noto Sans SC","PingFang SC",system-ui,sans-serif';
      ctx.fillStyle = 'rgba(226, 214, 190, 0.66)';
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
    if (window.StarryBlinds) window.StarryBlinds.reveal(wrap);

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

  /* 光点上的标签 → 右栏 */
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
    /* 2026-12-03：标签清单统一走 /tag-index.json（tag-swap.js），
       不再抓标签页里的 .post-item —— 那套标签页早改版，抓不到就是空清单 */
    if (window.StarmapTagSwap && window.StarmapTagSwap.open(name)) return;
    if (window.StarmapOpenList) window.StarmapOpenList({ title: name, href: href });
  }

  /* 对外接口：任何入口想把一批文章铺到坐标矩阵，都调这个
     opt = { title, items?, href?, hue? } —— 给了 items 直接铺，
     只给 href 就去抓那页的 .post-item（结果按 href 缓存） */
  window.StarmapOpenList = function (opt) {
    if (!opt || !opt.title) return false;
    var hue = opt.hue != null ? opt.hue
      : HUES[Math.floor(hash01(opt.title + ':h') * HUES.length) % HUES.length];
    var href = opt.href || '';
    var items = opt.items || (href ? hotCache[href] : null) || null;

    var api = openPanel(leftPanel, {
      title: opt.title,
      hue: hue,
      count: items ? items.length : null,
      compact: true,
      backText: '返回索引矩阵',
      loading: !items,
      loadingText: '扫描节点 · 读取文章轨道'
    });
    if (!api) return false;
    if (items) { api.setItems(items); return true; }
    if (!href) { api.setItems([]); return true; }

    fetch(href, { credentials: 'same-origin' })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var list = [];
        doc.querySelectorAll('.post-item').forEach(function (el) {
          var link = el.querySelector('a[href]');
          if (!link) return;
          var dateEl = el.querySelector('span');
          list.push({
            url: link.getAttribute('href'),
            title: (link.textContent || '').trim(),
            date: dateEl ? (dateEl.textContent || '').trim() : ''
          });
        });
        hotCache[href] = list;
        if (!api.isAlive()) return;
        api.setItems(list);
      })
      .catch(function () {
        if (!api.isAlive()) return;
        api.setItems([]);
      });
    return true;
  };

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
        /* 标签光点：展开右侧星轨菜单；碎屑（文章）：直接进阅读器 */
        if (b.kind === 'tag') {
          logUser('定位标签 · ' + (b.label || b.tagName) + '（' + ((tagPosts[b.tagName] || []).length) + ' 篇）', 'TAG');
          openRainPanel(b);
        } else if (b.href && b.href !== '#') {
          logUser('打开 ' + (b.label || b.href), 'normal');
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

  /* 滚轮：调飞行速度（上滚加速、下滚减速） */
  cv.addEventListener('wheel', function (e) {
    e.preventDefault();
    st.speedTarget = Math.max(0.4, Math.min(2.2, st.speedTarget - e.deltaY * 0.0014));
  }, { passive: false });

  /* 调试/复用出口：其它模块（星图手记、乐园）也可以写同款操作日志 */
  window.StarmapLogUser = logUser;
  window.StarmapPick = pick;
  window.StarmapBodies = function () { return bodies; };

  /* 点击拾取：用上一帧记下的屏幕位置，挑离鼠标最近的那颗 */
  function pick(mx, my) {
    var best = null;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      if (b._x == null) continue;
      var rad = Math.min(24, Math.max(13, b._s * 2.6));
      var dx = b._x - mx, dy = b._y - my;
      var d2 = dx * dx + dy * dy;
      if (d2 > rad * rad) continue;
      if (!best || d2 < best.d) best = { b: b, d: d2, x: b._x, y: b._y, k: b._s };
    }
    return best;
  }

  /* 2026-12-03：雷达区点星球 / 点星轨条目时，先在右侧「信息日志」写一条真实操作，
     与模拟日志同排版（时间 | 竖线 | 级别 | 正文 + 悬浮操作） */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function logUser(text, level) {
    if (!text) return;
    var host = document.querySelector('.log-list .log-scroller') ||
               document.querySelector('.log-box') ||
               document.querySelector('.log-list');
    if (!host) return;
    var d = new Date();
    var full = d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    var item = document.createElement('div');
    item.className = 'log-item log-item-user log-item-normal';
    item.dataset.ts = full;
    item.innerHTML =
      '<span class="log-time" title="' + full + '">' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + '</span>' +
      '<span class="log-sep"></span>' +
      '<span class="log-tag">' + (level || '操作') + '</span>' +
      '<span class="log-text"></span>' +
      '<span class="log-date">' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + '</span>' +
      '<span class="log-actions">' +
        '<button type="button" class="log-act" data-act="view">查看详情</button>' +
        '<button type="button" class="log-act" data-act="copy">复制</button>' +
      '</span>';
    item.querySelector('.log-text').textContent = text;
    if (window.StarmapLogAppend) window.StarmapLogAppend(item);
    else host.appendChild(item);
    var rows = host.querySelectorAll('.log-item-user');
    if (rows.length > 12) rows[0].remove();
    if (typeof host.scrollTop === 'number') host.scrollTop = host.scrollHeight;
  }
  function burst(hit) {
    var now = performance.now();
    var hue = hit.b.hue;
    for (var i = 0; i < 3; i++) {
      ripples.push({ x: hit.x, y: hit.y, t0: now + i * 90, r0: 5, grow: 46 + i * 22, hue: hue });
    }
    flashes.push({ x: hit.x, y: hit.y, t0: now, r: Math.min(14, Math.max(6, hit.k * 1.8)), hue: hue });
  }

  /* ---------- 启动 ---------- */
  measure();
  window.addEventListener('resize', measure);

  /* 性能开关（2026-12-03）：
     1) 系统开了「减少动态效果」→ 只静态画一帧，不跑 rAF 循环；
     2) 雷达区滚出视口 → 循环空转跳过，回来立刻续上；
     两条都只为少占 CPU，不影响悬停 / 点击。 */
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var onScreen = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      onScreen = entries[0].isIntersecting;
      if (onScreen) last = 0;
    }, { threshold: 0.01 }).observe(root);
  }
  /* 尺寸变化（首屏 grid 落位、收起侧栏、窗格拖动）都重新量一次，别让画布停在 0 尺寸 */
  if ('ResizeObserver' in window) {
    new ResizeObserver(function () {
      if (measure() && reduceMotion) render(performance.now());
    }).observe(root);
  }

  if (reduceMotion) {
    FLY = 0;
    render(performance.now());
    cv.addEventListener('pointermove', function () { render(performance.now()); });
    cv.addEventListener('pointerleave', function () { render(performance.now()); });
  } else {
    requestAnimationFrame(frame);
  }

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

  /* 兜底：窗口被挡住 / 后台时浏览器会挂起 rAF，用定时器补帧，否则切回来画面是僵的
     减少动态效果模式下没有循环，这里也跟着停，别白烧 CPU */
  if (!reduceMotion) {
    setInterval(function () {
      if (performance.now() - lastDrawn > 380) step(performance.now());
    }, 220);
  }

  window.__cloud = st;   /* 调试口子：看速度 / 悬停状态 */
  st.bodies = bodies;    /* 调试口子：看每个光点的屏上坐标 */
})();
