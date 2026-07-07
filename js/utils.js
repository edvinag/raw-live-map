// utils.js - Helper functions for fetching and pushing data

async function fetchJson(url, options = {}) {
    const response = await fetch(url, { cache: 'no-store', ...options });
    if (!response.ok) {
        throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    }
    return response.json();
}

async function fetchBoatData() {
    return fetchJson('/api/boat/all');
}

async function fetchRouteData() {
    return fetchJson('/api/route');
}

async function updateRouteIndex(index) {
    return fetchJson(`/api/route?goalIndex=${encodeURIComponent(index)}`);
}

async function pushRouteData(data, keepIndex, goalIndex = null) {
    let url = `/api/route?keepIndex=${encodeURIComponent(keepIndex)}`;
    if (goalIndex !== null) url += `&goalIndex=${encodeURIComponent(goalIndex)}`;

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });

        if (!response.ok) {
            console.error(`Error pushing data to server: ${response.statusText}`);
        }
        return response.ok; // Return success status for further handling
    } catch (error) {
        console.error("Error pushing data to server:", error);
    }
}

async function toggleDarkMode(currentMode) {
    const url = `/api/rudder?darkMode=${encodeURIComponent(!currentMode)}`;

    try {
        const response = await fetch(url, { method: 'GET' });
        if (response.ok) {
            const data = await response.json();
            return data.darkMode; // Return the updated dark mode state
        } else {
            console.error(`Failed to toggle dark mode: ${response.statusText}`);
        }
    } catch (error) {
        console.error("Error toggling dark mode:", error);
    }
}

async function fetchAutoRoute(start, end) {
    const course = `${start.lng},${start.lat};${end.lng},${end.lat}`;

    const params = new URLSearchParams({
      usehydrographica: "true",
      course: course,
      safetydepth: "1.5",
      safetyheight: "6",
      boatspeed: "5"
    });

    try {
      const response = await fetch(`/api/auto-route?${params.toString()}`, {
        method: 'GET',
      });

      if (!response.ok) {
        showError(`Failed to retrieve data: ${response.status} ${response.statusText}`);
        return null;
      }

      return await response.json();
    } catch (error) {
      showError("Error while fetching route data. Please check your internet connection.");
      return null;
    }
};

async function fetchDangerAhead(payload) {
    return fetchJson('/api/danger-ahead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
}

function isPhone(){
    return isIphone();
}

function isIphone() {
    return /iPhone/i.test(navigator.userAgent);
}

function isAndroid() {
    return /Android/i.test(navigator.userAgent);
}
