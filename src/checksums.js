// SHA-256 of each clampd release binary this action may run, copied from
// the release's SHA256SUMS when this action is released. A version that is
// not listed here is refused: the action never runs a binary it cannot check.
export const DEFAULT_VERSION = "0.2.1";

export const CHECKSUMS = {
  "0.2.1": {
    "aarch64-apple-darwin": "d3c6cfe7275ad06721a0927c9f15086f217c0fde3c4cbea3144923615b6aba7d",
    "aarch64-unknown-linux-musl": "f2acaf37f06a42fa5d7f5762648d5cd0471d5728dd084902f49b3b627bba971d",
    "x86_64-apple-darwin": "e865d453b1bbaa6a25760f003dec5782499594ebcbff9d1d08c8f0ad31c543c8",
    "x86_64-unknown-linux-musl": "cfeb47acfa878adffed075eb812b6e3ddb83ae83b79253b8ca90b7a637624eb6",
  },
  "0.2.0": {
    "aarch64-apple-darwin": "9f7b1d0adb5dba6b3fd8e1d314f878565190da98ab2cc0b45fac8b1809b4cbfa",
    "aarch64-unknown-linux-musl": "e91199c1518279cf8b503b3df27d6ddb58a490c2778a619043ef23813228bd4a",
    "x86_64-apple-darwin": "983a818d26e43916f874cef8eb5947a5e1b03cf469d8e6e7d898c6407401fb2a",
    "x86_64-unknown-linux-musl": "20781c25f5856601f0e765f342367fa0918ef5244d24d7c414d1b7d888fb8200",
  },
};
