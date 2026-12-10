"""Original, periodic architectural PBR maps. No reference pixels are sampled.

Run with the project Python environment. All randomness is seeded; height
derivatives and filtering wrap on both axes. Normal maps use OpenGL +Y.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender/materials"
PLAQUE_OUT = ROOT / "blender/textures/plaque_die_welle_albedo.png"
N = 1024
Y, X = np.mgrid[0:N, 0:N] / N
RNG = np.random.default_rng(20261210)


def periodic_noise(scale=8):
    n = gaussian_filter(RNG.standard_normal((N, N)), scale, mode="wrap")
    return n / max(n.std(), 1e-8)


def save(name, kind, array):
    a = np.uint8(np.clip(array, 0, 1) * 255 + .5)
    Image.fromarray(a).save(OUT / f"{name}_{kind}.png", optimize=True)


def maps(name, height, color, roughness=.6, metallic=None, strength=3):
    h = gaussian_filter(height.astype(float), .65, mode="wrap")
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    # Image row increases downward, whereas tangent-space V points upward.
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    normal = np.stack((-dx, dy, np.ones_like(h)), axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    save(name, "normal", normal * .5 + .5)
    save(name, "height", h)
    save(name, "albedo", color)
    save(name, "roughness", np.broadcast_to(roughness, h.shape))
    if metallic is not None:
        save(name, "metallic", np.broadcast_to(metallic, h.shape))


def stencil(scroll=True):
    im = Image.new("L", (N, N)); d = ImageDraw.Draw(im)
    def line(points, width=5, fill=210):
        for ox in (-N, 0, N):
            d.line([(int(x*N)+ox, int(y*N)) for x,y in points], fill=fill, width=width, joint="curve")
    def leaf(cx, cy, angle, size=.055):
        t = np.linspace(0, 2*np.pi, 40)
        along = np.cos(t)*size
        across = np.sin(t)*size*.35*(.75+.25*np.cos(5*t))
        pts = [(cx+a*np.cos(angle)-b*np.sin(angle),cy+a*np.sin(angle)+b*np.cos(angle)) for a,b in zip(along,across)]
        for ox in (-N,0,N):
            d.polygon([(int(x*N)+ox,int(y*N)) for x,y in pts], fill=180)
        line([(cx-size*np.cos(angle),cy-size*np.sin(angle)),(cx+size*np.cos(angle),cy+size*np.sin(angle))],2,245)
    if scroll:
        for center in (0., .5, 1.):
            for sign in (-1,1):
                t = np.linspace(0, 2.8*np.pi, 340)
                r = np.linspace(.21,.006,len(t))
                pts = [(center+sign*.16+sign*rr*np.cos(tt),.50+rr*np.sin(tt)) for rr,tt in zip(r,t)]
                line(pts,7)
                for k in range(10,185,23):
                    x,y=pts[k]; leaf(x,y,t[k]+sign*.8,.045)
            leaf(center,.5,-np.pi/2,.12)
            for a in (-2.4,-.7): leaf(center,.5,a,.09)
        for y in (.075,.10,.9,.925): line([(0,y),(1,y)],5,230)
    else:
        for i in range(8):
            cx=(i+.5)/8
            line([(cx-.05,.45),(cx+.05,.55)],6)
            for j in range(5):
                leaf(cx+(j-2)*.018,.5+(j-2)*.018,-1.0,.07)
                leaf(cx+(j-2)*.018,.5+(j-2)*.018,2.1,.07)
        for y in (.12,.18,.82,.88): line([(0,y),(1,y)],9,220)
    return np.asarray(im)/255.


def _load_font(candidates, size):
    """Load the first readable TrueType font from candidates or fall back."""
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default()


def generate_plaque_texture():
    """Generate the non-periodic Die Welle museum label texture in blender/textures/."""
    width, height = 1024, 680
    PLAQUE_OUT.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(20261211)
    row_shift = rng.uniform(-2.0, 2.0, size=(height, 1, 1))
    grain = rng.uniform(-1.0, 1.0, size=(height, width, 1))
    base_rgb = np.array([92.0, 62.0, 32.0], dtype=float)[None, None, :]
    arr = np.clip(base_rgb + row_shift + grain, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)

    bold_paths = ("C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf")
    reg_paths = ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf")
    f_bold_36 = _load_font(bold_paths, 36)
    f_bold_30 = _load_font(bold_paths, 30)
    f_reg_22 = _load_font(reg_paths, 22)
    f_reg_20 = _load_font(reg_paths, 20)
    ink = (236, 232, 218)

    draw.text((932, 96), "183", fill=ink, font=f_bold_30, anchor="ra")
    draw.text((92, 172), "Gustave Courbet", fill=ink, font=f_bold_36)
    draw.text((92, 218), "1819 Ornans \u2013 1877 La Tour-de-Peilz", fill=ink, font=f_reg_22)
    draw.text((92, 286), "Die Welle", fill=ink, font=f_bold_36)
    bbox = draw.textbbox((92, 286), "Die Welle", font=f_bold_36)
    draw.text((bbox[2] + 14, 299), "1870", fill=ink, font=f_reg_22)
    draw.text((92, 334), "The Wave", fill=ink, font=f_bold_30)
    draw.text((92, 412), "Schenkung von Guido Henckel von Donnersmarck 1906", fill=ink, font=f_reg_20)

    img.save(PLAQUE_OUT, optimize=True)
    print(f"Generated plaque label texture at {PLAQUE_OUT}")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # A rotated square lattice, with nested recessed panels and rib rosettes.
    u=X+Y; w=X-Y
    du=np.abs((u+.5)%1-.5); dv=np.abs((w+.5)%1-.5)
    edge=np.maximum(du,dv)
    h=.20+ .36*np.exp(-((edge-.47)/.016)**2)
    for level,amp in ((.40,.17),(.35,.13),(.30,.08)):
        h+=amp*np.exp(-((edge-level)/.012)**2)
    along=np.where(du>dv,w,u)
    bead=np.exp(-(((along*10+.5)%1-.5)/.19)**2)*np.exp(-((edge-.46)/.022)**2)
    h+=.15*bead
    cream=np.array([.79,.765,.665])[None,None,:]
    col=cream+(h[...,None]-.30)*.18+periodic_noise(5)[...,None]*.003
    maps("ceiling_coffer",h,col,.86,strength=12)
    scroll=stencil(True)
    gold=np.array([.55,.49,.30]); green=np.array([.22,.25,.14])
    maps("frieze_scroll",scroll,green+(gold-green)*scroll[...,None],.65-.22*scroll,.78*scroll,strength=4)
    trim=Image.new("L",(N,N)); d=ImageDraw.Draw(trim)
    for i in range(-1,17):
        x=i*N/16; a=N/16
        pts=[(x,.75*N),(x,.25*N),(x+a*.8,.25*N),(x+a*.8,.62*N),(x+a*.35,.62*N),(x+a*.35,.43*N),(x+a*.6,.43*N)]
        d.line(pts,fill=230,width=9,joint="curve")
    d.line([(0,.1*N),(N,.1*N)],fill=240,width=9);d.line([(0,.9*N),(N,.9*N)],fill=240,width=9)
    h=np.asarray(trim)/255.
    maps("dado_trim",h,green+(gold-green)*h[...,None],.4,.85*h,strength=4)
    h=stencil(False)
    maps("frame_acanthus",h,np.array([.60,.39,.105])+h[...,None]*np.array([.18,.18,.10]),.38-.12*h,strength=8)
    grain=periodic_noise(1)
    maps("terracotta_plaster",.5+grain*.035,np.broadcast_to([.634,.276,.185],(N,N,3)),.82+grain*.012,strength=.6)
    # Integer-frequency Fourier warping makes continuous veins across all edges.
    warp=.9*np.sin(2*np.pi*Y)+.25*np.sin(2*np.pi*(2*X+3*Y))
    veins=np.exp(-((np.sin(2*np.pi*(3*X+2*Y)+warp))/.055)**2)
    broad=periodic_noise(18)*.025
    for name,color in (("marble_red",[.52,.285,.18]),("marble_dark",[.16,.205,.15]),("marble_cream",[.70,.68,.56])):
        col=np.array(color)+broad[...,None]+veins[...,None]*.12
        maps(name,.5+veins*.025,col,.16+veins*.05,strength=.4)
    phase=2*np.pi*(24*Y)+.6*np.sin(2*np.pi*X)+.3*np.sin(2*np.pi*(3*X+Y))
    grain=np.sin(phase)*.5+np.sin(phase*3)*.18
    maps("walnut",.5+grain*.04,np.array([.29,.17,.078])+grain[...,None]*.027,.36+grain*.03,strength=.6)
    manifest={"generator":"generate_ornament_textures.py", "seed":20261210,"source":"Original analytic geometry and seeded noise; no photographic inputs", "license":"CC0-1.0", "normal_convention":"OpenGL +Y", "resolution":[N,N],"files":sorted(p.name for p in OUT.glob('*.png'))}
    (OUT/"procedural-materials.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
    print(f"Generated {len(manifest['files'])} original periodic maps in {OUT}")
    generate_plaque_texture()


if __name__ == "__main__":
    main()
