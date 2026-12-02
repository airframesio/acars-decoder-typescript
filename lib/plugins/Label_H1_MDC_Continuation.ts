import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { parseMdcContinuation } from '../utils/maintenance';
import { ResultFormatter } from '../utils/result_formatter';
import { reportItems } from './Label_H1_Maintenance';

/**
 * Later ACARS blocks of a Bombardier MDC parameter page (SYSTEM PARAMETERS,
 * ENGINE TREND), sent without the page header:
 *    C
 *   R OB L/E TEMP             -0.5 C
 *   L OB WHEEL SPEED           0.0 KTS
 * They carry no preamble, so this plugin is asked last, and only takes
 * texts whose lines are mostly `NAME   value UNIT` parameters.
 */
export class Label_H1_MDC_Continuation extends DecoderPlugin {
  name = 'label-h1-mdc-continuation';

  qualifiers() {
    return {
      labels: ['H1'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'MDC Report');
    const r = parseMdcContinuation(message.text);
    if (!r) return this.failUnknown(result, message.text, options);
    reportItems(result, r.report);
    if (r.unparsed.length > 0) {
      ResultFormatter.unknown(result, r.unparsed.join('\n'), '\n');
    }
    this.setDecodeLevel(result, true);
    return result;
  }
}
