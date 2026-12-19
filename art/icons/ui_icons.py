"""The dock's and the phone menu's icons (client/src/uiicons.ts): 16x16 pixel art in the Micropolis palette.

Run from the repo root: python3 art/icons/ui_icons.py [preview.png]
Writes client/public/assets/ui/icons.png, one row of 18x18 cells (each icon at (1, 1) with a clear 1px margin, so a
neighbour can't bleed in when the browser scales the sheet), in the order of NAMES (uiicons.ts has the same list).
An optional argument also writes an 8x preview on the UI's panel colour.

Each icon is a char grid in the game's palette, lit from the top left and shaded to the bottom right like the tiles;
a black outline is added around every shape afterwards so the icons stay crisp on the dark UI.
"""
import os
import sys

from PIL import Image

sys.dont_write_bytecode = True  # (no __pycache__ in art/prototype)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'prototype'))
from pixlib import (BLACK, BLUE, DARK, DIRT, FOREST, GRASS, LIGHT, MID, ORANGE, RED, SAND,  # noqa: E402
                    WATER, WHITE, YELLOW)

C = {'K': BLACK, 'D': DARK, 'M': MID, 'L': LIGHT, 'W': WHITE, 'd': DIRT, 's': SAND, 'g': GRASS, 'f': FOREST,
     'w': WATER, 'b': BLUE, 'r': RED, 'y': YELLOW, 'o': ORANGE,
     # the Venus lander's blue-grey steel, light to dark, and its foil
     '1': (0xc4, 0xd2, 0xe2), '2': (0x9f, 0xb3, 0xc8), '3': (0x7c, 0x88, 0x98), '4': (0x5a, 0x64, 0x78), 'G': (0xd8, 0xa8, 0x38), 'B': (0xa8, 0x69, 0x3a),
     'n': (0x7b, 0x4b, 0x23)}

# '.' is clear; the outline pass turns clear pixels next to a shape black
ICONS = {
    # My city: three towers in the game's oblique view (roof up and to the right)
    'city': [
        '................',
        '.......WWWW.....',
        '......LLLLMD....',
        '......LKLKMD....',
        '......LLLLMD....',
        '......LKLKMD....',
        '..WWWWLLLLMD....',
        '.dddddsKLKMD....',
        '.dKdKdsLLLMWWW..',
        '.dddddsKLKLLLMD.',
        '.dKdKdsLLLLKLMD.',
        '.dddddsKLKLLLMD.',
        '.dKdKdsLLLLKLMD.',
        '.dddddsLLLLLLMD.',
        '.dKKddsLLLLLLM..',
        '................',
    ],
    # Milestones: a columned hall
    'milestones': [
        '................',
        '.......WW.......',
        '.....WWLLLL.....',
        '...WWLLyyLLLM...',
        '.WWLLLLLLLLLLMM.',
        '.LLLLLLLLLLLLLM.',
        '..WLDWLDWLDWLD..',
        '..WLDWLDWLDWLD..',
        '..WLDWLDWLDWLD..',
        '..WLDWLDWLDWLD..',
        '..WLDWLDWLDWLD..',
        '.WWWWWWWWWWWWWL.',
        '.LLLLLLLLLLLLLM.',
        'LLLLLLLLLLLLLLLM',
        'MMMMMMMMMMMMMMMD',
        '................',
    ],
    # Research: a flask bubbling green (symmetric about the cell's middle)
    'research': [
        '................',
        '.....WLLLLM.....',
        '......WDDL......',
        '......WDDL......',
        '......WDDL......',
        '......WDDL......',
        '.....WDDDDL.....',
        '....WDDgDDDL....',
        '....WggggggL....',
        '...WggWgggggL...',
        '...WgggggggfL...',
        '..WggggggWggfL..',
        '..WgggggggggfL..',
        '..WffffffffffL..',
        '..LLLLLLLLLLLM..',
        '................',
    ],
    # Budget: stacks of coins
    'budget': [
        '................',
        '................',
        '.........yyyyy..',
        '........yWyyyyy.',
        '........oyyyyyo.',
        '....yyyyKoooooo.',
        '..yWyoyyyyKyyyy.',
        '..yyoooyyyKoooo.',
        '.yyyoyyyyyoKyyy.',
        '.yyyoooyyyoKooo.',
        '.yyyyyoyyyoKyyy.',
        '.yyyoooyyooKooo.',
        '..yyyoyyooKsss..',
        '..oyyyyooo......',
        '....oooo........',
        '................',
    ],
    # Missions: a rocket on its pad, by the spaceport's red tower
    'missions': [
        '................',
        '......W.........',
        '.....WLM....rrr.',
        '.....rrr....r.r.',
        '....WLLLM...rrr.',
        '....WbbLMrrrr.r.',
        '....WbbLM...rrr.',
        '....WLLLM...r.r.',
        '....DDDDD...rrr.',
        '....WLLLM...r.r.',
        '...rWLLLMr..rrr.',
        '..rrWLLLMrr.r.r.',
        '..rr.DMD.rr.rrr.',
        '......o.....r.r.',
        '.LLLLLLLLLLLLLM.',
        '................',
    ],
    # World stats: the Earth turned to Africa, Europe across the top, Arabia and Madagascar to the right; flat land on a
    # deep blue sea, ringed by a light blue band of air that keeps it reading round without shading. The outline is
    # 4-way (OUTLINE_4), a clean 16px circle
    'world': [
        '................',
        '.....wwwwww.....',
        '...wwbggbggww...',
        '..wbbggggggggw..',
        '..wbbgbbbbbbgw..',
        '.wbbggggggbbbgw.',
        '.wbggggggggbggw.',
        '.wbgggggggggbgw.',
        '.wbbbggggggggbw.',
        '.wbbbbbggggbbbw.',
        '.wbbbbbgggbgbbw.',
        '..wbbbbgggbgbw..',
        '..wbbbbbggbbbw..',
        '...wwbbbbbbww...',
        '.....wwwwww.....',
        '................',
    ],
    # Moon stats (the Moon's page, for World stats): the Moon's near side, lit from the top left like the tiles, its
    # dark seas on the light highlands and a bright young crater low down; the outline 4-way, a clean circle as the Earth
    'moon': [
        '................',
        '.....WWWWLL.....',
        '...WWLLLLLLMM...',
        '..WLLMMLLLLLMM..',
        '..WLMMMLLLLLMD..',
        '.WLLMMLLLMMLLMD.',
        '.WLLLLLLMMMLLMD.',
        '.WLLLLLLLMLLMMD.',
        '.WLMMLLLLLLLMMD.',
        '.LLMMLLLLLLMMDD.',
        '.LLLLLLLWMLMMDD.',
        '..LLLLLLMMMMDD..',
        '..MLLLLLLMMDDD..',
        '...MMLLMMMDDD...',
        '.....MMMDDDD....',
        '................',
    ],
    # My base (the Moon's page, for My city): a habitat dome with its airlock door, and a red flag on a mast
    'base': [
        '................',
        '................',
        '...........Drr..',
        '...........Drr..',
        '......WWWW.D....',
        '....WWLLLLLDM...',
        '...WLLLLLLLLMM..',
        '..WLLLLLLLLLLMD.',
        '..WLLLLLLLLLLMD.',
        '.WLLLLLLLLLLLLMD',
        '.WLLLLLLLLLLLMMD',
        '.WLLLLDDDLLLLMMD',
        '.WLLLLDKDLLLMMMD',
        '.MMMMMMMMMMMMMMD',
        '................',
        '................',
    ],
    # Base (the Moon's page, for Budget: the base's panel): its control centre in the oblique view, a dish on the roof
    # and a mast with a red light
    'control': [
        '................',
        '...........r....',
        '....WWW....M....',
        '...WLLLM...M....',
        '....DDD....M....',
        '.....M.....M....',
        '...WWWMWWWWMWW..',
        '..WLLLLLLLLLLWD.',
        '..LLLLLLLLLLLMD.',
        '..LbbLbbLbbLLMD.',
        '..LLLLLLLLLLLMD.',
        '..LbbLbbLbbLLMD.',
        '..LLLLLLLLLLLM..',
        '..MMMMMMMMMMMD..',
        '................',
        '................',
    ],
    # My landers (Venus' page, for My city): one as it stands there, its mast and brake disc over the steel ball with its band of gold
    # foil, on its ring (the colours of art/prototype/venus/venus.py)
    'landers': [
        '................',
        '.......W........',
        '......WLM.......',
        '.......M........',
        '......WLM.......',
        '...WWLLLLLMM....',
        '....MMMMMMD.....',
        '......1233......',
        '.....1W1233.....',
        '.....GGGBBn.....',
        '.....122334.....',
        '...WW22334MMM...',
        '..WLLLLLLLLLMM..',
        '..LLWLLLLLMLMD..',
        '...MMMMMMMMMD...',
        '................',
    ],
    # Venus (its page, for Budget: the mission's panel): the ship in orbit, its blue panels out, over the planet's edge
    'venus': [
        '................',
        '......wbwb......',
        '......bwbw......',
        '......wbwb......',
        '..WL...LM.......',
        '..WLMWWWWWWLyy..',
        '..LLMLLLLLLMoo..',
        '..LM...LM.......',
        '......wbwb......',
        '......bwbw......',
        '................',
        '.....yyyyyy.....',
        '..yyyooyooooss..',
        '.yooyyooosooood.',
        'yosooooyyooossod',
        '................',
    ],
    # Venus stats (its page, for World stats): the planet, lit as the Moon's, with its bright folded highlands across
    'venusstats': [
        '................',
        '.....yyyyyo.....',
        '...yyyyooooos...',
        '..yyyooooooosd..',
        '..yyooyyyooosd..',
        '.yyooyWyyyoossd.',
        '.yoosoyyyoooosd.',
        '.yoossooooosssd.',
        '.yooooooossoosd.',
        '.ooooyyoooooosd.',
        '.oosoyyyooossdd.',
        '..oosooyoooosd..',
        '..sossoooossdd..',
        '...ssosssssdd...',
        '.....sssddd.....',
        '................',
    ],
    # Android app (the phone menu): a phone with the Earth on its screen
    'phone': [
        '................',
        '...WWWWWWWWWL...',
        '...WLLLDDLLLM...',
        '...WKKKKKKKKM...',
        '...WKKKKKKKKM...',
        '...WKKwwwwKKM...',
        '...WKwggbbwKM...',
        '...WKwgggbwKM...',
        '...WKwbggbwKM...',
        '...WKwbbgbwKM...',
        '...WKKwwwwKKM...',
        '...WKKKKKKKKM...',
        '...WKKKKKKKKM...',
        '...WLLLDDLLLM...',
        '...LMMMMMMMMD...',
        '................',
    ],
    # the rover on Mars (its panel, on Mars' map): solar panels, its mast and camera, six wheels
    'rover': [
        '................',
        '................',
        '...........WL...',
        '...........M....',
        '...........M....',
        '..bwbwbw...M....',
        '..wbwbwbLLLLLM..',
        '...LLLLLLLLLLMD.',
        '...LWLLLLLLLLMD.',
        '...MMMMMMMMMMMD.',
        '...MD....MD..MD.',
        '..DLMD..DLMDDLMD',
        '..DMMD..DMMDDMMD',
        '...DD....DD..DD.',
        '................',
        '................',
    ],
    # the menu button (phones)
    'menu': [
        '................',
        '................',
        '..WWWWWWWWWWW...',
        '..LLLLLLLLLLL...',
        '................',
        '................',
        '................',
        '..WWWWWWWWWWW...',
        '..LLLLLLLLLLL...',
        '................',
        '................',
        '................',
        '..WWWWWWWWWWW...',
        '..LLLLLLLLLLL...',
        '................',
        '................',
    ],
}
NAMES = ['city', 'milestones', 'research', 'budget', 'missions', 'world', 'menu', 'moon', 'base', 'control', 'landers', 'venus', 'venusstats', 'phone', 'rover']
CELL = 18
PANEL = (14, 18, 28)  # --panel in client/src/style.css, for the preview


# icons drawn with only a drop shadow (down and right) instead of a whole outline
SHADOW_ONLY = {'menu'}
# icons outlined only where a clear pixel touches a shape side-on (not diagonally): a thinner, rounder outline
OUTLINE_4 = {'world', 'moon', 'venusstats'}


def draw(rows: list[str], shadow_only: bool = False, outline_4: bool = False) -> Image.Image:
    assert len(rows) == 16 and all(len(r) == 16 for r in rows), rows
    im = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    p = im.load()
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch != '.':
                p[x, y] = C[ch] + (255,)
    # outline: every clear pixel touching a shape (8 ways, or 4 with outline_4) turns black; with shadow_only, only
    # those below / right of one
    if shadow_only:
        near = [(-1, -1), (-1, 0), (0, -1)]
    elif outline_4:
        near = [(-1, 0), (1, 0), (0, -1), (0, 1)]
    else:
        near = [(dx, dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
    out = im.copy()
    q = out.load()
    for y in range(16):
        for x in range(16):
            if p[x, y][3]:
                continue
            if any(0 <= x + dx < 16 and 0 <= y + dy < 16 and p[x + dx, y + dy][3] for dx, dy in near):
                q[x, y] = BLACK + (255,)
    return out


def main() -> None:
    root = os.path.join(os.path.dirname(__file__), '..', '..')
    sheet = Image.new('RGBA', (CELL * len(NAMES), CELL), (0, 0, 0, 0))
    for i, n in enumerate(NAMES):
        sheet.paste(draw(ICONS[n], n in SHADOW_ONLY, n in OUTLINE_4), (i * CELL + 1, 1))
    dest = os.path.join(root, 'client', 'public', 'assets', 'ui', 'icons.png')
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    sheet.save(dest, optimize=True)
    if len(sys.argv) > 1:
        bg = Image.new('RGBA', sheet.size, PANEL + (255,))
        bg.alpha_composite(sheet)
        bg.resize((sheet.width * 8, sheet.height * 8), Image.NEAREST).save(sys.argv[1])


if __name__ == '__main__':
    main()
