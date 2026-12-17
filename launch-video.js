/* Keep YouTube out of the visitor's page until they ask to load it. */
(() => {
    const trigger = document.querySelector('[data-launch-video]');
    const template = document.getElementById('launch-video-player');
    if (!trigger || !template || !template.content) return;

    trigger.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
            event.metaKey || event.shiftKey || event.altKey) return;
        const player = template.content.querySelector('iframe')?.cloneNode(true);
        if (!player) return;
        event.preventDefault();
        trigger.replaceWith(player);
        player.focus();
    });
})();
