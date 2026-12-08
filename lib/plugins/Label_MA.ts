import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { MIAMCoreUtils, Pdu } from '../utils/miam';
import { dispatchMiamApp } from '../utils/miam_apps';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_MA extends DecoderPlugin {
  name = 'label-ma';
  qualifiers() {
    return {
      labels: ['MA'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    let decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.message = message;

    const miamResult = MIAMCoreUtils.parse(message.text);
    if (miamResult.decoded && miamResult.message.data.ack) {
      const ack = miamResult.message.data.ack;
      decodeResult.decoded = true;
      decodeResult.formatted.description = 'MIAM Acknowledgement';
      const tail = (ack.tail ?? '').replace(/\./g, '').trim();
      if (tail) {
        ResultFormatter.tail(decodeResult, tail);
      }
      ResultFormatter.sequenceResponse(decodeResult, ack.msgAckNum);
      if (ack.result !== 0) {
        // libacars names: 1 nack, 2 time_expiry, 3 peer_abort, 4 local_abort.
        const names = [
          'ack',
          'nack',
          'time_expiry',
          'peer_abort',
          'local_abort',
        ];
        ResultFormatter.unknown(
          decodeResult,
          `result=${names[ack.result] ?? ack.result}`,
        );
      }
      if (!miamResult.message.data.complete) {
        // The header announces more bytes than were received.
        ResultFormatter.unknown(decodeResult, 'incomplete');
      }
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }
    if (miamResult.decoded && miamResult.message.data.non_acars) {
      return this.nonAcars(decodeResult, miamResult.message.data, message.text);
    }
    if (
      miamResult.decoded &&
      miamResult.message.data &&
      miamResult.message.data.acars
    ) {
      const pdu = miamResult.message.data;
      const acars = pdu.acars!;
      decodeResult.decoded = true;
      ResultFormatter.label(decodeResult, acars.label);
      if (acars.sublabel) {
        ResultFormatter.sublabel(decodeResult, acars.sublabel);
      }
      // The registration field is padded with dots in front (`.N525DN`,
      // `..B-LXM`).
      const tail = (acars.tail ?? '').replace(/\./g, '').trim();
      if (tail) ResultFormatter.tail(decodeResult, tail);

      const messageText = acars.text;
      decodeResult.decoder.decodeLevel = 'partial';
      if (!messageText) {
        if (!pdu.complete) {
          ResultFormatter.unknown(decodeResult, 'incomplete', '/');
        } else if (!pdu.crcOk) {
          ResultFormatter.unknown(decodeResult, 'crc failed', '/');
        } else {
          // an empty message, read in full
          this.setDecodeLevel(decodeResult, true);
        }
        return decodeResult;
      }

      // A complete PDU whose CRC matches is decoded as sent. A PDU received
      // cut short (the header announces more bytes than arrived) cannot be
      // checked, but what inflated is what was sent: its text is decoded up
      // to the last `/` (the field after it may be cut) and the result is
      // never more than partial.
      let text: string | undefined;
      let cut = '';
      if (pdu.crcOk && pdu.complete) {
        text = messageText;
      } else if (!pdu.complete) {
        const at = messageText.lastIndexOf('/');
        if (at > 0) {
          text = messageText.substring(0, at + 1);
          cut = messageText.substring(at + 1);
        }
      }
      if (text === undefined) {
        decodeResult.remaining = { text: messageText };
        ResultFormatter.unknown(
          decodeResult,
          pdu.complete ? 'crc failed' : 'incomplete',
          '/',
        );
        return decodeResult;
      }

      const decoded = this.decoder.decode(
        { label: acars.label, sublabel: acars.sublabel, text },
        options,
      );
      if (decoded.decoded) {
        // The envelope is fully read; the result is only as complete as
        // the message inside it.
        decodeResult.decoder.decodeLevel = pdu.complete
          ? decoded.decoder.decodeLevel
          : 'partial';
        decodeResult.formatted.description = decoded.formatted.description;
        decodeResult.raw = { ...decodeResult.raw, ...decoded.raw };
        decodeResult.formatted.items.push(
          // the inner message names the same aircraft
          ...decoded.formatted.items.filter(
            (i) => !(i.code === 'TAIL' && i.value === tail),
          ),
        );
        decodeResult.remaining = { ...decoded.remaining };
        if (cut) ResultFormatter.unknown(decodeResult, cut, '/');
      } else {
        if (pdu.complete) ResultFormatter.text(decodeResult, text);
        // undecoded: the whole text as received, cut field included
        decodeResult.remaining = { text: messageText };
      }
      if (!pdu.complete) {
        ResultFormatter.unknown(decodeResult, 'incomplete', '/');
      }
    }
    return decodeResult;
  }

  /**
   * A MIAM message for an application that is not an ACARS label (`0TU`,
   * `1FO`): the application id, then the body as its application reads it
   * (see `dispatchMiamApp`).
   */
  private nonAcars(
    decodeResult: DecodeResult,
    pdu: Pdu,
    frame: string,
  ): DecodeResult {
    const app = pdu.non_acars!;
    decodeResult.decoded = true;
    decodeResult.formatted.description = 'MIAM Message';
    if (app.appId) decodeResult.raw.miam_application = app.appId;
    decodeResult.formatted.items.push({
      type: 'miam_application',
      code: 'MIAMAPP',
      label: 'MIAM Application',
      value: app.appId ?? '',
    });
    // the payload as received: everything after the header delimiter, `/` in
    // base-41 frames (`TBB0...`) and `|` in ascii85 ones, whose header may
    // itself hold a `/`
    const delimiter = /^T[AB.-][AB]/.test(frame) ? '/' : '|';
    const payload = frame.substring(frame.indexOf(delimiter) + 1);
    const full = dispatchMiamApp(decodeResult, pdu, payload);
    this.setDecodeLevel(decodeResult, true, full ? 'full' : 'partial');
    return decodeResult;
  }
}
