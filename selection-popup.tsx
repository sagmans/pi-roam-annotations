// Floating popup that appears next to text selected inside an assistant answer.
// Uses a two-step interaction: a compact "Annotate" pill button first, expanding
// into an inline note input bar when clicked.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./annotations.module.css";
import {
	addAnnotation,
	clipText,
	MAX_ANNOTATIONS,
	MAX_NOTE_CHARS,
	MAX_PREVIEW_CHARS,
	MAX_QUOTE_CHARS,
} from "./annotations-store.ts";
import { messages } from "./messages.ts";

const ANSWER_SELECTOR = "article[data-transcript-answer]";
const POPUP_ATTR = "data-annotation-popup";
const VIEWPORT_MARGIN = 12;
const SELECTION_GAP = 8;
const SELECTION_DEBOUNCE_MS = 60;
const ESTIMATED_PILL_WIDTH = 120;
const ESTIMATED_PILL_HEIGHT = 38;
const ESTIMATED_EDITOR_WIDTH = 336;
const ESTIMATED_EDITOR_HEIGHT = 176;

interface SelectionSnapshot {
	readonly quote: string;
	readonly top: number;
	readonly left: number;
	readonly bottom: number;
}

type PopupState =
	| { readonly mode: "closed" }
	| { readonly mode: "pill"; readonly selection: SelectionSnapshot }
	| { readonly mode: "editor"; readonly selection: SelectionSnapshot };

/** Resolves the enclosing Element for any DOM node (text nodes use their parent). */
function elementOf(node: Node | null): Element | null {
	if (node === null) return null;
	return node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
}

/** Reads the current browser selection if it lies inside a single assistant answer. */
function readAnswerSelection(): SelectionSnapshot | null {
	const selection = window.getSelection();
	if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return null;
	const text = selection.toString().trim();
	if (text.length === 0) return null;

	const anchorEl = elementOf(selection.anchorNode);
	const focusEl = elementOf(selection.focusNode);
	if (anchorEl === null || focusEl === null) return null;

	if (anchorEl.closest(`[${POPUP_ATTR}]`) !== null || focusEl.closest(`[${POPUP_ATTR}]`) !== null) {
		return null;
	}

	const anchorAnswer = anchorEl.closest(ANSWER_SELECTOR);
	const focusAnswer = focusEl.closest(ANSWER_SELECTOR);
	if (anchorAnswer === null || anchorAnswer !== focusAnswer) return null;

	const range = selection.getRangeAt(0);
	const rect = range.getBoundingClientRect();
	if (rect.width === 0 && rect.height === 0) return null;

	return {
		quote: clipText(text, MAX_QUOTE_CHARS),
		top: rect.top,
		left: rect.left,
		bottom: rect.bottom,
	};
}

/** Clamps a popup position so it remains fully inside the viewport. */
function clampPosition(
	selection: SelectionSnapshot,
	width: number,
	height: number,
): { readonly top: number; readonly left: number } {
	const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
	const left = Math.min(Math.max(VIEWPORT_MARGIN, selection.left), maxLeft);
	const belowTop = selection.bottom + SELECTION_GAP;
	const aboveTop = selection.top - height - SELECTION_GAP;
	const fitsBelow = belowTop + height + VIEWPORT_MARGIN <= window.innerHeight;
	const top = fitsBelow ? belowTop : Math.max(VIEWPORT_MARGIN, aboveTop);
	return { top, left };
}

/** Renders the selection-triggered Annotate pill and inline note editor in a body portal. */
export function SelectionPopup(props: { readonly scope: string; readonly onAdded?: () => void }) {
	const { scope, onAdded } = props;
	const { t } = useMessages(messages);
	const [state, setState] = useState<PopupState>({ mode: "closed" });
	const [note, setNote] = useState("");
	const [error, setError] = useState<string | null>(null);
	const rootRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const modeRef = useRef<PopupState["mode"]>("closed");
	modeRef.current = state.mode;

	const close = useCallback(() => {
		setState({ mode: "closed" });
		setNote("");
		setError(null);
	}, []);

	const commit = useCallback(
		(quote: string, rawNote: string) => {
			const result = addAnnotation(scope, quote, rawNote);
			if (!result.ok) {
				if (result.reason === "limit") setError(t("limitReached", MAX_ANNOTATIONS));
				return;
			}
			window.getSelection()?.removeAllRanges();
			close();
			onAdded?.();
		},
		[scope, t, close, onAdded],
	);

	// Track text selections inside assistant answers without disturbing an open editor.
	useEffect(() => {
		let timer: number | undefined;
		const checkSelection = () => {
			if (modeRef.current === "editor") return;
			const snapshot = readAnswerSelection();
			if (snapshot === null) {
				if (modeRef.current === "pill") setState({ mode: "closed" });
				return;
			}
			setState({ mode: "pill", selection: snapshot });
		};
		const schedule = () => {
			if (timer !== undefined) window.clearTimeout(timer);
			timer = window.setTimeout(checkSelection, SELECTION_DEBOUNCE_MS);
		};
		const onMouseDown = (event: MouseEvent) => {
			const target = elementOf(event.target as Node | null);
			if (target?.closest(`[${POPUP_ATTR}]`) !== null) return;
			if (modeRef.current === "editor") close();
		};
		const onKeyDown = (event: globalThis.KeyboardEvent) => {
			if (event.key === "Escape" && modeRef.current !== "closed") {
				close();
			}
		};
		const onScroll = () => {
			if (modeRef.current === "pill") setState({ mode: "closed" });
		};

		document.addEventListener("mouseup", schedule);
		document.addEventListener("keyup", schedule);
		document.addEventListener("selectionchange", schedule);
		document.addEventListener("mousedown", onMouseDown);
		document.addEventListener("keydown", onKeyDown);
		window.addEventListener("scroll", onScroll, true);
		return () => {
			if (timer !== undefined) window.clearTimeout(timer);
			document.removeEventListener("mouseup", schedule);
			document.removeEventListener("keyup", schedule);
			document.removeEventListener("selectionchange", schedule);
			document.removeEventListener("mousedown", onMouseDown);
			document.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("scroll", onScroll, true);
		};
	}, [close]);

	useLayoutEffect(() => {
		if (state.mode === "editor") {
			inputRef.current?.focus();
		}
	}, [state.mode]);

	if (state.mode === "closed" || typeof document === "undefined") return null;

	const estimatedWidth = state.mode === "editor" ? ESTIMATED_EDITOR_WIDTH : ESTIMATED_PILL_WIDTH;
	const estimatedHeight = state.mode === "editor" ? ESTIMATED_EDITOR_HEIGHT : ESTIMATED_PILL_HEIGHT;
	const position = clampPosition(state.selection, estimatedWidth, estimatedHeight);

	const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Escape") {
			event.preventDefault();
			close();
			return;
		}
		if (event.key === "Enter" && !event.shiftKey) {
			event.preventDefault();
			commit(state.selection.quote, note);
		}
	};

	return createPortal(
		<div
			ref={rootRef}
			className={styles.popupRoot}
			style={{ top: position.top, left: position.left }}
			{...{ [POPUP_ATTR]: state.mode }}
		>
			{state.mode === "pill" ? (
				<button
					type="button"
					className={styles.popupPill}
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => {
						setError(null);
						setState({ mode: "editor", selection: state.selection });
					}}
				>
					<span aria-hidden="true">❝</span>
					<span>{t("annotate")}</span>
				</button>
			) : (
				<div className={styles.popupEditor}>
					<div className={styles.popupQuote} title={state.selection.quote}>
						{clipText(state.selection.quote, MAX_PREVIEW_CHARS)}
					</div>
					<textarea
						ref={inputRef}
						className={styles.popupInput}
						value={note}
						maxLength={MAX_NOTE_CHARS}
						placeholder={t("notePlaceholder")}
						onChange={(event) => {
							setNote(event.target.value);
							if (error !== null) setError(null);
						}}
						onKeyDown={onInputKeyDown}
					/>
					{error === null ? null : <div className={styles.popupError}>{error}</div>}
					<div className={styles.popupHint}>{t("saveHint")}</div>
					<div className={styles.popupActions}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSubtle}`}
							onClick={() => commit(state.selection.quote, "")}
						>
							{t("quoteOnly")}
						</button>
						<div className={styles.popupActionsRight}>
							<button type="button" className={styles.btn} onClick={close}>
								{t("cancel")}
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnPrimary}`}
								onClick={() => commit(state.selection.quote, note)}
							>
								{t("save")}
							</button>
						</div>
					</div>
				</div>
			)}
		</div>,
		document.body,
	);
}
