import miamFixtures from './testdata/miam-fixtures.json';
import { beforeEach, describe, expect, test } from '@jest/globals';
import {
  encryptedLength,
  MIAMCoreUtils,
  MIAMCoreV1Compression,
  MIAMCoreV2Compression,
} from './miam';

test('v1, compressed, acars', () => {
  const msg =
    "T32!<<,W/jVEJ5u(@\\!'s.16q/)<:-JXX|Q&a)r_CuOS?R65eRb:E8<DV/R('OXUd&Vsp5njIZhc3K&[\"hCafn>bHPILl$J-V*::RL,d]?So_4M_VS;Ln\"U,;8u?`,7j=ACsP@,t.rGoaFFQm1S7*'>kRs>,:u>X?oe2->Z-5`_Ztu,Fr.R(jR7>J^s-94:^OqFYrF][5q?tMocL[p%^T#7).P:W;.$4Ym1#&8iu%ac;%S_9i<e!Lp`bDFhu;eR!R&T>qkLZ_rC^NA6gllCR_sE-?$k^?N:'+";
  const decodeResult = MIAMCoreUtils.parse(msg);

  if (!decodeResult.decoded) {
    expect(decodeResult.decoded).toBe(true);
    return;
  }
  expect(decodeResult.message.data.version).toBe(1);
  expect(decodeResult.message.data.complete).toBe(true);
  expect(decodeResult.message.data.crcOk).toBe(true);
  expect(decodeResult.message.data.crc).toBe(0x1a764e3e);
  expect(decodeResult.message.data.compression).toBe(
    MIAMCoreV1Compression.Deflate,
  );
  expect(decodeResult.message.data.msgNum).toBe(86);
  expect(decodeResult.message.data.ackOptions).toBe(1);
  if (!decodeResult.message.data.acars) {
    expect(decodeResult.message.data.acars).toBeDefined();
    return;
  }
  expect(decodeResult.message.data.acars.tail).toBe('.A7-ANS');
  expect(decodeResult.message.data.acars.label).toBe('H1');
  expect(decodeResult.message.data.acars.sublabel).toBe('DF');
  expect(decodeResult.message.data.acars.mfi).toBe(undefined);
  expect(decodeResult.message.data.acars.text).toBe(
    'A350,000163,1,1,TB000000/REP054,03,01;H01,054,03,01,4210,00836,.A7-ANS,5,0,11,07,22,03,21,00,080/H02,' +
      'KDFW OTHH,QTR22G  ,S0285,S0485,T9400T0301/H03,Traffic Policing Failure/A10,XXXXXXXXXXXXXXXXXXXX,' +
      'XXXXXXXXXXXXXXXXXXXX,0000000001/A11,03,20,10,03,21,00/B10,XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX/' +
      'B11,0000000001,XXXXXXXXXX/C10,XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX/C11,0000000000,XXXXXXXXXX/D10,' +
      'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX/D11,0000012401,XXXXXXXXXX/E10,XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX/' +
      'E11,0000000000,XXXXXXXXXX/F10,XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX/F11,0000000000,XXXXXXXXXX/:',
  );
});

test('v2, uncompressed, non-acars', () => {
  const msg = 'T-3!YPJ?0L8c"VuQet|KJFK,KBOS,CYHZ,KPHL';
  const decodeResult = MIAMCoreUtils.parse(msg);
  if (!decodeResult.decoded) {
    expect(decodeResult.decoded).toBe(true);
    return;
  }
  expect(decodeResult.message.data.version).toBe(2);
  expect(decodeResult.message.data.msgNum).toBe(9);
  expect(decodeResult.message.data.ackOptions).toBe(0);
  expect(decodeResult.message.data.compression).toBe(
    MIAMCoreV2Compression.None,
  );
  expect(decodeResult.message.data.crcOk).toBe(true);
  expect(decodeResult.message.data.crc).toBe(0x38a8);
  if (!decodeResult.message.data.non_acars) {
    expect(decodeResult.message.data.non_acars).toBeDefined();
    return;
  }
  expect(decodeResult.message.data.non_acars.appId).toBe('0AW');
  expect(decodeResult.message.data.non_acars.text).toBe('KJFK,KBOS,CYHZ,KPHL');

  expect(decodeResult.message.data.acars).toBe(undefined);
});

test('v1, compressed, acars, incomplete', () => {
  const msg =
    "T12!<<B[67joO3AE3:!'s.16q2Tb:9FQs|X]eG[j2M]0.rudB<$2(Xj>:Whn0'KEp#_@kN+<G'I.G-DIX^RW,uJ,M,&9<XO?406A(Bnse^_UPF+su$OC:KOI/*p=F8Gh5:Or%)B`e/.%tN-jYGidD%+[OhHG_Wc9K^E3Skpit$/,N);FlMj%g)Orhs^\"es8)BPa6C51Im?a^0@S64/";
  const decodeResult = MIAMCoreUtils.parse(msg);

  if (!decodeResult.decoded) {
    expect(decodeResult.decoded).toBe(true);
    return;
  }
  expect(decodeResult.message.data.version).toBe(1);
  expect(decodeResult.message.data.complete).toBe(false);
  expect(decodeResult.message.data.crcOk).toBe(false);
  expect(decodeResult.message.data.crc).toBe(0x7d8e4eae);
  expect(decodeResult.message.data.compression).toBe(
    MIAMCoreV1Compression.Deflate,
  );
  expect(decodeResult.message.data.msgNum).toBe(20);
  expect(decodeResult.message.data.ackOptions).toBe(1);
  if (!decodeResult.message.data.acars) {
    expect(decodeResult.message.data.acars).toBeDefined();
    return;
  }
  expect(decodeResult.message.data.acars.tail).toBe('B-18910');
  expect(decodeResult.message.data.acars.label).toBe('H1');
  expect(decodeResult.message.data.acars.sublabel).toBe('DF');
  expect(decodeResult.message.data.acars.mfi).toBe(undefined);
  expect(decodeResult.message.data.acars.text).toBe(
    'A350,000130,1,1,TB000000/REP019,24,02;H01,019,24,02,6400,00175,B-18910,3,0,03,11,19,08,07,01,070/H02,NZAA YBBN,CAL054  ,S02',
  );
});

describe('MIAM shared fixtures (miam-fixtures.json)', () => {
  for (const c of miamFixtures.cases) {
    test(c.name, () => {
      const r = MIAMCoreUtils.parse(c.text);
      const e = c.expected as Record<string, unknown>;
      expect(r.decoded).toBe(e.decoded);
      if (!r.decoded) return;
      const pdu = r.message.data;
      expect(pdu.version).toBe(e.version);
      expect(pdu.msgNum).toBe(e.msg_num);
      expect(pdu.compression === 1).toBe(e.compressed);
      expect(pdu.crc >>> 0).toBe(e.crc);
      expect(pdu.crcOk).toBe(e.crc_ok);
      expect(pdu.complete).toBe(e.complete);
      expect(pdu.acars?.label).toBe(e.label);
      expect(pdu.acars?.sublabel).toBe(e.sublabel);
      expect(
        (pdu.acars?.tail ?? '').replace(/\./g, '').trim() || undefined,
      ).toBe(e.tail);
      expect(pdu.acars?.text).toBe(e.inner_text);
    });
  }
});

describe('base-41 single transfers', () => {
  const pdu = (text: string) => {
    const r = MIAMCoreUtils.parse(text);
    if (!r.decoded) throw new Error(r.error);
    return r.message.data;
  };

  test('v2, deflated, non-ACARS application', () => {
    const p = pdu(
      'TBB0C:01X7EVD0YMYO/23:Q*KJLG1Y1TDJX*ER)1DTI6Q55HIF35BAB29NU*OIWZVEC91GJ*3J*ZGIIB0UKSGH9ESCMO8*H5K(V706A',
    );
    expect(p.version).toBe(2);
    expect(p.msgNum).toBe(8);
    expect(p.compression).toBe(MIAMCoreV2Compression.Deflate);
    expect(p.crcOk).toBe(true);
    expect(p.complete).toBe(true);
    expect(p.non_acars).toEqual({
      appId: '0TU',
      text: '04EP24ENGMEDDMN58473E01018017503341M540259083GXXXX2500B03QR',
    });
  });

  test('an encrypted body gives its size, not text', () => {
    const p = pdu(
      'TBB0D300Q7L0C)*Q7*/1M01LYMUEOZWESHWH:EVH07ZW+IKKB2H)3*FAF19VYNI5WJW:KLQDP)I3GRPVASYLTT)UOM47(5U69(:L4Z2XWNZU354H7M5JPBM35Z4WQY+7KDL2*GKXFJ4LXB(QP15Z56QVWPUD70HDH2D',
    );
    expect(p.compression).toBe(MIAMCoreV2Compression.None);
    expect(p.crcOk).toBe(true);
    expect(p.non_acars).toEqual({ appId: '1TU', encrypted: { length: 64 } });
  });

  test('a body that stops inside a word is incomplete', () => {
    const p = pdu(
      'TAB0C)01X7EVC*DJK9/GTQTGDTNK2L5YFI:H5V7WFQANU96LJJXCPU*BGY)AVKU2OH*:SU:U1J+96)OXF:QPO(+VS9UOKS0T5P5C0IZALZ19KAQESSLXG547ZCTRUI5H7N2K:W9O6426HBCG5UWI5PZO:NZSBKZN6UN394XUI)H8Z(ZX3852)Q1+1YZEEUMT1(9Q)Q6(U+O:FL',
    );
    expect(p.complete).toBe(false);
    expect(p.crcOk).toBe(false);
    expect(p.non_acars?.text?.startsWith('04EP21LGAVEDDF')).toBe(true);
  });

  test('v2, LZMA (compression 2)', () => {
    const p = pdu(
      'TBB0CU03V7ERDGESW4/E6S035069)+H)+H)+H)Y83OAT)07I+ZHARX+ZVSN47:8)MI65YJ0W2VT):UGLQVC7O)2FD*MRCON*2F(F832SR9ZXRC+NS831C6N)2RVLXB*4153RFHBP)+GEX(000',
    );
    expect(p.compression).toBe(MIAMCoreV2Compression.LZMA);
    expect(p.crcOk).toBe(true);
    expect(p.complete).toBe(true);
    expect(p.non_acars).toEqual({
      appId: '0PW',
      text: '/WD380,ABCDE,230028,380M50./WD340,ABCDE,231030,340M44./WD300,ABCDE,232031,300M36./DD100024006.',
    });
  });

  test('a frame with no body', () => {
    const p = pdu('T.B0EC00A7EPAEN)Y8/');
    expect(p.crcOk).toBe(true);
    expect(p.non_acars).toEqual({ appId: '0NC' });
  });

  test('rejects a header that is not base 41', () => {
    expect(MIAMCoreUtils.parse('TBBabc/').decoded).toBe(false);
  });
});

describe('encryptedLength', () => {
  const envelope = (ct: number, trailer = true) => {
    const inner = [0x0a, 16, ...new Array(16).fill(7), 0x10, 1, 0x1a, 1, 0x41];
    const out = [
      0x0a,
      inner.length,
      ...inner,
      0x12,
      ct,
      ...new Array(ct).fill(9),
    ];
    if (trailer) out.push(0x1a, 2, 1, 2);
    return Uint8Array.from(out);
  };

  test('reads the ciphertext size of an envelope', () => {
    expect(encryptedLength(envelope(32))).toBe(32);
    expect(encryptedLength(envelope(16, false))).toBe(16);
  });

  test('rejects anything else', () => {
    expect(encryptedLength(envelope(30))).toBeUndefined(); // not whole blocks
    expect(
      encryptedLength(new TextEncoder().encode('04EP24ENGM')),
    ).toBeUndefined();
    expect(encryptedLength(envelope(32).subarray(0, 40))).toBeUndefined();
  });
});
