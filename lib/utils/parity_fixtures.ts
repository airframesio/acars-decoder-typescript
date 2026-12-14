// What this decoder gives for a shared fixture case (scripts/gen_parity_fixtures.ts,
// lib/utils/parity_fixtures.test.ts). Not exported from the package.
import { MessageDecoder } from '../MessageDecoder';

export interface ParityCase {
  name: string;
  label: string;
  sublabel?: string;
  text: string;
}

export function parityExpected(c: ParityCase) {
  const r = new MessageDecoder().decode({
    label: c.label,
    ...(c.sublabel ? { sublabel: c.sublabel } : {}),
    text: c.text,
  });
  // JSON cannot hold NaN, Infinity or -0 (they would be written as null or 0
  // while the decoder holds something else), so they fail the generator.
  const finite = (key: string, value: unknown) => {
    if (
      typeof value === 'number' &&
      (!Number.isFinite(value) || Object.is(value, -0))
    ) {
      throw new Error(`${c.name}: ${key} is ${value}, which JSON cannot hold`);
    }
    return value;
  };
  return JSON.parse(
    JSON.stringify(
      {
        decoder: r.decoder.name,
        level: r.decoder.decodeLevel,
        description: r.formatted.description,
        raw: r.raw,
        remaining: r.remaining.text || null,
      },
      finite,
    ),
  );
}
