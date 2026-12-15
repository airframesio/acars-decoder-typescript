import {
  DecodeResult,
  DecoderPluginInterface,
  Message,
  Options,
} from './DecoderPluginInterface';

import * as Plugins from './plugins/official';

/**
 * Ordered list of plugin constructors. Order matters — plugins are tried
 * sequentially until one returns decoded: true.
 */
const pluginClasses = [
  Plugins.CBand, // first, for now, so it can wrap other plugins
  Plugins.LibAcars,
  Plugins.Arinc702,
  Plugins.Loadsheet,
  Plugins.Label_ColonComma,
  Plugins.Label_5Z_IR,
  Plugins.Label_5Z_Slash,
  Plugins.Label_5U_WXRQ,
  Plugins.Label_3L_POS,
  Plugins.Label_31_WXR,
  Plugins.Label_32_APR,
  Plugins.Label_36_JBU_POS,
  Plugins.Label_12_ETR,
  Plugins.Label_16_POS02,
  Plugins.Label_11_POS,
  Plugins.Label_17_POS,
  Plugins.Label_18_POX,
  Plugins.Label_27_POS01,
  Plugins.Label_2F_POS,
  Plugins.Label_38_POS,
  Plugins.Label_41_POS,
  Plugins.Label_5Z_OS,
  Plugins.Label_10Through15_Delta_OOOI,
  Plugins.Label_10_LDR,
  Plugins.Label_10_LRW,
  Plugins.Label_10_POS,
  Plugins.Label_10_Slash,
  Plugins.Label_10_PAD11,
  Plugins.Label_11_LDR,
  Plugins.Label_11_LRW,
  Plugins.Label_12_N_Space,
  Plugins.Label_12_POS,
  Plugins.Label_11Through14_OOOI,
  Plugins.Label_10Through14_OOOI_Day,
  Plugins.Label_11Through14_CSV_OOOI,
  Plugins.Label_13Through18_Slash,
  Plugins.Label_15,
  Plugins.Label_15_FST,
  Plugins.Label_15_REQPOS,
  Plugins.Label_16_AUTPOS,
  Plugins.Label_16_Honeywell,
  Plugins.Label_16_N_Space,
  Plugins.Label_16_POSA1,
  Plugins.Label_16_TOD,
  Plugins.Label_16_Slash_POS,
  Plugins.Label_16_Waypoint_POS,
  Plugins.Label_1L_3Line,
  Plugins.Label_1L_070,
  Plugins.Label_1L_660,
  Plugins.Label_1L_Slash,
  Plugins.Label_20_POS,
  Plugins.Label_21_POS,
  Plugins.Label_22_OFF,
  Plugins.Label_22_POS,
  Plugins.Label_25_ETOPS_Winds,
  Plugins.Label_24_Slash,
  Plugins.Label_2P_FM3,
  Plugins.Label_2P_FM4,
  Plugins.Label_2P_FM5,
  Plugins.Label_30_Slash_EA,
  Plugins.Label_32_CSV_POS,
  Plugins.Label_33,
  Plugins.Label_37_SWA,
  Plugins.Label_40_SWA,
  Plugins.Label_41_42_Bizjet,
  Plugins.Label_Bizjet_Downlink,
  Plugins.Label_44_ETA,
  Plugins.Label_44_IN,
  Plugins.Label_44_OFF,
  Plugins.Label_44_ON,
  Plugins.Label_44_POS,
  Plugins.Label_44_Bizjet,
  Plugins.Label_44_Slash,
  Plugins.Label_4A,
  Plugins.Label_4A_01,
  Plugins.Label_4A_DIS,
  Plugins.Label_4A_DOOR,
  Plugins.Label_4A_Slash_01,
  Plugins.Label_49,
  Plugins.Label_4L_EngineRun,
  Plugins.Label_1L_3L_4L_AocCipher,
  Plugins.Label_4N,
  Plugins.Label_4T_AGFSR,
  Plugins.Label_4T_ETA,
  Plugins.Label_4T_PSHBK,
  Plugins.Label_4T_ATD_ARV,
  Plugins.ADSC,
  Plugins.Label_B6_Forwardslash,
  Plugins.Arinc622Cpdlc,
  Plugins.Arinc622_Text,
  Plugins.Label_H1_76401,
  Plugins.Label_H1_A02,
  Plugins.Label_H1_ATIS,
  Plugins.Label_H1_EZF,
  Plugins.Label_H1_FLR,
  Plugins.Label_H1_M_POS,
  Plugins.Label_H1_OHMA,
  Plugins.Label_H1_MIAM,
  Plugins.Label_H1_OFP,
  Plugins.Label_H1_Paren,
  Plugins.Label_H1_WRN,
  Plugins.Label_H1_StarPOS,
  Plugins.Label_H1_SWA_Track,
  Plugins.Label_H1_AMDAR,
  Plugins.Label_H1_A3M_D3M,
  Plugins.Label_H1_TRP,
  Plugins.Label_H1_WX02,
  Plugins.Label_H1_PO6,
  Plugins.Label_H1_WxPosReport,
  Plugins.Label_H1_SWA_Snapshot,
  Plugins.Label_H1_Maintenance,
  Plugins.Label_H1_Airbus_ACMS,
  Plugins.Label_H1_Maintenance_Link,
  Plugins.Label_H2_02E,
  Plugins.Label_HX,
  Plugins.Label_HX_Undelivered,
  Plugins.Label_58,
  Plugins.Label_8B_OFFRP,
  Plugins.Label_10_ETA,
  Plugins.Label_11_INRANG,
  Plugins.Label_14_PPR,
  Plugins.Label_3A_ETA,
  Plugins.Label_81_TRAKK,
  Plugins.Label_FPR,
  Plugins.Label_C1_ATIS_PDC,
  Plugins.Label_C1_Part117,
  Plugins.Label_C1_LoadInfo,
  Plugins.Label_80,
  Plugins.Label_83,
  Plugins.Label_8E,
  Plugins.Label_1M_Slash,
  Plugins.Label_MA,
  Plugins.Label_SQ,
  Plugins.Label_SA,
  Plugins.Label_QE_Report,
  Plugins.Label_QE_Station,
  Plugins.Label_QP,
  Plugins.Label_QQ,
  Plugins.Label_QR,
  Plugins.Label_QS,
  Plugins.Label_RA_Gate,
  Plugins.Label_20_RST,
  Plugins.Label_Finnair_Slash,
  Plugins.Label_52,
  Plugins.Label_2F_PACE,
  Plugins.Label_44_PSO,
  Plugins.Label_4R_AC,
  // No preamble: after the labelled plugins on 24, 30, 32, 39, 44, 4J, 4T.
  Plugins.Label_Delta_Header,
  // Last on the gate labels (40, 41, 42, C1, 21, 3T, 5Z, 25, 3M, 3E, HX, 32,
  // 33, 48): richer plugins first.
  Plugins.Label_B3_PDC,
  Plugins.Label_Gate_Report,
  // Last on H1: the sublabel unwrap decodes the text again with every
  // plugin, and headerless MDC pages have no preamble.
  Plugins.Label_H1_DFB,
  Plugins.Label_H1_MDC_Continuation,
];

/**
 * Per-plugin metadata captured at registration time so that decode() can
 * avoid re-invoking plugin.qualifiers() (and re-allocating its arrays) on
 * every message.
 */
interface PluginEntry {
  plugin: DecoderPluginInterface;
  preambles: string[] | undefined;
}

export class MessageDecoder {
  name: string;
  plugins: Array<DecoderPluginInterface>;
  debug: boolean;

  /** Maps a label string to the candidate entries (wildcard + label-specific) in registration order. */
  private candidatesByLabel: Map<string, PluginEntry[]> = new Map();
  /** Wildcard entries (plugins that register the '*' label). */
  private wildcardEntries: PluginEntry[] = [];
  /** Membership set for wildcard entries to dedupe when a plugin also registers a specific label. */
  private wildcardSet: Set<DecoderPluginInterface> = new Set();

  constructor() {
    this.name = 'acars-decoder-typescript';
    this.plugins = [];
    this.debug = false;

    for (const PluginClass of pluginClasses) {
      this.registerPlugin(new PluginClass(this));
    }
  }

  registerPlugin(plugin: DecoderPluginInterface): boolean {
    const name = typeof plugin.name === 'string' ? plugin.name.trim() : '';
    if (!name) {
      throw new Error('Decoder plugin name must be a non-empty string');
    }
    if (
      this.plugins.some(
        (existing) =>
          typeof existing.name === 'string' && existing.name.trim() === name,
      )
    ) {
      throw new Error(`Duplicate decoder plugin name: ${name}`);
    }
    this.plugins.push(plugin);

    const qualifiers = plugin.qualifiers();
    const entry: PluginEntry = {
      plugin,
      preambles:
        qualifiers.preambles && qualifiers.preambles.length > 0
          ? qualifiers.preambles
          : undefined,
    };

    for (const label of qualifiers.labels) {
      if (label === '*') {
        if (!this.wildcardSet.has(plugin)) {
          this.wildcardEntries.push(entry);
          this.wildcardSet.add(plugin);
          // Insert the new wildcard at the end of the wildcard section
          // in every existing label bucket so that wildcard plugins are
          // still tried before label-specific ones while preserving
          // registration order among wildcard plugins (matching how new
          // buckets are seeded via wildcardEntries.slice() below).
          const wildcardInsertIndex = this.wildcardEntries.length - 1;
          for (const bucket of this.candidatesByLabel.values()) {
            // Skip buckets that already hold this plugin: a plugin whose
            // qualifiers list a specific label before '*' has already been
            // pushed into that bucket by the specific-label branch below.
            if (bucket.some((e) => e.plugin === plugin)) {
              continue;
            }
            bucket.splice(wildcardInsertIndex, 0, entry);
          }
        }
      } else {
        let bucket = this.candidatesByLabel.get(label);
        if (!bucket) {
          // Seed new bucket with all wildcard entries (in registration order)
          // so they remain ahead of label-specific plugins.
          bucket = this.wildcardEntries.slice();
          this.candidatesByLabel.set(label, bucket);
        }
        // Skip if this plugin is a wildcard plugin already in the bucket.
        if (!this.wildcardSet.has(plugin)) {
          bucket.push(entry);
        }
      }
    }

    return true;
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const text = message.text;
    const candidates =
      this.candidatesByLabel.get(message.label) ?? this.wildcardEntries;

    if (options.debug) {
      console.log('Usable plugins');
      console.log(
        candidates
          .filter((e) => this.matchesPreambles(text, e.preambles))
          .map((e) => e.plugin),
      );
    }

    let result: DecodeResult = {
      decoded: false,
      error: 'No known decoder plugin for this message',
      decoder: {
        name: 'none',
        type: 'none',
        decodeLevel: 'none',
      },
      message: message,
      remaining: {
        text: text,
      },
      raw: {},
      formatted: {
        description: 'Not Decoded',
        items: [],
      },
    };

    // Plugins that threw on this message, reported in result.error when
    // nothing else decodes it.
    const pluginFailures: string[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const entry = candidates[i];
      if (!this.matchesPreambles(text, entry.preambles)) {
        continue;
      }
      let pluginResult: DecodeResult | undefined;
      try {
        pluginResult = entry.plugin.decode(message, options);
      } catch (error) {
        // Message text comes off the air and can be anything. A plugin that
        // trips over an unexpected shape must not take the caller down with
        // it: treat it as "not this plugin" and keep trying the others.
        const name = entry.plugin.name || 'unknown';
        let detail: string;
        try {
          detail =
            error instanceof Error
              ? `${error.name}: ${error.message}`
              : String(error);
        } catch {
          // A thrown value whose toString (or message getter) throws too.
          detail = 'unprintable error';
        }
        pluginFailures.push(`${name} (${detail.slice(0, 200)})`);
        if (options.debug) {
          console.log(`Plugin ${name} threw`, error);
        }
        continue;
      }
      if (pluginResult?.decoded) {
        result = pluginResult;
        break;
      }
    }

    if (!result.decoded && pluginFailures.length > 0) {
      result.error = `Decoder plugin failed: ${pluginFailures.join('; ')}`;
    }

    if (options.debug) {
      console.log('Result');
      console.log(result);
    }

    return result;
  }

  private matchesPreambles(
    text: string,
    preambles: string[] | undefined,
  ): boolean {
    if (!preambles) {
      return true;
    }
    for (let i = 0; i < preambles.length; i++) {
      if (text.startsWith(preambles[i])) {
        return true;
      }
    }
    return false;
  }
}
