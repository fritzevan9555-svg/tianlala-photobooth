# Device and platform references

The additional model identifiers come from public product and support indexes. The group in each record identifies its source. Use `python tools/build-directory.py --fetch` to refresh the scraped indexes into .build/devices, then review the JSON diff and rerun the device tests. The manually selected USB webcam and Epson names in that script require separate review. The normal build uses the saved JSON with no directory download. The guide contains original setup notes and links. A listing for another OS or an HDMI capture device does not establish native USB video support or Windows printer compatibility.

- [Canon regional product picker](https://ij.manual.canon/ij/webmanual/WebPortal/PTL/ptl-model.html?area=as&lng=en&type=setup), [Epson Indonesia](https://www.epson.co.id/home-and-home-office-printers), [Mopria product index](https://mopria.org/certified-products), [Gutenprint model list](https://gimp-print.sourceforge.io/p_Supported_Printers.php)
- [EMEET cameras](https://emeet.com/collections/webcam), [Logitech webcams](https://www.logitech.com/en-us/products/webcams.html), [Insta360 downloads](https://www.insta360.com/download), [Microsoft device index](https://learn.microsoft.com/en-us/microsoftteams/devices/usb-devices), [UVC model references](https://www.ideasonboard.org/uvc/), [Elgato camera check](https://www.elgato.com/eu/en/s/cam-link-camera-check)

- [Electron application packaging](https://www.electronjs.org/docs/latest/tutorial/application-distribution)
- [Electron printing API](https://www.electronjs.org/docs/latest/api/web-contents)
- [Windows USB video class driver](https://learn.microsoft.com/en-us/windows-hardware/drivers/stream/usb-video-class-driver-overview)
- [Canon CP1000 v1.1 requirements and terms](https://asia.canon/en/support/0100770207?model=SELPHY+CP1000)
- [Cloudflare upload metadata](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/)
- [Cloudflare Durable Object alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)
