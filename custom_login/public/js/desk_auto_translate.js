(() => {
	if (window.__CUSTOM_LOGIN_TRANSLATOR_LOADED__) return;
	window.__CUSTOM_LOGIN_TRANSLATOR_LOADED__ = true;

	const STORAGE = {
		language: "desk_auto_translate_language",
		approval: "desk_auto_translate_approved",
	};

	const LANGUAGE_LABELS = {
		en: "English",
		kn: "Kannada (ಕನ್ನಡ)",
		hi: "Hindi (हिन्दी)",
		ta: "Tamil (தமிழ்)",
		te: "Telugu (తెలుగు)",
	};

	const AUTO_RETRANSLATE_DELAY = 600;
	const MIN_RETRANSLATE_INTERVAL = 1200;
	const TRANSLATE_TIMEOUT = 25000;

	const IGNORE_SELECTOR =
		".dat-translator-dialog, .notranslate, [translate='no'], .gt_switcher_wrapper, " +
		"svg, canvas, .tooltip, .popover, .dropdown-menu, .frappe-notification, .toast";

	const REVEAL_SELECTOR =
		".modal, .modal-dialog, .modal-content, .tab-pane, .page-container, .frappe-card, [role='dialog']";

	const state = {
		settings: null,
		language: "en",
		approved: false,
		widgetLoaded: false,
		widgetLoading: false,
		widgetCallbacks: [],
		busy: false,
		pendingRetranslate: false,
		lastAutoRetranslate: 0,
		retranslateTimer: null,
		finishPoll: null,
		observer: null,
		dialog: null,
		initialized: false,
		desktopMenuSynced: false,
	};

	function escapeHtml(value) {
		return String(value || "")
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#039;");
	}

	function getStored(key) {
		try {
			return localStorage.getItem(key);
		} catch (error) {
			return null;
		}
	}

	function setStored(key, value) {
		try {
			localStorage.setItem(key, value);
		} catch (error) {
			return;
		}
	}

	function removeStored(key) {
		try {
			localStorage.removeItem(key);
		} catch (error) {
			return;
		}
	}

	function translator() {
		return (window.__GT && window.__GT.translator) || null;
	}

	function translatorBusy() {
		const gt = translator();
		return !!(gt && gt.libReady && !gt.finished && !gt.error);
	}

	function isVisible(element) {
		if (!element || element.nodeType !== 1) return false;
		if (element.hasAttribute("hidden")) return false;
		const style = window.getComputedStyle(element);
		return style.display !== "none" && style.visibility !== "hidden";
	}

	function hasTranslatableText(node) {
		if (!node || node.nodeType !== 1) return false;
		if (node.matches("script, style, link, meta, noscript")) return false;
		if (node.closest(IGNORE_SELECTOR)) return false;
		if (
			node.classList &&
			(node.classList.contains("translated-ltr") || node.classList.contains("translated-rtl"))
		) {
			return false;
		}
		return /[A-Za-z\u00C0-\uFFFF]/.test(node.textContent || "");
	}

	function isRelevantAddition(record) {
		return Array.from(record.addedNodes).some((node) => hasTranslatableText(node));
	}

	function isRevealMutation(record) {
		if (record.type !== "attributes") return false;
		if (!["class", "style", "hidden"].includes(record.attributeName)) return false;
		const target = record.target;
		if (!target || target.nodeType !== 1) return false;
		if (!target.matches(REVEAL_SELECTOR)) return false;
		if (target.closest(IGNORE_SELECTOR)) return false;

		if (record.attributeName === "class") {
			const strip = (value) => String(value || "").replace(/\btranslated-(ltr|rtl)\b/g, "").trim();
			if (strip(record.oldValue) === strip(target.className)) return false;
		}

		return isVisible(target) && hasTranslatableText(target);
	}

	function clearFinishPoll() {
		if (state.finishPoll) {
			clearTimeout(state.finishPoll);
			state.finishPoll = null;
		}
	}

	function waitForTranslation(callback) {
		clearFinishPoll();
		const started = Date.now();
		const check = () => {
			const gt = translator();
			if (gt && (gt.finished || gt.error)) {
				state.finishPoll = null;
				callback();
				return;
			}
			if (Date.now() - started > TRANSLATE_TIMEOUT) {
				state.finishPoll = null;
				callback();
				return;
			}
			state.finishPoll = setTimeout(check, 150);
		};
		state.finishPoll = setTimeout(check, 150);
	}

	function setLanguageCookie(language) {
		const source = state.settings.default_language;
		const cookie =
			language === source
				? `googtrans=;path=/;max-age=0;SameSite=Lax`
				: `googtrans=/${source}/${language};path=/;max-age=31536000;SameSite=Lax`;
		document.cookie = cookie;
	}

	function setGTranslateState(source, target) {
		setStored("__GT_TRANSLATE_LANGS", JSON.stringify({ srcLang: source, tgtLang: target }));
	}

	function clearGTranslateState() {
		removeStored("__GT_TRANSLATE_LANGS");
	}

	function ensureWrapper() {
		let wrapper = document.querySelector(state.settings.wrapper_selector);
		if (!wrapper) {
			wrapper = document.createElement("div");
			wrapper.className = "desk-auto-translate-widget-wrapper notranslate";
			wrapper.style.display = "none";
			const selector = state.settings.wrapper_selector || "";
			const id = selector.match(/^#([\w-]+)/);
			const classes = selector.match(/^\.([\w-]+)/);
			if (id) wrapper.id = id[1];
			if (classes && !wrapper.classList.contains(classes[1])) {
				wrapper.classList.add(classes[1]);
			}
			document.body.appendChild(wrapper);
		}
		return wrapper;
	}

	function warmTranslatorConnection() {
		if (document.querySelector("link[data-dat-gt-preconnect]")) return;

		const preconnect = document.createElement("link");
		preconnect.rel = "preconnect";
		preconnect.href = "https://cdn.gtranslate.net";
		preconnect.crossOrigin = "anonymous";
		preconnect.setAttribute("data-dat-gt-preconnect", "1");
		document.head.appendChild(preconnect);

		const widgetUrl = state.settings.widget_url || "";
		const libUrl = /dropdown(\.min)?\.js/.test(widgetUrl)
			? widgetUrl.replace(/dropdown(\.min)?\.js.*$/, "lib.min.js")
			: "";
		if (!libUrl) return;

		const preload = document.createElement("link");
		preload.rel = "preload";
		preload.as = "script";
		preload.href = libUrl;
		preload.crossOrigin = "anonymous";
		preload.setAttribute("data-dat-gt-preload", "1");
		document.head.appendChild(preload);
	}

	function loadWidget(callback) {
		if (state.widgetLoaded) {
			callback();
			return;
		}
		if (state.widgetLoading) {
			state.widgetCallbacks.push(callback);
			return;
		}

		state.widgetLoading = true;
		state.widgetCallbacks.push(callback);

		window.gtranslateSettings = {
			default_language: state.settings.default_language,
			languages: state.settings.languages,
			wrapper_selector: state.settings.wrapper_selector,
			native_language_names: state.settings.native_language_names,
			select_language_label: state.settings.select_language_label,
			detect_browser_language: false,
		};

		ensureWrapper();
		warmTranslatorConnection();

		const script = document.createElement("script");
		script.src = state.settings.widget_url;
		script.async = true;
		script.onload = () => {
			state.widgetLoaded = true;
			state.widgetLoading = false;
			const callbacks = state.widgetCallbacks.splice(0);
			callbacks.forEach((fn) => fn());
		};
		script.onerror = () => {
			state.widgetLoading = false;
			state.widgetCallbacks.splice(0);
			if (window.frappe && frappe.show_alert) {
				frappe.show_alert({
					message: __("Unable to load the translation widget."),
					indicator: "orange",
				});
			}
		};
		document.head.appendChild(script);
	}

	function translateNow(force) {
		const source = state.settings.default_language;
		const target = state.language;
		if (!target || target === source) return;
		if (typeof window.doGTranslate !== "function") return;

		if (!force) {
			window.doGTranslate(`${source}|${target}`);
			return;
		}

		state.busy = true;
		document.body.classList.add("dat-translating");
		if (window.__GT && window.__GT.translator && typeof window.__GT.translator.revert === "function") {
			window.__GT.translator.revert();
		}
		setGTranslateState(source, target);
		setTimeout(() => {
			window.doGTranslate(`${source}|${target}`);
			setTimeout(() => {
				state.busy = false;
				document.body.classList.remove("dat-translating");
			}, 1500);
		}, 120);
	}

	function applyLanguage(language, force = false) {
		state.language = language;
		setStored(STORAGE.language, language);
		setLanguageCookie(language);

		const source = state.settings.default_language;
		if (language === source) {
			clearGTranslateState();
			if (window.__GT && window.__GT.translator && typeof window.__GT.translator.revert === "function") {
				window.__GT.translator.revert();
			}
			return;
		}

		setGTranslateState(source, language);
		loadWidget(() => translateNow(force));
	}

	function retranslate(manual = false) {
		if (!state.approved || !state.settings || state.busy) return;
		if (state.language === state.settings.default_language) return;
		if (!manual && Date.now() - state.lastAutoRetranslate < 10000) return;
		state.lastAutoRetranslate = Date.now();
		translateNow(true);
	}

	function scheduleRetranslate(manual = false) {
		clearTimeout(state.retranslateTimer);
		state.retranslateTimer = setTimeout(() => retranslate(manual), manual ? 50 : 900);
	}

	function showConsent(onApprove, onDecline) {
		const message =
			"Enable GTranslate translation? This loads GTranslate from cdn.gtranslate.net and sends visible ERPNext text to GTranslate for translation. Only approve if this is allowed for your site.";
		if (window.frappe && typeof frappe.confirm === "function") {
			frappe.confirm(message, onApprove, onDecline);
			return;
		}
		if (window.confirm(message)) onApprove();
		else onDecline();
	}

	function languageLabel(language) {
		return LANGUAGE_LABELS[language] || language;
	}

	function updateConsentNote() {
		const note = document.querySelector(".dat-consent-note");
		if (!note) return;
		note.textContent = state.approved
			? __("Translation approved. Visible text will be sent to GTranslate.")
			: __("Approval is required before text is sent to GTranslate.");
	}

	function approveTranslation() {
		state.approved = true;
		setStored(STORAGE.approval, "1");
		updateConsentNote();
	}

	function openTranslatorDialog() {
		if (!state.settings || !state.settings.enabled) return;
		if (state.dialog) {
			state.dialog.show();
			return;
		}

		const options = state.settings.languages
			.map(
				(language) =>
					`<option value="${escapeHtml(language)}">${escapeHtml(languageLabel(language))}</option>`
			)
			.join("");

		const dialog = new frappe.ui.Dialog({
			title: __("Translator"),
			size: "small",
			fields: [{ fieldtype: "HTML", fieldname: "translator" }],
			primary_action_label: __("Apply"),
			primary_action: () => {
				const select = dialog.fields_dict.translator.$wrapper.find(".dat-language-select")[0];
				const language = select && select.value;
				if (!state.settings.languages.includes(language)) return;

				const approveAndApply = () => {
					approveTranslation();
					applyLanguage(language, true);
					dialog.hide();
				};

				if (!state.approved && state.settings.require_approval) {
					showConsent(approveAndApply, () => {
						select.value = state.language;
					});
					return;
				}

				state.approved = true;
				applyLanguage(language, true);
				dialog.hide();
			},
		});

		state.dialog = dialog;
		dialog.fields_dict.translator.$wrapper.html(`
			<div class="dat-translator-dialog notranslate">
				<label class="dat-language-label" for="dat-dialog-language-select">${__("Display language")}</label>
				<select id="dat-dialog-language-select" class="dat-language-select">${options}</select>
				<button type="button" class="dat-retranslate">${__("Re-translate this page")}</button>
				<div class="dat-consent-note"></div>
			</div>
		`);

		const select = dialog.fields_dict.translator.$wrapper.find(".dat-language-select")[0];
		select.value = state.language;
		dialog.fields_dict.translator.$wrapper.find(".dat-retranslate").on("click", () => {
			scheduleRetranslate(true);
		});

		updateConsentNote();
		dialog.show();
	}

	function translatorMenuItem() {
		return {
			icon: "globe",
			label: __("Translator"),
			order: 25,
			condition: () => !!(state.settings && state.settings.enabled),
			onClick: () => openTranslatorDialog(),
		};
	}

	function addTranslatorMenuItem(desktop) {
		if (!desktop || typeof desktop.add_menu_item !== "function") return;
		desktop.add_menu_item(translatorMenuItem());
	}

	function syncDesktopMenuItem() {
		if (state.desktopMenuSynced) return;
		const desktop = frappe.pages && frappe.pages.desktop && frappe.pages.desktop.desktop_page;
		if (!desktop || typeof desktop.add_menu_item !== "function") return;
		addTranslatorMenuItem(desktop);
		if (typeof desktop.setup_avatar === "function") desktop.setup_avatar();
		state.desktopMenuSynced = true;
	}

	function setupTranslationEvents() {
		$(document).on("page-change.dat-auto-translate", () => {
			scheduleRetranslate(false);
		});
		if (window.frappe && frappe.router && typeof frappe.router.on === "function") {
			frappe.router.on("change", () => {
				scheduleRetranslate(false);
			});
		}

		const target = document.getElementById("body") || document.body;
		if (!target || typeof MutationObserver === "undefined" || state.observer) return;

		state.observer = new MutationObserver((records) => {
			if (!state.approved || !state.settings || state.busy) return;
			if (state.language === state.settings.default_language) return;
			const relevant = records.some((record) =>
				Array.from(record.addedNodes).some(
					(node) =>
						node.nodeType === 1 &&
						!node.closest(".dat-translator-dialog, .notranslate, [translate='no']")
				)
			);
			if (!relevant) return;
			scheduleRetranslate(false);
		});

		state.observer.observe(target, { childList: true, subtree: true });
	}

	function init() {
		if (state.initialized) return;
		state.initialized = true;
		frappe.call({
			method: "custom_login.api.translator.get_settings",
			callback: (response) => {
				const settings = response.message;
				if (!settings || !settings.enabled) return;

				state.settings = settings;
				state.approved = getStored(STORAGE.approval) === "1";
				state.language = getStored(STORAGE.language) || settings.default_language;
				if (!settings.languages.includes(state.language)) {
					state.language = settings.default_language;
				}

				syncDesktopMenuItem();
				setupTranslationEvents();

				if (state.approved && state.language !== settings.default_language) {
					setGTranslateState(settings.default_language, state.language);
					setLanguageCookie(state.language);
					loadWidget(() => translateNow(true));
				}
			},
		});
	}

	$(document).on("desktop_screen.dat-auto-translate", (event, data) => {
		addTranslatorMenuItem(data.desktop);
	});
	$(document).on("app_ready", init);
	if (document.readyState === "complete") setTimeout(init, 500);
})();
