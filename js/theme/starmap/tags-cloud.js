/**
  ============================================
  星迹索引 · 雷达区（/tags/）
  文件：source/js/theme/starmap/tags-cloud.js
  作用：雷达区的 canvas 层。2026-12-07 按需求去掉「诗云」星场（4200 粒细尘 +
        150 颗星点 + 约 560 颗文章碎屑），只保留：
        · 标签光点（带名字与篇数，可悬停 / 可点击）
        · 飞机大战背景演出（小机自动开火、敌机下压）
        数据改为读 window.STARMAP_POSTS，不再遍历隐藏的 .tag-dataset DOM。
  依赖：tags.njk 注入的 window.STARMAP_POSTS（缺省时回退旧 DOM 结构）
  性能口径：每帧只画 57 个标签 + 十余架敌机与子弹，帧率封顶 30fps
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
  /* 文章清单来自 tags.njk 内联脚本解析出的 window.STARMAP_POSTS —— 页面里不再有
     1335 个 .tag-post-data 节点，这里也就少了一轮 DOM 遍历。
     旧 DOM 结构留作兜底：别的页面若没注入全局数据，仍能照旧工作 */
  (function () {
    var SP = window.STARMAP_POSTS;
    if (SP && SP.all && SP.all.length) {
      SP.all.forEach(function (p) {
        if (!p.url) return;
        var item = {
          url: p.url,
          title: p.title || '',
          date: p.date || '',
          tag: p.tag,
          hue: (tagIndex[p.tag] || {}).hue != null ? tagIndex[p.tag].hue : 190
        };
        posts.push(item);
        (tagPosts[p.tag] = tagPosts[p.tag] || []).push(item);
      });
      return;
    }
    var ds = document.querySelector('.tag-dataset');
    if (!ds) return;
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
  })();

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

  /* ---------- 云气：细尘层 ----------
     2026-12-07 按需求去掉「诗云」：4200 粒细尘 + 1050 条尾迹描边是这块最贵的开销
     （每秒三十万次 canvas 调用），只留下标签光点和飞机大战。
     以后想加回来，把 DUST_N 调大即可，下面的生成/推进/绘制逻辑都还在。 */
  var DUST_N = 0;
  var dust = [];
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

  /* ---------- 星点：比细尘亮一档，带极小光晕，会轻轻闪 ----------
     同样属于「诗云」的装饰层，已随细尘一起关掉（MOTE_N = 0） */
  var MOTE_N = 0;
  var motes = [];
  for (var m0 = 0; m0 < MOTE_N; m0++) {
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

  /* ---------- 标签光点 + 文章碎屑 ----------
     碎屑（每篇一颗粒）也属于「诗云」的铺底，一并关掉；
     标签光点保留 —— 它们是雷达区里唯一能点的入口 */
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

  /* 2026-12-07 去「诗云」：约 560 颗文章碎屑不再生成。保留这段循环形态，
     需要时可把 KEEP_POSTS 改回 true，抽样逻辑原样可用 */
  var KEEP_POSTS = false;
  if (KEEP_POSTS) posts.forEach(function (p) {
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

  /* ---------- 飞机大战：双管战机 + 氮气 + 导弹（B 方案） ----------
     2026-12-08 大改：
       · 战机可在整块雷达区自由飞行，双管连射，不死之身（中弹只白闪 + 抖一下）
       · 特技：氮气短冲（0.8s、移速 ×1.9、2.5s 冷却）、导弹（追踪最近敌机 →
         全屏连锁爆破 + 屏震 + 白闪，8s 冷却）
       · 敌机会朝玩家发慢速弹幕；场上还有空间站 / 陨石 / 炮塔，挡子弹也挡路
       · 默认 AI 自动作战，点右上角小圆钮才把操控交给访客，10s 无操作自动交还 ——
         这样标签点选、页面滚动、键盘快捷键一律不受影响
     坐标统一用像素，全部对象池 + 离屏 sprite，每帧额外调用控制在 120 次内 */
  var gameT = 0;
  var ship = { x: 0, y: 0, vx: 0, vy: 0, fire: 0.2, hit: 0, tilt: 0 };
  var bullets = [], foes = [], ebullets = [], missiles = [], chain = [], trail = [];
  var GAME_FIRE = 0.09, GAME_BSPD = 260, FOE_N = 9;
  var LANES = [0.18, 0.4, 0.62, 0.84];      /* 四条航道，天然形成队列感 */
  var gm = {
    mode: 'auto',            /* auto | manual */
    keys: {},
    lastInput: 0,
    nitro: 0, nitroCd: 0, diff: 0,
    misCd: 6,
    btnHover: false,
    shake: 0,
    white: 0
  };

  /* 我方战机：俯视三角翼，翼展 26 / 全长 35，机头朝上 */
  var SHIP_PATH = (function () {
    var p = new Path2D();
    p.moveTo(0, -18);
    p.lineTo(1.6, -11);
    p.lineTo(1.4, -4.5);
    p.lineTo(5.4, -1.2);
    p.lineTo(12.6, 6.2);
    p.lineTo(13.2, 8.4);
    p.lineTo(4.6, 6.6);
    p.lineTo(3.4, 11.4);
    p.lineTo(5.4, 13.2);
    p.lineTo(5.4, 14.4);
    p.lineTo(1.8, 13.4);
    p.lineTo(1.8, 17);
    p.lineTo(-1.8, 17);
    p.lineTo(-1.8, 13.4);
    p.lineTo(-5.4, 14.4);
    p.lineTo(-5.4, 13.2);
    p.lineTo(-3.4, 11.4);
    p.lineTo(-4.6, 6.6);
    p.lineTo(-13.2, 8.4);
    p.lineTo(-12.6, 6.2);
    p.lineTo(-5.4, -1.2);
    p.lineTo(-1.4, -4.5);
    p.lineTo(-1.6, -11);
    p.closePath();
    return p;
  })();

  /* 敌机 A：宽翼侦察机（翼展大、机身短），机头朝下 */
  var FOE_A = (function () {
    var p = new Path2D();
    p.moveTo(0, 9.6);
    p.lineTo(1.8, 2.4);
    p.lineTo(9.6, -0.6);
    p.lineTo(9.9, -2.4);
    p.lineTo(2.2, -4.2);
    p.lineTo(2.2, -7.0);
    p.lineTo(4.0, -8.6);
    p.lineTo(4.0, -9.6);
    p.lineTo(0, -8.4);
    p.lineTo(-4.0, -9.6);
    p.lineTo(-4.0, -8.6);
    p.lineTo(-2.2, -7.0);
    p.lineTo(-2.2, -4.2);
    p.lineTo(-9.9, -2.4);
    p.lineTo(-9.6, -0.6);
    p.lineTo(-1.8, 2.4);
    p.closePath();
    return p;
  })();

  /* 敌机 B：尖头战斗机（后掠翼、翼展窄），机头朝下 */
  var FOE_B = (function () {
    var p = new Path2D();
    p.moveTo(0, 10.4);
    p.lineTo(1.5, 2.0);
    p.lineTo(6.6, -1.6);
    p.lineTo(7.4, -3.2);
    p.lineTo(2.0, -4.4);
    p.lineTo(2.0, -7.6);
    p.lineTo(3.4, -9.0);
    p.lineTo(0, -8.2);
    p.lineTo(-3.4, -9.0);
    p.lineTo(-2.0, -7.6);
    p.lineTo(-2.0, -4.4);
    p.lineTo(-7.4, -3.2);
    p.lineTo(-6.6, -1.6);
    p.lineTo(-1.5, 2.0);
    p.closePath();
    return p;
  })();

  function newFoe(seeded) {
    var lane = LANES[Math.floor(rnd() * LANES.length)];
    /* 同一航道排队：新机放在该航道最上方那架之前一截，避免叠成一团 */
    var top = H + 240, j;
    for (j = 0; j < foes.length; j++) {
      if (foes[j].lane === lane && foes[j].y < top) top = foes[j].y;
    }
    var y;
    if (seeded) {
      y = rnd() * H * 0.78;
      var guard = 0;
      while (guard++ < 8 && y > H * 0.1 && nearLane(lane, y)) y -= H * 0.22;
    } else {
      y = Math.min(top - H * (0.2 + rnd() * 0.14), -30);
    }
    var q = rnd();
    return {
      lane: lane,
      x: lane * W,
      y: y,
      stopY: H * (0.16 + rnd() * 0.3),
      s: 1.7 + rnd() * 0.8,              /* 路径本身约 20px，乘上这个 → 翼展 28~44px */
      v: 0.8 + rnd() * 0.45,
      sw: rnd() * 6.283,
      kind: rnd() < 0.55 ? 0 : 1,        /* 0 = 宽翼侦察机，1 = 尖头战斗机 */
      beh: q < 0.34 ? 'hover' : (q < 0.68 ? 'snake' : 'dash'),
      fire: 0.5 + rnd() * 2.4,
      hue: 204 + Math.round(rnd() * 20)
    };
  }

  function nearLane(lane, y) {
    for (var j = 0; j < foes.length; j++) {
      if (foes[j].lane === lane && Math.abs(foes[j].y - y) < H * 0.14) return true;
    }
    return false;
  }

  /* 首次进屏：摆好战机与敌机（W/H 有值之后才跑） */
  var gameReady = false;
  function ensureGame() {
    if (gameReady || W <= 2 || H <= 2) return;
    gameReady = true;
    ship.x = W * 0.5;
    ship.y = H * 0.76;
    for (var i = 0; i < FOE_N; i++) foes.push(newFoe(true));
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
    ensureGame();
    buildStarfield();
    return true;
  }

  /* ---------- 背景星空：静态层，尺寸变化时烘焙一次，之后每帧一次 drawImage ----------
     和原来 4200 粒「涌来」的诗云不同：这批星点固定不动，只做底色与层次 */
  var starLayer = document.createElement('canvas');
  var starG = starLayer.getContext('2d');
  var flickers = [];                        /* 抽 14 颗会呼吸的，每帧叠一层 */

  function buildStarfield() {
    if (W <= 2 || H <= 2) return;
    starLayer.width = Math.round(W * DPR);
    starLayer.height = Math.round(H * DPR);
    starG.setTransform(DPR, 0, 0, DPR, 0, 0);
    starG.clearRect(0, 0, W, H);

    /* 两团极淡星云，给深色底一点层次；只在重建时画一次（全部冷色，避免暖褐感） */
    var clouds = [
      { x: W * 0.24, y: H * 0.18, r: Math.max(W, H) * 0.34, h: 192, a: 0.055 },
      { x: W * 0.78, y: H * 0.72, r: Math.max(W, H) * 0.30, h: 216, a: 0.05 }
    ];
    for (var c = 0; c < clouds.length; c++) {
      var cl = clouds[c];
      var cg = starG.createRadialGradient(cl.x, cl.y, 0, cl.x, cl.y, cl.r);
      cg.addColorStop(0, 'hsla(' + cl.h + ',70%,72%,' + cl.a + ')');
      cg.addColorStop(0.5, 'hsla(' + cl.h + ',70%,64%,' + cl.a * 0.4 + ')');
      cg.addColorStop(1, 'hsla(' + cl.h + ',70%,60%,0)');
      starG.fillStyle = cg;
      starG.fillRect(cl.x - cl.r, cl.y - cl.r, cl.r * 2, cl.r * 2);
    }

    /* 静态星点 110 颗：三档亮度，少数带十字光芒 */
    flickers.length = 0;
    for (var i = 0; i < 110; i++) {
      var x = rnd() * W, y = rnd() * H;
      var q = rnd();
      var r = q < 0.72 ? 0.55 : (q < 0.94 ? 0.95 : 1.5);
      var a = q < 0.72 ? 0.32 : (q < 0.94 ? 0.55 : 0.8);
      var hue = rnd() < 0.76 ? 190 : (rnd() < 0.55 ? 210 : 272);
      starG.globalAlpha = a;
      starG.fillStyle = 'hsl(' + hue + ',62%,88%)';
      starG.fillRect(x, y, r, r);
      if (r > 1.3) {
        starG.globalAlpha = a * 0.45;
        starG.fillRect(x - 2, y + r * 0.4, 5, 0.6);
        starG.fillRect(x + r * 0.4, y - 2, 0.6, 5);
      }
      if (i % 8 === 0 && flickers.length < 14) {
        flickers.push({ x: x, y: y, r: r, ph: rnd() * 6.283, sp: 0.6 + rnd() * 0.9, hue: hue });
      }
    }
    starG.globalAlpha = 1;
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
  /* 帧率封顶 30fps：去掉细尘后画面只剩匀速下落的标签和飞机大战，
     30fps 与 60fps 肉眼分辨不出，CPU 时间直接减半 */
  var FRAME_MS = 1000 / 30;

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
    /* dt 下限夹 0：切标签页回来、系统休眠、或某些无头/虚拟时钟环境里
       rAF 时间戳会往回跳，负的 dt 会让子弹和敌机倒着飞出画布 */
    var dt = last ? Math.min(0.05, Math.max(0, (ts - last) / 1000)) : 0.016;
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

    /* 鼠标压在光点上时只冻结光点下落（方便点开标签）；
       游戏层必须照常推进，否则接管后鼠标停在画布上，整个战场会僵住 */
    if (!st.hover) {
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
    }

    updateGame(dt);
  }

  /* ---------- 游戏状态推进：操控 / 射击 / 敌机 / 弹幕 / 导弹 / 难度 ---------- */
  function setMode(m) {
    gm.mode = m;
    gm.keys = {};
    gm.lastInput = gameT;
    /* 刚接管先给一发导弹，别让人按 X 半天没反应 */
    if (m === 'manual') gm.misCd = 0;
  }

  /* 险情判定：数一数有多少颗敌弹正朝我方收拢，左右被夹住才算「躲不开」 */
  function threatLevel() {
    var n = 0, l = 0, r = 0, R2 = 20000;   /* 只看 141px 内 */
    for (var i = 0; i < ebullets.length; i++) {
      var eb = ebullets[i];
      var dx = ship.x - eb.x, dy = ship.y - eb.y;
      var d2 = dx * dx + dy * dy;
      if (d2 > R2) continue;
      var sp = Math.sqrt(eb.vx * eb.vx + eb.vy * eb.vy) || 1;
      /* 弹速在「弹→机」方向上的投影，越正说明越是在往身上撞 */
      if ((dx * eb.vx + dy * eb.vy) / sp > 55) {
        n++;
        if (dx > 0) l++; else r++;
      }
    }
    return { n: n, both: l > 0 && r > 0 };
  }

  function fireMissiles() {
    for (var i = 0; i < 2; i++) {
      missiles.push({ x: ship.x + (i ? 8 : -8), y: ship.y - 10, a: -1.5707963, v: 250, t: 0 });
    }
    /* 手动按 X 8s 冷却；AI 救援弹 14s，别变成无脑清屏 */
    gm.misCd = gm.mode === 'manual' ? 8 : 14;
    gm.lastInput = gameT;
  }

  /* 导弹命中 → 全屏连锁：从离玩家最近的开始，60ms 一架依次点爆 */
  function chainBlast() {
    var now = gameT, i;
    var order = [];
    for (i = 0; i < foes.length; i++) order.push({ f: foes[i], d: Math.abs(foes[i].y - ship.y) });
    order.sort(function (a, b) { return a.d - b.d; });
    for (i = 0; i < order.length; i++) chain.push({ f: order[i].f, t: now + 0.06 + i * 0.06 });
    gm.shake = 9;
    gm.white = 0.9;
    boom(ship.x, ship.y - 46, 48, 1.5);
  }

  function updateGame(dt) {
    gameT += dt;
    if (W <= 2 || H <= 2) return;
    if (!gameReady) ensureGame();
    /* 战场压力：150 秒爬满，敌机变多、弹幕变密、下落变快，但不改美术成本 */
    gm.diff = Math.min(1, gameT / 150);

    if (ship.hit > 0) ship.hit -= dt;
    if (gm.shake > 0) gm.shake = Math.max(0, gm.shake - dt * 26);
    if (gm.white > 0) gm.white = Math.max(0, gm.white - dt * 2.2);
    if (gm.nitro > 0) gm.nitro -= dt;
    if (gm.nitroCd > 0) gm.nitroCd -= dt;
    if (gm.misCd > 0) gm.misCd -= dt;

    var i, j, b, bb, f, ff, dx, dy, d2;

    /* ---------- 1) 操控 ---------- */
    var k = gm.keys, kx = 0, ky = 0;
    if (gm.mode === 'manual') {
      kx = (k.a || k.arrowleft ? -1 : 0) + (k.d || k.arrowright ? 1 : 0);
      ky = (k.w || k.arrowup ? -1 : 0) + (k.s || k.arrowdown ? 1 : 0);
      /* 10 秒没碰键就交还 AI，免得访客走了之后还在"手动"空转 */
      if (gameT - gm.lastInput > 10) setMode('auto');
    }

    if (gm.mode === 'manual' && (kx || ky)) {
      var kl = Math.sqrt(kx * kx + ky * ky);
      var spd = 236 * (gm.nitro > 0 ? 1.9 : 1);
      ship.vx += (kx / kl * spd - ship.vx) * Math.min(1, dt * 14);
      ship.vy += (ky / kl * spd - ship.vy) * Math.min(1, dt * 14);
    } else if (gm.mode === 'manual') {
      ship.vx *= Math.max(0, 1 - dt * 6);
      ship.vy *= Math.max(0, 1 - dt * 6);
    } else {
      /* AI：正弦巡航 + 躲弹，够看清"在躲"，也不贵 */
      var tgx = W * 0.5 + Math.sin(gameT * 0.42) * W * 0.2;
      var tgy = H * 0.7 + Math.sin(gameT * 0.31) * H * 0.08;
      var ax = 0, ay = 0;
      for (i = 0; i < ebullets.length; i++) {
        bb = ebullets[i];
        dx = ship.x - bb.x; dy = ship.y - bb.y;
        d2 = dx * dx + dy * dy;
        if (d2 < 14000) {
          ax += dx / (d2 + 90) * 9000;
          ay += dy / (d2 + 90) * 9000;
        }
      }
      var wantX = Math.max(20, Math.min(W - 20, tgx + ax));
      var wantY = Math.max(24, Math.min(H - 24, tgy + ay));
      ship.vx += ((wantX - ship.x) * 2.4 - ship.vx) * Math.min(1, dt * 4);
      ship.vy += ((wantY - ship.y) * 2.4 - ship.vy) * Math.min(1, dt * 4);
    }

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 16) { ship.x = 16; ship.vx = 0; }
    if (ship.x > W - 16) { ship.x = W - 16; ship.vx = 0; }
    if (ship.y < 24) { ship.y = 24; ship.vy = 0; }
    if (ship.y > H - 34) { ship.y = H - 34; ship.vy = 0; }

    ship.tilt = Math.max(-0.24, Math.min(0.24, ship.vx * 0.0012));

    /* 氮气拖影：只保留 3 帧 */
    if (gm.nitro > 0) {
      trail.push({ x: ship.x, y: ship.y, tilt: ship.tilt, t: performance.now() });
      while (trail.length > 3) trail.shift();
    } else if (trail.length) {
      trail.length = 0;
    }

    /* ---------- 2) 双管连射 ---------- */
    ship.fire -= dt;
    if (ship.fire <= 0 && bullets.length < 40) {
      ship.fire = GAME_FIRE * (gm.nitro > 0 ? 0.72 : 1);
      bullets.push({ x: ship.x - 9.5, y: ship.y - 17, vy: -GAME_BSPD });
      bullets.push({ x: ship.x + 9.5, y: ship.y - 17, vy: -GAME_BSPD });
    }
    for (i = bullets.length - 1; i >= 0; i--) {
      bb = bullets[i];
      bb.y += bb.vy * dt;
      if (bb.y < -30) { bullets.splice(i, 1); continue; }
    }

    /* ---------- 3) 导弹：只有躲不开的时候才放（自动保命），手动态也可按 X 主动放 ---------- */
    var th = threatLevel();
    if (gm.misCd <= 0 && th.n >= 3 && th.both) fireMissiles();
    for (i = missiles.length - 1; i >= 0; i--) {
      var ms = missiles[i], tgt = null, best = 1e9;
      for (f = 0; f < foes.length; f++) {
        ff = foes[f];
        var md = (ff.x - ms.x) * (ff.x - ms.x) + (ff.y - ms.y) * (ff.y - ms.y);
        if (md < best) { best = md; tgt = ff; }
      }
      if (tgt) {
        var want = Math.atan2(tgt.y - ms.y, tgt.x - ms.x);
        var da = want - ms.a;
        while (da > 3.1415926) da -= 6.283185307;
        while (da < -3.1415926) da += 6.283185307;
        ms.a += Math.max(-3.2 * dt, Math.min(3.2 * dt, da));
      }
      ms.x += Math.cos(ms.a) * ms.v * dt;
      ms.y += Math.sin(ms.a) * ms.v * dt;
      ms.t += dt;
      var hitTgt = tgt && (tgt.x - ms.x) * (tgt.x - ms.x) + (tgt.y - ms.y) * (tgt.y - ms.y) < 340;
      if (hitTgt) {
        boom(ms.x, ms.y, 48, 1.3);
        missiles.splice(i, 1);
        chainBlast();
      } else if (ms.x < -40 || ms.x > W + 40 || ms.y < -50 || ms.y > H + 50 || ms.t > 4) {
        missiles.splice(i, 1);
      }
    }

    /* 连锁引爆队列 */
    for (i = chain.length - 1; i >= 0; i--) {
      if (gameT >= chain[i].t) {
        var at = foes.indexOf(chain[i].f);
        if (at >= 0) {
          ff = foes[at];
          boom(ff.x, ff.y, ff.hue, ff.s * 1.1);
          foes.splice(at, 1);
        }
        chain.splice(i, 1);
      }
    }

    /* ---------- 4) 敌机 ---------- */
    for (f = foes.length - 1; f >= 0; f--) {
      ff = foes[f];
      ff.sw += dt * 1.3;
      var fspd = 1 + gm.diff * 0.35;
      if (ff.beh === 'hover') {
        if (ff.y < ff.stopY) ff.y += dt * 62 * ff.v * fspd;
        ff.x = ff.lane * W + Math.sin(ff.sw * 0.9) * W * 0.1;
      } else if (ff.beh === 'snake') {
        ff.y += dt * 58 * ff.v * fspd;
        ff.x = ff.lane * W + Math.sin(ff.sw * 1.7) * W * 0.15;
      } else {
        ff.y += dt * 82 * ff.v * fspd;
        ff.x = ff.lane * W + Math.sin(ff.sw) * W * 0.02;
      }

      /* 朝玩家发慢弹，好躲 */
      ff.fire -= dt;
      if (ff.fire <= 0 && ff.y > 24 && ff.y < H * 0.85 && ebullets.length < 34 + Math.round(gm.diff * 44)) {
        ff.fire = ((ff.beh === 'hover' ? 1.5 : 2.6) + rnd() * 0.9) * (1 - gm.diff * 0.38);
        var ang = Math.atan2(ship.y - ff.y, ship.x - ff.x);
        ebullets.push({ x: ff.x, y: ff.y + 10, vx: Math.cos(ang) * 92, vy: Math.sin(ang) * 92, hue: ff.hue });
      }

      var gone = false;

      /* 撞玩家：不死之身，只白闪 + 抖 */
      var sdx = ff.x - ship.x, sdy = ff.y - ship.y;
      if (sdx * sdx + sdy * sdy < (14 + ff.s * 7) * (14 + ff.s * 7)) {
        boom(ff.x, ff.y, ff.hue, ff.s * 0.9);
        foes.splice(f, 1);
        ship.hit = 0.42;
        gm.white = Math.max(gm.white, 0.32);
        gm.shake = 5;
        continue;
      }

      /* 被双管子弹命中 */
      for (i = bullets.length - 1; i >= 0; i--) {
        bb = bullets[i];
        var dx3 = bb.x - ff.x, dy3 = bb.y - ff.y, rad = ff.s * 8 + 4;
        if (dx3 * dx3 + dy3 * dy3 < rad * rad) {
          bullets.splice(i, 1);
          boom(ff.x, ff.y, ff.hue, ff.s);
          foes.splice(f, 1);
          gone = true;
          break;
        }
      }
      if (gone) continue;

      if (ff.y > H + 70) foes.splice(f, 1);
    }

    /* ---------- 5) 敌弹 ---------- */
    for (i = ebullets.length - 1; i >= 0; i--) {
      var eb = ebullets[i];
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      if (eb.x < -20 || eb.x > W + 20 || eb.y < -20 || eb.y > H + 20) { ebullets.splice(i, 1); continue; }
      var ex = eb.x - ship.x, ey = eb.y - ship.y;
      if (ex * ex + ey * ey < 160) {
        ebullets.splice(i, 1);
        ship.hit = 0.42;
        gm.white = Math.max(gm.white, 0.3);
        gm.shake = 4;
        boom(eb.x, eb.y, 190, 0.6);
        continue;
      }
    }

    /* 敌机打光了就从顶上补，维持 8 架 */
    var foeTarget = 8 + Math.round(gm.diff * 8);
    while (foes.length < foeTarget) foes.push(newFoe(false));
  }

  /* 爆炸碎屑池：命中时迸 4~6 片，顺手把上限压在 48，永不超过一屏 */
  var sparks = [];

  /* 爆炸：冲击环 + 白闪 + 一圈碎屑，全部复用已有数组，不新建特效系统。
     坐标是像素（和游戏层其余部分统一） */
  function boom(x, y, hue, size) {
    var now = performance.now(), k = size || 1;
    ripples.push({ x: x, y: y, t0: now, r0: 2, grow: (22 + rnd() * 12) * k, hue: hue });
    flashes.push({ x: x, y: y, t0: now, r: (4 + rnd() * 2) * k, hue: hue });
    var n = 6 + Math.round(rnd() * 3);
    for (var i = 0; i < n && sparks.length < 56; i++) {
      var a = rnd() * 6.283, sp = (22 + rnd() * 40) * k;
      sparks.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        t0: now, life: 0.24 + rnd() * 0.18,
        hue: hue, w: 1 + rnd() * 0.9
      });
    }
  }

  /* 子弹贴图：白芯 + 暖黄拖尾，一次缓存，之后每帧只 drawImage */
  var bulletSprite = (function () {
    var c = document.createElement('canvas');
    c.width = 5; c.height = 48;
    var g = c.getContext('2d');
    /* 外圈淡金光晕，让弹道在深底上有一层柔边 */
    var halo = g.createLinearGradient(0, 48, 0, 0);
    halo.addColorStop(0, 'rgba(255,190,70,0.05)');
    halo.addColorStop(0.6, 'rgba(255,200,96,0.22)');
    halo.addColorStop(1, 'rgba(255,222,140,0.42)');
    g.fillStyle = halo;
    g.fillRect(0.7, 0, 3.6, 48);
    /* 拖尾主体 + 白芯：尾部留一点实色，段与段之间才不会断成一截截 */
    var grd = g.createLinearGradient(0, 48, 0, 0);
    grd.addColorStop(0, 'rgba(255,196,84,0.42)');
    grd.addColorStop(0.5, 'rgba(255,208,116,0.86)');
    grd.addColorStop(1, 'rgba(255,246,214,1)');
    g.fillStyle = grd;
    g.fillRect(1.9, 0, 1.2, 48);
    g.fillStyle = 'rgba(255,255,250,1)';
    g.fillRect(2.2, 6, 0.6, 38);
    return c;
  })();

  /* 敌弹贴图：红白光点，一眼能和暖金弹道区分开 */
  var ebulletSprite = (function () {
    var s = 16, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(255,244,238,1)');
    grd.addColorStop(0.24, 'rgba(255,152,122,.95)');
    grd.addColorStop(0.62, 'rgba(255,84,72,.32)');
    grd.addColorStop(1, 'rgba(255,70,60,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    return c;
  })();

  function drawGame(t) {
    var i, f, ff, fx, fy, s;

    /* 1) 敌弹：红白光点，速度慢所以看得清 */
    for (i = 0; i < ebullets.length; i++) {
      var eb = ebullets[i];
      ctx.globalAlpha = 0.95;
      ctx.drawImage(ebulletSprite, eb.x - 9, eb.y - 9, 18, 18);
    }

    /* 2) 我方双管弹道 */
    for (i = 0; i < bullets.length; i++) {
      ctx.globalAlpha = 0.95;
      ctx.drawImage(bulletSprite, bullets[i].x - 2.5, bullets[i].y - 34, 5, 38);
    }

    /* 3) 敌机：两种俯视轮廓，暖橙红细线 + 极淡填充 + 尾部冷光 */
    for (f = 0; f < foes.length; f++) {
      ff = foes[f];
      fx = ff.x;
      fy = ff.y;
      if (fy < -60 || fy > H + 60) continue;
      s = ff.s;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(Math.sin(ff.sw) * 0.05);
      ctx.scale(s, s);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = 'hsla(' + ff.hue + ',88%,58%,0.95)';
      ctx.fillStyle = 'hsla(' + ff.hue + ',82%,44%,0.07)';
      ctx.lineWidth = 1.6 / s;
      var path = ff.kind ? FOE_B : FOE_A;
      ctx.fill(path);
      ctx.stroke(path);
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = 'hsla(' + ff.hue + ',90%,76%,1)';
      ctx.fillRect(-1.1, -10.4, 2.2, 2.2);
      ctx.restore();
    }

    /* 4) 导弹：细长弹体 + 亮尾 */
    for (i = 0; i < missiles.length; i++) {
      var ms = missiles[i];
      ctx.save();
      ctx.translate(ms.x, ms.y);
      ctx.rotate(ms.a + 1.5707963);
      ctx.globalAlpha = 0.3;
      ctx.drawImage(sprite(48), -13, -13, 26, 26);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = 'rgba(255,246,214,.95)';
      ctx.fillStyle = 'rgba(255,168,96,.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(2.4, -2);
      ctx.lineTo(2.4, 6);
      ctx.lineTo(-2.4, 6);
      ctx.lineTo(-2.4, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = 'rgba(255,214,150,.9)';
      ctx.fillRect(-1.4, 6, 2.8, 6 + Math.abs(Math.sin(t * 22)) * 4);
      ctx.restore();
    }

    /* 5) 氮气残影：只在冲刺时画 3 个淡青剪影 */
    for (i = 0; i < trail.length; i++) {
      var tr = trail[i];
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.rotate(tr.tilt);
      ctx.globalAlpha = 0.09 + i * 0.045;
      ctx.strokeStyle = 'rgba(120,236,255,.9)';
      ctx.fillStyle = 'rgba(0,238,255,.1)';
      ctx.lineWidth = 1.2;
      ctx.fill(SHIP_PATH);
      ctx.stroke(SHIP_PATH);
      ctx.restore();
    }

    /* 6) 我方战机：双管 + 座舱 + 双发尾焰；中弹时闪红 */
    var sx = ship.x, sy = ship.y;
    var hurt = ship.hit > 0 && (Math.floor(ship.hit * 16) % 2 === 0);
    var bobY = Math.sin(t * 1.6) * 1.2;

    ctx.save();
    ctx.translate(sx, sy + bobY);
    ctx.rotate(ship.tilt);
    ctx.globalAlpha = hurt ? 0.34 : 0.26;
    ctx.drawImage(sprite(hurt ? 6 : 48), -32, -32, 64, 64);
    ctx.globalAlpha = 0.97;
    ctx.strokeStyle = hurt ? 'rgba(255,196,196,.95)' : 'rgba(150,242,255,.95)';
    ctx.fillStyle = hurt ? 'rgba(255,120,120,.16)' : 'rgba(0,238,255,.13)';
    ctx.lineWidth = 1.4;
    ctx.fill(SHIP_PATH);
    ctx.stroke(SHIP_PATH);
    /* 双管：机头两侧两道短管 */
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = 'rgba(214,250,255,.75)';
    ctx.fillRect(-6.4, -19, 1.8, 6);
    ctx.fillRect(4.6, -19, 1.8, 6);
    /* 座舱高光 */
    ctx.fillStyle = 'rgba(232,252,255,.9)';
    ctx.beginPath();
    ctx.ellipse(0, -7.2, 1.6, 3.8, 0, 0, 6.283185307);
    ctx.fill();
    ctx.restore();

    /* 尾焰：氮气时更长更亮 */
    var boost = gm.nitro > 0 ? 1.7 : 1;
    var fl = (0.55 + 0.45 * Math.abs(Math.sin(t * 15))) * boost;
    var ax = 3.4, bx = 18 + bobY;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.tilt);
    ctx.globalAlpha = 0.34 * fl;
    ctx.fillStyle = 'hsla(192,100%,70%,1)';
    ctx.fillRect(-ax - 3, bx, 6, 12 + fl * 12);
    ctx.fillRect(ax - 3, bx, 6, 12 + fl * 12);
    ctx.globalAlpha = 0.9 * fl;
    ctx.fillStyle = 'hsla(190,96%,92%,1)';
    ctx.fillRect(-ax - 1, bx, 2, 8 + fl * 7);
    ctx.fillRect(ax - 1, bx, 2, 8 + fl * 7);
    ctx.restore();
  }

  /* 右上角模式钮：AI 自动作战 ↔ 接管操控。点一下切换，手动 10s 无操作自动交还 */
  function modeBtn() {
    return { x: W - 30, y: 28, r: 14 };
  }

  function drawModeBtn() {
    var b = modeBtn(), on = gm.mode === 'manual';
    ctx.save();
    ctx.globalAlpha = gm.btnHover ? 1 : 0.78;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, 6.283185307);
    ctx.fillStyle = on ? 'rgba(0,238,255,.15)' : 'rgba(8,26,36,.5)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = on ? 'rgba(120,246,255,.95)' : 'rgba(96,196,226,.5)';
    ctx.stroke();
    /* 手动：准星；自动：播放三角 */
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = on ? '#8ff6ff' : 'rgba(150,226,242,.9)';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 1.2;
    if (on) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4.2, 0, 6.283185307);
      ctx.moveTo(b.x - 7.4, b.y); ctx.lineTo(b.x - 4.6, b.y);
      ctx.moveTo(b.x + 4.6, b.y); ctx.lineTo(b.x + 7.4, b.y);
      ctx.moveTo(b.x, b.y - 7.4); ctx.lineTo(b.x, b.y - 4.6);
      ctx.moveTo(b.x, b.y + 4.6); ctx.lineTo(b.x, b.y + 7.4);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(b.x - 3.2, b.y - 4.6);
      ctx.lineTo(b.x + 4.6, b.y);
      ctx.lineTo(b.x - 3.2, b.y + 4.6);
      ctx.closePath();
      ctx.fill();
    }
    /* 右上角状态点：AI 淡绿 / 手动亮青 */
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = on ? 'rgba(120,246,255,1)' : 'rgba(130,220,150,.85)';
    ctx.beginPath();
    ctx.arc(b.x + 10, b.y - 10, 1.8, 0, 6.283185307);
    ctx.fill();
    ctx.restore();
  }

  function render(ts) {
    var t = ts / 1000;
    lastDrawn = performance.now();
    ctx.clearRect(0, 0, W, H);

    /* 0) 背景星空：整层贴图一次，再叠 14 颗呼吸星 */
    if (starLayer.width) {
      ctx.globalAlpha = 1;
      ctx.drawImage(starLayer, 0, 0, W, H);
      for (var fk = 0; fk < flickers.length; fk++) {
        var F = flickers[fk];
        ctx.globalAlpha = 0.14 + 0.46 * (0.5 + 0.5 * Math.sin(t * F.sp + F.ph));
        ctx.fillStyle = 'hsl(' + F.hue + ',70%,92%)';
        ctx.fillRect(F.x, F.y, F.r, F.r);
      }
    }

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

    /* 2.5) 飞机大战这一层：压在星尘之上，标签之下。
           中弹 / 导弹爆破只抖这一层，不带着标签和雷达一起晃 */
    ctx.save();
    if (gm.shake > 0.2) {
      var jj = Math.sin(performance.now() / 18) * gm.shake * 0.7;
      ctx.translate(jj, jj * 0.55);
    }
    if (ship.hit > 0.15) {
      var jh = Math.sin(performance.now() / 22) * 1.4 * (ship.hit / 0.42);
      ctx.translate(jh, jh * 0.6);
    }
    drawGame(t);
    ctx.restore();
    /* 中弹红边 + 连锁爆破白闪 */
    if (ship.hit > 0) {
      var hq = ship.hit / 0.42;
      var bh = 3 + 7 * hq;
      ctx.globalAlpha = hq * 0.34;
      ctx.fillStyle = 'rgba(255,84,96,1)';
      ctx.fillRect(0, 0, W, bh);
      ctx.fillRect(0, H - bh, W, bh);
      ctx.globalAlpha = 1;
    }
    if (gm.white > 0) {
      ctx.globalAlpha = gm.white * 0.22;
      ctx.fillStyle = '#d9fbff';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    drawModeBtn();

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
    /* 命中碎屑：抛物线散开，越飞越淡；位置由时间推算，不占状态更新 */
    for (var s2 = sparks.length - 1; s2 >= 0; s2--) {
      var sk = sparks[s2];
      var age2 = (now - sk.t0) / 1000;
      if (age2 > sk.life) { sparks.splice(s2, 1); continue; }
      var q3 = age2 / sk.life;
      var px = sk.x + sk.vx * age2;
      var py = sk.y + sk.vy * age2 + 60 * age2 * age2;
      ctx.globalAlpha = (1 - q3) * 0.85;
      ctx.fillStyle = 'hsla(' + sk.hue + ',82%,' + Math.round(88 - q3 * 22) + '%,1)';
      ctx.fillRect(px, py, sk.w, sk.w);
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

  /* 键盘：只在「接管」状态下才吃游戏键，且指针在雷达区里才 preventDefault，
     免得访客在读文章、按空格翻页时被游戏拦住 */
  document.addEventListener('keydown', function (e) {
    var key = (e.key || '').toLowerCase();
    if (key === 'escape' && openPanelEl) { closePanel(openPanelEl); return; }
    if (gm.mode !== 'manual') return;
    var tgt = e.target;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable)) return;

    if (key === 'shift') {
      if (gm.nitroCd <= 0 && gm.nitro <= 0) { gm.nitro = 0.8; gm.nitroCd = 2.5; }
      gm.lastInput = gameT;
      if (st.inside) e.preventDefault();
      return;
    }
    if (key === 'x') {
      if (gm.misCd <= 0) fireMissiles();
      gm.lastInput = gameT;
      if (st.inside) e.preventDefault();
      return;
    }
    if (key === ' ' || key === 'w' || key === 'a' || key === 's' || key === 'd' || key.indexOf('arrow') === 0) {
      gm.keys[key === ' ' ? 'space' : key] = true;
      gm.lastInput = gameT;
      if (st.inside) e.preventDefault();
    }
  });

  document.addEventListener('keyup', function (e) {
    var key = (e.key || '').toLowerCase();
    if (key === ' ') key = 'space';
    delete gm.keys[key];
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
    var mb = modeBtn();
    var nb = (m.x - mb.x) * (m.x - mb.x) + (m.y - mb.y) * (m.y - mb.y) < (mb.r + 5) * (mb.r + 5);
    if (nb !== gm.btnHover) {
      gm.btnHover = nb;
      cv.style.cursor = nb ? 'pointer' : '';
    }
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
      /* 模式钮优先：点它只切 AI / 接管，不落到标签上 */
      var mb = modeBtn();
      if ((m.x - mb.x) * (m.x - mb.x) + (m.y - mb.y) * (m.y - mb.y) < (mb.r + 5) * (mb.r + 5)) {
        setMode(gm.mode === 'manual' ? 'auto' : 'manual');
        logUser(gm.mode === 'manual' ? '接管战机操控 · WASD 移动 / Shift 氮气 / X 导弹' : '战机交还 AI 自动作战', 'normal');
        render(performance.now());
        try { cv.releasePointerCapture(e.pointerId); } catch (err) {}
        return;
      }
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
  /* 战机状态只读出口（自动化探针用，不参与渲染） */
  window.StarmapGame = function () {
    return {
      mode: gm.mode, x: Math.round(ship.x), y: Math.round(ship.y),
      foes: foes.length, eb: ebullets.length, mis: missiles.length,
      chain: chain.length, nitro: Math.round(gm.nitro * 100) / 100, t: Math.round(last),
      misCd: Math.round(gm.misCd * 100) / 100, vx: Math.round(ship.vx), keys: Object.keys(gm.keys).join('')
    };
  };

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
