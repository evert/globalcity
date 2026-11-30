"""Plain parks (1x1): mostly lawn, for the big areas people drag out. No border (it would draw a grid across a
dragged area), the same speckled grass on every tile so neighbours run together, and nothing crossing a tile's
edge; a few carry one quiet thing (a tree or two, a bush, a bench, a lamp, a few wildflowers)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv = sys.argv[:1]
import importlib.util
spec = importlib.util.spec_from_file_location('parks', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'parks.py'))
# reuse the helpers without redrawing the colourful set: read the file up to the first design
src = open(spec.origin).read().split('# ======')[0]
exec(src)


def plain(slug, name, idea, draw=None, seed=None):
    im = lawn(1, seed or slug)
    if draw: draw(im)
    save(im, slug, name, idea, GROUP, 'park')


plain('lawn_a', 'Lawn', 'Plain: bare lawn.')
plain('lawn_b', 'Lawn', 'Plain: bare lawn (another speckle).')
plain('lawn_c', 'Lawn', 'Plain: bare lawn (a third speckle).')


def stripes(im):
    # mown stripes: a darker band every other 4 px column, lined up with the world so neighbours continue them
    for y in range(16):
        for x in range(16):
            if (x // 4) % 2 and rnd(x, y, 'mow') % 3 == 0: px(im, x, y, FOREST)
plain('lawn_mown', 'Mown lawn', 'Plain: lawn with faint mowing stripes that continue into the next tile.', stripes)
plain('tree_one', 'Lawn, tree', 'Plain: lawn with one small tree.', lambda im: tree(im, 6, 7, big=True))
plain('tree_two', 'Lawn, two trees', 'Plain: lawn with two small trees.', lambda im: (tree(im, 3, 4, big=True), tree(im, 10, 9)))
plain('tree_big', 'Lawn, big tree', 'Plain: lawn with one big tree.', lambda im: crown(im, 5, 11, 4, trunk=2))


def bush(im):
    for (x, y) in [(8, 7), (9, 7), (8, 8), (10, 8), (9, 8), (7, 8)]: px(im, x, y, FOREST)
    px(im, 8, 7, GRASS); px(im, 10, 9, BLACK); px(im, 9, 9, BLACK)
plain('bush', 'Lawn, bush', 'Plain: lawn with a low bush.', bush)


def wildflowers(im):
    for (x, y, c) in [(4, 5, YELLOW), (11, 3, WHITE), (7, 11, YELLOW), (13, 12, WHITE), (2, 13, YELLOW)]: px(im, x, y, c)
plain('wildflowers', 'Lawn, wildflowers', 'Plain: lawn with a few wildflowers.', wildflowers)
plain('bench', 'Lawn, bench', 'Plain: lawn with a bench.', lambda im: bench(im, 6, 9))
plain('lamp', 'Lawn, lamp', 'Plain: lawn with a lamp post.', lambda im: lamp(im, 6, 11))
print('ok')
