// Chromium may start a final read from the old document after goto() begins,
// then cancel it before the next document commits. Track document lifetimes,
// rather than treating every request started during goto() as a new-page read.
export function trackNavigationAborts(page) {
  let document = 0;
  let leaving = false;
  const documents = new WeakMap();
  for (const method of ['goto', 'reload']) {
    const navigate = page[method].bind(page);
    page[method] = async (...args) => {
      leaving = true;
      try { return await navigate(...args); }
      finally { leaving = false; }
    };
  }
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) leaving = true;
    documents.set(request, document);
  });
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame() && leaving) {
      document++;
      leaving = false;
    }
  });
  return request => request.method() === 'GET' &&
    request.failure()?.errorText === 'net::ERR_ABORTED' &&
    documents.has(request) && (documents.get(request) < document || leaving);
}
