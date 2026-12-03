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

	const state = {
		settings: null,
		language: "en",
		approved: false,
		widgetLoaded: false,
		widgetLoading: false,
		widgetCallbacks: [],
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

	// GTranslate already keeps its own MutationObserver on the page and translates
	// content that is added later (tabs, dialogs, list views, etc). Text must be
	// translated exactly once: forcing a revert + re-translate on every DOM change
	// caused already-translated strings to be translated again, which produced
	// inconsistent words and wrong meanings.
	function translateNow() {
		const source = state.settings.default_language;
		const target = state.language;
		if (!target || target === source) return;
		if (typeof window.doGTranslate !== "function") return;

		const gt = translator();
		// GTranslate auto-translates from localStorage when it loads. If it has
		// already finished (or is running), do not start a second pass.
		if (gt && gt.libReady && gt.finished) return;

		window.doGTranslate(`${source}|${target}`);
	}

	function applyLanguage(language) {
		const previous = state.language;
		state.language = language;
		setStored(STORAGE.language, language);
		setLanguageCookie(language);

		const source = state.settings.default_language;
		if (language === source) {
			clearGTranslateState();
			const gt = translator();
			if (gt && typeof gt.revert === "function") {
				gt.revert();
			}
			return;
		}

		setGTranslateState(source, language);

		const gt = translator();
		if (language === previous && gt && gt.libReady) {
			// Same language is already applied; do not translate a second time.
			return;
		}

		loadWidget(() => {
			if (typeof window.doGTranslate === "function") {
				// Switching language is user initiated: GTranslate restores the
				// current text first and then translates to the new language.
				window.doGTranslate(`${source}|${language}`);
			}
		});
	}

	function retranslatePage() {
		if (!state.approved || !state.settings) return;
		if (state.language === state.settings.default_language) return;

		const source = state.settings.default_language;
		const target = state.language;
		const gt = translator();
		if (gt && typeof gt.revert === "function") {
			gt.revert();
		}
		setTimeout(() => {
			if (typeof window.doGTranslate === "function") {
				window.doGTranslate(`${source}|${target}`);
			}
		}, 150);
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
					applyLanguage(language);
					dialog.hide();
				};

				if (!state.approved && state.settings.require_approval) {
					showConsent(approveAndApply, () => {
						select.value = state.language;
					});
					return;
				}

				state.approved = true;
				applyLanguage(language);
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
			retranslatePage();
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

				if (state.approved && state.language !== settings.default_language) {
					setGTranslateState(settings.default_language, state.language);
					setLanguageCookie(state.language);
					loadWidget(() => translateNow());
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
