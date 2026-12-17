[AIGEN Studio](../README.md)　/　[สารบัญคู่มือ](README.md)

# AIGEN Studio • Source origins and licensing

**Tela is licensed under the [Business Source License 1.1](../LICENSES/Tela-BUSL-1.1.txt).** Copyright © 2026 ScrapeGraphAI Inc. (d/b/a Sfumato AI). This version lists 2030-12-07 as its Change Date and Apache-2.0 as its Change License. The current license covers original copies, modified copies, and derivative works of Tela. Keep it conspicuously displayed. See the full text for production eligibility, exclusions, financial thresholds, and trademark restrictions.

**Tela Studio is licensed under the [MIT License](../LICENSES/Tela-Studio-MIT.txt).** Copyright (c) 2026 AofAcoustic. Retain its copyright and permission notices.

| Local directory | Pinned upstream source | Original Git tree |
| --- | --- | --- |
| vendor/tela | [sfumato-ai/tela](https://github.com/sfumato-ai/tela/tree/d36f9f8ae8be28302997e9f24fdbd78503377054) | `a7f4df9ae662767645da7edb7741f46c4bdaa1f8` |
| vendor/tela-studio | [AofAcoustic/tela-studio](https://github.com/AofAcoustic/tela-studio/tree/114183ed20d1f76c7cbc71e9aabf53928ad55aa2) | `b93a65c7e7e64d4742d7761375bf878b8b4a5b23` |

These source snapshots are unmodified at import. Their upstream histories and prebuilt executables are separate. The AIGEN base is `73884e0b6953a7c585206f3caddb776fa9414009`. AIGEN adapts the Windows launcher's engine and model discovery in `src/tela-engine.mjs` under the Tela Studio MIT license. The upstream launcher and its private settings are not executed or imported. AIGEN offers its own series editor and queue. Its build script compiles the vendored Tela sources and installs the CLI, libraries, assets and notices locally. An explicit TELA_BIN overrides this build.

See [third-party notices](../LICENSES/THIRD_PARTY_NOTICES.txt), [Apache-2.0](../LICENSES/Apache-2.0.txt), and [LGPL-2.1](../LICENSES/LGPL-2.1.txt). All component terms remain in effect. Source assets include tokenizer data and calibration files. Pretrained H3 model checkpoints, inference runtimes and user queues are separate. Check individual model rights and any bundled runtime obligations before release. No rights to third-party brands or model weights are granted by this package.

## Microsoft Edge WebView2

The Windows package uses the Microsoft.Web.WebView2 SDK 1.0.3537.50 from [NuGet](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50). The SDK license and notice accompany the binaries in runtime/WebView2-LICENSE.txt and runtime/WebView2-NOTICE.txt. The Evergreen browser runtime is supplied separately by Microsoft.
