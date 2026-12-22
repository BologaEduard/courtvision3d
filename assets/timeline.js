// Shared playback bar for the replay pages: the same buttons, speeds, keys, frame readout and frame marks
// everywhere. Each page keeps its own drawing; it hands over its frame list and gets called back per frame.
export const MARKERS = [
  [643, 'pose', 'Manual pose reference'], [657, 'pose', 'Manual pose reference'],
  [676, 'contact', 'Reviewed foot contact'], [684, 'contact', 'Reviewed foot contact'],
  [687, 'contact', 'Reviewed foot contact'], [697, 'pose', 'Manual pose reference'],
];
const $ = id => document.getElementById(id);

// frames: frame numbers in order. onFrame(index) draws a frame. onSettle(frame) runs when playback stops
// or the user moves to a frame, for the address bar and the menu links. ignoreKeys(target) leaves arrow
// keys to page widgets such as a 3D view. start is the first frame index; the page draws it itself.
export function createTimeline({frames, fps, start = 0, onFrame, onSettle, ignoreKeys = () => false}) {
  const last = frames.length - 1, scrub = $('scrub'), play = $('play');
  let index = start, playing = false, elapsed = 0, before = 0, raf;

  function readout() {
    const frame = frames[index];
    scrub.value = frame;
    scrub.setAttribute('aria-valuetext', 'Frame '+frame);
    $('stamp').textContent = 'Frame '+frame+' / '+frames[last]+', '+(frame/fps).toFixed(3)+' s';
    $('prev').disabled = index === 0;
    $('next').disabled = index === last;
  }
  function show(i) { index = i; readout(); onFrame(i); }
  function pause() {
    cancelAnimationFrame(raf);
    playing = false; elapsed = 0; play.textContent = 'Play';
    onSettle(frames[index]);
  }
  function seek(i) { cancelAnimationFrame(raf); show(Math.max(0, Math.min(last, i))); pause(); }
  function tick(now) {
    if (!playing) return;
    elapsed += (now-before)*fps*Number($('speed').value)/1000; before = now;
    if (elapsed >= 1) {
      const target = index+Math.floor(elapsed);
      elapsed %= 1;
      if (target > last && !$('loop').checked) { show(last); pause(); return; }
      show(target%(last+1));
    }
    raf = requestAnimationFrame(tick);
  }
  function toggle() {
    if (playing) { pause(); return; }
    if (index === last && !$('loop').checked) show(0);
    playing = true; play.textContent = 'Pause'; before = performance.now(); raf = requestAnimationFrame(tick);
  }

  scrub.min = frames[0]; scrub.max = frames[last];
  readout();
  scrub.oninput = () => seek(frames.indexOf(Number(scrub.value)));
  $('prev').onclick = () => seek(index-1);
  $('next').onclick = () => seek(index+1);
  play.onclick = toggle;
  const marks = $('markers');
  marks.replaceChildren(...MARKERS.filter(([f]) => frames.includes(f)).map(([frame, kind, label]) => {
    const tick = document.createElement('span');
    tick.className = 'marker '+kind; tick.dataset.frame = frame; tick.title = label+', frame '+frame;
    tick.style.setProperty('--at', String((frame-frames[0])/(frames[last]-frames[0])));
    return tick;
  }));
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const field = e.target.matches('input:not([type=range]):not([type=checkbox]),select,textarea,[contenteditable]');
    if (e.code === 'Space' && !field && !e.target.matches('button,a,input[type=checkbox]')) {
      e.preventDefault(); if (!e.repeat) toggle();
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !field && e.target !== scrub && !ignoreKeys(e.target)) {
      e.preventDefault(); seek(index+(e.key === 'ArrowRight' ? 1 : -1));
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
  return {seek, show, pause, get index() { return index; }, get playing() { return playing; }};
}
