/**
 * Marks a horizontal scroller with `data-fade-end` while content lies past its
 * right edge; the `.scroll-fade` class in app.css then fades that edge, so a
 * phone user can tell there is more. Use with `use:scrollFade class="scroll-fade"`.
 */
export function scrollFade(node: HTMLElement) {
	const update = () => {
		const hidden = node.scrollWidth - node.clientWidth - node.scrollLeft;
		node.dataset.fadeEnd = String(hidden > 1);
	};
	update();
	node.addEventListener('scroll', update, { passive: true });
	// The content can change width without the scroller changing size.
	const resize = new ResizeObserver(update);
	resize.observe(node);
	for (const child of node.children) resize.observe(child);
	return {
		destroy() {
			node.removeEventListener('scroll', update);
			resize.disconnect();
		}
	};
}
