// Standalone shim for "@hatch/space-sdk/fields".
//
// In Muse, actionFields<typeof Actions>() is a build-time macro that
// expands to per-field input props (name, maxLength, ...) derived from
// each action's zod request schema, spread onto form inputs like
// {...FIELDS.addTransaction.merchant}.
//
// The standalone build strips the macro attribute (see build.ts) and
// this runtime version returns a deep proxy: any FIELDS.<action>.<field>
// access yields an empty props object. Inputs lose the derived
// attributes (e.g. maxLength hints); the server still validates every
// field with the same zod schemas, so no rule is weakened.

const node: unknown = new Proxy(
  {},
  {
    get: () => node,
  },
);

export function actionFields<T = unknown>(): T {
  return node as T;
}
