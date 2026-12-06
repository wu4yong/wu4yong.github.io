/*
  ============================================
  长文章代码块折叠
  文件：themes/butterfly/source/js/theme/base/code-fold.js
  作用：正文里超过 420px 高的代码块默认收起，底部给一个「展开全部代码」按钮。
        几十行的配置/日志不再把文章拉到几千像素高，也让长文的 DOM 绘制更省。
  兼容：hexo 的 figure.highlight（表格行号模式）与裸 pre 都支持，只折叠外层容器，
        不改内部结构，复制按钮与高亮不受影响。
  最后修改：2026-12-07
  ============================================
*/
(function () {
  'use strict';

  var MAX_H = 420;          /* 折叠阈值：内容高度超过它才折 */
  var wrap = document.querySelector('.article-content') ||
             document.querySelector('#article-container') ||
             document.querySelector('.post-content');
  if (!wrap) return;

  /* figure.highlight 是带行号表格的外层；没有则退回裸 pre */
  var blocks = [].slice.call(wrap.querySelectorAll('figure.highlight'));
  if (!blocks.length) {
    blocks = [].slice.call(wrap.querySelectorAll('pre')).filter(function (pre) {
      return !pre.closest('figure.highlight');
    });
  }
  if (!blocks.length) return;

  var folded = 0;

  blocks.forEach(function (block) {
    /* 已经折过（pjax / 重复执行）就跳过 */
    if (block.parentNode && block.parentNode.classList &&
        block.parentNode.classList.contains('code-fold-wrap')) return;

    var h = block.getBoundingClientRect().height || block.scrollHeight;

    var lines = 0;
    var pre = block.querySelector('pre') || block;
    if (pre && pre.textContent) lines = pre.textContent.replace(/\n$/, '').split('\n').length;

    /* 双阈值：高度够高，或行数够多；正文里 pre 可能被 content-visibility 跳过渲染、
       量出来的高度是 0，这时靠行数兜底，别把长代码漏掉 */
    if (h <= MAX_H + 20 && lines < 34) return;

    var box = document.createElement('div');
    box.className = 'code-fold-wrap is-folded';
    block.parentNode.insertBefore(box, block);
    box.appendChild(block);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'code-fold-btn';
    btn.setAttribute('aria-expanded', 'false');

    btn.textContent = '展开全部代码' + (lines ? '（约 ' + lines + ' 行）' : '');

    btn.addEventListener('click', function () {
      var isFolded = box.classList.toggle('is-folded');
      btn.setAttribute('aria-expanded', isFolded ? 'false' : 'true');
      btn.textContent = isFolded
        ? '展开全部代码' + (lines ? '（约 ' + lines + ' 行）' : '')
        : '收起代码';
      if (isFolded) box.scrollIntoView({ block: 'nearest' });
    });

    box.appendChild(btn);
    folded++;
  });

  if (folded) {
    document.documentElement.classList.add('has-code-fold');
  }
})();
