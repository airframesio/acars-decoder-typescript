import { ascii85Decode } from './ascii85';
import { base41Decode } from './base41';
import { inflateData } from './compression';
import { lzmaAlone } from './lzma';

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

enum MIAMVersion {
  V1 = 1,
  V2 = 2,
}

enum MIAMFid {
  SingleTransfer = 'T',
  FileTransferRequest = 'F',
  FileTransferAccept = 'K',
  FileSegment = 'S',
  FileTransferAbort = 'A',
  XOFFIndication = 'Y',
  XONIndication = 'X',
}

enum MIAMCorePdu {
  Data = 0,
  Ack = 1,
  Aloha = 2,
  AlohaReply = 3,
}

enum MIAMCoreApp {
  ACARS2Char = 0x0,
  ACARS4Char = 0x1,
  ACARS6Char = 0x2,
  NonACARS6Char = 0x3,
}

export enum MIAMCoreV1Compression {
  None = 0x0,
  Deflate = 0x1,
}

export enum MIAMCoreV2Compression {
  None = 0x0,
  Deflate = 0x1,
  LZMA = 0x2,
}

const MIAMCoreV1CRCLength = 4;
const MIAMCoreV2CRCLength = 2;

interface PduACARSData {
  tail?: string;
  label: string;
  sublabel?: string;
  mfi?: string;
  text?: string;
}

interface PduNonACARSData {
  appId?: string;
  text?: string;
  /** Set when the body is an encrypted envelope: the ciphertext size. */
  encrypted?: { length: number };
}

export interface Pdu {
  version: MIAMVersion;
  crc: number;
  crcOk: boolean;
  complete: boolean;
  compression: number;
  encoding: number;
  msgNum: number;
  ackOptions: number;
  acars?: PduACARSData;
  non_acars?: PduNonACARSData;
  ack?: PduAck;
}

interface PduAck {
  tail?: string;
  /** Number of the data PDU being acknowledged. */
  msgAckNum: number;
  /** 0 = transfer OK; anything else is a failure code. */
  result: number;
  /** CRC of the acknowledged PDU. */
  ackedCrc: number;
}
const isMIAMVersion = (x: number): x is MIAMVersion =>
  Object.values(MIAMVersion).includes(x as MIAMVersion);
const isMIAMFid = (x: string): x is MIAMFid =>
  Object.values(MIAMFid).includes(x as MIAMFid);
const isMIAMCoreApp = (x: number): x is MIAMCoreApp =>
  Object.values(MIAMCoreApp).includes(x as MIAMCoreApp);
const isMIAMCorePdu = (x: number): x is MIAMCorePdu =>
  Object.values(MIAMCorePdu).includes(x as MIAMCorePdu);

interface PduDecodingSuccess {
  decoded: true;
  message: {
    data: Pdu;
  };
}

interface PduDecodingFailure {
  decoded: false;
  error: string;
}

type PduDecodingResult = PduDecodingSuccess | PduDecodingFailure;

export class MIAMCoreUtils {
  static AppTypeToAppIdLenTable: Record<
    MIAMVersion,
    Record<MIAMCoreApp, number>
  > = {
    [MIAMVersion.V1]: {
      [MIAMCoreApp.ACARS2Char]: 2,
      [MIAMCoreApp.ACARS4Char]: 4,
      [MIAMCoreApp.ACARS6Char]: 6,
      [MIAMCoreApp.NonACARS6Char]: 6,
    },
    [MIAMVersion.V2]: {
      [MIAMCoreApp.ACARS2Char]: 2,
      [MIAMCoreApp.ACARS4Char]: 4,
      [MIAMCoreApp.ACARS6Char]: 6,
      [MIAMCoreApp.NonACARS6Char]: 6,
    },
  };

  static FidHandlerTable: Record<MIAMFid, (txt: string) => PduDecodingResult> =
    {
      [MIAMFid.SingleTransfer]: (txt: string) => {
        if (txt.length < 3) {
          return {
            decoded: false,
            error: 'Raw MIAM message too short (' + txt.length + ' < 3) ',
          };
        }

        if (/^[AB.-][AB]/.test(txt)) {
          return this.base41SingleTransfer(txt);
        }

        let bpad = txt[0];

        if ('0123-.'.indexOf(bpad) === -1) {
          return {
            decoded: false,
            error: "Invalid body padding value: '" + bpad + "'",
          };
        }

        if ('0123'.indexOf(txt[1]) === -1) {
          return {
            decoded: false,
            error: "Invalid header padding value: '" + txt[1] + "'",
          };
        }

        const hpad = parseInt(txt[1]);

        const delimIdx = txt.indexOf('|');
        if (delimIdx === -1) {
          return {
            decoded: false,
            error: 'Raw MIAM message missing header-body delimiter',
          };
        }

        const rawHdr = txt.substring(2, delimIdx);
        if (rawHdr.length === 0) {
          return {
            decoded: false,
            error: 'Empty MIAM message header',
          };
        }

        let hdr = ascii85Decode('<~' + rawHdr + '~>');
        if (!hdr || hdr.length < hpad) {
          return {
            decoded: false,
            error: 'Ascii85 decode failed for MIAM message header',
          };
        }

        let body: Uint8Array | undefined = undefined;
        let bodyPad = 0;

        const rawBody = txt.substring(delimIdx + 1);
        if (rawBody.length > 0) {
          if ('0123'.indexOf(bpad) >= 0) {
            const bpadValue = parseInt(bpad);

            const decoded = ascii85Decode('<~' + rawBody + '~>');
            if (decoded === null) {
              return {
                decoded: false,
                error: 'Ascii85 decode failed for MIAM message body',
              };
            }
            body = decoded;
            // Padding sits at the end of a whole body: a frame cut inside
            // its last group never got there. Whether a frame cut on a
            // group boundary is whole is only known from the v1 PDU
            // length, so the data handler removes the padding.
            bodyPad =
              rawBody.replace(/z|\s/g, '').length % 5 === 0 ? bpadValue : 0;
          } else if (bpad === '-') {
            body = textEncoder.encode(rawBody);
          }
        }

        hdr = hdr.subarray(0, hdr.length - hpad);

        const version = hdr[0] & 0xf;
        const pduType = (hdr[0] >> 4) & 0xf;

        if (isMIAMVersion(version) && isMIAMCorePdu(pduType)) {
          const versionPduHandler =
            this.VersionPduHandlerTable[version][pduType];
          return versionPduHandler(hdr, body, bodyPad);
        } else {
          return {
            decoded: false,
            error:
              'Invalid version and PDU type combination: v=' +
              version +
              ', pdu=' +
              pduType,
          };
        }
      },
      [MIAMFid.FileTransferRequest]: () => {
        return {
          decoded: false,
          error: 'File Transfer Request not implemented',
        };
      },
      [MIAMFid.FileTransferAccept]: () => {
        return {
          decoded: false,
          error: 'File Transfer Accept not implemented',
        };
      },
      [MIAMFid.FileSegment]: () => {
        return { decoded: false, error: 'File Segment not implemented' };
      },
      [MIAMFid.FileTransferAbort]: () => {
        return { decoded: false, error: 'File Transfer Abort not implemented' };
      },
      [MIAMFid.XOFFIndication]: () => {
        return { decoded: false, error: 'XOFF Indication not implemented' };
      },
      [MIAMFid.XONIndication]: () => {
        return { decoded: false, error: 'XON Indication not implemented' };
      },
    };

  private static arincCrc16(buf: Uint8Array, seed?: number) {
    const crctable = [
      0x0000, 0x1021, 0x2042, 0x3063, 0x4084, 0x50a5, 0x60c6, 0x70e7, 0x8108,
      0x9129, 0xa14a, 0xb16b, 0xc18c, 0xd1ad, 0xe1ce, 0xf1ef, 0x1231, 0x0210,
      0x3273, 0x2252, 0x52b5, 0x4294, 0x72f7, 0x62d6, 0x9339, 0x8318, 0xb37b,
      0xa35a, 0xd3bd, 0xc39c, 0xf3ff, 0xe3de, 0x2462, 0x3443, 0x0420, 0x1401,
      0x64e6, 0x74c7, 0x44a4, 0x5485, 0xa56a, 0xb54b, 0x8528, 0x9509, 0xe5ee,
      0xf5cf, 0xc5ac, 0xd58d, 0x3653, 0x2672, 0x1611, 0x0630, 0x76d7, 0x66f6,
      0x5695, 0x46b4, 0xb75b, 0xa77a, 0x9719, 0x8738, 0xf7df, 0xe7fe, 0xd79d,
      0xc7bc, 0x48c4, 0x58e5, 0x6886, 0x78a7, 0x0840, 0x1861, 0x2802, 0x3823,
      0xc9cc, 0xd9ed, 0xe98e, 0xf9af, 0x8948, 0x9969, 0xa90a, 0xb92b, 0x5af5,
      0x4ad4, 0x7ab7, 0x6a96, 0x1a71, 0x0a50, 0x3a33, 0x2a12, 0xdbfd, 0xcbdc,
      0xfbbf, 0xeb9e, 0x9b79, 0x8b58, 0xbb3b, 0xab1a, 0x6ca6, 0x7c87, 0x4ce4,
      0x5cc5, 0x2c22, 0x3c03, 0x0c60, 0x1c41, 0xedae, 0xfd8f, 0xcdec, 0xddcd,
      0xad2a, 0xbd0b, 0x8d68, 0x9d49, 0x7e97, 0x6eb6, 0x5ed5, 0x4ef4, 0x3e13,
      0x2e32, 0x1e51, 0x0e70, 0xff9f, 0xefbe, 0xdfdd, 0xcffc, 0xbf1b, 0xaf3a,
      0x9f59, 0x8f78, 0x9188, 0x81a9, 0xb1ca, 0xa1eb, 0xd10c, 0xc12d, 0xf14e,
      0xe16f, 0x1080, 0x00a1, 0x30c2, 0x20e3, 0x5004, 0x4025, 0x7046, 0x6067,
      0x83b9, 0x9398, 0xa3fb, 0xb3da, 0xc33d, 0xd31c, 0xe37f, 0xf35e, 0x02b1,
      0x1290, 0x22f3, 0x32d2, 0x4235, 0x5214, 0x6277, 0x7256, 0xb5ea, 0xa5cb,
      0x95a8, 0x8589, 0xf56e, 0xe54f, 0xd52c, 0xc50d, 0x34e2, 0x24c3, 0x14a0,
      0x0481, 0x7466, 0x6447, 0x5424, 0x4405, 0xa7db, 0xb7fa, 0x8799, 0x97b8,
      0xe75f, 0xf77e, 0xc71d, 0xd73c, 0x26d3, 0x36f2, 0x0691, 0x16b0, 0x6657,
      0x7676, 0x4615, 0x5634, 0xd94c, 0xc96d, 0xf90e, 0xe92f, 0x99c8, 0x89e9,
      0xb98a, 0xa9ab, 0x5844, 0x4865, 0x7806, 0x6827, 0x18c0, 0x08e1, 0x3882,
      0x28a3, 0xcb7d, 0xdb5c, 0xeb3f, 0xfb1e, 0x8bf9, 0x9bd8, 0xabbb, 0xbb9a,
      0x4a75, 0x5a54, 0x6a37, 0x7a16, 0x0af1, 0x1ad0, 0x2ab3, 0x3a92, 0xfd2e,
      0xed0f, 0xdd6c, 0xcd4d, 0xbdaa, 0xad8b, 0x9de8, 0x8dc9, 0x7c26, 0x6c07,
      0x5c64, 0x4c45, 0x3ca2, 0x2c83, 0x1ce0, 0x0cc1, 0xef1f, 0xff3e, 0xcf5d,
      0xdf7c, 0xaf9b, 0xbfba, 0x8fd9, 0x9ff8, 0x6e17, 0x7e36, 0x4e55, 0x5e74,
      0x2e93, 0x3eb2, 0x0ed1, 0x1ef0,
    ];

    let crc = (seed || 0) & 0xffff;

    for (let i = 0; i < buf.length; i++) {
      crc =
        (((crc << 8) >>> 0) ^
          crctable[(((crc >>> 8) ^ buf[i]) >>> 0) & 0xff]) >>>
        0;
    }

    return crc & 0xffff;
  }

  private static arinc665Crc32(buf: Uint8Array, seed?: number) {
    const crctable = [
      0x00000000, 0x04c11db7, 0x09823b6e, 0x0d4326d9, 0x130476dc, 0x17c56b6b,
      0x1a864db2, 0x1e475005, 0x2608edb8, 0x22c9f00f, 0x2f8ad6d6, 0x2b4bcb61,
      0x350c9b64, 0x31cd86d3, 0x3c8ea00a, 0x384fbdbd, 0x4c11db70, 0x48d0c6c7,
      0x4593e01e, 0x4152fda9, 0x5f15adac, 0x5bd4b01b, 0x569796c2, 0x52568b75,
      0x6a1936c8, 0x6ed82b7f, 0x639b0da6, 0x675a1011, 0x791d4014, 0x7ddc5da3,
      0x709f7b7a, 0x745e66cd, 0x9823b6e0, 0x9ce2ab57, 0x91a18d8e, 0x95609039,
      0x8b27c03c, 0x8fe6dd8b, 0x82a5fb52, 0x8664e6e5, 0xbe2b5b58, 0xbaea46ef,
      0xb7a96036, 0xb3687d81, 0xad2f2d84, 0xa9ee3033, 0xa4ad16ea, 0xa06c0b5d,
      0xd4326d90, 0xd0f37027, 0xddb056fe, 0xd9714b49, 0xc7361b4c, 0xc3f706fb,
      0xceb42022, 0xca753d95, 0xf23a8028, 0xf6fb9d9f, 0xfbb8bb46, 0xff79a6f1,
      0xe13ef6f4, 0xe5ffeb43, 0xe8bccd9a, 0xec7dd02d, 0x34867077, 0x30476dc0,
      0x3d044b19, 0x39c556ae, 0x278206ab, 0x23431b1c, 0x2e003dc5, 0x2ac12072,
      0x128e9dcf, 0x164f8078, 0x1b0ca6a1, 0x1fcdbb16, 0x018aeb13, 0x054bf6a4,
      0x0808d07d, 0x0cc9cdca, 0x7897ab07, 0x7c56b6b0, 0x71159069, 0x75d48dde,
      0x6b93dddb, 0x6f52c06c, 0x6211e6b5, 0x66d0fb02, 0x5e9f46bf, 0x5a5e5b08,
      0x571d7dd1, 0x53dc6066, 0x4d9b3063, 0x495a2dd4, 0x44190b0d, 0x40d816ba,
      0xaca5c697, 0xa864db20, 0xa527fdf9, 0xa1e6e04e, 0xbfa1b04b, 0xbb60adfc,
      0xb6238b25, 0xb2e29692, 0x8aad2b2f, 0x8e6c3698, 0x832f1041, 0x87ee0df6,
      0x99a95df3, 0x9d684044, 0x902b669d, 0x94ea7b2a, 0xe0b41de7, 0xe4750050,
      0xe9362689, 0xedf73b3e, 0xf3b06b3b, 0xf771768c, 0xfa325055, 0xfef34de2,
      0xc6bcf05f, 0xc27dede8, 0xcf3ecb31, 0xcbffd686, 0xd5b88683, 0xd1799b34,
      0xdc3abded, 0xd8fba05a, 0x690ce0ee, 0x6dcdfd59, 0x608edb80, 0x644fc637,
      0x7a089632, 0x7ec98b85, 0x738aad5c, 0x774bb0eb, 0x4f040d56, 0x4bc510e1,
      0x46863638, 0x42472b8f, 0x5c007b8a, 0x58c1663d, 0x558240e4, 0x51435d53,
      0x251d3b9e, 0x21dc2629, 0x2c9f00f0, 0x285e1d47, 0x36194d42, 0x32d850f5,
      0x3f9b762c, 0x3b5a6b9b, 0x0315d626, 0x07d4cb91, 0x0a97ed48, 0x0e56f0ff,
      0x1011a0fa, 0x14d0bd4d, 0x19939b94, 0x1d528623, 0xf12f560e, 0xf5ee4bb9,
      0xf8ad6d60, 0xfc6c70d7, 0xe22b20d2, 0xe6ea3d65, 0xeba91bbc, 0xef68060b,
      0xd727bbb6, 0xd3e6a601, 0xdea580d8, 0xda649d6f, 0xc423cd6a, 0xc0e2d0dd,
      0xcda1f604, 0xc960ebb3, 0xbd3e8d7e, 0xb9ff90c9, 0xb4bcb610, 0xb07daba7,
      0xae3afba2, 0xaafbe615, 0xa7b8c0cc, 0xa379dd7b, 0x9b3660c6, 0x9ff77d71,
      0x92b45ba8, 0x9675461f, 0x8832161a, 0x8cf30bad, 0x81b02d74, 0x857130c3,
      0x5d8a9099, 0x594b8d2e, 0x5408abf7, 0x50c9b640, 0x4e8ee645, 0x4a4ffbf2,
      0x470cdd2b, 0x43cdc09c, 0x7b827d21, 0x7f436096, 0x7200464f, 0x76c15bf8,
      0x68860bfd, 0x6c47164a, 0x61043093, 0x65c52d24, 0x119b4be9, 0x155a565e,
      0x18197087, 0x1cd86d30, 0x029f3d35, 0x065e2082, 0x0b1d065b, 0x0fdc1bec,
      0x3793a651, 0x3352bbe6, 0x3e119d3f, 0x3ad08088, 0x2497d08d, 0x2056cd3a,
      0x2d15ebe3, 0x29d4f654, 0xc5a92679, 0xc1683bce, 0xcc2b1d17, 0xc8ea00a0,
      0xd6ad50a5, 0xd26c4d12, 0xdf2f6bcb, 0xdbee767c, 0xe3a1cbc1, 0xe760d676,
      0xea23f0af, 0xeee2ed18, 0xf0a5bd1d, 0xf464a0aa, 0xf9278673, 0xfde69bc4,
      0x89b8fd09, 0x8d79e0be, 0x803ac667, 0x84fbdbd0, 0x9abc8bd5, 0x9e7d9662,
      0x933eb0bb, 0x97ffad0c, 0xafb010b1, 0xab710d06, 0xa6322bdf, 0xa2f33668,
      0xbcb4666d, 0xb8757bda, 0xb5365d03, 0xb1f740b4,
    ];

    let crc = seed || 0;

    for (let i = 0; i < buf.length; i++) {
      crc =
        (((crc << 8) >>> 0) ^ crctable[((crc >>> 24) ^ buf[i]) >>> 0]) >>> 0;
    }

    return crc;
  }

  /**
   * Single transfer in base 41: body padding (`A` none, `B` one byte, `-`
   * body sent as text, `.` no body), header padding (`A`/`B`), 15 header
   * characters, `/`, then the body. A trailing `#` stands for zero words.
   * Characters after the body's last whole word mean the copy stops short.
   */
  private static base41SingleTransfer(txt: string): PduDecodingResult {
    const bpad = txt[0];
    const hpad = txt[1] === 'B' ? 1 : 0;
    const delimIdx = txt.indexOf('/');
    if (delimIdx === -1) {
      return {
        decoded: false,
        error: 'Raw MIAM message missing header-body delimiter',
      };
    }
    let rawHdr = txt.substring(2, delimIdx);
    if (rawHdr.endsWith('#')) rawHdr = rawHdr.slice(0, -1).padEnd(15, '0');
    const decodedHdr = rawHdr.length === 15 ? base41Decode(rawHdr) : null;
    if (!decodedHdr) {
      return {
        decoded: false,
        error: 'Base-41 decode failed for MIAM message header',
      };
    }
    const hdr = decodedHdr.subarray(0, decodedHdr.length - hpad);

    let body: Uint8Array | undefined = undefined;
    let bodyPad = 0;
    let truncated = false;
    let rawBody = txt.substring(delimIdx + 1);
    if (bpad === '-') {
      body = textEncoder.encode(rawBody);
    } else if (bpad !== '.' && rawBody.length > 0) {
      if (rawBody.endsWith('#')) rawBody = rawBody.slice(0, -1) + '000';
      const decoded = base41Decode(rawBody);
      if (decoded === null) {
        return {
          decoded: false,
          error: 'Base-41 decode failed for MIAM message body',
        };
      }
      body = decoded;
      truncated = rawBody.length % 3 !== 0;
      bodyPad = bpad === 'B' ? 1 : 0;
    }

    const version = hdr[0] & 0xf;
    const pduType = (hdr[0] >> 4) & 0xf;
    if (version !== MIAMVersion.V2 || pduType !== MIAMCorePdu.Data) {
      return {
        decoded: false,
        error:
          'Invalid version and PDU type combination for base 41: v=' +
          version +
          ', pdu=' +
          pduType,
      };
    }
    return this.VersionPduHandlerTable[MIAMVersion.V2][MIAMCorePdu.Data](
      hdr,
      body,
      bodyPad,
      truncated,
    );
  }

  public static parse(txt: string): PduDecodingResult {
    const fidType = txt[0];

    if (isMIAMFid(fidType)) {
      const handler = this.FidHandlerTable[fidType];
      return handler(txt.substring(1));
    } else {
      return {
        decoded: false,
        error: 'Unsupported FID type: ' + fidType,
      };
    }
  }

  private static corePduDataHandler(
    version: MIAMVersion,
    minHdrSize: number,
    crcLen: number,
    hdr: Uint8Array,
    body?: Uint8Array,
    bodyPad: number = 0,
    truncated: boolean = false,
  ): PduDecodingResult {
    if (hdr.length < minHdrSize) {
      return {
        decoded: false,
        error:
          'v' +
          version +
          ' header size too short; expected >= ' +
          minHdrSize +
          ', got ' +
          hdr.length,
      };
    }

    let pduSize: number | undefined = undefined;
    let pduCompression: number = 0;
    let pduEncoding: number = 0;
    let pduAppType: number = 0;
    let pduAppId: string = '';
    let pduCrc: number = 0;
    let pduData: Uint8Array | null = null;
    let pduCrcIsOk: boolean = false;
    let pduIsComplete: boolean = true;

    let pduErrors: string[] = [];

    let tail: string | undefined = undefined;
    let msgNum: number = 0;
    let ackOptions: number = 0;

    if (version === MIAMVersion.V1) {
      pduSize = (hdr[1] << 16) | (hdr[2] << 8) | hdr[3];

      const msgSize =
        hdr.length + (body === undefined ? 0 : body.length - bodyPad);
      if (pduSize > msgSize) {
        pduIsComplete = false;
        pduErrors.push(
          'v1 PDU truncated: expecting ' + pduSize + ', got ' + msgSize,
        );
      }
      hdr = hdr.subarray(4);

      tail = textDecoder.decode(hdr.subarray(0, 7));
      hdr = hdr.subarray(7);
    } else if (version === MIAMVersion.V2) {
      hdr = hdr.subarray(1);
      // v2 carries no PDU length; the transfer encoding says when the body
      // stops short of a whole one.
      if (truncated) {
        pduIsComplete = false;
        pduErrors.push('v2 PDU body truncated');
      }
    }
    if (body !== undefined && pduIsComplete && body.length >= bodyPad) {
      body = body.subarray(0, body.length - bodyPad);
    }

    msgNum = (hdr[0] >> 1) & 0x7f;
    ackOptions = hdr[0] & 1;
    hdr = hdr.subarray(1);

    pduCompression = ((hdr[0] << 2) | ((hdr[1] >> 6) & 0x3)) & 0x7;
    pduEncoding = (hdr[1] >> 4) & 0x3;
    pduAppType = hdr[1] & 0xf;
    hdr = hdr.subarray(2);

    let appIdLen;
    if (isMIAMCoreApp(pduAppType)) {
      appIdLen = this.AppTypeToAppIdLenTable[version][pduAppType];
    } else {
      if (
        version === MIAMVersion.V2 &&
        (pduAppType & 0x8) !== 0 &&
        pduAppType !== 0xd
      ) {
        appIdLen = (pduAppType & 0x7) + 1;
      } else {
        return {
          decoded: false,
          error: 'Invalid v' + version + ' appType: ' + pduAppType,
        };
      }
    }

    const pduIsACARS =
      [
        MIAMCoreApp.ACARS2Char,
        MIAMCoreApp.ACARS4Char,
        MIAMCoreApp.ACARS6Char,
      ].indexOf(pduAppType) >= 0;

    if (hdr.length < appIdLen + crcLen) {
      return {
        decoded: false,
        error: 'Header too short for v' + version + ' appType: ' + pduAppType,
      };
    }

    pduAppId = textDecoder.decode(hdr.subarray(0, appIdLen));
    hdr = hdr.subarray(appIdLen);

    if (crcLen === 4) {
      pduCrc = (hdr[0] << 24) | (hdr[1] << 16) | (hdr[2] << 8) | hdr[3]; // crc
    } else if (crcLen === 2) {
      pduCrc = (hdr[0] << 8) | hdr[1]; // crc
    }
    hdr = hdr.subarray(crcLen);

    if (body !== undefined && body.length > 0) {
      if (
        [MIAMCoreV1Compression.Deflate, MIAMCoreV2Compression.Deflate].indexOf(
          pduCompression,
        ) >= 0
      ) {
        try {
          const inflated = inflateData(body, true);
          if (inflated === undefined) {
            pduErrors.push('Inflation produced no output for body');
          } else {
            pduData = inflated;
          }
        } catch (e) {
          pduErrors.push('Inflation failed for body: ' + e);
        }
      } else if (
        [MIAMCoreV1Compression.None, MIAMCoreV2Compression.None].indexOf(
          pduCompression,
        ) >= 0
      ) {
        pduData = body;
      } else if (
        version === MIAMVersion.V2 &&
        pduCompression === MIAMCoreV2Compression.LZMA
      ) {
        try {
          const unpacked = lzmaAlone(body);
          pduData = unpacked.data;
          if (!unpacked.complete) {
            pduIsComplete = false;
            pduErrors.push('LZMA stream ends early');
          }
        } catch (e) {
          pduErrors.push('LZMA decoding failed for body: ' + e);
        }
      } else {
        pduErrors.push(
          'Unsupported v' + version + ' compression type: ' + pduCompression,
        );
      }

      if (pduData !== null) {
        const crcAlgoHandlerByVersion: Record<
          MIAMVersion,
          (buf: Uint8Array, seed?: number) => number
        > = {
          [MIAMVersion.V1]: (buf: Uint8Array, seed?: number) => {
            return ~this.arinc665Crc32(buf, seed);
          },
          [MIAMVersion.V2]: this.arincCrc16,
        };

        const crcAlgoHandler = crcAlgoHandlerByVersion[version];
        if (crcAlgoHandler === undefined) {
          return {
            decoded: false,
            error: 'No CRC handler for v' + version,
          };
        }

        const crcCheck = crcAlgoHandler(pduData, 0xffffffff);
        if (crcCheck === pduCrc) {
          pduCrcIsOk = true;
        } else {
          pduErrors.push(
            'Body failed CRC check: provided=' +
              pduCrc +
              ', generated=' +
              crcCheck,
          );
        }
      }
    } else {
      // No PDU body means we can't verify CRC checksum; however, the message should still be valid...
      pduCrcIsOk = true;
    }

    let pdu: Pdu = {
      version,
      crc: pduCrc,
      crcOk: pduCrcIsOk,
      complete: pduIsComplete,
      compression: pduCompression,
      encoding: pduEncoding,
      msgNum,
      ackOptions,
    };

    if (pduIsACARS) {
      const label = pduAppId.substring(0, 2);
      const sublabel = appIdLen >= 4 ? pduAppId.substring(2, 4) : undefined;
      const mfi = appIdLen >= 6 ? pduAppId.substring(4, 6) : undefined;

      pdu.acars = {
        ...(tail ? { tail } : {}),
        label,
        ...(sublabel ? { sublabel } : {}),
        ...(mfi ? { mfi } : {}),
        ...(pduData ? { text: textDecoder.decode(pduData) } : {}),
      };
    } else {
      const encrypted =
        pduData && pduCrcIsOk ? encryptedLength(pduData) : undefined;
      pdu.non_acars = {
        appId: pduAppId,
        ...(encrypted !== undefined
          ? { encrypted: { length: encrypted } }
          : pduData
            ? { text: textDecoder.decode(pduData) }
            : {}),
      };
    }

    return {
      decoded: true,
      message: {
        data: pdu,
      },
    };
  }

  /**
   * v1 Ack PDU, 20 bytes: version/type, PDU length (3 bytes), aircraft
   * registration (7 chars), acknowledged message number (7 bits) and the
   * high bit of the transfer result, rest of the result (3 bits) and
   * reserved bits, then the CRC-32 of the acknowledged PDU.
   */
  private static corePduV1AckHandler(hdr: Uint8Array): PduDecodingResult {
    if (hdr.length < 20) {
      return {
        decoded: false,
        error: 'v1 Ack PDU too short; expected >= 20, got ' + hdr.length,
      };
    }
    const pduSize = (hdr[1] << 16) | (hdr[2] << 8) | hdr[3];
    const tail = textDecoder.decode(hdr.subarray(4, 11));
    const msgAckNum = (hdr[11] >> 1) & 0x7f;
    // libacars la_miam_core_v1_ack_parse: high nibble of octet 12
    // (0 ack, 1 nack, 2 time expiry, 3 peer abort, 4 local abort).
    const result = (hdr[12] >> 4) & 0xf;
    const ackedCrc =
      ((hdr[16] << 24) | (hdr[17] << 16) | (hdr[18] << 8) | hdr[19]) >>> 0;
    return {
      decoded: true,
      message: {
        data: {
          version: MIAMVersion.V1,
          crc: ackedCrc,
          // An ack carries no body of its own to check.
          crcOk: true,
          complete: pduSize <= hdr.length,
          compression: 0,
          encoding: 0,
          msgNum: msgAckNum,
          ackOptions: 0,
          ack: { tail, msgAckNum, result, ackedCrc },
        },
      },
    };
  }

  static VersionPduHandlerTable: Record<
    MIAMVersion,
    Record<
      MIAMCorePdu,
      (
        hdr: Uint8Array,
        body?: Uint8Array,
        bodyPad?: number,
        truncated?: boolean,
      ) => PduDecodingResult
    >
  > = {
    [MIAMVersion.V1]: {
      [MIAMCorePdu.Data]: (
        hdr: Uint8Array,
        body?: Uint8Array,
        bodyPad?: number,
      ) => {
        return this.corePduDataHandler(
          MIAMVersion.V1,
          20,
          MIAMCoreV1CRCLength,
          hdr,
          body,
          bodyPad,
        );
      },
      [MIAMCorePdu.Ack]: (hdr: Uint8Array) => {
        return this.corePduV1AckHandler(hdr);
      },
      [MIAMCorePdu.Aloha]: () => {
        return { decoded: false, error: 'v1 Aloha PDU not implemented' };
      },
      [MIAMCorePdu.AlohaReply]: () => {
        return { decoded: false, error: 'v1 AlohaReply PDU not implemented' };
      },
    },
    [MIAMVersion.V2]: {
      [MIAMCorePdu.Data]: (
        hdr: Uint8Array,
        body?: Uint8Array,
        bodyPad?: number,
        truncated?: boolean,
      ) => {
        return this.corePduDataHandler(
          MIAMVersion.V2,
          7,
          MIAMCoreV2CRCLength,
          hdr,
          body,
          bodyPad,
          truncated,
        );
      },
      [MIAMCorePdu.Ack]: () => {
        return { decoded: false, error: 'v2 Ack PDU not implemented' };
      },
      [MIAMCorePdu.Aloha]: () => {
        return { decoded: false, error: 'v2 Aloha PDU not implemented' };
      },
      [MIAMCorePdu.AlohaReply]: () => {
        return { decoded: false, error: 'v2 Aloha reply PDU not implemented' };
      },
    },
  };
}

/**
 * Ciphertext size when the body is an encrypted envelope (as some
 * applications send it): a protobuf message holding a 16-byte value, a small
 * number and a short id, then a ciphertext in whole 16-byte blocks, and
 * optionally a short trailer. Undefined when the body is anything else.
 */
export function encryptedLength(d: Uint8Array): number | undefined {
  let p = 0;
  const varint = (): number => {
    let v = 0;
    for (let s = 0; s <= 28; s += 7) {
      if (p >= d.length) return -1;
      const b = d[p++];
      v |= (b & 0x7f) << s;
      if (!(b & 0x80)) return v;
    }
    return -1;
  };
  if (d[p++] !== 0x0a) return undefined;
  const innerLen = varint();
  if (innerLen < 0) return undefined;
  const innerEnd = p + innerLen;
  if (d[p++] !== 0x0a || varint() !== 16) return undefined;
  p += 16;
  if (d[p++] !== 0x10 || varint() < 0) return undefined;
  if (d[p++] !== 0x1a) return undefined;
  const idLen = varint();
  if (idLen < 0) return undefined;
  p += idLen;
  if (p !== innerEnd || d[p++] !== 0x12) return undefined;
  const length = varint();
  if (length <= 0 || length % 16 !== 0) return undefined;
  p += length;
  if (p < d.length) {
    if (d[p++] !== 0x1a) return undefined;
    const tl = varint();
    if (tl < 0) return undefined;
    p += tl;
  }
  return p === d.length ? length : undefined;
}
