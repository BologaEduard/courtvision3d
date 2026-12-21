// Old replay addresses: forward to /replay, keeping the frame and, when given, the player.
const script = document.currentScript, from = new URLSearchParams(location.search), to = new URLSearchParams();
if (from.get('frame_id')) to.set('frame_id', from.get('frame_id'));
const player = from.get('player') || script.dataset.player;
if (player) to.set('player', player);
to.set('view', script.dataset.view || 'team');
location.replace('/replay?'+to);
