(() => {
	const STYLE_ID = "custom-login-dark-theme";
	const roots = new Set();

	const CSS = `
		:host([data-theme="dark"]) {
			color-scheme: dark;
			background-color: #0f0e14 !important;
			color: #ffffff !important;
		}
		:host([data-theme="dark"]) :is(div, section, article, main, aside, header, footer, table, thead, tbody, th, td) {
			background-color: #17151f !important;
			border-color: #2d2938 !important;
			color: #ffffff !important;
		}
		:host([data-theme="dark"]) :is(h1, h2, h3, h4, h5, h6, p, span, label, small, li, th, td) {
			color: #ffffff !important;
		}
		:host([data-theme="dark"]) :is(input, select, textarea, option) {
			color-scheme: dark;
			color: #ffffff !important;
			background-color: #1c1a24 !important;
			border-color: #2d2938 !important;
		}
		:host([data-theme="dark"]) button {
			background-image: none !important;
			background-color: #2a2440 !important;
			border-color: #3a3150 !important;
			color: #ffffff !important;
		}
		:host([data-theme="dark"]) a {
			color: #c4b5fd !important;
		}
		:host([data-theme="dark"]) a:hover {
			color: #ddd6fe !important;
		}
		:host([data-theme="dark"]) svg :is(text, tspan) {
			fill: #b9b2cc !important;
		}
		:host([data-theme="dark"]) ::-webkit-scrollbar-track {
			background: #14121b !important;
		}
		:host([data-theme="dark"]) ::-webkit-scrollbar-thumb {
			background: #4b3d72 !important;
		}
	`;

	function isDark() {
		return document.documentElement.getAttribute("data-theme") === "dark";
	}

	function apply(root) {
		if (!root || !root.host) return;

		if (isDark()) {
			root.host.setAttribute("data-theme", "dark");
		} else {
			root.host.removeAttribute("data-theme");
		}

		if (!root.getElementById(STYLE_ID)) {
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			root.appendChild(style);
		}
	}

	function register(root) {
		if (!root || roots.has(root)) return;
		roots.add(root);
		apply(root);
	}

	function sync() {
		roots.forEach(apply);
	}

	function start() {
		document.querySelectorAll("*").forEach((node) => {
			if (node.shadowRoot) register(node.shadowRoot);
		});

		const attachShadow = Element.prototype.attachShadow;
		Element.prototype.attachShadow = function (options) {
			const root = attachShadow.call(this, options);
			if (!options || options.mode !== "closed") register(root);
			return root;
		};

		const observer = new MutationObserver(sync);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["data-theme", "data-theme-mode"],
		});
	}

	if (document.body) {
		start();
	} else {
		document.addEventListener("DOMContentLoaded", start, { once: true });
	}
})();
