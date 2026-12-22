/*
 * 视频加载提示 / 失败兜底
 * 源文件：themes/butterfly/source/js/theme/base/post-video.js
 *
 * 背景：电影专区的 mp4 托管在 GitHub Pages，国内带宽只有 40–300KB/s，
 * 点击播放后往往长时间黑屏、误判为"打不开"。
 * 这里在 DPlayer 容器上叠一层轻量遮罩：点击播放后显示"加载中"，
 * 15 秒仍未出画面则改文案提示网速慢，出错则显示重试按钮。
 * 只在页面存在 window.dplayers（hexo-tag-dplayer 生成）时运行。
 */
(function () {
  'use strict';
  if (!window.dplayers || !window.dplayers.length) return;

  var CSS = [
    '.dlv-mask{position:absolute;inset:0;z-index:9;display:none;align-items:center;justify-content:center;',
    'flex-direction:column;gap:10px;background:rgba(4,8,16,.72);backdrop-filter:blur(2px);',
    'transition:opacity .25s ease;border-radius:2px;cursor:default;pointer-events:none}',
    '.dlv-mask.on{display:flex}',
    '.dlv-mask.hide{opacity:0;pointer-events:none}',
    '.dlv-spin{width:26px;height:26px;border:2px solid rgba(120,220,255,.25);border-top-color:#6ce0ff;',
    'border-radius:50%;animation:dlv-spin .9s linear infinite}',
    '@keyframes dlv-spin{to{transform:rotate(360deg)}}',
    '.dlv-txt{margin:0;font-size:13px;color:#d8f4ff;letter-spacing:.05em}',
    '.dlv-sub{margin:0;font-size:11px;color:#7fa6bd;line-height:1.5;text-align:center;padding:0 16px}',
    '.dlv-retry{display:none;margin-top:2px;padding:6px 16px;font-size:12px;color:#04121c;',
    'background:#6ce0ff;border:0;border-radius:2px;cursor:pointer;letter-spacing:.05em;pointer-events:auto}',
    '.dlv-retry:hover{background:#8eeaff}',
    '@media (prefers-reduced-motion:reduce){.dlv-spin{animation:none}}'
  ].join('');

  var style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  function buildMask(container, onRetry) {
    // DPlayer 需要的定位上下文
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    // 高度未撑开时给个下限，保证遮罩可见
    if (!container.style.minHeight) container.style.minHeight = '200px';

    var mask = document.createElement('div');
    mask.className = 'dlv-mask';
    mask.innerHTML =
      '<span class="dlv-spin"></span>' +
      '<p class="dlv-txt">视频加载中…</p>' +
      '<p class="dlv-sub">托管在境外线路，网速较慢时请耐心等待</p>' +
      '<button class="dlv-retry" type="button">重新加载</button>';

    var btn = mask.querySelector('.dlv-retry');
    btn.addEventListener('click', function () { onRetry(mask); });

    container.appendChild(mask);
    return mask;
  }

  window.dplayers.forEach(function (dp, idx) {
    if (!dp || !dp.container) return;
    var el = dp.container;
    el.setAttribute('data-dlv', idx);

    var timer = null;
    var mask = buildMask(el, function (m) {
      m.querySelector('.dlv-txt').textContent = '正在重试…';
      m.querySelector('.dlv-sub').textContent = '';
      m.querySelector('.dlv-retry').style.display = 'none';
      try {
        dp.video.load();
        dp.video.play();
      } catch (e) { /* 忽略：老浏览器 */ }
    });
    var txt = mask.querySelector('.dlv-txt');
    var sub = mask.querySelector('.dlv-sub');
    var retryBtn = mask.querySelector('.dlv-retry');
    var spin = mask.querySelector('.dlv-spin');

    function show(text, note, failed) {
      mask.classList.remove('hide');
      mask.classList.add('on');
      txt.textContent = text;
      sub.textContent = note || '';
      retryBtn.style.display = failed ? 'inline-block' : 'none';
      spin.style.display = failed ? 'none' : 'block';
    }

    function hide() {
      if (timer) { clearTimeout(timer); timer = null; }
      mask.classList.add('hide');
      setTimeout(function () { mask.classList.remove('on'); }, 260);
    }

    // 点击播放才开始请求数据，此时给出明确反馈
    function startHint() {
      if (mask.classList.contains('on') && !mask.classList.contains('hide')) return;
      mask.classList.remove('hide');
      show('视频加载中…', '托管在境外线路，网速较慢时请耐心等待', false);
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        show('仍在加载…', '当前网速较慢，视频较大，可能还需数十秒', false);
      }, 15000);
    }

    // 容器捕获点击：用户点播放键/画面时立即反馈（不依赖 play 事件是否触发）
    el.addEventListener('click', startHint, true);

    dp.on('play', startHint);

    dp.on('waiting', function () { show('缓冲中…', '', false); });
    dp.on('canplay', hide);
    dp.on('playing', hide);

    dp.on('error', function () {
      if (timer) { clearTimeout(timer); timer = null; }
      show('视频加载失败', '可能是网络中断，可点击下方按钮重试', true);
    });
  });
})();
