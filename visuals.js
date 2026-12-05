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

const titleMasks = new Map();

export function dotTitle(ctx, text, x, y, height, maxWidth, color = '#fff', opacity = 1) {
  if (!titleMasks.has(text)) {
    const canvas = document.createElement('canvas');
    const mask = canvas.getContext('2d', { willReadFrequently: true });
    const font = 'bold 72px ui-monospace, Menlo, monospace';
    mask.font = font;
    canvas.width = Math.ceil(mask.measureText(text.toUpperCase()).width) + 6;
    canvas.height = 70;
    mask.font = font;
    mask.textBaseline = 'alphabetic';
    mask.fillText(text.toUpperCase(), 3, 59);
    const pixels = mask.getImageData(0, 0, canvas.width, canvas.height).data;
    const points = [];
    for (let row = 2; row < canvas.height; row += 5) {
      for (let column = 2; column < canvas.width; column += 5) {
        const alpha = pixels[(row * canvas.width + column) * 4 + 3];
        if (alpha > 32) points.push([column, row, alpha / 255]);
      }
    }
    titleMasks.set(text, { points, width: canvas.width, height: canvas.height });
  }
  const mask = titleMasks.get(text);
  const scale = Math.min(height / 53, maxWidth / mask.width);
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(x - mask.width * scale / 2, y - mask.height * scale / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [px, py, opacity] of mask.points) {
    const r = .74 + opacity * 1.21;
    ctx.moveTo(px + r, py);
    ctx.arc(px, py, r, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

export function inkRipple() {
  const image = document.createElement('canvas');
  image.width = image.height = 440;
  const ctx = image.getContext('2d');
  const pixels = ctx.createImageData(image.width, image.height);
  const random = seeded(91, 27);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const dx = 2 * (x + .5) / image.width - 1;
      const dy = 2 * (y + .5) / image.height - 1;
      const radius = Math.hypot(dx, dy);
      const grain = .34 + random() * .98;
      if (radius < .27 || radius > .98) continue;
      const theta = Math.atan2(dy, dx);
      const uneven = .017 * Math.sin(3 * theta) + .023 * Math.cos(5 * theta);
      const core = gaussian((radius - .61 + uneven) / .055);
      const bleed = gaussian((radius - .61 + uneven) / .128);
      const index = (y * image.width + x) * 4;
      const shift = .5 + .5 * Math.sin(theta - .7);
      pixels.data[index] = 100 + shift * 82;
      pixels.data[index + 1] = 103 + (1 - shift) * 58;
      pixels.data[index + 2] = 253;
      pixels.data[index + 3] = 255 * clamp((core * .49 + bleed * .36) * grain);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return image;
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
