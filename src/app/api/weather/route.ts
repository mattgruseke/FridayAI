import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { isLocalMode } from "@/lib/local";
import { createClient } from "@/lib/supabase/server";
import type { Weather } from "@/config/weather";
import { geocodeAddress, geocodeQuery, geocodeTown, geocodeZip, placeAt } from "@/lib/geocode";
import type { Where } from "@/lib/geocode";

const jsonResponse = (data: unknown, status = 200) => NextResponse.json(data, { status });

// Forecasts change slowly; let Next cache each Open-Meteo answer for 15 minutes.
const CACHE_SECONDS = 900;

type HomeAddress = { street: string; city: string; state: string; zip: string };

const field = (answers: Record<string, unknown> | null, key: string) =>
  typeof answers?.[key] === "string" ? (answers[key] as string).trim() : "";

// The home address from Home intake, if any of it has been filled in.
const homeAddress = async (): Promise<HomeAddress | null> => {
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
      .eq("agent", "home_manager")
      .maybeSingle();
    answers = (data?.answers as Record<string, unknown>) ?? null;
  }
  const home = {
    street: field(answers, "address_street"),
    city: field(answers, "address_city"),
    state: field(answers, "address_state"),
    zip: field(answers, "address_zip"),
  };
  return home.zip || home.city ? home : null;
};

// The home address, trying the ZIP first, then the town, then the full address.
const geocodeHome = async (home: HomeAddress): Promise<Where | null> => {
  const zip = home.zip.slice(0, 5);
  return (
    (/^\d{5}$/.test(zip) ? await geocodeZip(zip) : null) ??
    (home.city ? await geocodeTown(home.city, home.state) : null) ??
    (home.street ? await geocodeAddress([home.street, home.city, home.state, home.zip].filter(Boolean).join(", ")) : null)
  );
};

const coord = (value: string | null, limit: number) => {
  const n = Number(value);
  return value !== null && value !== "" && Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};

// GET /api/weather               → weather at the home address (Home intake)
// GET /api/weather?lat=..&lon=..  → weather where the browser says you are
// GET /api/weather?q=Darien, CT   → weather at a town, ZIP or street address someone typed
// Answers { needs_location: true } when there's nothing to go on, and
// { not_found: true } when a typed place can't be found.
export async function GET(request: Request) {
  const { errorResponse } = await requireUser();
  if (errorResponse) return errorResponse;

  const params = new URL(request.url).searchParams;
  const lat = coord(params.get("lat"), 90);
  const lon = coord(params.get("lon"), 180);
  const query = params.get("q")?.trim().slice(0, 200) ?? "";

  let where: Where | null = null;
  if (query) {
    where = await geocodeQuery(query);
    if (!where) return jsonResponse({ not_found: true });
  } else if (lat !== null && lon !== null) {
    // Rounded to ~1 km: plenty for a forecast, and better cache hits.
    const rlat = Math.round(lat * 100) / 100;
    const rlon = Math.round(lon * 100) / 100;
    where = { lat: rlat, lon: rlon, place: await placeAt(rlat, rlon) };
  } else {
    const home = await homeAddress();
    if (!home) return jsonResponse({ needs_location: true });
    where = await geocodeHome(home);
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
      lat: where.lat,
      lon: where.lon,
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
