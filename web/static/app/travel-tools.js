const nickname = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();
const unique = (l) => new Set(l.map(nickname)).size === l.length;
const valid = (s, n = 64) => s.trim() !== "" && s.length <= n && !/[\r\n\u0000-\u001f;]/.test(s);
export const rub = (n) => (n / 100).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₽";
export function parseMoney(text) {
    const m = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(text.trim());
    return m ? Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0")) : 0;
}
export function costBody(c) {
    if (!valid(c.name, 120) || !valid(c.paid) || !c.people.length || !c.people.every(p => valid(p)) ||
        !unique(c.people) || c.people.length > 40 || !Number.isSafeInteger(c.amount) || c.amount < 1 || c.amount > 9999999999)
        throw Error("Проверьте сумму и имена. До 40 участников без повторов.");
    return ["Mango Travel · Расход", c.name.trim(), "Платил · " + c.paid.trim(), "Делят · " + c.people.map(p => p.trim()).join("; "), "Рубли · " + (c.amount / 100).toFixed(2)].join("\n");
}
export function stopBody(s) {
    if (!valid(s.name, 180) || !/^20\d\d-\d\d-\d\dT[0-2]\d:[0-5]\d$/.test(s.when) || !Number.isFinite(Date.parse(s.when + "Z")) || new Date(s.when + "Z").toISOString().slice(0, 16) !== s.when)
        throw Error("Укажите дату, время и описание этапа.");
    return ["Mango Travel · План", s.when.replace("T", " "), s.name.trim()].join("\n");
}
export function travelSummary(entries) {
    const balances = new Map(), names = new Map();
    const steps = [];
    let total = 0, count = 0;
    function add(s, n) {
        const k = nickname(s);
        if (!names.has(k))
            names.set(k, s);
        balances.set(k, (balances.get(k) || 0) + n);
    }
    for (const entry of entries) {
        if (entry.kind !== "proposal" || entry.state !== "approved" || !entry.body.startsWith("Mango Travel · "))
            continue;
        const lines = entry.body.split("\n");
        try {
            if (lines.length === 3) {
                const stop = { when: lines[1].replace(" ", "T"), name: lines[2] };
                if (stopBody(stop) === entry.body)
                    steps.push(stop);
            }
            if (lines.length !== 5)
                continue;
            const c = { name: lines[1], paid: lines[2].slice("Платил · ".length), people: lines[3].slice("Делят · ".length).split("; "), amount: parseMoney(lines[4].slice("Рубли · ".length)) };
            if (costBody(c) !== entry.body)
                continue;
            const n = c.people.length, share = Math.floor(c.amount / n), rem = c.amount % n;
            add(c.paid, c.amount);
            total += c.amount;
            count++;
            c.people.forEach((person, i) => add(person, -share - ((i + entry.id) % n < rem ? 1 : 0)));
        }
        catch {
            continue;
        }
    }
    const accounts = Array.from(balances, ([id, net]) => ({ name: names.get(id), net }));
    const debt = accounts.filter(x => x.net < 0).map(x => ({ ...x })), credit = accounts.filter(x => x.net > 0).map(x => ({ ...x }));
    const moves = [];
    let j = 0;
    for (const d of debt)
        while (d.net < 0 && j < credit.length) {
            const c = credit[j], n = Math.min(-d.net, c.net);
            moves.push({ from: d.name, to: c.name, amount: n });
            c.net -= n;
            d.net += n;
            if (!c.net)
                j++;
        }
    steps.sort((a, b) => a.when.localeCompare(b.when));
    return { total, count, steps, accounts, moves };
}
export function selectEvents(items, q, day, minSeats) {
    const terms = q.toLowerCase().replaceAll("ё", "е").trim().split(/\s+/).filter(Boolean);
    return items.filter(e => {
        const d = new Date(e.starts_at);
        const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
        const text = [e.title, e.description, e.place].join(" ").toLowerCase().replaceAll("ё", "е");
        return (!day || Number.isFinite(+local) && local.toISOString().slice(0, 10) === day)
            && (!minSeats || e.capacity === null || e.capacity - e.going_count >= minSeats)
            && terms.every(t => text.includes(t));
    });
}
export function bearing(a, b) {
    const r = Math.PI / 180, d = (b.lon - a.lon) * r;
    const y = Math.sin(d) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos(d);
    const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(d / 2) ** 2;
    const m = Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))));
    return { m, degrees: Math.round((Math.atan2(y, x) / r + 360) % 360) % 360 };
}
