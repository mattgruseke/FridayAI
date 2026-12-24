// Weather shown on the Dashboard. Forecasts come from Open-Meteo (open-meteo.com):
// free, no key. Its free tier is for non-commercial use; a paid plan is needed once
// Friday charges money.

export type WeatherDay = {
  date: string; // YYYY-MM-DD, in the place's own time zone
  code: number;
  high: number;
  low: number;
  rain_chance: number | null; // percent
};

export type Weather = {
  place: string | null; // e.g. "Darien, CT"; null when the spot has no name we can find
  lat: number;
  lon: number;
  temperature: number;
  feels_like: number;
  code: number;
  is_day: boolean;
  days: WeatherDay[];
};

// WMO weather codes (open-meteo.com/en/docs) to a short label and an icon.
const CODES: [number[], string, string][] = [
  [[0], "Clear", "☀️"],
  [[1], "Mostly clear", "🌤️"],
  [[2], "Partly cloudy", "⛅"],
  [[3], "Cloudy", "☁️"],
  [[45, 48], "Fog", "🌫️"],
  [[51, 53, 55, 56, 57], "Drizzle", "🌦️"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "Rain", "🌧️"],
  [[71, 73, 75, 77, 85, 86], "Snow", "🌨️"],
  [[95, 96, 99], "Thunderstorms", "⛈️"],
];

export const describeWeather = (code: number, isDay = true) => {
  const match = CODES.find(([codes]) => codes.includes(code));
  const label = match?.[1] ?? "—";
  const icon = !isDay && code <= 1 ? "🌙" : (match?.[2] ?? "🌡️");
  return { label, icon };
};
