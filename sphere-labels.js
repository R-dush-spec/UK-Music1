export function wrapSphereLabels() {
  for (const line of document.querySelectorAll('.sphere-caption [data-radius]')) {
    const text = line.textContent.trim();
    const radius = Number(line.dataset.radius);
    const span = Number(line.dataset.span);
    line.textContent = '';
    for (let index = 0; index < text.length; index++) {
      if (text[index] === ' ') continue;
      const angle = -3 * Math.PI / 4 + span * (index / (text.length - 1) - .5);
      const glyph = document.createElement('span');
      glyph.textContent = text[index];
      glyph.style.left = `${100 * (1 + radius * Math.cos(angle))}%`;
      glyph.style.top = `${100 * (1 + radius * Math.sin(angle))}%`;
      glyph.style.transform = `translate(-50%, -50%) rotate(${angle + Math.PI / 2}rad)`;
      line.appendChild(glyph);
    }
  }
}
