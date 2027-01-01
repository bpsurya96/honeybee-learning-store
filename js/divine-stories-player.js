/* HoneyBee Learning — Redesigned Interactive Divine Story Player */
(function (global) {
  'use strict';

  var STORIES = [
    {
      slug: 'ds-001', godEmoji: '🪈', godName: 'Krishna', childEmoji: '🧒',
      lesson: 'Friendship & Kindness', lessonEmoji: '💛',
      scenes: [
        { god: '[N], come! Let me tell you something very special today.', reply: '“Oh! What is it, Krishna?”', react: '😀', sparkle: '🪈' },
        { god: 'Once a little bird had a hurt wing. Many walked right past it.', reply: '“Oh no, poor little bird…”', react: '🥺', sparkle: '🐦' },
        { god: '[N], only one child stopped and gently cared for the bird with love.', reply: '“I would help it too!”', react: '😊', sparkle: '💖' },
        { god: 'Every morning after that, the bird sang outside that child’s window. Why?', reply: '“Because kindness brings joy back!”', react: '🤔', sparkle: '💡' },
        { god: 'Yes, dear [N]! Kindness always returns as happiness. Be that child!', reply: '“I will be kind every single day!”', react: '🤩', sparkle: '✨' }
      ]
    },
    {
      slug: 'ds-002', godEmoji: '🐘', godName: 'Ganesha', childEmoji: '🧒',
      lesson: 'Courage to Keep Trying', lessonEmoji: '💪',
      scenes: [
        { god: '[N], are you ready for a tiny adventure with me today?', reply: '“Yes, Ganpati Bappa!”', react: '😀', sparkle: '🐘' },
        { god: 'A tiny ant wanted to climb a tall hill. Everyone laughed at her.', reply: '“That looks so hard…”', react: '😟', sparkle: '⛰️' },
        { god: 'Step by step, she tried again and again. She never gave up, [N]!', reply: '“Go little ant, go!”', react: '💪', sparkle: '🐜' },
        { god: 'At last she reached the very top! Everyone cheered. Why did she win?', reply: '“Because she kept trying!”', react: '🤔', sparkle: '💡' },
        { god: 'Exactly, [N]! Courage + effort always win every new beginning.', reply: '“I will never give up!”', react: '🤩', sparkle: '✨' }
      ]
    },
    {
      slug: 'ds-003', godEmoji: '🙏', godName: 'Hanuman', childEmoji: '🧒',
      lesson: 'Bravery & Faith', lessonEmoji: '🦁',
      scenes: [
        { god: '[N], I want to share a secret of true bravery. Are you listening?', reply: '“Yes, Hanuman ji!”', react: '😀', sparkle: '🙏' },
        { god: 'Once a little child felt scared in a quiet, dark room.', reply: '“Sometimes I feel scared too.”', react: '😨', sparkle: '🌙' },
        { god: 'Then the child took a deep breath and remembered faith inside their heart.', reply: '“Like taking a brave breath!”', react: '💪', sparkle: '💛' },
        { god: '[N], what chased the fear away? Strength from within and steady faith!', reply: '“My heart is strong!”', react: '🤔', sparkle: '💡' },
        { god: 'Yes, [N]! You are braver than you know. Carry courage everywhere!', reply: '“I am brave and strong!”', react: '🤩', sparkle: '✨' }
      ]
    },
    {
      slug: 'ds-005', godEmoji: '🎵', godName: 'Saraswati', childEmoji: '🧒',
      lesson: 'Love of Learning', lessonEmoji: '📚',
      scenes: [
        { god: '[N], did you know knowledge is the one treasure that grows when shared?', reply: '“Really, Saraswati Devi?”', react: '😀', sparkle: '🎵' },
        { god: 'A curious child loved asking questions and reading a little every day.', reply: '“I love learning new things!”', react: '😊', sparkle: '📚' },
        { god: 'Soon that child taught friends new songs, letters, and clever puzzles.', reply: '“Sharing makes it even more fun!”', react: '🤩', sparkle: '🎶' },
        { god: '[N], why did everyone smile around that child?', reply: '“Because learning helps everyone!”', react: '🤔', sparkle: '💡' },
        { god: 'Wonderful answer, [N]! Stay curious and your bright mind will shine!', reply: '“I will learn something new daily!”', react: '🤩', sparkle: '✨' }
      ]
    },
    {
      slug: 'ds-008', godEmoji: '⚡', godName: 'Murugan', childEmoji: '🧒',
      lesson: 'Determination & Focus', lessonEmoji: '🏆',
      scenes: [
        { god: '[N], ready to learn the secret of every young champion?', reply: '“Yes, Murugan!”', react: '😀', sparkle: '⚡' },
        { god: 'Two friends began a tricky puzzle. One rushed; the other paused to think.', reply: '“Thinking calmly helps!”', react: '🤔', sparkle: '🧩' },
        { god: 'With steady focus and patience, the pieces clicked together beautifully.', reply: '“That must feel amazing!”', react: '😊', sparkle: '🦚' },
        { god: '[N], what turns a hard task into a joyful victory?', reply: '“Focus and not rushing!”', react: '💡', sparkle: '💡' },
        { god: 'Well said, [N]! With focus in your heart, victory follows every step!', reply: '“I will focus and do my best!”', react: '🤩', sparkle: '✨' }
      ]
    },
    {
      slug: 'ds-009', godEmoji: '💫', godName: 'Vishnu', childEmoji: '🧒',
      lesson: 'Honesty & Truth', lessonEmoji: '🌟',
      scenes: [
        { god: '[N], let me share a timeless lesson about telling the truth.', reply: '“I am listening!”', react: '😀', sparkle: '💫' },
        { god: 'A child broke a clay cup by accident and felt afraid to speak up.', reply: '“Oh, that feels heavy…”', react: '😟', sparkle: '🏺' },
        { god: 'Hiding it only made the child’s heart feel sad all afternoon.', reply: '“Truth feels much lighter.”', react: '😢', sparkle: '💙' },
        { god: 'When the child finally spoke honestly, their parents gave a warm hug! Why?', reply: '“Because honesty builds trust!”', react: '🤔', sparkle: '💡' },
        { god: 'Yes, [N]! Truth is your brightest shield. Always keep a truthful heart.', reply: '“I will always tell the truth!”', react: '🤩', sparkle: '✨' }
      ]
    }
  ];

  var curStory = 0;
  var curScene = 0;
  var childName = '';
  var typeTimer = null;
  var autoTimer = null;
  var isPlaying = false;

  function resolve(text) {
    var nm = childName.trim() || 'little one';
    return String(text || '').replace(/\[N\]/g, nm);
  }

  function stopAuto() {
    isPlaying = false;
    clearTimeout(autoTimer);
    var ab = document.getElementById('spAutoBtn');
    if (ab) ab.textContent = '▶ Auto Play';
  }

  function buildDots() {
    var el = document.getElementById('spDots');
    if (!el) return;
    var scenes = STORIES[curStory].scenes;
    el.innerHTML = scenes.map(function (_, i) {
      return '<button type="button" class="sp-dot' + (i === curScene ? ' is-active' : '') + '" data-sp-dot="' + i + '" aria-label="Scene ' + (i + 1) + '"></button>';
    }).join('');
    el.querySelectorAll('[data-sp-dot]').forEach(function (b) {
      b.addEventListener('click', function () {
        stopAuto();
        curScene = Number(b.getAttribute('data-sp-dot')) || 0;
        renderScene();
      });
    });
  }

  function spawnSparkles(emoji) {
    var box = document.getElementById('spSparkles');
    if (!box) return;
    var icons = [emoji, '✨', '🌟', '💛'];
    box.innerHTML = icons.map(function (ic, i) {
      return '<span class="sp-spark" style="left:' + (14 + i * 24) + '%;animation-delay:' + (i * 0.28) + 's;">' + ic + '</span>';
    }).join('');
  }

  function triggerPageFlip() {
    var stage = document.querySelector('#storyPlayer .sp-stage');
    if (!stage) return;
    if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stage.classList.remove('is-flipping');
    void stage.offsetWidth;
    stage.classList.add('is-flipping');
  }

  function renderScene(onDone) {
    triggerPageFlip();
    var story = STORIES[curStory];
    var scene = story.scenes[curScene];
    var speechEl = document.getElementById('spSpeechText');
    var cursorEl = document.getElementById('spCursor');
    var replyEl = document.getElementById('spReply');
    var godEm = document.getElementById('spGodEmoji');
    var godNm = document.getElementById('spGodName');
    var chEm = document.getElementById('spChildEmoji');
    var chNm = document.getElementById('spChildName');
    var badge = document.getElementById('spSceneBadge');
    var lesson = document.getElementById('spLessonStrip');
    var nextBtn = document.getElementById('spNextBtn');
    var orderBtn = document.getElementById('spOrderBtn');

    if (godEm) godEm.textContent = story.godEmoji;
    if (godNm) godNm.textContent = story.godName;
    if (chEm) {
      chEm.textContent = scene.react || story.childEmoji;
      chEm.classList.remove('sp-pop');
      void chEm.offsetWidth;
      chEm.classList.add('sp-pop');
    }
    if (chNm) chNm.textContent = childName.trim() || 'Your Child';
    if (badge) badge.textContent = 'Scene ' + (curScene + 1) + ' / ' + story.scenes.length;
    if (nextBtn) nextBtn.textContent = curScene === story.scenes.length - 1 ? 'Replay ↺' : 'Next ▶';
    if (orderBtn) {
      var bp = (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
      orderBtn.href = bp + '/products/detail.html?slug=' + encodeURIComponent(story.slug);
    }
    if (replyEl) { replyEl.textContent = ''; replyEl.classList.remove('is-show'); }
    if (lesson) {
      var isLast = curScene === story.scenes.length - 1;
      lesson.style.display = isLast ? 'flex' : 'none';
      if (isLast) {
        var li = document.getElementById('spLessonIcon');
        var lv = document.getElementById('spLessonValue');
        if (li) li.textContent = story.lessonEmoji;
        if (lv) lv.textContent = story.lesson;
      }
    }

    buildDots();
    spawnSparkles(scene.sparkle);

    var line = resolve(scene.god);
    clearInterval(typeTimer);
    if (!speechEl) return;
    speechEl.textContent = '';
    if (cursorEl) cursorEl.style.display = 'inline-block';
    var idx = 0;
    typeTimer = setInterval(function () {
      if (idx < line.length) {
        speechEl.textContent += line[idx++];
      } else {
        clearInterval(typeTimer);
        if (cursorEl) cursorEl.style.display = 'none';
        if (replyEl && scene.reply) {
          replyEl.textContent = resolve(scene.reply);
          replyEl.classList.add('is-show');
        }
        if (typeof onDone === 'function') onDone();
      }
    }, 28);
  }

  function scheduleNext() {
    if (!isPlaying) return;
    autoTimer = setTimeout(function () {
      if (!isPlaying) return;
      var max = STORIES[curStory].scenes.length;
      if (curScene < max - 1) {
        curScene++;
        renderScene(scheduleNext);
      } else {
        stopAuto();
      }
    }, 1800);
  }

  function init() {
    var root = document.getElementById('storyPlayer');
    if (!root) return;

    var pillsWrap = document.getElementById('spGodPills');
    if (pillsWrap) {
      pillsWrap.innerHTML = STORIES.map(function (st, idx) {
        return '<button type="button" class="sp-god-pill' + (idx === 0 ? ' is-active' : '') + '" data-sp-god="' + idx + '">' + st.godEmoji + ' ' + st.godName + '</button>';
      }).join('');
      pillsWrap.querySelectorAll('[data-sp-god]').forEach(function (b) {
        b.addEventListener('click', function () {
          stopAuto();
          curStory = Number(b.getAttribute('data-sp-god')) || 0;
          curScene = 0;
          pillsWrap.querySelectorAll('[data-sp-god]').forEach(function (x) { x.classList.toggle('is-active', x === b); });
          renderScene();
        });
      });
    }

    var inp = document.getElementById('spNameInput');
    if (inp) {
      inp.addEventListener('input', function () {
        childName = inp.value;
        var nm = childName.trim() || 'Your Child';
        var chNm = document.getElementById('spChildName');
        if (chNm) chNm.textContent = nm;
      });
      inp.addEventListener('change', function () {
        stopAuto();
        renderScene();
      });
    }

    var prevBtn = document.getElementById('spPrevBtn');
    var nextBtn = document.getElementById('spNextBtn');
    var autoBtn = document.getElementById('spAutoBtn');
    if (prevBtn) prevBtn.addEventListener('click', function () {
      stopAuto();
      curScene = Math.max(0, curScene - 1);
      renderScene();
    });
    if (nextBtn) nextBtn.addEventListener('click', function () {
      stopAuto();
      var max = STORIES[curStory].scenes.length;
      curScene = curScene >= max - 1 ? 0 : curScene + 1;
      renderScene();
    });
    if (autoBtn) autoBtn.addEventListener('click', function () {
      if (isPlaying) { stopAuto(); return; }
      isPlaying = true;
      autoBtn.textContent = '⏸ Pause';
      if (curScene >= STORIES[curStory].scenes.length - 1) curScene = 0;
      renderScene(scheduleNext);
    });

    // Delegated 3D tilt on Divine Story book cards
    var grid = document.getElementById('divineGrid');
    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var canHover = global.matchMedia && global.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (grid && canHover && !reduced) {
      var active = null;
      grid.addEventListener('pointermove', function (e) {
        var card = e.target.closest('.ds-card');
        if (!card) {
          if (active) { active.style.removeProperty('--rx'); active.style.removeProperty('--ry'); active.classList.remove('is-tilting'); active = null; }
          return;
        }
        if (active && active !== card) {
          active.style.removeProperty('--rx'); active.style.removeProperty('--ry'); active.classList.remove('is-tilting');
        }
        active = card;
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        card.classList.add('is-tilting');
        card.style.setProperty('--rx', ((0.5 - py) * 9).toFixed(2) + 'deg');
        card.style.setProperty('--ry', ((px - 0.5) * 11).toFixed(2) + 'deg');
      });
      grid.addEventListener('pointerleave', function () {
        if (!active) return;
        active.style.removeProperty('--rx'); active.style.removeProperty('--ry'); active.classList.remove('is-tilting'); active = null;
      });
    }

    renderScene();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
