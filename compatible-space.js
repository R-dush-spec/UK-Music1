export function createCompatibleSpace(space, catalog, musicPath, beforePreview) {
  const panel = document.getElementById('compatible-space');
  const choices = document.getElementById('compatible-choices');
  const navigation = document.getElementById('compatible-navigation');
  const audio = document.getElementById('compatible-audio');
  const heading = document.getElementById('world-title');
  let listener;

  function choice(title, src, fallback, select) {
    const button = document.createElement('button');
    const artwork = document.createElement('img');
    const label = document.createElement('span');
    button.type = 'button';
    artwork.alt = '';
    artwork.addEventListener('error', () => { artwork.src = fallback; }, { once: true });
    artwork.src = src;
    label.textContent = title;
    button.appendChild(artwork);
    button.appendChild(label);
    button.addEventListener('click', select);
    choices.appendChild(button);
    return button;
  }

  function render() {
    panel.hidden = false;
    choices.textContent = '';
    heading.textContent = listener ? listener.name : space.name;
    choices.className = listener ? 'compatible-records' : 'compatible-bubbles';
    navigation.textContent = listener ? 'Back to bubble space' : 'Warp to the other world';
    if (listener) {
      for (const id of listener.tracks) {
        const track = catalog.get(id);
        choice(track.title, `assets/records/thumbs/${id}.webp`, `assets/records/${id}.png`, () => {
          beforePreview();
          audio.src = musicPath(id);
          audio.setAttribute('aria-label', `Preview: ${track.title}`);
          audio.hidden = false;
          const playing = audio.play();
          if (playing) playing.catch(() => {});
        });
      }
    } else {
      for (const person of space.worlds[space.world].listeners) {
        const button = choice(person.name, person.portrait.replace(/\.png$/, '.webp'), person.portrait, () => {
          listener = person;
          render();
        });
        button.style.setProperty('--bubble-accent', person.accent);
      }
    }
  }

  function stop() {
    audio.pause();
    audio.hidden = true;
    listener = null;
    panel.hidden = true;
  }

  navigation.addEventListener('click', () => {
    if (!listener) space.swap();
    stop();
    render();
  });

  return { render, stop };
}
