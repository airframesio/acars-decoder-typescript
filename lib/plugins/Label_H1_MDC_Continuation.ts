import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  parseMdcContinuation,
  parseMdcFaultContinuation,
} from '../utils/maintenance';
import { ResultFormatter } from '../utils/result_formatter';
import { reportItems } from './Label_H1_Maintenance';

/**
 * Later ACARS blocks of a Bombardier MDC page, sent without the page header.
 * Parameter pages (SYSTEM PARAMETERS, ENGINE TREND, engine exceedance):
 *    C
 *   R OB L/E TEMP             -0.5 C
 *   L OB WHEEL SPEED           0.0 KTS
 * and fault pages (fault history, current faults):
 *    08797  15:38
 *     NO CONTROL/POS DISAGREE
 *     INTERMITNT: 0   FN5647     AIR
 *   Equation ID: B1-006170
 * They carry no preamble, so this plugin is asked last, and only takes
 * texts whose lines are mostly in one of those layouts.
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
    const params = parseMdcContinuation(message.text);
    const r = params ?? parseMdcFaultContinuation(message.text);
    if (!r) return this.failUnknown(result, message.text, options);
    if (params?.leg) {
      ResultFormatter.raw(result, 'leg', 'LEG', 'Leg', params.leg);
    }
    reportItems(result, r.report);
    if (r.unparsed.length > 0) {
      ResultFormatter.unknown(result, r.unparsed.join('\n'), '\n');
    }
    // A block of a fault page never holds a whole fault entry for certain,
    // so it is never full.
    this.setDecodeLevel(result, true, params ? undefined : 'partial');
    return result;
  }
}
