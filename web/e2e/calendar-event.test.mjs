import {readFile} from "node:fs/promises";
import {test} from "node:test";
import assert from "node:assert/strict";

const source=await readFile(new URL("../static/app/calendar-event.js",import.meta.url),"utf8");
const {calendarEvent}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));

test("booking export uses UTC and excludes notes and participant names",()=>{
 const event=calendarEvent({id:3,title:"Встреча",starts_at:"2026-12-15T17:30:00+05:00",ends_at:"2026-12-15T18:00:00+05:00",note:"private",guest_name:"private"},"example.org");
 assert.match(event,/UID:booking-3@example\.org\r\n/);
 assert.match(event,/DTSTART:20261215T123000Z\r\nDTEND:20261215T130000Z/);
 assert.ok(event.endsWith("END:VCALENDAR\r\n"));
 assert.ok(!event.includes("private"));
});
test("folds multilingual summaries without splitting characters or accepting extra fields",()=>{
 const title="Обсуждение 💚 ".repeat(10);
 const event=calendarEvent({id:1,title:title+";x,y\\z\r\nATTENDEE:abc",starts_at:"2026-12-15",ends_at:"2026-12-16"},"example.org");
 for(const line of event.split("\r\n")) assert.ok(Buffer.byteLength(line)<=75);
 const raw=event.replace(/\r\n /g,"");
 assert.ok(raw.includes("SUMMARY:"+title+"\\;x\\,y\\\\z\\nATTENDEE:abc\r\n"));
 assert.ok(!raw.includes("\r\nATTENDEE"));
});
