const cleanups = new WeakMap();

/**
 * A clamped block can change its scroll height without changing its visible
 * height. Check after text changes as well as resizes.
 * @param {HTMLElement} el Text container
 * @param {import("vue").DirectiveBinding} binding Receives whether text is clipped
 * @returns {void}
 */
function measure(el, binding) {
    binding.value(el.scrollHeight > el.clientHeight + 1);
}

export default {
    mounted(el, binding) {
        // Showing the full-text button changes the observed width. Defer the
        // update so it cannot trigger a second layout in the same resize loop.
        let frame = 0;
        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => measure(el, binding));
        });
        cleanups.set(el, () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        });
        observer.observe(el);
    },
    updated: measure,
    unmounted(el) {
        cleanups.get(el)?.();
        cleanups.delete(el);
    },
};
