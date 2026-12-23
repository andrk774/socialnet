import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
// The entry and composer can be remounted while the chat draft is loading.
// Let the small status read finish. Only a mounted component may use it.
export function useAITextAvailable() {
    const [enabled, setEnabled] = useState(false);
    useEffect(() => {
        let active = true;
        function refresh() {
            void get("/ai/status").then(status => { if (active)
                setEnabled(status.text === true); }, () => { if (active)
                setEnabled(false); });
        }
        if (navigator.onLine)
            refresh();
        window.addEventListener("online", refresh);
        return () => {
            active = false;
            window.removeEventListener("online", refresh);
        };
    }, []);
    return enabled;
}
