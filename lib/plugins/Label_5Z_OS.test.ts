import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label_5Z_OS', () => {
  let decoder: MessageDecoder;
  const decode = (text: string) => decoder.decode({ label: '5Z', text });

  beforeEach(() => {
    decoder = new MessageDecoder();
  });

  test('decodes an in-range report', () => {
    const r = decode('OS KDFW /IR KDFW0653');
    expect(r.decoder.name).toBe('label-5z-os');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.ops_station).toBe('KDFW');
    expect(r.raw.message_type).toBe('IR');
    expect(r.raw.arrival_icao).toBe('KDFW');
    expect(r.raw.eta_time).toBe(6 * 3600 + 53 * 60);
  });

  test('decodes a position report', () => {
    const r = decode(
      'OS PHNL /POS053128,N021026,W157425, 10041,452,309, 11 ,168120,127,013,0114',
    );
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.message_timestamp).toBe(5 * 3600 + 31 * 60 + 28);
    expect(r.raw.position).toEqual({ latitude: 21.043, longitude: -157.708 });
    expect(r.raw.altitude).toBe(10041);
    expect(r.raw.mach).toBe(0.452);
    expect(r.raw.groundspeed).toBe(309);
    expect(r.raw.outside_air_temperature).toBe(11);
    expect(r.raw.gross_weight).toBe(168120);
    expect(r.raw.wind_direction).toBe(127);
    expect(r.raw.wind_speed).toBe(13);
    expect(r.remaining.text).toBe('0114');
  });

  test('keeps a position with bad minutes as unknown', () => {
    const r = decode(
      'OS KBDL /POS043329,N037785,W077219, 36985,781,538,-53 ,158080,070,106,0202',
    );
    expect(r.raw.position).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('decodes free text', () => {
    const r = decode('OS KCLT /FTM\r\nCRUISE FL350');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.text).toBe('CRUISE FL350');
  });

  test('decodes a landing data request', () => {
    const r = decode('OS AVL /FTMLDR\r\n42700\r\nPHL\r\nAVL\r\nR35\r\nR17\r\n');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('LDR');
    expect(r.raw.gross_weight).toBe(42700);
    expect(r.raw.departure_iata).toBe('PHL');
    expect(r.raw.arrival_iata).toBe('AVL');
    expect(r.raw.requested_runways).toEqual(['35', '17']);
  });

  test('decodes a landing data request with bare line feeds', () => {
    const r = decode('OS AVL /FTMLDR\n42700\nPHL\nAVL\nR1L');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('LDR');
    expect(r.raw.gross_weight).toBe(42700);
    expect(r.raw.requested_runways).toEqual(['1L']);
  });

  test('keeps free text with no text as partial', () => {
    const r = decode('OS KCLT /FTM');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.text).toBeUndefined();
  });

  test('decodes requests and acknowledgements', () => {
    expect(decode('OS KMIA /FPR').decoder.decodeLevel).toBe('full');
    expect(decode('OS KCLT /CLR').decoder.decodeLevel).toBe('full');
    const ack = decode('OS KMIA /ACK7116');
    expect(ack.decoder.decodeLevel).toBe('full');
    expect(ack.raw.acknowledged_message).toBe('7116');
  });

  test('keeps commands it does not know', () => {
    const r = decode('OS KJFK /ALT00000122');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.ops_station).toBe('KJFK');
    expect(r.remaining.text).toBe('/ALT00000122');
  });

  test('does not decode other 5Z text', () => {
    const r = decode('OSAKA');
    expect(r.decoder.name).not.toBe('label-5z-os');
  });
});

test('dispatches an operations message without a space before the slash', () => {
  const r = new MessageDecoder().decode({
    label: '5Z',
    text: 'OS KDFW/IR KDFW1930',
  });
  expect(r.decoder.name).toBe('label-5z-os');
  expect(r.raw.arrival_icao).toBe('KDFW');
  expect(r.raw.eta_time).toBe(70200);
});
test('keeps ALT opaque instead of inventing altitude or ETA', () => {
  const r = new MessageDecoder().decode({
    label: '5Z',
    text: 'OS KDFW/ALT00001930',
  });
  expect(r.decoder.name).toBe('label-5z-os');
  expect(r.decoder.decodeLevel).toBe('partial');
  expect(r.raw.altitude).toBeUndefined();
  expect(r.raw.eta_time).toBeUndefined();
  expect(r.remaining.text).toBe('/ALT00001930');
});
test('retains free text after an unspaced command', () => {
  const r = new MessageDecoder().decode({
    label: '5Z',
    text: 'OS KAUS/FTM\r\nLAST MINUTE REQ',
  });
  expect(r.decoder.name).toBe('label-5z-os');
  expect(r.raw.text).toContain('LAST MINUTE REQ');
});
