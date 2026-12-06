import { Space } from './space.js';
import { createCompatibleSpace } from './compatible-space.js';
import { prepareEntryCues } from './entry-cues.js';
import { wrapSphereLabels } from './sphere-labels.js';
import musicData from './assets/catalog.json';
import { TAU, clamp, disk, dotTitle, drawWormhole, ease, gaussian, glassBubble, imageAt,
  mix, recordAt, rgba, seeded, smooth } from './visuals.js';

const $ = id => document.getElementById(id);
const app = $('app');
const canvas = $('scene');
const ctx = canvas.getContext('2d', { alpha: false });
const scenes = [...app.querySelectorAll('section')];
const catalog = new Map(musicData.tracks.map(track => [track.id, track]));
const space = new Space(musicData.worlds);
const playButton = $('play');
const audioStatus = $('audio-status');
const preview = new Audio();
preview.loop = true;
preview.preload = 'none';
const previewExtension = preview.canPlayType('audio/mp4; codecs="mp4a.40.2"') ? 'm4a' : 'mp3';
const ambience = new Audio();
ambience.loop = true;
ambience.preload = 'none';
const compatibleSpace = createCompatibleSpace(space, catalog, musicPath, () => ambience.pause());
const entryCues = prepareEntryCues();
const effects = new Map();
const images = new Map();
const pointers = new Map();
const motionLess = matchMedia('(prefers-reduced-motion: reduce)');
const scanlines = ctx ? makeScanlines() : null;

let width = 1, height = 1, ratio = 1;
let mode = 'welcome', openedAt = 0, worldTime = 0, previousFrame = 0;
let selected, currentTrack, recordPositions = [], visible = [], layout;
let pendingTap, gesture, canvasTap, warpOrigin, warped, importAt, motes;
let noticeTimeout, previewTimer, introTimer;
let graphicsAvailable = Boolean(ctx);

function image(src, fallback, priority) {
  if (images.has(src)) return images.get(src);
  const bitmap = new Image();
  bitmap.decoding = 'async';
  if (priority) bitmap.fetchPriority = priority;
  if (fallback) {
    bitmap.addEventListener('error', () => { bitmap.src = fallback; }, { once: true });
  }
  images.set(src, bitmap);
  bitmap.src = src;
  return bitmap;
}

function portrait(listener, priority) {
  return image(listener.portrait.replace(/\.png$/, '.webp'), listener.portrait, priority);
}

function trackArtwork(track, detail = false) {
  const original = `assets/records/${track.id}.png`;
  const thumbnail = image(`assets/records/thumbs/${track.id}.webp`, original);
  if (!detail) return thumbnail;
  const enlarged = image(`assets/records/${track.id}.webp`, original);
  return enlarged.complete && enlarged.naturalWidth ? enlarged : thumbnail;
}

function previewStatus(message = '') {
  clearTimeout(previewTimer);
  audioStatus.textContent = message;
  audioStatus.hidden = !message;
}

function showPreviewProgress() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    if (mode === 'detail') previewStatus('Buffering preview…');
  }, 320);
}

function musicPath(name) { return `assets/audio/${name}.${name.startsWith('se_') ? 'mp3' : previewExtension}`; }

function playAudio(audio) {
  const result = audio.play();
  return result || Promise.resolve();
}

function sound(name) {
  if (entryCues.play(name)) return;
  let audio = effects.get(name);
  if (!audio) {
    audio = new Audio(musicPath(`se_${name}`));
    effects.set(name, audio);
  }
  if (audio.readyState > 0) audio.currentTime = 0;
  audio.volume = .6;
  playAudio(audio).catch(() => {});
}

function playAmbience(name, volume) {
  const path = new URL(musicPath(name), document.baseURI).href;
  if (ambience.src !== path) ambience.src = path;
  ambience.volume = volume;
  playAudio(ambience).catch(() => {});
}

function playPreview() {
  const track = currentTrack;
  previewStatus();
  showPreviewProgress();
  playAudio(preview).catch(error => {
    if (error.name === 'AbortError' || track !== currentTrack || mode !== 'detail') return;
    previewStatus('Tap play to retry the preview.');
  });
}

preview.addEventListener('play', syncPlayButton);
preview.addEventListener('playing', () => previewStatus());
preview.addEventListener('waiting', showPreviewProgress);
preview.addEventListener('pause', () => {
  syncPlayButton();
  previewStatus();
});
preview.addEventListener('error', () => {
  if (mode === 'detail' && currentTrack) previewStatus('Preview could not load. Tap play to retry.');
});

function syncPlayButton() {
  playButton.textContent = preview.paused ? '▶' : '❚❚';
  playButton.setAttribute('aria-label', preview.paused ? 'Play preview' : 'Pause preview');
}

function announce(message) {
  clearTimeout(noticeTimeout);
  $('notice').textContent = message;
  noticeTimeout = setTimeout(() => { $('notice').textContent = ''; }, 2500);
}

function setMode(next) {
  clearTimeout(introTimer);
  mode = next;
  openedAt = performance.now() / 1000;
  app.dataset.screen = next;
  for (const scene of scenes) scene.hidden = scene.id !== next;
  if (next === 'consent' && graphicsAvailable) drawConsentHeading();
  if (next === 'intro') {
    introTimer = setTimeout(arrive, 2450);
    if (graphicsAvailable) {
      for (const listener of space.worlds[0].listeners.slice(0, 2)) portrait(listener, 'high');
    }
  }
  if (next === 'explore') {
    $('world-title').textContent = space.name;
    if (!graphicsAvailable) compatibleSpace.render();
  }
  if (next === 'inspect') $('listener-title').textContent = selected.listener.name;
  if (next === 'detail') drawTrackHeading();
  if (next === 'transfer') {
    $('phone').hidden = $('return').hidden = $('import-hint').hidden = false;
    importAt = null;
  }
}

function arrive() {
  pendingTap = null;
  setMode('explore');
}

function startOver() {
  preview.pause();
  compatibleSpace.stop();
  selected = currentTrack = null;
  pendingTap = null;
  space.reset();
  setMode('welcome');
  sound('back');
  playAmbience('bgm_idle', .35);
}

function bindEntryControl(id, next, cue) {
  const control = $(id);
  let playedOnPress = false;
  control.addEventListener('pointerdown', event => {
    playedOnPress = event.button === 0 && (event.pointerType === 'mouse' || entryCues.running);
    if (playedOnPress) sound(cue);
  });
  control.addEventListener('pointercancel', () => { playedOnPress = false; });
  control.addEventListener('click', event => {
    // A first touch can unlock audio on the click. Keyboard activation plays here too.
    if (!playedOnPress || event.detail === 0) sound(cue);
    playedOnPress = false;
    setMode(next);
    if (next === 'consent') playAmbience('bgm_idle', .35);
    if (next === 'intro') playAmbience('bgm_hub', .18);
  });
}
bindEntryControl('begin', 'consent', 'tap');
bindEntryControl('allow', 'intro', 'yes');
bindEntryControl('decline', 'intro', 'no');
$('skip').addEventListener('click', arrive);
$('exit').addEventListener('click', startOver);
$('save').addEventListener('click', () => { sound('warp'); setMode('transfer'); });
$('return').addEventListener('click', returnToRecord);
$('phone').addEventListener('click', beginImport);
playButton.addEventListener('click', () => {
  if (preview.paused) {
    if (preview.error) preview.load();
    playPreview();
  } else {
    preview.pause();
  }
});

function openBubble(object) {
  pendingTap = null;
  selected = object;
  currentTrack = null;
  for (const id of selected.listener.tracks) trackArtwork(catalog.get(id));
  sound('bubble');
  setMode('inspect');
}

function openRecord(record) {
  currentTrack = record.track;
  $('track-title').textContent = currentTrack.title;
  $('track-artist').textContent = currentTrack.artist;
  $('track-album').textContent = currentTrack.album;
  ambience.pause();
  sound('record');
  preview.src = musicPath(currentTrack.id);
  setMode('detail');
  playPreview();
  image('assets/glass-phone.png', null, 'low');
  syncPlayButton();
}

function returnToRecord() {
  if (importAt !== null) return;
  sound('back');
  setMode('detail');
}

function returnToBubble() {
  preview.pause();
  sound('back');
  playAmbience('bgm_hub', .18);
  setMode('inspect');
}

function beginImport() {
  if (mode !== 'transfer' || importAt !== null) return;
  importAt = performance.now() / 1000;
  $('phone').hidden = $('return').hidden = $('import-hint').hidden = true;
  const random = seeded(currentTrack.id.charCodeAt(0), currentTrack.id.length);
  motes = Array.from({ length: 42 }, (_, index) => ({
    angle: TAU * index / 42 + mix(-.12, .12, random()),
    delay: random() * .55,
    path: mix(-.24, .24, random()),
    color: ['#abdfff', '#cdb3ff', '#ffceef', '#a3fff4'][index % 4],
    size: mix(.8, 2.7, random())
  }));
  sound('import');
}

function completeImport() {
  try {
    const collection = new Set(JSON.parse(localStorage.getItem('window-saved-records') ?? '[]'));
    collection.add(currentTrack.id);
    localStorage.setItem('window-saved-records', JSON.stringify([...collection]));
  } catch {
    // Playback and the transfer animation also work when private browsing restricts storage.
  }
  sound('got');
  announce(`You got a new song. ${currentTrack.title}.`);
}

function resize() {
  width = app.clientWidth;
  height = app.clientHeight;
  ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  canvas.width = Math.ceil(width * ratio);
  canvas.height = Math.ceil(height * ratio);
  const unit = Math.min(width, height);
  const playerTop = height * .683;
  const recordRadius = Math.min(width * .37, height * .239, 345);
  const recordY = playerTop - recordRadius - clamp(height * .027, 10, 24);
  const phoneHeight = Math.min(height * .41, width * .60, 360);
  const phoneWidth = phoneHeight * 460 / 720;
  const phoneY = height * .565;
  const entryScale = Math.min(width / 1300, height / 850);
  layout = { unit, entryScale, playerTop, recordRadius, recordY, phoneHeight, phoneWidth, phoneY,
    inspectRadius: unit * .389 };
  const sizes = {
    'record-y': recordY, 'record-size': recordRadius * 2,
    'player-top': playerTop, 'phone-width': phoneWidth, 'phone-height': phoneHeight, 'phone-y': phoneY,
    'import-hint-top': phoneY - phoneHeight / 2 - clamp(unit * .065, 34, 58)
  };
  for (const [key, value] of Object.entries(sizes)) app.style.setProperty(`--${key}`, `${value}px`);
  if (graphicsAvailable && mode === 'detail') drawTrackHeading();
  if (graphicsAvailable && mode === 'consent') drawConsentHeading();
}

function drawConsentHeading() {
  const heading = $('consent-heading');
  const w = heading.clientWidth, h = heading.clientHeight;
  if (!w || !h) return;
  heading.width = Math.ceil(w * ratio);
  heading.height = Math.ceil(h * ratio);
  const painter = heading.getContext('2d');
  if (!painter) return;
  painter.scale(ratio, ratio);
  dotTitle(painter, 'Share your device info?', w / 2, h / 2, 25, w * .98, '#f1f4ff');
  app.dataset.consentPainted = 'true';
}

function drawTrackHeading() {
  const heading = $('track-heading');
  const w = heading.clientWidth, h = heading.clientHeight;
  if (!w || !h || !currentTrack) return;
  heading.width = Math.ceil(w * ratio);
  heading.height = Math.ceil(h * ratio);
  const painter = heading.getContext('2d');
  if (!painter) return;
  painter.scale(ratio, ratio);
  dotTitle(painter, currentTrack.title, w / 2, h * .56, h * .69, w * .97, '#f1f5ff');
}

function makeScanlines() {
  const tile = document.createElement('canvas');
  tile.width = 1;
  tile.height = 4;
  const lines = tile.getContext('2d');
  lines.fillStyle = 'rgba(136,172,237,.042)';
  lines.fillRect(0, 1, 1, 1);
  return ctx.createPattern(tile, 'repeat');
}

function drawWelcome(time) {
  const ripple = image('assets/entry/ink.webp', null, 'low');
  if (!ripple.complete || !ripple.naturalWidth) return;
  const cx = width / 2, y = height * .625;
  const pulse = .5 + .5 * Math.sin(time * 2.6);
  const scale = layout.entryScale;
  const diameter = (185 + 49 * pulse) * scale / .70;
  const step = Math.max(4, 8 * scale);
  const wavelength = Math.max(190, 535 * scale);
  ctx.fillStyle = '#0c0d17';
  ctx.fillRect(0, 0, width, height);
  for (let x = step / 2; x < width; x += step) {
    const signal = x / wavelength + time * .22;
    const beat = Math.floor(signal), phase = signal - beat;
    const crest = .47 + .10 * Math.sin(beat * 1.31);
    const kick = gaussian((phase - crest) / .032);
    const shoulder = gaussian((phase - crest + .14) / .083);
    const recovery = gaussian((phase - crest - .21) / .094);
    const spread = Math.max(step * .53, scale * (15 + 88 * kick + 28 * shoulder + 39 * recovery));
    const lift = scale * (20 * kick - 9 * recovery);
    const hue = .5 + .5 * Math.sin(x / width * TAU * 1.22 + time * .55);
    const cool = hue < .5, shift = cool ? hue * 2 : hue * 2 - 1;
    const red = Math.round(cool ? mix(87, 128, shift) : mix(128, 224, shift));
    const green = Math.round(cool ? mix(230, 150, shift) : mix(150, 110, shift));
    const blue = Math.round(cool ? mix(244, 243, shift) : mix(243, 216, shift));
    const reach = Math.ceil((spread + Math.abs(lift)) / step);
    for (let row = -reach; row <= reach; row++) {
      const amount = clamp(1 - Math.abs(row * step - lift) / spread);
      if (amount < .03) continue;
      const baseline = y + 24 * scale + row * step;
      const flicker = .52 + .35 * Math.sin(x * .031 + row * 2.47 + time * 1.7);
      const dim = 1 - .75 * gaussian((x - cx) / Math.max(30, 117 * scale)) *
        gaussian((baseline - y) / Math.max(5, 12 * scale));
      const alpha = (66 + 112 * amount) / 255 * (.64 + .37 * flicker) * dim;
      ctx.fillStyle = `rgba(${red},${green},${blue},${alpha})`;
      disk(ctx, x, baseline, step * (.18 + .53 * Math.sqrt(amount)) * (.74 + .28 * flicker) / 2);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.globalAlpha = (224 + 24 * pulse) / 255;
  imageAt(ctx, ripple, cx, y, diameter);
  ctx.restore();
  dotTitle(ctx, 'Let’s discover new music.', cx, height * .258, Math.max(16, 44 * scale), width * .73, '#e5eaff');
  if (!app.dataset.welcomePainted) app.dataset.welcomePainted = 'true';
}

function drawInspect(now) {
  const t = ease(clamp((now - openedAt) / .43));
  const cx = width / 2, cy = height / 2;
  const radius = mix(selected.radius * .75, layout.inspectRadius, t);
  glassBubble(ctx, cx, cy, radius, selected.listener.accent);
  const avatarSize = radius * .255;
  const avatarY = cy - radius * .81;
  glassBubble(ctx, cx, avatarY, avatarSize / 2, selected.listener.accent);
  const avatar = portrait(selected.listener);
  if (avatar.naturalWidth) {
    imageAt(ctx, avatar, cx, avatarY, avatarSize * .83, avatarSize * .83 * avatar.naturalHeight / avatar.naturalWidth);
  }

  const records = selected.listener.tracks;
  recordPositions = [];
  if (t < .64) return;
  const clock = motionLess.matches ? 0 : now - openedAt;
  for (let i = 0; i < records.length; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5)) + clock * .091;
    const distance = radius * .73 * Math.sqrt((i + .62) / records.length);
    const x = cx + Math.cos(angle) * distance;
    const y = cy + Math.sin(angle) * distance * .9 + radius * .08;
    const r = clamp(radius * (.111 + .028 * ((i * 7) % 5) / 4), 14, 63);
    const track = catalog.get(records[i]);
    recordAt(ctx, trackArtwork(track), x, y, r, clock * (i % 2 ? .72 : -.61) + i * .17);
    recordPositions.push({ x, y, radius: r, track });
  }
}

function drawDetail(now) {
  const t = ease(clamp((now - openedAt) / .36));
  const radius = mix(20, layout.recordRadius, t);
  const spin = motionLess.matches ? 0 : now * .66;
  recordAt(ctx, trackArtwork(currentTrack, true), width / 2, layout.recordY, radius, spin);
  const pulse = motionLess.matches ? 1 : .5 + .5 * Math.sin((now - openedAt) * 2.25 + .85);
  if (t > .72) {
    const y = layout.recordY + radius * .49;
    const h = clamp(radius * .31, 27, 70);
    const w = radius * 1.72;
    ctx.save();
    ctx.translate(width / 2, y);
    ctx.scale(1, h / w);
    const bg = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    bg.addColorStop(0, `rgba(3,6,16,${.81 * pulse})`);
    bg.addColorStop(1, 'rgba(3,6,16,0)');
    ctx.fillStyle = bg;
    disk(ctx, 0, 0, w / 2);
    ctx.fill();
    ctx.restore();
    dotTitle(ctx, 'Tap the record to save', width / 2, y, clamp(radius * .14, 12, 28), w * .93, '#fff', pulse);
  }
}

function drawTransfer(now) {
  const cx = width / 2;
  const { phoneY, phoneHeight, phoneWidth, unit } = layout;
  const elapsed = importAt === null ? 0 : now - importAt;
  const light = importAt === null ? 0 : smooth(.02, 1.4, elapsed) * (1 - smooth(2.15, 3.2, elapsed));
  const bubbleRadius = Math.hypot(width, height) * .49;
  glassBubble(ctx, cx, height * .54, bubbleRadius, '#a793db', .045 + light * .79);
  if (light > .005) {
    const glow = ctx.createRadialGradient(cx, phoneY * .85, 0, cx, phoneY * .85, unit * .66);
    glow.addColorStop(0, `rgba(202,191,255,${light * .24})`);
    glow.addColorStop(.35, `rgba(117,179,240,${light * .12})`);
    glow.addColorStop(1, 'rgba(101,119,221,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  const collectY = phoneY - phoneHeight * .29;
  if (importAt !== null && elapsed < 1.9) drawMotes(elapsed, cx, collectY);
  const pulse = smooth(2.39, 2.60, elapsed) * (1 - smooth(2.60, 2.94, elapsed));
  imageAt(ctx, images.get('assets/glass-phone.png'), cx, phoneY,
    phoneWidth * (1 + .113 * pulse), phoneHeight * (1 + .113 * pulse));

  if (importAt === null) {
    const y = phoneY - phoneHeight / 2 - clamp(unit * .10, 55, 90);
    dotTitle(ctx, 'Import to device', cx, y, clamp(unit * .044, 18, 37), width * .72, '#dfecff');
  } else if (elapsed > 1.13 && elapsed < 2.51) {
    const rise = ease(clamp((elapsed - 1.35) / .40));
    const fall = ease(clamp((elapsed - 1.76) / .72));
    const y = mix(collectY - phoneHeight * .26 * rise, phoneY + phoneHeight * .15, fall);
    const radius = unit * .093 * smooth(1.13, 1.52, elapsed) * (1 - .95 * fall);
    ctx.save();
    ctx.globalAlpha = 1 - smooth(2.25, 2.51, elapsed);
    if (radius > 1) recordAt(ctx, trackArtwork(currentTrack, true), cx, y, radius, elapsed * 1.8);
    ctx.restore();
  } else if (elapsed >= 2.95) {
    if (motes.length) {
      completeImport();
      motes.length = 0;
    }
    const opacity = smooth(2.95, 3.19, elapsed) * (1 - smooth(4.19, 4.51, elapsed));
    dotTitle(ctx, 'You got a new song', cx, phoneY - phoneHeight / 2 - 49,
      clamp(unit * .046, 18, 38), width * .83, '#f1d8fd', opacity);
    if (elapsed > 4.51) returnToBubble();
  }
}

function drawMotes(elapsed, x, y) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const mote of motes) {
    const progress = clamp((elapsed - mote.delay) / 1.28);
    if (progress <= 0 || progress >= 1) continue;
    const position = t => {
      const speed = 1 - ease(t);
      const angle = mote.angle + Math.sin(t * Math.PI) * mote.path;
      return [x + Math.cos(angle) * width * .81 * speed, y + Math.sin(angle) * height * .82 * speed];
    };
    const [px, py] = position(progress);
    const [tx, ty] = position(Math.max(0, progress - .083));
    const alpha = smooth(0, .15, progress) * (1 - smooth(.72, 1, progress));
    const tail = Math.hypot(px - tx, py - ty);
    if (tail > 1) {
      const streak = ctx.createLinearGradient(tx, ty, px, py);
      streak.addColorStop(0, rgba(mote.color, 0));
      streak.addColorStop(.8, rgba(mote.color, alpha * .38));
      streak.addColorStop(1, rgba(mote.color, alpha * .95));
      ctx.strokeStyle = streak;
      ctx.lineWidth = mote.size;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
    disk(ctx, px, py, mote.size);
    ctx.shadowColor = mote.color;
    ctx.shadowBlur = 11;
    ctx.fillStyle = rgba('#edf9ff', alpha);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function frame(milliseconds) {
  const now = milliseconds / 1000;
  const dt = Math.min(.05, now - (previousFrame || now));
  previousFrame = now;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#030408';
  ctx.fillRect(0, 0, width, height);
  const animationTime = motionLess.matches ? 0 : now;
  switch (mode) {
    case 'welcome': drawWelcome(animationTime); break;
    case 'intro':
      dotTitle(ctx, 'Enter the unknown feed.', width / 2, height / 2 - 20, 32, width * .72,
        '#f5d7f1', smooth(0, .75, now - openedAt));
      break;
    case 'explore':
      if (!pointers.size) space.coast(dt);
      if (!motionLess.matches) worldTime += dt;
      visible = space.draw(ctx, width, height, ratio, worldTime, portrait);
      break;
    case 'warp': {
      const progress = clamp((now - openedAt) / (motionLess.matches ? .65 : 2.75));
      if (progress > .63 && !warped) {
        space.swap();
        warped = true;
      }
      if (progress < .25 || progress > .72) space.draw(ctx, width, height, ratio, worldTime, portrait);
      drawWormhole(ctx, width, height, warpOrigin, progress);
      if (progress === 1) arrive();
      break;
    }
    case 'inspect': space.drawStars(ctx, width, height); drawInspect(now); break;
    case 'detail': space.drawStars(ctx, width, height); drawDetail(now); break;
    case 'transfer': drawTransfer(now); break;
  }
  if (mode !== 'welcome') {
    ctx.fillStyle = scanlines;
    ctx.fillRect(0, 0, width, height);
  }
}

function hit(x, y, point) {
  return Math.hypot(x - (point.px ?? point.x), y - (point.py ?? point.y)) <= point.radius;
}

function tap(x, y) {
  if (mode === 'explore') {
    const target = [...visible].reverse().find(object => object.listener && hit(x, y, object));
    if (target) { openBubble(target); return; }
    if (visible.some(object => hit(x, y, object))) { pendingTap = null; return; }
    const now = performance.now();
    if (pendingTap && now - pendingTap.time < 390 && Math.hypot(x - pendingTap.x, y - pendingTap.y) < 42) {
      warpOrigin = { x, y };
      pendingTap = null;
      warped = false;
      sound('warp');
      setMode('warp');
    } else {
      pendingTap = { x, y, time: now };
    }
  } else if (mode === 'inspect') {
    const record = recordPositions.find(object => hit(x, y, object));
    if (record) openRecord(record);
    else if (Math.hypot(x - width / 2, y - height / 2) > layout.inspectRadius + 14) arrive();
  } else if (mode === 'detail') returnToBubble();
  else if (mode === 'transfer') returnToRecord();
}

function pointer(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function pair() {
  const [a, b] = pointers.values();
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
}

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  canvasTap = null;
  const point = pointer(event);
  pointers.set(event.pointerId, point);
  if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
  if (pointers.size === 1) gesture = { start: point, dragged: false, time: event.timeStamp };
  else {
    gesture.dragged = true;
    pendingTap = null;
  }
  if (space) space.velocity.x = space.velocity.y = 0;
});

canvas.addEventListener('pointermove', event => {
  const last = pointers.get(event.pointerId);
  if (!last) return;
  const point = pointer(event);
  const before = pointers.size > 1 ? pair() : null;
  pointers.set(event.pointerId, point);
  if (mode !== 'explore') return;
  if (before) {
    const after = pair();
    space.pan(after.x - before.x, after.y - before.y);
    space.zoomAt(after.distance / Math.max(1, before.distance), after.x, after.y, width, height);
    return;
  }
  if (!gesture.dragged && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) >= 6) {
    gesture.dragged = true;
    pendingTap = null;
    space.pan(point.x - gesture.start.x, point.y - gesture.start.y);
  } else if (gesture.dragged) {
    const dx = point.x - last.x, dy = point.y - last.y;
    const seconds = Math.max(.013, (event.timeStamp - gesture.time) / 1000);
    space.pan(dx, dy);
    space.velocity.x = clamp(dx / seconds, -1300, 1300) * .44;
    space.velocity.y = clamp(dy / seconds, -1300, 1300) * .44;
  }
  gesture.time = event.timeStamp;
});

function release(event) {
  if (!pointers.delete(event.pointerId) || pointers.size) return;
  const wasTap = gesture && !gesture.dragged && event.type === 'pointerup';
  if (space && (event.type !== 'pointerup' || event.timeStamp - gesture.time > 100)) {
    space.velocity.x = space.velocity.y = 0;
  }
  gesture = null;
  canvasTap = wasTap ? pointer(event) : null;
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('lostpointercapture', release);
canvas.addEventListener('click', event => {
  if (!('PointerEvent' in window)) {
    const point = pointer(event);
    tap(point.x, point.y);
    return;
  }
  if (!canvasTap) return;
  const { x, y } = canvasTap;
  canvasTap = null;
  tap(x, y);
});

canvas.addEventListener('wheel', event => {
  if (mode !== 'explore') return;
  event.preventDefault();
  pendingTap = null;
  const { x, y } = pointer(event);
  const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
  space.zoomAt(Math.exp(clamp(-event.deltaY * scale * .00165, -.70, .70)), x, y, width, height);
}, { passive: false });

document.addEventListener('keydown', event => {
  if (mode === 'explore' && ['+', '=', '-'].includes(event.key)) {
    space.zoomAt(event.key === '-' ? 1 / 1.19 : 1.19, width / 2, height / 2, width, height);
  }
  if (event.key === 'Escape') {
    if (mode === 'explore') startOver();
    else if (mode === 'inspect') arrive();
    else if (mode === 'detail') returnToBubble();
    else if (mode === 'transfer') returnToRecord();
  }
});

function useCompatibleSpace(error) {
  if (error) console.warn('Canvas rendering stopped; using the HTML bubble space.', error);
  graphicsAvailable = false;
  canvas.hidden = true;
  app.dataset.compatible = 'true';
  delete app.dataset.engineReady;
  delete app.dataset.consentPainted;
  delete app.dataset.welcomePainted;
  if (mode === 'explore' || mode === 'warp' || mode === 'inspect' || mode === 'detail' || mode === 'transfer') {
    preview.pause();
    arrive();
  }
}

function animate(time) {
  try {
    frame(time);
    requestAnimationFrame(animate);
  } catch (error) {
    useCompatibleSpace(error);
  }
}

if ('ResizeObserver' in window) new ResizeObserver(resize).observe(app);
else window.addEventListener('resize', resize);
resize();
wrapSphereLabels();
if (graphicsAvailable) {
  app.dataset.engineReady = 'true';
  requestAnimationFrame(animate);
} else {
  useCompatibleSpace();
}
