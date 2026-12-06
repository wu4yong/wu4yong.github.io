/* ============================================================
   侧栏「星轨年鉴 / 星云标签」横向胶囊带
   - 内容超出容器时自动克隆一份，做无缝的从右向左流动
   - 鼠标悬停暂停，滚轮可手动横滚，点单个胶囊进矩阵
   - 只有超出宽度才克隆与流动，内容少时保持静态，避免无谓重绘
   - 顺带处理 /archives/#year-2026：滚到该年份并短暂高亮
   ============================================================ */
(function () {
  'use strict';

  function initTracks() {
    var tracks = document.querySelectorAll('.sb-track');
    Array.prototype.forEach.call(tracks, function (track) {
      var inner = track.querySelector('.sb-track-inner');
      if (!inner || track.dataset.trackReady === '1') return;
      track.dataset.trackReady = '1';

      /* 2026-12-06 星云标签双行也走同一套：整块 inner（两行网格）克隆一份，
         滚动半程后回绕，形成双行无缝跑马灯；悬停 / 按下时暂停 */

      var half = 0;
      var paused = false;

      function measure() {
        var need = inner.scrollWidth > track.clientWidth + 8;
        if (need && inner.dataset.cloned !== '1') {
          inner.innerHTML += inner.innerHTML;
          inner.dataset.cloned = '1';
        }
        half = need ? inner.scrollWidth / 2 : 0;
      }

      measure();
      window.addEventListener('resize', measure);

      var holdTimer = 0;

      track.addEventListener('mouseenter', function () { paused = true; });
      track.addEventListener('mouseleave', function () { paused = false; });
      track.addEventListener('touchstart', function () { paused = true; }, { passive: true });
      track.addEventListener('touchend', function () { paused = false; }, { passive: true });

      /* 按下到抬起之间胶囊带继续滚动，会让 mousedown / mouseup 落在不同胶囊上，
         浏览器就不派发 click——表现为「点了没反应」。按下即锁住 1.2s，等这次点击落定。 */
      function hold() {
        paused = true;
        if (holdTimer) window.clearTimeout(holdTimer);
        holdTimer = window.setTimeout(function () {
          holdTimer = 0;
          if (!track.matches(':hover')) paused = false;
        }, 1200);
      }
      track.addEventListener('pointerdown', hold, { passive: true });
      track.addEventListener('focusin', hold);

      track.addEventListener('wheel', function (e) {
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
        track.scrollLeft += e.deltaY;
        e.preventDefault();
      }, { passive: false });

      /* 40ms 走 1px ≈ 25px/s，比 rAF 每帧改 scroll 便宜得多 */
      setInterval(function () {
        if (paused || !half) return;
        track.scrollLeft += 1;
        if (track.scrollLeft >= half) track.scrollLeft -= half;
      }, 40);
    });
  }

  function openYearHash() {
    var h = (location.hash || '').replace(/^#/, '');
    if (!h) return;
    try { h = decodeURIComponent(h); } catch (err) { /* 保持原样 */ }
    var m = h.match(/^year-(\d{4})$/);
    if (!m) return;
    var el = document.getElementById('year-' + m[1]);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('is-hit');
    setTimeout(function () { el.classList.remove('is-hit'); }, 1800);
  }

  function boot() {
    initTracks();
    openYearHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  window.addEventListener('hashchange', openYearHash);
})();
