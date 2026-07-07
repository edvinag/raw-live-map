(() => {
    const IDS = {
        source: 'danger-hazards-source',
        lineLayer: 'danger-hazards-line-layer',
        pointLayer: 'danger-hazards-point-layer'
    };

    const emptyFeatureCollection = () => ({
        type: 'FeatureCollection',
        features: []
    });

    const ensureSource = (map, id, data) => {
        if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data });
    };

    const ensureLayer = (map, layer) => {
        if (!map.getLayer(layer.id)) map.addLayer(layer);
    };

    const setData = (map, id, data) => {
        const src = map.getSource(id);
        if (src && src.setData) src.setData(data);
    };

    const finiteNumber = (value) => {
        if (value === null || value === undefined || value === '') return null;
        const number = Number(value);
        return Number.isFinite(number) ? number : null;
    };

    const normalizeDegrees = (value) => {
        const number = finiteNumber(value);
        if (number === null) return null;
        return ((number % 360) + 360) % 360;
    };

    const formatMeters = (value) => {
        const meters = finiteNumber(value);
        return meters === null ? null : `${Math.round(meters)} m`;
    };

    const formatType = (value) => {
        if (!value) return 'Danger';
        return String(value)
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
    };

    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));

    const compactProperties = (properties) => Object.fromEntries(
        Object.entries(properties).filter(([, value]) => value !== undefined && value !== null && value !== '')
    );

    const buildHazardLabel = (hazard) => {
        const type = formatType(hazard?.type);
        const distance = formatMeters(hazard?.distanceMeters);
        return distance ? `${type} ${distance}` : type;
    };

    const polygonToLines = (coordinates) => {
        const rings = Array.isArray(coordinates)
            ? coordinates.filter((ring) => Array.isArray(ring) && ring.length > 1)
            : [];

        if (!rings.length) return null;
        return rings.length === 1
            ? { type: 'LineString', coordinates: rings[0] }
            : { type: 'MultiLineString', coordinates: rings };
    };

    const multiPolygonToLines = (coordinates) => {
        const rings = Array.isArray(coordinates)
            ? coordinates.flatMap((polygon) => Array.isArray(polygon)
                ? polygon.filter((ring) => Array.isArray(ring) && ring.length > 1)
                : [])
            : [];

        if (!rings.length) return null;
        return rings.length === 1
            ? { type: 'LineString', coordinates: rings[0] }
            : { type: 'MultiLineString', coordinates: rings };
    };

    const displayGeometry = (geometry) => {
        if (!geometry || !geometry.type) return null;

        if (geometry.type === 'Polygon') {
            return polygonToLines(geometry.coordinates);
        }

        if (geometry.type === 'MultiPolygon') {
            return multiPolygonToLines(geometry.coordinates);
        }

        return geometry;
    };

    const asHazardFeature = (hazard, geometry, featureProperties, index) => {
        if (!geometry || !geometry.type) return null;
        const renderedGeometry = displayGeometry(geometry);
        if (!renderedGeometry) return null;

        const distanceMeters = finiteNumber(hazard?.distanceMeters);
        const bearingDegrees = normalizeDegrees(hazard?.bearingDegrees);
        const minDepthMeters = finiteNumber(hazard?.minDepthMeters);
        const maxDepthMeters = finiteNumber(hazard?.maxDepthMeters);

        return {
            type: 'Feature',
            geometry: renderedGeometry,
            properties: compactProperties({
                ...(featureProperties || {}),
                ...(hazard?.properties || {}),
                hazardIndex: index,
                hazardType: hazard?.type || featureProperties?.hazardType || 'danger',
                originalGeometryType: geometry.type,
                layer: hazard?.layer,
                distanceMeters,
                bearingDegrees,
                minDepthMeters,
                maxDepthMeters,
                label: buildHazardLabel(hazard)
            })
        };
    };

    const hazardToFeatures = (hazard, index) => {
        const geometry = hazard?.geometry;
        if (!geometry) return [];

        if (geometry.type === 'FeatureCollection') {
            return geometry.features
                .map((feature, featureIndex) => asHazardFeature(
                    hazard,
                    feature.geometry,
                    feature.properties,
                    `${index}-${featureIndex}`
                ))
                .filter(Boolean);
        }

        if (geometry.type === 'Feature') {
            const feature = asHazardFeature(hazard, geometry.geometry, geometry.properties, index);
            return feature ? [feature] : [];
        }

        if (geometry.type === 'GeometryCollection') {
            return geometry.geometries
                .map((item, geometryIndex) => asHazardFeature(hazard, item, {}, `${index}-${geometryIndex}`))
                .filter(Boolean);
        }

        const feature = asHazardFeature(hazard, geometry, {}, index);
        return feature ? [feature] : [];
    };

    const popupHtml = (properties) => {
        const bearingDegrees = finiteNumber(properties.bearingDegrees);
        const minDepthMeters = finiteNumber(properties.minDepthMeters);
        const maxDepthMeters = finiteNumber(properties.maxDepthMeters);
        const rows = [
            ['Type', formatType(properties.hazardType)],
            ['Layer', properties.layer],
            ['Distance', formatMeters(properties.distanceMeters)],
            ['Bearing', bearingDegrees !== null ? `${Math.round(bearingDegrees)} deg` : null],
            ['Depth', minDepthMeters !== null || maxDepthMeters !== null
                ? `${minDepthMeters ?? '?'}-${maxDepthMeters ?? '?'} m`
                : null]
        ].filter(([, value]) => value);

        const rowHtml = rows
            .map(([label, value]) => `<div><b>${escapeHtml(label)}:</b> ${escapeHtml(value)}</div>`)
            .join('');

        return `<div class="danger-popup"><strong>Danger</strong>${rowHtml}</div>`;
    };

    function DangerAheadControl(controller) {
        this._controller = controller;
        this._unsubscribe = null;
    }

    DangerAheadControl.prototype.onAdd = function () {
        const container = document.createElement('div');
        container.className = 'mapboxgl-ctrl danger-control';

        const label = document.createElement('label');
        label.className = 'danger-control__label';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = this._controller.isEnabled();

        const text = document.createElement('span');
        text.textContent = 'Danger API';

        const status = document.createElement('span');
        status.className = 'danger-control__status';

        label.appendChild(input);
        label.appendChild(text);
        container.appendChild(label);
        container.appendChild(status);

        input.addEventListener('change', () => {
            this._controller.setEnabled(input.checked);
        });

        this._unsubscribe = this._controller.subscribe((state) => {
            input.checked = state.enabled;
            container.dataset.state = state.mode;
            status.textContent = state.message;
        });

        this._controller.refreshStatus();
        this._container = container;
        return container;
    };

    DangerAheadControl.prototype.onRemove = function () {
        if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
        }

        if (this._container?.parentNode) {
            this._container.parentNode.removeChild(this._container);
        }

        this._container = null;
    };

    function initializeDangerAhead(map, options = {}) {
        const config = {
            checkIntervalMs: 2000,
            lookAheadMeters: 500,
            heartWidthMeters: 260,
            heartLobeBackMeters: 100,
            boatDraftMeters: 1.5,
            ...options
        };

        ensureSource(map, IDS.source, emptyFeatureCollection());

        ensureLayer(map, {
            id: IDS.lineLayer,
            type: 'line',
            source: IDS.source,
            filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
            paint: {
                'line-color': '#e11d2e',
                'line-width': 4,
                'line-opacity': 0.9
            }
        });

        ensureLayer(map, {
            id: IDS.pointLayer,
            type: 'circle',
            source: IDS.source,
            filter: ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false],
            paint: {
                'circle-radius': 8,
                'circle-color': '#e11d2e',
                'circle-stroke-color': '#ffffff',
                'circle-stroke-width': 2,
                'circle-opacity': 0.9
            }
        });

        let enabled = Boolean(dangerAhead);
        let destroyed = false;
        let inFlight = false;
        let lastBoatUpdate = null;
        let lastCheckedAt = 0;
        let requestVersion = 0;
        let state = {
            enabled,
            mode: enabled ? 'waiting' : 'off',
            message: enabled ? 'Waiting for GPS' : 'Off'
        };

        const subscribers = new Set();

        const notify = () => {
            subscribers.forEach((subscriber) => subscriber(state));
        };

        const setStatus = (mode, message) => {
            state = { enabled, mode, message };
            notify();
        };

        const clearHazards = () => {
            setData(map, IDS.source, emptyFeatureCollection());
        };

        const latestPayload = () => {
            const position = lastBoatUpdate?.position;
            const headingDegrees = finiteNumber(lastBoatUpdate?.headingDegrees);

            if (!position || finiteNumber(position.lon) === null || finiteNumber(position.lat) === null) {
                setStatus('waiting', 'Waiting for GPS');
                return null;
            }

            if (headingDegrees === null) {
                setStatus('waiting', 'Waiting for heading');
                return null;
            }

            return {
                position: {
                    lon: Number(position.lon),
                    lat: Number(position.lat)
                },
                headingDegrees: normalizeDegrees(headingDegrees),
                lookAheadMeters: config.lookAheadMeters,
                heartWidthMeters: config.heartWidthMeters,
                heartLobeBackMeters: config.heartLobeBackMeters,
                boatDraftMeters: config.boatDraftMeters,
                includeGeometry: true
            };
        };

        const renderHazards = (dangerResult) => {
            const hazards = Array.isArray(dangerResult?.hazards) ? dangerResult.hazards : [];
            const features = hazards.flatMap((hazard, index) => hazardToFeatures(hazard, index));

            setData(map, IDS.source, {
                type: 'FeatureCollection',
                features
            });

            const count = hazards.length;
            if (count > 0) {
                setStatus('danger', `${count} danger${count === 1 ? '' : 's'}`);
                return;
            }

            setStatus('ok', 'Clear');
        };

        const checkLatest = async (force = false) => {
            if (destroyed || !enabled || inFlight) return;

            const now = Date.now();
            if (!force && now - lastCheckedAt < config.checkIntervalMs) return;

            const payload = latestPayload();
            if (!payload) return;

            const currentRequest = ++requestVersion;
            inFlight = true;
            lastCheckedAt = now;
            setStatus('checking', 'Checking');

            try {
                const result = await fetchDangerAhead(payload);
                if (destroyed || !enabled || currentRequest !== requestVersion) return;
                renderHazards(result);
            } catch (error) {
                if (!destroyed && enabled && currentRequest === requestVersion) {
                    console.error('Danger ahead check failed:', error);
                    clearHazards();
                    setStatus('error', 'Error');
                }
            } finally {
                inFlight = false;
            }
        };

        const setEnabled = (value) => {
            enabled = Boolean(value);
            dangerAhead = enabled;
            setStoredBoolean('dangerAhead', enabled);
            requestVersion += 1;

            if (!enabled) {
                clearHazards();
                setStatus('off', 'Off');
                return;
            }

            setStatus('waiting', 'Waiting for GPS');
            checkLatest(true);
        };

        const onBoatUpdate = (event) => {
            lastBoatUpdate = event.detail || null;
            checkLatest(false);
        };

        const onHazardClick = (event) => {
            const feature = event.features?.[0];
            if (!feature) return;

            new mapboxgl.Popup({ closeButton: false, offset: 12 })
                .setLngLat(event.lngLat)
                .setHTML(popupHtml(feature.properties || {}))
                .addTo(map);
        };

        const setPointer = () => {
            map.getCanvas().style.cursor = 'pointer';
        };

        const clearPointer = () => {
            map.getCanvas().style.cursor = '';
        };

        const interactiveLayerIds = [IDS.lineLayer, IDS.pointLayer];
        interactiveLayerIds.forEach((layerId) => {
            map.on('click', layerId, onHazardClick);
            map.on('mouseenter', layerId, setPointer);
            map.on('mouseleave', layerId, clearPointer);
        });

        if (window.boatPosition) {
            lastBoatUpdate = {
                position: {
                    lon: window.boatPosition.longitude,
                    lat: window.boatPosition.latitude
                },
                headingDegrees: window.boatCourse
            };
        }

        window.addEventListener('boat:update', onBoatUpdate);

        const controller = {
            control: new DangerAheadControl({
                isEnabled: () => enabled,
                setEnabled,
                subscribe: (subscriber) => {
                    subscribers.add(subscriber);
                    subscriber(state);
                    return () => subscribers.delete(subscriber);
                },
                refreshStatus: notify
            }),
            setEnabled,
            destroy: () => {
                if (destroyed) return;
                destroyed = true;
                window.removeEventListener('boat:update', onBoatUpdate);
                subscribers.clear();

                interactiveLayerIds.forEach((layerId) => {
                    if (!map.getLayer(layerId)) return;
                    map.off('click', layerId, onHazardClick);
                    map.off('mouseenter', layerId, setPointer);
                    map.off('mouseleave', layerId, clearPointer);
                });

                if (map.getLayer(IDS.pointLayer)) map.removeLayer(IDS.pointLayer);
                if (map.getLayer(IDS.lineLayer)) map.removeLayer(IDS.lineLayer);
                if (map.getSource(IDS.source)) map.removeSource(IDS.source);
            }
        };

        if (enabled) {
            checkLatest(true);
        } else {
            clearHazards();
        }

        return controller;
    }

    window.initializeDangerAhead = initializeDangerAhead;
})();
