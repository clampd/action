// SHA-256 of each clampd release binary this action may run, copied from
// the release's SHA256SUMS when this action is released. A version that is
// not listed here is refused: the action never runs a binary it cannot check.
export const DEFAULT_VERSION = "0.2.0";

export const CHECKSUMS = {
  // "0.2.0": {
  //   "x86_64-unknown-linux-musl": "<sha256>",
  //   "aarch64-unknown-linux-musl": "<sha256>",
  //   "x86_64-apple-darwin": "<sha256>",
  //   "aarch64-apple-darwin": "<sha256>",
  // },
};
