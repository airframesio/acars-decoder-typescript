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
  return JSON.parse(
    JSON.stringify({
      decoder: r.decoder.name,
      level: r.decoder.decodeLevel,
      description: r.formatted.description,
      raw: r.raw,
      remaining: r.remaining.text ?? null,
    }),
  );
}
