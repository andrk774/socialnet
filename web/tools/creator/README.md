# Creator modules

From this directory, run `npm ci --ignore-scripts` and `npm run build` to regenerate the local modules, notices, declarations and browser loader. Use Node 22+. Commit the current hashed files with the loader. Older hashes can be retired after the previous client expires. Then run `make web` from the repository root. The normal web build uses the checked-in modules and needs no additional packages.

The small menu and list helpers ship with the app. The waveform, photo compositor and MP4 exporter load as separate ESM files from the same origin. Deploy `static/vendor/creator` alongside the app with a JavaScript MIME type for `.js`. The license file records exact upstream source archives, including unmodified Mediabunny under MPL 2.0.
