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

/** How believable a decode is: complete, and no reserved message elements. */
function score(m: CpdlcMessage | undefined): number {
  if (!m) return 0;
  const reserved = m.elements.some((e) => e.label.startsWith('(reserved'));
  return (m.complete ? 2 : 1) * (reserved ? 1 : 2);
}

/**
 * FANS-1/A CPDLC in ARINC 622 envelopes: `AT1` messages, `CR1` connect
 * requests, `CC1` connect confirms and `DR1` disconnects.
 *
 * Label AA is an uplink and BA a downlink. H1 is used both ways: CR1 is
 * always an uplink and CC1/DR1 downlinks; an AT1 is decoded both ways and
 * the believable one is kept (downlink when both are).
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
    const result = this.initResult(message, env.application);

    let directions: ('uplink' | 'downlink')[];
    if (message.label === 'AA' || env.imi === 'CR1') {
      directions = ['uplink'];
    } else if (message.label === 'BA' || env.imi !== 'AT1') {
      directions = ['downlink'];
    } else {
      directions = ['downlink', 'uplink'];
    }

    let best: CpdlcMessage | undefined;
    let direction = directions[0];
    if (env.bytes.length > 0) {
      for (const d of directions) {
        const m = decodeFansCpdlc(env.bytes, d);
        if (score(m) > score(best)) {
          best = m;
          direction = d;
        }
      }
    }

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
      // An empty payload (a DR1 without a message) is complete.
      complete: env.bytes.length === 0 || !!best?.complete,
    };
    if (best?.min !== undefined) cpdlc.min = best.min;
    if (best?.mrn !== undefined) cpdlc.mrn = best.mrn;
    if (best?.timestamp) cpdlc.timestamp = best.timestamp;
    ResultFormatter.cpdlc(result, cpdlc);

    if (!cpdlc.complete) {
      ResultFormatter.unknown(result, env.payloadHex);
    }
    this.setDecodeLevel(
      result,
      true,
      cpdlc.complete && env.crcOk ? 'full' : 'partial',
    );
    this.debug(options, 'CPDLC', cpdlc);
    return result;
  }
}
