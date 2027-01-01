// SHA-256 of each clampd release binary this action may run, copied from
// the release's SHA256SUMS when this action is released. A version that is
// not listed here is refused: the action never runs a binary it cannot check.
export const DEFAULT_VERSION = "0.3.21";

export const CHECKSUMS = {
  "0.3.21": {
    "aarch64-apple-darwin": "5074f089d9686932e45371f32fe158b4fd202bbd45606d61db52638a4930bd11",
    "aarch64-unknown-linux-musl": "fd1d8b702bcc4c87f474d6f8af95cb6cd88bfbc21fb6803f13d4d5fa96ca86dc",
    "x86_64-apple-darwin": "1400f8045d13f07854d28496160879fc5fc18c760e7ca627e61a10e735b0c47d",
    "x86_64-unknown-linux-musl": "b145bf0129337199a416f0e6eb29d63af311996096bea6bcfae5c8191c0b459e",
  },
  "0.3.20": {
    "aarch64-apple-darwin": "4fc92fd0280f1fa0b1a8ab07ee12cf1995fa9dd6a00c4296a870b822e7328ddb",
    "aarch64-unknown-linux-musl": "c3da010fa04e4e722a5cdf7fcb9658cf07d372f7372d0205897da66ccc2b797b",
    "x86_64-apple-darwin": "a67f6e614abc5e2b59736d0c4eaf745fa5bae6f5a9305955c627b843cbfcd574",
    "x86_64-unknown-linux-musl": "57b44897132b0e6223d1abc7d87ceefd932e7fe2d9994bba44a3b03bc38550c3",
  },
  "0.3.19": {
    "aarch64-apple-darwin": "258fb815228ed8eff178e389a8d276113fc3ceebd891881c9f5b4f66f7e7f930",
    "aarch64-unknown-linux-musl": "4cf92a3672d7e23e09ca361eb0535713a0840ef8b426dfadb7af5d669670c337",
    "x86_64-apple-darwin": "926312c12f3c61f7de4d4c230f1ff5def35074da43b4369cdeac431c343329a6",
    "x86_64-unknown-linux-musl": "b507deda380514c2308795ad65f2d02b8356bcaedff8e16e874397dfe2f9168b",
  },
  "0.3.18": {
    "aarch64-apple-darwin": "984a797ee5b5cf6bb6e83f32398b9f9cd28017d1bf57f51306ccb03c4a8e1119",
    "aarch64-unknown-linux-musl": "62b4f96af580a7369c597826bcd621e29a3fbaf5feaf16cf9eda66fe1a0dae9f",
    "x86_64-apple-darwin": "33f764f174b34bfb7a322732b31738f330719501f73897766e8db3dc4cdccdbc",
    "x86_64-unknown-linux-musl": "f86e71990ec7e96d63791fcf9c703c160a70cb04900d92527666d0f506b5bbcf",
  },
  "0.3.17": {
    "aarch64-apple-darwin": "d1e41bae07431dc7cc251aa64208ee46284c8c1d2091801f144a27bc2550a681",
    "aarch64-unknown-linux-musl": "16e5b2eded51348c3aa13e68f8ae2897d36d68e6544baa522787fb5a2b13bf4b",
    "x86_64-apple-darwin": "746ad129094dc871f01ea64c9346c6b9f5af4727453526cd6f3cfab961be7baf",
    "x86_64-unknown-linux-musl": "ec40ebed5b13bf771ac1d7586c32407d0ab3798ee35eb97ea95d21698f75be4c",
  },
  "0.3.16": {
    "aarch64-apple-darwin": "d8fe3633051ff3094b3b43379ffd93f39bcc574422c92556ecf79520079a5816",
    "aarch64-unknown-linux-musl": "ef4d1963c5bf0a0b31d0fa3efb48067e06b6e8bf5fdbbc588917f157e8c4f06e",
    "x86_64-apple-darwin": "02c0eedcf188185b50fc4c548fd3538218545959fc8ac46e141d19d009a80cb2",
    "x86_64-unknown-linux-musl": "bf765bb62d3842783616efb44f6c6502f5902ada1a3a0e350d37c4713168cbee",
  },
  "0.3.15": {
    "aarch64-apple-darwin": "d5af94dc8fde10122973af40b778e88a614b5b70d4f725ba4b66d568f810dfa3",
    "aarch64-unknown-linux-musl": "0b1be19805ffc34a68fdc960a2c446d7da04e27f8a1e24215760b1a90d5bb88f",
    "x86_64-apple-darwin": "3a3e6913322697a0477720aec25b1df0c7fd1c8fdeecf116e3b974100a36a8ac",
    "x86_64-unknown-linux-musl": "5f547e7350366b559fe9a3ef59e3ebc410e255674f101a07799a16097fa2f59c",
  },
  "0.3.14": {
    "aarch64-apple-darwin": "2d4b29fe4183b717f21931fe05eb42784176a0997d6c9126e1500343d5a48bf6",
    "aarch64-unknown-linux-musl": "98a01edb508d817f9fb122c36d87bbe36a06e75527fc224c12a7ff0dd8247e1e",
    "x86_64-apple-darwin": "eda78a36c91a68eebe9615326ba72c3924a205f0bf5f89fb0353c1911dd43ba5",
    "x86_64-unknown-linux-musl": "c6bb076c84df8a23cb44fbff950f81bb3baf5db9c8f3f7ef846bb9000f3209d2",
  },
  "0.3.13": {
    "aarch64-apple-darwin": "a74b4a8e312c74676bbd08b32f59d8445ed35fade589b47753754eeac4c9e3da",
    "aarch64-unknown-linux-musl": "6a47dc1f0b3afca9115c8d07bdb5932a3dbadb1f6ae95b0a22b0e901afa7adeb",
    "x86_64-apple-darwin": "1583545af62f103ebe938b86ddcd4a919d4523fdfc7a0ccaf215bceb7dcc349b",
    "x86_64-unknown-linux-musl": "e03e6b62c35e4aee94377a2088c43d139abd527ffea5e2a3a29a446bc9038a8c",
  },
  "0.3.12": {
    "aarch64-apple-darwin": "ad1662e1736be64d78156445a86746c2185d8adae2b7c0ec91ffd332558db2a4",
    "aarch64-unknown-linux-musl": "6fd914c0a1819890ade386dfce13ddcfa2ddf42b91f413016e8d8832315402c6",
    "x86_64-apple-darwin": "475255cadc77d808181ccd83ee15381e08467c5afa728df229b4b1dbacea4df4",
    "x86_64-unknown-linux-musl": "f2b364f8115ff6f0d322b2f26997be2d6ef663039ee4d372c0d39d6529db4bf4",
  },
  "0.3.11": {
    "aarch64-apple-darwin": "4ef455c43b3590bd7748b700d5d986e13e0be8985b3a55ac0b5b67ee1c595650",
    "aarch64-unknown-linux-musl": "46b69fe6c5908ad4d142e62f442cec5cd4287f6407feafb138561c0e77d808b3",
    "x86_64-apple-darwin": "809cc18f195c35a8769820e18ec8dce3e85e6c8bbd25326e55c6f089c2db038c",
    "x86_64-unknown-linux-musl": "192e00cca99cae4f2580bb8ee34e450570b95da56d945e472f54f5323bb4d2ef",
  },
  "0.3.10": {
    "aarch64-apple-darwin": "ce08a81c0f82b4f822fa9b17535c2947bdd8112ca5500b3565eb4bac7fdb710f",
    "aarch64-unknown-linux-musl": "9b6cf003fe4bf753b43abba5e1e1490ff6eb8722262a9861644fd10066e958f4",
    "x86_64-apple-darwin": "c3c5802b963c3602c43ace6469e421fcaa2284b0b4486bae9c7a355c246eca90",
    "x86_64-unknown-linux-musl": "56aabd445879401c6445cae4278a5958c2b09947ee1448237d13e36596d62b3c",
  },
  "0.3.9": {
    "aarch64-apple-darwin": "35295090fa307fe8bab9b28a9aecc489f16828814537b918572f4a6bf84ee923",
    "aarch64-unknown-linux-musl": "82dfe5f9474dfff1a3c17fef609c19b9cb36aa70a92d388c186fc92af4b26e03",
    "x86_64-apple-darwin": "2d65aa9a99f83b9ad6f9a1cb4721a2b683df4ebe53ba68a5c7580fb1976de234",
    "x86_64-unknown-linux-musl": "617285921213cd809c10ba9d16e6b5691902bcb66d44da358a599b5fb375dc3d",
  },
  "0.3.8": {
    "aarch64-apple-darwin": "d859cabdad84fcc92762a7a6707892b8f1f800ce96f89596b252bb7d47915b19",
    "aarch64-unknown-linux-musl": "74a4c79fcb14b32ef02d523bd16a996104f63625822bf8b74e434acb3232d0a7",
    "x86_64-apple-darwin": "59883f9d7e3e198b611e36da2b3720acbb5db287967417d6ce248ea9abb7f6bb",
    "x86_64-unknown-linux-musl": "2ebfeab28955174d4d6a2ce2a418d232d9d90af8a245249a40ffe065732c13d3",
  },
  "0.3.7": {
    "aarch64-apple-darwin": "4ab03d1c416ae172c291f656cf69879c5be4e0996ef4429a9a432713ce2d40cc",
    "aarch64-unknown-linux-musl": "909eb37a735c815006d4c9d014ba848d38931b8af077b05167ba4ea764b66d55",
    "x86_64-apple-darwin": "d6235dcf7bc19753e216d7dba471eb3828fb410cd32c6dcd007365b7368f5b83",
    "x86_64-unknown-linux-musl": "dfe75c31a0488b0ac3d0ffb63973b5105c4a0049b379ee9c107516710d7126e3",
  },
  "0.3.6": {
    "aarch64-apple-darwin": "bc9743f562d060fef0df509f2b55dfa1c109960efe455fdbbec3571b35fc965d",
    "aarch64-unknown-linux-musl": "b64eaa42ea6e1868f021b3faa87e19b001f09a87f2ba619351c8b0923b04670a",
    "x86_64-apple-darwin": "b8133f63b445ff280991408699424034ccdd0afa34c25d1f602ebceeadc2a0cd",
    "x86_64-unknown-linux-musl": "e869eb13b0cb211a232adb1da7846f397903d5efc4f7cd3b7ba0573871445fa4",
  },
  "0.3.5": {
    "aarch64-apple-darwin": "af8ef78b11031a259f1f13d864ce3315f1f4864931d073a843b7ca76129ad508",
    "aarch64-unknown-linux-musl": "355a0fae4118f2195df7abf14694a47dd3f325b551279c5eac055656bae5c33e",
    "x86_64-apple-darwin": "e41f2f2fdfbc21fa308ae66f3bfc6a074bdea9fac0fe2d4cd723a15051132a6e",
    "x86_64-unknown-linux-musl": "6a27da3957e77072eb440632d8d1660a6f442bb23984bdc9f8d18d25656b0616",
  },
  "0.3.4": {
    "aarch64-apple-darwin": "0dfa395fead3a2eb56554210ed0faa36df2e0eb0ca3bdf985a785d117fa5622c",
    "aarch64-unknown-linux-musl": "81f9cf377c9b3629a162faeaea0b38c69570f51e1ef136dc6f88c612e59800dd",
    "x86_64-apple-darwin": "9c357e401ce4abcc61b2527149a9c4d0673d60b86b9e0b47f2ada77c6d1f96d8",
    "x86_64-unknown-linux-musl": "406b2c95239a892d88286950e720732891674c9705938c12ef859b4ea92227a7",
  },
  "0.3.3": {
    "aarch64-apple-darwin": "11b2346164fb71d0d4ba229bb5e36ddd559ad7ac7d22a5f22a66a2126687ece8",
    "aarch64-unknown-linux-musl": "03afd764a2eae940335b08c176c964502226193182a8677369dc58219d54b05e",
    "x86_64-apple-darwin": "0041661aa7527a5fa3c8213ba895ec66dea59f2f1437df829169d399e6e7ce3c",
    "x86_64-unknown-linux-musl": "9c6ea605f8d59f641a42e91de9cd4656eb8decf4c21a9683cdb5e7d3ae79062c",
  },
  "0.3.2": {
    "aarch64-apple-darwin": "37c83440bd987aed5805228ab9d59bcc8aaaff5475424399ebcc1f9f1050d8be",
    "aarch64-unknown-linux-musl": "1d1f1428019c387865737324663ed800e2847f32c0f1688c211826b0bea82bf3",
    "x86_64-apple-darwin": "46d5090f4280b93a69cd4329e6f066e0f05baef5d5c506ae1b7d1ae80c61452e",
    "x86_64-unknown-linux-musl": "39fcd13ed663dc2b6fcd855a65c1031707eaa2df32108204466be815ec31dc04",
  },
  "0.3.1": {
    "aarch64-apple-darwin": "c4e30ac0f1c4061ac7ed05bcaa2e8ba340dccd610a90d244a3036a0453566907",
    "aarch64-unknown-linux-musl": "6be01082902ef5212f96be90fad1d3de5450039d4faba4c4f64ef146f8db8386",
    "x86_64-apple-darwin": "304f63faabe6ed1ba6690cb95a975cf8ac728dc138e05cd322ebb37c183a7d7e",
    "x86_64-unknown-linux-musl": "fc99b22d45f1414eed09f040581cd2cbadf1db3967da062415f4528a946db0e3",
  },
  "0.3.0": {
    "aarch64-apple-darwin": "7399378742c60bf9ea3bec4b8382579b349b7d9b7c0b966f8a4a0290c797b96b",
    "aarch64-unknown-linux-musl": "ec3c3d8927a2c1e31857b91d69634b83d218d7af9931c03ccc17973e6c69c818",
    "x86_64-apple-darwin": "09f9f07e2eccb6e3ad292ec7953a8b25a2396feebde3b2e1317e4eea17564496",
    "x86_64-unknown-linux-musl": "c17862bbe1263f6d9565e58f38dac6d7c9bc0f5ec9d9f9556962c629707e4652",
  },
  "0.2.3": {
    "aarch64-apple-darwin": "150635af43a44227a1bf5772d3770f402dc314d581fda79ef6257b97b6f5d0d4",
    "aarch64-unknown-linux-musl": "d1c6ebf94c393fb089c5c57381c97e61a53704fbb52120bdedfc33ce9f91f0bb",
    "x86_64-apple-darwin": "928907cf6960be02b5c68bcb366d1f5e184e3f2145a472eaa014a5e12b1faa71",
    "x86_64-unknown-linux-musl": "4fde86a74cb70cf12bc4660bdba9af825e83da6f63b4f86135306734f9fd113d",
  },
  "0.2.2": {
    "aarch64-apple-darwin": "5f5ed8c1df13ceb6c9d465f1828a6ca7e45e50b0119c1e27eedb0aac262d871c",
    "aarch64-unknown-linux-musl": "1c161acccf7fccb721167a94c6636162fd64d274ee4df9de0b3f4c859055e0ec",
    "x86_64-apple-darwin": "50187eb19fd96c805ec28b7c3ad0377b4af409fa19325b4bda949ecb10e5d574",
    "x86_64-unknown-linux-musl": "5ec24bd561d63c4e2d248866bb1b12c692dadca45d61a4797a3b13652ac74e07",
  },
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
