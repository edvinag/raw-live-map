// config.js - Configuration and local UI state

const appConfig = {
    mapboxAccessToken: '',
    styleUrl: ''
};

const configReady = fetch('/api/config', { cache: 'no-store' })
    .then((response) => {
        if (!response.ok) {
            throw new Error(`Failed to load app config: ${response.status}`);
        }
        return response.json();
    })
    .then((config) => {
        appConfig.mapboxAccessToken = config.mapboxAccessToken || '';
        appConfig.styleUrl = config.styleUrl || '';
        return appConfig;
    });

function getStoredBoolean(key, defaultValue) {
    const storedValue = localStorage.getItem(key);
    if (storedValue === null) return defaultValue;
    return storedValue === 'true';
}

function setStoredBoolean(key, value) {
    localStorage.setItem(key, value.toString());
}

function getStoredInt(key, defaultValue) {
    const storedValue = localStorage.getItem(key);
    if (storedValue === null) return defaultValue;
    return parseInt(storedValue, 10);
}

function setStoredInt(key, value) {
    localStorage.setItem(key, value.toString());
}

function getStoredDouble(key, defaultValue) {
    const storedValue = localStorage.getItem(key);
    if (storedValue === null) return defaultValue;
    return parseFloat(storedValue);
}

function setStoredDouble(key, value) {
    localStorage.setItem(key, value.toString());
}

let autoRoute = getStoredBoolean('autoRoute', true);
let followBoat = getStoredBoolean('followBoat', false);
let followHeading = getStoredBoolean('followHeading', false);
let dangerAhead = getStoredBoolean('dangerAhead', false);
