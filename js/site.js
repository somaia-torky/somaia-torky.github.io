// The film strip: rests on each scene long enough to read it, then moves on by itself; after the last scene it winds back to the first.
// The viewer can drag it, pause it, step through it or jump from the timeline.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var reel = $('reel'), frames = [].slice.call(reel.querySelectorAll('.frame')), n = frames.length;
  var play = $('play'), label = play.querySelector('.lbl'), walker = $('walker'), head = $('head');
  var clips = [].slice.call(document.querySelectorAll('.clip'));
  var dir = document.documentElement.dir === 'rtl' ? -1 : 1;
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // pos: scene in the middle of the strip; held: how much of its reading time has passed (0 to 1)
  var pos = 0, held = 0, target = null, auto = false, playing = false, visible = true;
  var viewer = $('viewer'), stage = $('v-scene'), vplay = $('v-play'), one = -1, dragged = false, ask = $('ask'), tv = $('tv');
  var rate = 7, mouse = false, active = -1, step = 1, drag = null, last = 0;
  var mod = function (v) { return ((v % n) + n) % n; };
  var wind = null, WIND = 1.8; // running the whole strip back to its beginning (or on to its end): where from, and seconds so far

  function measure() { step = frames[0].offsetWidth + 14; draw(); }
  function draw() {
    frames.forEach(function (f, i) {
      f.style.transform = 'translateX(' + ((i - pos) * step * dir).toFixed(1) + 'px)';
      f.style.willChange = Math.abs(i - pos) < 2 ? 'transform' : 'auto'; // phones have little memory: only the scenes in sight stay ready
    });
    var now = Math.max(0, Math.min(n - 1, Math.round(pos)));
    if (now !== active && !wind) {
      if (frames[active]) { frames[active].classList.remove('on'); clips[active].removeAttribute('aria-current'); tab(active, -1); }
      active = now; frames[now].classList.add('on'); clips[now].setAttribute('aria-current', 'true'); tab(now, 0);
      if (viewer.open) enlarge();
    }
    walker.style.insetInlineStart = head.style.insetInlineStart = Math.max(0, Math.min(100, (pos + held) / n * 100)) + '%';
    reel.style.setProperty('--holes', (pos * step * -dir).toFixed(1) + 'px');
  }
  function tab(i, v) { [frames[i].firstElementChild].concat([].slice.call(frames[i].querySelectorAll('.see'))).forEach(function (b) { b.tabIndex = v; }); } // only the middle scene takes the keyboard; Enter opens it
  function setPlaying(on) {
    playing = on; play.classList.toggle('playing', on); document.body.classList.toggle('playing-film', on);
    vplay.classList.toggle('playing', on);
    label.textContent = vplay.querySelector('.lbl').textContent = on ? play.dataset.pause : play.dataset.play;
  }
  function winding(w) { wind = w; reel.classList.toggle('wind', !!w); }
  function go(i, byItself, direct) { // direct: a scene chosen on the timeline is reached at once, however far
    auto = !!byItself; rate = direct ? 18 : 7; if (!auto) held = 0; target = mod(i); winding(null);
    if (calm || direct || Math.abs(target - pos) <= n / 2) return;
    if (!viewer.open) { winding({ from: pos, held: held, t: 0 }); return; }
    // the opened view has no strip to run: the scene itself comes in from the other side
    var side = (target < pos ? -1 : 1) * dir;
    pos = target; target = null; held = 0; draw();
    viewer.style.setProperty('--from', side); stage.firstElementChild.classList.add('again');
  }
  function tick(t) {
    var dt = Math.min(.05, (t - last) / 1000 || 0); last = t;
    if (!drag && target !== null) {
      var d = target - pos;
      if (wind) {
        wind.t = Math.min(1, wind.t + dt / WIND);
        var w = wind.t, k = w < .5 ? 4 * w * w * w : 1 - Math.pow(2 - 2 * w, 3) / 2; // starts slowly, rushes, settles
        pos = wind.from + (target - wind.from) * k; held = wind.held * (1 - k);
        if (w === 1) { pos = target; target = null; held = 0; winding(null); }
      } else if (calm || Math.abs(d) < .002) { pos = target; target = null; held = 0; }
      else { pos += d * Math.min(1, dt * rate); if (auto) held = Math.max(0, target - pos); }
      draw();
    } else if (!drag && playing && !ask.open && !tv.open && (viewer.open ? one < 0 : visible)) {
      held += dt / frames[active].dataset.hold;
      if (held >= 1) { held = 1; go(active + 1, true); }
      draw();
    }
    requestAnimationFrame(tick);
  }
  function stepBy(k) { go(Math.round(target === null ? pos : target) + k); }

  play.addEventListener('click', function () { setPlaying(!playing); });
  $('next').addEventListener('click', function () { stepBy(1); });
  $('prev').addEventListener('click', function () { stepBy(-1); });
  clips.forEach(function (c, i) { c.addEventListener('click', function () { go(i, false, true); }); });

  reel.addEventListener('pointerdown', function (e) {
    dragged = false;
    if (!e.button) drag = { x: e.clientX, pos: pos, from: Math.round(pos), moved: false };
  });
  addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 7) return;
      drag.moved = true; held = 0; target = null; winding(null); reel.classList.add('drag');
    }
    pos = drag.pos - dir * dx / step; draw();
  });
  function drop(e) {
    if (!drag) return;
    var d = drag, k = -dir * (e.clientX - d.x) / step; drag = null; reel.classList.remove('drag');
    if (d.moved) {
      dragged = true;
      // a short pull is enough to turn to the next scene
      go(e.type === 'pointercancel' || Math.abs(k * step) < 45 ? Math.round(d.pos) : d.from + (Math.round(k) || (k > 0 ? 1 : -1)));
    }
  }
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  // The opened view shows the middle scene large, in its usual layout, and follows the strip from scene to scene.
  // Any picture in it can be opened alone (one: its number, -1 when the whole scene is showing).
  // the strip shows light copies; an enlarged picture changes to its original once that has arrived
  function full(img) {
    var o = new Image(); if (!img.dataset.full) return;
    o.onload = function () { img.src = o.src; }; o.src = img.dataset.full;
  }
  function enlarge() {
    var a = frames[active].querySelector('article').cloneNode(true);
    var lost = stage.contains(document.activeElement);
    a.removeAttribute('tabindex'); a.querySelectorAll('.see').forEach(function (b) { b.tabIndex = 0; });
    openable(a).forEach(function (p) {
      p.tabIndex = 0; p.setAttribute('role', 'button'); p.setAttribute('aria-label', p.firstElementChild.alt);
    });
    a.querySelectorAll('img').forEach(full);
    stage.replaceChildren(a); stage.scrollTop = 0; one = -1; controls();
    viewer.setAttribute('aria-label', a.querySelector('h2').textContent);
    if (lost) vplay.focus();
  }
  // the photos of a scene; its drawing only when it has no photos
  function openable(el) {
    var all = [].slice.call(el.querySelectorAll('.shot')), photos = all.filter(function (p) { return !p.classList.contains('art'); });
    return photos.length ? photos : all;
  }
  function pictures() { return openable(frames[active]).map(function (p) { return p.firstElementChild; }); }
  function alone(i) {
    var all = pictures(), c, box = document.createElement('div'), row, lost = stage.contains(document.activeElement); one = (i + all.length) % all.length; c = all[one].cloneNode(); full(c);
    c.className = 'one' + (all[one].parentNode.classList.contains('art') ? '' : ' p');
    c.style.setProperty('--r', c.getAttribute('width') / c.getAttribute('height'));
    box.className = 'solo'; box.append(c);
    if (all.length > 1) { // small copies of the scene's photos, to jump between them
      box.classList.add('many'); row = document.createElement('div'); row.className = 'thumbs';
      all.forEach(function (p, k) {
        var b = document.createElement('button'), t = p.cloneNode(); b.type = 'button'; b.append(t);
        if (k === one) b.setAttribute('aria-current', 'true');
        row.append(b);
      });
      box.append(row);
    }
    stage.replaceChildren(box); controls();
    if (lost && row) row.children[one].focus();
  }
  function controls() {
    var solo = one > -1, k = solo ? 'pic' : 'scene';
    vplay.hidden = solo; $('v-back').hidden = !solo;
    [$('v-prev'), $('v-next')].forEach(function (b) {
      b.hidden = solo && pictures().length < 2; b.title = b.dataset[k]; b.setAttribute('aria-label', b.dataset[k]);
    });
  }
  function back() { var i = one; enlarge(); held = 0; openable(stage)[i].focus({ preventScroll: true }); }
  function turn(k) { if (one > -1) alone(one + k); else stepBy(k); }
  function open() { held = 0; viewer.showModal(); enlarge(); vplay.focus(); }
  // a reel plays in a small window over the site; its button, Escape and the phone's Back button all close it
  function watch(p) {
    var f = document.createElement('iframe');
    f.src = 'https://www.' + p.dataset.embed; f.title = p.dataset.name; f.allow = 'autoplay; encrypted-media; fullscreen'; f.allowFullscreen = true;
    $('tv-box').replaceChildren(f); tv.setAttribute('aria-label', p.dataset.name);
    history.pushState({ tv: 1 }, ''); tv.showModal();
  }
  tv.addEventListener('close', function () {
    $('tv-box').replaceChildren(); held = 0; // the film goes away with its sound
    if (history.state && history.state.tv) history.back();
  });
  addEventListener('popstate', function () { if (tv.open) tv.close(); });
  $('tv-close').addEventListener('click', function () { tv.close(); });
  tv.addEventListener('click', function (e) { if (e.target === tv) tv.close(); });
  // a picture of a programme, an ad or a reel, and the button under a text, ask before leaving for their page
  function asked(e) {
    var p = e.target.closest('[data-href]'); if (!p) return false;
    if (p.dataset.embed) { watch(p); return true; }
    $('ask-name').textContent = p.dataset.name; $('ask-q').textContent = p.dataset.q; $('ask-go').href = p.dataset.href; ask.showModal();
    return true;
  }
  // a work opens in this same window, so the Back button returns here, to the scene it was opened from
  function keep() { try { sessionStorage.setItem('scene', active); } catch (e) {} }
  function kept() { try { var s = sessionStorage.getItem('scene'); sessionStorage.removeItem('scene'); return s === null ? 0 : Math.min(n - 1, +s || 0); } catch (e) { return 0; } }
  $('ask-go').addEventListener('click', function () { keep(); setTimeout(function () { ask.close(); }); });
  $('ask-stay').addEventListener('click', function () { ask.close(); });
  ask.addEventListener('click', function (e) { if (e.target === ask) ask.close(); });
  function press(e) {
    if (one < 0 && asked(e)) return;
    var p = e.target.closest(one > -1 ? '.thumbs button' : '.shot'), i;
    if (one > -1) {
      if (p) alone([].indexOf.call(p.parentNode.children, p));
      else if (pictures().length > 1 && e.target.classList.contains('one')) alone(one + 1);
      else back();
    } else if ((i = openable(stage).indexOf(p)) > -1) alone(i);
  }
  var swipe = null, swiped = false;
  stage.addEventListener('pointerdown', function (e) { swipe = e.clientX; swiped = false; });
  stage.addEventListener('pointerup', function (e) {
    var dx = swipe === null ? 0 : e.clientX - swipe; swipe = null;
    if (Math.abs(dx) > 45) { swiped = true; turn(dx * dir < 0 ? 1 : -1); }
  });
  stage.addEventListener('pointercancel', function () { swipe = null; });
  stage.addEventListener('dragstart', function (e) { e.preventDefault(); });
  stage.addEventListener('click', function (e) { if (!swiped) press(e); });
  viewer.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); turn(e.key === 'ArrowRight' ? dir : -dir); }
    else if ((e.key === 'Enter' || e.key === ' ' && !mouse) && e.target.closest('.shot')) { e.preventDefault(); press(e); }
  });
  viewer.addEventListener('cancel', function (e) { if (one > -1) { e.preventDefault(); back(); } }); // Escape leaves the picture first
  viewer.addEventListener('close', function () { one = -1; held = 0; stage.replaceChildren(); });
  $('v-prev').addEventListener('click', function () { turn(-1); });
  $('v-next').addEventListener('click', function () { turn(1); });
  $('v-back').addEventListener('click', back);
  vplay.addEventListener('click', function () { setPlaying(!playing); });
  // the middle scene opens large; a scene peeking in from the side comes to the middle
  reel.addEventListener('click', function (e) {
    var f = e.target.closest('.frame'); if (!f || dragged) return;
    if (frames.indexOf(f) === active) {
      if (asked(e)) return;
      var set = openable(f), i = set.indexOf(e.target.closest('.shot')); open();
      if (i > -1 && set.length > 1) { alone(i); $('v-back').focus(); } // a photo with others beside it opens directly
    } else go(frames.indexOf(f));
  });
  $('v-close').addEventListener('click', function () { viewer.close(); });
  viewer.addEventListener('click', function (e) { if (e.target === viewer) viewer.close(); });
  reel.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.closest('.frame.on') && !e.target.closest('.see')) { e.preventDefault(); open(); } });
  // the keyboard's arrows turn the strip while it is on screen (the opened view has its own)
  addEventListener('keydown', function (e) {
    if (viewer.open || ask.open || tv.open || !visible || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); stepBy(e.key === 'ArrowRight' ? dir : -dir);
  });
  // the space bar pauses the film and starts it again, also right after a click on a button;
  // someone moving with the Tab key still presses the chosen button with it
  addEventListener('pointerdown', function () { mouse = true; }, true);
  addEventListener('keydown', function (e) { if (e.key === 'Tab') mouse = false; }, true);
  function space(e) {
    if (e.key !== ' ' || e.defaultPrevented || ask.open || tv.open || one > -1 || !(viewer.open || visible) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!mouse && e.target.closest && e.target.closest('button, a, [role=button]')) return;
    e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) setPlaying(!playing);
  }
  addEventListener('keydown', space); addEventListener('keyup', space);
  reel.addEventListener('dragstart', function (e) { e.preventDefault(); });
  var wheeled = 0;
  reel.addEventListener('wheel', function (e) {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (Math.abs(e.deltaX) > 12 && e.timeStamp - wheeled > 700) { wheeled = e.timeStamp; stepBy(e.deltaX * dir > 0 ? 1 : -1); }
  }, { passive: false });

  new IntersectionObserver(function (es) { visible = es[0].intersectionRatio > .35; }, { threshold: [0, .35, .7] }).observe(reel);
  addEventListener('resize', measure);
  // A phone may open a page it kept from before: ask for the current one, and load it when it differs (once for each version).
  function fresh() {
    var mine = document.documentElement.dataset.v;
    fetch(location.pathname, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      var now = (t.match(/<html[^>]* data-v="(\w+)"/) || [])[1];
      if (!now || now === mine || viewer.open || ask.open || tv.open || sessionStorage.getItem('fresh') === now) return;
      sessionStorage.setItem('fresh', now); keep(); location.reload();
    }).catch(function () {});
  }
  fresh();
  addEventListener('pageshow', function (e) { if (e.persisted) { kept(); if (ask.open) ask.close(); held = 0; fresh(); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) fresh(); });
  pos = kept(); measure(); setPlaying(!calm); requestAnimationFrame(tick);
})();
