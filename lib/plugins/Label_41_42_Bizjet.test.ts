import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { AOC_CIPHER_UNREAD } from '../utils/aoc_cipher_tables';
import { Label_41_42_Bizjet } from './Label_41_42_Bizjet';

// Messages from received traffic, November 2026.
describe('Label_41_42_Bizjet', () => {
  let plugin: Label_41_42_Bizjet;

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_41_42_Bizjet(decoder);
  });

  const decode = (label: string, text: string) =>
    plugin.decode({ label, text });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-41-42-bizjet');
    expect(plugin.qualifiers()).toEqual({ labels: ['41', '42'] });
  });

  test('decodes a keyed MSG02 uplink', () => {
    const r = decode(
      '41',
      'MSG0208ZeLLLYtZx=uu:y=Z\r\n\\P|yfmBuJqs,u|unf:A:d7u\nsqB7=,:dm?d=ZBR\\dBWsq7|m|squB:d=B=j,=Wm=7B?q7=dB=P=R:m=7BW|yuB:q7B?qd=umd|Wm=7BRu0J[BP|yfmB~|q7uB0Ps~Bs?mBs\\Bmf=Bus?mf[\r\n\r\n=qBds?m=ZB:\\m=dB:BuxssmfBWd?|u=ZBmf=B =mBumd=:xB',
    );
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Uplink Message');
    expect(r.raw.message_type).toBe('MSG02');
    expect(r.raw.table_key).toBe(8);
    expect(r.raw.message_timestamp).toBe(20 * 86400 + 19 * 60);
    expect(r.raw.message_kind).toBe('MESSAGE');
    expect(r.raw.text).toMatch(
      /^\r\nFLIGHT SYNOPSIS\/HAZARDS\nON DEPARTURE, VFR/,
    );
    expect(r.remaining.text).toBeUndefined();
  });

  test('decodes a plain MSG01 with no key', () => {
    const r = decode('41', 'MSG01,200008,MESSAGE,GIVE ME A CALL BACK\r\n');
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.table_key).toBe(0);
    expect(r.raw.message_timestamp).toBe(20 * 86400 + 8 * 60);
    expect(r.raw.text).toBe('GIVE ME A CALL BACK\r\n');
  });

  test('decodes a plain MSG02 with no key', () => {
    const r = decode(
      '41',
      'MSG02,302055,MESSAGE,30-NOV-26 20:55Z\n\tFR: GDFS\n\tTO: T7ARG\n\tEMAIL SENT TO OPS',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('MSG02');
    expect(r.raw.table_key).toBe(0);
    expect(r.raw.message_kind).toBe('MESSAGE');
    expect(r.raw.text).toMatch(/^30-NOV-26 20:55Z\n\tFR: GDFS\n/);
  });

  test('reports a message that ends inside the kind as cut', () => {
    const r = decode('41', 'MSG01,301200,MESSAGE');
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.message_kind).toBeUndefined();
    expect(r.raw.part_cut).toBe(true);
    expect(r.raw.text).toBe('MESSAGE');
  });

  test('decodes a keyed MSG01', () => {
    const r = decode(
      '41',
      'MSG0101b~llEE?b@644y26b_S(l66by11gD_IFgC1_b"b"b~ls_*Ds~L0lEPE?^\n\tCF*@P02IC4\n\t00H*P0_S(l66\n\tC\\G25H01\\y_0ZI(LLLb0dGyIsd4yD0A~ll^06HIb0G40_*n0yDyG\\yc\\60C*F0F6#y\\\\',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.table_key).toBe(1);
    expect(r.raw.text).toMatch(
      /^N380EE,APP_VNDR_FPN,\*,\*,20-NOV-26 05:59Z\n\tFROM: GDFS/,
    );
  });

  test('reads "#" and "*" in a keyed body', () => {
    const r = decode(
      '41',
      'MSG0208ZL`YYvYZx=uu:y=Z\n\t\\dCB~?7|B\n\tmsCB0av:,\n\tAufWB,05vLe',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.table_key).toBe(8);
    expect(r.raw.text).toBe('\n\tFR: WUDI \n\tTO: B65AP\n\tZSHC PB#502');
  });

  test('decodes key 00 as plain text', () => {
    const r = decode(
      '41',
      'MSG0200,200324,MESSAGE,KSAN DATIS WILL NO LONGER AUTO UPDATE',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('MSG02');
    expect(r.raw.table_key).toBe(0);
    expect(r.raw.text).toBe('KSAN DATIS WILL NO LONGER AUTO UPDATE');
  });

  test('decodes a label 42 terminal weather reply', () => {
    const r = decode('42', 'TWX02067 ggg9C7dooM;"L46;DO\r\n;9\r\n');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Terminal Weather Reply');
    expect(r.raw.message_type).toBe('TWX02');
    expect(r.raw.table_key).toBe(6);
    expect(r.raw.message_kind).toBe('YBBN TERM WX');
  });

  test('decodes a label 42 winds aloft reply', () => {
    const r = decode(
      '42',
      'WTA0202I-m30mAI4:::$/krtEI\r\n4:::$*;1Xq|Ee$-m,,,,\r\n3A,,,$-Q)&,0]$$$73m\r\n-m,,,$-Q-&,mQ$$$7-)\r\n0,,,,$-Q3&,Q9$$$7m0\r\n0m,,,$-m)&,99$$$7Q-\r\n0),,,$-Q-&,A,$$$79-\r\nmQ,,,$-Q,&,9A$$$799\r\n',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Winds Aloft Reply');
    expect(r.raw.message_kind).toBe('UBBB WINDS');
    expect(r.raw.text).toMatch(
      /^\r\nUBBB FORECAST 240000\r\n18000 259\/037   -14/,
    );
  });

  test('decodes a label 42 SIGMET reply', () => {
    const r = decode(
      '42',
      "SIG0201b~SAEl(b4G2@6H4b\n\td51_sHD4y\n\t\n\td^n`0d^@y0H9^404G2@6H02*\\C0A(0Dy\\GI0~SASEEj~SAqEE0dd#Gs\n\t\n\t_6n0`*Fd0*#6y_G#0CGF0@Gy@G0*#6y_G#0CGF04y_09My_0*#6y_G#0CGF0CF$\n\t\n\tH40*c40yH0ASEE^0nG0_~(S'0nlL(Al0s0_~~~L0nlL~Sq0s0_~AAl0nlL~~?0s\n\t\n\t_~lEL0nlLql'0s0_~'ll0nlLq~E0s0_~L~?0nlqlAA0s0_~(S'0nlL(AlO0H*1\n\t\n\tC\\'llO0@*D0__60AldHO0_#O\n\td^n`0d^@y04G2@6H0dG\\*0'0Dy\\GI0~SA'E~j~SA(E~0dd#Gs\n\t_6n0`*Fd0*#6y_G#0CGF0@Gy@G0*#6y_G#0CGF0CF$0H40*c40yH0A'E~^0nG\n\t_SLS?0nlqA~l0s0_SSAA0nlLq'?0s0_~ElE0nlqSES0s0_~EEq0nlqLl~0s0_SASq\n\tnlq~Sq0s0_SLS?0nlqA~lO0H*10C\\S(lO0@*D06_60~EdHO0_#O\n\t",
    );
    expect(r.formatted.description).toBe('SIGMET Reply');
    expect(r.raw.message_kind).toBe('SIGMETS');
    expect(r.raw.text).toContain(
      'KZWY KZMA TJZS SIGMET GOLF 18 VALID 231355/231755',
    );
  });

  test('decodes a label 42 weather reply', () => {
    const r = decode('42', 'MWX0207)4M;<4D)l5{6%-]y(?%T7)y$6!%OE$s$Y $x ]');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Weather Reply');
    expect(r.raw.message_type).toBe('MWX02');
    expect(r.raw.table_key).toBe(7);
    expect(r.raw.message_kind).toBe('KCGF METRO WX');
    expect(r.raw.text).toBe('TAF: UNAVAILABLE');
  });

  test('decodes a version 01 terminal weather reply with its date', () => {
    const r = decode(
      '42',
      'TWX0102I3330-930-,Q)IeX1s$/`$$$I/kIok|tIsXe|1_$sXe|1$ok|t$30-,Q-<$0m,,]oe$3,Es$:or,mQ$,)&,,$|-)]0$1so$|;-$EvN,99$e,,)m,,,,$Q0,33$+$$e|*_$e|*$ok|t$303]0m<$303A&3m-m$00,3-O-3oe$N9Es$:or,mQ$*s30-0,,$0Q,,)oe$N9Es$Eqe,9,$*',
    );
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.message_type).toBe('TWX01');
    expect(r.raw.table_key).toBe(2);
    expect(r.raw.message_date).toBe('2026-11-13');
    expect(r.raw.message_timestamp).toBe(13 * 86400 + 20 * 3600 + 59 * 60);
    expect(r.raw.message_kind).toBe('TERM WX');
    // The METAR maintenance mark before the TAF.
    expect(r.raw.text).toContain('T00940000 53011 $  TAF: TAF KIAD');
  });

  test('keeps both parts when a second header cuts the first', () => {
    const r = decode(
      '41',
      'MSG0208ZeYYaYvZx=uu:y=Z\r\n,7WBqac`xm\r\nz0s|*zu W\r\n*:mWBWP=:d:qW=*\r\nWPdB:uB\\|P=7\r\n*\\|P=7B\\P|yfmB,P:q*\r\nz0s|BfJR:PBd=sBWf0P|B0d|jj`\r\nzu W\r\n*d=x:dzu*\r\nqsBu|7\r\n\\PJBd?q~:JBf=:7|qy\r\nx:|qm:|qBYaLLL\\m\r\n=j,B`}LBYLBx|qB:\\mB7,Z7,\\diBMSG02067 ..f.)76L55x?L7\r\nSas?<";caxM;xg)f`;*3oEs;2;35I_R;SE4;"xsa;Mf:96";s5;x[xsaxoaL;SE4;4L_xaa\r\n',
    );
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('partial');
    const parts = r.raw.parts as {
      key: number;
      complete: boolean;
      text: string;
    }[];
    expect(parts.length).toBe(2);
    expect(parts[0]).toMatchObject({ key: 8, complete: false });
    expect(parts[0].text).toContain('PDC N684MT');
    expect(parts[1]).toMatchObject({ key: 6, complete: true });
    expect(parts[1].text).toContain('FLIGHT PLAN A0569 (KBOI - KSJC)');
    expect(r.raw.text).toBe(parts[0].text);
  });

  test('reports unread table positions as partial', () => {
    const r = decode(
      '41',
      'MSG0108ZYtY}L`Zx=uu:y=Zq}Ke0yZW7|x:dW:qmsq|sX0=d~|q7[WZsxZbZu?0 CBd=CBq}Ke0y\r\nd=qm:PBW:duB:d=Bsqu|m=B:q7B~|PPB0=B,P:q=u|7=GBW7Bgmf|uB=*x:|PBx:J\r\nWsqm:|qB|q\\sdx:m|sqBmf:mB|uBWsq\\|7=qm|:PBsdB,d|R|P=y=7[B|\\BJs?B:d=Bqsm\r\nmf=',
    );
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.text).toContain(
      `PLANESIDE${AOC_CIPHER_UNREAD} CD ${AOC_CIPHER_UNREAD}THIS E-MAIL`,
    );
  });

  test.each([
    ['day 32', 'MSG01,321200,MESSAGE,TEST'],
    ['day 00', 'MSG01,001200,MESSAGE,TEST'],
    ['hour 24', 'MSG01,302400,MESSAGE,TEST'],
    ['minute 60', 'MSG01,301260,MESSAGE,TEST'],
    ['a cut header', 'MSG01,3012'],
    ['a key above 09', 'MSG0212,301200,MESSAGE,TEST'],
    ['a part not at the start', 'XMSG01,301200,MESSAGE,TEST'],
    ['another airline on label 41', 'INR,221156,  GATE:514'],
  ])('does not decode %s', (_, text) => {
    const r = decode('41', text);
    expect(r.decoded).toBe(false);
    expect(r.decoder.decodeLevel).toBe('none');
    expect(r.remaining.text).toBe(text);
  });

  test('does not decode label 41 MSG0x text on another label', () => {
    expect(
      decode('44', 'MSG01,200008,MESSAGE,GIVE ME A CALL BACK\r\n').decoded,
    ).toBe(false);
  });

  test('MessageDecoder routes these labels here', () => {
    const md = new MessageDecoder();
    expect(
      md.decode({
        label: '41',
        text: 'MSG0208ZeLLLYtZx=uu:y=Z\r\n\\P|yfmBuJqs,u|unf:A:d7u\nsqB7=,:dm?d=ZBR\\dBWsq7|m|squB:d=B=j,=Wm=7B?q7=dB=P=R:m=7BW|yuB:q7B?qd=umd|Wm=7BRu0J[BP|yfmB~|q7uB0Ps~Bs?mBs\\Bmf=Bus?mf[\r\n\r\n=qBds?m=ZB:\\m=dB:BuxssmfBWd?|u=ZBmf=B =mBumd=:xB',
      }).decoder.name,
    ).toBe('label-41-42-bizjet');
    expect(
      md.decode({ label: '42', text: 'TWX02067 ggg9C7dooM;"L46;DO\r\n;9\r\n' })
        .decoder.name,
    ).toBe('label-41-42-bizjet');
  });
});
