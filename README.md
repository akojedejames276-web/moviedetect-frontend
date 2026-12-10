# MovieDetect frontend

GML Prod1

The browser UI and installable PWA live here. A small Node HTTP server proxies /api/* to the backend on the same origin as the website. Session cookies, upload bytes, and Monnify webhook signatures pass through this proxy.

## Run locally

Use Node.js 24. Start the backend on port 4100, then run npm start in this repository. The frontend defaults to port 3000. Copy .env.example to .env to override settings.

## Deploy on Render

1. Deploy the backend first and note its origin.
2. Create a Node 24 web service from this repository, using npm start. Set the health check path to /healthz.
3. Set BACKEND_URL to the backend origin, ideally through a private service connection. Put the same MOVIEDETECT_PROXY_TOKEN in both service environments.
4. Set PUBLIC_ORIGIN to the frontend HTTPS origin if the host does not provide RENDER_EXTERNAL_URL. Configure the backend MOVIEDETECT_BASE_URL to the same frontend origin.
5. Verify the final URL in a normal browser tab for PWA installation. Test sign-in, playback rights, and billing through this URL before enabling live payments.

TRUSTED_REGION_HEADER is optional and must refer to a country header that the trusted ingress injects and overwrites. The frontend relays it as x-moviedetect-region. Never trust a country header supplied by the browser.

The service worker caches the public shell, catalog and visual index. Auth, billing, viewer data and stream requests are excluded. The offline matcher module is served through the backend API so both repositories use the same search rules.

Artwork comes from the reference project, TMDB, TVmaze, and Internet Archive. Confirm commercial usage rights before a public launch. The Big Buck Bunny excerpt is © Blender Foundation under CC BY 3.0. The included HLS player carries its upstream license.

The Render Blueprint starts the web service on a free plan. The backend Blueprint must be deployed and healthy before this service can pass its health check.
