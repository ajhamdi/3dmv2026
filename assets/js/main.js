/* 3DMV home page: UI interactions (navigation, reveals, tilt cards, counters, 3D photo ring). */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Navigation ---------- */
  var nav = document.getElementById('nav');
  var toggle = document.getElementById('navToggle');
  var links = document.querySelectorAll('.nav-links a');

  function onScrollNav() {
    nav.classList.toggle('scrolled', window.scrollY > 40);
  }
  window.addEventListener('scroll', onScrollNav, { passive: true });
  onScrollNav();

  toggle.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  links.forEach(function (a) {
    a.addEventListener('click', function () {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });

  /* ---------- Reveal on scroll ---------- */
  var revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          var el = e.target;
          var siblings = Array.prototype.filter.call(el.parentNode.children, function (c) {
            return c.classList.contains('reveal');
          });
          var idx = siblings.indexOf(el);
          el.style.transitionDelay = Math.min(idx, 8) * 70 + 'ms';
          el.classList.add('in');
          setTimeout(function () { el.style.transitionDelay = ''; }, 1200 + idx * 70);
          io.unobserve(el);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- Active nav link ---------- */
  var sections = Array.prototype.map.call(
    document.querySelectorAll('.nav-links a[href^="#"]'),
    function (a) { return { a: a, el: document.querySelector(a.getAttribute('href')) }; }
  ).filter(function (s) { return s.el; });

  function updateActive() {
    var mid = window.innerHeight * 0.4;
    sections.forEach(function (s) {
      var r = s.el.getBoundingClientRect();
      s.a.classList.toggle('active', r.top <= mid && r.bottom > mid);
    });
  }
  window.addEventListener('scroll', updateActive, { passive: true });
  updateActive();

  /* ---------- Counters ---------- */
  var nums = document.querySelectorAll('[data-count]');
  function runCount(el) {
    var target = parseInt(el.getAttribute('data-count'), 10);
    if (reduceMotion) { el.textContent = target; return; }
    var start = performance.now();
    var dur = 1400;
    (function step(t) {
      var p = Math.min(1, (t - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased);
      if (p < 1) requestAnimationFrame(step);
    })(start);
  }
  if ('IntersectionObserver' in window) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { runCount(e.target); cio.unobserve(e.target); }
      });
    }, { threshold: 0.6 });
    nums.forEach(function (n) { cio.observe(n); });
  } else {
    nums.forEach(function (n) { n.textContent = n.getAttribute('data-count'); });
  }

  /* ---------- 3D tilt cards ---------- */
  if (!reduceMotion) {
    document.querySelectorAll('[data-tilt]').forEach(function (card) {
      var isEdition = card.classList.contains('edition');
      var max = isEdition ? 9 : 12;
      card.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        var r = card.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width;
        var y = (e.clientY - r.top) / r.height;
        var ry = (x - 0.5) * 2 * max;
        var rx = -(y - 0.5) * 2 * max;
        if (isEdition) {
          card.style.setProperty('--rx', rx.toFixed(2) + 'deg');
          card.style.setProperty('--ry', ry.toFixed(2) + 'deg');
          card.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
          card.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
        } else {
          card.style.transform = 'perspective(900px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) translateZ(0)';
        }
      });
      card.addEventListener('pointerleave', function () {
        if (isEdition) {
          card.style.setProperty('--rx', '0deg');
          card.style.setProperty('--ry', '0deg');
        } else {
          card.style.transform = '';
        }
      });
      if (isEdition) {
        card.addEventListener('mouseenter', function () {
          window.dispatchEvent(new CustomEvent('3dmv:edition', { detail: card.getAttribute('data-year') }));
        });
        card.addEventListener('mouseleave', function () {
          window.dispatchEvent(new CustomEvent('3dmv:edition', { detail: null }));
        });
      }
    });
  }

  /* ---------- Timeline progress ---------- */
  var timeline = document.querySelector('.timeline');
  var fill = document.getElementById('trackFill');
  function updateTrack() {
    if (!timeline || !fill) return;
    var r = timeline.getBoundingClientRect();
    var vh = window.innerHeight;
    var p = (vh * 0.65 - r.top) / r.height;
    p = Math.max(0, Math.min(1, p));
    fill.style.height = (p * 100).toFixed(1) + '%';
  }
  window.addEventListener('scroll', updateTrack, { passive: true });
  window.addEventListener('resize', updateTrack);
  updateTrack();

  /* ---------- 3D photo ring ---------- */
  var stage = document.getElementById('ringStage');
  var ring = document.getElementById('ring');
  if (stage && ring) {
    var figs = ring.querySelectorAll('figure');
    var n = figs.length;
    var angle = 0;
    var velocity = reduceMotion ? 0 : 0.08;
    var autoSpeed = reduceMotion ? 0 : 0.08;
    var dragging = false;
    var lastX = 0;
    var moved = 0;
    var visible = false;

    function layout() {
      var w = ring.offsetWidth;
      var radius = Math.round((w / 2 + 14) / Math.tan(Math.PI / n));
      figs.forEach(function (f, i) {
        f.style.transform = 'rotateY(' + (i * 360 / n) + 'deg) translateZ(' + radius + 'px)';
      });
      ring.dataset.radius = radius;
    }
    layout();
    window.addEventListener('resize', layout);

    function render() {
      var r = +ring.dataset.radius || 600;
      ring.style.transform = 'translateZ(' + (-r - 60) + 'px) rotateX(-6deg) rotateY(' + angle + 'deg)';
    }

    function tick() {
      if (visible) {
        if (!dragging) {
          velocity += (autoSpeed - velocity) * 0.02;
          angle += velocity;
        }
        render();
      }
      requestAnimationFrame(tick);
    }
    render();
    requestAnimationFrame(tick);

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
      }).observe(stage);
    } else {
      visible = true;
    }

    stage.addEventListener('pointerdown', function (e) {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      stage.classList.add('dragging');
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX;
      lastX = e.clientX;
      moved += Math.abs(dx);
      velocity = dx * 0.25;
      angle += velocity;
    });
    function endDrag() {
      dragging = false;
      stage.classList.remove('dragging');
    }
    stage.addEventListener('pointerup', function (e) {
      endDrag();
      if (moved < 5) {
        // Treat as a click: open the photo under the pointer.
        var el = document.elementsFromPoint(e.clientX, e.clientY).filter(function (x) {
          return x.tagName === 'FIGURE';
        })[0];
        if (el) {
          var img = el.querySelector('img');
          if (img) window.open(img.src, '_blank', 'noopener');
        }
      }
    });
    stage.addEventListener('pointercancel', endDrag);
  }
})();
