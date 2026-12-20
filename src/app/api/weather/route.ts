import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/local";
import { createClient } from "@/lib/supabase/server";
import type { Weather } from "@/config/weather";

const jsonResponse = (data: unknown, status = 200) => NextResponse.json(data, { status });

// Forecasts change slowly; let Next cache each Open-Meteo answer for 15 minutes.
const CACHE_SECONDS = 900;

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

// The ZIP from the user's home intake (Home intake → address), if they've filled it in.
const homeZip = async (userId: string): Promise<string | null> => {
  let answers: Record<string, unknown> | null = null;
  if (isLocalMode) {
    try {
      const file = path.join(process.cwd(), ".local-data", "intake", "home_manager.json");
      answers = JSON.parse(await readFile(file, "utf8"));
    } catch {
      return null;
    }
  } else {
    const supabase = await createClient();
    const { data } = await supabase
      .from("intake_responses")
      .select("answers")
      .eq("user_id", userId)
      .eq("agent", "home_manager")
      .maybeSingle();
    answers = (data?.answers as Record<string, unknown>) ?? null;
  }
  const zip = typeof answers?.address_zip === "string" ? answers.address_zip.trim() : "";
  return /^\d{5}$/.test(zip.slice(0, 5)) ? zip.slice(0, 5) : null;
};

const geocodeZip = async (zip: string) => {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${zip}&count=1&countryCode=US`;
  const res = await fetch(url, { next: { revalidate: 86400 } });
  if (!res.ok) return null;
  const hit = (await res.json()).results?.[0];
  if (!hit) return null;
  const state = US_STATES[hit.admin1] ?? hit.admin1;
  return {
    lat: hit.latitude as number,
    lon: hit.longitude as number,
    place: [hit.name, state].filter(Boolean).join(", "),
  };
};

const coord = (value: string | null, limit: number) => {
  const n = Number(value);
  return value !== null && value !== "" && Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};

// GET /api/weather              → weather at the home address's ZIP
// GET /api/weather?lat=..&lon=..→ weather where the browser says you are
// Answers { needs_location: true } when there's no ZIP to go on.
export async function GET(request: Request) {
  const { user, errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const params = new URL(request.url).searchParams;
  const lat = coord(params.get("lat"), 90);
  const lon = coord(params.get("lon"), 180);

  let where: { lat: number; lon: number; place: string | null } | null = null;
  if (lat !== null && lon !== null) {
    // Rounded to ~1 km: plenty for a forecast, and better cache hits.
    where = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, place: null };
  } else {
    const zip = await homeZip(user!.id);
    if (!zip) return jsonResponse({ needs_location: true });
    where = await geocodeZip(zip);
    if (!where) return jsonResponse({ needs_location: true });
  }

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${where.lat}&longitude=${where.lon}` +
    "&current=temperature_2m,apparent_temperature,weather_code,is_day" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&temperature_unit=fahrenheit&timezone=auto&forecast_days=5";

  try {
    const res = await fetch(forecastUrl, { next: { revalidate: CACHE_SECONDS } });
    if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
    const data = await res.json();
    const daily = data.daily;
    const weather: Weather = {
      place: where.place,
      temperature: Math.round(data.current.temperature_2m),
      feels_like: Math.round(data.current.apparent_temperature),
      code: data.current.weather_code,
      is_day: data.current.is_day === 1,
      days: (daily.time as string[]).map((date, i) => ({
        date,
        code: daily.weather_code[i],
        high: Math.round(daily.temperature_2m_max[i]),
        low: Math.round(daily.temperature_2m_min[i]),
        rain_chance: daily.precipitation_probability_max?.[i] ?? null,
      })),
    };
    return jsonResponse(weather);
  } catch {
    return jsonResponse({ message: "Couldn't load the weather right now" }, 502);
  }
}
