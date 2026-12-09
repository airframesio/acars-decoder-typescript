import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_MA } from './Label_MA';
import fixtures from '../utils/testdata/miam-fixtures.json';

describe('Label_MA', () => {
  let plugin: Label_MA;
  const message = { label: 'MA', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_MA(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-ma');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['MA'],
    });
  });

  test('decodes MIAM message', () => {
    message.text =
      "T02!<<,:/k.E`;FOV@!'s.16q6R+p(RK,|D2ujNJhRah?_qrNftWiI-V,@*RQs,tn,FYN$/V1!gNIc6CO;$D,1:.4?dF952;>XP$\"B\"Ok-Fr'0^k?rP]3&UGoPX;\\<F`1mQ_(5_Z\\J01]+t9T9eu6ecjOlC7.H):6MAR4XuqGajJRp&=T3T7j1ipU;'tGF-f0nNn,XY\\/!!G&F*18E3l:kWakhBW\"b31<%oM6)jcY9:;p2\\5E'k3Yr1,d";
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    // The envelope is read in full; the ACMS rows inside are not, so the
    // result takes the inner level.
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Airbus ACMS Report');
    expect(decodeResult.raw.label).toBe('H1');
    expect(decodeResult.raw.sublabel).toBe('DF');
    expect(decodeResult.raw.tail).toBe('F-HREV');
    // The A350 ACMS report inside is decoded by Label_H1_Airbus_ACMS.
    expect(decodeResult.raw.maintenance?.report).toBe('REP035');
    expect(decodeResult.raw.maintenance?.aircraft_type).toBe('A350');
    expect(decodeResult.raw.flight_number).toBe('FBU711');
    expect(decodeResult.raw.departure_icao).toBe('KSFO');
    expect(decodeResult.raw.arrival_icao).toBe('LFPO');
    // H01 is DD,MM,YY,hh,mm,ss: 08,12,19,06,58,42.
    expect(decodeResult.raw.day).toBe(8);
    expect(decodeResult.raw.month).toBe(12);
    expect(decodeResult.raw.message_timestamp).toBe(
      Date.UTC(2019, 11, 8, 6, 58, 42) / 1000,
    );
    expect(decodeResult.remaining.text).toContain('4000,00066,3,0,071/A10,');
    expect(decodeResult.formatted.items.length).toBe(11);
  });

  test('decodes partial message', () => {
    message.text =
      'T22!<<2>\/k&_k6:"c1!\'s.16q0U2odKk@|D,eVtdm+WF(#Ll8Dja==EY8V4KISInKk%((%5&@p?Z\\NSZ9tj[Xr0rXqe`+A(J,f[fotFmHmS';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('Unknown');
    expect(decodeResult.raw.label).toBe('H1');
    expect(decodeResult.raw.sublabel).toBe('DF');
    expect(decodeResult.raw.tail).toBe('ET-BAY');
    // cut short: the header announces more bytes than arrived
    expect(decodeResult.remaining.text).toBe('A350,000243,1,1,T/incomplete');
    expect(decodeResult.formatted.items.length).toBe(3);
  });

  test('decodes twice', () => {
    message.text =
      'T20!<<,B/k&,Z:/=Hs!\'iLt0/1h8|*KJNa__;Kes"hV\'&4]J&&&;"X/O6%0d7TMg5=d7\'gcZ:j"2EiA7k`-`$]f/<L\\63L-&,<Pi[2<O9p^t+Khl*&\\e^,*%4:H<-9Lm>r>q-b^jGP>WX4Dk3IrQ:U4%?]H$4HCd0Z(^Yq+lXXR!=niT!#;:5UAQ`JU@Bfn/*)TSu?G=LuOlLaFSmkGi]eE[!o&j@iX^g0r)T9!Ye)k6aOmSf`8G)8,hS5Fq_trW*!!';
    // decodes to label 80
    // 3D01 RMPSRV 2501/02 LEMD/MMUN .EC-NOI\n/LAV Y/CAB Y/MEDA N/SEC N/WAS N/WAT N/FUEL N/WCHRR 01/WCHRS --/WCHRC --/UMNR --/MAAS N\nBUENAS NOCHES, ETA 0055Z Y NOS HAN PEDIDO UNA WCHR QUE AL PARECER NO TENIAMOS CONSTANCIA DE ELLA, POR SI PODEIS PEDIRLO A OPS CUN. MUCHAS GRACIAS
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    // Label 80 reads the header and leaves the free text, so this is partial.
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe(
      'Airline Defined Position Report',
    );
    expect(decodeResult.raw.label).toBe('80');
    expect(decodeResult.raw.sublabel).toBeUndefined();
    expect(decodeResult.raw.tail).toBe('EC-NOI');
    expect(decodeResult.raw.text).toBeUndefined();
    expect(decodeResult.raw.flight_number).toBe('2501');
    expect(decodeResult.raw.departure_icao).toBe('LEMD');
    expect(decodeResult.raw.arrival_icao).toBe('MMUN');
    expect(decodeResult.raw.day).toBe(2);
    // the tail once: the envelope and the message name the same aircraft
    expect(decodeResult.formatted.items.length).toBe(6);
  });

  test('decodes a v1 ack PDU', () => {
    message.text = 'T.0&HDeF/kSD`2HWSQz[N>qp|';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('MIAM Acknowledgement');
    expect(decodeResult.raw.tail).toBe('JA06XJ');
    expect(decodeResult.raw.sequence_response).toBe(86);
  });

  test('decodes a v1 ack PDU with a dashed registration', () => {
    message.text = 'T.0&HDeF/jVEJ5tjckz\'O"1T|';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.tail).toBe('A7-ALG');
  });
  test('decodes a v1 nack as partial', () => {
    message.text = 'T.0&HDeF/kSD`2HWSQ&-)\\1[N>qp|';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.tail).toBe('JA06XJ');
    expect(decodeResult.remaining.text).toBe('result=nack');
  });

  test('ignores the spare bit after the acknowledged message number', () => {
    message.text = 'T.0&HDeF/kSD`2HWSRz[N>qp|';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.sequence_response).toBe(86);
  });

  test('marks an ack whose header announces more bytes as partial', () => {
    message.text = 'T.0&HDeG/kSD`2HWSQz[N>qp|';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.remaining.text).toBe('incomplete');
    expect(decodeResult.formatted.description).toBe('MIAM Acknowledgement');
    expect(decodeResult.raw.tail).toBe('JA06XJ');
    expect(decodeResult.raw.sequence_response).toBe(86);
  });

  describe('shared fixtures (miam-fixtures.json)', () => {
    const fixture = (name: string) =>
      fixtures.cases.find((c: { name: string }) => c.name === name)!;

    test('reads the H01, H02 and H03 blocks of an A350 report', () => {
      const r = plugin.decode({
        label: 'MA',
        text: fixture('v1_deflate_a350_rep216').text,
      });
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.formatted.description).toBe('Airbus ACMS Report');
      expect(r.raw.tail).toBe('N500ZZ');
      expect(r.raw.label).toBe('H1');
      expect(r.raw.sublabel).toBe('DF');
      expect(r.raw.maintenance?.report).toBe('REP216');
      // H03 names what triggered the report
      expect(r.raw.maintenance?.name).toBe(
        'FAILURE: TOO MUCH WASTE IN LEFT HAND TANK',
      );
      expect(r.raw.message_timestamp).toBe(
        Date.UTC(2026, 11, 8, 5, 58, 41) / 1000,
      );
      expect(r.raw.software_version).toBe('S0385,S0685,CDAU041024');
      // dashes before route and flight are entered
      expect(r.raw.departure_icao).toBeUndefined();
      expect(r.raw.flight_number).toBeUndefined();
      expect(r.formatted.items.filter((i) => i.code === 'TAIL').length).toBe(1);
      expect(r.remaining.text).toBe(
        'TB000000,81,01/216,81,01,2060,03728,3,0,010/A01,0,XXXXX,00600,X,1,0,1,011,011,1,1',
      );
    });

    test('reads the route of a report 081', () => {
      const r = plugin.decode({
        label: 'MA',
        text: fixture('v1_plain_a350_rep081').text,
      });
      expect(r.raw.tail).toBe('F-HZZA');
      expect(r.raw.departure_icao).toBe('KMCO');
      expect(r.raw.arrival_icao).toBe('LFPG');
      expect(r.raw.maintenance?.name).toBe('Airbus ACMS Report 081');
      expect(r.remaining.text).toBe(
        'TB000000,01,01/A06/0,7,+143400,-259100,0626300,4100,-570,246,109,X,3,4,0,0,51,48,87,47,88',
      );
    });

    test('removes every dot in front of the registration', () => {
      const r = plugin.decode({
        label: 'MA',
        text: fixture('v1_plain_two_dot_tail').text,
      });
      expect(r.raw.tail).toBe('B-LZZ');
      expect(r.raw.departure_icao).toBe('VHHH');
    });

    test('decodes a frame cut short up to its last whole block', () => {
      const r = plugin.decode({
        label: 'MA',
        text: fixture('v1_deflate_truncated').text,
      });
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.tail).toBe('D-AZZZ');
      expect(r.raw.departure_icao).toBe('KJFK');
      expect(r.raw.arrival_icao).toBe('EDDM');
      expect(r.raw.flight_number).toBe('DLH400');
      expect(r.raw.maintenance?.report).toBe('REP002');
      expect(r.remaining.text).toBe(
        'TB000000,02,04/002,02,04,5000,00931,3,0,080/H03,S/incomplete',
      );
    });

    test('marks a cut frame with nothing to decode yet as incomplete', () => {
      const c = fixture('v1_deflate_truncated_no_slash');
      const r = plugin.decode({ label: 'MA', text: c.text });
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.remaining.text).toBe(c.expected.inner_text + '/incomplete');
    });

    test('keeps the text of an undecoded cut frame as received', () => {
      const c = fixture('v1_deflate_truncated_undecoded');
      const r = plugin.decode({ label: 'MA', text: c.text });
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.label).toBe('Q9');
      expect(r.remaining.text).toBe(c.expected.inner_text + '/incomplete');
    });

    test('decodes a v2 PDU', () => {
      const r = plugin.decode({
        label: 'MA',
        text: fixture('v2_plain_label80').text,
      });
      expect(r.decoded).toBe(true);
      expect(r.raw.label).toBe('80');
      expect(r.raw.tail).toBe('EC-ZZZ');
      expect(r.raw.departure_icao).toBe('LEMD');
    });

    test('does not decode a message whose CRC fails', () => {
      const r = plugin.decode({
        label: 'MA',
        text: fixture('v1_bad_crc').text,
      });
      expect(r.decoded).toBe(true);
      expect(r.decoder.decodeLevel).toBe('partial');
      expect(r.raw.maintenance).toBeUndefined();
      expect(r.remaining.text).toBe(
        fixture('v1_bad_crc').expected.inner_text + '/crc failed',
      );
    });

    test('leaves a continuation block undecoded', () => {
      const r = plugin.decode({
        label: 'MA',
        text: fixture('continuation_block').text,
      });
      expect(r.decoded).toBe(false);
    });
  });
  test('keeps only the payload of an ascii85 frame whose header holds a /', () => {
    const r = plugin.decode({
      label: 'MA',
      text: 'T00!<<*J/l",V1Ggrj!!?D%3Ee6p&i<X6|_^L%d',
    });
    expect(r.decoded).toBe(true);
    expect(r.raw.miam_application).toBe('ZQ9Z42');
    expect(r.remaining.text).toBe('_^L%d/incomplete');
  });
});
