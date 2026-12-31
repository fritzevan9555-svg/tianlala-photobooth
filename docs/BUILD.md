# Building Flashbox

[← Back to the booth](../README.md) · [Operator guide](../START%20HERE.txt) · [References](REFERENCES.md)

Use Windows x64, PowerShell 7, Node.js 22.12+ and npm. For booth PCs, the [release packages](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest) include the runtime and mobile setup.

## From a clean checkout

~~~powershell
npm.cmd ci --ignore-scripts
.\build.ps1
.\Flashbox\Flashbox.exe
~~~

The build checks the Electron 45.8.2 archive against a pinned SHA-256 and packs `src` into `resources\app.asar`. New profiles use **Mobile data only**. The public checkout has no release registration file. Pair a mobile service for that build or select **Booth Wi-Fi only** for local development. Run `node tests/sharing-default.cjs` to check the first launch, the unpaired state and saved choices.

| Command | Output |
| --- | --- |
| `.\build.ps1` | Runnable `Flashbox` folder |
| `.\build.ps1 -Zip` | Folder, portable ZIP and `.build\SHA256.txt` |
| `.\build.ps1 -Installer` | All of the above plus the per-user MSI and an offline setup EXE containing the same MSI |

The MSI build uses the checksum-pinned [WiX Toolset 3.14.1 binaries](https://github.com/wixtoolset/wix3/releases/tag/wix3141rtm). Both packages start from a fresh runtime archive. Build only from a reviewed checkout. Everything in `src` is distributed, including any files ignored by Git.

To check a release download in PowerShell, compare the full result of `Get-FileHash .\Flashbox-Setup.msi -Algorithm SHA256` with the matching line of SHA256.txt. The installer is unsigned. A checksum checks file contents and does not identify the publisher.

## Build a Mac disk image

Run these commands on each Mac architecture you want to ship. Use Node 24 and the macOS command line tools. The script checks the pinned Electron archive, builds a native app, signs it ad hoc, then verifies and mounts the DMG. It opens the mounted copy with a temporary profile, builds a Strip album and simulates printing to a PDF.

~~~sh
npm ci --ignore-scripts
mkdir -p .build
node node_modules/@electron/asar/bin/asar.mjs pack src .build/app.asar
node installer/mac.mjs
~~~

For official releases, the **Mac disk images** workflow takes the draft release ID and verified Windows ZIP SHA-256. Run it from the same main commit as the draft. Each runner reuses the verified `app.asar`, checks the mounted copy byte for byte and uploads its tested image to the draft. Verify all five package hashes and attach SHA256.txt before publication. The workflow does not publish the release. The images have no Apple Developer ID signature or notarization.

If an Apple silicon runner is unavailable, the **universal** workflow target builds both slices on an Intel Mac. It uses the same Apple silicon download name. The workflow verifies both architectures in the mounted executable and framework, then runs the app on the host processor. For a local universal build, use `FLASHBOX_UNIVERSAL=1 node installer/mac.mjs`.

## Run the checks

### Mac UI tests

Use a logged-in Mac desktop. Set `FLASHBOX_EXE` to the executable inside a complete packaged app. For example, run the following from the project root.

~~~sh
FLASHBOX_EXE="/Applications/Flashbox.app/Contents/MacOS/Flashbox" node tests/payments-ui.cjs
~~~

The launcher checks the app signature, the Electron archive header against the bundle metadata, and access to the Mac desktop. If a check fails, the test exits with an error before starting Electron. Chromium tests also check desktop access. Rebuild the entire bundle when the archive changes. Replacing only `app.asar` and signing the copy can leave stale metadata. Run `node --test tests/mac-launch.cjs` to check these safeguards without a desktop.

### Test suites

Build first. Run tests sequentially from the project root. They share output locations. The media test requires `ffprobe` on PATH and a Playwright Chromium headless shell. Set `FLASHBOX_TEST_BROWSER` to its executable path if needed. The GIF quality test uses `ffmpeg` to decode a moving resolution chart and checks all 15 frames for synchronized motion in the Strip, 4-Grid and 6-Grid layouts. The phone startup test blocks external scripts, tries older browser APIs and restarts a stalled transfer.

~~~powershell
$ErrorActionPreference = 'Stop'
foreach ($suite in 'operator','booth','editor','themes','frame-proof','devices','rollout','pairing','cloud','phone-start','phone-expiry','fast-share','gif-quality','media','guest','camera-resolution','camera-faults','printer-faults','direct-print','print-recovery','print-orientation','booth-soak') {
    node "tests/$suite.cjs"
    if ($LASTEXITCODE) { throw "Failed $suite" }
}
node tests/reliability.cjs --fast
~~~

The packaged `--self-test` mode uses Chromium's synthetic camera, a simulated printer list, simulated paper settings and PDF output. The direct print tests run the production handler with substitute Windows and Electron responses. The rollout test installs a copy and a shortcut inside its own test directory. The cloud tests use Miniflare. For timed countdowns, drop `--fast`. Set `FLASHBOX_CYCLES` to change the number of sessions.

**Printer monitoring.** Run `node tests/printer-sales.cjs` to simulate unplugging during checkout, late status replies, payment confirmation, and reconnects. These tests use local fixtures and never create real payments.

**Guest delivery.** Run `node tests/delivery.cjs` to check the Print + QR and Digital only paths in a disposable profile. It tests six screen sizes, retakes, QR sharing, a simulated print, blocked digital print requests and the saved operator setting. Screenshots appear in `tests/results/delivery-*.png`.

**Operator access.** Run `node tests/operator.cjs` to check PIN setup and changes, cooldowns, kiosk recovery, gallery and settings access, and relocking after inactivity. The test uses a disposable profile with a simulated camera and printer. It never changes the operator PIN on your booth.

**Camera resolution.** The resolution test checks automatic mode, driver fallback, saved manual choices and four synthetic 3840 × 2160 individual JPEGs in a ten-file QR album. On a booth PC, use **Settings → Devices → Test camera** to confirm the actual stream dimensions and frame rate.

**Camera and printer checks.** The orientation test needs Poppler's `pdftoppm` on PATH. It measures image coverage and rotation on portrait and landscape PDFs for two paper sizes. The accelerated soak uses Chromium's synthetic camera, a simulated queue and one PDF per session. It attempts a second simultaneous print and checks that the camera tracks close and the app returns home. Set `FLASHBOX_SOAK_CYCLES` to change the default 100 sessions. It leaves synthetic JPEGs and a report under `tests/results/soak-*`. Monitor disk space on longer runs.

Set `FLASHBOX_SOAK_QR_EVERY` to a positive interval to include a local album in the first session and then once per interval. The test checks each matching JPEG, individual photo, GIF and video without publishing an album. `FLASHBOX_SOAK_HOURS` spreads the same sessions across elapsed time. Each run writes process counts, working set samples and progress to `progress.json` and writes `report.json` only after all checks pass.

For an optional 24-hour simulation on a dedicated test PC, keep Windows awake and the terminal open. This example covers 500 sessions and 13 albums. It leaves the real hardware idle. The simulated run cannot measure physical camera stability, ribbon use or paper handling.

~~~powershell
$env:FLASHBOX_SOAK_CYCLES = '500'
$env:FLASHBOX_SOAK_QR_EVERY = '41'
$env:FLASHBOX_SOAK_HOURS = '24'
node tests/booth-soak.cjs
~~~

The print recovery test simulates a missing callback, a restart with an outstanding job, late responses and a stuck guest screen. In production, `pending-print.json` in the Windows profile stores the pending job details without photo data. Resolve a hold from **Settings → Devices** after inspecting the output and queue. The app never replays a job from that file.

Before distributing a build, check initial install, upgrade and uninstall under the target Windows policy. On each hardware configuration, run a supervised full-day test with real print media and phones on cellular data. Test idle resets, disk space, interrupted connections, an offline printer and restarts.

## Mobile delivery

The official installer and ZIP use the Tianlala Serpong service. It has a dedicated Worker and a separate SQLite-backed Durable Object namespace. Other applications' photo libraries and media buckets are outside this service.

1. **Activation.** On the first mobile test or transfer, each Windows profile creates a random upload credential, registers its digest and saves its connection through Electron safeStorage. Existing manual connections take precedence. Disconnect opts out locally.
2. **Sharing.** The booth packages one session, encrypts it with AES-256-GCM and uploads the ciphertext. The link fragment holds the file ID, key and type. Anyone with that link can download the session. The phone page offers a ZIP and individual files.
3. **Expiry.** Each successful upload starts a fixed 24-hour clock. A Durable Object alarm deletes the encrypted chunks and metadata. Every read checks the saved deadline, even if the alarm is delayed. The first expired read also clears any remaining data. Incomplete uploads have a 15-minute cleanup alarm. Local booth Wi-Fi links expire after 15 minutes. The local Gallery, saved downloads and booth registration remain independent.

The release's registration value is recoverable by anyone with the app. It lets new installations enroll. Treat the service as public and monitor usage. It grants no Cloudflare account permissions. Never embed Cloudflare API tokens or private `.boothlink` files in an app.

| Automatic service limit | Allowance |
| --- | --- |
| New registrations | 500 per UTC day across the service |
| Uploads | 12 per minute per registered profile |
| Daily shared budget | 30,000 units. Each upload uses 4 plus one per started 512 KiB of encrypted data. |
| Encrypted upload | At most 16 MiB, including 28 bytes of encryption overhead |

Provider limits also apply. Check [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [Workers limits](https://developers.cloudflare.com/workers/platform/limits/). The service can reach capacity. Use **Booth Wi-Fi only** on a trusted network for local transfers or offer a new QR from Gallery later.

### Run an independent service

Run `node prepare-mobile.cjs YOUR-SUBDOMAIN` with the workers.dev subdomain label of your own account. This prepares files locally and makes no deployment requests.

- Review `.build/tianlala-serpong-booth-YOUR-SUBDOMAIN`. Create a **new** Worker using the generated metadata, `worker.mjs` as an ES module and `mobile.html` and `phone.txt` as text modules. Use the first-deploy migration only for a new namespace. Preserve the namespace and bindings on updates.
- Enable the Worker's workers.dev address. Keep `UPLOAD_HASH` and the resulting connection file private. Pair the source build under **Settings → Sharing → Advanced connection → Load .boothlink**. Use **Test QR** with a sample before handling guest photos.
- For your own automatic distribution, use a separate, random 32-byte base64url registration value. Bind its lowercase SHA-256 hex digest as `EDITION_HASH`. Place the Worker HTTPS origin and the registration value in an ignored `src/activation.json` as the fields `origin` and `edition`. Rebuild and test in a clean profile. The client restricts the host to `tianlala-serpong-booth.<subdomain>.workers.dev`.
- Keep test output, directory backups, uploads, connection files, environment settings and account credentials outside Git. Review the packaged app before publishing.

## Code map

| Start here | Responsibility |
| --- | --- |
| [main](../src/main.cjs) · [preload](../src/preload.cjs) | Windows app, guest restrictions, gallery, printing and installation |
| [editor](../src/assets/editor.js) · [templates](../src/assets/templates.js) · [stickers](../src/assets/stickers.js) | Photo layout and artwork |
| [motion](../src/assets/motion.js) · [GIF encoder](../src/assets/gif-worker.js) · [album](../src/album.cjs) | Recording, live loops, recaps, album assembly and checks |
| [sharing](../src/sharing.cjs) · [Worker](../src/service/worker.mjs) · [phone](../src/service/phone.js) | Pairing, uploads, local sharing, expiry and downloads |
| [catalog](../src/catalog.cjs) · [preflight](../src/preflight.cjs) · [health](../src/health.cjs) | Device guide, driver status, print queue and disk checks |

The Tianlala mark was redrawn from the supplied reference. The velvet texture and sample photos were generated for this project. See the [font notices](../src/assets/credits.txt), [gifenc license](../src/vendor/gifenc-LICENSE.txt), [MP4 muxer license](../src/vendor/mp4-muxer-LICENSE.txt) and [QR generator license](../src/vendor/qrcode-LICENSE.txt). Electron and Chromium notices ship alongside the executable.
