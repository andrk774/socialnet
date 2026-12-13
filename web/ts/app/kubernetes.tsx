import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, withSessionDeadline } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { ErrorLine } from "./ui.js";

interface Pod {
 name: string; phase: string; node: string; ready: number;
 containers: number; restarts: number; reasons: string[];
}
interface Cluster {
 enabled: boolean; namespace: string; at: string; errors: string[]; truncated: boolean;
 pods: Pod[];
 deployments: {name:string; desired:number; ready:number; updated:number}[];
 events: {type:string; reason:string; object:string; count:number; at:string}[];
}

function phaseName(phase: string) {
 const key = "kube." + (phase || "Unknown");
 const label = t(key);
 return label === key ? phase : label;
}

const evicted = (p: Pod) => p.phase === "Failed" && p.reasons.includes("Evicted");
const archived = (p: Pod) => p.phase === "Succeeded" || evicted(p);
const diskPressure = (p: Pod) => p.reasons.includes("DiskPressure");

function PodTable({pods}: {pods: Pod[]}) {
 return <div class="admin-table-scroll"><table class="tx">
  <thead><tr>
   <th>{t("kube.name")}</th><th>{t("kube.phase")}</th><th>{t("kube.ready")}</th>
   <th>{t("kube.restarts")}</th><th>{t("kube.node")}</th>
  </tr></thead>
  <tbody>{pods.map(p => <tr key={p.name}>
   <td>{p.name}</td>
   <td><span>{evicted(p) ? t("kube.evicted") : phaseName(p.phase)}</span>
    {p.reasons.length > 0 && <div class={archived(p) ? "muted" : "error"}><small>{[...new Set(p.reasons)].join(", ")}</small></div>}
   </td>
   <td>{p.ready} / {p.containers}</td><td>{p.restarts}</td><td>{p.node || t("kube.unassigned")}</td>
  </tr>)}</tbody>
 </table></div>;
}

function Pods({pods}: {pods: Pod[]}) {
 // A past eviction describes one pod. Namespace data does not include live node conditions.
 const current = pods.filter(p => !archived(p));
 const history = pods.filter(archived);
 const evictions = history.filter(evicted);
 const diskEvictions = evictions.filter(diskPressure).length;
 return <>
  <h3>{t("kube.pods")}</h3>
  {current.some(diskPressure) && <p class="error" role="status">{t("kube.diskWarning")}</p>}
  {current.length ? <PodTable pods={current}/> : <p class="muted">{t("kube.empty")}</p>}
  {history.length > 0 && <details>
   <summary>{t("kube.history", {completed:history.length - evictions.length, evicted:evictions.length})}</summary>
   {diskEvictions > 0 && <p class="muted">{t("kube.diskHistory", {count:diskEvictions})}</p>}
   <PodTable pods={history}/>
  </details>}
 </>;
}

export function KubernetesPanel() {
 const [data,setData] = useState<Cluster>(), [error,setError] = useState<unknown>(null), [refresh,setRefresh] = useState(0);
 const locale = useLocale();
 useEffect(() => {
  let alive = true;
  let timer: ReturnType<typeof setTimeout>;
  async function load() {
   try {
    const d = await withSessionDeadline(signal => get<Cluster>("/admin/kubernetes",signal));
    if (alive) { setData(d); setError(null); }
   } catch (e) { if (alive) setError(e); }
   finally { if (alive) timer = setTimeout(load,30000); }
  }
  void load();
  return () => { alive = false; clearTimeout(timer); };
 }, [refresh]);
 return <section class="music-panel">
  <div class="admin-section-heading"><h2>Kubernetes</h2>
   <button class="ghost" onClick={() => setRefresh(n => n+1)}>{t("kube.refresh")}</button>
  </div>
  <ErrorLine error={error}/>
  {error && data && <p class="error">{t("kube.last")}</p>}
  {!data && !error && <p>{t("kube.check")}</p>}
  {data && (!data.enabled ? <p class="muted">{t("kube.off")}</p> : <>
   <p class="muted">Namespace: {data.namespace} · {new Date(data.at).toLocaleTimeString(locale)} · {t("kube.readOnly")}</p>
   {data.errors.map(e => <p class="error">{e}</p>)}
   {data.truncated && <p class="note">{t("kube.limit")}</p>}
   <p class="note">{t("kube.scope")}</p>
   <h3>{t("kube.deployments")}</h3>
   <p class="muted">{t("kube.updatedHint")}</p>
   {data.deployments.length ? data.deployments.map(d => <p key={d.name}>
    <strong>{d.name}</strong> · {t("kube.replicas", {ready:d.ready, desired:d.desired, updated:d.updated})}
   </p>) : <p class="muted">{t("kube.noDeployments")}</p>}
   <Pods pods={data.pods}/>
   <h3>{t("kube.events")}</h3>
   {data.events.length ? <ul class="plain-list">{data.events.slice().sort((a,b) => b.at.localeCompare(a.at)).slice(0,30).map(e =>
    <li><strong>{e.type} · {e.reason}</strong>
     <p>{e.object} · {t("kube.count", {count:Math.max(1,e.count)})}{e.at && " · " + new Date(e.at).toLocaleString(locale)}</p>
    </li>)}</ul> : <p class="muted">{t("kube.noEvents")}</p>}
  </>)}
 </section>;
}
