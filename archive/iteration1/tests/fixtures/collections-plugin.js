// Test plugin: declares two collections and exposes them as server functions so a test can drive them.
import cove, { collection, field } from '../../src/sdk/sdk.ts';

const forecast = collection('forecast', {
  shape: { city: field.text(), rain: field.checkbox() },
  access: 'INTERNAL_RW',
});
const places = collection('places', { shape: { town: field.text() }, access: 'EXTERNAL_R' });

// Ids this plugin was told about; a plugin must never be told about its own writes
const seen = [];
forecast.onChange(({ ids }) => seen.push(...ids));

cove.definePlugin({
  functions: {
    seen: () => seen,
    add: ({ data }) => forecast.add(data),
    set: ({ id, data }) => forecast.set(id, data),
    get: ({ id }) => forecast.get(id),
    query: options => forecast.query(options),
    remove: ({ id }) => forecast.remove(id),
    queryPlaces: () => places.query(),
    // The type hides write methods on EXTERNAL_R, but plain JavaScript can still call them
    setPlaces: ({ id, data }) => places.set(id, data),
  },
});
