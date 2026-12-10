"""Deterministic Phase 5 output and preservation regression checks."""
import hashlib
import json
from pathlib import Path
import unittest
import numpy as np
from PIL import Image
import audit_phase5

ROOT=Path(__file__).resolve().parents[2]


class Phase5Tests(unittest.TestCase):
    def test_audit_passed(self):
        report=json.loads((ROOT/'reconstruction/validation/phase5-export-check.json').read_text())
        self.assertTrue(report['all_passed'])
        for glb in report['glbs'].values():
            self.assertTrue(all(glb['checks'].values()))

    def test_manifest_and_live_glbs(self):
        manifest=json.loads((ROOT/'public/models/lightmaps/manifest.json').read_text())
        self.assertEqual((manifest['uvChannel'],manifest['encoding'],manifest['flipY']),(1,'sRGB',False))
        self.assertEqual(set(manifest['atlases']),{'floor','walls','ceiling','furniture'})
        self.assertEqual(set(manifest['excludedMeshes']),{'DieWelle_Canvas','DieWelle_Museum_Title_Plaque','Arch_Window_Blinds','Arch_Ornament_Trim'})
        for name in ('museum.glb','museum-high.glb'):
            self.assertTrue(all(audit_phase5.read_glb(ROOT/'public/models'/name,manifest)['checks'].values()))
        for key,atlas in manifest['atlases'].items():
            with Image.open(ROOT/'public/models/lightmaps'/atlas['file']) as image:
                self.assertEqual(image.format,'WEBP')
                self.assertEqual(list(image.size),atlas['resolution'])
                rgb=np.asarray(image.convert('RGB'),dtype=float)/255
                self.assertGreaterEqual(rgb.mean(),.08)
                self.assertLessEqual(rgb.mean(),.92)
                self.assertGreater(rgb.std(),.001)
            with Image.open(ROOT/'blender/bakes'/f'ao_{key}.png') as ao_img:
                self.assertEqual(list(ao_img.size),atlas['resolution'])
                ao_rgb=np.asarray(ao_img.convert('RGB'),dtype=float)/255
                self.assertGreaterEqual(ao_rgb.mean(),.25)
                self.assertLessEqual(ao_rgb.mean(),.99)
                self.assertGreater(ao_rgb.std(),.01)
                self.assertGreaterEqual(ao_rgb.max(),.85)
            self.assertGreaterEqual(atlas['lightMapIntensity'],1)

    def test_protected_files_unchanged(self):
        record=json.loads((ROOT/'reconstruction/validation/phase5-preservation.json').read_text())
        for path,sha in record['sha256'].items():
            self.assertEqual(hashlib.sha256((ROOT/path).read_bytes()).hexdigest(),sha,path)


if __name__=='__main__':
    unittest.main()
