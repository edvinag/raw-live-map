# raw-live-map

Live map web app for RawCat, served by a small Node.js server.

The server hosts the static map UI and provides API routes that read runtime configuration from environment variables. This keeps service URLs and optional authorization headers on the server side while the browser uses same-origin `/api/...` routes.

## App Routes

- `/`: map UI.
- `/api/config`: browser map configuration.
- `/api/boat/all`: boat data proxy.
- `/api/route`: route read/update proxy.
- `/api/rudder`: rudder setting proxy.
- `/api/auto-route`: auto-route proxy.
- `/api/danger-ahead`: marine danger-ahead proxy.

## Local Development

Create a `.env` file with the required values, then start the server:

```powershell
npm start
```

The app listens on `http://localhost:3000` unless `PORT` is set.

The Danger API checkbox asks `/api/danger-ahead` for hazard geometry and draws the returned `hazards`. Area hazards are shown as outline lines and point hazards are shown as points. The expandable settings panel lets users adjust danger API parameters and optionally show the API's `dangerArea` polygon.

## Environment Variables

Required:

- `BOAT_DATA_URL`: base URL for the boat data server.
- `AUTO_ROUTE_URL`: URL for the auto-route service.
- `MARINE_ROUTE_API_URL`: base URL for the marine route/danger API.
- `MAPBOX_ACCESS_TOKEN`: Mapbox public browser token.
- `STYLE_URL`: map style JSON URL.

Optional:

- `BOAT_DATA_AUTHORIZATION`: full authorization header for boat data requests.
- `AUTO_ROUTE_AUTHORIZATION`: full authorization header for auto-route requests.
- `MARINE_ROUTE_API_AUTHORIZATION`: full authorization header for marine route API requests.

## Render

This repo includes `render.yaml` for a Node web service. Add the required environment variables in Render when creating the service.
