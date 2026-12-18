// What a catch block receives is whatever was thrown: usually an Error, but a
// library or the app can throw a string or a plain object. asError gives code
// that reads .message / .code / .targets an Error either way, so a message is
// never printed as "undefined".

import type { CodedError } from './types.ts';

export function asError(thrown: unknown): CodedError {
  if (thrown instanceof Error) return thrown;
  let text;
  try { text = typeof thrown === 'string' ? thrown : JSON.stringify(thrown) ?? String(thrown); } catch { text = String(thrown); }
  const e = (new Error(text) as CodedError);
  if (thrown && typeof thrown === 'object') Object.assign(e, thrown); // keeps code, targets... if it had them
  return e;
}
