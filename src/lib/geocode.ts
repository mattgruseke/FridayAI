// Turning a place into coordinates and back, for the Dashboard weather. All free and
// keyless: Open-Meteo's place search (ZIPs and towns, worldwide) and the US Census
// Bureau's geocoder (street addresses, and the town at a point). Server-side only.

const US_STATES: Record<string, string> = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO",
  Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID",
  Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA",
  Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN",
  Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV",
  "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY",
  "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
  Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
  Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA",
  "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY", "District of Columbia": "DC",
};

export type Where = { lat: number; lon: number; place: string | null };

const stateAbbr = (state: string) => US_STATES[state] ?? state;

const titleCase = (value: string) => value.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

// A US ZIP code, through Open-Meteo's place search.
export const geocodeZip = async (zip: string): Promise<Where | null> => {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${zip}&count=1&countryCode=US`;
  const res = await fetch(url, { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const hit = (await res.json()).results?.[0];
  if (!hit) return null;
  return {
    lat: hit.latitude as number,
    lon: hit.longitude as number,
    place: [hit.name, stateAbbr(hit.admin1)].filter(Boolean).join(", "),
  };
};

// A town, optionally with its state: "Darien" or "Darien, CT". With a state given,
// only a town in that state counts; without one, the biggest match wins.
export const geocodeTown = async (name: string, state: string): Promise<Where | null> => {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10`;
  const res = await fetch(url, { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const hits: { name: string; admin1?: string; country_code?: string; latitude: number; longitude: number }[] =
    (await res.json()).results ?? [];
  const wanted = state.trim().toLowerCase();
  const hit = wanted
    ? hits.find(
        (h) =>
          h.admin1?.toLowerCase() === wanted ||
          stateAbbr(h.admin1 ?? "").toLowerCase() === wanted ||
          h.country_code?.toLowerCase() === wanted
      )
    : (hits.find((h) => h.country_code === "US") ?? hits[0]);
  if (!hit) return null;
  const region = hit.country_code === "US" ? stateAbbr(hit.admin1 ?? "") : hit.admin1;
  return { lat: hit.latitude, lon: hit.longitude, place: [hit.name, region].filter(Boolean).join(", ") };
};

// A US street address, through the Census Bureau's free geocoder.
export const geocodeAddress = async (address: string): Promise<Where | null> => {
  const url =
    "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress" +
    `?address=${encodeURIComponent(address)}&benchmark=Public_AR_Current&format=json`;
  try {
    const res = await fetch(url, { next: { revalidate: 86400 } });
    if (!res.ok) return null;
    const match = (await res.json()).result?.addressMatches?.[0];
    if (!match) return null;
    const { city, state } = match.addressComponents ?? {};
    return {
      lat: match.coordinates.y,
      lon: match.coordinates.x,
      place: [city ? titleCase(city) : null, state].filter(Boolean).join(", ") || null,
    };
  } catch {
    return null;
  }
};

// The town and state at a point, for "use my location". US only (Census Bureau);
// elsewhere there's no name.
export const placeAt = async (lat: number, lon: number): Promise<string | null> => {
  const url =
    "https://geocoding.geo.census.gov/geocoder/geographies/coordinates" +
    `?x=${lon}&y=${lat}&benchmark=Public_AR_Current&vintage=Current_Current` +
    "&layers=Incorporated%20Places,County%20Subdivisions,States&format=json";
  try {
    const res = await fetch(url, { next: { revalidate: 86400 } });
    if (!res.ok) return null;
    const geo = (await res.json()).result?.geographies ?? {};
    const town = geo["Incorporated Places"]?.[0]?.BASENAME ?? geo["County Subdivisions"]?.[0]?.BASENAME;
    const state = geo.States?.[0]?.STUSAB;
    return town ? [town, state].filter(Boolean).join(", ") : null;
  } catch {
    return null;
  }
};

// Whatever someone typed: a ZIP, a street address, or a town (with or without a state).
export const geocodeQuery = async (query: string): Promise<Where | null> => {
  const q = query.trim();
  const zip = q.match(/^(\d{5})(-\d{4})?$/);
  if (zip) return geocodeZip(zip[1]);
  // Starts with a house number: a street address.
  if (/^\d+\s+\S/.test(q)) return (await geocodeAddress(q)) ?? geocodeTown(q.replace(/^\d+\s+/, ""), "");
  let [name, ...rest] = q.split(",");
  let state = rest.join(",").replace(/\d{5}(-\d{4})?/, "").trim();
  // No comma: "darien ct" or "darien connecticut" still reads as town and state.
  if (!rest.length) {
    const named = Object.keys(US_STATES).find((full) => q.toLowerCase().endsWith(` ${full.toLowerCase()}`));
    const abbr = q.match(/^(.+)\s+([a-z]{2})$/i);
    if (named) [name, state] = [q.slice(0, -named.length).trim(), named];
    else if (abbr && Object.values(US_STATES).includes(abbr[2].toUpperCase())) [name, state] = [abbr[1], abbr[2]];
  }
  return (await geocodeTown(name.trim(), state)) ?? geocodeAddress(q);
};
