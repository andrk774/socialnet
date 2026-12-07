import { completeProviderLogin } from "./api.js";

// Never infer a successful sign-in from a URL flag or from visiting the login
// form. The server serves this document only after checking state, PKCE and ID
// token, and issuing the new refresh cookie. Remove the callback from history.
completeProviderLogin();
window.location.replace("/");
