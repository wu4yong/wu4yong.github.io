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
