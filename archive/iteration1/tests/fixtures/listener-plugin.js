// Test plugin: reads a shared collection and records which row ids it was told changed.
import cove, { collection, field } from '../../src/sdk/sdk.ts';

const places = collection('places', { shape: { town: field.text() }, access: 'EXTERNAL_R' });

const seen = [];
places.onChange(({ ids }) => seen.push(...ids));

cove.definePlugin({
  functions: {
    seen: () => seen,
    queryPlaces: () => places.query(),
  },
});
