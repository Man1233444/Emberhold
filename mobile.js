// Phones: fit the game to a sideways screen, with a full screen button
(function () {
    if (!matchMedia('(pointer: coarse)').matches) return;   // touch devices only
    const GAME_WIDTH = 1008, GAME_HEIGHT = 608;             // the 1000x600 game plus its border
    const viewport = document.querySelector('meta[name="viewport"]');

    const style = document.createElement('style');
    style.textContent = `
        .screen { margin: 0 auto !important; }
        body { overscroll-behavior: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
        input { -webkit-user-select: text; user-select: text; }
        #fullButton { position: fixed; top: 4px; left: 44%; z-index: 10000; margin: 0; padding: 10px 16px; font-size: 18px; }
        #turnPhone { display: none; position: fixed; inset: 0; z-index: 20000; background: #111; color: #fff;
            align-items: center; justify-content: center; font-size: 56px; padding: 40px; }
        @media (orientation: portrait) { #turnPhone { display: flex; } }`;
    document.head.appendChild(style);

    const turn = document.createElement('div');
    turn.id = 'turnPhone';
    turn.textContent = 'Turn your phone sideways';
    const button = document.createElement('button');
    button.id = 'fullButton';
    button.textContent = 'Full screen';
    document.body.append(turn, button);

    // Zooming the whole page keeps taps landing exactly where you touch
    function fit() {
        if (document.activeElement && document.activeElement.tagName === 'INPUT') return; // keyboard is open
        const shape = window.innerWidth / window.innerHeight;
        const width = shape > 1 ? Math.max(GAME_WIDTH, Math.ceil(GAME_HEIGHT * shape)) : GAME_WIDTH;
        const content = `width=${width}, viewport-fit=cover`;
        if (viewport.content !== content) viewport.content = content;
    }

    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    button.onclick = async () => {
        if (!request) return alert('On iPhone: tap Share, then "Add to Home Screen", and open the game from that icon.');
        try {
            await request.call(root);
            await screen.orientation.lock('landscape');
        } catch (e) { /* some phones do not allow locking the rotation */ }
    };

    function changed() {
        const full = document.fullscreenElement || document.webkitFullscreenElement || navigator.standalone;
        button.style.display = full ? 'none' : '';
        setTimeout(fit, 300);   // wait for the screen to finish resizing
    }
    for (const event of ['resize', 'orientationchange', 'fullscreenchange', 'webkitfullscreenchange'])
        window.addEventListener(event, changed);
    document.addEventListener('fullscreenchange', changed);
    changed();
})();
