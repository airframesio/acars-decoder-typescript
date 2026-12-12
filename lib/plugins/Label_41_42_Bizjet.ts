import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message } from '../DecoderPluginInterface';
import { DateTimeUtils } from '../DateTimeUtils';
import { ResultFormatter } from '../utils/result_formatter';
import { BizjetPart, decodeBizjet } from '../utils/bizjet';

// By the type's letters.
const DESCRIPTIONS: Record<string, string> = {
  MSG: 'Uplink Message',
  TWX: 'Terminal Weather Reply',
  WTA: 'Winds Aloft Reply',
  SIG: 'SIGMET Reply',
  MWX: 'Weather Reply',
};

/**
 * Uplinks on labels 41 (MSG0x) and 42 (weather replies): plain, or written with the BIZJET table
 * set by business-aviation services (ARINCDirect, Satcom Direct, FDF). See utils/bizjet.ts.
 */
export class Label_41_42_Bizjet extends DecoderPlugin {
  name = 'label-41-42-bizjet';

  qualifiers() {
    return {
      labels: ['41', '42'],
    };
  }

  decode(message: Message): DecodeResult {
    const decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.message = message;

    const parts = decodeBizjet(message.label ?? '', message.text);
    if (!parts) {
      ResultFormatter.unknown(decodeResult, message.text);
      decodeResult.formatted.description = 'Unknown';
      return decodeResult;
    }

    decodeResult.decoded = true;
    const last = parts[parts.length - 1];
    decodeResult.formatted.description =
      DESCRIPTIONS[last.type.substring(0, 3)] ?? 'Uplink Message';

    parts.forEach((p, i) => this.addPart(decodeResult, p, i));
    if (parts.length > 1) {
      decodeResult.raw.parts = parts.map((p) => ({
        type: p.type,
        key: p.key,
        day: p.day,
        hour: p.hour,
        minute: p.minute,
        ...(p.month !== undefined ? { month: p.month, year: p.year } : {}),
        kind: p.kind,
        text: p.text,
        complete: p.complete,
      }));
    }

    const clean = parts.every((p) => p.complete && p.unread === 0);
    decodeResult.decoder.decodeLevel = clean ? 'full' : 'partial';
    return decodeResult;
  }

  private addPart(decodeResult: DecodeResult, p: BizjetPart, index: number) {
    const first = index === 0;
    const item = (
      key: string,
      code: string,
      label: string,
      value: string,
      rawValue: unknown,
    ) => {
      if (first) {
        ResultFormatter.raw(decodeResult, key, code, label, value, rawValue);
      } else {
        decodeResult.formatted.items.push({ type: key, code, label, value });
      }
    };
    item('message_type', 'TYPE', 'Message Type', p.type, p.type);
    item(
      'table_key',
      'KEY',
      'Table Key',
      p.key ? `0${p.key}` : 'plain',
      p.key ?? 0,
    );
    const seconds = p.day * 86400 + p.hour * 3600 + p.minute * 60;
    if (p.month !== undefined && p.year !== undefined) {
      const date = `20${String(p.year).padStart(2, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
      item('message_date', 'DATE', 'Message Date', date, date);
    }
    if (first) {
      ResultFormatter.timestamp(decodeResult, seconds);
    } else {
      decodeResult.formatted.items.push({
        type: 'time',
        code: 'TIMESTAMP',
        label: 'Message Timestamp',
        value: DateTimeUtils.timestampToString(seconds),
      });
    }
    if (p.kind) item('message_kind', 'KIND', 'Message Kind', p.kind, p.kind);
    if (!p.complete) {
      const why = p.kind ? 'cut off by the next part' : 'ends inside the kind';
      item('part_cut', 'CUT', 'Part', why, true);
    }
    if (first) {
      ResultFormatter.text(decodeResult, p.text);
    } else {
      decodeResult.formatted.items.push({
        type: 'text',
        code: 'TEXT',
        label: 'Text Message',
        value: p.text,
      });
    }
  }
}
