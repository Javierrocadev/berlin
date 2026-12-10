"""Deterministic Phase 3 configuration, material and validator regression tests."""
import json
import math
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from PIL import Image
import validate_renders as validator

ROOT=Path(__file__).resolve().parents[2]


class Phase3Tests(unittest.TestCase):
    def test_locked_measurements_and_navigation(self):
        cfg=json.loads((ROOT/'reconstruction/configuration/scene-config.json').read_text(encoding='utf-8'))
        self.assertEqual(cfg['room']['clear_width_m']['value'],4.81)
        self.assertEqual(cfg['room']['straight_wall_end_y_m']['value'],9.825)
        self.assertEqual(cfg['room']['apse_center_wall_y_m']['value'],11.24)
        self.assertEqual(cfg['floor']['tile_pitch_m']['value'],.43)
        self.assertEqual(cfg['floor']['checkerboard_cols']['value'],9)
        nav=cfg['navigation'];self.assertEqual(nav['seated']['yaw_sweep_deg'],180)
        poly=nav['standing']['walkable_polygon_xy'];self.assertEqual(len(poly),8)
        for x,y in poly:
            self.assertGreaterEqual(y,.95)
            self.assertLessEqual(abs(x),2.405-.55+1e-9)
            self.assertLessEqual(y,11.24-.55+1e-9)
            self.assertLessEqual(abs(x)+y,2.405+9.825-.55*math.sqrt(2)+1e-9)

    def test_default_validator_is_unchanged(self):
        baseline=json.loads((ROOT/'reconstruction/validation/validation-metrics.json').read_text())
        cameras=json.loads(validator.CAM_CFG_PATH.read_text())['cameras']
        with patch.object(validator,'save_bgr'):
            for entry,old in zip(cameras,baseline['cameras']):
                self.assertEqual(validator.validate_camera(entry),old)

    def test_prefix_and_render_dir_are_isolated(self):
        entry=json.loads(validator.CAM_CFG_PATH.read_text())['cameras'][0]
        with tempfile.TemporaryDirectory(prefix='berlin-validator-') as tmp:
            dest=Path(tmp)
            Image.open(validator.RENDER_DIR/f"{entry['name']}.png").save(dest/f"{entry['name']}.png")
            with patch.object(validator,'save_bgr') as save:
                result=validator.validate_camera(entry,dest,'phase3_')
                self.assertEqual(result['render_file'],str(dest/f"{entry['name']}.png"))
                self.assertEqual([call.args[0].name for call in save.call_args_list],[f"compare_phase3_{entry['name']}.png",f"overlay_phase3_{entry['name']}.png"])

    def test_maps_are_periodic_and_normalized(self):
        paths=list((ROOT/'blender/materials').glob('*.png'));self.assertEqual(len(paths),38)
        for path in paths:
            a=np.asarray(Image.open(path),dtype=float)/255
            self.assertEqual(a.shape[:2],(1024,1024))
            # A periodic raster has adjacent samples across the seam, not
            # necessarily duplicated endpoint texels. Bound the mean jump.
            self.assertLess(np.abs(a[:,0]-a[:,-1]).mean(),.035,path.name)
            self.assertLess(np.abs(a[0]-a[-1]).mean(),.035,path.name)
            if '_normal' in path.name:
                self.assertLess(np.abs(np.linalg.norm(a*2-1,axis=-1)-1).max(),.015,path.name)

    def test_die_welle_plaque_config_and_texture(self):
        cfg=json.loads((ROOT/'reconstruction/configuration/scene-config.json').read_text(encoding='utf-8'))
        plaque=cfg['artwork_die_welle']['plaque']
        self.assertGreater(plaque['center_y_m']['value'],3.09)
        self.assertLessEqual(plaque['thickness_m']['value'],.005)
        self.assertGreater(plaque['tilt_deg']['value'],20.0)
        tex_path=ROOT/plaque['texture_path']
        self.assertTrue(tex_path.is_file())
        with Image.open(tex_path) as img:
            self.assertEqual(img.size,(1024,680))


if __name__=='__main__':unittest.main()
