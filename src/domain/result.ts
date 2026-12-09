/** A factory's verdict: the value, or why it was refused. The error is a
 *  sentence unless the factory gives a structured one (e.g. `EstimateError`). */
export type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E }
