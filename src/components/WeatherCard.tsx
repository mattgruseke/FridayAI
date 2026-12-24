"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import api from "../api/client";
import type { WeatherResult } from "../api/client";
import { describeWeather } from "../config/weather";
import type { Weather } from "../config/weather";
import "./WeatherCard.css";

// Today's weather and the next few days, on the Dashboard, with the town it's for.
// Uses the home address (Home intake) unless you've picked somewhere else on this
// device: a town, ZIP or address you typed, or "use my location".

const SPOT_KEY = "friday-weather-spot";

type Spot = { lat: number; lon: number; place?: string | null };

const savedSpot = (): Spot | null => {
  try {
    const spot = JSON.parse(localStorage.getItem(SPOT_KEY) ?? "null");
    return typeof spot?.lat === "number" && typeof spot?.lon === "number" ? spot : null;
  } catch {
    return null;
  }
};

const saveSpot = (spot: Spot | null) => {
  try {
    if (spot) localStorage.setItem(SPOT_KEY, JSON.stringify(spot));
    else localStorage.removeItem(SPOT_KEY);
  } catch {
    // storage unavailable: it just won't be remembered
  }
};

const dayName = (date: string, index: number) =>
  index === 0 ? "Today" : new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" });

type State =
  | { kind: "loading" }
  | { kind: "ready"; weather: Weather; usingSpot: boolean }
  | { kind: "needs_location" }
  | { kind: "error"; message: string };

const isWeather = (result: WeatherResult): result is Weather => "temperature" in result;

const WeatherCard = () => {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async (spot: Spot | null) => {
    try {
      const result = await api.weather.get(spot ? { lat: spot.lat, lon: spot.lon } : undefined);
      if (!isWeather(result)) {
        setState({ kind: "needs_location" });
        return;
      }
      // A place typed in keeps the name it was found under.
      const weather = spot?.place ? { ...result, place: spot.place } : result;
      setState({ kind: "ready", weather, usingSpot: spot !== null });
    } catch (err) {
      setState({ kind: "error", message: (err as Error).message });
    }
  };

  useEffect(() => {
    load(savedSpot());
  }, []);

  const finishEditing = () => {
    setEditing(false);
    setProblem(null);
    setQuery("");
  };

  const lookUp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await api.weather.get({ q });
      if (!isWeather(result)) {
        setProblem(`Couldn't find "${q}". Try a ZIP code, or a town and state like "Darien, CT".`);
        return;
      }
      saveSpot({ lat: result.lat, lon: result.lon, place: result.place });
      setState({ kind: "ready", weather: result, usingSpot: true });
      finishEditing();
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setProblem("This browser can't share your location.");
      return;
    }
    setBusy(true);
    setProblem(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const spot = { lat: coords.latitude, lon: coords.longitude };
        saveSpot(spot);
        setBusy(false);
        finishEditing();
        load(spot);
      },
      () => {
        setBusy(false);
        setProblem("Location is blocked. Allow it in your browser, or type a town or ZIP.");
      },
      { maximumAge: 30 * 60 * 1000, timeout: 10000 }
    );
  };

  const useHome = () => {
    saveSpot(null);
    finishEditing();
    setState({ kind: "loading" });
    load(null);
  };

  const picker = (intro: string | null) => (
    <form className="weather-picker" onSubmit={lookUp}>
      {intro && <p className="weather-picker-intro">{intro}</p>}
      <div className="weather-picker-row">
        <input
          className="input"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Town, ZIP or address"
          aria-label="Town, ZIP or address for the weather"
          autoComplete="postal-code"
          enterKeyHint="search"
        />
        <button className="btn" type="submit" disabled={busy || !query.trim()}>
          {busy ? "Looking…" : "Show"}
        </button>
      </div>
      {problem && <p className="weather-problem">{problem}</p>}
      <div className="weather-picker-links">
        <button type="button" className="weather-link" onClick={useMyLocation} disabled={busy}>
          Use my location
        </button>
        {state.kind === "ready" && state.usingSpot && (
          <button type="button" className="weather-link" onClick={useHome} disabled={busy}>
            Use home address
          </button>
        )}
        {state.kind === "ready" && (
          <button type="button" className="weather-link" onClick={finishEditing}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );

  if (state.kind === "loading") return <div className="weather-card weather-muted">Checking the weather…</div>;

  if (state.kind === "needs_location" || state.kind === "error") {
    return (
      <div className="weather-card">
        {picker(state.kind === "error" ? state.message : "Where should the weather be for?")}
      </div>
    );
  }

  const { weather } = state;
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
            <span className="weather-place-name">{weather.place ?? "Your location"}</span> ·{" "}
            <button type="button" className="weather-link" onClick={() => setEditing((on) => !on)}>
              change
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
      {editing && picker(null)}
    </div>
  );
};

export default WeatherCard;
