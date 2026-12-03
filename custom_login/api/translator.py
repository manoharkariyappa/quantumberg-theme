import frappe

DEFAULT_LANGUAGES = ["en", "kn", "hi", "ta", "te"]
DEFAULT_WIDGET_URL = "https://cdn.gtranslate.net/widgets/latest/dropdown.js"
DEFAULT_WRAPPER_SELECTOR = ".desk-auto-translate-widget-wrapper"


@frappe.whitelist()
def get_settings():
	"""Return the GTranslate widget configuration for the Desk translator."""
	settings = frappe.conf.get("gtranslate_widget_settings") or {}
	languages = settings.get("languages") or DEFAULT_LANGUAGES
	if isinstance(languages, str):
		languages = [language.strip() for language in languages.split(",") if language.strip()]

	return {
		"enabled": bool(frappe.conf.get("gtranslate_enabled", True)),
		"require_approval": bool(frappe.conf.get("gtranslate_require_approval", True)),
		"default_language": settings.get("default_language") or "en",
		"languages": languages,
		"widget_url": settings.get("widget_url") or DEFAULT_WIDGET_URL,
		"wrapper_selector": settings.get("wrapper_selector") or DEFAULT_WRAPPER_SELECTOR,
		"native_language_names": bool(settings.get("native_language_names", True)),
		"select_language_label": settings.get("select_language_label") or "Select Language",
	}
