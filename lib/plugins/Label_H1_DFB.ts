import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';

/**
 * H1 messages that still carry their `#DFB` (flight data acquisition unit)
 * or `#CFB` (maintenance computer) sublabel in the text:
 *   #DFBA321,107084,1,1,TB000000/REP004,...
 * Satellite and HF ground stations often leave the sublabel in, and where
 * blocks were joined each later block starts with it again, mid-line. The
 * sublabels are removed and the text is decoded again as H1; plugins that
 * read a sublabel themselves (`#CFBWRN`, `#DFB++76502,`) come first.
 */
export class Label_H1_DFB extends DecoderPlugin {
  name = 'label-h1-dfb';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['#DFB', '#CFB'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const sublabel = message.text.substring(0, 4);
    const text = message.text.split(sublabel).join('');
    const result = this.defaultResult();
    result.message = message;
    // A sublabel twice in a row is not this layout (and must not loop).
    if (text.length === 0 || /^#[CD]FB/.test(text)) {
      return this.failUnknown(result, message.text, options);
    }
    const inner = this.decoder.decode(
      { label: message.label, sublabel: message.sublabel, text },
      options,
    );
    if (!inner.decoded) {
      return this.failUnknown(result, message.text, options);
    }
    return {
      ...inner,
      message,
      decoder: { ...inner.decoder, name: `${this.name}-${inner.decoder.name}` },
    };
  }
}
