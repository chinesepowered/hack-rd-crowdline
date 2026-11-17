// A very small runtime validator so API payloads are checked on both sides
// without type casts. Each schema is a type guard; `Infer` reads its type.

export type Guard<T> = (value: unknown) => value is T;
export type Infer<G> = G extends Guard<infer T> ? T : never;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const str: Guard<string> = (v): v is string => typeof v === 'string';
export const num: Guard<number> = (v): v is number =>
  typeof v === 'number' && Number.isFinite(v);
export const bool: Guard<boolean> = (v): v is boolean => typeof v === 'boolean';

export const literal =
  <const L extends string | number | boolean>(expected: L): Guard<L> =>
  (v): v is L =>
    v === expected;

export const oneOf =
  <const L extends readonly (string | number)[]>(
    ...options: L
  ): Guard<L[number]> =>
  (v): v is L[number] =>
    options.some((option) => option === v);

export const nullable =
  <T>(inner: Guard<T>): Guard<T | null> =>
  (v): v is T | null =>
    v === null || inner(v);

export const arrayOf =
  <T>(inner: Guard<T>): Guard<T[]> =>
  (v): v is T[] =>
    Array.isArray(v) && v.every((item) => inner(item));

type Shape = Record<string, Guard<unknown>>;
type FromShape<S extends Shape> = { [K in keyof S]: Infer<S[K]> };

export const object =
  <S extends Shape>(shape: S): Guard<FromShape<S>> =>
  (v): v is FromShape<S> => {
    if (!isRecord(v)) return false;
    for (const key of Object.keys(shape)) {
      const guard = shape[key];
      if (!guard || !guard(v[key])) return false;
    }
    return true;
  };

/** Parses JSON text and validates it, returning null when either step fails. */
export const parseJson = <T>(text: string | null | undefined, guard: Guard<T>): T | null => {
  if (typeof text !== 'string') return null;
  try {
    const value: unknown = JSON.parse(text);
    return guard(value) ? value : null;
  } catch {
    return null;
  }
};
