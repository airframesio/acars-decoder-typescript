import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_44_Bizjet } from './Label_44_Bizjet';

// Messages from received traffic, December 2026.
describe('Label_44_Bizjet', () => {
  let plugin: Label_44_Bizjet;

  beforeEach(() => {
    plugin = new Label_44_Bizjet(new MessageDecoder());
  });

  const decode = (text: string) => plugin.decode({ label: '44', text });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-44-bizjet');
    expect(plugin.qualifiers()).toEqual({
      labels: ['44'],
      preambles: ['01', '02', '03', '04', '05', '06', '07', '08', '09'],
    });
  });

  test('decodes a POS03 report (key 08)', () => {
    // https://app.airframes.io/messages/8416172809
    const message = {
      label: '44',
      text: '08,suL}Zqec}`c~LcYevcZ`}LZzmx0ZzyWJZYeYYZeLvaZeeLcZLY`[L',
    };
    const r = plugin.decode(message);

    // POS03,N28348W081258,430,KTMB,KGCY,1211,2056,2208,014.0
    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe('label-44-bizjet-label-44-pos');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Position Report');
    expect(r.message).toBe(message);
    expect(r.raw.table_key).toBe(8);
    expect(r.raw.position).toEqual({ latitude: 28.58, longitude: -81.43 });
    expect(r.raw.altitude).toBe(43000);
    expect(r.raw.departure_icao).toBe('KTMB');
    expect(r.raw.arrival_icao).toBe('KGCY');
    expect(r.raw.month).toBe(12);
    expect(r.raw.day).toBe(11);
    expect(r.raw.message_timestamp).toBe(20 * 3600 + 56 * 60);
    expect(r.raw.eta_time).toBe(22 * 3600 + 8 * 60);
    expect(r.raw.fuel_in_tons).toBe(14);
    expect(r.formatted.items).toContainEqual({
      type: 'table_key',
      code: 'KEY',
      label: 'Table Key',
      value: '08',
    });
  });

  // One position report under each key.
  test.each([
    // https://app.airframes.io/messages/8423194365
    [
      1,
      "011*4lAb_SA'?(nlq(A(Eb'qlbd@GybdH6cbA~A~bAASSbASASbllqO~",
      'KMIA',
      'KTEB',
      47000,
    ],
    // https://app.airframes.io/messages/8423198158 (fuel `12.3 `)
    [
      2,
      '02N;E,3Irmm,,9X,-9,3AIm,,I;s*YIXOEEI3-3-I3300I3m-QI3-T0$',
      'OMFJ',
      'EGSS',
      40000,
    ],
    // https://app.airframes.io/messages/8423204737
    [
      3,
      '03m0>xJqLD(xJefxxtJt-qtD(q+oHHq+o!1qt(t(qttJ-qt(xDqxxt$-',
      'EGCC',
      'EGLF',
      15200,
    ],
    // https://app.airframes.io/messages/8423078223
    [
      4,
      "04p=G'mVNF'!Fm('':F\\:V\\:'VqGlqV(rqrV\\!\\!V\\\\!!V\\\\F!V''\\#\\",
      'LSZL',
      'EDLD',
      18000,
    ],
    // https://app.airframes.io/messages/8423162219
    [
      5,
      '05JO4jd)]Cj9`eXjjjueC)xex)}4h})Xh22)x9x9)xxdj)xxC`)jjx7u',
      'LSGL',
      'EGHH',
      18100,
    ],
    // https://app.airframes.io/messages/8422951770
    [
      6,
      '06cE5gC7M9:C()Lg.)):)7 9g7a3"o7a5A57. . 7...g7. .97gg , ',
      'LKTB',
      'LSZS',
      24000,
    ],
    // https://app.airframes.io/messages/8422998799
    [
      7,
      '07*?X.4)E0DmM.T;.<<4<)m0.)-(?5)lx6Y);4;4);;;<);0;D).;4+4',
      'MROC',
      'KBFI',
      43000,
    ],
    // https://app.airframes.io/messages/8423190931
    [
      8,
      '08,suL}Zq}eeae~LtvL`tZ}t}Zz:7uZzs,\\ZYeYeZYY}eZY}eLZLYY[e',
      'KADS',
      'KOPF',
      39300,
    ],
    // https://app.airframes.io/messages/8423154585
    [
      9,
      '09|\\L4hc+66NZhG4hN6N8cNNZc-Ln%c\\.0oc8h8hc88hZc8NB1c4h454',
      'LSZH',
      'OMDW',
      44900,
    ],
  ])('decodes a position report under key 0%i', (key, text, dep, arr, alt) => {
    const r = decode(text);
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.decoder.name).toBe('label-44-bizjet-label-44-pos');
    expect(r.raw.table_key).toBe(key);
    expect(r.raw.departure_icao).toBe(dep);
    expect(r.raw.arrival_icao).toBe(arr);
    expect(r.raw.altitude).toBe(alt);
    expect(r.raw.fuel_in_tons).toBeGreaterThan(0);
    expect(r.remaining.text).toBeUndefined();
  });

  test('decodes an ETA report with no comma before the position', () => {
    // https://app.airframes.io/messages/8419450245
    // ETA01N39100W076463,430,KTEB,KCLT,1212,0341,0426,010.4
    const r = decode('02Xe|,3r0)3,,/,]9m90Im0,IoeX:IoqveI3-3-I,0m3I,m-9I,3,Tm');
    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe('label-44-bizjet-label-44-eta');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('ETA Report');
    expect(r.raw.position).toEqual({
      latitude: 39 + 10 / 60,
      longitude: -(76 + 46.3 / 60),
    });
    expect(r.raw.altitude).toBe(43000);
    expect(r.raw.departure_icao).toBe('KTEB');
    expect(r.raw.arrival_icao).toBe('KCLT');
    expect(r.raw.fuel_remaining).toBe(10.4);
  });

  test('decodes an OFF report', () => {
    // https://app.airframes.io/messages/8422246614
    // OFF03,N59379E017524,ESSB,ESNU,1212,0947,1047,003.8
    const r = decode("01*CClSb_E?Sq?6lAqE~'b644cb64_MbA~A~bl?'qbAl'qbllSO(");
    expect(r.decoder.name).toBe('label-44-bizjet-label-44-off');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Off Runway Report');
    expect(r.raw.departure_icao).toBe('ESSB');
    expect(r.raw.arrival_icao).toBe('ESNU');
  });

  test('decodes an ON report', () => {
    // https://app.airframes.io/messages/8418858041
    // ON02,N40512W074036,KBWI,KTEB,1212,0212,011.0
    const r = decode("01*_l~b_'lEA~nlq'lSLbdcnGbdH6cbA~A~bl~A~blAAOl");
    expect(r.decoder.name).toBe('label-44-bizjet-label-44-on');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('On Runway Report');
    expect(r.raw.arrival_icao).toBe('KTEB');
  });

  test('decodes an IN report', () => {
    // https://app.airframes.io/messages/8418367635
    // IN02,N38581W077271,KCAK,KIAD,1212,0103,008.2
    const r = decode('01G_l~b_S(E(Anlqq~qAbd#ydbdGyIbA~A~blAlSbll(O~');
    expect(r.decoder.name).toBe('label-44-bizjet-label-44-in');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('In Gate Report');
    expect(r.raw.arrival_icao).toBe('KIAD');
  });

  test('shows a top of climb report as text', () => {
    // https://app.airframes.io/messages/8422797228
    const r = decode(
      "01H*#lSb_''ELl6lAlll~b~(lb\\G@\\b\\GFybA~A~bAlEEbAA~(bllEO?",
    );
    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe('label-44-bizjet');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.formatted.description).toBe('Top of Climb Report');
    expect(r.raw.table_key).toBe(1);
    expect(r.raw.text).toBe(
      'TOC03,N44560E010002,280,LIML,LIRA,1212,1055,1128,005.9',
    );
  });

  test('shows an out gate report as text', () => {
    // https://app.airframes.io/messages/8422605058
    const r = decode('08s?mL}ZqvLv`K=LLv`aLZ=f0zZ=yy,ZYeYeZYL}LZLL`[}');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.formatted.description).toBe('Out Gate Report');
    expect(r.raw.text).toBe('OUT03,N50547E005460,EHBK,EGGP,1212,1030,004.3');
  });

  test('shows another event as text', () => {
    // https://app.airframes.io/messages/8422757055
    const r = decode(
      '07XO-.;)E<;.<<T...mM4);.M)_)_)]{ 6)?xl});4;4);.<;))EXy)O ])).0)444)4;D);k);D',
    );
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.formatted.description).toBe('Unknown Report');
    expect(r.raw.text).toBe(
      'SUM01,N51055W000472,107,Y,Y,EGLF,OBKH,1212,1051,,NST,ULE,,03,222,218,19,18',
    );
  });

  test('reads GRD as on the ground', () => {
    // https://app.airframes.io/messages/8417040244
    // POS03,N37308W122150,GRD,KSQL,KTRK,1211,2220,2304,001.8
    const r = decode(
      '08,suL}Zq}K}Lc~YeeYvLZyd7ZzuiPZzmdzZYeYYZeeeLZe}L`ZLLY[c',
    );
    expect(r.decoded).toBe(true);
    expect(r.raw.altitude).toBe(0);
  });

  test('reads a negative altitude on the ground', () => {
    // https://app.airframes.io/messages/8374366207 (PC-12 at KTPF)
    // POS03,N27548W082270,-01,KTPF,KEYW,1208,1717,1823,002.3
    const r = decode(
      '08,suL}ZqeKv`c~LceeKLZ*LYZzm,\\Zz=J~ZYeLcZYKYKZYce}ZLLe[}',
    );
    expect(r.decoded).toBe(true);
    expect(r.raw.altitude).toBe(-100);
  });

  test('leaves out fuel sent as asterisks', () => {
    // https://app.airframes.io/messages/8417276984
    // POS03,N40569W074458,284,KBGR,KJYO,1211,2246,2312,*****
    const r = decode(
      '08,suL}Zq`Lvat~LK``vcZec`Zz0ydZz JsZYeYYZee`aZe}YeZbbbbb',
    );
    expect(r.decoded).toBe(true);
    expect(r.raw.fuel_in_tons).toBeUndefined();
  });

  test('leaves out airports sent as asterisks; east longitude', () => {
    // https://app.airframes.io/messages/8414332417
    // POS03,N44100E021513,204,*,*,1211,1822,1839,000.5
    const r = decode('08,suL}Zq``YLL=LeYvY}ZeL`ZbZbZYeYYZYceeZYc}tZLLL[v');
    expect(r.decoded).toBe(true);
    expect(r.raw.position?.longitude).toBeGreaterThan(0);
    expect(r.raw.departure_icao).toBeUndefined();
    expect(r.raw.arrival_icao).toBeUndefined();
  });

  test('trims a space-padded three-character airport', () => {
    // https://app.airframes.io/messages/8415975763
    // POS03,N40382W082562,265,KARG,8D4 ,1211,2047,2154,001.6
    const r = decode(
      '08,suL}Zq`Y}cY~LcavecZeaLZz:dyZc7`BZYeYYZeL}tZeLv`ZLLe[a',
    );
    expect(r.raw.departure_icao).toBe('KARG');
    expect(r.raw.arrival_icao).toBe('8D4');
  });

  test('decodes a south latitude', () => {
    // https://app.airframes.io/messages/8408020433
    // POS03,S16031W045021,450,SBGL,SBMQ,1211,0919,1151,004.1
    const r = decode(
      '08,suL}ZuYaL}Y~L`vLeYZ`vLZu0yPZu0xiZYeYYZLtYtZYYvYZLL`[Y',
    );
    expect(r.raw.position?.latitude).toBeLessThan(0);
    expect(r.raw.arrival_icao).toBe('SBMQ');
  });

  test('shows a report with an extra field as text', () => {
    // 8416172809 with a trailing Z (comma): the fields would be read one place off.
    const r = decode(
      '08,suL}Zqec}`c~LcYevcZ`}LZzmx0ZzyWJZYeYYZeLvaZeeLcZLY`[LZ',
    );
    expect(r.decoder.name).toBe('label-44-bizjet');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.position).toBeUndefined();
    expect(r.raw.text).toBe(
      'POS03,N28348W081258,430,KTMB,KGCY,1211,2056,2208,014.0,',
    );
  });

  test('does not decode text that is not a keyed report', () => {
    // https://app.airframes.io/messages/8418773754
    for (const text of ['0200,0150,', '08,HELLO WORLD']) {
      const r = decode(text);
      expect(r.decoded).toBe(false);
      expect(r.decoder.decodeLevel).toBe('none');
      expect(r.remaining.text).toBe(text);
    }
  });

  test('MessageDecoder routes keyed reports here and plain ones past it', () => {
    const decoder = new MessageDecoder();
    const keyed = decoder.decode({
      label: '44',
      text: '08,suL}Zqec}`c~LcYevcZ`}LZzmx0ZzyWJZYeYYZeLvaZeeLcZLY`[L',
    });
    expect(keyed.decoder.name).toBe('label-44-bizjet-label-44-pos');
    const plain = decoder.decode({
      label: '44',
      text: '00POS03,N28348W081258,430,KTMB,KGCY,1211,2056,2208,014.0',
    });
    expect(plain.decoder.name).toBe('label-44-pos');
    expect(plain.raw.position).toEqual(keyed.raw.position);
  });
});
