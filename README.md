# acars-decoder-typescript

[![NPM Version](https://badge.fury.io/js/@airframes%2Facars-decoder.svg)](https://badge.fury.io/js/@airframes%2Facars-decoder)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./License.md)
[![GitHub Actions Workflow Status](https://github.com/airframesio/acars-decoder-typescript/actions/workflows/yarn-test.yml/badge.svg)
](https://github.com/airframesio/acars-decoder-typescript/actions/workflows/yarn-test.yml)
![CodeRabbit Pull Request Reviews](https://img.shields.io/coderabbit/prs/github/airframesio/acars-decoder-typescript?utm_source=oss&utm_medium=github&utm_campaign=airframesio%2Facars-decoder-typescript&labelColor=171717&color=FF570A&link=https%3A%2F%2Fcoderabbit.ai&label=CodeRabbit+Reviews)
[![Contributors](https://img.shields.io/github/contributors/airframesio/acars-decoder-typescript)](https://github.com/airframesio/acars-decoder-typescript/graphs/contributors)
[![Activity](https://img.shields.io/github/commit-activity/m/airframesio/acars-decoder-typescript)](https://github.com/airframesio/acars-decoder-typescript/pulse)
[![Discord](https://img.shields.io/discord/1067697487927853077?logo=discord)](https://discord.gg/airframes)

ACARS is an aircraft communications messaging protocol that has been in use worldwide for a few decades. This library exists to specifically decode the text portion of the ACARS message payload.

The library is built around research and discoveries from the [ACARS Message Documentation](https://github.com/airframesio/acars-message-documentation), a community effort to document the details of the ACARS message label/text payload.

It has been written in TypeScript (which compiles to Javascript) and is published as an NPM package.

You are welcome to contribute (please see https://github.com/airframesio/acars-message-documentation where we collaborate to research and document the various types of messages), and while it was primarily developed to power [Airframes](https://app.airframes.io) and [AcarsHub](https://sdr-e.com/docker-acarshub), you may use this library in your own applications freely.

# Node.js Support Policy

- Runtime support: Node.js >= 18
- Development and CI: tests run on Node 22.x, 24.x and 26.x. The test toolchain (Babel 8) needs Node 22.18+ or 24.11+; the published package does not use it, so the runtime support above is unchanged.
- TypeScript development uses the latest stable Node types (currently v24) without forcing consumers to use a specific Node types version, since `@types/node` is a devDependency.
- The published builds are compiled targeting Node 18 runtime via `tsup` so they remain compatible across supported Node versions.

# Installation

Add the `@airframes/acars-decoder` library to your JavaScript or TypeScript project.

With `yarn`:

```
yarn add @airframes/acars-decoder
```

With `npm`:

```
npm install @airframes/acars-decoder
```

# Usage

Documentation coming soon.

## Multi-block messages

Long downlinks (maintenance pages, weather reports, flight plans) are sent in
several blocks, and only the first block carries the report's header. Join the
blocks with `MessageReassembler` before decoding:

```ts
import { MessageDecoder, MessageReassembler } from '@airframes/acars-decoder';

const decoder = new MessageDecoder();
const reassembler = new MessageReassembler();

function onBlock(block) {
  // block: { label, text, tail and/or airframe_id, message_number,
  //          message_number_seq, block_id, block_end or more, timestamp, id }
  for (const message of reassembler.add(block)) decoder.decode(message);
}
// Every few seconds, on the same clock as the blocks' timestamps:
const tick = setInterval(() => {
  reassembler.flush(Date.now()).forEach((m) => decoder.decode(m));
}, 5000);
// At shutdown, hand on what is still held:
function stop() {
  clearInterval(tick);
  reassembler.drain().forEach((m) => decoder.decode(m));
}
```

- `add` returns what is ready: a block that can't be matched (no message
  number, tail or block id) at once, and a joined message when every block up
  to the last has arrived (in any order when the feed sends part letters).
- When replaying a log, pass the log's time to `flush` (and to `add` if the
  blocks have no `timestamp`), not the machine clock.
- A feed that can't say which block is last (no part letter and no `more`,
  like dumpvdl2 stored before aggregation-server 0.44.2) has every block held
  until no block has arrived for `quietMs` (20 s), including single-block
  messages. Feeds with part letters or `more` hand single blocks on at once.
- The same block heard by a second station is dropped (the longer copy is
  kept). The aircraft is the registration (case and leading dots ignored),
  else `airframe_id`.
- libacars-based decoders and xng send the last block again with the whole
  text; it replaces the blocks held so far. A message longer than one block
  (220 characters) is passed straight through.
- For a stored list (a flight's messages), `reassembleMessages(blocks)` returns
  the joined messages in time order.

Each result has `parts`, `message_ids`, `block_ids` and `complete`.

# Contributions

Development uses two stable TypeScript packages side by side:

- `npm run typecheck` runs the native TypeScript 7 compiler against the production entry point,
  library and CLI sources. CI runs this check on Node 22, 24 and 26.
- The `typescript` dependency aliases `@typescript/typescript6`, which supplies the TypeScript 6
  JavaScript API needed by ESLint, tsup's declaration build and the Jest configuration loader.
  `npx tsc6` runs that compiler explicitly.

The native compiler is installed under `typescript-native`. The typecheck script invokes its
entry point explicitly because both compiler packages can install a `tsc` executable. This alias
also avoids opting into typescript-eslint's experimental `@typescript/native` backend, which
requires a TypeScript 7.1 prerelease. The published JavaScript still targets Node 18.

Contributions are welcome! Please follow the [ACARS Message Documentation](https://github.com/airframesio/acars-message-documentation) when implementing. Most find that this makes things a lot easier. Submit a Pull Request and we will gratefully review and merge.

# Contributors

| Contributor                                      | Description                        |
| ------------------------------------------------ | ---------------------------------- |
| [Kevin Elliott](https://github.com/kevinelliott) | Primary Airframes contributor      |
| [Michael Johnson](https://github.com/johnsom)    | Decoder plugins, testing framework |
| [Mark Bumiller](https://github.com/makrsmark)    | Decoder plugins, tests, utilities  |
