# media/

Site-wide video lives here.

- `hyphi-product.mp4` is the product film. The homepage and every product page have a slot pointing at it, so dropping the file in is all it takes. Keep it H.264 MP4, 1920×1080 or 1280×720, ideally under ~20 MB.
- `hyphi-product.webm` is optional; browsers that can play it get it first.
- `hyphi-product.jpg` is the poster frame shown before play.

Netlify serves large video fine, but if the file grows past ~50 MB consider hosting it on a video host and swapping the slot for an embed.
