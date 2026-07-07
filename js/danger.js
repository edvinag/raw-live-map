(() => {
    const IDS = {
        hazardSource: 'danger-hazards-source',
        hazardLineLayer: 'danger-hazards-line-layer',
        hazardPointLayer: 'danger-hazards-point-layer',
        areaSource: 'danger-area-source',
        areaFillLayer: 'danger-area-fill-layer',
        areaLineLayer: 'danger-area-line-layer'
    };

    const DEFAULT_DANGER_SETTINGS = {
        lookAheadMeters: 500,
        heartWidthMeters: 260,
        heartLobeBackMeters: 100,
        boatDraftMeters: 1.5,
        dataset: '',
        zoom: 13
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

    const clampNumber = (value, fallback, min, max) => {
        const number = finiteNumber(value);
        if (number === null) return fallback;
        return Math.min(max, Math.max(min, number));
    };

    const storedNumber = (key, fallback, min, max) => {
        const value = localStorage.getItem(key);
        return clampNumber(value, fallback, min, max);
    };

    const storedText = (key, fallback = '') => {
        const value = localStorage.getItem(key);
        return value === null ? fallback : value;
    };

    const readDangerSettings = () => ({
        lookAheadMeters: storedNumber('dangerLookAheadMeters', DEFAULT_DANGER_SETTINGS.lookAheadMeters, 1, 10000),
        heartWidthMeters: storedNumber('dangerHeartWidthMeters', DEFAULT_DANGER_SETTINGS.heartWidthMeters, 1, 10000),
        heartLobeBackMeters: storedNumber('dangerHeartLobeBackMeters', DEFAULT_DANGER_SETTINGS.heartLobeBackMeters, 0, 10000),
        boatDraftMeters: storedNumber('dangerBoatDraftMeters', DEFAULT_DANGER_SETTINGS.boatDraftMeters, 0, 100),
        dataset: storedText('dangerDataset', DEFAULT_DANGER_SETTINGS.dataset).trim(),
        zoom: Math.round(storedNumber('dangerZoom', DEFAULT_DANGER_SETTINGS.zoom, 0, 22))
    });

    const sanitizeDangerSettings = (settings) => ({
        lookAheadMeters: clampNumber(settings?.lookAheadMeters, DEFAULT_DANGER_SETTINGS.lookAheadMeters, 1, 10000),
        heartWidthMeters: clampNumber(settings?.heartWidthMeters, DEFAULT_DANGER_SETTINGS.heartWidthMeters, 1, 10000),
        heartLobeBackMeters: clampNumber(settings?.heartLobeBackMeters, DEFAULT_DANGER_SETTINGS.heartLobeBackMeters, 0, 10000),
        boatDraftMeters: clampNumber(settings?.boatDraftMeters, DEFAULT_DANGER_SETTINGS.boatDraftMeters, 0, 100),
        dataset: String(settings?.dataset ?? DEFAULT_DANGER_SETTINGS.dataset).trim(),
        zoom: Math.round(clampNumber(settings?.zoom, DEFAULT_DANGER_SETTINGS.zoom, 0, 22))
    });

    const persistDangerSettings = (settings) => {
        setStoredDouble('dangerLookAheadMeters', settings.lookAheadMeters);
        setStoredDouble('dangerHeartWidthMeters', settings.heartWidthMeters);
        setStoredDouble('dangerHeartLobeBackMeters', settings.heartLobeBackMeters);
        setStoredDouble('dangerBoatDraftMeters', settings.boatDraftMeters);
        setStoredInt('dangerZoom', settings.zoom);
        localStorage.setItem('dangerDataset', settings.dataset);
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

    const asAreaFeature = (geometry, properties = {}) => {
        if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) return null;

        return {
            type: 'Feature',
            geometry,
            properties: {
                ...properties,
                kind: 'dangerArea'
            }
        };
    };

    const dangerAreaToFeatureCollection = (dangerArea, showDangerArea) => {
        if (!showDangerArea || !dangerArea) return emptyFeatureCollection();

        if (dangerArea.type === 'FeatureCollection') {
            const features = Array.isArray(dangerArea.features) ? dangerArea.features : [];
            return {
                type: 'FeatureCollection',
                features: features
                    .map((feature) => asAreaFeature(feature?.geometry, feature?.properties))
                    .filter(Boolean)
            };
        }

        if (dangerArea.type === 'Feature') {
            const feature = asAreaFeature(dangerArea.geometry, dangerArea.properties);
            return {
                type: 'FeatureCollection',
                features: feature ? [feature] : []
            };
        }

        if (dangerArea.type === 'GeometryCollection') {
            const geometries = Array.isArray(dangerArea.geometries) ? dangerArea.geometries : [];
            return {
                type: 'FeatureCollection',
                features: geometries
                    .map((geometry) => asAreaFeature(geometry))
                    .filter(Boolean)
            };
        }

        const feature = asAreaFeature(dangerArea);
        return {
            type: 'FeatureCollection',
            features: feature ? [feature] : []
        };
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

        ['click', 'dblclick', 'mousedown', 'touchstart', 'wheel'].forEach((eventName) => {
            container.addEventListener(eventName, (event) => event.stopPropagation());
        });

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = this._controller.isEnabled();

        const label = document.createElement('label');
        label.className = 'danger-control__label';

        const text = document.createElement('span');
        text.textContent = 'Danger API';

        const status = document.createElement('span');
        status.className = 'danger-control__status';

        label.appendChild(input);
        label.appendChild(text);
        container.appendChild(label);
        container.appendChild(status);

        const details = document.createElement('details');
        details.className = 'danger-control__settings';

        const summary = document.createElement('summary');
        summary.textContent = 'Settings';
        details.appendChild(summary);

        const areaLabel = document.createElement('label');
        areaLabel.className = 'danger-control__row danger-control__checkbox-row';

        const areaInput = document.createElement('input');
        areaInput.type = 'checkbox';

        const areaText = document.createElement('span');
        areaText.textContent = 'Show danger area';

        areaLabel.appendChild(areaInput);
        areaLabel.appendChild(areaText);
        details.appendChild(areaLabel);

        const fieldSpecs = [
            { key: 'lookAheadMeters', label: 'Look ahead', type: 'number', min: '1', max: '10000', step: '10' },
            { key: 'heartWidthMeters', label: 'Width', type: 'number', min: '1', max: '10000', step: '10' },
            { key: 'heartLobeBackMeters', label: 'Lobe back', type: 'number', min: '0', max: '10000', step: '10' },
            { key: 'boatDraftMeters', label: 'Draft', type: 'number', min: '0', max: '100', step: '0.1' },
            { key: 'dataset', label: 'Dataset', type: 'text' },
            { key: 'zoom', label: 'Zoom', type: 'number', min: '0', max: '22', step: '1' }
        ];

        const fields = {};
        fieldSpecs.forEach((spec) => {
            const row = document.createElement('label');
            row.className = 'danger-control__row';

            const rowText = document.createElement('span');
            rowText.textContent = spec.label;

            const field = document.createElement('input');
            field.type = spec.type;
            field.dataset.setting = spec.key;
            if (spec.min !== undefined) field.min = spec.min;
            if (spec.max !== undefined) field.max = spec.max;
            if (spec.step !== undefined) field.step = spec.step;

            fields[spec.key] = field;
            row.appendChild(rowText);
            row.appendChild(field);
            details.appendChild(row);
        });

        container.appendChild(details);

        const collectSettings = () => Object.fromEntries(
            Object.entries(fields).map(([key, field]) => [key, field.value])
        );

        input.addEventListener('change', () => {
            this._controller.setEnabled(input.checked);
        });

        areaInput.addEventListener('change', () => {
            this._controller.setShowDangerArea(areaInput.checked);
        });

        Object.values(fields).forEach((field) => {
            field.addEventListener('change', () => {
                this._controller.setSettings(collectSettings());
            });
        });

        this._unsubscribe = this._controller.subscribe((state) => {
            input.checked = state.enabled;
            areaInput.checked = state.showDangerArea;
            container.dataset.state = state.mode;
            status.textContent = state.message;

            Object.entries(fields).forEach(([key, field]) => {
                if (document.activeElement !== field) {
                    field.value = state.settings[key] ?? '';
                }
            });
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
            checkIntervalMs: clampNumber(options.checkIntervalMs, 2000, 250, 60000)
        };

        const optionSettings = Object.fromEntries(
            Object.keys(DEFAULT_DANGER_SETTINGS)
                .filter((key) => options[key] !== undefined)
                .map((key) => [key, options[key]])
        );

        let settings = sanitizeDangerSettings({
            ...readDangerSettings(),
            ...optionSettings
        });

        ensureSource(map, IDS.areaSource, emptyFeatureCollection());

        ensureLayer(map, {
            id: IDS.areaFillLayer,
            type: 'fill',
            source: IDS.areaSource,
            filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
            paint: {
                'fill-color': '#f59e0b',
                'fill-opacity': 0.16
            }
        });

        ensureLayer(map, {
            id: IDS.areaLineLayer,
            type: 'line',
            source: IDS.areaSource,
            filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
            paint: {
                'line-color': '#f59e0b',
                'line-width': 2,
                'line-opacity': 0.85,
                'line-dasharray': [2, 2]
            }
        });

        ensureSource(map, IDS.hazardSource, emptyFeatureCollection());

        ensureLayer(map, {
            id: IDS.hazardLineLayer,
            type: 'line',
            source: IDS.hazardSource,
            filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
            paint: {
                'line-color': '#e11d2e',
                'line-width': 4,
                'line-opacity': 0.9
            }
        });

        ensureLayer(map, {
            id: IDS.hazardPointLayer,
            type: 'circle',
            source: IDS.hazardSource,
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
        let showDangerArea = getStoredBoolean('dangerAreaVisible', false);
        let destroyed = false;
        let inFlight = false;
        let lastBoatUpdate = null;
        let lastDangerResult = null;
        let lastCheckedAt = 0;
        let requestVersion = 0;
        let state = {
            enabled,
            showDangerArea,
            settings: { ...settings },
            mode: enabled ? 'waiting' : 'off',
            message: enabled ? 'Waiting for GPS' : 'Off'
        };

        const subscribers = new Set();

        const notify = () => {
            subscribers.forEach((subscriber) => subscriber(state));
        };

        const publishState = (patch = {}) => {
            state = {
                ...state,
                enabled,
                showDangerArea,
                settings: { ...settings },
                ...patch
            };
            notify();
        };

        const setStatus = (mode, message) => {
            publishState({ mode, message });
        };

        const clearHazards = () => {
            setData(map, IDS.hazardSource, emptyFeatureCollection());
        };

        const renderDangerArea = () => {
            setData(
                map,
                IDS.areaSource,
                dangerAreaToFeatureCollection(lastDangerResult?.dangerArea, showDangerArea && enabled)
            );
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

            const payload = {
                position: {
                    lon: Number(position.lon),
                    lat: Number(position.lat)
                },
                headingDegrees: normalizeDegrees(headingDegrees),
                lookAheadMeters: settings.lookAheadMeters,
                heartWidthMeters: settings.heartWidthMeters,
                heartLobeBackMeters: settings.heartLobeBackMeters,
                boatDraftMeters: settings.boatDraftMeters,
                zoom: settings.zoom,
                includeGeometry: true
            };

            if (settings.dataset) {
                payload.dataset = settings.dataset;
            }

            return payload;
        };

        const renderHazards = (dangerResult) => {
            lastDangerResult = dangerResult;
            const hazards = Array.isArray(dangerResult?.hazards) ? dangerResult.hazards : [];
            const features = hazards.flatMap((hazard, index) => hazardToFeatures(hazard, index));

            setData(map, IDS.hazardSource, {
                type: 'FeatureCollection',
                features
            });
            renderDangerArea();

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
                    lastDangerResult = null;
                    clearHazards();
                    renderDangerArea();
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
                renderDangerArea();
                setStatus('off', 'Off');
                return;
            }

            setStatus('waiting', 'Waiting for GPS');
            checkLatest(true);
        };

        const setShowDangerArea = (value) => {
            showDangerArea = Boolean(value);
            setStoredBoolean('dangerAreaVisible', showDangerArea);
            renderDangerArea();
            publishState();

            if (enabled && showDangerArea && !lastDangerResult) {
                checkLatest(true);
            }
        };

        const setSettings = (nextSettings) => {
            settings = sanitizeDangerSettings({
                ...settings,
                ...nextSettings
            });
            persistDangerSettings(settings);
            lastCheckedAt = 0;
            requestVersion += 1;
            publishState();

            if (enabled) {
                checkLatest(true);
            }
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

        const interactiveLayerIds = [IDS.hazardLineLayer, IDS.hazardPointLayer];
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
                setSettings,
                setShowDangerArea,
                subscribe: (subscriber) => {
                    subscribers.add(subscriber);
                    subscriber(state);
                    return () => subscribers.delete(subscriber);
                },
                refreshStatus: notify
            }),
            setEnabled,
            setSettings,
            setShowDangerArea,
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

                if (map.getLayer(IDS.hazardPointLayer)) map.removeLayer(IDS.hazardPointLayer);
                if (map.getLayer(IDS.hazardLineLayer)) map.removeLayer(IDS.hazardLineLayer);
                if (map.getLayer(IDS.areaLineLayer)) map.removeLayer(IDS.areaLineLayer);
                if (map.getLayer(IDS.areaFillLayer)) map.removeLayer(IDS.areaFillLayer);
                if (map.getSource(IDS.hazardSource)) map.removeSource(IDS.hazardSource);
                if (map.getSource(IDS.areaSource)) map.removeSource(IDS.areaSource);
            }
        };

        if (enabled) {
            checkLatest(true);
        } else {
            clearHazards();
            renderDangerArea();
        }

        return controller;
    }

    window.initializeDangerAhead = initializeDangerAhead;
})();
