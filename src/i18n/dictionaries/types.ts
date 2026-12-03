/**
 * Recursive type utility ensuring Bangla dictionaries match the exact nested
 * key shape of English dictionaries at compile time.
 */
export type DeepStringRecord<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly DeepStringRecord<U>[]
    : T extends Record<string, unknown>
      ? { readonly [K in keyof T]: DeepStringRecord<T[K]> }
      : T;
