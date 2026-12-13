import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, upload } from "./api.js";
import { translate as t } from "./i18n.js";
const text = (key) => t("apk." + key);
const errors = new Set(["apk_invalid", "apk_signer", "apk_stale", "apk_channel", "apk_notes", "apk_busy", "apk_version", "apk_catalog", "apk_storage", "apk_space", "apk_file", "scan_limit", "unsafe_file", "scan_unavailable"]);
function reason(e) {
    if (e instanceof ApiError && errors.has(e.code))
        return text(e.code);
    return e instanceof ApiError ? e.message : text("network");
}
function Summary({ apk }) {
    return h("div", { class: "apk-summary" },
        h("strong", null,
            apk.versionName,
            " (",
            apk.versionCode,
            ")"),
        h("span", null,
            (apk.size / 1048576).toFixed(1),
            " ",
            text("mb"),
            " \u00B7 Android API ",
            apk.minSdk,
            "+"),
        apk.notes && h("p", null, apk.notes),
        h("details", null,
            h("summary", null, text("hashes")),
            h("p", null, "SHA-256"),
            h("code", null, apk.sha256),
            apk.signer && h("div", null,
                h("p", null, text("cert")),
                h("code", null, apk.signer))));
}
function ChannelEditor({ channel }) {
    const [info, setInfo] = useState(null);
    const [file, setFile] = useState(null);
    const [notes, setNotes] = useState("");
    const [operation, op] = useState("");
    const [error, fail] = useState("");
    const [success, done] = useState("");
    const [reset, key] = useState(0);
    const base = "/admin/android-releases/" + channel;
    const busy = !!operation;
    async function refresh() {
        op("loading");
        fail("");
        done("");
        try {
            setInfo(await get(base));
        }
        catch (e) {
            fail(reason(e));
        }
        finally {
            op("");
        }
    }
    useEffect(() => { void refresh(); }, []);
    async function check() {
        if (!file || !info || busy)
            return;
        op("checking");
        fail("");
        done("");
        try {
            const draft = await upload(base + "/draft", file);
            setInfo({ ...info, draft });
            setFile(null);
            key(reset + 1);
            setNotes("");
        }
        catch (e) {
            fail(reason(e));
        }
        finally {
            op("");
        }
    }
    async function commit(discard) {
        if (!info?.draft || busy)
            return;
        const draft = info.draft;
        if (!window.confirm(t(discard ? "apk.confirmDiscard" : "apk.confirmPublish", { channel: text(channel), version: draft.versionName, code: draft.versionCode })))
            return;
        op("saving");
        fail("");
        done("");
        try {
            const result = await post(base + "/publish", { sha256: draft.sha256, notes: notes.trim(), discard });
            setInfo({ ...info, current: result.published ? result.release : info.current, draft: null });
            setNotes("");
            done(text(result.published ? "published" : "discarded"));
        }
        catch (e) {
            fail(reason(e));
        }
        finally {
            op("");
        }
    }
    return h("div", { class: "apk-editor", "aria-busy": busy },
        h("div", { class: "apk-row" },
            h("strong", null, info?.ecosystem ? "Mango Store" : "SocialNet"),
            h("button", { type: "button", class: "ghost", disabled: busy, onClick: refresh }, text("refresh"))),
        info && h("div", null,
            h("p", { class: "muted" }, text(info.ecosystem ? "mango" : "standalone")),
            h("h3", null, text("live")),
            info.current ? h(Summary, { apk: info.current }) : h("p", null, text("none")),
            info.draft ? h("div", { class: "apk-draft" },
                h("h3", null, text("draft")),
                h(Summary, { apk: info.draft }),
                h("label", null,
                    text("notes"),
                    h("textarea", { rows: 3, value: notes, maxLength: 280, disabled: busy, onInput: e => setNotes(e.currentTarget.value) })),
                h("div", { class: "apk-row" },
                    h("button", { type: "button", class: "primary", disabled: busy || !notes.trim(), onClick: () => commit(false) }, text("publish")),
                    h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => commit(true) }, text("discard")))) : h("div", { class: "apk-draft" },
                h("h3", null, text("new")),
                h("p", null, text(info.current ? "same" : "first")),
                h("label", { class: "apk-file" },
                    h("span", null, file ? file.name : text("file")),
                    h("input", { key: reset, type: "file", accept: ".apk,application/vnd.android.package-archive", "aria-label": text("file"), disabled: busy, onChange: e => { setFile(e.currentTarget.files?.[0] ?? null); fail(""); done(""); } })),
                h("button", { type: "button", class: "primary", disabled: !file || busy, onClick: check }, text("verify")))),
        operation && h("div", { role: "status" },
            h("progress", null),
            text(operation)),
        success && h("p", { role: "status" }, success),
        error && h("p", { class: "error", role: "alert" }, error));
}
export function AndroidReleases() {
    const [channel, choose] = useState("release");
    return h("section", { class: "card apk-admin", "aria-label": text("title") },
        h("h2", null, text("title")),
        h("div", { class: "apk-row", role: "group", "aria-label": text("channel") }, ["release", "debug"].map(id => h("button", { type: "button", class: channel === id ? "primary" : "ghost", "aria-pressed": channel === id, onClick: () => choose(id) }, text(id)))),
        h(ChannelEditor, { key: channel, channel: channel }));
}
