/* ===== pc-typewriter.js ===== */
/*
  ============================================
  首页正文打字机入场组件
  文件：pc-typewriter.js
  适用终端：电脑端首页
  作用：正文由下往上依次入场——区域1 打字机逐字打完 → 区域2 再逐字打完 →
        最后标题淡入上浮；上一块没打完时，上面那块保持隐藏
  最后修改：2026-11-11
  ============================================
*/
(function () {
  var left = document.querySelector('.pc-hero-left');
  if (!left) return;

  var l1 = document.querySelector('.pc-lead-dim');
  var l2 = document.querySelector('.pc-lead:not(.pc-lead-dim)');
  var title = document.querySelector('.pc-title');
  if (!l1 || !l2 || !title) return;

  /* 是否播放入场动画：首次进入 / 浏览器刷新 → 播；
     已经逛过别的页面再回首页 → 直接给最终画面（sessionStorage 打标记） */
  var seenKey = 'starry_home_intro_done';
  var navType = 'navigate';
  try {
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (nav && nav.type) navType = nav.type;
  } catch (e) {}
  var seenBefore = false;
  try { seenBefore = sessionStorage.getItem(seenKey) === '1'; } catch (e) {}
  var shouldAnimate = navType === 'reload' || !seenBefore;
  try { sessionStorage.setItem(seenKey, '1'); } catch (e) {}

  /* 区域1 原文里用 <br> 换行，统一转成 \n，靠 white-space: pre-line 还原 */
  var txt1 = l1.innerHTML
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  var txt2 = l2.textContent.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '').trim();

  var reduce = false;
  try {
    reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) {}

  // escapeHtml：打字过程中要不断把已打的片段重新塞回 innerHTML，
  // 先把 & < > 转义，避免正文里的尖括号被当成标签解析
  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* 标题入场：先在雷达区域正中央放大亮出（全屏中部），逐字揭完后
     再沿斜线慢慢缩小、滑回左栏原位。计算全程用 transform，不影响布局。 */
  function revealTitle(noAnim) {
    left.classList.remove('pc-typing');
    title.style.opacity = '1';
    if (noAnim) return;
    /* 一次性闸门：标题打字只允许跑一次，任何情况下都不重播 */
    if (title.dataset.typedOnce === '1') return;
    title.dataset.typedOnce = '1';

    // 局部变量原本叫 l1，与外层 l1（.pc-lead-dim 文案块）同名但指向完全不同，改名避免误用
    var titleLine1 = document.querySelector('.pc-title-line1');
    var art = document.querySelector('.pc-title-art');

    /* 1. 量出「可见笔画」的外框（line1 + 字形图），以及雷达中心，
         按可见外框算放大倍数，避免整块透明余白把标题顶出屏幕 */
    var box = title.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;
    var radar = document.querySelector('.pc-notice-radar');
    var rr = radar ? radar.getBoundingClientRect() : null;
    var cx = rr && rr.width ? rr.left + rr.width / 2 : vw * 0.55;
    var cy = rr && rr.height ? rr.top + rr.height / 2 : vh * 0.5;

    var visLeft = Infinity, visRight = -Infinity, visTop = Infinity, visBottom = -Infinity;
    function addBox(l, t, r, b) {
      if (!(r > l) || !(b > t)) return;
      if (l < visLeft) visLeft = l;
      if (r > visRight) visRight = r;
      if (t < visTop) visTop = t;
      if (b > visBottom) visBottom = b;
    }
    /* line1 的元素盒被左栏撑到整列宽，只有字是真的；量文字本身的范围，
       否则整列空白会被算进放大倍数，标题也会偏左 */
    if (titleLine1) {
      try {
        var range = document.createRange();
        range.selectNodeContents(titleLine1);
        var lr = range.getBoundingClientRect();
        if (lr && lr.width) addBox(lr.left, lr.top, lr.right, lr.bottom);
      } catch (e) {}
    }
    if (art) {
      /* 现在这里是纯文字，元素盒被左栏拉宽会失真，同样只量文字本身 */
      try {
        var arange = document.createRange();
        arange.selectNodeContents(art);
        var arr = arange.getBoundingClientRect();
        if (arr && arr.width) addBox(arr.left, arr.top, arr.right, arr.bottom);
      } catch (e2) {
        var ar = art.getBoundingClientRect();
        addBox(ar.left, ar.top, ar.right, ar.bottom);
      }
    }
    if (!isFinite(visLeft)) addBox(box.left, box.top, box.right, box.bottom);
    var visW = Math.max(1, visRight - visLeft);
    var visH = Math.max(1, visBottom - visTop);
    var visCx = (visLeft + visRight) / 2;
    var visCy = (visTop + visBottom) / 2;

    /* 中屏占屏宽约 54%，同时不超过屏高 60%、不超出视口 88% 宽度，最小 2 倍 */
    var scale = Math.min((vw * 0.54) / visW, (vh * 0.60) / visH, (vw * 0.88) / visW, 5.2);
    scale = Math.max(scale, 2);

    var dx = cx - visCx;
    var dy = cy - visCy;

    title.style.position = 'relative';
    title.style.zIndex = '60';
    /* 飞行途中标题盖在页面中部，别让它拦住底下的链接点击 */
    title.style.pointerEvents = 'none';
    title.style.transformOrigin = (visCx - box.left) + 'px ' + (visCy - box.top) + 'px';
    title.style.transition = 'none';
    /* 不做任何倾斜，只做平移+缩放 */
    title.style.transform =
      'translate(' + dx + 'px,' + dy + 'px) scale(' + scale.toFixed(2) + ')';

    /* 2. 放大态下打字：整段只跑一次 —— WELCOME TO 打完立刻接「时空秘境！」 */
    if (titleLine1) {
      titleLine1.style.animation = 'pcTitleType 0.74s steps(10, end) both';
      window.setTimeout(function () {
        titleLine1.style.animation = 'none';
        titleLine1.style.clipPath = 'none';
        titleLine1.style.webkitClipPath = 'none';
      }, 780);
    }
    if (art) {
      window.setTimeout(function () {
        art.style.animation = 'pcTitleType 0.70s steps(5, end) both';
        /* 揭字结束后必须清掉 clip-path：clip-path 与 mask 叠加时
           Chrome 会按未缩放的盒算遮罩，放大态右侧会被切掉一截 */
        window.setTimeout(function () {
          art.style.animation = 'none';
          art.style.clipPath = 'none';
          art.style.webkitClipPath = 'none';
        }, 740);
      }, 760);
    }

    /* 3. 打完停一小拍，慢慢缩小、平移归位（约 2.6s，无旋转） */
    var flyDelay = 760 + 700 + 460;
    window.setTimeout(function () {
      title.style.transition =
        'transform 2.6s cubic-bezier(0.24, 0.66, 0.26, 1)';
      title.style.transform = 'translate(0px,0px) scale(1)';
    }, flyDelay);

    /* 4. 落地后清掉临时样式，避免残留层叠上下文 */
    window.setTimeout(function () {
      title.style.transition = 'none';
      title.style.transform = '';
      title.style.zIndex = '';
      title.style.position = '';
      title.style.pointerEvents = '';
    }, flyDelay + 2800);
  }

  // typeInto：把 text 逐字写进 el（speed 为基准间隔 ms）。
  // 每帧用「已打片段 + 闪烁光标」重建 innerHTML，打完回调 done；
  // 中文标点后停留 speed*2.4，模拟真人打字的呼吸，不至于匀速到机械
  function typeInto(el, text, speed, done) {
    el.style.opacity = '1';
    el.classList.add('is-typing');
    var i = 0;
    function step() {
      el.innerHTML = escapeHtml(text.slice(0, i)) + '<span class="pc-caret" aria-hidden="true"></span>';
      if (i >= text.length) {
        el.classList.remove('is-typing');
        el.innerHTML = escapeHtml(text);
        if (done) window.setTimeout(done, 280);
        return;
      }
      /* 顿号、逗号处略作停顿，读起来更像真人打字 */
      var ch = text.charAt(i);
      i++;
      var pause = (/[，。！？、]/.test(ch) ? speed * 2.4 : speed);
      window.setTimeout(step, pause);
    }
    step();
  }

  /* 回访态 / 动效偏好：一次性把画面推到最终状态，不留任何打字或淡入 */
  function finishInstant() {
    left.classList.add('pc-no-intro');
    left.classList.remove('pc-typing');
    l1.classList.remove('is-typing');
    l2.classList.remove('is-typing');
    l1.style.opacity = '1';
    l2.style.opacity = '1';
    title.style.opacity = '1';
    revealTitle(true);
  }

  // start：入场总调度。回访（本次会话已看过）或系统开了「减少动态效果」时直接跳到终态，
  // 否则区域1 先打（52ms/字），完成后区域2 用稍慢的 62ms/字接上，最后交给 revealTitle
  function start() {
    if (!shouldAnimate || reduce) {
      finishInstant();
      return;
    }
    typeInto(l1, txt1, 52, function () {
      typeInto(l2, txt2, 62, revealTitle);
    });
  }

  window.setTimeout(start, 460);
})();

;
/* ===== pc-hero-layout.js ===== */
/* ============================================================
 * 首页左栏版式同步（第十五轮）
 * ------------------------------------------------------------
 * 目标：让副标题「星辰大海，代码为舟。」的总宽度 = 标题「时空秘境！」的宽度，
 *       再由 CSS 的 text-align-last: justify 把字距均匀撑满这条宽度。
 * 为什么用脚本：标题是 clamp 字号，不同视口宽度不同，纯 CSS 无法在宽度上
 *       跟随另一行文字的实测宽度（只能用 justify 撑满容器，而容器不是标题宽）。
 * 兼容：标题带打字机动画时宽度会逐帧变化，这里用 2px 阈值过滤抖动；
 *       优先用 ResizeObserver，不支持时退回 resize 监听。
 * ============================================================ */
(function () {
  var host = document.querySelector('.pc-hero-left');
  if (!host) return;

  var title = host.querySelector('.pc-title-art');
  var lead = host.querySelector('.pc-lead:not(.pc-lead-dim)');
  if (!title || !lead) return;

  var lastWidth = 0;
  var range = document.createRange();

  /* 用 Range 取标题「实际绘制」的文本宽度，而不是元素盒宽度：
     元素盒会把尾随 letter-spacing 的空白也算进去，导致副标题框比标题字面更长一截。
     全角「！」字形只占字宽的左侧约 40%，右侧 60% 是空白，这里补回一半，
     让副标题的右端与标题可见笔画的右端对齐（不补会多出约 96px）。 */
  function measure() {
    var node = title.firstElementChild || title.firstChild;
    var fs = parseFloat(getComputedStyle(title).fontSize) || 0;
    var w;
    try {
      if (node && node.nodeType === 3 && node.textContent.length > 1) {
        range.setStart(node, 0);
        range.setEnd(node, node.textContent.length - 1);
        w = range.getBoundingClientRect().width;
      }
    } catch (e) { w = 0; }
    if (!w) {
      range.selectNodeContents(title);
      w = range.getBoundingClientRect().width;
    }
    return Math.round(w + fs * 0.6);
  }

  /* sync：把副标题的定宽改成标题实测宽度。2px 阈值过滤打字机逐帧的微抖，
     避免每帧都写一次 style.width 触发重排 */
  function sync() {
    var w = measure();
    if (!w || Math.abs(w - lastWidth) < 2) return;
    lastWidth = w;
    lead.style.width = w + 'px';
  }

  sync();

  // 观察目标：标题宽度一变就同步。ResizeObserver 覆盖 clamp 字号随视口变化、
  // 以及打字机过程中宽度增长；老浏览器退回 window resize（只覆盖视口变化那种场景）
  if (window.ResizeObserver) {
    new ResizeObserver(sync).observe(title);
  } else {
    window.addEventListener('resize', sync);
  }

  /* 字体迟加载会改变标题宽度，等字体就绪再补一次 */
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(sync);
  }
})();

;
/* ===== pc-notice-frame.js ===== */
/* ============================================================
 * 首页中缝布局同步（第十九轮）
 * ------------------------------------------------------------
 * 目标：公告 / 雷达面板始终落在「时空秘境！」标题与右侧人物之间的中缝里，
 *       左缘距标题墨迹右缘 30px、右缘距人物可见左缘 30px，并在这条中缝里
 *       尽量放大。窗口尺寸变化时实时重算（低分辨率随之等比缩小）。
 *
 * 为什么必须用脚本：标题是 clamp 字号、人物是 clamp 高度，两侧边缘都是
 *   运行时算出来的，纯 CSS 拿不到「人物可见左缘」这个值。
 *
 * 两个输入：
 *   1) 标题墨迹右缘 —— 用 Range 取 .pc-title-art / .pc-title-line1 的文字
 *      实际绘制范围。不能直接取元素盒：这两个 span 的盒子会被撑到整行宽，
 *      盒右缘比字面右缘大出 200~480px（早期版本的错位就是踩了这一点）。
 *   2) 人物可见左缘 —— .pc-hero-art 是 object-fit: contain + 贴右下，
 *      绘制框宽 = min(元素宽, 元素高 × 原图宽高比)，绘制框左 = element.right − 绘制宽。
 *      素材左缘还有 34% 的 mask 渐隐（linear-gradient(to right, transparent 0, #000 34%)），
 *      所以「看得见」的起点要靠 canvas 采样：逐列算 alpha × mask 系数，
 *      取第一列加权可见度 > 阈值的列（实测约在整图 16% 处），采样一次后缓存。
 *
 * 结果写成 .pc-hero 上的三个自定义属性，交给 CSS 用：
 *   --pnr-frame-cx  面板中心（相对 .pc-hero 的 px）
 *   --pnr-frame-w   面板宽度（中缝 − 两侧各 30px）
 *   --pnr-size      待机雷达直径（再受主视觉可用高度约束）
 * ============================================================ */
(function () {
  var hero = document.querySelector('.pc-hero');
  if (!hero) return;
  var panel = hero.querySelector('.pc-notice-panel');
  var art = hero.querySelector('.pc-hero-art');
  if (!panel || !art) return;

  var GAP = 30;         /* 与标题、与人物各留的间距 */
  var FRAME_PAD = 112;  /* 面板内留给雷达的空间（与 CSS 的 +112px 对齐） */
  var MIN_NOTICE_W = 360; /* 公告面板再窄也不低于这个宽度 */
  var MASK_END = 0.34;  /* 与 .pc-hero-art 左缘 mask 渐隐终点一致 */
  var ALPHA_TH = 10;    /* 加权可见度阈值（0~255） */

  var visiblePct = null; /* 人物可见左缘占整图宽的比例，采样后缓存 */
  var lastKey = '';

  function sampleVisibleLeft(cb) {
    if (visiblePct !== null) { cb(visiblePct); return; }
    var img = new Image();
    img.onload = function () {
      try {
        var h = 240;
        var w = Math.max(2, Math.round(img.naturalWidth * (h / img.naturalHeight)));
        var cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        var ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        var data = ctx.getImageData(0, 0, w, h).data;
        var found = -1;
        for (var x = 0; x < w && found < 0; x++) {
          var sum = 0;
          for (var y = 0; y < h; y += 2) sum += data[(y * w + x) * 4 + 3];
          var alphaAvg = sum / (h / 2);
          var mask = Math.min(1, (x / w) / MASK_END);
          if (alphaAvg * mask > ALPHA_TH) found = x;
        }
        visiblePct = found > 0 ? found / w : MASK_END;
      } catch (e) {
        visiblePct = MASK_END; /* getImageData 被拦时退回 mask 终点 */
      }
      cb(visiblePct);
    };
    img.onerror = function () { visiblePct = MASK_END; cb(visiblePct); };
    img.src = art.currentSrc || art.src;
  }

  /* 标题墨迹右缘：只认「最后一个字」的真实落墨。
     整流 Range 的右缘会把结尾「！」字框右侧的大片空白算进去（1917 下多 93px），
     整串 measureText 又会少算字符间 letter-spacing（少 20px 左右），
     所以用「末字 Range 左边界 + canvas 量出的末字墨迹宽」。 */
  function inkRightOf(el) {
    var txt = (el.textContent || '').trim();
    if (!txt) return 0;
    var cs = getComputedStyle(el);
    var fs = parseFloat(cs.fontSize) || 0;
    var ctx = null;
    try {
      ctx = document.createElement('canvas').getContext('2d');
      ctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + fs + 'px ' + cs.fontFamily;
    } catch (e) { ctx = null; }

    /* 找到最后一个文本节点，取末字范围 */
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var lastNode = null;
    while (walker.nextNode()) {
      if (walker.currentNode.textContent.replace(/\s+$/, '').length) lastNode = walker.currentNode;
    }
    if (!lastNode) return 0;
    var t = lastNode.textContent.replace(/\s+$/, '');
    var lastChar = t.charAt(t.length - 1);
    var range = document.createRange();
    range.setStart(lastNode, t.length - 1);
    range.setEnd(lastNode, t.length);
    var cr = range.getBoundingClientRect();
    if (!cr.width) return 0;

    var inkChar = cr.width;
    if (ctx) {
      var m = ctx.measureText(lastChar);
      if (m.actualBoundingBoxRight > 0) inkChar = Math.min(cr.width, m.actualBoundingBoxRight);
    }
    return cr.left + inkChar;
  }

  function titleInkRight() {
    var right = 0;
    ['.pc-title-art', '.pc-title-line1'].forEach(function (sel) {
      var el = hero.querySelector(sel);
      if (!el) return;
      right = Math.max(right, inkRightOf(el));
    });
    return right;
  }

  function personVisibleLeft() {
    var ar = art.getBoundingClientRect();
    var nw = art.naturalWidth || 746;
    var nh = art.naturalHeight || 1120;
    var drawnW = Math.min(ar.width, ar.height * (nw / nh));
    return ar.right - drawnW + (visiblePct || MASK_END) * drawnW;
  }

  // apply：核心计算。取标题墨迹右缘 tr 与人物可见左缘 pl，中缝宽度 = pl-tr；
  // 面板宽 = 中缝减两侧各 30px，再用「52vh / 34vw」封顶（宽度封住后多余空间转成高度，
  // 于是面板是上下长大而不是无限变宽）；雷达直径取中缝可用宽度与可用高度中的较小值
  function apply() {
    var heroRect = hero.getBoundingClientRect();
    var tr = titleInkRight();
    var pl = personVisibleLeft();
    if (!tr || !pl || pl <= tr) return;

    var gapW = pl - tr;
    /* 中缝能塞下的最大宽度 */
    var fullW = Math.max(MIN_NOTICE_W, Math.round(gapW - GAP * 2));
    /* 公告面板不再横向撑满：宽度封在「52vh / 34vw」以内，正文自然换行，
       多出来的空间交给高度（CSS 里的 min-height），于是面板是上下变大而不是左右变宽 */
    var capW = Math.round(Math.min(window.innerHeight * 0.52, window.innerWidth * 0.34));
    var noticeW = Math.max(MIN_NOTICE_W, Math.min(fullW, capW));
    var cx = Math.round((tr + pl) / 2 - heroRect.left);

    /* 高度方向上限：主视觉可用高度减呼吸，避免被 .pc-shell 裁掉。
       待机雷达仍按中缝最大值撑满（用户口径：雷达两侧各 30px 并放到最大） */
    var limitH = Math.round(heroRect.height - 20) - FRAME_PAD;
    var pnr = Math.max(220, Math.round(Math.min(fullW - FRAME_PAD, limitH)));

    var key = noticeW + '/' + cx + '/' + pnr;
    if (key === lastKey) return;
    lastKey = key;

    hero.style.setProperty('--pnr-frame-w', noticeW + 'px');
    hero.style.setProperty('--pnr-frame-cx', cx + 'px');
    hero.style.setProperty('--pnr-size', pnr + 'px');
    window.__pnrDebug = { titleInk: Math.round(tr), personLeft: Math.round(personVisibleLeft()), frameW: noticeW, fullW: fullW, cx: cx, pnr: pnr };
  }

  function boot() { sampleVisibleLeft(apply); }

  boot();

  var raf = 0;
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; apply(); });
  }
  // resize：视口变化 → requestAnimationFrame 合帧后再算一次，避免拖拽窗口时每像素重排一次
  window.addEventListener('resize', schedule);
  // orientationchange：手机横竖屏切换（会先触发一次 resize，这里补一次防止中间态错位）
  window.addEventListener('orientationchange', schedule);
  if (window.ResizeObserver) new ResizeObserver(schedule).observe(hero);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot);
  // load：图片真正解码完成后再算一次（boot 里第一次算时人物图可能还是 0 尺寸）
  window.addEventListener('load', boot);
})();

;
/* ===== pc-actions.js ===== */
/* ============================================================
   首页主视觉入口动作
   文件：source/js/theme/home/pc-actions.js
   作用：
     1) 「随机漫游」按钮每次进站落在一个随机年份（跳 /archives/#year-YYYY，
        由档案页的 openYearFromHash 就地展开该年），不额外拉任何索引数据；
     2) 年份列表由模板渲染进 data-years，脚本只做一次随机赋值，无网络请求。
   备注：不引入随机文章接口，避免为一次点击去加载 1.2MB 的 search.json。
   ============================================================ */
(function () {
  var btn = document.getElementById('pcActRandom');
  if (!btn) return;

  var years = (btn.getAttribute('data-years') || '')
    .split(',')
    .map(function (y) { return y.trim(); })
    .filter(function (y) { return /^\d{4}$/.test(y); });

  if (!years.length) return;

  var pick = years[Math.floor(Math.random() * years.length)];
  btn.setAttribute('href', '/archives/#year-' + pick);
  btn.setAttribute('aria-label', '随机漫游：' + pick + ' 年');
})();

;
/* ===== pc-pulse.js ===== */
/* ============================================================
   首页首屏数据块（同一份 /heat-index.json 驱动两处）
   文件：source/js/theme/home/pc-pulse.js
   数据：/heat-index.json（scripts/heat-index.js 构建时生成，约 5KB）
     ① 年度产量条：2018 → 今年，柱长 = 当年篇数，点击跳档案页就地展开
     ② 星图脉冲：近 24 周发布热力格 + 体量前 3 的连载进度
   渲染策略：拿到数据后一次性写 innerHTML，避免上百次 append；
            数据拿不到时对应块隐藏，不留空框。
   ============================================================ */
(function () {
  var heat = document.getElementById('pcHeat');
  var series = document.getElementById('pcSeries');
  var years = document.getElementById('pcYears');
  if (!heat && !series && !years) return;

  var LEVELS = ['is-l0', 'is-l1', 'is-l2', 'is-l3', 'is-l4'];

  /* 固定档位而不是按 max 等比：本站多数日子是 1 篇，按 max 等比会把大多数格子
     压在最低档，热力图看起来一片平。固定 1 / 2 / 3-5 / 6+ 四档层次更清楚。 */
  function level(n) {
    if (!n) return LEVELS[0];
    if (n === 1) return LEVELS[1];
    if (n === 2) return LEVELS[2];
    if (n <= 5) return LEVELS[3];
    return LEVELS[4];
  }

  function renderYears(list) {
    if (!years || !list || !list.length) return;
    var max = list.reduce(function (m, y) { return Math.max(m, y.n); }, 1);
    years.innerHTML = list.map(function (y) {
      var pct = Math.max(2, Math.round((y.n / max) * 100));
      return '<a class="pc-year" href="/archives/#year-' + y.y + '" title="' + y.y + ' 年 · ' + y.n + ' 篇">' +
        '<span class="pc-year-label">' + y.y + '</span>' +
        '<span class="pc-year-bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="pc-year-num">' + y.n + '</span>' +
        '</a>';
    }).join('');
    if (years.parentNode) years.parentNode.classList.add('is-ready');
  }

  function renderHeat(data) {
    if (!heat) return;
    var days = data.days || [];
    var todayKey = days.length ? days[days.length - 1].d : '';
    heat.innerHTML = days.map(function (day, i) {
      var cls = 'pc-heat-cell ' + level(day.n);
      if (day.d === todayKey && i === days.length - 1) cls += ' is-today';
      return '<i class="' + cls + '" data-d="' + day.d + '" data-n="' + day.n + '" title="' + day.d + ' · ' + day.n + ' 篇"></i>';
    }).join('');
  }

  function renderSeries(list) {
    if (!series) return;
    if (!list || !list.length) {
      series.innerHTML = '';
      return;
    }
    /* 三条并列时若都按「完成度」画，会全是 100% 看不出差别；
       这里改用体量对比：条长 = 该系列篇数 / 最大篇数，文字直接给篇数，
       title 里保留「已完成 x/y」的原始口径。 */
    var maxDone = list.reduce(function (m, s) { return Math.max(m, s.done); }, 1);
    series.innerHTML = list.map(function (s) {
      var pct = Math.max(4, Math.min(100, Math.round((s.done / maxDone) * 100)));
      var label = String(s.name).toLowerCase();
      return '<a class="pc-series" href="/archives/#year-' + new Date().getFullYear() + '" title="' + label + '：已完成 ' + s.done + '/' + s.total + ' 篇">' +
        '<span class="pc-series-name">' + label + '<em>' + s.done + ' 篇</em></span>' +
        '<span class="pc-series-bar"><i style="width:' + pct + '%"></i></span>' +
        '</a>';
    }).join('');
  }

  /* 不能 force-cache：heat-index.json 的结构会随版本变化（本轮新增 years），
     强缓存会把旧结构一直喂给新脚本，年度柱就会整块空掉。 */
  fetch('/heat-index.json', { cache: 'default' })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('bad')); })
    .then(function (data) {
      renderYears(data.years);
      renderHeat(data);
      renderSeries(data.series);
      ['pcPulse', 'pcConsole'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.classList.add('is-ready');
      });
    })
    .catch(function () {
      ['pcPulse', 'pcConsole'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
    });
})();
