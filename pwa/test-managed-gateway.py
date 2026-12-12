import pathlib,sys,unittest,zipfile
from managed_gateway import apply_preset,ANCHOR
ROOT=pathlib.Path(__file__).resolve().parents[1]
class PresetTest(unittest.TestCase):
    def test_disabled(self): self.assertEqual(apply_preset(ANCHOR,'','x'),ANCHOR)
    def test_valid(self):
        s=apply_preset(ANCHOR,'https://gateway.example.test','deepseek-flash')
        self.assertIn('https://gateway.example.test/v1',s)
        self.assertIn('账户 / 充值',s)
        self.assertEqual(s.count(ANCHOR),1)
    def test_bad_config(self):
        for u in ['http://example.test','https://a:b@example.test','https://example.test/v1','https://example.test?x=y']:
            with self.assertRaises(ValueError): apply_preset(ANCHOR,u,'x')
        with self.assertRaises(ValueError): apply_preset(ANCHOR,'https://example.test','x";alert(1)')
    def test_exact_apk_panel(self):
        p=ROOT/'release-input/deephub-1.2.2.apk'
        with zipfile.ZipFile(p) as z: source=z.read('assets/demo/static/js/main.4fc5bb07.js').decode()
        out=apply_preset(source,'https://gateway.example.test','deepseek-flash')
        self.assertEqual(out.count('DeepHub 服务'),2)
        self.assertEqual(out.count(ANCHOR),1)
        self.assertEqual(apply_preset(source,'',''),source)
if __name__=='__main__': unittest.main()
