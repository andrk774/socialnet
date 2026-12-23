import {entrySource} from "./entry-source.js";
import {post} from "./api.js";
// Best effort only. Server deduplicates per user/event/hour; no URLs, content,
// device identifiers or arbitrary event payloads are collected.
export function productEvent(event:"session"|"store_view"|"buy_click") {
 void post("/product-events",{event,source:event==="session"?entrySource():undefined}).catch(()=>{});
}
