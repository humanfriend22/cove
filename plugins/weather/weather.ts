import { collection, select, text } from '@cove/sdk/builders';
import { defineService } from '@cove/sdk/server';
import { findCity, getForecast } from './open-meteo.ts';
import { day } from './shapes.ts';

export const weather = defineService({
  id: 'weather',
  label: 'Weather',
  settings: {
    city: text({ label: 'City' }),
    units: select(['Celsius', 'Fahrenheit'], { label: 'Units', default: 'Celsius' }),
    forecast: collection(day, { label: 'Save the forecast to' }),
  },

  async start({ settings, data, every }) {
    const city = await findCity(settings.city!);

    async function refresh() {
      await data.forecast.save(await getForecast(city, settings.units!));
    }
    every({ minutes: 30 }, refresh);

    return { methods: { refresh } };
  },
});
