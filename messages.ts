// Localized UI copy for the selection annotation popup and composer tray.

import { annotationsPlugin } from "./plugin.ts";

export const messages = annotationsPlugin.messages({
	en: {
		annotate: "Annotate",
		notePlaceholder: "Add a note for the agent…",
		save: "Save",
		cancel: "Cancel",
		quoteOnly: "Quote only",
		trayTitle: (count: number) => (count === 1 ? "1 annotation" : `${count} annotations`),
		clearAll: "Clear",
		removeAnnotation: "Remove annotation",
		limitReached: (max: number) => `Maximum of ${max} annotations reached.`,
		saveHint: "Enter to save · Shift+Enter for newline · Esc to cancel",
	},
});
