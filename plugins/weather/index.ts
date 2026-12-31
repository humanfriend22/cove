import { definePlugin } from '@cove/sdk/server';
import { weather } from './weather.ts';

export default definePlugin({
  label: 'Weather',
  description: 'The forecast for a city, from Open-Meteo.com (CC BY 4.0)',
  services: [weather],
});
