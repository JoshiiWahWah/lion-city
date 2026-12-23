'use strict';
// Loads the city map first (the same OpenStreetMap data as the 3D version, 3d/data/lion-city.json), then the game scripts
// in order, then starts the frame loop. PLAY stays disabled until all of that is done.
(async () => {
  const go = document.getElementById('go');
  try {
    const r = await fetch('3d/data/lion-city.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    window.CITY = await r.json();
  } catch (err) {
    console.error(err);
    go.textContent = "Couldn't load the city. Check your connection and reload.";
    return;
  }
  go.textContent = 'Building the city…';
  await new Promise(ok => setTimeout(ok, 30)); // let that label show before the heavy work
  for (const f of ['world', 'draw', 'handling', 'entities', 'sounds', 'audio', 'missions', 'render', 'game', 'life', 'story', 'touch'])
    await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = `js/${f}.js`; s.onload = ok; s.onerror = bad; document.body.append(s); });
  window.LC.start();
})();
