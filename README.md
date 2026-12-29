<div align="center">

# Flashbox · Tianlala Photobooth

**Three poses. Two printed strips. One QR code for the whole album.**

[**Download for Windows x64**](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Setup.msi) &nbsp; · &nbsp; [Portable ZIP](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Windows.zip) &nbsp; · &nbsp; [Release notes & checksums](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest)

<img src="docs/images/formats.png" alt="Tianlala's red velvet format picker with Strip, Grid, Single, GIF and Video" width="100%">

[First event](#your-first-event) &nbsp; · &nbsp; [Guest albums](#one-scan-six-files) &nbsp; · &nbsp; [Design studio](#make-it-yours) &nbsp; · &nbsp; [Booth checklist](#before-opening-the-booth) &nbsp; · &nbsp; [Developers](docs/BUILD.md)

</div>

Flashbox is a Windows photo booth built for Tianlala Serpong. Guests can retake a single shot, decorate a strip, print a copy for each friend and save the whole session to a phone. Capture, editing and printing work offline. The official Windows release connects to the shared Serpong download service automatically, so guests can use mobile data.

## Your first event

1. **Install.** Run [Flashbox-Setup.msi](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Setup.msi) and open the desktop shortcut. For portable use, extract the [entire ZIP](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/Flashbox-Windows.zip) and open `Flashbox\Flashbox.exe`. Keep the folder together. Choose one method per PC.
2. **Check the camera and printer.** Open Settings with **Ctrl + ,**. In **Devices**, select your camera and press **Test camera**. Choose your printer by name, set the matching paper in Windows and check a **Test print** on real media.
3. **Try the QR.** Go to **Sharing → Test QR** with the booth online. Turn off Wi-Fi on your phone and scan the test card. The release connects on this first test or the first mobile transfer. No pairing file or operator login is needed.
4. **Take a strip.** Press **Click to Start → Strip → Open camera → Take photos**. Use the thumbnails to retake a shot. Choose **Stickers & more**, then **Apply**. Try **Save to phone** and **Print** before opening the booth.

> The Windows packages are unsigned. Compare the download with [SHA256.txt](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases/latest/download/SHA256.txt) and follow your PC's installation policy. If an earlier built-in installation exists, read the [operator guide](START%20HERE.txt) before updating.

## One scan, six files

<img align="right" width="224" src="docs/images/album.png" alt="Phone album with six selectable items and Download all 6 files">

A three-shot strip gives guests **six downloads**. Tap any thumbnail to preview a file, or choose **Download all 6 files** to keep the ZIP.

| File | What guests get |
| --- | --- |
| `Booth.jpg` | The finished strip with the chosen frame and stickers |
| `Photo-01.jpg` through `Photo-03.jpg` | Each approved photo without the frame |
| `Loop.gif` | A three-second animation |
| `Video.mp4` | A silent video recap made from the approved photos |

**Prefer a live clip?** Choose Video to record 5, 10 or 15 seconds at 720p. Audio is off by default. GIF and Video sessions include stills sampled from the clip, a strip and both motion formats. Video can fall back to WebM. The file count varies with the layout.

**Scan within 15 minutes.** Anyone with the link can access this session until it expires. After that, an operator can open the local Gallery and offer a new code. Older saves and sessions made with QR sharing off may contain only the finished file.

<br clear="all">

## Make it yours

| Welcome screen | Guest review |
| :---: | :---: |
| <img src="docs/images/welcome.png" alt="Red velvet Tianlala welcome screen and customizable start button"> | <img src="docs/images/review.png" alt="Strip review with filters, retakes and print controls"> |
| Replace the logo, background, text and button, or upload a full-screen poster. | Let guests choose a filter, edit a frame or retake one photo. Lock the design for branded events. |

<img width="100%" src="docs/images/stickers.png" alt="Drag, rotate and resize an illustrated sticker on a three-photo strip">

In **Settings → Frames → Templates & stickers**, choose from **60 frames**, **36 templates** across three photo layouts, **48 illustrated stickers** and **43 decoration patterns**. Save the strip, grid and single designs separately.

| Layout | Overlay size | One 4 × 6 inch sheet |
| --- | --- | --- |
| Strip · 3 or 4 shots | 600 × 1800 px | Two matching 2 × 6 strips |
| Grid · 4 shots | 1800 × 1200 px | One landscape collage |
| Single · 1 shot | 1800 × 1200 px | One landscape portrait |

For a custom frame, use a PNG with transparent openings. Preview the crop, especially near the edges and center cut. **Booth → Export design** creates a `.flashbox` file for other PCs. Each booth keeps its own hardware choices, guest permissions, gallery and connection.

## Before opening the booth

- [ ] Check focus, lighting and framing. A supported webcam, a camera in USB streaming mode or an HDMI capture device must appear as a Windows video source.
- [ ] Print a real sheet. Confirm color, margins and cut position. Check the queue before retrying a stalled print.
- [ ] Scan a full album on a phone and play the video. Check available disk space and internet access.
- [ ] Enable **Booth → Guest mode**. Wait for an idle reset and confirm the next guest starts with an empty session. **Ctrl + Shift + G** returns to operator mode.
- [ ] Before unattended use, pilot each PC, camera and printer combination for a full day. Include a reboot, a camera disconnect and a paper change. Guest mode leaves Windows unlocked.

**Hardware guide.** Settings → Devices includes 270 camera and 3,308 printer references with setup notes. Flashbox uses Windows video devices and print queues. Install any required manufacturer drivers separately. A guide entry does not certify a device or its paper cutter.

## Sharing and privacy

| Mode | What the guest needs | How it works |
| --- | --- | --- |
| Automatic / Mobile data | A phone with internet access | The official release encrypts the album on the booth before sending it to the dedicated Tianlala Serpong service. The QR link carries the key. |
| Booth Wi-Fi only | The same trusted network as the booth | Files travel over local HTTP. Keep Flashbox open. Network isolation or a firewall can block the transfer. |
| Off | No phone | Guest QR controls are hidden. Saving and printing stay available. |

**Keep guest links private.** Save to phone initiates the transfer. The mobile service checks expiry and schedules removal of the encrypted copy. Downloads already saved to a phone remain there. The shared service has usage limits and accepts transfers just under 16 MiB. See [service limits and self-hosting](docs/BUILD.md#mobile-delivery).

**Manage local copies separately.** Flashbox saves to `Pictures\Flashbox` by default. Include `.albums` (unencrypted ZIPs) and `.previews` (clip thumbnails) in your retention plan. Expiring a QR does not erase local originals. Tell guests what you keep and check whether Windows syncs the Pictures folder.

---

**For operators** · [Full setup, shortcuts and troubleshooting](START%20HERE.txt)  
**For developers** · [Build, test and deploy](docs/BUILD.md) · [Device references](docs/REFERENCES.md) · [Release history](https://github.com/fritzevan9555-svg/tianlala-photobooth/releases)

<sub>Built for Tianlala Serpong. Screenshots use the included sample photos.</sub>
