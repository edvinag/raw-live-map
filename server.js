const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');

function loadLocalEnv(filePath) {
    if (!fs.existsSync(filePath)) return;

    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        const separatorIndex = trimmed.indexOf('=');
        if (separatorIndex === -1) continue;

        const key = trimmed.slice(0, separatorIndex).trim();
        let value = trimmed.slice(separatorIndex + 1).trim();

        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }

        if (key && process.env[key] === undefined) {
            process.env[key] = value;
        }
    }
}

loadLocalEnv(path.join(__dirname, '.env'));

const port = Number(process.env.PORT || 3000);
const publicDir = __dirname;

const mimeTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

function sendJson(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    res.end(payload);
}

function requiredEnv(name, res) {
    const value = process.env[name];
    if (!value) {
        sendJson(res, 500, { error: `Server is missing ${name}` });
        return null;
    }
    return value;
}

function appendPathToBase(base, routePath, query) {
    const url = new URL(base);

    if (routePath) {
        const basePath = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
        url.pathname = `${basePath}${routePath.replace(/^\/+/, '')}`.replace(/\/{2,}/g, '/');
    }

    if (query instanceof URLSearchParams) {
        for (const [key, value] of query) {
            if (value !== '') url.searchParams.set(key, value);
        }
    } else if (query) {
        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined && value !== null && value !== '') {
                url.searchParams.set(key, value);
            }
        }
    }

    return url;
}

function authorizationHeader(...names) {
    for (const name of names) {
        const value = process.env[name];
        if (value) return { Authorization: value };
    }
    return {};
}

async function readJsonBody(req) {
    const chunks = [];
    let size = 0;

    for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) {
            throw new Error('Request body is too large');
        }
        chunks.push(chunk);
    }

    const raw = Buffer.concat(chunks).toString('utf8');
    return raw ? JSON.parse(raw) : null;
}

async function proxyJson(res, envName, routePath, options = {}) {
    const base = requiredEnv(envName, res);
    if (!base) return;

    const upstreamUrl = appendPathToBase(base, routePath, options.query);
    const headers = {
        Accept: 'application/json',
        ...authorizationHeader(`${envName}_AUTHORIZATION`, `${envName.replace(/_URL$/, '')}_AUTHORIZATION`)
    };

    if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    try {
        const upstream = await fetch(upstreamUrl, {
            method: options.method || 'GET',
            headers,
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined
        });

        const body = await upstream.text();
        res.writeHead(upstream.status, {
            'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        });
        res.end(body);
    } catch (error) {
        console.error(`Failed to reach ${envName}:`, error);
        sendJson(res, 502, { error: `Failed to reach ${envName}` });
    }
}

function serveStatic(req, res, requestUrl) {
    const requestedPath = requestUrl.pathname === '/' ? '/index.html' : requestUrl.pathname;
    const decodedPath = decodeURIComponent(requestedPath);
    const filePath = path.normalize(path.join(publicDir, decodedPath));

    if (!filePath.startsWith(publicDir + path.sep) && filePath !== publicDir) {
        sendJson(res, 403, { error: 'Forbidden' });
        return;
    }

    fs.stat(filePath, (statError, stats) => {
        if (statError || !stats.isFile()) {
            if (path.extname(filePath)) {
                sendJson(res, 404, { error: 'Not found' });
                return;
            }

            res.writeHead(200, {
                'Content-Type': 'text/html; charset=utf-8'
            });
            fs.createReadStream(path.join(publicDir, 'index.html')).pipe(res);
            return;
        }

        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
            'Content-Type': mimeTypes[ext] || 'application/octet-stream'
        });
        fs.createReadStream(filePath).pipe(res);
    });
}

async function handleApi(req, res, requestUrl) {
    const method = req.method || 'GET';
    const pathname = requestUrl.pathname;

    if (method === 'GET' && pathname === '/api/config') {
        const styleUrl = requiredEnv('STYLE_URL', res);
        if (!styleUrl) return true;

        sendJson(res, 200, {
            mapboxAccessToken: process.env.MAPBOX_ACCESS_TOKEN || '',
            styleUrl
        });
        return true;
    }

    if (method === 'GET' && pathname === '/api/boat/all') {
        await proxyJson(res, 'BOAT_DATA_URL', 'all');
        return true;
    }

    if (method === 'GET' && pathname === '/api/route') {
        await proxyJson(res, 'BOAT_DATA_URL', 'route', {
            query: {
                goalIndex: requestUrl.searchParams.get('goalIndex')
            }
        });
        return true;
    }

    if (method === 'POST' && pathname === '/api/route') {
        try {
            const body = await readJsonBody(req);
            await proxyJson(res, 'BOAT_DATA_URL', 'route', {
                method: 'POST',
                query: {
                    keepIndex: requestUrl.searchParams.get('keepIndex'),
                    goalIndex: requestUrl.searchParams.get('goalIndex')
                },
                body
            });
        } catch (error) {
            sendJson(res, 400, { error: error.message });
        }
        return true;
    }

    if (method === 'GET' && pathname === '/api/rudder') {
        await proxyJson(res, 'BOAT_DATA_URL', 'rudder', {
            query: {
                darkMode: requestUrl.searchParams.get('darkMode')
            }
        });
        return true;
    }

    if (method === 'GET' && pathname === '/api/auto-route') {
        await proxyJson(res, 'AUTO_ROUTE_URL', '', {
            query: requestUrl.searchParams
        });
        return true;
    }

    if (method === 'POST' && pathname === '/api/danger-ahead') {
        try {
            const body = await readJsonBody(req);
            await proxyJson(res, 'MARINE_ROUTE_API_URL', 'api/danger-ahead', {
                method: 'POST',
                body
            });
        } catch (error) {
            sendJson(res, 400, { error: error.message });
        }
        return true;
    }

    if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'Not found' });
        return true;
    }

    return false;
}

const server = http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (await handleApi(req, res, requestUrl)) {
        return;
    }

    serveStatic(req, res, requestUrl);
});

server.listen(port, () => {
    console.log(`Rawwebserver listening on ${port}`);
});
