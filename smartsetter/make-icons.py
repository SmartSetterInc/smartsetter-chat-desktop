#!/usr/bin/env python3
"""Builds every SmartSetter icon and image the desktop app needs from smartsetter/logo512.png.

Run from the repo root:  python3 smartsetter/make-icons.py   (needs Pillow)
It overwrites the Mattermost images in src/assets and writes the installer images to smartsetter/.
Re-run it after merging an upstream release (upstream changes to these files are replaced).
"""
import os

from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'src', 'assets')
OUT = os.path.join(ROOT, 'smartsetter')
LOGO = Image.open(os.path.join(OUT, 'logo512.png')).convert('RGBA')

AUBERGINE = (20, 19, 46)       # sidebar #14132e (Dec 2026 theme)
AUBERGINE_DARK = (14, 13, 34)  # team bar #0e0d22
BUTTON = (91, 13, 246)         # buttons #5b0df6
MENTION = (229, 72, 77)        # mention dot red #e5484d (visible on the violet icon)
UNREAD = (252, 46, 208)        # new-message pink #fc2ed0
FONT_BOLD = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'
FONT = '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf'


def rounded(size, margin_ratio=0.0, radius_ratio=0.2237):
    """Logo as a rounded square of `size` px, with optional transparent margin (macOS style)."""
    big = 1024
    body = int(big * (1 - 2 * margin_ratio))
    logo = LOGO.resize((body, body), Image.LANCZOS)
    mask = Image.new('L', (body * 4, body * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, body * 4 - 1, body * 4 - 1), radius=int(body * 4 * radius_ratio), fill=255)
    mask = mask.resize((body, body), Image.LANCZOS)
    logo.putalpha(ImageChops.multiply(logo.getchannel('A'), mask))
    canvas = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    off = (big - body) // 2
    canvas.alpha_composite(logo, (off, off))
    return canvas.resize((size, size), Image.LANCZOS)


def glyph_mask():
    """The white 'tt' people mark from the logo, as an alpha mask cropped to its bounds."""
    r, g, b, _ = LOGO.split()
    low = ImageChops.darker(ImageChops.darker(r, g), b)
    mask = low.point(lambda v: max(0, min(255, int((v - 170) * 255 / 85))))
    return mask.crop(mask.getbbox())


GLYPH = glyph_mask()


def glyph(size, color, pad_ratio=0.06):
    """Glyph centred on a transparent square of `size` px, filled with `color`."""
    big = 512
    inner = int(big * (1 - 2 * pad_ratio))
    w, h = GLYPH.size
    scale = inner / max(w, h)
    m = GLYPH.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
    canvas = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    fill = Image.new('RGBA', m.size, color + (255,))
    fill.putalpha(m)
    canvas.alpha_composite(fill, ((big - m.size[0]) // 2, (big - m.size[1]) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def with_dot(img, color, ratio=0.42, cut=True):
    """Adds a badge dot at the top right (cut-out ring keeps it readable on any background)."""
    size = img.size[0]
    big = 512
    im = img.resize((big, big), Image.LANCZOS)
    d = int(big * ratio)
    x0, y0 = big - d, 0
    if cut:
        hole = Image.new('L', (big, big), 255)
        ImageDraw.Draw(hole).ellipse((x0 - big * 0.06, y0 - big * 0.06, x0 + d + big * 0.06, y0 + d + big * 0.06), fill=0)
        im.putalpha(ImageChops.multiply(im.getchannel('A'), hole))
    dot = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    ImageDraw.Draw(dot).ellipse((x0, y0, x0 + d - 1, y0 + d - 1), fill=color + (255,))
    im.alpha_composite(dot)
    return im.resize((size, size), Image.LANCZOS)


def save_ico(path, make):
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    imgs = [make(s) for s in sizes]
    imgs[-1].save(path, format='ICO', sizes=[(s, s) for s in sizes], append_images=imgs[:-1])


def main():
    # App icons
    rounded(1024, margin_ratio=0.098, radius_ratio=0.2237).save(os.path.join(ASSETS, 'icon.icns'), format='ICNS')
    save_ico(os.path.join(ASSETS, 'icon.ico'), lambda s: rounded(s, radius_ratio=0.18))
    rounded(48, radius_ratio=0.18).save(os.path.join(ASSETS, 'appicon_48.png'))
    canvas = Image.new('RGBA', (32, 32), (0, 0, 0, 0))
    canvas.alpha_composite(rounded(28, radius_ratio=0.18), (2, 2))
    canvas.save(os.path.join(ASSETS, 'appicon_with_spacing_32.png'))
    rounded(512, radius_ratio=0.18).save(os.path.join(ASSETS, 'linux', 'app_icon.png'))
    rounded(208, radius_ratio=0.2237).save(os.path.join(ASSETS, 'smartsetter-loading.png'))
    rounded(256, radius_ratio=0.18).save(os.path.join(OUT, 'icon-256.png'))

    # Windows tray (colour logo; unread = pink dot, mention = red dot)
    win = os.path.join(ASSETS, 'windows')
    for theme in ('light', 'dark'):
        save_ico(os.path.join(win, f'tray_{theme}.ico'), lambda s: rounded(s, radius_ratio=0.18))
        save_ico(os.path.join(win, f'tray_{theme}_unread.ico'), lambda s: with_dot(rounded(s, radius_ratio=0.18), UNREAD))
        save_ico(os.path.join(win, f'tray_{theme}_mention.ico'), lambda s: with_dot(rounded(s, radius_ratio=0.18), MENTION))

    # macOS menu bar: template images (black + alpha, macOS tints them)
    menu = os.path.join(ASSETS, 'osx', 'menuIcons')
    for s in (16, 20, 24, 32):
        for scale, suffix in ((1, ''), (2, '@2x')):
            px = s * scale
            glyph(px, (0, 0, 0)).save(os.path.join(menu, f'MenuIcon{s}Template{suffix}.png'))
            with_dot(glyph(px, (0, 0, 0)), (0, 0, 0), ratio=0.38).save(os.path.join(menu, f'MenuIconUnread{s}Template{suffix}.png'))

    # Linux top bar (not shipped by our CI, kept consistent)
    lin = os.path.join(ASSETS, 'linux')
    for theme, color in (('dark', (255, 255, 255)), ('light', (0, 0, 0))):
        for scale, suffix in ((1, ''), (2, '@2x')):
            px = 16 * scale
            glyph(px, color).save(os.path.join(lin, f'top_bar_{theme}_16{suffix}.png'))
            with_dot(glyph(px, color), UNREAD, ratio=0.4).save(os.path.join(lin, f'top_bar_{theme}_unread_16{suffix}.png'))
            with_dot(glyph(px, color), MENTION, ratio=0.4).save(os.path.join(lin, f'top_bar_{theme}_mention_16{suffix}.png'))

    dmg_background()
    appx_assets()

    # NSIS installer sidebar (welcome and finish pages), 164 x 314 BMP
    side = Image.new('RGBA', (164, 314), AUBERGINE + (255,))
    side.alpha_composite(rounded(96, radius_ratio=0.2237), (34, 60))
    d = ImageDraw.Draw(side)
    d.text((82, 186), 'SmartSetter', font=ImageFont.truetype(FONT_BOLD, 18), fill='white', anchor='mm')
    d.text((82, 208), 'Chat', font=ImageFont.truetype(FONT_BOLD, 18), fill='white', anchor='mm')
    d.text((82, 296), 'Built on Mattermost', font=ImageFont.truetype(FONT, 10), fill=(200, 170, 205), anchor='mm')
    side.convert('RGB').save(os.path.join(OUT, 'installerSidebar.bmp'))
    print('icons written')


# DMG Finder window. electron-builder.ts dmg.window must match: width DMG_W, height DMG_H.
# Finder counts the title bar (about 28 px) in the window height and may show a status bar
# (about 22 px), so everything that matters stays above DMG_H - 28 - 22 = DMG_SAFE.
DMG_W, DMG_H = 540, 468
DMG_SAFE = DMG_H - 28 - 22
DMG_ICON_Y = 170  # icon centres (electron-builder.ts dmg.contents y); labels end about y + 88


def dmg_background():
    for scale, name in ((1, 'DMG_BG.png'), (2, 'DMG_BG@2x.png')):
        w, h = DMG_W * scale, DMG_H * scale
        bg = Image.new('RGBA', (w, h), (247, 242, 247, 255))  # light body: Finder draws icon labels in black
        d = ImageDraw.Draw(bg)
        d.rectangle((0, 0, w, 64 * scale), fill=AUBERGINE + (255,))
        bg.alpha_composite(rounded(36 * scale, radius_ratio=0.2237), (18 * scale, 14 * scale))
        d.text((64 * scale, 32 * scale), 'SmartSetter Chat', font=ImageFont.truetype(FONT_BOLD, 22 * scale), fill='white', anchor='lm')
        # arrow between the two icon slots (icons at x 135 and 405)
        y = DMG_ICON_Y * scale
        d.line((205 * scale, y, 328 * scale, y), fill=BUTTON, width=4 * scale)
        d.polygon([(336 * scale, y), (320 * scale, y - 10 * scale), (320 * scale, y + 10 * scale)], fill=BUTTON)
        # texts well below the icon labels (labels end about DMG_ICON_Y + 88 = 258)
        d.line((40 * scale, 284 * scale, (DMG_W - 40) * scale, 284 * scale), fill=(226, 214, 227), width=1 * scale)
        d.text((w // 2, 318 * scale), 'Drag SmartSetter Chat into Applications', font=ImageFont.truetype(FONT_BOLD, 15 * scale), fill=AUBERGINE, anchor='mm')
        d.text((w // 2, 346 * scale), 'First start help: chat.smartsetter.io/downloads', font=ImageFont.truetype(FONT, 12 * scale), fill=BUTTON, anchor='mm')
        d.text((w // 2, 392 * scale), 'Built on Mattermost', font=ImageFont.truetype(FONT, 10 * scale), fill=(140, 110, 145), anchor='mm')
        assert 392 + 8 < DMG_SAFE
        bg.convert('RGB').save(os.path.join(ASSETS, 'osx', name))


# Microsoft Store (MSIX/AppX) logos and tiles, in src/assets/appx/ (electron-builder's appx asset
# folder: every file there goes into the package's assets\ folder, and the .scale-/.targetsize-
# names make it build resources.pri so Windows picks the right size). Transparent background
# (appx.backgroundColor is "transparent"), logo as a rounded square.
APPX_SCALES = (100, 125, 150, 200, 400)


def appx_tile(w, h, logo_ratio):
    """Transparent w x h canvas with the rounded logo centred, logo height = logo_ratio * min(w, h)."""
    canvas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    side = max(1, int(round(min(w, h) * logo_ratio)))
    canvas.alpha_composite(rounded(side, radius_ratio=0.2237 if side >= 64 else 0.18), ((w - side) // 2, (h - side) // 2))
    return canvas


def appx_assets():
    out = os.path.join(ASSETS, 'appx')
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith('.png'):
            os.remove(os.path.join(out, f))
    # name -> (width, height at scale 100, logo ratio)
    tiles = {
        'StoreLogo': (50, 50, 1.0),
        'Square44x44Logo': (44, 44, 1.0),
        'SmallTile': (71, 71, 0.6),
        'Square150x150Logo': (150, 150, 0.6),
        'Wide310x150Logo': (310, 150, 0.6),
        'LargeTile': (310, 310, 0.5),
    }
    count = 0
    for name, (w, h, ratio) in tiles.items():
        for scale in APPX_SCALES:
            appx_tile(w * scale // 100, h * scale // 100, ratio).save(os.path.join(out, f'{name}.scale-{scale}.png'))
            count += 1
    # App list, taskbar and Alt+Tab icons (exact pixel sizes), plated and unplated.
    for size in (16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256):
        icon = rounded(size, radius_ratio=0.18)
        icon.save(os.path.join(out, f'Square44x44Logo.targetsize-{size}.png'))
        icon.save(os.path.join(out, f'Square44x44Logo.targetsize-{size}_altform-unplated.png'))
        icon.save(os.path.join(out, f'Square44x44Logo.targetsize-{size}_altform-lightunplated.png'))
        count += 3
    print(f'{count} appx assets written to {out}')


if __name__ == '__main__':
    import sys
    if sys.argv[1:] == ['dmg']:
        dmg_background()  # only the DMG background
    elif sys.argv[1:] == ['appx']:
        appx_assets()  # only the Microsoft Store logos and tiles
    else:
        main()
