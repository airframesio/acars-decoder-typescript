import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_WRN } from './Label_H1_WRN';

describe('Label H1 WRN', () => {
  let plugin: Label_H1_WRN;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_H1_WRN(decoder);
  });

  test('matches Label H1 Preamble WRN qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-h1-wrn');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['WRN', '#CFBWRN', '.1/WRN', '#CFB.1/WRN'],
    });
  });

  test('decodes Label H1 Preamble WRN FUEL', () => {
    // https://app.airframes.io/messages/2435520576
    message.text = 'WRN/WN24030400580028000006FUEL L TK PUMP 1 2 LO PR ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-h1-wrn');
    expect(decodeResult.formatted.description).toBe('Warning Message');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709513880);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[1].type).toBe('warning');
    expect(decodeResult.formatted.items[1].code).toBe('WRN');
    expect(decodeResult.formatted.items[1].label).toBe('Warning Message');
    expect(decodeResult.formatted.items[1].value).toBe(
      'FUEL L TK PUMP 1 2 LO PR ',
    );
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes Label H1 Preamble WRN NAV', () => {
    // https://app.airframes.io/messages/2435409810
    message.text =
      'WRN/PNRC12860AA07/WN24030316250034000006NAV ADS-B RPTG 1 FAULT ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-h1-wrn');
    expect(decodeResult.formatted.description).toBe('Warning Message');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709483100);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[1].type).toBe('warning');
    expect(decodeResult.formatted.items[1].code).toBe('WRN');
    expect(decodeResult.formatted.items[1].label).toBe('Warning Message');
    expect(decodeResult.formatted.items[1].value).toBe(
      'NAV ADS-B RPTG 1 FAULT ',
    );
    expect(decodeResult.remaining.text).toBe('PNRC12860AA07');
  });

  test('decodes Label H1 Preamble WRN F/CTL', () => {
    // https://app.airframes.io/messages/2435339713
    message.text =
      'WRN/PNRC12860AA07/WN24030322050027000002F/CTL ELAC 1 FAULT ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-h1-wrn');
    expect(decodeResult.formatted.description).toBe('Warning Message');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709503500);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[1].type).toBe('warning');
    expect(decodeResult.formatted.items[1].code).toBe('WRN');
    expect(decodeResult.formatted.items[1].label).toBe('Warning Message');
    expect(decodeResult.formatted.items[1].value).toBe('F/CTL ELAC 1 FAULT ');
    expect(decodeResult.remaining.text).toBe('PNRC12860AA07');
  });

  test('decodes Label H1 Preamble WRN ENG', () => {
    // https://app.airframes.io/messages/2434945276
    message.text = 'WRN/PNRC12860AA07/WN24030316580030210006ENG 1 A.ICE ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-h1-wrn');
    expect(decodeResult.formatted.description).toBe('Warning Message');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709485080);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[1].type).toBe('warning');
    expect(decodeResult.formatted.items[1].code).toBe('WRN');
    expect(decodeResult.formatted.items[1].label).toBe('Warning Message');
    expect(decodeResult.formatted.items[1].value).toBe('ENG 1 A.ICE ');
    expect(decodeResult.remaining.text).toBe('PNRC12860AA07');
  });

  test('decodes Label H1 Preamble #CFBWRN', () => {
    // https://app.airframes.io/messages/2434735527
    message.text = '#CFBWRN/WN24030312040034580006NAV GPS1 FAULT ';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-h1-wrn');
    expect(decodeResult.formatted.description).toBe('Warning Message');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.message_timestamp).toBe(1709467440);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[0].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[1].type).toBe('warning');
    expect(decodeResult.formatted.items[1].code).toBe('WRN');
    expect(decodeResult.formatted.items[1].label).toBe('Warning Message');
    expect(decodeResult.formatted.items[1].value).toBe('NAV GPS1 FAULT ');
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes Label H1 Preamble WRN invalid', () => {
    message.text = 'WRN <Invalid text>';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-h1-wrn');
    expect(decodeResult.formatted.description).toBe('Warning Message');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.remaining.text).toBe(message.text);
  });

  test('decodes the ATA reference of a warning', () => {
    message.text = '#CFBWRN/WN26120100060029000006HYD Y SYS LO PR\r';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.ata).toBe('29-00-00');
    expect(decodeResult.raw.ata_chapter).toBe('29');
    expect(decodeResult.formatted.items[0].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[2]).toEqual({
      type: 'ata',
      code: 'ATA',
      label: 'ATA Reference',
      value: '29-00-00 (Hydraulic Power)',
    });
    expect(decodeResult.raw.message_timestamp).toBe(1796083560);
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('decodes the .1 form without seconds', () => {
    message.text =
      '.1/WRN/WN2612010039  383100506MAINTENANCE STATUS      TOILET';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.ata).toBe('38-31-00');
    expect(decodeResult.raw.message_timestamp).toBe(1796085540);
    expect(decodeResult.raw.warning_message).toBe(
      'MAINTENANCE STATUS      TOILET',
    );
    expect(decodeResult.remaining.text).toBe('506');
  });

  test('is picked by the decoder for the .1 form', () => {
    const decoder = new MessageDecoder();
    const result = decoder.decode({
      label: 'H1',
      text: '.1/WRN/WN2612010039  383100506MAINTENANCE STATUS      TOILET',
    });
    expect(result.decoder.name).toBe('label-h1-wrn');
  });

  test('keeps an impossible record date unread', () => {
    message.text = '#CFBWRN/WN26113100060029000006HYD Y SYS LO PR\r';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.message_timestamp).toBeUndefined();
    expect(decodeResult.raw.ata).toBe('29-00-00');
    expect(decodeResult.remaining.text).toBe('261131');
  });
});
