// Composer `below` part that mounts the selection popup, portals a compact annotation tab row
// directly inside `[data-composer]` above the input field, and includes queued annotations
// automatically when the next prompt is submitted.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import styles from "./annotations.module.css";
import {
	clearAnnotations,
	clipText,
	formatAnnotations,
	getAnnotations,
	MAX_PREVIEW_CHARS,
	removeAnnotation,
	scopeKey,
	subscribeAnnotations,
} from "./annotations-store.ts";
import { messages } from "./messages.ts";
import { SelectionPopup } from "./selection-popup.tsx";

const COMPOSER_SELECTOR = "[data-composer]";
const COMPOSER_FIELD_SELECTOR = "[data-composer-field]";
const COMPOSER_BELOW_SELECTOR = "[data-composer-below]";
const SEND_BUTTON_SELECTOR = "button[data-composer-send]";
const PROMPT_SELECTOR = "[data-message]";
const POPUP_OPEN_ATTR = "data-popup-open";
const HOST_ATTR = "data-annotation-host";

/** Moves the browser selection caret to the end of `prompt` so annotations always append after user text. */
function moveCaretToEnd(prompt: HTMLElement): void {
	const selection = window.getSelection();
	if (selection === null) return;
	const range = document.createRange();
	range.selectNodeContents(prompt);
	range.collapse(false);
	selection.removeAllRanges();
	selection.addRange(range);
}

/** Renders the selection popup and in-composer annotation tab row for the active conversation. */
export function AnnotationTray(props: ComposerButtonProps) {
	const { where, insert } = props;
	const { t } = useMessages(messages);
	const scope = scopeKey(where.session, where.conversation);
	const subscribe = useCallback((listener: () => void) => subscribeAnnotations(scope, listener), [scope]);
	const getSnapshot = useCallback(() => getAnnotations(scope), [scope]);
	const items = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

	const anchorRef = useRef<HTMLDivElement>(null);
	const [hostEl, setHostEl] = useState<HTMLDivElement | null>(null);
	const flushingRef = useRef(false);
	const itemsRef = useRef(items);
	itemsRef.current = items;
	const insertRef = useRef(insert);
	insertRef.current = insert;

	// Create and place a portal host directly inside `[data-composer]` right before the prompt field.
	useLayoutEffect(() => {
		const container = anchorRef.current?.closest(COMPOSER_BELOW_SELECTOR)?.parentElement;
		const composerEl = container?.querySelector<HTMLElement>(COMPOSER_SELECTOR) ?? null;
		if (composerEl === null) {
			setHostEl(null);
			return;
		}
		const fieldEl = composerEl.querySelector<HTMLElement>(COMPOSER_FIELD_SELECTOR);
		const el = document.createElement("div");
		el.className = styles.trayHost;
		el.setAttribute(HOST_ATTR, "");
		if (fieldEl !== null && fieldEl.parentElement === composerEl) {
			composerEl.insertBefore(el, fieldEl);
		} else {
			composerEl.prepend(el);
		}
		setHostEl(el);
		return () => {
			el.remove();
			setHostEl(null);
		};
	}, []);

	const flushIntoPrompt = useCallback(
		(container: HTMLElement): boolean => {
			const pending = itemsRef.current;
			if (pending.length === 0) return false;
			const promptEl = container.querySelector<HTMLElement>(PROMPT_SELECTOR);
			const hasPromptText = (promptEl?.textContent ?? "").trim().length > 0;
			if (promptEl !== null && hasPromptText) {
				promptEl.focus();
				moveCaretToEnd(promptEl);
			}
			const formatted = formatAnnotations(pending, { leadingBreak: hasPromptText });
			insertRef.current(formatted);
			clearAnnotations(scope);
			return true;
		},
		[scope],
	);

	// Keep the Send button enabled and visually active while annotations are queued, even when the prompt is empty.
	useEffect(() => {
		const container = anchorRef.current?.closest(COMPOSER_BELOW_SELECTOR)?.parentElement;
		if (container === null || container === undefined) return;
		const hasItems = items.length > 0;
		const syncSendButton = () => {
			const sendButton = container.querySelector<HTMLButtonElement>(SEND_BUTTON_SELECTOR);
			if (sendButton === null) return;
			if (hasItems) {
				if (sendButton.disabled) sendButton.disabled = false;
				if (sendButton.getAttribute("aria-disabled") === "true") {
					sendButton.removeAttribute("aria-disabled");
				}
				if (sendButton.hasAttribute("data-disabled")) {
					sendButton.removeAttribute("data-disabled");
				}
				sendButton.setAttribute("data-annotations-ready", "");
				if (sendButton.style.cursor !== "pointer") sendButton.style.cursor = "pointer";
				if (sendButton.style.opacity !== "1") sendButton.style.opacity = "1";
			} else {
				sendButton.removeAttribute("data-annotations-ready");
				if (sendButton.style.cursor === "pointer") sendButton.style.removeProperty("cursor");
				if (sendButton.style.opacity === "1") sendButton.style.removeProperty("opacity");
				const promptText = (container.querySelector<HTMLElement>(PROMPT_SELECTOR)?.textContent ?? "").trim();
				if (promptText.length === 0) sendButton.disabled = true;
			}
		};
		syncSendButton();
		if (!hasItems) return;
		const observer = new MutationObserver(syncSendButton);
		observer.observe(container, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ["disabled", "aria-disabled", "data-disabled"],
		});
		return () => observer.disconnect();
	}, [items.length]);

	// Intercept Enter or Send button clicks so queued annotations are included directly on submit.
	useEffect(() => {
		const container = anchorRef.current?.closest(COMPOSER_BELOW_SELECTOR)?.parentElement;
		if (container === null || container === undefined) return;

		const triggerSubmit = () => {
			flushingRef.current = true;
			const didFlush = flushIntoPrompt(container);
			if (!didFlush) {
				flushingRef.current = false;
				return;
			}
			window.requestAnimationFrame(() => {
				try {
					const sendButton = container.querySelector<HTMLButtonElement>(SEND_BUTTON_SELECTOR);
					sendButton?.click();
				} finally {
					flushingRef.current = false;
				}
			});
		};

		const onKeyDown = (event: KeyboardEvent) => {
			if (flushingRef.current || itemsRef.current.length === 0) return;
			if (event.isComposing || event.defaultPrevented) return;
			if (event.key !== "Enter" || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
			const target = event.target as Element | null;
			const prompt = target?.closest(PROMPT_SELECTOR);
			if (prompt === null || prompt === undefined) return;
			if (prompt.hasAttribute(POPUP_OPEN_ATTR)) return;
			if (prompt.closest(COMPOSER_SELECTOR) === null) return;
			event.preventDefault();
			event.stopPropagation();
			triggerSubmit();
		};

		const onClick = (event: MouseEvent) => {
			if (flushingRef.current || itemsRef.current.length === 0) return;
			const target = event.target as Element | null;
			if (target?.closest(SEND_BUTTON_SELECTOR) === null) return;
			event.preventDefault();
			event.stopPropagation();
			triggerSubmit();
		};

		container.addEventListener("keydown", onKeyDown, true);
		container.addEventListener("click", onClick, true);
		return () => {
			container.removeEventListener("keydown", onKeyDown, true);
			container.removeEventListener("click", onClick, true);
		};
	}, [flushIntoPrompt]);

	const tabRow =
		items.length === 0 ? null : (
			<div className={styles.tray} data-annotation-tray="">
				<div className={styles.trayHeader}>
					<span className={styles.trayTitle}>{t("trayTitle", items.length)}</span>
					{items.length > 1 ? (
						<div className={styles.trayControls}>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSubtle}`}
								onClick={() => clearAnnotations(scope)}
							>
								{t("clearAll")}
							</button>
						</div>
					) : null}
				</div>
				<ul className={styles.tabRow}>
					{items.map((item) => {
						const tooltip = item.note.length > 0 ? `"${item.quote}"\n\n${item.note}` : item.quote;
						return (
							<li key={item.id} className={styles.tab} title={tooltip} data-annotation-card="">
								<div className={styles.tabBody}>
									<div className={styles.tabQuote}>{clipText(item.quote, MAX_PREVIEW_CHARS)}</div>
									{item.note.length === 0 ? null : <div className={styles.tabNote}>{item.note}</div>}
								</div>
								<button
									type="button"
									className={styles.tabRemove}
									aria-label={t("removeAnnotation")}
									onClick={() => removeAnnotation(scope, item.id)}
								>
									×
								</button>
							</li>
						);
					})}
				</ul>
			</div>
		);

	return (
		<div ref={anchorRef} className={styles.belowAnchor}>
			<SelectionPopup scope={scope} />
			{hostEl !== null && tabRow !== null ? createPortal(tabRow, hostEl) : null}
		</div>
	);
}
