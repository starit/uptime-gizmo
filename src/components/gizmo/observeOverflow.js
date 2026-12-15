const observers = new WeakMap();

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
        const observer = new ResizeObserver(() => measure(el, binding));
        observers.set(el, observer);
        observer.observe(el);
    },
    updated: measure,
    unmounted(el) {
        observers.get(el)?.disconnect();
        observers.delete(el);
    },
};
