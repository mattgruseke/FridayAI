"use client";

import { useEffect, useState } from "react";
import api from "../api/client";
import { describeWeather } from "../config/weather";
import type { Weather } from "../config/weather";
import "./WeatherCard.css";

// Today's weather and the next few days, on the Dashboard. Uses the home address's ZIP
// (Home intake) unless you've asked for where you are, which is remembered on this device.

const SPOT_KEY = "friday-weather-spot";

type Spot = { lat: number; lon: number };

const savedSpot = (): Spot | null => {
  try {
    const spot = JSON.parse(localStorage.getItem(SPOT_KEY) ?? "null");
    return typeof spot?.lat === "number" && typeof spot?.lon === "number" ? spot : null;
  } catch {
    return null;
  }
};

const dayName = (date: string, index: number) =>
  index === 0 ? "Today" : new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" });

type State =
  | { kind: "loading" }
  | { kind: "ready"; weather: Weather; usingSpot: boolean }
  | { kind: "needs_location" }
  | { kind: "error"; message: string };

const WeatherCard = () => {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [locating, setLocating] = useState(false);

  const load = async (spot: Spot | null) => {
    try {
      const result = await api.weather.get(spot ?? undefined);
      if ("needs_location" in result) setState({ kind: "needs_location" });
      else setState({ kind: "ready", weather: result, usingSpot: spot !== null });
    } catch (err) {
      setState({ kind: "error", message: (err as Error).message });
    }
  };

  useEffect(() => {
    load(savedSpot());
  }, []);

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setState({ kind: "error", message: "This browser can't share your location." });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const spot = { lat: coords.latitude, lon: coords.longitude };
        localStorage.setItem(SPOT_KEY, JSON.stringify(spot));
        setLocating(false);
        load(spot);
      },
      () => {
        setLocating(false);
        setState({ kind: "error", message: "Location is blocked. Allow it in your browser, or add your address in Home intake." });
      },
      { maximumAge: 30 * 60 * 1000, timeout: 10000 }
    );
  };

  const useHome = () => {
    localStorage.removeItem(SPOT_KEY);
    setState({ kind: "loading" });
    load(null);
  };

  if (state.kind === "loading") return <div className="weather-card weather-muted">Checking the weather…</div>;

  if (state.kind === "needs_location" || state.kind === "error") {
    return (
      <div className="weather-card weather-muted">
        <span>
          {state.kind === "error" ? state.message : "See the weather here: add your address in Home intake, or"}
        </span>
        <button type="button" className="weather-link" onClick={useMyLocation} disabled={locating}>
          {locating ? "Finding you…" : "use my location"}
        </button>
      </div>
    );
  }

  const { weather, usingSpot } = state;
  const now = describeWeather(weather.code, weather.is_day);
  const today = weather.days[0];

  return (
    <div className="weather-card">
      <div className="weather-now">
        <span className="weather-icon" aria-hidden>{now.icon}</span>
        <div>
          <div className="weather-temp">{weather.temperature}°</div>
          <div className="weather-sub">
            {now.label} · feels like {weather.feels_like}°
            {today && ` · H ${today.high}° L ${today.low}°`}
          </div>
          <div className="weather-place">
            {weather.place ?? "Where you are"} ·{" "}
            <button type="button" className="weather-link" onClick={usingSpot ? useHome : useMyLocation} disabled={locating}>
              {usingSpot ? "use home address" : locating ? "finding you…" : "use my location"}
            </button>
          </div>
        </div>
      </div>
      <div className="weather-days">
        {weather.days.map((day, i) => {
          const d = describeWeather(day.code);
          return (
            <div key={day.date} className="weather-day" title={d.label}>
              <span className="weather-day-name">{dayName(day.date, i)}</span>
              <span aria-hidden>{d.icon}</span>
              <span className="weather-day-temps">
                {day.high}° <span className="weather-low">{day.low}°</span>
              </span>
              {day.rain_chance !== null && day.rain_chance >= 30 && (
                <span className="weather-rain">{day.rain_chance}%</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default WeatherCard;
