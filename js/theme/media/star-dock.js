/**
 * ============================================================
 * 星野电台·浮动播放器
 * 文件：source/js/theme/media/star-dock.js
 * 作用：
 *   1) 右下角浮动小面板：播放/暂停、上一首/下一首、拖进度、曲单、收起成悬浮球
 *   2) 跨页续播：曲目序号、播放进度、播放状态存 localStorage，
 *      进入下一页后自动从原位置接着放；浏览器拦自动播放时降级为「点一下继续」
 *   3) 收起/展开状态也持久化，刷新后保持上次的样子
 * 数据：/music/playlist.json（与 /music/ 歌单页同一份）
 * 依赖：无第三方库，原生 <audio>
 * ============================================================
 */
(function () {
  'use strict';

  var root = document.getElementById('starDock');
  if (!root) return;

  var KEY = 'starry_dock_v1';          /* localStorage 键：状态 + 进度 */
  var PLAYLIST_URL = '/music/playlist.json';

  var audio = new Audio();
  audio.preload = 'auto';
  audio.volume = 0.65;

  var list = [];
  var idx = 0;
  var wantPlay = false;                /* 用户按过播放：跨页后要继续放 */
  var blocked = false;                 /* 被自动播放策略拦下，等一次点击 */
  var saveTimer = 0;
  var booted = false;                  /* 还没还原完状态前不写盘，免得把存档冲掉 */

  var elPanel = root.querySelector('.sd-panel');
  var elTitle = root.querySelector('.sd-title');
  var elSub = root.querySelector('.sd-sub');
  var elTime = root.querySelector('.sd-time');
  var elBar = root.querySelector('.sd-bar');
  var elBuf = root.querySelector('.sd-bar-buf');
  var elDone = root.querySelector('.sd-bar-done');
  var elList = root.querySelector('.sd-list');
  var elMore = root.querySelector('.sd-more');
  var elHide = root.querySelector('.sd-hide');
  var elFab = root.querySelector('.sd-fab');
  var elPlay = root.querySelector('.sd-play');

  /* ---------------- 状态存取 ---------------- */

  function readState() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      return (raw && typeof raw === 'object') ? raw : {};
    } catch (e) { return {}; }
  }

  function saveState() {
    if (!booted) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        open: root.getAttribute('data-state') !== 'mini',
        idx: idx,
        time: audio.currentTime || 0,
        want: wantPlay
      }));
    } catch (e) { /* 隐私模式下写不进去，忽略 */ }
  }

  function saveSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = 0;
      saveState();
    }, 1200);
  }

  /* ---------------- 渲染 ---------------- */

  function fmt(t) {
    if (!isFinite(t) || t <= 0) return '00:00';
    var m = Math.floor(t / 60);
    var s = Math.floor(t % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function paintProgress() {
    var d = audio.duration || 0;
    var p = d ? (audio.currentTime / d) : 0;
    elDone.style.width = (p * 100).toFixed(2) + '%';
    if (audio.buffered && audio.buffered.length) {
      var end = audio.buffered.end(audio.buffered.length - 1);
      elBuf.style.width = (d ? (end / d) : 0) * 100 + '%';
    }
    elTime.textContent = fmt(audio.currentTime) + ' / ' + fmt(d);
  }

  function paintTrack() {
    var item = list[idx] || {};
    elTitle.textContent = item.name || '星野电台';
    elSub.textContent = (item.artist ? item.artist + ' · ' : '') +
      (list.length ? '曲目 ' + (idx + 1) + '/' + list.length : '');
    for (var i = 0; i < elList.children.length; i++) {
      var li = elList.children[i];
      li.classList.toggle('is-active', i === idx);
      if (li.firstElementChild) li.firstElementChild.classList.toggle('is-active', i === idx);
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: item.name || '星野电台',
          artist: item.artist || '星野电台',
          album: '时空秘境'
        });
      } catch (e) {}
    }
  }

  function paintPlaying() {
    var playing = !audio.paused && !audio.ended && audio.readyState > 2;
    root.classList.toggle('is-playing', playing);
    elPlay.setAttribute('aria-label', playing ? '暂停' : '播放');
  }

  function buildList() {
    elList.innerHTML = '';
    list.forEach(function (item, i) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sd-item';
      btn.setAttribute('aria-label', '播放 ' + (item.name || ''));
      var no = document.createElement('span');
      no.className = 'no';
      no.textContent = (i + 1 < 10 ? '0' : '') + (i + 1);
      var nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = item.name || '';
      var ar = document.createElement('span');
      ar.className = 'ar';
      ar.textContent = item.artist || '';
      btn.appendChild(no);
      btn.appendChild(nm);
      btn.appendChild(ar);
      btn.addEventListener('click', function () { switchTo(i, true); });
      li.appendChild(btn);
      elList.appendChild(li);
    });
  }

  /* ---------------- 播放控制 ---------------- */

  function loadTrack(i, autoplay) {
    if (!list.length) return;
    idx = ((i % list.length) + list.length) % list.length;
    audio.src = list[idx].url;
    paintTrack();
    if (autoplay) play();
  }

  function switchTo(i, autoplay) {
    loadTrack(i, autoplay);
  }

  function play() {
    var p = audio.play();
    wantPlay = true;
    if (p && p.catch) {
      p.catch(function () {
        /* 浏览器拦了自动播放：不报错，挂个「点一下继续」 */
        blocked = true;
        wantPlay = true;
        paintPlaying();
        root.classList.add('is-blocked');
        var item = list[idx] || {};
        elSub.textContent = (item.artist ? item.artist + ' · ' : '') + '点播放键继续';
        saveState();
      });
    }
  }

  function pause() {
    audio.pause();
    wantPlay = false;
    root.classList.remove('is-blocked');
    saveState();
  }

  function toggle() {
    if (audio.paused) play(); else pause();
  }

  function next(step) { switchTo(idx + (step || 1), !audio.paused || wantPlay); }

  /* ---------------- 事件绑定 ---------------- */

  audio.addEventListener('play', function () { blocked = false; root.classList.remove('is-blocked'); paintPlaying(); saveState(); });
  audio.addEventListener('pause', paintPlaying);
  audio.addEventListener('ended', function () {
    /* 播完自动下一首；整张歌单放完一圈也继续循环 */
    var keep = wantPlay;
    loadTrack(idx + 1, keep);
    paintPlaying();
  });
  audio.addEventListener('timeupdate', function () {
    paintProgress();
    if (!audio.paused) saveSoon();
  });
  audio.addEventListener('loadedmetadata', function () { paintProgress(); paintPlaying(); });

  elPlay.addEventListener('click', toggle);
  root.querySelector('.sd-prev').addEventListener('click', function () { next(-1); });
  root.querySelector('.sd-next').addEventListener('click', function () { next(1); });

  elBar.addEventListener('click', function (e) {
    var r = elBar.getBoundingClientRect();
    if (!audio.duration) return;
    audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * audio.duration;
    paintProgress();
    saveState();
  });

  elMore.addEventListener('click', function () {
    var open = elList.hasAttribute('hidden');
    if (open) elList.removeAttribute('hidden');
    else elList.setAttribute('hidden', '');
    elMore.setAttribute('aria-expanded', String(open));
  });

  function setState(s) {
    root.setAttribute('data-state', s);
    saveState();
  }
  elHide.addEventListener('click', function () { setState('mini'); });
  elFab.addEventListener('click', function () { setState('open'); });

  /* 贴着右下角按钮列的上方站稳：按钮列有多高就往上让多少，绝不压住它 */
  function placeDock() {
    var fb = document.querySelector('.float-buttons');
    var bottom = 70;
    if (fb) {
      var r = fb.getBoundingClientRect();
      var h = window.innerHeight - r.top;
      if (h > 0 && h < window.innerHeight * 0.6) bottom = Math.round(h + 10);
    }
    root.style.bottom = bottom + 'px';
  }
  placeDock();
  window.addEventListener('resize', placeDock);
  window.addEventListener('scroll', placeDock, { passive: true });

  /* 被自动播放策略拦住时，页面上任意一次点击就接着放 */
  function resumeOnGesture() {
    if (!blocked || !wantPlay) return;
    blocked = false;
    root.classList.remove('is-blocked');
    audio.play().catch(function () { blocked = true; });
    document.removeEventListener('pointerdown', resumeOnGesture, true);
  }
  document.addEventListener('pointerdown', resumeOnGesture, true);

  /* 关页/切后台前把进度写死，下一页读得到 */
  window.addEventListener('pagehide', saveState);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') saveState();
  });

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', play);
      navigator.mediaSession.setActionHandler('pause', pause);
      navigator.mediaSession.setActionHandler('previoustrack', function () { next(-1); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { next(1); });
    } catch (e) {}
  }

  /* ---------------- 启动 ---------------- */

  root.hidden = false;

  var st = readState();
  /* 首次进来只露一颗悬浮球，点开才展开面板（状态会记住） */
  setState(st.open === true ? 'open' : 'mini');
  wantPlay = !!st.want;

  fetch(PLAYLIST_URL, { cache: 'no-cache' })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (data) {
      list = Array.isArray(data) ? data : [];
      if (!list.length) {
        elSub.textContent = '歌单为空';
        return;
      }
      buildList();
      idx = Math.min(Math.max(0, Number(st.idx) || 0), list.length - 1);
      audio.src = list[idx].url;
      paintTrack();

      /* 还原上次的播放位置（留 2 秒余量，别刚好卡在结尾） */
      var t = Number(st.time) || 0;
      var seek = function () {
        if (t > 0.2 && isFinite(audio.duration)) {
          audio.currentTime = Math.min(t, Math.max(0, audio.duration - 2));
        }
        paintProgress();
      };
      if (audio.readyState >= 1) seek();
      else audio.addEventListener('loadedmetadata', seek, { once: true });

      if (wantPlay) play();
      booted = true;
    })
    .catch(function (err) {
      console.warn('[star-dock] 歌单读取失败：', err);
      elSub.textContent = '歌单读取失败';
      booted = true;
    });

  paintPlaying();
})();
