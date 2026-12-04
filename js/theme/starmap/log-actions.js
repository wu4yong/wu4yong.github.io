/*
  ============================================
  信息日志行操作
  文件：themes/butterfly/source/js/theme/starmap/log-actions.js
  作用：日志行悬浮时右侧出现「查看详情 / 复制」：
        - 查看详情：弹出该条的 时间 / 级别 / 内容
        - 复制：复制「时间 + 级别 + 正文」整行
  最后修改：2026-12-03
  ============================================
*/
(function () {
  'use strict';

  var pop = null;

  function closePop() {
    if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
    pop = null;
  }

  function rowData(item) {
    var q = function (sel) {
      var el = item.querySelector(sel);
      return el ? (el.textContent || '').trim() : '';
    };
    var full = item.dataset && item.dataset.ts ? item.dataset.ts : q('.log-time');
    return { time: full, level: q('.log-tag'), text: q('.log-text') };
  }

  function showDetail(item, x, y) {
    closePop();
    var d = rowData(item);
    pop = document.createElement('div');
    pop.className = 'log-detail';
    pop.innerHTML =
      '<button type="button" class="log-detail-close" aria-label="关闭">×</button>' +
      '<div class="log-detail-row"><span>时间</span><span>' + d.time + '</span></div>' +
      '<div class="log-detail-row"><span>级别</span><span>' + d.level + '</span></div>' +
      '<div class="log-detail-row"><span>内容</span><span>' + d.text + '</span></div>';
    document.body.appendChild(pop);
    var w = pop.offsetWidth;
    var h = pop.offsetHeight;
    var left = Math.min(x, window.innerWidth - w - 16);
    var top = Math.min(y + 12, window.innerHeight - h - 16);
    pop.style.left = Math.max(12, left) + 'px';
    pop.style.top = Math.max(12, top) + 'px';
    pop.querySelector('.log-detail-close').addEventListener('click', closePop);
  }

  function copyRow(item, btn) {
    var d = rowData(item);
    var line = [d.time, d.level, d.text].filter(Boolean).join('  ');
    var done = function () {
      var old = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(function () { btn.textContent = old; }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(line).then(done, function () { fallback(line, done); });
    } else {
      fallback(line, done);
    }
  }

  function fallback(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (err) { /* 忽略 */ }
    document.body.removeChild(ta);
  }

  /* 右栏很窄，完整日期会把正文挤没：行内只显示 HH:mm:ss，
     完整时间存进 dataset.ts，复制与详情仍用完整时间 */
  function compactTime(el) {
    var raw = (el.textContent || '').trim();
    var m = raw.match(/^(\d{4}\.\d{2}\.\d{2})\s+(\d{2}:\d{2}:\d{2})$/);
    if (!m) return;
    el.dataset.full = raw;
    el.title = raw;
    el.textContent = m[2];
    var item = el.closest('.log-item');
    if (item) item.dataset.ts = raw;
  }
  function compactAll() {
    Array.prototype.forEach.call(document.querySelectorAll('.log-item .log-time'), compactTime);
  }
  function initTimes() { compactAll(); window.StarmapCompactLogTime = compactAll; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initTimes);
  else initTimes();
  setTimeout(initTimes, 600);
  /* 别的模块随时可能再写完整日期，低频补压一次，宽度不会被顶开 */
  setInterval(compactAll, 3000);

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (pop && !t.closest('.log-detail') && !t.closest('.log-act')) closePop();
    var btn = t.closest('.log-act');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var item = btn.closest('.log-item');
    if (!item) return;
    var rect = btn.getBoundingClientRect();
    if (btn.dataset.act === 'copy') copyRow(item, btn);
    else showDetail(item, rect.left, rect.bottom);
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closePop();
  });
})();
