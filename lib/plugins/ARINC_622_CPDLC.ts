import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { parseArinc622 } from '../utils/arinc_622';
import { CpdlcMessage, CpdlcRaw, decodeFansCpdlc } from '../utils/fans_cpdlc';
import { ResultFormatter } from '../utils/result_formatter';

const KINDS: Record<string, CpdlcRaw['kind']> = {
  AT1: 'message',
  CR1: 'connect_request',
  CC1: 'connect_confirm',
  DR1: 'disconnect',
};

/**
 * How believable a decode is: a complete one beats an incomplete one, then
 * one without reserved message elements beats one with them.
 */
function rank(m: CpdlcMessage | undefined): number {
  if (!m) return 0;
  const reserved = m.elements.some((e) => e.label.startsWith('(reserved'));
  return 1 + (m.complete ? 2 : 0) + (reserved ? 0 : 1);
}

/**
 * FANS-1/A CPDLC in ARINC 622 envelopes: `AT1` messages, `CR1` connect
 * requests, `CC1` connect confirms and `DR1` disconnects.
 *
 * Label AA is an uplink and BA a downlink. H1 is used both ways: CR1 is
 * always an uplink and CC1/DR1 downlinks; an AT1 is decoded both ways and
 * the believable one is kept. When both read equally well with different
 * meanings the result is partial, `ambiguous`, with the downlink first and
 * the uplink in `alternative`.
 */
export class Arinc622Cpdlc extends DecoderPlugin {
  name = 'arinc622-cpdlc';

  qualifiers() {
    return {
      labels: ['AA', 'BA', 'H1'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const env = parseArinc622(message.text.trim());
    if (!env || env.kind !== 'binary' || !(env.imi in KINDS)) {
      const result = this.initResult(message, 'CPDLC Message');
      this.setDecodeLevel(result, false);
      return result;
    }
    const kind = KINDS[env.imi];
    const result = this.initResult(message, `FANS-1/A ${env.application}`);

    let directions: ('uplink' | 'downlink')[];
    if (message.label === 'AA' || env.imi === 'CR1') {
      directions = ['uplink'];
    } else if (message.label === 'BA' || env.imi !== 'AT1') {
      directions = ['downlink'];
    } else {
      directions = ['downlink', 'uplink'];
    }

    // Each direction's decode, best first (downlink first on a tie).
    const decodes: {
      direction: 'uplink' | 'downlink';
      m: CpdlcMessage | undefined;
    }[] = [];
    if (env.bytes.length > 0) {
      for (const d of directions) {
        const m = decodeFansCpdlc(env.bytes, d, (e) =>
          this.debug(options, `CPDLC ${d} decode stopped`, e),
        );
        decodes.push({ direction: d, m });
      }
      decodes.sort((a, b) => rank(b.m) - rank(a.m));
    }
    const best = decodes[0]?.m;
    const direction = decodes[0]?.direction ?? directions[0];
    // Several element numbers mean different things up and down with the
    // same encoding (UM0 UNABLE / DM0 WILCO, UM37 / DM37): when both read
    // equally well, the payload does not say which it is.
    const other = decodes[1]?.m;
    const ambiguous =
      !!best &&
      !!other &&
      rank(other) === rank(best) &&
      other.text !== best.text;

    ResultFormatter.groundAddress(result, env.groundAddress);
    const tail = env.tail.replace(/^\.+/, '');
    ResultFormatter.tail(result, tail);

    const cpdlc: CpdlcRaw = {
      v: 1,
      source: 'fans',
      direction,
      kind,
      imi: env.imi,
      application: env.application,
      facility: env.groundAddress,
      tail,
      crc_ok: env.crcOk,
      elements: best?.elements ?? [],
      text: best?.text ?? '',
      // Only a disconnect may come without a message.
      complete:
        (env.bytes.length === 0 && kind === 'disconnect') || !!best?.complete,
    };
    if (best?.min !== undefined) cpdlc.min = best.min;
    if (best?.mrn !== undefined) cpdlc.mrn = best.mrn;
    if (best?.timestamp) cpdlc.timestamp = best.timestamp;
    if (ambiguous) {
      cpdlc.ambiguous = true;
      const { direction: d, min, mrn, timestamp, elements, text } = other;
      cpdlc.alternative = { direction: d, min, mrn, timestamp, elements, text };
    }
    ResultFormatter.cpdlc(result, cpdlc);

    const full = cpdlc.complete && env.crcOk && !ambiguous;
    if (!full && env.payloadHex) {
      ResultFormatter.unknown(result, env.payloadHex);
    }
    this.setDecodeLevel(result, true, full ? 'full' : 'partial');
    this.debug(options, 'CPDLC', cpdlc);
    return result;
  }
}
