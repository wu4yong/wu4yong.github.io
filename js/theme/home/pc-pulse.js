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
