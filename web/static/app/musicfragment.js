export function musicFragment(params, length) {
    const read = (name) => {
        const values = params.getAll(name);
        return values.length === 1 && /^\d{1,5}$/.test(values[0]) ? Number(values[0]) : -1;
    };
    const start = read("start"), end = read("end");
    return start >= 0 && start < end && end <= length && end - start <= 90 ? { start, end } : null;
}
