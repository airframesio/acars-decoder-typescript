import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_FLR } from './Label_H1_FLR';

describe('Label H1 Preamble FLR', () => {
  let plugin: Label_H1_FLR;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_H1_FLR(decoder);
  });
  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-h1-flr');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['FLR', '#CFBFLR'],
    });
  });

  test('decodes FWC2', () => {
    // https://app.airframes.io/messages/2436863787
    message.text =
      'FLR/FR24030411230034583106FWC2 :NO DATA FROM GPS1 /IDECAM 2 ,ECAM 1 ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-h1-flr');
    expect(decodeResult.formatted.description).toBe('Fault Log Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709551380);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[1].type).toBe('fault');
    expect(decodeResult.formatted.items[1].code).toBe('FR');
    expect(decodeResult.formatted.items[1].label).toBe('Fault Report');
    expect(decodeResult.formatted.items[1].value).toBe(
      'FWC2 :NO DATA FROM GPS1 /IDECAM 2 ,ECAM 1 ',
    );
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes Label H1 Preamble FLR CDSU', () => {
    // https://app.airframes.io/messages/2436949441
    message.text =
      'FLR/PNRC12860AA07/FR24030411040023723406CDSU(9RA)/DU SD(4WT2) /IDEIS 1 ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-h1-flr');
    expect(decodeResult.formatted.description).toBe('Fault Log Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709550240);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[1].type).toBe('fault');
    expect(decodeResult.formatted.items[1].code).toBe('FR');
    expect(decodeResult.formatted.items[1].label).toBe('Fault Report');
    expect(decodeResult.formatted.items[1].value).toBe(
      'CDSU(9RA)/DU SD(4WT2) /IDEIS 1 ',
    );
    expect(decodeResult.remaining.text).toBe('PNRC12860AA07');
  });

  test('decodes Label H1 Preamble FLR RA1', () => {
    // https://app.airframes.io/messages/2436701901
    message.text = 'FLR/FR24030409560034423306RA1/IDEFCS 1 ,EFCS 2 ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-h1-flr');
    expect(decodeResult.formatted.description).toBe('Fault Log Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709546160);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[1].type).toBe('fault');
    expect(decodeResult.formatted.items[1].code).toBe('FR');
    expect(decodeResult.formatted.items[1].label).toBe('Fault Report');
    expect(decodeResult.formatted.items[1].value).toBe('RA1/IDEFCS 1 ,EFCS 2 ');
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes Label H1 Preamble FLR LQD', () => {
    // https://app.airframes.io/messages/2436740709
    message.text = 'FLR/FR24030410030038316206LIQD LVL XMTR (40MG)/IDTOILET ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-h1-flr');
    expect(decodeResult.formatted.description).toBe('Fault Log Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709546580);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[1].type).toBe('fault');
    expect(decodeResult.formatted.items[1].code).toBe('FR');
    expect(decodeResult.formatted.items[1].label).toBe('Fault Report');
    expect(decodeResult.formatted.items[1].value).toBe(
      'LIQD LVL XMTR (40MG)/IDTOILET ',
    );
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes Label H1 Preamble #CFB', () => {
    // https://app.airframes.io/messages/2437260976
    message.text =
      '#CFBFLR/FR24030412400034723406ATC1(1SH1)/TCAS(1000SG) /IDTCAS ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-h1-flr');
    expect(decodeResult.formatted.description).toBe('Fault Log Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709556000);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[1].type).toBe('fault');
    expect(decodeResult.formatted.items[1].code).toBe('FR');
    expect(decodeResult.formatted.items[1].label).toBe('Fault Report');
    expect(decodeResult.formatted.items[1].value).toBe(
      'ATC1(1SH1)/TCAS(1000SG) /IDTCAS ',
    );
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes Label H1 Preamble FLR invalid', () => {
    message.text = 'FLR <Invalid text>';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-h1-flr');
    expect(decodeResult.formatted.description).toBe('Fault Log Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.remaining.text).toBe(message.text);
  });

  test('decodes the ATA reference and reporting systems', () => {
    message.text = 'FLR/FR26113023590034510006DME1(2SD1)\r/IDDME 1\r  ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.ata).toBe('34-51-00');
    expect(decodeResult.raw.reported_by).toEqual(['DME 1']);
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[2].value).toBe('34-51-00 (Navigation)');
    expect(decodeResult.formatted.items[3]).toEqual({
      type: 'reported_by',
      code: 'ID',
      label: 'Reported By',
      value: 'DME 1',
    });
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('keeps several reporting systems', () => {
    message.text = 'FLR/FR24030409560034423306RA1/IDEFCS 1 ,EFCS 2 ';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.raw.reported_by).toEqual(['EFCS 1', 'EFCS 2']);
  });
});
