import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { decodeAocCipherText } from '../utils/aoc_cipher';
import { ResultFormatter } from '../utils/result_formatter';

// A label 44 report once its key is read: the event and its version (`POS03`, `ETA01`), then the
// fields. ETA reports sometimes leave out the comma before the position.
const REPORT = /^(?<event>[A-Z]{2,3})0\d(?:,|(?=[NS]\d))/;

// Events no plugin reads yet: the report is shown as text.
const DESCRIPTIONS: Record<string, string> = {
  TOC: 'Top of Climb Report',
  OUT: 'Out Gate Report',
};

/**
 * Label 44 reports from business aircraft (ARINCDirect, Satcom Direct, FDF), written with the
 * BIZJET table set (aoc_cipher_tables.ts). The first two characters are the key: `01`-`09` pick
 * the table for the rest of the message. Plain reports (`00`, or no key) are left to the
 * Label_44_* plugins, which also read these once they are decoded:
 *
 *   08,suL}Zqec}`c~LcYevcZ`}LZzmx0ZzyWJZYeYYZeLvaZeeLcZLY`[L
 *   -> POS03,N28348W081258,430,KTMB,KGCY,1211,2056,2208,014.0
 */
export class Label_44_Bizjet extends DecoderPlugin {
  name = 'label-44-bizjet';

  qualifiers() {
    return {
      labels: ['44'],
      preambles: ['01', '02', '03', '04', '05', '06', '07', '08', '09'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const key = Number(message.text.substring(0, 2));
    const { text, unread } = decodeAocCipherText(
      'BIZJET',
      'downlink',
      key,
      message.text.substring(2),
    );
    const report = REPORT.exec(text);
    if (unread > 0 || !report?.groups) {
      return this.failUnknown(
        this.initResult(message, 'Unknown'),
        message.text,
        options,
      );
    }
    this.debug(options, 'decoded', text);

    // The decoded text starts with a letter, so this plugin is not tried on it again.
    const inner = this.decoder.decode(
      { label: message.label, sublabel: message.sublabel, text },
      options,
    );
    if (inner.decoded) {
      const result: DecodeResult = {
        ...inner,
        message,
        decoder: {
          ...inner.decoder,
          name: `${this.name}-${inner.decoder.name}`,
        },
      };
      ResultFormatter.raw(
        result,
        'table_key',
        'KEY',
        'Table Key',
        `0${key}`,
        key,
      );
      return result;
    }

    const result = this.initResult(
      message,
      DESCRIPTIONS[report.groups.event] ?? 'Unknown Report',
    );
    ResultFormatter.raw(
      result,
      'table_key',
      'KEY',
      'Table Key',
      `0${key}`,
      key,
    );
    ResultFormatter.text(result, text);
    this.setDecodeLevel(result, true, 'partial');
    return result;
  }
}
