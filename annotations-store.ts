// Per-conversation store for queued response annotations persisted in localStorage.
// Formatting emits standard Markdown blockquotes so Pi Roam's built-in transcript
// renderer draws each quote natively without custom fence parsing.

export const STORAGE_PREFIX = "sagmans.annotations.v1:";
export const STORAGE_VERSION = 1;
export const MAX_ANNOTATIONS = 20;
export const MAX_QUOTE_CHARS = 1200;
export const MAX_NOTE_CHARS = 2000;
export const MAX_PREVIEW_CHARS = 140;

const ELLIPSIS = "…";

/** A single quoted passage from an assistant answer with an optional user note. */
export interface AnnotationItem {
	readonly id: string;
	readonly quote: string;
	readonly note: string;
	readonly createdAt: number;
}

/** Persisted payload shape stored per conversation in browser localStorage. */
interface StoredPayload {
	readonly v: number;
	readonly items: readonly AnnotationItem[];
}

/** Result returned when attempting to queue a new annotation. */
export type AddAnnotationResult =
	| { readonly ok: true; readonly item: AnnotationItem }
	| { readonly ok: false; readonly reason: "empty" | "limit" };

const EMPTY_LIST: readonly AnnotationItem[] = [];

const cache = new Map<string, readonly AnnotationItem[]>();
const listeners = new Map<string, Set<() => void>>();

/** Builds a stable storage key scoped to a session and conversation pair. */
export function scopeKey(session: string | undefined, conversation: string | undefined): string {
	return `${session ?? "default"}:${conversation ?? "main"}`;
}

/** Clips text to at most `maxChars` characters, appending an ellipsis when truncated. */
export function clipText(raw: string, maxChars: number): string {
	const trimmed = raw.trim();
	if (trimmed.length <= maxChars) return trimmed;
	return `${trimmed.slice(0, Math.max(0, maxChars - ELLIPSIS.length)).trimEnd()}${ELLIPSIS}`;
}

/** Generates a unique identifier for a queued annotation card. */
function makeId(): string {
	if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
		return crypto.randomUUID();
	}
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Validates an untrusted JSON value loaded from localStorage. */
function parseStoredItems(raw: string | null): readonly AnnotationItem[] {
	if (raw === null) return EMPTY_LIST;
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (typeof parsed !== "object" || parsed === null) return EMPTY_LIST;
		const payload = parsed as Partial<StoredPayload>;
		if (payload.v !== STORAGE_VERSION || !Array.isArray(payload.items)) return EMPTY_LIST;
		const valid: AnnotationItem[] = [];
		for (const entry of payload.items) {
			if (valid.length >= MAX_ANNOTATIONS) break;
			if (typeof entry !== "object" || entry === null) continue;
			const candidate = entry as Record<string, unknown>;
			if (typeof candidate.id !== "string" || candidate.id.length === 0) continue;
			if (typeof candidate.quote !== "string" || candidate.quote.trim().length === 0) continue;
			if (typeof candidate.note !== "string") continue;
			if (typeof candidate.createdAt !== "number" || !Number.isFinite(candidate.createdAt)) continue;
			valid.push({
				id: candidate.id,
				quote: clipText(candidate.quote, MAX_QUOTE_CHARS),
				note: clipText(candidate.note, MAX_NOTE_CHARS),
				createdAt: candidate.createdAt,
			});
		}
		return valid.length === 0 ? EMPTY_LIST : valid;
	} catch {
		return EMPTY_LIST;
	}
}

/** Reads cached items for `key`, hydrating from localStorage on first access. */
export function getAnnotations(key: string): readonly AnnotationItem[] {
	const existing = cache.get(key);
	if (existing !== undefined) return existing;
	let loaded: readonly AnnotationItem[] = EMPTY_LIST;
	if (typeof localStorage !== "undefined") {
		try {
			loaded = parseStoredItems(localStorage.getItem(`${STORAGE_PREFIX}${key}`));
		} catch {
			loaded = EMPTY_LIST;
		}
	}
	cache.set(key, loaded);
	return loaded;
}

/** Writes items to memory and localStorage and notifies subscribed views. */
function setAnnotations(key: string, items: readonly AnnotationItem[]): void {
	const next = items.length === 0 ? EMPTY_LIST : items;
	cache.set(key, next);
	if (typeof localStorage !== "undefined") {
		try {
			const storageKey = `${STORAGE_PREFIX}${key}`;
			if (next.length === 0) {
				localStorage.removeItem(storageKey);
			} else {
				const payload: StoredPayload = { v: STORAGE_VERSION, items: next };
				localStorage.setItem(storageKey, JSON.stringify(payload));
			}
		} catch {
			// Quota or privacy-mode errors must not break annotation capture in memory.
		}
	}
	const set = listeners.get(key);
	if (set === undefined) return;
	for (const notify of set) notify();
}

/** Subscribes to changes for `key` (compatible with React useSyncExternalStore). */
export function subscribeAnnotations(key: string, listener: () => void): () => void {
	let set = listeners.get(key);
	if (set === undefined) {
		set = new Set();
		listeners.set(key, set);
	}
	set.add(listener);
	return () => {
		const current = listeners.get(key);
		if (current === undefined) return;
		current.delete(listener);
		if (current.size === 0) listeners.delete(key);
	};
}

/** Appends a new annotation for `key`, enforcing emptiness and count limits. */
export function addAnnotation(key: string, quote: string, note: string): AddAnnotationResult {
	const cleanQuote = clipText(quote, MAX_QUOTE_CHARS);
	const cleanNote = clipText(note, MAX_NOTE_CHARS);
	if (cleanQuote.length === 0) return { ok: false, reason: "empty" };
	const current = getAnnotations(key);
	if (current.length >= MAX_ANNOTATIONS) return { ok: false, reason: "limit" };
	const item: AnnotationItem = {
		id: makeId(),
		quote: cleanQuote,
		note: cleanNote,
		createdAt: Date.now(),
	};
	setAnnotations(key, [...current, item]);
	return { ok: true, item };
}

/** Removes a single annotation by id from `key`. */
export function removeAnnotation(key: string, id: string): void {
	const current = getAnnotations(key);
	const next = current.filter((item) => item.id !== id);
	if (next.length !== current.length) setAnnotations(key, next);
}

/** Removes all queued annotations for `key`. */
export function clearAnnotations(key: string): void {
	if (getAnnotations(key).length === 0) return;
	setAnnotations(key, EMPTY_LIST);
}

/** Options for serializing queued annotations into the composer prompt. */
export interface FormatAnnotationsOptions {
	/** When true, prepends a blank line so the first blockquote starts on a new paragraph after user text. */
	readonly leadingBreak?: boolean;
}

/**
 * Formats queued annotations as Markdown blockquotes followed by each note.
 * Multi-line quotes keep the `> ` prefix on every line so Pi Roam renders
 * each passage as a single native quote block.
 */
export function formatAnnotations(items: readonly AnnotationItem[], options?: FormatAnnotationsOptions): string {
	if (items.length === 0) return "";
	const blocks = items.map((item) => {
		const quoted = item.quote
			.split(/\r?\n/)
			.map((line) => (line.length === 0 ? ">" : `> ${line}`))
			.join("\n");
		return item.note.length > 0 ? `${quoted}\n\n${item.note}` : quoted;
	});
	const body = blocks.join("\n\n");
	return options?.leadingBreak === true ? `\n\n${body}` : body;
}
