// The annotations plugin's web facet: registers the selection-annotation tray
// in the composer's `below` slot and contributes its UI translations.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { AnnotationTray } from "./annotation-tray.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "below",
		part: "sagmans.annotations.tray",
		component: AnnotationTray,
	});
	self.contribute(Translations, messages.translations);
});
