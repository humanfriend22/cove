// Free for non-commercial use, with no key: https://open-meteo.com/en/terms
import { SettingError } from '@cove/sdk/server';

const TIMEOUT_MS = 10_000;

export interface City {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country?: string;
  country_code?: string;
}

export type Units = 'Celsius' | 'Fahrenheit';

async function get<T>(url: string, query: Record<string, string>) {
  const response = await fetch(`${url}?${new URLSearchParams(query).toString()}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
  return (await response.json()) as T;
}

// The search only takes a name, so what follows a comma picks among the places with that name
export async function findCity(city: string) {
  const [name = '', ...rest] = city.split(',').map(part => part.trim());
  const { results = [] } = await get<{ results?: City[] }>(
    'https://geocoding-api.open-meteo.com/v1/search',
    { name, count: '100' },
  );
  const found = results.find(({ admin1, country, country_code }) => {
    const places = [admin1, country, country_code].map(place => place?.toLowerCase());
    return rest.every(part => places.includes(part.toLowerCase()));
  });
  if (!found) {
    throw new SettingError(`No city called "${city}" was found`, {
      setting: 'city',
      details: 'Enter a name such as "Paris", or "Portland, Oregon" to say which one.',
    });
  }
  return found;
}

// https://open-meteo.com/en/docs, "WMO Weather interpretation codes"
const CONDITIONS: Record<number, string> = {
  0: 'Clear',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Thunderstorm with hail',
};

interface Forecast {
  current: { temperature_2m: number };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    // Null where the weather model has none
    precipitation_probability_max: (number | null)[];
  };
}

// The first day is today in the city's time zone
export async function getForecast({ latitude, longitude }: City, units: Units) {
  const { current, daily } = await get<Forecast>('https://api.open-meteo.com/v1/forecast', {
    latitude: String(latitude),
    longitude: String(longitude),
    temperature_unit: units.toLowerCase(),
    timezone: 'auto',
    current: 'temperature_2m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  });
  return daily.time.map((date, index) => ({
    externalId: date,
    date,
    conditions: CONDITIONS[daily.weather_code[index]!] ?? null,
    high: daily.temperature_2m_max[index]!,
    low: daily.temperature_2m_min[index]!,
    rain: daily.precipitation_probability_max[index] ?? null,
    // Null on the other days, which also clears what an earlier run put there
    now: index === 0 ? current.temperature_2m : null,
  }));
}
