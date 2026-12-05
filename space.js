import { TAU, clamp, disk, gaussian, glassBubble, imageAt, mix, rgba, seeded, smooth } from './visuals.js?v=3';

const NEAR_ENTRY = [[-1, 0], [0, -1], [1, 0], [0, 1], [-1, -1], [1, -1]];
const SIZE_TIERS = [.8, 1, 1.25];
const DUST = ['#65b0bc', '#bc7a5e', '#aa83d5', '#87ae8e', '#bd7caa'];
const TILE_LIMIT = 132;
const STAR_LIMIT = 36;
const STAR_SIZE = 440;

function remember(cache, key, value, limit) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > limit) cache.delete(cache.keys().next().value);
  return value;
}

function starTile(column, row, world) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = STAR_SIZE;
  const ctx = tile.getContext('2d');
  const image = ctx.createImageData(STAR_SIZE, STAR_SIZE);
  const pixels = image.data;
  const random = seeded(column + 973 + world * 59, row - 415);
  for (let i = 0; i < 14500; i++) {
    const x = Math.floor(random() * STAR_SIZE), y = Math.floor(random() * STAR_SIZE);
    const gx = column + x / STAR_SIZE - .5, gy = row + y / STAR_SIZE - .5;
    const flow = gy + gx * .42 - Math.sin(gx * 1.31 + 1.6) * .16 - .08;
    const distance = flow - Math.round(flow / 3.7) * 3.7;
    const band = gaussian(distance / .16);
    const lane = 1 - .69 * gaussian((distance - .026 - .032 * Math.sin(gx * 11)) / .032);
    if (i > 310 && random() > .62 * band * lane + .10 * gaussian(distance / .27)) continue;
    const tint = random();
    const index = (y * STAR_SIZE + x) * 4;
    pixels[index] = mix(128, 249, tint);
    pixels[index + 1] = mix(151, 224, tint);
    pixels[index + 2] = mix(226, 196, tint);
    const light = i < 310 ? .30 + random() * .67 : (.08 + random() * .44) * (.4 + band * .6);
    pixels[index + 3] = Math.min(250, pixels[index + 3] + light * 255);
  }
  ctx.putImageData(image, 0, 0);
  return tile;
}

function dustImage(tint, kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const random = seeded(kind + 63, 20);
  ctx.fillStyle = tint;
  for (let i = 0; i < 25000; i++) {
    const x = random() * 2 - 1, y = random() * 2 - 1;
    const r = Math.hypot(x, y);
    if (r > 1) continue;
    const edge = 1 - smooth(.64, 1, r);
    const light = clamp(.53 - .29 * x - .31 * y, .15, 1);
    if (random() > edge * (.26 + .66 * light)) continue;
    ctx.globalAlpha = (.14 + .63 * random()) * edge * light;
    const diameter = .55 + random() * 1.48;
    ctx.fillRect((x + 1) * 128, (y + 1) * 128, diameter, diameter);
  }
  return canvas;
}

function bubble(random, listener, x, y, depth, tier, style) {
  return {
    listener, x, y, depth, tier, style,
    phase: random() * TAU,
    rotation: random() * TAU,
    speed: mix(.27, .45, random()) * (random() < .5 ? -1 : 1),
    driftX: mix(.12, .19, random()),
    driftY: mix(.085, .15, random())
  };
}

export class Space {
  constructor(worlds) {
    this.worlds = worlds;
    this.reset();
    this.sectors = new Map();
    this.stars = new Map();
    this.dust = [];
    this.lens = document.createElement('canvas');
    this.lensContext = this.lens.getContext('2d');
  }

  reset() {
    this.world = 0;
    this.views = this.worlds.map((_, index) => ({ x: 0, y: 0, zoom: index ? .92 : 1 }));
    this.velocity = { x: 0, y: 0 };
  }

  get view() { return this.views[this.world]; }
  get name() { return this.worlds[this.world].name; }

  swap() {
    this.world = (this.world + 1) % this.worlds.length;
    this.velocity.x = this.velocity.y = 0;
  }

  pan(dx, dy) {
    this.view.x -= dx / this.view.zoom;
    this.view.y -= dy / this.view.zoom;
  }

  zoomAt(factor, x, y, width, height) {
    const before = this.view.zoom;
    const after = clamp(before * factor, .52, 1.85);
    this.view.x += (x - width / 2) * (1 / before - 1 / after);
    this.view.y += (y - height / 2) * (1 / before - 1 / after);
    this.view.zoom = after;
  }

  coast(dt) {
    this.pan(this.velocity.x * dt, this.velocity.y * dt);
    const drag = Math.exp(-dt * 7.5);
    this.velocity.x *= drag;
    this.velocity.y *= drag;
  }

  sector(column, row) {
    const key = `${this.world}:${column}:${row}`;
    if (this.sectors.has(key)) return remember(this.sectors, key, this.sectors.get(key), TILE_LIMIT);
    const random = seeded(column + this.world * 137, row - this.world * 81);
    const listeners = this.worlds[this.world].listeners;
    const objects = [];
    const center = column === 0 && row === 0;
    const centralCount = this.world === 0 ? 2 : 1;
    if (center) {
      if (centralCount === 2) {
        objects.push(bubble(random, listeners[0], -.29, .02, .04, 1, 0));
        objects.push(bubble(random, listeners[1], .31, -.17, -.01, .94, 0));
      } else {
        objects.push(bubble(random, listeners[0], .03, .02, .04, 1, 0));
      }
    } else {
      const localIndex = NEAR_ENTRY.findIndex(([x, y]) => x === column && y === row);
      const index = localIndex >= 0 && centralCount + localIndex < listeners.length
        ? centralCount + localIndex : Math.floor(random() * listeners.length);
      const x = mix(-.28, .28, random()) - Math.sign(column) * (localIndex >= 0 ? .12 : 0);
      const y = mix(-.28, .28, random()) - Math.sign(row) * (localIndex >= 0 ? .12 : 0);
      objects.push(bubble(random, listeners[index], x, y, mix(-.1, .09, random()), SIZE_TIERS[Math.floor(random() * 3)], 0));
    }
    const chance = random();
    const count = chance < .39 ? 0 : chance < .88 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      objects.push(bubble(random, null, mix(-.49, .49, random()), mix(-.49, .49, random()),
        mix(-.54, -.33, random()), SIZE_TIERS[Math.floor(random() * 3)], Math.floor(random() * DUST.length)));
    }
    return remember(this.sectors, key, objects, TILE_LIMIT);
  }

  visible(width, height, seconds) {
    const { x, y, zoom } = this.view;
    const unit = Math.min(width, height);
    const tile = Math.max(315, unit * .86);
    const reachX = width / zoom / 2 + tile * .65;
    const reachY = height / zoom / 2 + tile * .65;
    const result = [];
    for (let row = Math.floor((y - reachY) / tile); row <= Math.ceil((y + reachY) / tile); row++) {
      for (let col = Math.floor((x - reachX) / tile); col <= Math.ceil((x + reachX) / tile); col++) {
        for (const entry of this.sector(col, row)) {
          const phase = seconds * entry.speed + entry.phase;
          const driftX = entry.driftX * (Math.cos(phase) + .17 * Math.cos(phase * 1.67));
          const driftY = entry.driftY * (Math.sin(phase) + .17 * Math.sin(phase * 1.67));
          const px = width / 2 + (col * tile - x + (entry.x + driftX) * tile) * zoom;
          const py = height / 2 + (row * tile - y + (entry.y + driftY) * tile) * zoom;
          const radius = unit * (entry.listener ? .18 : .13) * entry.tier * zoom *
            (1 + entry.depth * .63 + .035 * Math.sin(phase * 2));
          if (px + radius < 0 || px - radius > width || py + radius < 0 || py - radius > height) continue;
          result.push({ ...entry, px, py, radius, turn: entry.rotation + seconds * entry.speed });
        }
      }
    }
    return result.sort((a, b) => a.depth - b.depth);
  }

  drawStars(ctx, width, height) {
    const { x, y, zoom } = this.view;
    const span = Math.max(460, Math.min(width, height) * 1.15) * mix(.8, 1.05, (zoom - .52) / 1.33);
    const parallaxX = x * .29, parallaxY = y * .29;
    for (let row = Math.round((parallaxY - height / 2) / span); row <= Math.round((parallaxY + height / 2) / span); row++) {
      for (let col = Math.round((parallaxX - width / 2) / span); col <= Math.round((parallaxX + width / 2) / span); col++) {
        const key = `${this.world}:${col}:${row}`;
        const tile = remember(this.stars, key, this.stars.get(key) ?? starTile(col, row, this.world), STAR_LIMIT);
        const left = width / 2 + col * span - parallaxX - span / 2;
        const top = height / 2 + row * span - parallaxY - span / 2;
        ctx.drawImage(tile, left, top, span + .2, span + .2);
      }
    }
  }

  refract(ctx, front, rear, ratio, width, height) {
    const overlaps = rear.filter(bubble => Math.hypot(bubble.px - front.px, bubble.py - front.py) < bubble.radius + front.radius);
    if (!overlaps.length) return;
    const left = Math.max(0, front.px - front.radius);
    const top = Math.max(0, front.py - front.radius);
    const w = Math.min(width, front.px + front.radius) - left;
    const h = Math.min(height, front.py + front.radius) - top;
    if (w < 2 || h < 2) return;
    const lensWidth = Math.ceil(w), lensHeight = Math.ceil(h);
    if (this.lens.width < lensWidth) this.lens.width = lensWidth;
    if (this.lens.height < lensHeight) this.lens.height = lensHeight;
    this.lensContext.clearRect(0, 0, lensWidth, lensHeight);
    this.lensContext.drawImage(ctx.canvas, left * ratio, top * ratio, w * ratio, h * ratio, 0, 0, lensWidth, lensHeight);

    ctx.save();
    disk(ctx, front.px, front.py, front.radius - 1);
    ctx.clip();
    ctx.globalAlpha *= .82;
    ctx.drawImage(this.lens, 0, 0, lensWidth, lensHeight, left - (front.px - left) * .11, top - (front.py - top) * .11, w * 1.11, h * 1.11);
    ctx.globalAlpha *= .29;
    for (const bubble of overlaps) {
      disk(ctx, bubble.px + 3, bubble.py + 1, bubble.radius);
      ctx.strokeStyle = rgba(bubble.listener.accent, .75);
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  draw(ctx, width, height, ratio, seconds, getPortrait) {
    const visible = this.visible(width, height, seconds);
    const rear = [];
    this.drawStars(ctx, width, height);
    for (const object of visible) {
      const { listener, px, py, radius } = object;
      if (!listener) {
        ctx.save();
        ctx.globalAlpha = .64;
        const style = object.style;
        const dust = this.dust[style] ??= dustImage(DUST[style], style);
        ctx.drawImage(dust, px - radius, py - radius, radius * 2, radius * 2);
        ctx.restore();
        continue;
      }
      this.refract(ctx, object, rear, ratio, width, height);
      const facing = Math.cos(object.turn);
      const portrait = getPortrait(listener);
      if (facing < 0) drawPortrait(ctx, portrait, object, facing);
      glassBubble(ctx, px, py, radius, listener.accent, .86);
      if (facing >= 0) drawPortrait(ctx, portrait, object, facing);
      rear.push(object);
    }
    for (const { listener, px, py, radius } of rear) {
      if (radius < 39 || py + radius * .68 > height - 56) continue;
      ctx.font = `${clamp(radius * .115, 10, 13)}px system-ui, sans-serif`;
      const labelWidth = ctx.measureText(listener.name).width + 18;
      if (px < labelWidth / 2 + 6 || px > width - labelWidth / 2 - 6) continue;
      const y = py + radius * .69;
      ctx.fillStyle = '#080d18cb';
      ctx.beginPath();
      ctx.moveTo(px - labelWidth / 2 + 10, y - 10);
      ctx.arc(px + labelWidth / 2 - 10, y, 10, -Math.PI / 2, Math.PI / 2);
      ctx.arc(px - labelWidth / 2 + 10, y, 10, Math.PI / 2, 3 * Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e2ebf6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(listener.name, px, y);
    }
    return visible;
  }
}

function drawPortrait(ctx, portrait, { px, py, radius, turn }, facing) {
  if (!portrait?.naturalWidth) return;
  const faceWidth = radius * 1.34 * Math.max(.10, Math.abs(facing));
  const faceHeight = radius * 1.35 * portrait.naturalHeight / portrait.naturalWidth;
  ctx.save();
  disk(ctx, px, py, radius - .7);
  ctx.clip();
  ctx.globalAlpha = facing >= 0 ? .93 : .56;
  ctx.translate(px + Math.sin(turn) * radius * .82, py - radius * .09);
  ctx.rotate(Math.sin(turn) * .13);
  if (facing < 0) ctx.scale(-1, 1);
  imageAt(ctx, portrait, 0, 0, faceWidth, faceHeight);
  ctx.restore();
}
