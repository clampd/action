// SHA-256 of each clampd release binary this action may run, copied from
// the release's SHA256SUMS when this action is released. A version that is
// not listed here is refused: the action never runs a binary it cannot check.
export const DEFAULT_VERSION = "0.2.0";

export const CHECKSUMS = {
  "0.2.0": {
    "aarch64-apple-darwin": "9f7b1d0adb5dba6b3fd8e1d314f878565190da98ab2cc0b45fac8b1809b4cbfa",
    "aarch64-unknown-linux-musl": "e91199c1518279cf8b503b3df27d6ddb58a490c2778a619043ef23813228bd4a",
    "x86_64-apple-darwin": "983a818d26e43916f874cef8eb5947a5e1b03cf469d8e6e7d898c6407401fb2a",
    "x86_64-unknown-linux-musl": "20781c25f5856601f0e765f342367fa0918ef5244d24d7c414d1b7d888fb8200",
  },
};
