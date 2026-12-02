import { DecoderPlugin } from '../DecoderPlugin';
import {
  DecodeResult,
  MediaAdvisoryLink,
  Message,
  Options,
} from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

/**
 * Datalink media types used in media advisories (ARINC 620). Names follow
 * libacars, except G, C and I, which use the brand spelling and SATCOM like
 * S does (libacars: "Global Star Satcom", "ICO Satcom", "Iridium Satcom").
 * xng media_adv.rs uses the same names.
 */
export const MEDIA_ADVISORY_LINKS: Record<MediaAdvisoryLink, string> = {
  V: 'VHF ACARS',
  S: 'Default SATCOM',
  H: 'HF',
  G: 'Globalstar SATCOM',
  C: 'ICO SATCOM',
  '2': 'VDL2',
  X: 'Inmarsat Aero H/H+/I/L',
  I: 'Iridium SATCOM',
};

// Version 0, E(stablished) or L(ost), the link that changed, HHMMSS, the
// links available now, then optional "/" and free text:
// "0EV222518V", "0LH110637V", "0EH0336242SH", "0LS090353V/".
const MEDIA_ADVISORY =
  /^0([EL])([VSHGC2XI])(\d{2})(\d{2})(\d{2})([VSHGC2XI]*)(?:\/(.*))?$/s;

function linkName(code: string): string {
  return MEDIA_ADVISORY_LINKS[code as MediaAdvisoryLink] ?? code;
}

/**
 * Label SA media advisory: the aircraft reports that a datalink (VHF, VDL2,
 * SATCOM, HF, ...) was established or lost, when, and which links are
 * available now.
 */
export class Label_SA extends DecoderPlugin {
  name = 'label-sa';

  qualifiers() {
    return {
      labels: ['SA'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Media Advisory');

    const m = MEDIA_ADVISORY.exec(message.text);
    if (!m || Number(m[3]) > 23 || Number(m[4]) > 59 || Number(m[5]) > 59) {
      this.debug(options, `Unknown media advisory: ${message.text}`);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    const [, state, link, hh, mm, ss, available, text] = m;
    // A single digit on the wire, not the tenths ResultFormatter.version expects.
    ResultFormatter.raw(
      decodeResult,
      'version',
      'VERSION',
      'Message Version',
      '0',
      0,
    );
    ResultFormatter.raw(
      decodeResult,
      'link_state',
      'LINK_STATE',
      'Link State',
      state === 'E' ? 'Established' : 'Lost',
      state === 'E' ? 'established' : 'lost',
    );
    ResultFormatter.raw(
      decodeResult,
      'link_type',
      'LINK',
      'Link',
      linkName(link),
      link,
    );
    ResultFormatter.raw(
      decodeResult,
      'link_time',
      'LINK_TIME',
      'Link Change Time',
      `${hh}:${mm}:${ss} UTC`,
      Number(hh) * 3600 + Number(mm) * 60 + Number(ss),
    );
    const links = available.split('') as MediaAdvisoryLink[];
    ResultFormatter.raw(
      decodeResult,
      'available_links',
      'LINKS',
      'Available Links',
      links.length ? links.map(linkName).join(', ') : 'None',
      links,
    );
    if (text) {
      ResultFormatter.text(decodeResult, text);
    }

    this.setDecodeLevel(decodeResult, true, 'full');
    return decodeResult;
  }
}
