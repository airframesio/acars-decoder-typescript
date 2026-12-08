import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { parseUndelivered } from '../utils/agm_uplink';
import { ResultFormatter } from '../utils/result_formatter';
import { Arinc622_Text } from './Arinc622_Text';

/**
 * Label HX uplinks the network could not deliver, sent back with the
 * original label and text: `/BJSATYA.A9 IV2 /BJSATYA.TI2/ZSSS ARR ATIS T...`.
 * The original ARINC 622 text application (D-ATIS, clearance, AFN) is
 * decoded as on its own label.
 */
export class Label_HX_Undelivered extends DecoderPlugin {
  name = 'label-hx-undelivered';

  private inner = new Arinc622_Text(this.decoder);

  qualifiers() {
    return {
      labels: ['HX'],
      preambles: ['/'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const u = parseUndelivered(message.text);
    const inner = u
      ? this.inner.decode({ ...message, label: u.label, text: u.text }, options)
      : undefined;
    if (!u || !inner?.decoded) {
      const result = this.initResult(message, 'Undelivered Uplink Report');
      this.debug(options, `Unknown HX message: ${message.text}`);
      this.setDecodeLevel(result, false);
      return result;
    }
    const result = this.initResult(
      message,
      `Undelivered Uplink: ${inner.formatted.description}`,
    );
    ResultFormatter.raw(
      result,
      'undelivered_label',
      'UNDLV_LABEL',
      'Original Label',
      u.label,
    );
    ResultFormatter.raw(
      result,
      'undelivered_code',
      'UNDLV_CODE',
      'Undelivered Code',
      u.code,
    );
    ResultFormatter.raw(
      result,
      'undelivered_ground_address',
      'UNDLV_GS',
      'Reporting Ground Address',
      u.groundAddress,
    );
    Object.assign(result.raw, inner.raw);
    result.formatted.items.push(...inner.formatted.items);
    if (inner.remaining.text) result.remaining.text = inner.remaining.text;
    result.decoded = true;
    result.decoder.decodeLevel = inner.decoder.decodeLevel;
    return result;
  }
}
