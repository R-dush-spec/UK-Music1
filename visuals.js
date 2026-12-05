export const TAU = Math.PI * 2;
export const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
export const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const gaussian = value => Math.exp(-(value ** 2));

export function seeded(x, y) {
  let state = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b) ^ 0x159e7a11;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let hash = Math.imul(state ^ state >>> 15, state | 1);
    hash ^= hash + Math.imul(hash ^ hash >>> 7, hash | 61);
    return ((hash ^ hash >>> 14) >>> 0) / 4294967296;
  };
}

export function disk(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
}

export function rgba(hex, alpha) {
  const color = Number.parseInt(hex.slice(1), 16);
  return `rgba(${color >>> 16},${color >>> 8 & 255},${color & 255},${clamp(alpha)})`;
}

export function glassBubble(ctx, x, y, radius, tint, opacity = 1) {
  if (radius < 1) return;
  ctx.save();
  ctx.globalAlpha *= opacity;
  disk(ctx, x, y, radius);
  ctx.clip();

  let gradient = ctx.createRadialGradient(x + radius * .19, y + radius * .22, radius * .12, x, y, radius);
  gradient.addColorStop(0, rgba(tint, .13));
  gradient.addColorStop(.69, rgba(tint, .17));
  gradient.addColorStop(.92, rgba(tint, .29));
  gradient.addColorStop(1, rgba(tint, .46));
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

  gradient = ctx.createRadialGradient(
    x - radius * .42, y - radius * .57, 0, x - radius * .41, y - radius * .53, radius * .55);
  gradient.addColorStop(0, 'rgba(231,244,255,.53)');
  gradient.addColorStop(.31, rgba(tint, .25));
  gradient.addColorStop(1, 'rgba(200,225,255,0)');
  ctx.fillStyle = gradient;
  ctx.translate(x, y);
  ctx.scale(1, .82);
  ctx.translate(-x, -y);
  ctx.fillRect(x - radius, y - radius * 1.3, radius * 2, radius * 2.6);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha *= opacity * .75;
  const edge = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
  edge.addColorStop(0, 'rgba(216,238,254,.76)');
  edge.addColorStop(.48, rgba(tint, .09));
  edge.addColorStop(.77, rgba(tint, .46));
  edge.addColorStop(1, 'rgba(205,224,255,.46)');
  disk(ctx, x, y, radius - .6);
  ctx.strokeStyle = edge;
  ctx.lineWidth = Math.max(1, radius * .009);
  ctx.stroke();
  ctx.restore();
}

export function imageAt(ctx, image, x, y, width, height = width) {
  if (image?.complete && image.naturalWidth > 0) ctx.drawImage(image, x - width / 2, y - height / 2, width, height);
}

export function recordAt(ctx, image, x, y, radius, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (image?.complete && image.naturalWidth > 0) {
    ctx.drawImage(image, -radius, -radius, radius * 2, radius * 2);
  } else {
    disk(ctx, 0, 0, radius);
    ctx.fillStyle = '#1b2032';
    ctx.fill();
    disk(ctx, 0, 0, radius * .30);
    ctx.fillStyle = '#7692b7';
    ctx.fill();
  }
  ctx.restore();
}

// Use the same five-column display alphabet as the Processing sketch.
const GLYPHS = [
  [14, 17, 17, 31, 17, 17, 17], [30, 17, 17, 30, 17, 17, 30],
  [14, 17, 16, 16, 16, 17, 14], [30, 17, 17, 17, 17, 17, 30],
  [31, 16, 16, 30, 16, 16, 31], [31, 16, 16, 30, 16, 16, 16],
  [14, 17, 16, 23, 17, 17, 15], [17, 17, 17, 31, 17, 17, 17],
  [31, 4, 4, 4, 4, 4, 31], [7, 2, 2, 2, 18, 18, 12],
  [17, 18, 20, 24, 20, 18, 17], [16, 16, 16, 16, 16, 16, 31],
  [17, 27, 21, 21, 17, 17, 17], [17, 25, 21, 19, 17, 17, 17],
  [14, 17, 17, 17, 17, 17, 14], [30, 17, 17, 30, 16, 16, 16],
  [14, 17, 17, 17, 21, 18, 13], [30, 17, 17, 30, 20, 18, 17],
  [15, 16, 16, 14, 1, 1, 30], [31, 4, 4, 4, 4, 4, 4],
  [17, 17, 17, 17, 17, 17, 14], [17, 17, 17, 17, 17, 10, 4],
  [17, 17, 17, 21, 21, 27, 17], [17, 17, 10, 4, 10, 17, 17],
  [17, 17, 10, 4, 4, 4, 4], [31, 1, 2, 4, 8, 16, 31]
];
const QUESTION = [14, 17, 1, 2, 4, 0, 4];

function dotAdvance(char) {
  if (char === ' ') return 4;
  return ['.', ',', "'", '’'].includes(char) ? 2 : 6;
}

export function dotTitle(ctx, text, x, y, height, maxWidth, color = '#fff', opacity = 1) {
  const title = text.toUpperCase();
  const cells = [...title].reduce((width, char) => width + dotAdvance(char), 0);
  const step = Math.min(height / 7, maxWidth / Math.max(1, cells));
  let left = x - (cells - 1) * step / 2;
  const points = [[], []];
  for (const char of title) {
    const glyph = char === '?' ? QUESTION : GLYPHS[char.charCodeAt(0) - 65];
    if (glyph) {
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          const lit = (glyph[row] & (16 >> col)) !== 0;
          const size = lit ? .72 + .20 * ((col * 13 + row * 7 + char.charCodeAt(0)) % 11) / 10 : .20;
          points[Number(lit)].push([left + col * step, y + (row - 3) * step, size * step / 2]);
        }
      }
    } else if (char === '.' || char === ',' || char === "'" || char === '’') {
      points[1].push([left, y + (char === '.' || char === ',' ? 3 : -3) * step, .415 * step]);
      if (char === ',') points[1].push([left - step * .34, y + step * 3.48, step * .295]);
    }
    left += dotAdvance(char) * step;
  }
  ctx.save();
  ctx.fillStyle = color;
  for (let lit = 0; lit <= 1; lit++) {
    ctx.globalAlpha = opacity * (lit ? .99 : .2);
    ctx.beginPath();
    for (const [px, py, radius] of points[lit]) {
      ctx.moveTo(px + radius, py);
      ctx.arc(px, py, radius, 0, TAU);
    }
    ctx.fill();
  }
  ctx.restore();
}

export function drawWormhole(ctx, width, height, origin, progress) {
  const opacity = smooth(.01, .19, progress) * (1 - smooth(.76, 1, progress));
  const focus = smooth(0, .36, progress);
  const cx = mix(origin.x, width / 2, focus);
  const cy = mix(origin.y, height / 2, focus);
  const focal = Math.min(width, height) * .66;
  const travel = -4.8 + 17.5 * (.27 * progress + .73 * ease(progress));
  const rings = [];
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${opacity})`;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'lighter';
  for (let row = 52; row >= 0; row--) {
    const z = row * .34;
    const distance = z - travel;
    if (distance <= .19) continue;
    const radius = .54 + 2.25 * gaussian((z - .6) / 2.45) + 3.6 * gaussian((z - 15) / 3.35);
    const twist = .17 * Math.sin(z * .47) + .46 * progress;
    const sway = .16 * Math.sin(z * .51 - travel * .4);
    const pulse = (.5 + .5 * Math.sin(row * .55 - progress * 33)) ** 4;
    const ring = [];
    for (let i = 0; i < 26; i++) {
      const angle = TAU * i / 26 + twist;
      const r = radius * (1 + .052 * Math.sin(angle * 3 + z * .75));
      ring.push([cx + focal * (Math.cos(angle) * r + sway) / distance,
        cy + focal * (Math.sin(angle) * r * .88 + .42 * sway) / distance]);
    }
    ctx.globalAlpha = opacity * smooth(.19, .8, distance) * (1 - smooth(9, 18, distance));
    ctx.lineWidth = clamp(2.2 / Math.max(.8, distance), .65, 1.5);
    ctx.strokeStyle = `rgba(96,240,186,${.2 + .5 * pulse})`;
    ctx.beginPath();
    ctx.moveTo(...ring[0]);
    for (const point of ring.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.stroke();
    if (rings.length) {
      ctx.strokeStyle = 'rgba(114,181,229,.32)';
      ctx.beginPath();
      const previous = rings[rings.length - 1];
      for (let i = 0; i < ring.length; i++) {
        ctx.moveTo(...previous[i]);
        ctx.lineTo(...ring[i]);
      }
      ctx.stroke();
    }
    rings.push(ring);
  }
  ctx.restore();
}
