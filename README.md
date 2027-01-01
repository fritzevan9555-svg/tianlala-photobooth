<div align="center">

# Flashbox · Tianlala Photobooth

**Animated photo strips. Full 4 × 6 prints. One QR code for the whole album.**

[**Windows x64 Setup EXE**](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Setup.exe) &nbsp; · &nbsp; [MSI](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Setup.msi) &nbsp; · &nbsp; [Portable ZIP](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Windows.zip) &nbsp; · &nbsp; [Release notes & checksums](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest)

[**Mac · Apple silicon**](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Mac-Apple-Silicon.dmg) &nbsp; · &nbsp; [**Mac · Intel**](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Mac-Intel.dmg)

<img src="docs/images/formats.png" alt="Tianlala's red velvet photo picker with 6-Grid, 4-Grid and Single" width="100%">

[Operator PIN](#operator-pin-and-fullscreen) &nbsp; · &nbsp; [First event](#your-first-event) &nbsp; · &nbsp; [Guest albums](#one-scan-for-the-whole-session) &nbsp; · &nbsp; [Design studio](#make-it-yours) &nbsp; · &nbsp; [Booth checklist](#before-opening-the-booth) &nbsp; · &nbsp; [Developers](docs/BUILD.md)

</div>

Flashbox is a Windows and Mac photo booth built for Tianlala Serpong. Guests can choose a 6-photo grid, a 4-photo grid or a single photo, retake any shot, decorate the frame, print a full 4 × 6 sheet and save the whole session to a phone. Capture, editing and printing work offline. The official Windows release connects to the shared Serpong download service automatically, so guests can use mobile data.

> **Flashbox 1.5.6** · [Published releases](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases)
>
> **SELPHY CP1000 paper & ink cassette detection.** Catches out-of-paper and out-of-ink-cassette states reported via Windows `Win32_Printer` error fields (`DetectedErrorState`, `ExtendedDetectedErrorState`, `ExtendedPrinterStatus`), active print-job `PaperOut` flags, and macOS CUPS `-warning` reasons, `marker-levels=0`, and `lpstat -p` alerts. Shows **Printer error** with specific guidance (`Out of paper sheets`, `Out of ink cassette`, or `Paper and ink do not match`) while keeping Digital only open.
>
> **Live printer checks.** Flashbox checks the selected printer every five seconds while taking orders. A red **Printer error** banner disables Print + QR and keeps Digital only available. Printing returns after a successful check. Existing interrupted jobs and repeated failures still need staff attention.
>
> **Larger sticker controls.** Larger tabs, categories, editing controls and navigation buttons. Dragging a sticker keeps the photo clear.
>
> **Instant saved theme on launch.** Eliminated the 1-second flash of the default white screen on startup — your saved theme renders immediately while the payment status check runs in the background.
>
> **Direct sticker screen after capture.** Right after the last photo is taken, Flashbox opens straight to **Add stickers to your strip** with drag-and-drop stickers, templates, frames, **Skip**, and **→ Next** to proceed to print & phone QR. Live GIF/MP4 encoding starts in the background while guests decorate.
>
> **Cleaner dropdown menus & narrow-screen settings polish.** Custom inset chevron arrows sit cleanly inside every `<select>` box across Settings, Review, and Print Preview, and narrow-screen preview cards stack cleanly with zero overlap.
>
> **Camera & printer reliability + black-swan backups.** Optional backup camera failover, rotated USB ID recovery, blank/no-signal frame detection, automatic `Print + QR` pause after 2 consecutive print faults (keeping **Digital only** open), **`R-XXXX` paid reprint claim codes** with instant digital QR fallback, expanded macOS AirPrint/CUPS checks, and pre-payment camera/storage guards.
>
> **FluxPay QRIS checkout & copy picker.** Choose **Print + QR** (`1–5` copies, `Rp25.000 / sheet`) or **Digital only** (`Rp5.000`), pay directly on screen via dynamic QRIS, or use the operator PIN for **Free / Cash** sessions. Turn it on under **Settings → Payments**.
>
> **Easier Booth settings.** Redesigned settings cards make frames, devices, sharing, payments, and booth controls simpler to navigate.
>
> **See every shot move at once.** Choose **4-Grid** or **6-Grid**, then tap **Grid GIF** on your phone. All four or six moments loop together in your finished design. Choose **Digital only → Strip** for the vertical **Strip GIF**.
>
> **128 stickers and a simpler digital review.** Browse 16 sticker collections and tap the gold **Save to phone** button to get a QR album. When updating, close Flashbox and run the installer under the same Windows account. Upgrades keep your saved QR mode.
>
> **Phone downloads.** The viewer now loads with the page. Guests can see transfer progress and restart a stalled download from the same link. Cloud links expire after 24 hours.
>
> **Live GIFs.** Loops export at up to 960 × 540. A shared color palette keeps backgrounds steady. Larger albums can use smaller GIFs to keep all 15 frames in each loop.
>
> **Camera resolution.** Choose **Highest available · Auto** to request the camera’s largest native size, including 4K on supported hardware. Check **Test camera** for the resolution the camera delivers.

## Operator PIN and fullscreen

<img align="right" width="205" src="docs/images/controls.png" alt="Operator controls for Gallery, Settings, exiting fullscreen and returning to the booth">

**Before guests arrive**, enter a six-digit PIN twice. Flashbox starts in locked fullscreen. Keep a private copy of your PIN. It belongs to this Windows profile and stays out of design exports.

- Tap the **lock** on the welcome screen or press **Ctrl + Shift + G**. Enter your PIN for **Gallery**, **Settings** or **Exit full screen**.
- In windowed mode, those tools still require your PIN. Press **F11** and enter it to lock the booth again.
- Change the PIN in **Settings → Booth**. Returning to the booth locks the tools. They also lock after 90 seconds without input. Five incorrect attempts pause entry for 30 seconds.

For unattended use, restrict the booth's Windows account separately. Flashbox controls its own window. [Windows Assigned Access](https://learn.microsoft.com/en-us/windows/configuration/assigned-access/) can limit which desktop apps the booth account can run.

<br clear="all">

## Your first event

1. **Install.** Run [Flashbox-Setup.msi](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Setup.msi) and open the desktop shortcut. For portable use, extract the [entire ZIP](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Windows.zip) and open `Flashbox\Flashbox.exe`. Keep the folder together. Choose one method per PC.
2. **Check the camera and printer.** Press **Ctrl + ,** and enter your PIN to open Settings. In **Devices**, select your camera, choose **Highest available · Auto** and press **Test camera**. For 4K UHD, look for **3840 × 2160** in the live readout. Choose your printer by name, set the matching paper in Windows and check a **Test print** on real media.
3. **Try the QR.** Go to **Sharing → Test QR** with the booth online. Turn off Wi-Fi on your phone and scan the test card. The release connects on this first test or the first mobile transfer. No pairing file or operator login is needed.
4. **Take a grid.** Press **Click to Start → Print + QR → 6-Grid → Choose a frame → Open camera → Take photos**. Use the thumbnails to retake a shot. Choose **Stickers & more**, then **Apply**. Try **Save to phone** and **Print** before opening the booth.

**If the printer needs attention**, turn on **Settings → Booth → Digital only** and save. A **Coming soon** banner appears on the disabled **Print + QR** card. Guests choose **Digital only**, take their photos and tap the glowing **Save to phone** button to open their album. Keep a QR mode enabled in **Sharing**. When the printer is ready, use **Devices → Test print**, then switch **Digital only** off and save. Each booth remembers its own setting. Each guest starts with a fresh choice.

<img src="docs/images/digital-only.png" alt="Digital only mode with a gold Coming soon banner over the disabled Print + QR option" width="100%">

> The Windows packages are unsigned. Compare the download with [SHA256.txt](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/SHA256.txt) and follow your PC's installation policy. If an earlier built-in installation exists, read the [operator guide](START%20HERE.txt) before updating.

### Install on Mac

Choose the disk image for the chip shown in **About This Mac**. Check its hash against **SHA256.txt**, open the DMG, drag **Flashbox** to **Applications**, then eject the image. The Mac apps are ad hoc signed and have no Apple notarization. macOS may block them. Follow your device policy.

Open Flashbox from Applications, set an operator PIN and grant camera access when prompted. In **Settings → Devices**, choose the printer you added in **Printers & Scanners**. Direct printing checks the macOS queue and looks for a 4 × 6 inch or 100 × 148 mm paper default. Test the hardware before an event. You can keep guest sessions digital and print from Gallery using the system dialog.

## One scan for the whole session

<img align="right" width="224" src="docs/images/album.png" alt="Phone album with selectable photos, GIFs and video">

A six-photo grid gives guests **15 downloads**. Tap **Grid GIF** to see all six photos move at once, or choose **Download all 15 files** to keep the ZIP.

| File | What guests get |
| --- | --- |
| `Booth.jpg` | The finished 6-photo grid with the chosen frame and stickers |
| `Photo-01.jpg` through `Photo-06.jpg` | Each approved photo without the frame |
| `Live-01.gif` through `Live-06.gif` | A live 1.5-second loop for each shot, up to 960 × 540 |
| `Video.mp4` | All six live moments in order, in one silent 9-second video |
| `Loop.gif` | The entire animated grid, including the frame, stickers and filter, at up to 960 × 640 |

**Digital Strip gives you nine files.** Download the framed JPEG, three photos, three individual GIFs, the combined video and **Strip GIF** (`Loop.gif`). The strip plays all three bursts together for 1.5 seconds at up to 432 × 1296. Choose **Download all 9 files** for everything in one ZIP. Older albums keep their original files.

**Every photo layout includes motion in the QR album.** With QR sharing enabled, the camera captures a short burst around each shutter press. A retake replaces that photo and its loop together. Tap **Save to phone**, scan the code and wait for the album before tapping **Finish**. Single gives four files, 4-Grid gives eleven and 6-Grid gives fifteen. The video can fall back to WebM.

**Individual photo quality.** Each JPEG keeps its capture dimensions when it fits the 16 MiB QR album. Flashbox tries stronger JPEG compression before reducing photo dimensions. Print layouts and video keep their own output sizes. Photos and GIFs from older sessions retain their original quality.

**Scan as soon as the QR appears.** Flashbox prepares clips locally while guests review their photos. On a connected booth, tapping **Save to phone** can show the code while the encrypted album uploads. Keep the phone page open and the files appear automatically. The booth enables **Finish** once the upload succeeds.

**Cloud links last 24 hours from upload.** Anyone with the link can download the album during that time. Scanning again keeps the same deadline. At expiry, the service blocks access and schedules deletion of the cloud copy. Local booth Wi-Fi links last 15 minutes. The operator can share a new code from the local Gallery. Older saves and sessions made with QR sharing off may contain only the finished file.

<br clear="all">

## Make it yours

<img width="100%" src="docs/images/frames.png" alt="Christmas frame selection before opening the camera">

Guests can preview a frame using sample photos while the camera is off. Browse 18 collections including Christmas, New Year, Cute, Seaside, Arcade, Travel, Festivals and Monochrome. Disable guest editing to use a fixed event design.

| Welcome screen | Guest review |
| :---: | :---: |
| <img src="docs/images/welcome.png" alt="Red velvet Tianlala welcome screen and customizable start button"> | <img src="docs/images/review.png" alt="Six-photo review with filters, retakes and print controls"> |
| Replace the logo, background, text and button, or upload a full-screen poster. | Let guests choose a filter, edit a frame or retake one photo. Lock the design for branded events. |

<img width="100%" src="docs/images/stickers.png" alt="Drag, rotate and resize an illustrated sticker on a six-photo grid">

In **Settings → Frames → Templates & stickers**, choose from **120 frames**, **48 templates** across four photo layouts, **128 stickers** and **43 decoration patterns**. Save the 6-grid, 4-grid, single and digital-only strip designs separately.

Guests can open **Stickers & more** and swipe through 16 collections. Try the capybara in **Buddies**, add satay from **Indonesia** or finish with a **Makasih!** caption from **Say it**.

<img width="100%" src="docs/images/new-stickers.png" alt="64 new stickers including tea drinks, Indonesian favorites, photo props, animals, sea life, space, milestones and captions">

| Layout | Overlay size | Output |
| --- | --- | --- |
| 6-Grid · 6 shots (3 × 2) | 1800 × 1200 px | One landscape 4 × 6 sheet |
| 4-Grid · 4 shots (2 × 2) | 1800 × 1200 px | One landscape 4 × 6 sheet |
| Single · 1 shot | 1800 × 1200 px | One landscape 4 × 6 sheet |
| Strip · 3 shots (digital only) | 600 × 1800 px | QR album only (not printed) |

For a custom frame, use a PNG with transparent openings. Preview the crop, especially along the outer edges. **Booth → Export design** creates a `.flashbox` file for other PCs. Each booth keeps its own hardware choices, guest permissions, gallery and connection.

## Before opening the booth

If a camera freezes mid-retake, Flashbox keeps the original photo and live GIF. Reconnect the camera, tap **Try again** if needed and choose **Retake photo** when the preview returns. If a print stalls, check the tray and queue before opening **Settings → Devices → Review interrupted print**.

- [ ] Check focus, lighting and framing. A supported webcam, a camera in USB streaming mode or an HDMI capture device must appear as a Windows video source.
- [ ] Print a real sheet. Confirm color, margins and cut position. Check the queue before retrying a stalled print.
- [ ] Scan a full album on a phone and play the video. Check available disk space and internet access.
- [ ] Check **Booth → Locked fullscreen for guests**. Wait for an idle reset and confirm the next guest starts with an empty session. Verify that **Ctrl + Shift + G** asks for your PIN.
- [ ] Before unattended use, pilot each PC, camera and printer combination for a full day. Include a reboot, a camera disconnect and a paper change. Guest mode leaves Windows unlocked.

**Hardware guide.** Settings → Devices includes 270 camera and 3,308 printer references with setup notes. Flashbox uses Windows video devices and print queues. Install any required manufacturer drivers separately. A guide entry does not certify a device or its paper cutter.

## Sharing and privacy

| Mode | What the guest needs | How it works |
| --- | --- | --- |
| Mobile data only (default) | A phone with internet access | The booth needs internet to send the encrypted album to the dedicated Tianlala Serpong service. The QR link carries the key. If the upload fails, reconnect and retry. |
| Automatic | Internet for cloud links or the booth network for local links | Uses cloud sharing when paired and can offer booth Wi-Fi when unpaired. |
| Booth Wi-Fi only | The same trusted network as the booth | Files travel over local HTTP. Keep Flashbox open. Network isolation or a firewall can block the transfer. |
| Off | No phone | Guest QR controls are hidden. Saving and printing stay available. |

**Tell guests about motion capture.** With sharing on, the booth saves short, silent bursts alongside approved photos. Turn sharing off for still photos only.

**Keep guest links private.** Requesting a QR code starts the transfer. The mobile service checks expiry and schedules removal of the encrypted copy. Downloads already saved to a phone remain there. The shared service has usage limits and accepts transfers just under 16 MiB. See [service limits and self-hosting](docs/BUILD.md#mobile-delivery).

**Manage local copies separately.** Flashbox saves to `Pictures\Flashbox` by default. Include `.albums` (unencrypted ZIPs) and `.previews` (clip thumbnails) in your retention plan. Expiring a QR does not erase local originals. Tell guests what you keep and check whether Windows syncs the Pictures folder.

---

**For operators** · [Full setup, shortcuts and troubleshooting](START%20HERE.txt)  
**For developers** · [Build, test and deploy](docs/BUILD.md) · [Device references](docs/REFERENCES.md) · [Release history](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases)

<sub>Built for Tianlala Serpong. Screenshots use the included sample photos.</sub>
