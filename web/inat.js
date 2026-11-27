// Live, read-only calls to the iNaturalist API from the page, spaced about one second apart.

const API = "https://api.inaturalist.org/v1";
let queue = Promise.resolve();
let last = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function inatGet(path, params = {}) {
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  const request = queue.then(async () => {
    const wait = last + 1000 - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const resp = await fetch(url, { headers: { Accept: "application/json" } });
    if (!resp.ok) throw new Error(`iNaturalist returned ${resp.status}`);
    return resp.json();
  });
  queue = request.catch(() => {});
  return request;
}

export async function searchTaxa(q) {
  const data = await inatGet("/taxa/autocomplete", { q, per_page: 8, is_active: true });
  return data.results;
}

export async function getObservations(ids) {
  if (!ids.length) return [];
  const data = await inatGet("/observations", { id: ids.join(","), per_page: 200 });
  return data.results;
}

export async function nearbySameDay(lat, lng, date, meters = 50) {
  const data = await inatGet("/observations", {
    lat, lng, radius: meters / 1000, on: date, per_page: 200, order_by: "id", order: "asc",
  });
  return data.results;
}

export function photoUrl(url, size) {
  if (!url) return "";
  return url.replace(/\/(square|thumb|small|medium|large|original)\.([a-z]+)(\?.*)?$/i, `/${size}.$2`);
}

export function observationUrl(id) {
  return `https://www.inaturalist.org/observations/${id}`;
}

// Pull observation ids out of pasted URLs or bare numbers.
export function parseObservationIds(text) {
  const ids = new Set();
  for (const m of text.matchAll(/observations\/(\d+)|\b(\d{4,})\b/g)) ids.add(Number(m[1] || m[2]));
  return [...ids];
}

export function distanceMeters(a, b) {
  if ([a.latitude, a.longitude, b.latitude, b.longitude].some((v) => v == null)) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// The same trimmed shape the intake script stores (pipeline/snapshot.py: trim).
export function trimObservation(o) {
  const coords = o.geojson?.coordinates || [null, null];
  return {
    id: o.id,
    uri: o.uri || observationUrl(o.id),
    observed_on: o.observed_on,
    time_observed_at: o.time_observed_at,
    user: { id: o.user?.id, login: o.user?.login },
    taxon: o.taxon
      ? {
          id: o.taxon.id,
          name: o.taxon.name,
          rank: o.taxon.rank,
          preferred_common_name: o.taxon.preferred_common_name,
          iconic_taxon_name: o.taxon.iconic_taxon_name,
          ancestor_ids: o.taxon.ancestor_ids,
        }
      : null,
    quality_grade: o.quality_grade,
    latitude: coords[1],
    longitude: coords[0],
    positional_accuracy: o.positional_accuracy,
    obscured: o.obscured,
    place_guess: o.place_guess,
    description: o.description,
    photos: (o.photos || []).filter((p) => !p.hidden).map((p) => ({
      id: p.id, url: p.url, license_code: p.license_code, attribution: p.attribution,
    })),
    ofvs: (o.ofvs || []).map((v) => ({ field_id: v.field_id, name: v.name, value: v.value, user_login: v.user?.login })),
    comments: (o.comments || []).filter((c) => !c.hidden).map((c) => ({
      id: c.id, user_login: c.user?.login, created_at: c.created_at, body: c.body,
    })),
  };
}
