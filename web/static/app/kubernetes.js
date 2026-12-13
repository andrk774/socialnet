import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, withSessionDeadline } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { ErrorLine } from "./ui.js";
function phaseName(phase) {
    const key = "kube." + (phase || "Unknown");
    const label = t(key);
    return label === key ? phase : label;
}
const evicted = (p) => p.phase === "Failed" && p.reasons.includes("Evicted");
const archived = (p) => p.phase === "Succeeded" || evicted(p);
const diskPressure = (p) => p.reasons.includes("DiskPressure");
function PodTable({ pods }) {
    return h("div", { class: "admin-table-scroll" },
        h("table", { class: "tx" },
            h("thead", null,
                h("tr", null,
                    h("th", null, t("kube.name")),
                    h("th", null, t("kube.phase")),
                    h("th", null, t("kube.ready")),
                    h("th", null, t("kube.restarts")),
                    h("th", null, t("kube.node")))),
            h("tbody", null, pods.map(p => h("tr", { key: p.name },
                h("td", null, p.name),
                h("td", null,
                    h("span", null, evicted(p) ? t("kube.evicted") : phaseName(p.phase)),
                    p.reasons.length > 0 && h("div", { class: archived(p) ? "muted" : "error" },
                        h("small", null, [...new Set(p.reasons)].join(", ")))),
                h("td", null,
                    p.ready,
                    " / ",
                    p.containers),
                h("td", null, p.restarts),
                h("td", null, p.node || t("kube.unassigned")))))));
}
function Pods({ pods }) {
    // A past eviction describes one pod. Namespace data does not include live node conditions.
    const current = pods.filter(p => !archived(p));
    const history = pods.filter(archived);
    const evictions = history.filter(evicted);
    const diskEvictions = evictions.filter(diskPressure).length;
    return h(Fragment, null,
        h("h3", null, t("kube.pods")),
        current.some(diskPressure) && h("p", { class: "error", role: "status" }, t("kube.diskWarning")),
        current.length ? h(PodTable, { pods: current }) : h("p", { class: "muted" }, t("kube.empty")),
        history.length > 0 && h("details", null,
            h("summary", null, t("kube.history", { completed: history.length - evictions.length, evicted: evictions.length })),
            diskEvictions > 0 && h("p", { class: "muted" }, t("kube.diskHistory", { count: diskEvictions })),
            h(PodTable, { pods: history })));
}
export function KubernetesPanel() {
    const [data, setData] = useState(), [error, setError] = useState(null), [refresh, setRefresh] = useState(0);
    const locale = useLocale();
    useEffect(() => {
        let alive = true;
        let timer;
        async function load() {
            try {
                const d = await withSessionDeadline(signal => get("/admin/kubernetes", signal));
                if (alive) {
                    setData(d);
                    setError(null);
                }
            }
            catch (e) {
                if (alive)
                    setError(e);
            }
            finally {
                if (alive)
                    timer = setTimeout(load, 30000);
            }
        }
        void load();
        return () => { alive = false; clearTimeout(timer); };
    }, [refresh]);
    return h("section", { class: "music-panel" },
        h("div", { class: "admin-section-heading" },
            h("h2", null, "Kubernetes"),
            h("button", { class: "ghost", onClick: () => setRefresh(n => n + 1) }, t("kube.refresh"))),
        h(ErrorLine, { error: error }),
        error && data && h("p", { class: "error" }, t("kube.last")),
        !data && !error && h("p", null, t("kube.check")),
        data && (!data.enabled ? h("p", { class: "muted" }, t("kube.off")) : h(Fragment, null,
            h("p", { class: "muted" },
                "Namespace: ",
                data.namespace,
                " \u00B7 ",
                new Date(data.at).toLocaleTimeString(locale),
                " \u00B7 ",
                t("kube.readOnly")),
            data.errors.map(e => h("p", { class: "error" }, e)),
            data.truncated && h("p", { class: "note" }, t("kube.limit")),
            h("p", { class: "note" }, t("kube.scope")),
            h("h3", null, t("kube.deployments")),
            h("p", { class: "muted" }, t("kube.updatedHint")),
            data.deployments.length ? data.deployments.map(d => h("p", { key: d.name },
                h("strong", null, d.name),
                " \u00B7 ",
                t("kube.replicas", { ready: d.ready, desired: d.desired, updated: d.updated }))) : h("p", { class: "muted" }, t("kube.noDeployments")),
            h(Pods, { pods: data.pods }),
            h("h3", null, t("kube.events")),
            data.events.length ? h("ul", { class: "plain-list" }, data.events.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30).map(e => h("li", null,
                h("strong", null,
                    e.type,
                    " \u00B7 ",
                    e.reason),
                h("p", null,
                    e.object,
                    " \u00B7 ",
                    t("kube.count", { count: Math.max(1, e.count) }),
                    e.at && " · " + new Date(e.at).toLocaleString(locale))))) : h("p", { class: "muted" }, t("kube.noEvents")))));
}
